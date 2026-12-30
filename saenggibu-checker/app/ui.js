/* 생기부 점검 도우미 — 화면 */
(function () {
  'use strict';
  var R = window.SGB_RULES, P = window.SGB_PARSER, A = window.SGB_ANALYZER, C = window.SGB_CHECKLIST, XLSX = window.XLSX;
  var host = window.sgbHost || null; // Electron에서 제공 (파일 저장, 업데이트)
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  var state = { files: [], picked: [], fileOff: {}, pdfData: {}, sheets: [], overrides: {}, result: null, view: 'student', sev: { error: true, check: true, style: true } };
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
    state.role = ['subject', 'homeroom', 'all'].indexOf(s.role) >= 0 ? s.role : 'all';
    state.items = Array.isArray(s.items) ? s.items.filter(function (id) { return C.ITEMS.some(function (it) { return it.id === id; }); }) : C.presetIds('all');
    if (Array.isArray(s.knownItems)) C.ITEMS.forEach(function (it) { if (s.knownItems.indexOf(it.id) < 0 && state.items.indexOf(it.id) < 0) state.items.push(it.id); });
    if (s.theme) document.documentElement.setAttribute('data-theme', s.theme);
  }
  function saveSettings() {
    var s = {
      banned: $('#setBanned').value, allow: $('#setAllow').value, dupMin: +$('#setDupMin').value,
      style: $('#setStyle').checked, role: state.role, areas: selectedAreas(), items: state.items, knownItems: C.ITEMS.map(function (it) { return it.id; }), theme: document.documentElement.getAttribute('data-theme') || ''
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
  function selectedAreas() { return $$('#areaList label.ac:not([hidden]) input:checked').map(function (i) { return i.value; }); }

  // ---------- 사용자 구분 (교과 담당 / 담임 / 전체) ----------
  var ALL_AREA_IDS = R.AREAS.map(function (a) { return a.id; });
  var ALL_SEC_IDS = C.SECTIONS.map(function (x) { return x.id; });
  // 관리자가 더한 구분은 고른 메뉴(roles)에만 보임
  function customFor(r) { return C.SECTIONS.filter(function (x) { return x.custom && (x.roles || []).indexOf(r) >= 0; }).map(function (x) { return x.id; }); }
  var ROLES = {
    subject: { areas: ['seteuk', 'gaein'], secs: ['s1', 's2', 's3', 's11'].concat(customFor('subject')) },
    homeroom: { areas: ALL_AREA_IDS.filter(function (a) { return a !== 'seteuk' && a !== 'gaein'; }), secs: ALL_SEC_IDS.filter(function (x) { var sec = C.SECTIONS.filter(function (y) { return y.id === x; })[0]; return x !== 's11' && (!sec.custom || customFor('homeroom').indexOf(x) >= 0); }) },
    all: { areas: ALL_AREA_IDS, secs: ALL_SEC_IDS }
  };
  function role() { return ROLES[state.role] || ROLES.all; }
  function roleItemIds() {
    var ids = []; C.SECTIONS.forEach(function (sec) { if (role().secs.indexOf(sec.id) >= 0) sec.items.forEach(function (it) { ids.push(it.id); }); });
    return ids;
  }
  function applyRole(reset) {
    var r = role();
    $$('#roleSeg [data-role]').forEach(function (b) { var on = b.getAttribute('data-role') === state.role; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#areaList label.ac').forEach(function (l) {
      var inp = l.querySelector('input'), show = r.areas.indexOf(inp.value) >= 0;
      l.hidden = !show; if (!show) inp.checked = false; else if (reset) inp.checked = true;
    });
    $$('#areaList fieldset.ag').forEach(function (f) { f.hidden = !f.querySelector('label.ac:not([hidden])'); });
    $$('#fArea option').forEach(function (o) { if (o.value) o.hidden = r.areas.indexOf(o.value) < 0; });
    $$('#guide [data-for]').forEach(function (li) { li.hidden = state.role !== 'all' && li.getAttribute('data-for') !== state.role; });
    var allowed = roleItemIds();
    if (reset) state.items = allowed.slice();
    else state.items = state.items.filter(function (id) { return allowed.indexOf(id) >= 0; });
    $('#roleNote').textContent = state.role === 'subject' ? '교과 세특(과목별·개인별)과 공통 기재 원칙을 점검합니다' : state.role === 'homeroom' ? '인적·학적, 출결, 수상·자격, 창체, 독서, 행동특성 및 종합의견을 점검합니다' : '생기부 모든 영역을 점검합니다';
    renderItems(); saveSettings(); updateAnalyzeBtn();
  }

  // ---------- 파일 읽기 ----------
  function sheetKey(file, sheet) { return file + '::' + sheet; }

  // PDF 한글 글꼴 정보(CMap)를 앱 안에서 읽기
  function CmapFactory() {}
  CmapFactory.prototype.fetch = function (o) {
    return host.readCmap(o.name).then(function (d) {
      if (!d) throw new Error('CMap 없음: ' + o.name);
      return { cMapData: new Uint8Array(d), compressionType: 1 };
    });
  };
  function pdfOpts() { return host && host.readCmap ? { CMapReaderFactory: CmapFactory } : { cMapUrl: 'vendor/cmaps/' }; }
  function isPdf(name) { return /\.pdf$/i.test(name); }
  var ingestSeq = 0;
  function ingest(files) {
    var seq = ++ingestSeq, sheets = [];
    state.pdfData = {};
    var jobs = files.map(function (f) {
      if (isPdf(f.name)) {
        if (!window.pdfjsLib || !window.SGB_PDF) return Promise.resolve([{ file: f.name, sheet: '-', records: [], note: 'PDF 읽기 도구를 불러오지 못했습니다.', area: '' }]);
        state.pdfData[f.name] = f.data;
        return window.SGB_PDF.parsePdf(new Uint8Array(f.data), f.name, window.pdfjsLib, pdfOpts()).then(function (res) {
          res.sheets.forEach(function (s) { s.file = f.name; s.pdf = true; });
          return res.sheets;
        }).catch(function () { return [{ file: f.name, sheet: '-', records: [], note: 'PDF를 열지 못했습니다. 암호가 걸려 있거나 손상된 파일일 수 있습니다.', area: '' }]; });
      }
      try {
        var res = P.parseFile(f.data, f.name, XLSX);
        if (!res.sheets.length) return Promise.resolve([{ file: f.name, sheet: '-', records: [], note: '읽을 수 있는 시트가 없습니다.', area: '' }]);
        res.sheets.forEach(function (s) { s.file = f.name; });
        return Promise.resolve(res.sheets);
      } catch (e) {
        return Promise.resolve([{ file: f.name, sheet: '-', records: [], note: '파일을 열지 못했습니다. 암호가 걸려 있거나 엑셀 파일이 아닐 수 있습니다.', area: '' }]);
      }
    });
    if (files.some(function (f) { return isPdf(f.name); })) toast('PDF를 읽는 중입니다…');
    return Promise.all(jobs).then(function (lists) {
      if (seq !== ingestSeq) return; // 그 사이 다시 읽기를 눌렀으면 버림
      lists.forEach(function (l) { sheets = sheets.concat(l); });
      state.sheets = sheets;
      renderFiles();
    });
  }
  function allFiles() {
    var names = {}, out = [];
    state.files.concat(state.picked).forEach(function (f) { if (!names[f.name]) { names[f.name] = true; out.push(f); } });
    return out;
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
      if (s.area === 'chang' || (s.roles && s.roles.area !== undefined)) opts += '<option value="chang"' + (area === 'chang' ? ' selected' : '') + '>영역에 따라 나눔(창체·여러 영역)</option>';
      R.AREAS.forEach(function (a) { opts += '<option value="' + a.id + '"' + (area === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>'; });
      var status = s.note ? '<span class="st bad">' + esc(s.note) + '</span>' :
        (!area ? '<span class="st warn">영역을 골라 주세요</span>' : '<span class="st ok">읽음' + (s.areaSource ? ' (' + esc(s.areaSource) + '로 판단)' : '') + '</span>');
      var off = !!state.fileOff[s.file], firstOfFile = !idx || state.sheets[idx - 1].file !== s.file;
      html += '<tr class="' + (off ? 'off' : '') + '"><td class="chk">' + (firstOfFile ? '<input type="checkbox" class="fileChk" data-file="' + esc(s.file) + '"' + (off ? '' : ' checked') + ' title="이 파일 점검하기">' : '') + '</td><td class="fn">' + (s.pdf ? '<span class="ftype pdf">PDF</span> ' : '<span class="ftype xls">엑셀</span> ') + esc(s.file) + (state.picked.some(function (f) { return f.name === s.file; }) ? ' <small class="muted">(고른 파일)</small>' : '') + '</td><td>' + esc(s.sheet) + '</td><td>' +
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
    $$('.fileChk').forEach(function (c) {
      c.addEventListener('change', function () { state.fileOff[c.getAttribute('data-file')] = !c.checked; renderFiles(); });
    });
    var files = {}; state.sheets.forEach(function (s) { files[s.file] = true; });
    var nOn = Object.keys(files).filter(function (f) { return !state.fileOff[f]; }).length;
    $('#fileAll').checked = nOn === Object.keys(files).length;
    $('#fileAll').indeterminate = nOn > 0 && nOn < Object.keys(files).length;
    $$('[data-cnt]').forEach(function (el) { var n = counts[el.getAttribute('data-cnt')]; el.textContent = n ? n + '건' : ''; el.parentNode.classList.toggle('has', !!n); });
    updateAnalyzeBtn();
  }

  function allRecords(ignoreGrade) {
    var out = [];
    state.sheets.forEach(function (s) { if (state.fileOff[s.file]) return; sheetRecords(s).forEach(function (r) { if (r.area && r.area !== 'chang') out.push(r); }); });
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
    $('#analyzeHint').textContent = n ? '선택한 영역에서 기록 ' + n + '건을 점검합니다.' : (recs.length ? '읽은 파일에 선택한 영역의 기록이 없습니다. 영역 선택을 확인해 주세요.' : '파일을 불러오고 영역을 고르면 누를 수 있어요.');
  }

  // ---------- 파일 불러오기 (설치 프로그램·웹 버전 같은 방식) ----------
  function readBrowserFiles(fileList) {
    var arr = Array.prototype.slice.call(fileList).filter(function (f) { return /\.(xlsx|xls|xlsm|csv|pdf)$/i.test(f.name) && !/^~\$/.test(f.name); });
    return Promise.all(arr.map(function (f) {
      return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res({ name: f.name, data: new Uint8Array(fr.result) }); }; fr.onerror = function () { res(null); }; fr.readAsArrayBuffer(f); });
    })).then(function (list) {
      var add = list.filter(Boolean), names = add.map(function (f) { return f.name; });
      state.files = state.files.filter(function (f) { return names.indexOf(f.name) < 0; }).concat(add);
      names.forEach(function (n) { state.fileOff[n] = false; });
      $('#folderPath').textContent = '불러온 파일 ' + state.files.length + '개';
      return ingest(allFiles()).then(function () { if (add.length) toast('파일 ' + add.length + '개를 읽었습니다.'); });
    });
  }

  function setupFolderUi() {
    $('#btnReload').addEventListener('click', function () { state.files = []; state.picked = []; ingest([]); $('#folderPath').textContent = '아직 불러온 파일이 없습니다.'; });
    $('#filePick').addEventListener('change', function (e) { readBrowserFiles(e.target.files); e.target.value = ''; });
    var dz = $('#dropZone');
    ['dragover', 'dragenter'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('on'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('on'); }); });
    document.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files) readBrowserFiles(e.dataTransfer.files); });
  }

  // ---------- 점검 항목 ----------
  var MODE_LABEL = { auto: '자동', part: '일부 자동', manual: '직접 확인' };
  function tagHtml(it) {
    return (it.tags.indexOf('star') >= 0 ? '<span class="tag star" title="학교생활기록부 종합지원포털 필수 점검 체크리스트">필수</span>' : '') +
      (it.tags.indexOf('err9') >= 0 ? '<span class="tag err9" title="현장지원단 연수 자료의 자주 나타나는 오류 9가지">자주 오류</span>' : '') +
      (it.tags.indexOf('edu') >= 0 ? '<span class="tag edu" title="교육청(현장지원단) 항목별 점검 내용 및 작성 기준에서 더한 항목">교육청</span>' : '');
  }
  function renderItems() {
    $('#presetRow').innerHTML = C.PRESETS.map(function (p) { return '<button type="button" class="btn text" data-preset="' + p.id + '">' + esc(p.label) + '</button>'; }).join('');
    var open = {}; $$('#itemList details').forEach(function (d) { if (d.open) open[d.getAttribute('data-sec')] = true; });
    var html = '';
    C.SECTIONS.forEach(function (sec) {
      if (role().secs.indexOf(sec.id) < 0) return;
      var n = sec.items.filter(function (it) { return state.items.indexOf(it.id) >= 0; }).length;
      html += '<details class="isec" data-sec="' + sec.id + '"' + (open[sec.id] ? ' open' : '') + '><summary><input type="checkbox" class="secAll" data-sec="' + sec.id + '"' + (n === sec.items.length ? ' checked' : '') + '> <b>' + esc(sec.no) + '. ' + esc(sec.title) + '</b> <span class="muted">' + n + '/' + sec.items.length + '</span></summary><ul>';
      sec.items.forEach(function (it) {
        html += '<li><label><input type="checkbox" class="itemChk" value="' + it.id + '"' + (state.items.indexOf(it.id) >= 0 ? ' checked' : '') + '>' +
          '<span class="ino">' + esc(it.no) + '</span><span class="ititle">' + esc(it.title) + tagHtml(it) + '</span>' +
          '<span class="mode ' + it.mode + '">' + MODE_LABEL[it.mode] + '</span><span class="iref">' + esc(it.ref) + '</span></label></li>';
      });
      html += '</ul></details>';
    });
    $('#itemList').innerHTML = html;
    var cnt = { auto: 0, part: 0, manual: 0 };
    C.ITEMS.forEach(function (it) { if (state.items.indexOf(it.id) >= 0) cnt[it.mode]++; });
    $('#itemCount').textContent = '선택 ' + state.items.length + '/' + roleItemIds().length + '개 (자동 ' + cnt.auto + ', 일부 자동 ' + cnt.part + ', 직접 확인 ' + cnt.manual + ')';
    $$('#presetRow [data-preset]').forEach(function (b) {
      b.addEventListener('click', function () { var ok = roleItemIds(); state.items = C.presetIds(b.getAttribute('data-preset')).filter(function (id) { return ok.indexOf(id) >= 0; }); saveSettings(); renderItems(); });
    });
    $$('#itemList .itemChk').forEach(function (c) {
      c.addEventListener('change', function () {
        var id = c.value, i = state.items.indexOf(id);
        if (c.checked && i < 0) state.items.push(id); else if (!c.checked && i >= 0) state.items.splice(i, 1);
        saveSettings(); renderItems();
      });
    });
    $$('#itemList .secAll').forEach(function (c) {
      c.addEventListener('click', function (e) { e.stopPropagation(); });
      c.addEventListener('change', function () {
        var sec = C.SECTIONS.filter(function (x) { return x.id === c.getAttribute('data-sec'); })[0];
        sec.items.forEach(function (it) {
          var i = state.items.indexOf(it.id);
          if (c.checked && i < 0) state.items.push(it.id); else if (!c.checked && i >= 0) state.items.splice(i, 1);
        });
        saveSettings(); renderItems();
      });
    });
  }
  function manualItems() {
    return C.ITEMS.filter(function (it) { return it.mode !== 'auto' && it.how && state.items.indexOf(it.id) >= 0; });
  }
  function renderManual() {
    var list = manualItems();
    $('#manualBox').hidden = !list.length;
    $('#manualSum').textContent = '직접 확인 목록 (' + list.length + '개): 엑셀만으로는 알 수 없어 서류·나이스 화면에서 확인할 항목';
    $('#manualList').innerHTML = '<ul class="mlist">' + list.map(function (it) {
      return '<li><span class="box">☐</span><div><b>' + esc(it.no) + ' ' + esc(it.title) + '</b>' + tagHtml(it) + ' <span class="mode ' + it.mode + '">' + MODE_LABEL[it.mode] + '</span><p>' + esc(it.how) + ' <span class="ref">(' + esc(it.ref) + ')</span></p></div></li>';
    }).join('') + '</ul>';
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
      noStyle: !$('#setStyle').checked,
      disabled: C.disabledRules(state.items)
    };
    var recs = allRecords().map(function (r) { return Object.assign({}, r); });
    state.result = A.analyze(recs, opt);
    state.result.records.forEach(function (r, i) { r._i = i; });
    $('#results').hidden = false;
    renderSummary();
    renderManual();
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
        if (!gmap[k]) { gmap[k] = { sev: i.sev, no: C.RULE_NO[i.rule] || '', title: i.title, why: i.why, fix: i.fix, ref: i.ref, found: [], n: 0 }; groups.push(gmap[k]); }
        gmap[k].n++;
        var f = (i.found || '').trim();
        if (f && gmap[k].found.indexOf(f) < 0) gmap[k].found.push(f);
      });
      h += '<ul class="iss">' + groups.map(function (i) {
        var fq = i.found.slice(0, 6).map(function (f) { return '<q>' + esc(f) + '</q>'; }).join(' ') + (i.found.length > 6 ? ' …' : '');
        return '<li class="' + i.sev + '"><span class="sv">' + R.SEV[i.sev].label + '</span><div>' + (i.no ? '<span class="ino">' + esc(i.no) + '</span>' : '') + '<b>' + esc(i.title) + '</b>' + (i.n > 1 ? ' <small>(' + i.n + '곳)</small>' : '') + (fq ? ' ' + fq : '') +
          '<p>' + esc(i.why) + '</p><p class="fix">→ ' + esc(i.fix) + '</p>' + (i.ref ? '<p class="ref">근거: ' + esc(i.ref) + '</p>' : '') + '</div></li>';
      }).join('') + '</ul>';
    } else {
      h += '<p class="okline">✓ 지적 사항이 없습니다.</p>';
    }
    h += '<p class="src"><span class="loc">📍 ' + esc(srcLabel(r)) + '</span> <button type="button" class="btn text sm" data-src="' + r._i + '">원본에서 보기</button></p>';
    return h + '</article>';
  }

  // ---------- 원본 위치 ----------
  function colName(n) { var s = ''; n = (n || 0) + 1; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function srcLabel(r) {
    if (r.page) return r.file + ' · ' + r.page + (r.pageEnd && r.pageEnd !== r.page ? '~' + r.pageEnd : '') + '쪽';
    if (!r.row) return r.file;
    var c = r.col >= 0 && r.col !== undefined ? colName(r.col) : '';
    return r.file + ' · ' + r.sheet + ' 시트 · ' + (c ? c + r.row + (r.rowEnd && r.rowEnd !== r.row ? '~' + c + r.rowEnd : '') + ' 칸' : r.row + '행');
  }
  function markFound(text, issues) {
    var marks = [];
    issues.forEach(function (i) {
      var f = String(i.found || '').trim();
      if (f.length < 2) return;
      var at = text.indexOf(f);
      while (at >= 0) { marks.push([at, at + f.length, i.sev]); at = text.indexOf(f, at + f.length); }
    });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var out = '', pos = 0;
    marks.forEach(function (m) { if (m[0] < pos) return; out += esc(text.slice(pos, m[0])) + '<mark class="' + m[2] + '">' + esc(text.slice(m[0], m[1])) + '</mark>'; pos = m[1]; });
    return out + esc(text.slice(pos));
  }
  function openSource(r) {
    $('#srcTitle').textContent = '원본 보기: ' + srcLabel(r);
    $('#srcSub').textContent = '노란 칸이 이 기록이 있는 곳이고, 색칠한 글자가 지적된 표현입니다.';
    var body = $('#srcBody');
    body.innerHTML = '';
    $('#srcModal').hidden = false;
    var sheet = state.sheets.filter(function (s) { return s.file === r.file && (s.sheet === r.sheet || s.pdf); })[0];
    if (r.page && state.pdfData[r.file] && window.pdfjsLib) { $('#srcSub').textContent = 'PDF 원본 쪽입니다. 색칠한 글자가 지적된 표현입니다(빨강 오류, 노랑 확인 필요, 파랑 표기 권고).'; renderPdfPages(r, body); return; }
    if (!sheet || !sheet.rows) { body.innerHTML = '<p class="muted">원본을 표시할 수 없습니다.</p>'; return; }
    var rows = sheet.rows, from = Math.max(0, r.row - 1 - 3), to = Math.min(rows.length, (r.rowEnd || r.row) + 3);
    var ncol = 0; rows.slice(from, to).concat([rows[sheet.headerRow] || []]).forEach(function (rw) { ncol = Math.max(ncol, rw.length); });
    var h = '<table class="tbl sheet"><thead><tr><th></th>';
    for (var c = 0; c < ncol; c++) h += '<th>' + colName(c) + '</th>';
    h += '</tr></thead><tbody>';
    var addRow = function (ri, cls) {
      var rw = rows[ri] || [];
      h += '<tr class="' + (cls || '') + '"><th>' + (ri + 1) + '</th>';
      for (var c2 = 0; c2 < ncol; c2++) {
        var v = P.clean(rw[c2] == null ? '' : String(rw[c2]));
        var hit = ri >= r.row - 1 && ri <= (r.rowEnd || r.row) - 1;
        var isText = c2 === r.col;
        h += '<td class="' + (hit ? 'hitrow' : '') + (hit && isText ? ' hit' : '') + '">' + (hit && isText ? markFound(v, r.issues) : esc(v.length > 400 ? v.slice(0, 400) + '…' : v)) + '</td>';
      }
      h += '</tr>';
    };
    if (sheet.headerRow >= 0 && sheet.headerRow < from) { addRow(sheet.headerRow, 'hdr'); if (sheet.headerRow + 1 < from) h += '<tr><th>⋮</th><td colspan="' + ncol + '"></td></tr>'; }
    for (var ri = from; ri < to; ri++) addRow(ri, ri === sheet.headerRow ? 'hdr' : '');
    body.innerHTML = h + '</tbody></table>';
    var first = body.querySelector('td.hit'); if (first) first.scrollIntoView({ block: 'center' });
  }
  function renderPdfPages(r, body) {
    var data = state.pdfData[r.file], pages = [];
    for (var p = r.page; p <= (r.pageEnd || r.page); p++) pages.push(p);
    var opts = { data: new Uint8Array(data), isEvalSupported: false, disableFontFace: true, verbosity: 0 };
    var po = pdfOpts(); if (po.CMapReaderFactory) opts.CMapReaderFactory = po.CMapReaderFactory; else { opts.cMapUrl = po.cMapUrl; opts.cMapPacked = true; }
    // 지적 표현과 기록 첫머리를 찾을 단서 (띄어쓰기는 무시)
    var keys = [];
    r.issues.forEach(function (i) { var f = String(i.found || '').replace(/\s/g, ''); if (f.length >= 2) keys.push({ k: f.slice(0, 12), sev: i.sev }); });
    var head = String(r.text || '').replace(/\s/g, '').slice(0, 10);
    window.pdfjsLib.getDocument(opts).promise.then(function (doc) {
      return pages.reduce(function (chain, pn) {
        return chain.then(function () {
          return doc.getPage(pn).then(function (pg) {
            var vp = pg.getViewport({ scale: 1.4 });
            var wrap = document.createElement('div'); wrap.className = 'pdfpage';
            var cap = document.createElement('p'); cap.className = 'muted'; cap.textContent = pn + '쪽'; wrap.appendChild(cap);
            var cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; wrap.appendChild(cv);
            body.appendChild(wrap);
            var ctx = cv.getContext('2d');
            return pg.render({ canvasContext: ctx, viewport: vp }).promise.then(function () { return pg.getTextContent(); }).then(function (tc) {
              var color = { error: 'rgba(179,38,30,.35)', check: 'rgba(230,160,0,.38)', style: 'rgba(30,110,200,.28)', start: 'rgba(255,230,0,.45)' };
              var firstY = null, startDone = false;
              tc.items.forEach(function (it) {
                var s = String(it.str || '').replace(/\s/g, ''); if (!s) return;
                var hitSev = null;
                keys.forEach(function (k) { if (!hitSev && s.length >= 2 && (s.indexOf(k.k) >= 0 || (k.k.length > 4 && s.length >= 4 && s.length < k.k.length && k.k.indexOf(s) >= 0))) hitSev = k.sev; });
                if (!hitSev && !startDone && head.length >= 6 && s.length >= 6 && s.indexOf(head.slice(0, Math.min(head.length, s.length, 10))) === 0 && pn === r.page) { hitSev = 'start'; startDone = true; }
                if (!hitSev) return;
                var t = window.pdfjsLib.Util.transform(vp.transform, it.transform);
                var hgt = Math.hypot(t[2], t[3]) || 12, x = t[4], y = t[5] - hgt, w = it.width * vp.scale;
                ctx.fillStyle = color[hitSev]; ctx.fillRect(x - 2, y - 2, w + 4, hgt + 5);
                if (firstY === null) firstY = y;
              });
              if (firstY !== null && pn === r.page) setTimeout(function () { body.scrollTop = wrap.offsetTop + firstY - 80; }, 30);
            });
          });
        });
      }, Promise.resolve()).then(function () { doc.destroy(); });
    }).catch(function () { body.innerHTML = '<p class="muted">PDF 쪽을 그리지 못했습니다.</p>'; });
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
        html += '<details class="stu rule"' + (k === state.focusRule || keys.length <= 3 ? ' open' : '') + '><summary><span class="pill ' + g.sev + '">' + R.SEV[g.sev].label + '</span>' + (C.RULE_NO[k] ? '<span class="ino">' + esc(C.RULE_NO[k]) + '</span>' : '') + '<b>' + esc(g.title) + '</b><span class="muted">' + g.items.length + '건</span></summary>' +
          '<p class="rule-why">' + esc(g.why) + (g.ref ? ' <span class="ref">(' + esc(g.ref) + ')</span>' : '') + '</p><table class="tbl small"><thead><tr><th>학생</th><th>영역·과목</th><th>해당 표현</th><th>수정 제안</th></tr></thead><tbody>' +
          g.items.map(function (x) {
            var ctx = x.i.start >= 0 ? esc(x.r.text.slice(Math.max(0, x.i.start - 18), x.i.start)) + '<mark class="' + x.i.sev + '">' + esc(x.r.text.slice(x.i.start, x.i.end)) + '</mark>' + esc(x.r.text.slice(x.i.end, x.i.end + 18)) : esc(x.i.why);
            return '<tr><td>' + esc(x.st.label) + '</td><td>' + esc(AREA_NAME[x.r.area]) + (x.r.subject ? ' · ' + esc(x.r.subject) : '') + '</td><td class="ctx">' + ctx + '</td><td>' + esc(x.i.fix) + '</td></tr>';
          }).join('') + '</tbody></table></details>';
      });
      state.focusRule = null;
    }
    box.innerHTML = html || '<p class="empty">조건에 맞는 결과가 없습니다. 🎉</p>';
    $$('#resList [data-src]').forEach(function (b) {
      b.addEventListener('click', function () { var r = state.result.records[+b.getAttribute('data-src')]; if (r) openSource(r); });
    });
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
    var rows = [['기록 학년', '반', '번호', '성명', '학생개인번호', '영역', '과목', '구분', '점검표', '지적 항목', '해당 표현', '설명', '수정 제안', '근거', '바이트', '원문', '파일', '원본 위치']];
    res.students.forEach(function (st) {
      st.records.forEach(function (r) {
        if (!r.issues.length) {
          rows.push([r.grade, r.cls, r.num, r.name, r.sid, AREA_NAME[r.area], r.subject, '지적 없음', '', '', '', '', '', '', r.bytes, r.text, r.file, srcLabel(r)]);
        }
        r.issues.forEach(function (i) {
          rows.push([r.grade, r.cls, r.num, r.name, r.sid, AREA_NAME[r.area], r.subject, R.SEV[i.sev].label, C.RULE_NO[i.rule] || '', i.title, i.found, i.why, i.fix, i.ref, r.bytes, r.text, r.file, srcLabel(r)]);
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
    ws2['!cols'] = [4, 4, 4, 8, 12, 18, 14, 8, 8, 16, 18, 40, 40, 30, 7, 60, 24, 5].map(function (w) { return { wch: w }; });
    ws2['!autofilter'] = { ref: 'A1:R' + rows.length };
    XLSX.utils.book_append_sheet(wb, ws1, '요약');
    XLSX.utils.book_append_sheet(wb, ws2, '점검결과');
    var ml = [['확인', '점검표', '점검 내용', '방식', '확인 방법', '근거']].concat(manualItems().map(function (it) { return ['', it.no, it.title, MODE_LABEL[it.mode], it.how, it.ref]; }));
    var sel = [['점검표', '점검 내용', '방식', '근거', '포털 필수', '자주 오류', '교육청']].concat(C.ITEMS.filter(function (it) { return state.items.indexOf(it.id) >= 0; }).map(function (it) { return [it.no, it.title, MODE_LABEL[it.mode], it.ref, it.tags.indexOf('star') >= 0 ? 'O' : '', it.tags.indexOf('err9') >= 0 ? 'O' : '', it.tags.indexOf('edu') >= 0 ? 'O' : '']; }));
    var ws3 = XLSX.utils.aoa_to_sheet(ml); ws3['!cols'] = [6, 10, 50, 10, 70, 16].map(function (w) { return { wch: w }; });
    var ws4 = XLSX.utils.aoa_to_sheet(sel); ws4['!cols'] = [10, 60, 10, 16, 8, 8].map(function (w) { return { wch: w }; });
    XLSX.utils.book_append_sheet(wb, ws3, '직접확인목록');
    XLSX.utils.book_append_sheet(wb, ws4, '점검항목');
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
    var ED = window.SGB_EDITION;
    if (ED && ED.apply) { ED.apply(document); document.title = ED.appName; }
    $('#ruleVersion').textContent = R.VERSION;
    loadSettings();
    renderAreas();
    renderItems();
    applyRole(false);
    $$('#roleSeg [data-role]').forEach(function (b) { b.addEventListener('click', function () { state.role = b.getAttribute('data-role'); applyRole(true); }); });
    setupFolderUi();
    $('#areaList').addEventListener('change', function () { saveSettings(); updateAnalyzeBtn(); });
    $('#btnAllAreas').addEventListener('click', function () { $$('#areaList label.ac:not([hidden]) input').forEach(function (i) { i.checked = true; }); saveSettings(); updateAnalyzeBtn(); });
    $('#btnNoAreas').addEventListener('click', function () { $$('#areaList label.ac:not([hidden]) input').forEach(function (i) { i.checked = false; }); saveSettings(); updateAnalyzeBtn(); });
    $('#btnLoadedAreas').addEventListener('click', function () {
      var have = {}; allRecords().forEach(function (r) { have[r.area] = true; });
      $$('#areaList label.ac:not([hidden]) input').forEach(function (i) { i.checked = !!have[i.value]; }); saveSettings(); updateAnalyzeBtn();
    });
    ['#setBanned', '#setAllow', '#setDupMin', '#setStyle'].forEach(function (s) { $(s).addEventListener('change', saveSettings); });
    $('#btnAnalyze').addEventListener('click', run);
    $('#btnExport').addEventListener('click', exportXlsx);
    $('#srcClose').addEventListener('click', function () { $('#srcModal').hidden = true; $('#srcBody').innerHTML = ''; });
    $('#srcModal').addEventListener('click', function (e) { if (e.target.id === 'srcModal') { $('#srcModal').hidden = true; $('#srcBody').innerHTML = ''; } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#srcModal').hidden) { $('#srcModal').hidden = true; $('#srcBody').innerHTML = ''; } });
    $('#fileAll').addEventListener('change', function () {
      var on = $('#fileAll').checked; state.sheets.forEach(function (s) { state.fileOff[s.file] = !on; }); renderFiles();
    });
    $('#btnPrint').addEventListener('click', function () { $('#manualBox').open = true; $$('#resList details').forEach(function (d) { d.open = true; }); window.print(); });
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
    // 웹 버전(안내 페이지에서 바로 실행): 설치 안내로 가는 단추와 '앱으로 설치'용 저장
    if (!host && /^https?:$/.test(location.protocol)) {
      $('#webTag').hidden = false;
      $('#btnSite').hidden = false; $('#btnSite').textContent = '설치·사용 안내 페이지';
      $('#btnSite').addEventListener('click', function () { location.href = '../'; });
      if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    // 새 버전 알림 (Electron에서만, 본체가 깃허브 릴리스 정보를 읽음)
    if (host && host.appInfo) {
      host.appInfo().then(function (info) {
        $('#appVer').textContent = info.version; $('#verLine').hidden = false; $('#btnSite').hidden = false; $('#updRow').hidden = false;
        $('#setUpdate').checked = info.updateCheck;
      });
      $('#btnSite').addEventListener('click', function () { host.openSite(); });
      $('#setUpdate').addEventListener('change', function () { host.setUpdateCheck($('#setUpdate').checked); });
      $('#btnUpSite').addEventListener('click', function () { host.openSite(); });
      $('#btnUpNotes').addEventListener('click', function () { $('#upNotes').hidden = !$('#upNotes').hidden; });
      $('#btnUpClose').addEventListener('click', function () { $('#updateBar').hidden = true; });
      if (host.installUpdate) {
        host.onUpdateProgress(function (p) { $('#upProg').textContent = '내려받는 중 ' + Math.round(p * 100) + '%'; });
        $('#btnUpInstall').addEventListener('click', function () {
          var b = $('#btnUpInstall'); b.disabled = true; b.textContent = '준비 중…';
          $('#upProg').hidden = false; $('#upProg').textContent = '내려받는 중 0%';
          host.installUpdate().then(function (r) {
            if (r && r.ok) { $('#upProg').textContent = '설치하는 중입니다. 잠시 뒤 새 버전이 저절로 열립니다.'; return; }
            b.disabled = false; b.textContent = '지금 업데이트'; $('#upProg').hidden = true;
            toast('자동 설치를 하지 못했습니다: ' + ((r && r.message) || '') + ' 설치 페이지에서 받아 주세요.');
          });
        });
      }
      // 업데이트 확인: 결과(새 버전 / 최신 / 실패 / 꺼짐)를 화면 맨 위와 맨 아래에 늘 보여 줌
      var checkNow = function (manual) {
        var st = $('#updStatus'), chip = $('#verChip'), btn = $('#btnUpCheck');
        st.textContent = '업데이트 확인 중…'; btn.disabled = true;
        host.checkUpdate(manual).then(function (u) {
          btn.disabled = false; u = u || {};
          var cur = u.current || $('#appVer').textContent;
          chip.hidden = false; chip.classList.remove('new');
          if (u.version) {
            $('#upVer').textContent = u.version; $('#upCur').textContent = u.current;
            $('#upNotes').textContent = u.notes || '';
            $('#btnUpInstall').hidden = !u.canInstall;
            $('#updateBar').hidden = false;
            st.textContent = '새 버전 ' + u.version + '이 있습니다. 화면 맨 위 [지금 업데이트]를 누르세요.';
            chip.textContent = '🎉 새 버전 ' + u.version; chip.classList.add('new');
          } else if (u.none) {
            st.textContent = '✅ 최신 버전입니다 (' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) + ' 확인)';
            chip.textContent = '✅ v' + cur + ' 최신';
            if (manual) toast('지금 쓰는 ' + cur + '이(가) 최신 버전입니다.');
          } else if (u.off) {
            st.textContent = '자동 확인이 꺼져 있습니다. [업데이트 확인]을 눌러 확인하세요.';
            chip.textContent = 'v' + cur;
          } else {
            st.textContent = '⚠ 업데이트를 확인하지 못했습니다(인터넷 연결 확인). 잠시 뒤 다시 눌러 보세요.';
            chip.textContent = 'v' + cur + ' · 확인 실패';
            if (manual) toast('업데이트를 확인하지 못했습니다. 인터넷 연결을 확인해 주세요.');
          }
        }, function () { btn.disabled = false; st.textContent = '⚠ 업데이트를 확인하지 못했습니다.'; });
      };
      $('#btnUpCheck').addEventListener('click', function () { checkNow(true); });
      setTimeout(function () { checkNow(false); }, 1200);
    }
  }
  document.addEventListener('DOMContentLoaded', init);
  // 관리자 메뉴(admin.js)가 새 기준을 받았을 때, 불러온 파일이 있으면 바로 새로 고치지 않도록
  window.SGB_UI = { hasFiles: function () { return state.files.length + state.picked.length > 0; } };
})();
