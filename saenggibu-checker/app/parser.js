/*
 * 생기부 점검 도우미 — 나이스 엑셀 읽기
 * 나이스에서 내려받은 표 형식 엑셀(첫 줄 또는 위쪽 몇 줄에 제목 행이 있는 형식)을 읽어
 * 학생별 기록(record)으로 바꿉니다. 열 이름으로 역할을 찾으므로 열 순서가 달라도 읽을 수 있습니다.
 */
(function (root) {
  'use strict';

  function clean(v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/_x000D_/gi, '').replace(/\r\n?/g, '\n');
  }
  function key(v) { return clean(v).replace(/\s+/g, ''); }

  var HEADER_WORDS = /^(학년도|학년|학기|반|번호|번|반\/번호|반번호|성명|이름|학생명|학생개인번호|과목|과목명|과목코드|교과|교과명|영역|활동영역|구분|특기사항|세부능력및특기사항|세부능력|시간|이수시간|활동내용|내용|독서활동상황|독서활동|도서명|행동특성및종합의견|종합의견|수상명|등급|등급\(위\)|수상연월일|수여기관|참가대상|참가대상\(참가인원\)|일자|일자또는기간|기간|장소|장소또는주관기관명|주관기관명|누계시간|명칭|명칭또는종류|번호또는내용|취득연월일|발급기관|비고|학적변동구분|영재·발명교육기록사항|동아리명|부서명|진로희망)/;

  // 열 역할
  var ROLE_TESTS = [
    ['year', /^학년도$/],
    ['grade', /^학년$/],
    ['semester', /^학기$/],
    ['clsnum', /^반\/?번호$|^반-번호$/],
    ['cls', /^반$/],
    ['num', /^(번호|번|출석번호)$/],
    ['sid', /학생개인번호|개인번호/],
    ['name', /^(성명|이름|학생명|학생성명)$/],
    ['subjectCode', /과목코드/],
    ['subject', /^(과목|과목명|교과|교과명|과목또는영역|교과\(과목\)|영역\(과목\))$/],
    ['area', /^(영역|활동영역|창체영역)$/],
    ['status', /학적변동/],
    ['hours', /^(시간|이수시간|활동시간)$/],
    ['gifted', /영재/],
    ['club', /동아리명|부서명|클럽명/],
    ['place', /장소|주관기관/],
    ['date', /^일자|기간|연월일/],
    ['org', /수여기관|발급기관/],
    ['target', /참가대상|참가인원/]
  ];
  // 서술 내용이 들어 있을 만한 열 (앞쪽일수록 우선)
  var TEXT_TESTS = [
    /세부능력및특기사항|세부능력/, /행동특성|종합의견/, /독서활동|도서명/, /특기사항/, /활동내용/, /수상명/, /명칭또는종류|^명칭$/, /^내용$/
  ];

  // 시트·파일 이름과 열 이름으로 영역 추정
  function guessArea(text) {
    var t = key(text);
    if (/행동특성|종합의견|행특/.test(t)) return 'haengteuk';
    if (/독서/.test(t)) return 'dokseo';
    if (/봉사/.test(t)) return 'bongsa';
    if (/개인별세부|개인별세특|개별세특/.test(t)) return 'gaein';
    if (/세부능력|세특|교과학습/.test(t)) return 'seteuk';
    if (/수상/.test(t)) return 'susang';
    if (/자격|인증취득/.test(t)) return 'jagyeok';
    if (/출결|결석/.test(t)) return 'chulgyeol';
    if (/인적|학적/.test(t)) return 'hakjeok';
    if (/자율|자치/.test(t)) return 'jayul';
    if (/동아리/.test(t)) return 'dongari';
    if (/진로/.test(t)) return 'jinro';
    return '';
  }
  function areaFromCell(v) {
    var t = key(v);
    if (!t) return '';
    if (/자율|자치/.test(t)) return 'jayul';
    if (/동아리/.test(t)) return 'dongari';
    if (/진로/.test(t)) return 'jinro';
    if (/봉사/.test(t)) return 'bongsa';
    return '';
  }

  // 세로로 병합된 셀(번호·성명 등) 값을 아래 칸에도 채워 넣기
  // 가로 병합은 채우지 않음: 나이스 출력 양식은 한 내용을 여러 열에 걸쳐 병합하므로 첫 칸에만 둠
  function fillMerges(ws, XLSX) {
    var merges = ws['!merges'] || [];
    merges.forEach(function (m) {
      if (m.e.r === m.s.r) return;
      var top = XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c });
      var v = ws[top];
      if (!v || String(v.v || '').length > 40) return; // 긴 서술 칸은 복제하지 않음
      for (var r = m.s.r + 1; r <= m.e.r; r++) {
        var a = XLSX.utils.encode_cell({ r: r, c: m.s.c });
        ws[a] = { t: v.t, v: v.v, w: v.w };
      }
    });
  }

  function findHeader(rows) {
    var best = -1, bestScore = 0;
    var lim = Math.min(rows.length, 30);
    for (var i = 0; i < lim; i++) {
      var score = 0;
      (rows[i] || []).forEach(function (c) { if (HEADER_WORDS.test(key(c))) score++; });
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return bestScore >= 2 ? best : -1;
  }

  // '1.0' 처럼 소수점으로 저장된 번호를 '1'로
  function num0(v) { return /^\d+\.0+$/.test(v) ? v.replace(/\.0+$/, '') : v; }

  // '과목명: 내용' 단위로 나누기 (줄 첫머리에 과목명과 쌍점이 있을 때)
  var SUBJ_LINE = /(^|\n)\s*([^\n:：]{1,40}?)\s*[:：]\s/g;
  function splitSubjects(text) {
    if (!text) return null;
    var marks = [], m;
    SUBJ_LINE.lastIndex = 0;
    while ((m = SUBJ_LINE.exec(text))) {
      var name = m[2].trim();
      if (/[.。!?]$/.test(name) || name.length > 40) continue;
      marks.push({ subject: name, start: m.index + m[1].length, body: m.index + m[0].length });
    }
    if (!marks.length || marks[0].start > 0 && text.slice(0, marks[0].start).trim()) return null;
    return marks.map(function (mk, i) {
      var end = i + 1 < marks.length ? marks[i + 1].start : text.length;
      return { subject: mk.subject, text: text.slice(mk.body, end).trim() };
    });
  }

  function parseSheet(rows, sheetName, fileName, opts) {
    opts = opts || {};
    var out = { sheet: sheetName, headerRow: -1, header: [], roles: {}, textCol: -1, area: '', areaSource: '', records: [], note: '' };
    var h = findHeader(rows);
    if (h < 0) { out.note = '제목 행(성명, 번호, 특기사항 등)을 찾지 못했습니다.'; return out; }
    out.headerRow = h;
    var header = (rows[h] || []).map(clean);
    // 두 줄 제목(병합) 처리: 바로 아래 줄도 제목 단어로만 되어 있으면 합침
    var next = rows[h + 1] || [];
    var nextScore = 0, nextLong = 0;
    next.forEach(function (c) { var k = key(c); if (HEADER_WORDS.test(k)) nextScore++; if (k.length > 30) nextLong++; });
    var dataStart = h + 1;
    if (nextScore >= 2 && nextLong === 0) {
      header = header.map(function (v, i) {
        var n = clean(next[i]);
        return n.trim() ? n : v; // 아래 줄(세부 제목)을 우선
      });
      for (var j = header.length; j < next.length; j++) header[j] = clean(next[j]);
      dataStart = h + 2;
    }
    out.header = header;
    var keys = header.map(key);

    var roles = {};
    ROLE_TESTS.forEach(function (rt) {
      for (var i = 0; i < keys.length; i++) {
        if (roles[rt[0]] === undefined && rt[1].test(keys[i]) && Object.keys(roles).map(function (k) { return roles[k]; }).indexOf(i) < 0) {
          roles[rt[0]] = i; break;
        }
      }
    });
    // 서술 열 선택
    var textCol = -1;
    for (var t = 0; t < TEXT_TESTS.length && textCol < 0; t++) {
      for (var i2 = 0; i2 < keys.length; i2++) {
        if (TEXT_TESTS[t].test(keys[i2]) && !/영재/.test(keys[i2])) { textCol = i2; break; }
      }
    }
    if (textCol < 0) {
      // 제목으로 못 찾으면 평균 글자 수가 가장 긴 열
      var bestLen = 0;
      for (var c = 0; c < keys.length; c++) {
        var sum = 0, n = 0;
        for (var r = dataStart; r < Math.min(rows.length, dataStart + 50); r++) { var v = clean((rows[r] || [])[c]); if (v) { sum += v.length; n++; } }
        if (n && sum / n > bestLen) { bestLen = sum / n; textCol = c; }
      }
      if (bestLen < 15) textCol = -1;
    }
    out.roles = roles;
    out.textCol = textCol;
    if (textCol < 0) { out.note = '서술 내용이 담긴 열을 찾지 못했습니다.'; return out; }

    // 영역 추정: 시트 이름 → 서술 열 이름 → 전체 열 이름 → 파일 이름
    var a = guessArea(sheetName), src = '시트 이름';
    if (!a) { a = guessArea(header[textCol]); src = '열 이름'; }
    if (!a) { a = guessArea(header.join(' ')); src = '열 이름'; }
    if (!a) { a = guessArea(fileName); src = '파일 이름'; }
    if (!a && roles.subject !== undefined) { a = 'seteuk'; src = '과목 열'; }
    if (!a && roles.area !== undefined) { a = 'chang'; src = '영역 열'; }
    out.area = a;
    out.areaSource = a ? src : '';

    var last = null, pageBreak = false, label = { grade: '', cls: '' };
    // 맨 위 제목 영역에서 '2학년 1반' 같은 학급 표시 찾기 (나이스 출력 양식)
    var docYear = '';
    for (var t0 = 0; t0 < h; t0++) {
      var line = (rows[t0] || []).map(clean).join(' ');
      var lm = line.match(/(\d+)\s*학년\s*(\d+)\s*반/);
      if (lm) { label.grade = lm[1]; label.cls = lm[2]; }
      var dm = line.match(/(20\d\d)\.\s?(\d{1,2})\.\s?\d{1,2}\.?/);
      if (dm) docYear = String(+dm[1] - (+dm[2] <= 2 ? 1 : 0)); // 1~2월 출력물은 전 학년도
    }
    var ff = { year: '', grade: '', semester: '', cls: '', num: '', name: '', sid: '' };
    var sameArea = function (r1, r0) { return !r1.areaCell || r1.areaCell === r0.areaCell; };
    var append = function (target, txt, brk, row) {
      target.rowEnd = r2 + 1;
      if (row && row._page && target.pageEnd !== row._page) target.pageEnd = row._page;
      if (!target.text) target.text = txt.replace(/^\s+/, '');
      else if (opts.softWrap) {
        // PDF: 칸 끝까지 차서 넘어간 줄은 붙이고, 실제 줄바꿈만 엔터로
        target.text += (row && row._hard ? '\n' : (/[.,)]$/.test(target.text) ? ' ' : '')) + txt.replace(/^\s+/, '');
        target.joined = true;
      }
      else target.text += (brk ? '' : '\n') + txt;
      if (brk) target.joined = true;
    };
    for (var r2 = dataStart; r2 < rows.length; r2++) {
      var row = rows[r2] || [];
      var cells = row.map(clean).filter(function (c) { return c.trim(); });
      if (!cells.length) continue;
      var get = function (role) { return roles[role] === undefined ? '' : num0(clean(row[roles[role]]).trim()); };
      var text = clean(row[textCol]);
      var textTrim = text.trim();
      // 학급 표시 줄 (페이지마다 반복)
      var lab = cells.length <= 2 ? cells.join(' ').match(/^\s*(\d+)\s*학년\s*(\d+)\s*반\s*$/) : null;
      if (lab) { label.grade = lab[1]; label.cls = lab[2]; pageBreak = true; continue; }
      // 쪽 번호 줄 (예: 3 / 68 학교명)
      if (!textTrim && cells.some(function (c) { return c.trim() === '/'; })) { pageBreak = true; continue; }
      // 반복되는 제목 줄, 출력일·사용자명 줄
      if (cells.every(function (c) { var k = key(c); return HEADER_WORDS.test(k) || /^창의적체험활동|^학교생활기록부|^사용자명|^\d{4}\.\d{1,2}\.\d{1,2}\.?$/.test(k); })) { pageBreak = true; continue; }

      var rec = {
        year: get('year'), grade: get('grade'), semester: get('semester'), cls: get('cls'), num: get('num'),
        name: get('name'), sid: get('sid'), subject: get('subject'), areaCell: get('area'), status: get('status'),
        hours: get('hours'), club: get('club'), place: get('place'), date: get('date'), gifted: get('gifted'), org: get('org'), target: get('target'), hope: ''
      };
      var cn = get('clsnum');
      if (cn) { var m = cn.split(/[\/\-]/); rec.cls = rec.cls || num0((m[0] || '').trim()); rec.num = rec.num || num0((m[1] || '').trim()); }
      // 번호 칸에 '<체육·예술 / 과학탐구실험>' 같은 구분 제목만 있는 줄
      if (rec.num && !/^\d+$/.test(rec.num) && !textTrim) continue;
      // 진로활동 '희망분야' 줄: 희망 분야는 따로 보관하고 본문은 다음 줄부터
      if (/^희망분야/.test(key(text)) && key(text).length < 40) {
        rec.hopeRow = true;
        rec.hope = (text.replace(/^\s*희망\s*분야\s*[:：]?/, '') + ' ' + row.slice(textCol + 1).map(clean).filter(function (c) { return c.trim(); }).join(' ')).trim();
        text = ''; textTrim = '';
      }
      var hasKey = !!(rec.num || rec.name || rec.sid);
      var sameStu = last && hasKey && (!rec.num || rec.num === last.num) && (!rec.name || !last.name || rec.name === last.name) && (!rec.sid || rec.sid === last.sid);
      var noKeys = !hasKey && !rec.grade && !rec.subject && !rec.areaCell;

      // 이어지는 줄 처리 (같은 칸 내용이 줄이나 쪽을 넘어간 경우)
      if (last && textTrim && (noKeys || (sameStu && !rec.grade && !rec.subject && !rec.areaCell))) {
        append(last, text, pageBreak, row); pageBreak = false; continue;
      }
      var sameAll = sameStu && rec.grade === last.grade && rec.areaCell === last.areaCell && rec.subject === last.subject && rec.grade !== '' ;
      if (last && sameStu && (sameAll || (pageBreak && (!rec.grade || rec.grade === last.grade) && sameArea(rec, last) && (!rec.subject || rec.subject === last.subject)))) {
        // 같은 학생·학년·영역이 다시 찍힌 줄(쪽 넘김 또는 병합 칸) → 앞 기록에 이어 붙임
        if (textTrim) { append(last, text, pageBreak, row); pageBreak = false; }
        if (rec.hope) last.hope = rec.hope;
        if (rec.hopeRow) last.hopeRow = true;
        continue;
      }
      if (!hasKey && !textTrim && !rec.grade && !rec.areaCell && !rec.hope) continue;
      pageBreak = false;
      // 빈 칸은 위 행 값으로 채움(같은 학생의 여러 학년·영역 등)
      ['year', 'grade', 'semester', 'cls', 'num', 'name', 'sid'].forEach(function (k) {
        if (rec[k]) ff[k] = rec[k];
        else if (!hasKey || k === 'year' || k === 'grade' || k === 'semester') rec[k] = ff[k];
      });
      if (hasKey && !rec.name && last && rec.num === last.num) rec.name = last.name;
      rec.cls = rec.cls || label.cls;
      rec.curGrade = label.grade;
      // 학년도: 열에 있으면 그대로, 없으면 출력일의 학년도와 학년 차이로 계산
      if (!rec.year && docYear && label.grade && rec.grade && /^\d+$/.test(rec.grade)) rec.year = String(+docYear - (+label.grade - +rec.grade));
      var area = a;
      if (a === 'chang' || roles.area !== undefined) area = areaFromCell(rec.areaCell) || (a === 'chang' ? '' : a);
      rec.area = area;
      rec.text = textTrim ? text : '';
      rec.file = fileName;
      rec.sheet = sheetName;
      rec.row = r2 + 1;
      rec.rowEnd = r2 + 1;
      rec.col = textCol;
      if (row._page) rec.page = row._page;
      out.records.push(rec);
      last = rec;
    }
    // 첫 쪽에 학급 표시가 없던 경우: 뒤에서 찾은 학급 표시로 채움
    if (label.cls) out.records.forEach(function (rr) {
      if (!rr.cls) rr.cls = label.cls;
      if (!rr.curGrade) rr.curGrade = label.grade;
      if (!rr.year && docYear && rr.curGrade && /^\d+$/.test(rr.grade || '')) rr.year = String(+docYear - (+rr.curGrade - +rr.grade));
    });
    // 담임용 출력 양식의 세특: 한 칸에 '과목명: 내용'이 줄마다 이어져 있으면 과목별로 나눔
    if (a === 'seteuk' && roles.subject === undefined) {
      var split = [];
      out.records.forEach(function (rr) {
        var parts = splitSubjects(rr.text);
        if (!parts) { split.push(rr); return; }
        parts.forEach(function (pt) { var c = Object.assign({}, rr); c.subject = pt.subject; c.text = pt.text; split.push(c); });
      });
      out.records = split;
    }
    out.records.forEach(function (rr) { rr.text = rr.text.replace(/^\s+|\s+$/g, ''); });
    return out;
  }

  function parseWorkbook(wb, fileName, XLSX) {
    var res = { file: fileName, sheets: [] };
    wb.SheetNames.forEach(function (sn) {
      var ws = wb.Sheets[sn];
      if (!ws || !ws['!ref']) return;
      fillMerges(ws, XLSX);
      var rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: true });
      var s = parseSheet(rows, sn, fileName);
      s.rows = rows; // 원본 보기용
      if (s.records.length || s.note) res.sheets.push(s);
    });
    return res;
  }

  function parseFile(data, fileName, XLSX) {
    var wb = XLSX.read(data, { type: 'array', cellDates: false, cellNF: false, cellText: true });
    return parseWorkbook(wb, fileName, XLSX);
  }

  var api = { parseFile: parseFile, parseWorkbook: parseWorkbook, parseSheet: parseSheet, guessArea: guessArea, clean: clean, splitSubjects: splitSubjects };
  root.SGB_PARSER = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
