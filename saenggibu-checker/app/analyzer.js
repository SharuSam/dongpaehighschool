/*
 * 생기부 점검 도우미 — 분석 엔진 (규칙 기반, PC 안에서만 실행)
 */
(function (root) {
  'use strict';
  var R = root.SGB_RULES || (typeof require !== 'undefined' ? require('./rules.js') : null);

  var AREA_BY_ID = {};
  R.AREAS.forEach(function (a) { AREA_BY_ID[a.id] = a; });

  // 나이스 바이트 계산: 한글 3, 영문·숫자·엔터 1
  function neisBytes(s) {
    s = String(s || '').replace(/\r\n?/g, '\n');
    var b = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF) { b += 4; i++; }
      else if (c < 0x80) b += 1;
      else if (c < 0x800) b += 2;
      else b += 3;
    }
    return b;
  }

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function buildAllowSpans(text, allowList) {
    var spans = [];
    allowList.forEach(function (w) {
      w = String(w || '').trim();
      if (!w) return;
      var re = new RegExp(escapeRe(w), 'g'), m;
      while ((m = re.exec(text))) { spans.push([m.index, m.index + m[0].length]); if (!m[0].length) re.lastIndex++; }
    });
    return spans;
  }
  // 위치 앞쪽 같은 줄에서 여는 따옴표가 닫히지 않았으면 따옴표 안
  function inQuote(text, pos) {
    var before = text.slice(Math.max(0, pos - 60), pos);
    var pairs = [["'", "'"], ['"', '"'], ['‘', '’'], ['“', '”'], ['「', '」'], ['『', '』'], ['<', '>'], ['《', '》'], ['〈', '〉']];
    for (var i = 0; i < pairs.length; i++) {
      var o = pairs[i][0], c = pairs[i][1];
      if (o === c) { if ((before.split(o).length - 1) % 2 === 1) return true; }
      else if (before.lastIndexOf(o) > before.lastIndexOf(c)) return true;
    }
    return false;
  }
  function inside(spans, s, e) {
    for (var i = 0; i < spans.length; i++) if (spans[i][0] <= s && e <= spans[i][1]) return true;
    return false;
  }

  // 공통과목 1·2 합산 (2026학년도 1~2학년)
  var COMMON = /^(공통국어|공통수학|공통영어|통합사회|통합과학|과학탐구실험)\s?([12])$/;

  function sentenceSplit(text) {
    var out = [], re = /[^.!?\n]+[.!?]?/g, m;
    while ((m = re.exec(text))) {
      var s = m[0], lead = s.match(/^\s*/)[0].length;
      var t = s.trim();
      if (t) out.push({ text: t, start: m.index + lead, end: m.index + lead + t.length });
    }
    return out;
  }

  function issue(rec, sev, ruleId, title, why, fix, ref, span, found) {
    return { sev: sev, rule: ruleId, title: title, why: why, fix: fix, ref: ref || '', start: span ? span[0] : -1, end: span ? span[1] : -1, found: found || '' };
  }

  // 영문 → 추천 한국어: 여러 단어 표현을 먼저, 그다음 낱말별로 찾음. 예: 'Python coding' → Python → 파이썬, coding → 코딩
  function suggestKo(phrase) {
    var D = R.EN_KO || {}, out = [], words = String(phrase).split(/\s+/), i = 0;
    while (i < words.length) {
      var hit = false;
      for (var n = Math.min(3, words.length - i); n >= 2; n--) {
        var key = words.slice(i, i + n).join(' ').toLowerCase();
        if (D[key]) { out.push(words.slice(i, i + n).join(' ') + ' → ' + D[key]); i += n; hit = true; break; }
      }
      if (hit) continue;
      var w = words[i], k = w.toLowerCase().replace(/[^a-z\-]/g, '');
      var v = D[k] || D[k.replace(/s$/, '')] || D[k.replace(/es$/, '')] || D[k.replace(/ies$/, 'y')];
      if (v && out.indexOf(w + ' → ' + v) < 0) out.push(w + ' → ' + v);
      i++;
    }
    return out;
  }

  function checkRecord(rec, opt) {
    var text = rec.text || '';
    var area = AREA_BY_ID[rec.area];
    var list = [];
    var allow = buildAllowSpans(text, (opt.allow || []).concat(R.DEFAULT_ALLOW));

    if (!text.trim()) {
      if (area && area.needText && /^0(?:\.0+)?$/.test(String(rec.hours || '').trim()) && ['jayul', 'dongari', 'jinro'].indexOf(rec.area) >= 0) {
        list.push(issue(rec, 'check', 'zero-hours', '0시간 사유 미입력', '이수시간이 0시간인데 특기사항이 비어 있습니다. 아직 입력하지 않은 학기라면 넘어가도 됩니다.', "사유를 입력하세요. 예: '장기결석으로 활동 내용이 없음.', '위탁학생으로 활동 내용이 없음.'", R.REF.chang));
      } else if (area && area.needText) {
        list.push(issue(rec, 'check', 'empty', '미기재', '특기사항이 비어 있습니다.', '입력 누락인지, 이수시간 0시간 등 사유가 있는지 확인하세요. 이수시간이 0시간이면 사유를 입력합니다.', R.REF.chang));
      }
      return list;
    }

    // 1) 글자 수(바이트)
    var bytes = neisBytes(text);
    rec.bytes = bytes;
    var limit = area ? area.limit : 0;
    var yr = parseInt(rec.year, 10);
    if (yr && yr < R.LIMIT_YEAR && R.PREV_LIMITS[rec.area]) limit = R.PREV_LIMITS[rec.area];
    // 관리자가 기준 학년도를 올린 경우, 더 예전 학년도 기록은 그때 글자 수 (criteria.js가 채움)
    if (yr && R.OLDER && yr < R.OLDER.year && R.OLDER.limits[rec.area]) limit = R.OLDER.limits[rec.area];
    if (rec.area === 'dokseo' && /공통/.test(rec.subject || '')) limit = 500;
    rec.limitBytes = limit * 3;
    if (limit && bytes > limit * 3 && rec.joined && bytes - limit * 3 <= 5) {
      list.push(issue(rec, 'check', 'limit', '글자 수 경계', '최대 ' + limit + '자(' + (limit * 3).toLocaleString() + '바이트)를 ' + (bytes - limit * 3) + '바이트 넘게 계산되었습니다. 출력물이 쪽을 넘어가며 나뉜 글을 이어 붙일 때 생긴 차이일 수 있습니다.', '나이스 화면에서 글자 수를 한 번 확인하세요.', R.REF.limit));
    } else if (limit && bytes > limit * 3) {
      list.push(issue(rec, 'error', 'limit', '글자 수 초과',
        (yr ? yr + '학년도 ' : '') + area.name + ' 최대 ' + limit + '자(' + (limit * 3).toLocaleString() + '바이트)를 넘었습니다. 현재 ' + bytes.toLocaleString() + '바이트.',
        (bytes - limit * 3).toLocaleString() + '바이트(한글 약 ' + Math.ceil((bytes - limit * 3) / 3) + '자)를 줄이세요.', R.REF.limit));
    }

    // 2) 금지어·확인 규칙
    R.RULES.forEach(function (rule) {
      if (opt.disabled && opt.disabled[rule.id]) return;
      if (rule.areas.indexOf(rec.area) < 0) return;
      if (rule.sev === 'style' && opt.noStyle) return;
      var re = new RegExp(rule.re.source, rule.re.flags), m, n = 0;
      while ((m = re.exec(text)) && n < 20) {
        if (!m[0].length) { re.lastIndex++; continue; }
        var s = m.index, e = s + m[0].length;
        if (inside(allow, s, e)) continue;
        if (rule.skip && rule.skip.test(m[0])) continue;
        // '확인 필요' 규칙은 따옴표·꺾쇠 안(책·작품 제목 등)의 표현이면 넘어감
        if (rule.sev !== 'error' && inQuote(text, s)) continue;
        var sev = rule.sev, why = rule.why, fix = rule.fix;
        if (rule.id === 'thesis' && rec.area === 'seteuk' && R.THESIS_SUBJECTS.test(rec.subject || '')) {
          sev = 'check';
          why = rec.subject + '은(는) 수업 중 연구보고서 작성이 가능한 과목입니다. 다만 실적(제목, 연구 주제, 참여인원, 소요시간)은 기재할 수 없습니다.';
          fix = '제목·주제·참여인원·소요시간이 들어가 있지 않은지 확인하세요.';
        }
        if (rule.id === 'gifted' && rec.area === 'seteuk') continue;
        list.push(issue(rec, sev, rule.id, rule.title, why, fix, rule.ref, [s, e], m[0]));
        n++;
      }
    });

    // 3) 사용자 금지어 (학교명, 축제명 등)
    (opt.banned || []).forEach(function (w) {
      w = String(w || '').trim();
      if (!w) return;
      var re = new RegExp(escapeRe(w), 'g'), m;
      while ((m = re.exec(text))) {
        list.push(issue(rec, 'error', 'custom', '학교 지정 금지어', "'" + w + "'은(는) 학교에서 지정한 금지어입니다(학교명·축제명 등).", '삭제하거나 일반 표현으로 바꾸세요.', R.REF.caution, [m.index, m.index + m[0].length], m[0]));
      }
    });

    // 4) 학생 이름이 본문에 들어간 경우
    if (rec.name && rec.name.length >= 2 && R.NARRATIVE.indexOf(rec.area) >= 0) {
      var idx = text.indexOf(rec.name);
      if (idx >= 0) list.push(issue(rec, 'check', 'own-name', '학생 이름 기재', '본문에 학생 이름이 들어 있습니다.', "이름 대신 주어를 생략하거나 '학생'으로 쓰는지 학교 기준을 확인하세요.", R.REF.writing, [idx, idx + rec.name.length], rec.name));
    }

    // 5) 서술형 문장 형식 (명사형 종결, 마침표)
    if (R.NARRATIVE.indexOf(rec.area) >= 0 && !opt.noStyle && rec.area !== 'chulgyeol' && rec.area !== 'hakjeok') {
      var reDa = /[가-힣](?:다|요)\.(?=\s|$)/g, md, cnt = 0;
      while ((md = reDa.exec(text)) && cnt < 10) {
        list.push(issue(rec, 'style', 'ending', '서술형 종결', "서술형 문장은 명사형 어미(~함, ~임, ~음)로 끝냅니다.", "'~했다.'를 '~함.'처럼 바꾸세요.", R.REF.writing, [md.index + 1, md.index + md[0].length], md[0].slice(1)));
        cnt++;
      }
      var tail = text.replace(/\s+$/, '');
      if (tail && !/[.)」』"'”’]$/.test(tail) && tail.length > 20) {
        list.push(issue(rec, 'style', 'period', '마침표 누락', '마지막 문장이 마침표로 끝나지 않았습니다. 입력 도중 잘렸을 수도 있습니다.', '문장을 마무리하고 마침표를 찍으세요.', R.REF.writing, [tail.length - 1, tail.length], tail.slice(-1)));
      }
      // 영문 사용
      var reEn = /[A-Za-z][A-Za-z0-9\-]*(?:\s[A-Za-z][A-Za-z0-9\-]*)*/g, me, enCnt = 0;
      var enAllow = (opt.enAllow || []).concat(R.EN_ALLOW);
      if (!/영어|English|외국어|프랑스|독일|중국|일본|스페인|러시아|아랍|베트남|정보|프로그래밍|인공지능/.test(rec.subject || '')) {
        while ((me = reEn.exec(text)) && enCnt < 5) {
          var words = me[0].split(/\s/);
          var bad = words.filter(function (w) { return enAllow.indexOf(w) < 0 && enAllow.indexOf(w.toUpperCase()) < 0 && !/^[A-Z0-9\-]{1,2}$/.test(w); });
          if (bad.length && !inside(allow, me.index, me.index + me[0].length)) {
            var sug = suggestKo(me[0]);
            list.push(issue(rec, 'style', 'english', '영문 표기', '문자는 한글로 입력하고, 외국인 성명·도로명 주소·일반화된 명사(AI, SNS, PPT 등)·고유명사·단위 등 부득이한 경우만 영문을 씁니다.',
              sug.length ? '추천 한국어: ' + (sug.length === 1 && sug[0].indexOf(me[0] + ' → ') === 0 ? sug[0].slice(me[0].length + 3) : sug.join(', ')) + ' (문맥에 맞게 고르세요.)' : '한글로 바꿀 수 있는지 확인하세요.', R.REF.writing, [me.index, me.index + me[0].length], me[0]));
            enCnt++;
          }
        }
      }
      // 괄호 짝
      var open = (text.match(/\(/g) || []).length, close = (text.match(/\)/g) || []).length;
      if (open !== close) list.push(issue(rec, 'style', 'paren', '괄호 짝', '여는 괄호 ' + open + '개, 닫는 괄호 ' + close + '개로 짝이 맞지 않습니다.', '괄호를 확인하세요.', R.REF.writing));
    }

    // 6) 영역별 원칙
    if (rec.area === 'bongsa') {
      var reQ = /성실|적극|열심|최선|배려|봉사\s?정신|느꼈|느낌|느끼|깨달|보람|뿌듯|감동|태도|돋보|모범|헌신|책임감/g, mq;
      while ((mq = reQ.exec(text))) {
        list.push(issue(rec, 'error', 'bongsa-qual', '봉사 활동내용에 평가 문장', "'활동 내용'에는 객관적인 봉사활동 내용 또는 제목만 간략하게 입력하며, 정성적인 평가 내용은 입력할 수 없습니다.", "평가 문장은 지우고, 필요하면 '행동특성 및 종합의견'(1~2학년은 연계한 창체 영역)에 기재하세요.", R.REF.chang, [mq.index, mq.index + mq[0].length], mq[0]));
      }
    }
    if (rec.area === 'dokseo') {
      var body = text.replace(/\((?:1|2)학기\)/g, '').trim();
      if (/읽고|느끼|느낌|감명|깨달|인상\s?깊|흥미롭|생각하게|감상|토론|발표/.test(body)) {
        list.push(issue(rec, 'error', 'dokseo-form', '독서활동 기재 형식', "독서활동상황에는 '도서명(저자)' 형식으로만 입력합니다. 독서 성향·감상은 기재하지 않습니다.", '감상·활동 문장을 지우고 도서명(저자)만 남기세요. 독서 후 활동은 해당 과목 세특 등에 기재합니다.', R.REF.dokseo));
      } else {
        var items = body.split(/\s*,\s*|\n+/).filter(function (x) { return x.trim(); });
        var badItems = items.filter(function (x) { return !/^[^()]+\(.+\)\s*$/.test(x.trim()); });
        if (badItems.length) {
          var bi = text.indexOf(badItems[0].trim());
          list.push(issue(rec, 'check', 'dokseo-format', '도서명(저자) 형식', "'" + badItems[0].trim().slice(0, 30) + "' 항목이 도서명(저자) 형식이 아닙니다.", '저자를 괄호 안에 넣었는지 확인하세요.', R.REF.dokseo, bi >= 0 ? [bi, bi + badItems[0].trim().length] : null, badItems[0].trim()));
        }
      }
    }
    if (rec.area === 'jayul') {
      var reOff = /(전교|학년|학급)?\s?(?:학생\s?자치회|학생회|학급)?\s?(회장|부회장|반장|부반장|대의원|총무|서기|부장|차장|임원)(?![가-힣]*(?:선거|선출|후보))/g, mo;
      if ((mo = reOff.exec(text))) {
        var hasTerm = /\(\s?\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.?\s?[-~–]\s?\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.?\s?\)/.test(text);
        if (!hasTerm) list.push(issue(rec, 'check', 'officer-term', '임원 재임기간', "임원 활동을 쓸 때는 '전교·학년·학급' 등 임원 종류를 밝히고 재임기간을 ( ) 안에 병기합니다. 예: 1학기 학급 반장(2026.03.01.-2026.08.18.)", '임원 종류와 재임기간을 확인하세요. 학급 내 역할(부서)이라면 해당 없음.', R.REF.chang, [mo.index, mo.index + mo[0].length], mo[0].trim()));
      }
    }
    if (rec.area === 'dongari') {
      var mAuto = /자율\s?동아리\s?\)?\s*/.exec(text);
      if (mAuto) {
        var after = text.slice(mAuto.index + mAuto[0].length).trim();
        if (after.length > 40) list.push(issue(rec, 'check', 'auto-club', '자율동아리 기재', '자율동아리는 동아리명을 입력하고, 필요하면 동아리 소개를 30자 이내(동아리명과 공백 포함)로만 입력합니다.', '자율동아리 뒤의 서술이 30자를 넘지 않는지 확인하세요.', R.REF.chang, [mAuto.index, mAuto.index + mAuto[0].length], mAuto[0].trim()));
      }
      var mSport = /방과후학교스포츠클럽\s?\)?/.exec(text);
      if (mSport && text.slice(mSport.index + mSport[0].length).trim().length > 15) {
        list.push(issue(rec, 'check', 'sport-club', '학교스포츠클럽 기재', "정규교육과정 이외 학교스포츠클럽은 '동아리활동'에 클럽명만 입력합니다. 예: 통키반(피구반): 방과후학교스포츠클럽", '클럽명 뒤의 특기사항을 지우세요.', R.REF.chang, [mSport.index, mSport.index + mSport[0].length], mSport[0]));
      }
    }
    if (['jayul', 'dongari', 'jinro', 'haengteuk'].indexOf(rec.area) >= 0) {
      var mYouth = /청소년\s?단체|(?:걸|보이)?\s?스카우트|RCY|청소년\s?적십자|해양\s?소년단|우주\s?소년단|한국\s?청소년\s?연맹|아람단|누리단|청소년\s?연합/.exec(text);
      if (mYouth) {
        if (!yr || yr >= 2026) list.push(issue(rec, 'error', 'youth-org', '청소년단체 활동', '2026학년도부터 학교교육계획에 따른 정규교육과정 이외의 청소년단체 활동은 단체명과 특기사항 모두 기재하지 않습니다.', '단체명과 관련 내용을 지우세요. 정규교육과정 동아리라면 해당 없음.', R.REF.chang, [mYouth.index, mYouth.index + mYouth[0].length], mYouth[0]));
        else list.push(issue(rec, 'check', 'youth-org', '청소년단체 활동', yr + '학년도 기준으로 정규교육과정 이외 청소년단체 활동은 단체명만 기재합니다.', '단체명 외 활동 내용이 있는지 확인하세요.', R.REF.chang, [mYouth.index, mYouth.index + mYouth[0].length], mYouth[0]));
      }
    }
    if (rec.area === 'jinro') hopeCheck(rec, list);
    if (rec.area === 'seteuk' || rec.area === 'gaein') {
      var mNo = /특이\s?사항\s?없음/.exec(text);
      if (mNo && !/순회\s?교육|장기\s?결석|위탁/.test(text.slice(Math.max(0, mNo.index - 20), mNo.index))) {
        list.push(issue(rec, 'check', 'no-remark', "'특이사항 없음' 입력", "수업에 대부분 참여하지 않아 관찰 내용이 없는 등 부득이한 경우에만 학업성적관리위원회 심의를 거쳐 '특이사항 없음.'으로 입력할 수 있습니다. 순회교육·장기결석·위탁은 사유를 함께 씁니다.", "심의를 거쳤는지 확인하고, 사유가 있으면 '장기결석으로 특이사항 없음.'처럼 쓰세요. 1학기 집중이수 과목도 세특을 빠뜨리지 않았는지 확인합니다.", R.REF.gyogwa, [mNo.index, mNo.index + mNo[0].length], mNo[0]));
      }
    }
    if (rec.area === 'gaein' && !/영재|발명|한국\s?학교|대안\s?학교|보충|방송\s?통신|온라인\s?수업|원격|현장\s?실습|수업량\s?유연화|학교\s?자율|귀국|전입|편입|공동\s?교육과정/.test(text)) {
      list.push(issue(rec, 'check', 'gaein-scope', '개인별 세특 기재 범위', '개인별 세부능력 및 특기사항은 정해진 경우(한국학교, 학력인정 대안학교, 영재·발명교육, 방송통신고, 현장실습 등)에만 기재합니다. 과목별 세특의 글자 수를 넘었다고 옮겨 쓸 수 없습니다.', '기재 범위에 해당하는지 확인하세요.', R.REF.gyogwa));
    }
    if (rec.area === 'susang') {
      var org = String(rec.org || '').replace(/\s/g, '');
      if (org && !/학교장$/.test(org)) list.push(issue(rec, 'error', 'susang-org', '수여기관 표기', "수여기관은 기관명이 아니라 기관장('OO고등학교장')으로 입력합니다. 현재: " + rec.org, "'OO고등학교장'으로 고치세요.", R.REF.susang));
      if (/교과\s?우수상|과목\s?우수상|학업\s?우수상|교과\s?성적\s?우수/.test(text) && rec.target) {
        if (!/수강자/.test(rec.target) || /\d+\s?명/.test(rec.target)) list.push(issue(rec, 'error', 'susang-subject', '교과우수상 참가대상', "교과우수상의 참가대상은 '수강자'로 입력하고 참가인원은 입력하지 않습니다. 현재: " + rec.target, "'수강자'로 고치세요.", R.REF.susang));
      }
    }
    if (['jayul', 'dongari', 'jinro', 'seteuk'].indexOf(rec.area) >= 0) {
      var sents = sentenceSplit(text), listy = sents.filter(function (x) { return /(?:에|을|를)\s?(?:참여|참가|참석)함\.?$|(?:참여|참가|참석)함\.?$/.test(x.text) && x.text.length < 70; });
      if (sents.length >= 4 && listy.length >= 4 && listy.length / sents.length >= 0.6) {
        list.push(issue(rec, 'style', 'list-only', '활동 나열식 기재', '문장 ' + sents.length + '개 중 ' + listy.length + "개가 '~에 참여함.'으로 끝나 활동을 나열한 글로 보입니다. 학생의 개별적 특성, 진보의 정도, 행동의 변화가 드러나게 씁니다.", '대표 활동을 골라 학생이 보인 역량과 변화를 구체적으로 쓰세요.', R.REF.chang));
      }
    }
    if (rec.area === 'seteuk' && rec.gifted && /대회|수상/.test(rec.gifted)) {
      list.push(issue(rec, 'error', 'gifted-contest', '영재·발명교육 기록사항', '영재·발명교육 기록사항에도 대회·수상 실적은 기재할 수 없습니다.', '해당 내용을 삭제하세요.', R.REF.gyogwa));
    }
    return dedupe(list);
  }

  function hopeCheck(rec, list) {
    if (rec.hopeRow && !String(rec.hope || '').trim()) {
      list.push(issue(rec, 'check', 'hope-empty', '희망분야 미입력', "진로활동 특기사항의 '희망분야'가 비어 있습니다. 학생이 진로희망을 정하지 못한 경우에도 기재 누락과 구분하기 위해 입력합니다.", "예: '진로탐색 중임.', '현재 진로희망 없음.'", R.REF.chang));
    }
  }

  // 같은 곳을 더 무거운 규칙이 이미 지적했으면 가벼운 지적은 뺌
  function dedupe(list) {
    var rank = { error: 0, check: 1, style: 2 };
    return list.filter(function (x) {
      if (x.start < 0) return true;
      return !list.some(function (y) {
        return y !== x && y.start >= 0 && rank[y.sev] < rank[x.sev] && y.start < x.end && x.start < y.end;
      });
    });
  }

  // 학년·반·번호가 있으면 그것으로 같은 학생을 묶음(파일마다 성명·개인번호 유무가 달라도 합쳐지도록)
  var KEY_GRADE = true;
  function studentKey(r) {
    if (r.cls && r.num) return [KEY_GRADE ? (r.curGrade || r.grade || '') : '', r.cls, r.num].join('|');
    return [r.grade || '', r.cls || '', r.num || '', r.sid || r.name || ''].join('|');
  }
  function studentLabel(r) {
    var p = [];
    if (r.grade) p.push(r.grade + '학년');
    if (r.cls) p.push(r.cls + '반');
    if (r.num) p.push(r.num + '번');
    var who = r.name || (r.sid ? '개인번호 ' + r.sid : '');
    return (p.join(' ') + (who ? ' ' + who : '')).trim() || '(학생 정보 없음)';
  }

  // 여러 학생에게 똑같이 쓰인 문장 (개별화 부족)
  function checkDuplicates(records, opt) {
    var minStudents = opt.dupMin || 5, minLen = opt.dupLen || 25;
    var groups = {};
    records.forEach(function (r) {
      if (!r.text || R.NARRATIVE.indexOf(r.area) < 0 || r.area === 'chulgyeol' || r.area === 'hakjeok') return;
      var g = r.area + '|' + (r.area === 'seteuk' ? r.subject : '');
      (groups[g] = groups[g] || []).push(r);
    });
    Object.keys(groups).forEach(function (g) {
      var recs = groups[g];
      var map = {};
      recs.forEach(function (r) {
        var sk = studentKey(r);
        sentenceSplit(r.text).forEach(function (s) {
          var norm = s.text.replace(/[\s.,·'"‘’“”]/g, '');
          if (norm.length < minLen) return;
          var e = map[norm] = map[norm] || { students: {}, hits: [] };
          e.students[sk] = true;
          e.hits.push({ r: r, s: s });
        });
      });
      Object.keys(map).forEach(function (k) {
        var e = map[k], n = Object.keys(e.students).length;
        if (n >= minStudents) {
          e.hits.forEach(function (h) {
            h.r.issues.push(issue(h.r, 'style', 'duplicate', '여러 학생 공통 문장', '이 문장이 같은 영역' + (h.r.subject ? '(' + h.r.subject + ')' : '') + '의 학생 ' + n + '명에게 똑같이 쓰였습니다.', '공통 활동 소개라면 괜찮지만, 평가 문장이라면 학생의 개별적 특성이 드러나도록 바꾸세요.', R.REF.chang, [h.s.start, h.s.end], h.s.text.slice(0, 40)));
          });
        }
      });
      // 전체 글이 같은 경우
      var whole = {};
      recs.forEach(function (r) { var k = r.text.replace(/\s/g, ''); if (k.length >= 30) (whole[k] = whole[k] || []).push(r); });
      Object.keys(whole).forEach(function (k) {
        var list = whole[k];
        var ss = {}; list.forEach(function (r) { ss[studentKey(r)] = true; });
        var n = Object.keys(ss).length;
        if (n >= 2) list.forEach(function (r) {
          r.issues.push(issue(r, 'error', 'duplicate-all', '전체 내용 동일', '특기사항 전체가 다른 학생 ' + (n - 1) + '명과 똑같습니다.', '학생별로 관찰한 내용을 바탕으로 개별화하여 다시 작성하세요.', R.REF.chang));
        });
      });
    });
  }

  // 다른 학생 이름이 들어간 기록 (학생 간 내용 뒤바뀜)
  function checkOtherNames(records) {
    var names = {};
    records.forEach(function (r) { if (r.name && r.name.length >= 3 && /^[가-힣]+$/.test(r.name)) names[r.name] = true; });
    var list = Object.keys(names);
    if (!list.length) return;
    var re = new RegExp('(?<![가-힣])(' + list.map(escapeRe).join('|') + ')(?=[가-힣]{0,2}(?:\\s|[.,]|$))', 'g');
    records.forEach(function (r) {
      if (!r.text || R.NARRATIVE.indexOf(r.area) < 0) return;
      re.lastIndex = 0; var m, n = 0;
      while ((m = re.exec(r.text)) && n < 3) {
        if (m[1] === r.name) continue;
        r.issues.push(issue(r, 'check', 'other-name', '다른 학생 이름', "다른 학생의 이름('" + m[1] + "')이 들어 있습니다. 학생 간 내용이 뒤바뀌었거나 다른 학생 글을 복사했을 수 있습니다.", '해당 학생의 기록이 맞는지 확인하세요.', R.REF.writing, [m.index, m.index + m[1].length], m[1]));
        n++;
      }
    });
  }

  // 한 학생의 같은 문장이 서로 다른 영역(과목)에 중복 입력
  function checkCrossArea(records) {
    var byStu = {};
    records.forEach(function (r) {
      if (!r.text || R.NARRATIVE.indexOf(r.area) < 0 || r.area === 'chulgyeol' || r.area === 'hakjeok') return;
      (byStu[studentKey(r)] = byStu[studentKey(r)] || []).push(r);
    });
    Object.keys(byStu).forEach(function (k) {
      var map = {};
      byStu[k].forEach(function (r) {
        var where = r.area + '|' + (r.subject || '') + '|' + (r.grade || '') + '|' + (r.semester || '');
        sentenceSplit(r.text).forEach(function (s) {
          var norm = s.text.replace(/[\s.,·'"‘’“”]/g, '');
          if (norm.length < 25) return;
          var e = map[norm] = map[norm] || { where: {}, hits: [] };
          e.where[where] = (AREA_BY_ID[r.area] ? AREA_BY_ID[r.area].name : r.area) + (r.subject ? '(' + r.subject + ')' : '');
          e.hits.push({ r: r, s: s, where: where });
        });
      });
      Object.keys(map).forEach(function (n) {
        var e = map[n], ws = Object.keys(e.where);
        if (ws.length < 2) return;
        e.hits.forEach(function (h) {
          var others = ws.filter(function (w) { return w !== h.where; }).map(function (w) { return e.where[w]; });
          h.r.issues.push(issue(h.r, 'check', 'cross-dup', '다른 영역과 같은 문장', '같은 학생의 ' + others.join(', ') + '에도 똑같은 문장이 있습니다. 같은 활동을 서로 다른 영역에 중복 입력할 수 없습니다.', '활동에 맞는 한 영역에만 남기세요.', '기재요령(고) p.28 (영역별 내용은 해당 영역에만)', [h.s.start, h.s.end], h.s.text.slice(0, 40)));
        });
      });
    });
  }

  // 같은 책을 여러 번 입력
  function checkDokseoDup(records) {
    var byStu = {};
    records.forEach(function (r) { if (r.area === 'dokseo' && r.text) (byStu[studentKey(r)] = byStu[studentKey(r)] || []).push(r); });
    Object.keys(byStu).forEach(function (k) {
      var seen = {};
      byStu[k].forEach(function (r, ri) {
        var re = /([^,\n()]+)\(([^()]*)\)/g, m;
        while ((m = re.exec(r.text))) {
          var t = m[1].replace(/\((?:1|2)학기\)/g, '').replace(/[\s'"‘’“”<>《》「」]/g, '');
          if (t.length < 2) continue;
          if (seen[t] !== undefined && seen[t] !== ri) {
            var b = m.index + (m[0].length - m[0].replace(/^\s+/, '').length);
            r.issues.push(issue(r, 'check', 'dokseo-dup', '같은 책 중복 입력', "'" + m[1].trim() + "'이(가) 이 학생의 다른 독서 기록에도 있습니다. 같은 책을 다시 입력하려면 동일하지 않은 증빙자료가 있어야 합니다.", '증빙자료를 확인하고, 없으면 한 곳만 남기세요.', R.REF.dokseo, [b, m.index + m[0].length], m[1].trim()));
          } else if (seen[t] === undefined) seen[t] = ri;
        }
      });
    });
  }

  // 공통과목 1·2 합산 500자 확인
  function checkCommonSum(records) {
    var map = {};
    records.forEach(function (r) {
      if (r.area !== 'seteuk' || !r.text) return;
      var m = COMMON.exec((r.subject || '').replace(/\s/g, ''));
      if (!m) return;
      var k = studentKey(r) + '|' + (r.grade || '') + '|' + m[1];
      (map[k] = map[k] || []).push(r);
    });
    Object.keys(map).forEach(function (k) {
      var list = map[k];
      if (list.length < 2) return;
      var sum = list.reduce(function (a, r) { return a + neisBytes(r.text); }, 0);
      if (sum > 1500) list.forEach(function (r) {
        r.issues.push(issue(r, 'check', 'common-sum', '공통과목 1·2 합산', (list.map(function (x) { return x.subject; }).join(' + ')) + ' 합계가 ' + sum.toLocaleString() + '바이트로 500자(1,500바이트)를 넘습니다.', '2022 개정 교육과정 공통과목은 1·2를 합산하여 500자 이내로 기재할 수 있습니다. 학교 기준을 확인하세요.', R.REF.limit));
      });
    });
  }

  function analyze(records, opt) {
    opt = opt || {};
    var sel = opt.areas || null;
    var target = records.filter(function (r) { return r.area && (!sel || sel.indexOf(r.area) >= 0); });
    // 학년 정보가 없는 파일이 섞여 있으면 반·번호로만 학생을 묶음
    KEY_GRADE = target.every(function (r) { return r.curGrade || r.grade; });
    target.forEach(function (r) { r.issues = checkRecord(r, opt); r.bytes = neisBytes(r.text); });
    if (!opt.noDup) checkDuplicates(target, opt);
    checkCommonSum(target);
    checkOtherNames(target);
    checkCrossArea(target);
    checkDokseoDup(target);
    // 끈 점검 항목의 규칙은 결과에서 뺌
    if (opt.disabled) target.forEach(function (r) { r.issues = r.issues.filter(function (i) { return !opt.disabled[i.rule]; }); });
    if (opt.noStyle) target.forEach(function (r) { r.issues = r.issues.filter(function (i) { return i.sev !== 'style'; }); });
    var order = { error: 0, check: 1, style: 2 };
    target.forEach(function (r) { r.issues.sort(function (a, b) { return order[a.sev] - order[b.sev] || a.start - b.start; }); });

    var students = {}, summary = { records: target.length, students: 0, error: 0, check: 0, style: 0, byRule: {}, byArea: {} };
    target.forEach(function (r) {
      var k = studentKey(r);
      var st = students[k] = students[k] || { key: k, label: '', grade: r.curGrade || r.grade, cls: r.cls, num: r.num, name: '', sid: '', records: [], error: 0, check: 0, style: 0 };
      if (!st.name && r.name) st.name = r.name;
      if (!st.sid && r.sid) st.sid = r.sid;
      st.label = studentLabel(st);
      st.records.push(r);
      var ba = summary.byArea[r.area] = summary.byArea[r.area] || { records: 0, error: 0, check: 0, style: 0 };
      ba.records++;
      r.issues.forEach(function (i) {
        st[i.sev]++; summary[i.sev]++; ba[i.sev]++;
        var br = summary.byRule[i.rule] = summary.byRule[i.rule] || { title: i.title, sev: i.sev, count: 0 };
        br.count++;
      });
    });
    var list = Object.keys(students).map(function (k) { return students[k]; });
    function n(v) { var x = parseInt(v, 10); return isNaN(x) ? 9999 : x; }
    list.sort(function (a, b) { return n(a.grade) - n(b.grade) || n(a.cls) - n(b.cls) || n(a.num) - n(b.num) || String(a.label).localeCompare(String(b.label)); });
    summary.students = list.length;
    return { students: list, summary: summary, records: target };
  }

  var api = { analyze: analyze, checkRecord: checkRecord, neisBytes: neisBytes, studentLabel: studentLabel, sentenceSplit: sentenceSplit, AREA_BY_ID: AREA_BY_ID };
  root.SGB_ANALYZER = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
