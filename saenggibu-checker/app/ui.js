/* 생기부 점검 도우미 — 화면 */
(function () {
  'use strict';
  var R = window.SGB_RULES, P = window.SGB_PARSER, A = window.SGB_ANALYZER, XLSX = window.XLSX;
  var host = window.sgbHost || null; // Electron에서 제공 (폴더 고정, 파일 저장)
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  var state = { files: [], sheets: [], overrides: {}, result: null, view: 'student', sev: { error: true, check: true, style: true } };
  var AREA_NAME = {}; R.AREAS.forEach(function (a) { AREA_NAME[a.id] = a.name; });
  var STORE = 'sgb-settings-v1';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 3200); }
  function splitList(v) { return String(v || '').split(/[,，\n]/).map(function (x) { return x.trim(); }).filter(Boolean); }

  // ---------- 설정 ----------
  function loadSettings() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { s = {}; }
    $('#setBanned').value = s.banned || '';
    $('#setAllow').value = s.allow || '';
    if (s.dupMin !== undefined) $('#setDupMin').value = String(s.dupMin);
    $('#setStyle').checked = s.style !== false;
    state.areaSel = s.areas || null;
    if (s.theme) document.documentElement.setAttribute('data-theme', s.theme);
  }
  function saveSettings() {
    var s = {
      banned: $('#setBanned').value, allow: $('#setAllow').value, dupMin: +$('#setDupMin').value,
      style: $('#setStyle').checked, areas: selectedAreas(), theme: document.documentElement.getAttribute('data-theme') || ''
    };
    try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) { /* 저장 불가 환경 */ }
  }

  // ---------- 영역 선택 ----------
  function renderAreas() {
    var groups = {};
    R.AREAS.forEach(function (a) { (groups[a.group] = groups[a.group] || []).push(a); });
    var html = '';
    Object.keys(groups).forEach(function (g) {
      html += '<fieldset class="ag"><legend>' + esc(g) + '</legend>';
      groups[g].forEach(function (a) {
        var on = !state.areaSel || state.areaSel.indexOf(a.id) >= 0;
        html += '<label class="ac"><input type="checkbox" value="' + a.id + '"' + (on ? ' checked' : '') + '><span>' + esc(a.name) + '</span><small>' + a.limit + '자</small><em class="cnt" data-cnt="' + a.id + '"></em></label>';
      });
      html += '</fieldset>';
    });
    $('#areaList').innerHTML = html;
    var opts = '<option value="">모든 영역</option>' + R.AREAS.map(function (a) { return '<option value="' + a.id + '">' + esc(a.name) + '</option>'; }).join('');
    $('#fArea').innerHTML = opts;
  }
  function selectedAreas() { return $$('#areaList input:checked').map(function (i) { return i.value; }); }

  // ---------- 파일 읽기 ----------
  function sheetKey(file, sheet) { return file + '::' + sheet; }

  function ingest(files) {
    state.sheets = [];
    files.forEach(function (f) {
      try {
        var res = P.parseFile(f.data, f.name, XLSX);
        if (!res.sheets.length) state.sheets.push({ file: f.name, sheet: '-', records: [], note: '읽을 수 있는 시트가 없습니다.', area: '' });
        res.sheets.forEach(function (s) { s.file = f.name; state.sheets.push(s); });
      } catch (e) {
        state.sheets.push({ file: f.name, sheet: '-', records: [], note: '파일을 열지 못했습니다. 암호가 걸려 있거나 엑셀 파일이 아닐 수 있습니다.', area: '' });
      }
    });
    renderFiles();
  }

  function effectiveArea(s) { var o = state.overrides[sheetKey(s.file, s.sheet)]; return o !== undefined ? o : s.area; }

  function sheetRecords(s) {
    var o = state.overrides[sheetKey(s.file, s.sheet)];
    return s.records.map(function (r) {
      var c = Object.assign({}, r);
      if (o !== undefined && o !== 'chang') c.area = o; // 사용자가 고른 영역을 모든 행에 적용 ('' 이면 제외)
      return c;
    });
  }

  function renderFiles() {
    var tb = $('#fileTable tbody');
    var html = '';
    var counts = {};
    state.sheets.forEach(function (s, idx) {
      var area = effectiveArea(s);
      var recs = sheetRecords(s);
      recs.forEach(function (r) { if (r.area) counts[r.area] = (counts[r.area] || 0) + 1; });
      var opts = '<option value="">(영역을 골라 주세요)</option>';
      if (s.area === 'chang' || (s.roles && s.roles.area !== undefined)) opts += '<option value="chang"' + (area === 'chang' ? ' selected' : '') + '>창체(영역 열에 따라 나눔)</option>';
      R.AREAS.forEach(function (a) { opts += '<option value="' + a.id + '"' + (area === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>'; });
      var status = s.note ? '<span class="st bad">' + esc(s.note) + '</span>' :
        (!area ? '<span class="st warn">영역을 골라 주세요</span>' : '<span class="st ok">읽음' + (s.areaSource ? ' (' + esc(s.areaSource) + '로 판단)' : '') + '</span>');
      html += '<tr><td class="fn">' + esc(s.file) + '</td><td>' + esc(s.sheet) + '</td><td>' +
        (s.records.length ? '<select data-idx="' + idx + '" class="areaSel">' + opts + '</select>' : '-') +
        '</td><td class="n">' + s.records.length + '</td><td>' + status + '</td></tr>';
    });
    tb.innerHTML = html;
    renderGrades();
    $('#fileTableWrap').hidden = !state.sheets.length;
    $('#fileEmpty').hidden = !!state.sheets.length;
    $$('.areaSel').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var s = state.sheets[+sel.getAttribute('data-idx')];
        state.overrides[sheetKey(s.file, s.sheet)] = sel.value;
        renderFiles();
      });
    });
    $$('[data-cnt]').forEach(function (el) { var n = counts[el.getAttribute('data-cnt')]; el.textContent = n ? n + '건' : ''; el.parentNode.classList.toggle('has', !!n); });
    updateAnalyzeBtn();
  }

  function allRecords(ignoreGrade) {
    var out = [];
    state.sheets.forEach(function (s) { sheetRecords(s).forEach(function (r) { if (r.area && r.area !== 'chang') out.push(r); }); });
    if (!ignoreGrade && state.gradeOff) out = out.filter(function (r) { return !state.gradeOff[r.grade || '-']; });
    return out;
  }

  function renderGrades() {
    var g = {};
    allRecords(true).forEach(function (r) { g[r.grade || '-'] = (g[r.grade || '-'] || 0) + 1; });
    var keys = Object.keys(g).sort();
    state.gradeOff = state.gradeOff || {};
    $('#gradeRow').hidden = keys.length < 2;
    $('#gradeList').innerHTML = keys.map(function (k) {
      return '<button type="button" class="chip grade' + (state.gradeOff[k] ? '' : ' on') + '" data-grade="' + esc(k) + '">' + (k === '-' ? '학년 없음' : esc(k) + '학년') + ' <small>' + g[k] + '건</small></button>';
    }).join('');
    document.querySelectorAll('#gradeList [data-grade]').forEach(function (b) {
      b.addEventListener('click', function () { var k = b.getAttribute('data-grade'); state.gradeOff[k] = !state.gradeOff[k]; renderGrades(); updateAnalyzeBtn(); });
    });
  }

  function updateAnalyzeBtn() {
    var recs = allRecords(), sel = selectedAreas();
    var n = recs.filter(function (r) { return sel.indexOf(r.area) >= 0; }).length;
    $('#btnAnalyze').disabled = !n;
    $('#analyzeHint').textContent = n ? '선택한 영역에서 기록 ' + n + '건을 점검합니다.' : (recs.length ? '읽은 파일에 선택한 영역의 기록이 없습니다. 영역 선택을 확인해 주세요.' : '파일을 넣고 영역을 고르면 누를 수 있어요.');
  }

  // ---------- 폴더 (Electron / 브라우저) ----------
  function readFromHost() {
    if (!host) return Promise.resolve();
    return host.readFolder().then(function (res) {
      $('#folderPath').textContent = res.folder || '폴더를 선택해 주세요';
      state.files = res.files || [];
      ingest(state.files);
      if (res.skipped && res.skipped.length) toast('열려 있거나 읽을 수 없는 파일 ' + res.skipped.length + '개는 건너뛰었습니다.');
      return res;
    }).catch(function (e) { toast('폴더를 읽지 못했습니다: ' + (e && e.message || e)); });
  }

  function readBrowserFiles(fileList) {
    var arr = Array.prototype.slice.call(fileList).filter(function (f) { return /\.(xlsx|xls|xlsm|csv)$/i.test(f.name) && !/^~\$/.test(f.name); });
    return Promise.all(arr.map(function (f) {
      return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res({ name: f.name, data: new Uint8Array(fr.result) }); }; fr.onerror = function () { res(null); }; fr.readAsArrayBuffer(f); });
    })).then(function (list) {
      state.files = state.files.concat(list.filter(Boolean));
      $('#folderPath').textContent = '고른 파일 ' + state.files.length + '개 (브라우저에서 실행 중)';
      ingest(state.files);
    });
  }

  function setupFolderUi() {
    if (host) {
      $('#btnOpenFolder').addEventListener('click', function () { host.openFolder(); });
      $('#btnChangeFolder').addEventListener('click', function () { host.chooseFolder().then(function (ok) { if (ok) readFromHost(); }); });
      $('#btnReload').addEventListener('click', function () { readFromHost().then(function () { toast('파일을 다시 읽었습니다.'); }); });
      readFromHost();
      if (host.onFolderChanged) host.onFolderChanged(function () { readFromHost(); });
    } else {
      $('#btnOpenFolder').hidden = true; $('#btnChangeFolder').hidden = true;
      $('#btnReload').textContent = '목록 비우기';
      $('#btnReload').addEventListener('click', function () { state.files = []; ingest([]); $('#folderPath').textContent = '파일을 골라 주세요'; });
      $('#pickWrap').hidden = false; $('#dropZone').hidden = false;
      $('#folderPath').textContent = '파일을 골라 주세요 (브라우저에서 실행 중)';
      $('#filePick').addEventListener('change', function (e) { readBrowserFiles(e.target.files); e.target.value = ''; });
      var dz = $('#dropZone');
      ['dragover', 'dragenter'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('on'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('on'); }); });
      document.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files) readBrowserFiles(e.dataTransfer.files); });
    }
  }

  // ---------- 분석 ----------
  function run() {
    saveSettings();
    var opt = {
      areas: selectedAreas(),
      banned: splitList($('#setBanned').value),
      allow: splitList($('#setAllow').value),
      dupMin: +$('#setDupMin').value || 5,
      noDup: +$('#setDupMin').value === 0,
      noStyle: !$('#setStyle').checked
    };
    var recs = allRecords().map(function (r) { return Object.assign({}, r); });
    state.result = A.analyze(recs, opt);
    $('#results').hidden = false;
    renderSummary();
    renderResults();
    $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderSummary() {
    var s = state.result.summary;
    var okRecs = state.result.records.filter(function (r) { return !r.issues.length; }).length;
    var html = '<div class="stat"><b>' + s.students + '</b><span>학생</span></div>' +
      '<div class="stat"><b>' + s.records + '</b><span>기록</span></div>' +
      '<div class="stat error"><b>' + s.error + '</b><span>오류</span></div>' +
      '<div class="stat check"><b>' + s.check + '</b><span>확인 필요</span></div>' +
      '<div class="stat style"><b>' + s.style + '</b><span>표기 권고</span></div>' +
      '<div class="stat ok"><b>' + okRecs + '</b><span>지적 없음</span></div>';
    var rules = Object.keys(s.byRule).map(function (k) { return { id: k, v: s.byRule[k] }; })
      .sort(function (a, b) { return ({ error: 0, check: 1, style: 2 })[a.v.sev] - ({ error: 0, check: 1, style: 2 })[b.v.sev] || b.v.count - a.v.count; });
    if (rules.length) {
      html += '<div class="top-rules"><span class="lbl">많이 나온 지적</span>' + rules.slice(0, 12).map(function (r) {
        return '<button type="button" class="tag ' + r.v.sev + '" data-rule="' + esc(r.id) + '">' + esc(r.v.title) + ' <b>' + r.v.count + '</b></button>';
      }).join('') + '</div>';
    }
    $('#summary').innerHTML = html;
    $$('#summary [data-rule]').forEach(function (b) {
      b.addEventListener('click', function () { state.view = 'rule'; state.focusRule = b.getAttribute('data-rule'); syncView(); renderResults(); });
    });
  }

  function highlight(text, issues) {
    var n = text.length, rank = new Array(n), tip = new Array(n);
    var order = { error: 3, check: 2, style: 1 };
    issues.forEach(function (i) {
      if (i.start < 0 || !state.sev[i.sev]) return;
      for (var k = i.start; k < Math.min(i.end, n); k++) {
        if (!rank[k] || order[i.sev] > order[rank[k]]) { rank[k] = i.sev; tip[k] = i.title; }
      }
    });
    var out = '', k = 0;
    while (k < n) {
      var j = k; while (j < n && rank[j] === rank[k] && tip[j] === tip[k]) j++;
      var seg = esc(text.slice(k, j)).replace(/\n/g, '<br>');
      out += rank[k] ? '<mark class="' + rank[k] + '" title="' + esc(tip[k]) + '">' + seg + '</mark>' : seg;
      k = j;
    }
    return out;
  }

  function filterOk(r, st) {
    var fa = $('#fArea').value, q = $('#fSearch').value.trim();
    if (fa && r.area !== fa) return false;
    if (q) {
      var hay = [st ? st.label : '', r.subject, r.text, AREA_NAME[r.area]].join(' ');
      if (hay.indexOf(q) < 0) return false;
    }
    var vis = r.issues.filter(function (i) { return state.sev[i.sev]; });
    if ($('#fOnlyIssues').checked && !vis.length) return false;
    return true;
  }

  function recordHtml(r, withStudent) {
    var vis = r.issues.filter(function (i) { return state.sev[i.sev]; });
    var lim = r.limitBytes || 0, pct = lim ? Math.min(100, Math.round(r.bytes / lim * 100)) : 0;
    var meter = lim ? '<span class="meter' + (r.bytes > lim ? ' over' : '') + '" title="나이스 기준 바이트"><i style="width:' + pct + '%"></i></span><span class="bytes">' + r.bytes.toLocaleString() + ' / ' + lim.toLocaleString() + 'B</span>' : '';
    var title = (r.grade ? '<span class="gchip">' + esc(r.grade) + '학년' + (r.year ? ' · ' + esc(r.year) : '') + '</span> ' : '') + esc(AREA_NAME[r.area] || r.area) + (r.subject ? ' · ' + esc(r.subject) : '') + (r.semester ? ' · ' + esc(r.semester) + '학기' : '') + (r.club ? ' · ' + esc(r.club) : '') + (r.hope ? ' · 희망분야: ' + esc(r.hope) : '');
    var h = '<article class="rec">';
    h += '<div class="rec-h">' + (withStudent ? '<b class="who">' + esc(withStudent) + '</b>' : '') + '<span class="area">' + title + '</span>' + meter +
      '<button type="button" class="btn text sm copy" data-copy="1" title="원문 복사">복사</button></div>';
    h += '<div class="txt">' + (r.text ? highlight(r.text, vis) : '<span class="muted">(내용 없음)</span>') + '</div>';
    if (vis.length) {
      // 같은 지적은 한 줄로 묶음
      var groups = [], gmap = {};
      vis.forEach(function (i) {
        var k = i.sev + '|' + i.rule;
        if (!gmap[k]) { gmap[k] = { sev: i.sev, title: i.title, why: i.why, fix: i.fix, ref: i.ref, found: [], n: 0 }; groups.push(gmap[k]); }
        gmap[k].n++;
        var f = (i.found || '').trim();
        if (f && gmap[k].found.indexOf(f) < 0) gmap[k].found.push(f);
      });
      h += '<ul class="iss">' + groups.map(function (i) {
        var fq = i.found.slice(0, 6).map(function (f) { return '<q>' + esc(f) + '</q>'; }).join(' ') + (i.found.length > 6 ? ' …' : '');
        return '<li class="' + i.sev + '"><span class="sv">' + R.SEV[i.sev].label + '</span><div><b>' + esc(i.title) + '</b>' + (i.n > 1 ? ' <small>(' + i.n + '곳)</small>' : '') + (fq ? ' ' + fq : '') +
          '<p>' + esc(i.why) + '</p><p class="fix">→ ' + esc(i.fix) + '</p>' + (i.ref ? '<p class="ref">근거: ' + esc(i.ref) + '</p>' : '') + '</div></li>';
      }).join('') + '</ul>';
    } else {
      h += '<p class="okline">✓ 지적 사항이 없습니다.</p>';
    }
    h += '<p class="src">' + esc(r.file) + ' · ' + esc(r.sheet) + ' ' + r.row + '행</p>';
    return h + '</article>';
  }

  function renderResults() {
    var res = state.result; if (!res) return;
    var box = $('#resList'), html = '';
    if (state.view === 'student') {
      res.students.forEach(function (st) {
        var recs = st.records.filter(function (r) { return filterOk(r, st); });
        if (!recs.length) return;
        var c = { error: 0, check: 0, style: 0 };
        st.records.forEach(function (r) { r.issues.forEach(function (i) { c[i.sev]++; }); });
        html += '<details class="stu" open><summary><b>' + esc(st.label) + '</b>' +
          (c.error ? '<span class="pill error">오류 ' + c.error + '</span>' : '') +
          (c.check ? '<span class="pill check">확인 ' + c.check + '</span>' : '') +
          (c.style ? '<span class="pill style">표기 ' + c.style + '</span>' : '') +
          (!c.error && !c.check && !c.style ? '<span class="pill ok">지적 없음</span>' : '') + '</summary>' +
          recs.map(function (r) { return recordHtml(r); }).join('') + '</details>';
      });
    } else {
      var byRule = {};
      res.students.forEach(function (st) {
        st.records.forEach(function (r) {
          if (!filterOk(r, st)) return;
          r.issues.forEach(function (i) {
            if (!state.sev[i.sev]) return;
            var g = byRule[i.rule] = byRule[i.rule] || { title: i.title, sev: i.sev, why: i.why, ref: i.ref, items: [] };
            g.items.push({ st: st, r: r, i: i });
          });
        });
      });
      var keys = Object.keys(byRule).sort(function (a, b) { return ({ error: 0, check: 1, style: 2 })[byRule[a].sev] - ({ error: 0, check: 1, style: 2 })[byRule[b].sev] || byRule[b].items.length - byRule[a].items.length; });
      if (state.focusRule && byRule[state.focusRule]) { keys.splice(keys.indexOf(state.focusRule), 1); keys.unshift(state.focusRule); }
      keys.forEach(function (k) {
        var g = byRule[k];
        html += '<details class="stu rule"' + (k === state.focusRule || keys.length <= 3 ? ' open' : '') + '><summary><span class="pill ' + g.sev + '">' + R.SEV[g.sev].label + '</span><b>' + esc(g.title) + '</b><span class="muted">' + g.items.length + '건</span></summary>' +
          '<p class="rule-why">' + esc(g.why) + (g.ref ? ' <span class="ref">(' + esc(g.ref) + ')</span>' : '') + '</p><table class="tbl small"><thead><tr><th>학생</th><th>영역·과목</th><th>해당 표현</th><th>수정 제안</th></tr></thead><tbody>' +
          g.items.map(function (x) {
            var ctx = x.i.start >= 0 ? esc(x.r.text.slice(Math.max(0, x.i.start - 18), x.i.start)) + '<mark class="' + x.i.sev + '">' + esc(x.r.text.slice(x.i.start, x.i.end)) + '</mark>' + esc(x.r.text.slice(x.i.end, x.i.end + 18)) : esc(x.i.why);
            return '<tr><td>' + esc(x.st.label) + '</td><td>' + esc(AREA_NAME[x.r.area]) + (x.r.subject ? ' · ' + esc(x.r.subject) : '') + '</td><td class="ctx">' + ctx + '</td><td>' + esc(x.i.fix) + '</td></tr>';
          }).join('') + '</tbody></table></details>';
      });
      state.focusRule = null;
    }
    box.innerHTML = html || '<p class="empty">조건에 맞는 결과가 없습니다. 🎉</p>';
    $$('#resList [data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.closest('.rec').querySelector('.txt').innerText;
        if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('원문을 복사했습니다.'); });
      });
    });
  }

  function syncView() {
    $$('.seg button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-view') === state.view); });
  }

  // ---------- 보고서 ----------
  function exportXlsx() {
    var res = state.result; if (!res) return;
    var rows = [['기록 학년', '반', '번호', '성명', '학생개인번호', '영역', '과목', '구분', '지적 항목', '해당 표현', '설명', '수정 제안', '근거', '바이트', '원문', '파일', '행']];
    res.students.forEach(function (st) {
      st.records.forEach(function (r) {
        if (!r.issues.length) {
          rows.push([r.grade, r.cls, r.num, r.name, r.sid, AREA_NAME[r.area], r.subject, '지적 없음', '', '', '', '', '', r.bytes, r.text, r.file, r.row]);
        }
        r.issues.forEach(function (i) {
          rows.push([r.grade, r.cls, r.num, r.name, r.sid, AREA_NAME[r.area], r.subject, R.SEV[i.sev].label, i.title, i.found, i.why, i.fix, i.ref, r.bytes, r.text, r.file, r.row]);
        });
      });
    });
    var s = res.summary;
    var sum = [['생기부 점검 결과 요약'], ['점검 기준', R.VERSION], ['점검 일시', new Date().toLocaleString('ko-KR')], [],
      ['학생 수', s.students], ['기록 수', s.records], ['오류', s.error], ['확인 필요', s.check], ['표기 권고', s.style], [], ['지적 항목', '구분', '건수']];
    Object.keys(s.byRule).forEach(function (k) { sum.push([s.byRule[k].title, R.SEV[s.byRule[k].sev].label, s.byRule[k].count]); });
    sum.push([], ['영역', '기록 수', '오류', '확인 필요', '표기 권고']);
    Object.keys(s.byArea).forEach(function (k) { var b = s.byArea[k]; sum.push([AREA_NAME[k], b.records, b.error, b.check, b.style]); });
    var wb = XLSX.utils.book_new();
    var ws1 = XLSX.utils.aoa_to_sheet(sum); ws1['!cols'] = [{ wch: 24 }, { wch: 40 }, { wch: 10 }];
    var ws2 = XLSX.utils.aoa_to_sheet(rows);
    ws2['!cols'] = [4, 4, 4, 8, 12, 18, 14, 8, 16, 18, 40, 40, 30, 7, 60, 24, 5].map(function (w) { return { wch: w }; });
    ws2['!autofilter'] = { ref: 'A1:Q' + rows.length };
    XLSX.utils.book_append_sheet(wb, ws1, '요약');
    XLSX.utils.book_append_sheet(wb, ws2, '점검결과');
    var d = new Date(), stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '_' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
    var name = '생기부점검결과_' + stamp + '.xlsx';
    var buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    if (host && host.saveFile) {
      host.saveFile(name, new Uint8Array(buf)).then(function (p) { if (p) toast('저장했습니다: ' + p); });
    } else {
      var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  }

  // ---------- 시작 ----------
  function init() {
    $('#ruleVersion').textContent = R.VERSION;
    loadSettings();
    renderAreas();
    setupFolderUi();
    $('#areaList').addEventListener('change', function () { saveSettings(); updateAnalyzeBtn(); });
    $('#btnAllAreas').addEventListener('click', function () { $$('#areaList input').forEach(function (i) { i.checked = true; }); saveSettings(); updateAnalyzeBtn(); });
    $('#btnNoAreas').addEventListener('click', function () { $$('#areaList input').forEach(function (i) { i.checked = false; }); saveSettings(); updateAnalyzeBtn(); });
    $('#btnLoadedAreas').addEventListener('click', function () {
      var have = {}; allRecords().forEach(function (r) { have[r.area] = true; });
      $$('#areaList input').forEach(function (i) { i.checked = !!have[i.value]; }); saveSettings(); updateAnalyzeBtn();
    });
    ['#setBanned', '#setAllow', '#setDupMin', '#setStyle'].forEach(function (s) { $(s).addEventListener('change', saveSettings); });
    $('#btnAnalyze').addEventListener('click', run);
    $('#btnExport').addEventListener('click', exportXlsx);
    $('#btnPrint').addEventListener('click', function () { $$('#resList details').forEach(function (d) { d.open = true; }); window.print(); });
    $$('.seg button').forEach(function (b) { b.addEventListener('click', function () { state.view = b.getAttribute('data-view'); syncView(); renderResults(); }); });
    $$('#sevChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { var s = b.getAttribute('data-sev'); state.sev[s] = !state.sev[s]; b.classList.toggle('on', state.sev[s]); renderResults(); });
    });
    ['#fArea', '#fOnlyIssues'].forEach(function (s) { $(s).addEventListener('change', renderResults); });
    var tmr; $('#fSearch').addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(renderResults, 200); });
    $('#btnTheme').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      var dark = cur ? cur === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark'); saveSettings();
    });
    if (!host) $('#guide').open = true;
  }
  document.addEventListener('DOMContentLoaded', init);
})();
