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
    ['org', /수여기관|발급기관/]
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

  // 병합된 셀 값을 범위 전체에 채워 넣기
  function fillMerges(ws, XLSX) {
    var merges = ws['!merges'] || [];
    merges.forEach(function (m) {
      var top = XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c });
      var v = ws[top];
      if (!v) return;
      for (var r = m.s.r; r <= m.e.r; r++) {
        for (var c = m.s.c; c <= m.e.c; c++) {
          if (r === m.s.r && c === m.s.c) continue;
          var a = XLSX.utils.encode_cell({ r: r, c: c });
          // 세로로 병합된 서술 칸은 복제하지 않음(같은 글이 두 번 잡히는 것 방지)
          if (r !== m.s.r && String(v.v || '').length > 40) continue;
          ws[a] = { t: v.t, v: v.v, w: v.w };
        }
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

  function parseSheet(rows, sheetName, fileName) {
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
        if (!n || key(n) === key(v)) return v;
        return v ? v + ' ' + n : n;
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

    var last = null;
    var ff = { year: '', grade: '', semester: '', cls: '', num: '', name: '', sid: '', subject: '', area: '' };
    for (var r2 = dataStart; r2 < rows.length; r2++) {
      var row = rows[r2] || [];
      var get = function (role) { return roles[role] === undefined ? '' : clean(row[roles[role]]).trim(); };
      var text = clean(row[textCol]);
      var textTrim = text.trim();
      var rec = {
        year: get('year'), grade: get('grade'), semester: get('semester'), cls: get('cls'), num: get('num'),
        name: get('name'), sid: get('sid'), subject: get('subject'), areaCell: get('area'), status: get('status'),
        hours: get('hours'), club: get('club'), place: get('place'), date: get('date'), gifted: get('gifted')
      };
      var cn = get('clsnum');
      if (cn) { var m = cn.split(/[\/\-]/); rec.cls = rec.cls || (m[0] || '').trim(); rec.num = rec.num || (m[1] || '').trim(); }
      var hasKey = rec.num || rec.name || rec.sid;
      var isEmptyRow = !row.some(function (c) { return clean(c).trim(); });
      if (isEmptyRow) continue;
      // 제목 행이 반복되는 경우(페이지마다 제목) 건너뜀
      if (key(row[textCol]) === keys[textCol]) continue;
      if (!hasKey && !rec.subject && !rec.areaCell && textTrim && last) {
        // 이어지는 줄: 앞 기록에 이어 붙임
        last.text += '\n' + text;
        continue;
      }
      if (!hasKey && !textTrim) continue;
      // 빈 칸은 위 행 값으로 채움(같은 학생의 여러 과목 등)
      ['year', 'grade', 'semester', 'cls', 'num', 'name', 'sid'].forEach(function (k) {
        if (rec[k]) ff[k] = rec[k]; else if (!hasKey || k === 'year' || k === 'grade' || k === 'semester') rec[k] = ff[k];
      });
      if (hasKey) { ff.subject = rec.subject; ff.area = rec.areaCell; }
      var area = a;
      if (a === 'chang' || roles.area !== undefined) area = areaFromCell(rec.areaCell) || (a === 'chang' ? '' : a);
      rec.area = area;
      rec.text = text;
      rec.file = fileName;
      rec.sheet = sheetName;
      rec.row = r2 + 1;
      out.records.push(rec);
      last = rec;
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
      if (s.records.length || s.note) res.sheets.push(s);
    });
    return res;
  }

  function parseFile(data, fileName, XLSX) {
    var wb = XLSX.read(data, { type: 'array', cellDates: false, cellNF: false, cellText: true });
    return parseWorkbook(wb, fileName, XLSX);
  }

  var api = { parseFile: parseFile, parseWorkbook: parseWorkbook, parseSheet: parseSheet, guessArea: guessArea, clean: clean };
  root.SGB_PARSER = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
