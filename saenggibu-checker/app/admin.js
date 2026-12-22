/*
 * 생기부 점검 도우미 — 관리자 메뉴
 * 기준 학년도, 점검 영역 이름·글자 수, 점검 구분·항목 추가·수정·삭제, 관리자 계정, 공개(모든 앱에 적용)
 * 바꾼 기준은 먼저 이 PC에 '초안'으로 저장해 적용해 보고, [공개]로 깃허브에 올리면 모든 앱·웹이 켤 때 받아 씁니다.
 */
(function () {
  'use strict';
  var K = window.SGB_CRITERIA, R = window.SGB_RULES, C = window.SGB_CHECKLIST, host = window.sgbHost || null;
  if (!K) return;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) { var t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 3600); }
  function when(iso) { if (!iso) return ''; var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  var SEV_LABEL = { error: '오류', check: '확인 필요', style: '표기 권고' };
  var REOPEN = 'sgb-admin-reopen';

  var B = K.BASE, work = null, tab = 'basic', dirty = false;
  function baseArea(id) { return B.areas.filter(function (a) { return a.id === id; })[0]; }
  function baseItem(id) { return B.items.filter(function (a) { return a.id === id; })[0]; }
  function startWork() { work = K.clean(K.state.draft || K.state.published || K.empty()); dirty = false; }

  // ---------- 화면 맨 아래·위 표시 ----------
  function showSource() {
    var s = K.state, el = $('#ruleSource');
    if (el) {
      el.textContent = s.source === 'draft' ? ' · 관리자가 이 PC에서 시험 적용 중인 기준(아직 공개 전)'
        : s.source === 'published' ? ' · 관리자 공개 기준 (' + when(s.published.updated) + ')' : '';
    }
    $$('[data-base-year]').forEach(function (e) { e.textContent = R.BASE_YEAR + '학년도'; });
    var sub = $('[data-ed="subtitle"]'); if (sub) sub.textContent = sub.textContent.replace(/^\d{4}학년도/, R.BASE_YEAR + '학년도');
  }

  // ---------- 열기·닫기 ----------
  function open() { startWork(); render(); $('#admModal').hidden = false; }
  function close() {
    if (dirty && !window.confirm('저장하지 않은 변경이 있습니다. 닫을까요?')) return;
    $('#admModal').hidden = true; $('#admBody').innerHTML = '';
  }
  function reloadKeep() { try { sessionStorage.setItem(REOPEN, tab); } catch (e) { /* 무시 */ } location.reload(); }

  function render() {
    var body = $('#admBody'), user = K.current(), admins = K.admins();
    $('#admUser').textContent = user ? '관리자 ' + user : '';
    $('#admLogout').hidden = !user;
    if (!admins.length) return renderFirst(body);
    if (!user) return renderLogin(body);
    var tabs = [['basic', '기준 학년도'], ['areas', '점검 영역'], ['items', '점검 항목']].concat(K.isOwner(user) ? [['admins', '관리자 계정']] : []).concat([['stats', '사용 현황'], ['publish', '저장·공개']]);
    if (tab === 'admins' && !K.isOwner(user)) tab = 'basic';
    var html = '<div class="adm-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" class="rseg' + (tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    html += '<div class="adm-pane">' + ({ basic: paneBasic, areas: paneAreas, items: paneItems, admins: paneAdmins, stats: paneStats, publish: panePublish })[tab]() + '</div>';
    html += '<div class="adm-foot"><span class="muted" id="admDirty">' + (dirty ? '저장하지 않은 변경이 있습니다.' : '') + '</span><button type="button" class="btn primary" data-act="save">💾 저장하고 이 PC에 적용</button></div>';
    body.innerHTML = html;
  }
  function markDirty() { dirty = true; var d = $('#admDirty'); if (d) d.textContent = '저장하지 않은 변경이 있습니다.'; }

  // ---------- 처음 관리자 만들기 / 로그인 ----------
  function renderFirst(body) {
    body.innerHTML = '<div class="adm-auth"><h3>처음 관리자 계정 만들기</h3>' +
      '<p class="hint">아직 관리자가 없습니다. 처음 관리자는 최고 관리자(' + esc(K.OWNER) + ') 계정으로만 만들 수 있고, 다른 관리자는 최고 관리자만 더할 수 있습니다. 계정은 점검 기준 파일 안에 들어가, 공개하면 다른 PC에서도 같은 계정으로 들어갈 수 있습니다. 비밀번호는 바꿔서(PBKDF2) 저장하므로 원래 비밀번호는 어디에도 남지 않습니다.</p>' +
      '<label>아이디 (최고 관리자) <input id="aId" autocomplete="username" value="' + esc(K.OWNER) + '" readonly></label>' +
      '<label>이름 <input id="aName" placeholder="예: 홍길동"></label>' +
      '<label>비밀번호 <input id="aPw" type="password" autocomplete="new-password" placeholder="8자 이상"></label>' +
      '<label>비밀번호 확인 <input id="aPw2" type="password" autocomplete="new-password"></label>' +
      '<p class="adm-err" id="aErr"></p><button type="button" class="btn primary" data-act="first">관리자 계정 만들기</button></div>';
  }
  function renderLogin(body) {
    body.innerHTML = '<div class="adm-auth"><h3>관리자 로그인</h3><p class="hint">점검 기준을 바꾸려면 관리자 계정으로 들어가세요.</p>' +
      '<label>아이디 <input id="aId" autocomplete="username"></label>' +
      '<label>비밀번호 <input id="aPw" type="password" autocomplete="current-password"></label>' +
      '<p class="adm-err" id="aErr"></p><button type="button" class="btn primary" data-act="login">들어가기</button></div>';
  }
  function err(m) { var e = $('#aErr'); if (e) e.textContent = m; }
  function doFirst() {
    var id = $('#aId').value, pw = $('#aPw').value;
    if (pw !== $('#aPw2').value) return err('비밀번호 확인이 다릅니다.');
    K.makeAdmin(id, pw, $('#aName').value, []).then(function (a) {
      work.admins = [a]; work.by = a.id; K.saveDraft(work); K.setSession(a.id); tab = 'basic'; dirty = false; reloadKeep();
    }, function (e) { err(e.message); });
  }
  function doLogin() {
    var b = $('[data-act="login"]'); b.disabled = true; b.textContent = '확인 중…';
    K.login($('#aId').value, $('#aPw').value).then(function (ok) {
      if (ok) { startWork(); render(); } else { err('아이디나 비밀번호가 맞지 않습니다.'); b.disabled = false; b.textContent = '들어가기'; }
    });
  }

  // ---------- 탭: 기준 학년도 ----------
  function paneBasic() {
    var s = K.state;
    return '<p class="hint">지금 적용 중: <b>' + (s.source === 'draft' ? '이 PC 초안(공개 전)' : s.source === 'published' ? '관리자 공개 기준 (' + esc(when(s.published.updated)) + (s.published.by ? ', ' + esc(s.published.by) : '') + ')' : '처음 기준(프로그램에 들어 있는 ' + B.baseYear + '학년도 기준)') + '</b></p>' +
      '<div class="adm-grid">' +
      '<label>생활기록부 기재요령 기준 학년도 <input type="number" min="2000" max="2100" data-f="top" data-k="baseYear" value="' + (work.baseYear || B.baseYear) + '"></label>' +
      '<label>기준 이름 (화면 맨 아래와 보고서에 표시) <input data-f="top" data-k="versionLabel" maxlength="80" value="' + esc(work.versionLabel) + '" placeholder="' + esc(B.version) + '"></label>' +
      '</div><p class="hint">기준 학년도를 올리면 그 학년도 기록부터 [점검 영역]에서 정한 글자 수로 점검하고, 그 전 학년도 기록은 예전 글자 수로 점검합니다. 새 기재요령에서 바뀐 글자 수는 [점검 영역]에서, 바뀐 점검 내용은 [점검 항목]에서 고치세요.</p>';
  }
  // ---------- 탭: 점검 영역 ----------
  function paneAreas() {
    var rows = B.areas.map(function (a) {
      var o = work.areas[a.id] || {};
      return '<tr><td class="muted">' + esc(a.group) + '</td><td><input data-f="area" data-id="' + a.id + '" data-k="name" maxlength="40" value="' + esc(o.name || a.name) + '"></td>' +
        '<td><input type="number" min="1" max="5000" class="num" data-f="area" data-id="' + a.id + '" data-k="limit" value="' + (o.limit || a.limit) + '"> 자</td>' +
        '<td class="muted">처음 기준: ' + esc(a.name) + ', ' + a.limit + '자</td></tr>';
    }).join('');
    return '<p class="hint">영역 이름과 최대 글자 수(한글 기준, 나이스는 한글 1자를 3바이트로 셈)를 고칠 수 있습니다. 영역은 나이스 파일을 알아보는 기준이라 새로 만들거나 지울 수는 없고, 쓰지 않을 영역은 점검 화면에서 선택을 빼면 됩니다.</p>' +
      '<div class="tbl-wrap"><table class="tbl small adm-tbl"><thead><tr><th>묶음</th><th>영역 이름</th><th>최대 글자 수</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  // ---------- 탭: 점검 항목 ----------
  function sectionsList() {
    return B.sections.map(function (s) { return { id: s.id, no: s.no, title: s.title, custom: false }; })
      .concat(work.newSections.map(function (s) { return { id: s.id, no: s.no, title: s.title, custom: true, roles: s.roles }; }));
  }
  function areaChecks(n) {
    return '<div class="adm-areas">' + B.areas.map(function (a) {
      return '<label><input type="checkbox" data-f="nitemArea" data-id="' + n.id + '" value="' + a.id + '"' + (n.areas.indexOf(a.id) >= 0 ? ' checked' : '') + '> ' + esc((work.areas[a.id] && work.areas[a.id].name) || a.name) + '</label>';
    }).join('') + '</div>';
  }
  function paneItems() {
    var html = '<p class="hint">항목 이름·근거·확인 방법을 고치거나 지울 수 있고, 새 구분과 새 항목을 더할 수 있습니다. 새 항목에 <b>찾을 단어</b>를 쉼표로 나눠 넣으면 그 단어를 자동으로 찾아 알려 주고, 비워 두면 결과 화면의 \'직접 확인 목록\'에 나옵니다.</p>';
    sectionsList().forEach(function (s) {
      var so = work.sections[s.id] || {}, del = !!so.deleted;
      var ns = s.custom ? work.newSections.filter(function (x) { return x.id === s.id; })[0] : null;
      html += '<details class="adm-sec' + (del ? ' del' : '') + '"' + (s.custom ? ' open' : '') + '><summary><span class="ino">' + esc(s.no) + '</span> ' + esc(so.title || s.title) + (s.custom ? ' <span class="tag star">추가</span>' : '') + (del ? ' <span class="tag error">지움</span>' : '') + '</summary>';
      html += '<div class="adm-row"><label>구분 이름 <input data-f="' + (s.custom ? 'nsec' : 'sec') + '" data-id="' + s.id + '" data-k="title" maxlength="80" value="' + esc(so.title || s.title) + '"></label>';
      if (s.custom) {
        html += '<label>번호 <input class="num" data-f="nsec" data-id="' + s.id + '" data-k="no" maxlength="10" value="' + esc(ns.no) + '"></label>' +
          '<span class="adm-roles">보이는 메뉴: <label><input type="checkbox" data-f="nsecRole" data-id="' + s.id + '" value="subject"' + (ns.roles.indexOf('subject') >= 0 ? ' checked' : '') + '> 교과 담당</label> <label><input type="checkbox" data-f="nsecRole" data-id="' + s.id + '" value="homeroom"' + (ns.roles.indexOf('homeroom') >= 0 ? ' checked' : '') + '> 담임</label></span>' +
          '<button type="button" class="btn text sm danger" data-act="delNsec" data-id="' + s.id + '">구분 지우기</button>';
      } else {
        html += '<button type="button" class="btn text sm' + (del ? '' : ' danger') + '" data-act="togSec" data-id="' + s.id + '">' + (del ? '되살리기' : '구분 지우기') + '</button>';
      }
      html += '</div>';
      if (!del) {
        B.items.filter(function (it) { return it.section === s.id; }).forEach(function (it) {
          var o = work.items[it.id] || {}, idel = !!o.deleted;
          html += '<div class="adm-item' + (idel ? ' del' : '') + '"><div class="adm-ih"><span class="ino">' + esc(it.no) + '</span> <span class="mode ' + it.mode + '">' + ({ auto: '자동', part: '일부 자동', manual: '직접 확인' })[it.mode] + '</span>' +
            '<button type="button" class="btn text sm' + (idel ? '' : ' danger') + '" data-act="togItem" data-id="' + it.id + '">' + (idel ? '되살리기' : '지우기') + '</button></div>';
          if (!idel) {
            html += '<label>항목명 <input data-f="item" data-id="' + it.id + '" data-k="title" maxlength="200" value="' + esc(o.title || it.title) + '"></label>' +
              '<div class="adm-grid"><label>근거 <input data-f="item" data-id="' + it.id + '" data-k="ref" maxlength="80" value="' + esc(o.ref || it.ref) + '"></label>' +
              '<label>세부 내용(확인 방법) <textarea rows="2" data-f="item" data-id="' + it.id + '" data-k="how" maxlength="600">' + esc(o.how || it.how) + '</textarea></label></div>';
          } else html += '<p class="muted">' + esc(o.title || it.title) + ' — 지운 항목(점검하지 않음)</p>';
          html += '</div>';
        });
        work.newItems.filter(function (n) { return n.section === s.id; }).forEach(function (n) {
          html += '<div class="adm-item new"><div class="adm-ih"><span class="tag star">추가 항목</span><button type="button" class="btn text sm danger" data-act="delNitem" data-id="' + n.id + '">지우기</button></div>' +
            '<div class="adm-grid"><label>번호 <input class="num" data-f="nitem" data-id="' + n.id + '" data-k="no" maxlength="12" value="' + esc(n.no) + '"></label>' +
            '<label>항목명 <input data-f="nitem" data-id="' + n.id + '" data-k="title" maxlength="200" value="' + esc(n.title) + '"></label></div>' +
            '<label>찾을 단어 (쉼표로 나눔, 비우면 직접 확인 항목) <textarea rows="2" data-f="nitem" data-id="' + n.id + '" data-k="words" placeholder="예: 한마음축제, 푸른제">' + esc(n.words.join(', ')) + '</textarea></label>' +
            '<div class="adm-grid"><label>찾았을 때 표시 <select data-f="nitem" data-id="' + n.id + '" data-k="sev">' + ['error', 'check', 'style'].map(function (v) { return '<option value="' + v + '"' + (n.sev === v ? ' selected' : '') + '>' + SEV_LABEL[v] + '</option>'; }).join('') + '</select></label>' +
            '<label>근거 <input data-f="nitem" data-id="' + n.id + '" data-k="ref" maxlength="80" value="' + esc(n.ref) + '" placeholder="예: 2027 기재요령(고) p.○○"></label></div>' +
            '<div class="adm-grid"><label>이유 <input data-f="nitem" data-id="' + n.id + '" data-k="why" maxlength="300" value="' + esc(n.why) + '"></label>' +
            '<label>고치는 방법 <input data-f="nitem" data-id="' + n.id + '" data-k="fix" maxlength="300" value="' + esc(n.fix) + '"></label></div>' +
            '<label>세부 내용(직접 확인 방법) <textarea rows="2" data-f="nitem" data-id="' + n.id + '" data-k="how" maxlength="600">' + esc(n.how) + '</textarea></label>' +
            '<div>찾을 영역 ' + areaChecks(n) + '</div></div>';
        });
        html += '<button type="button" class="btn tonal sm" data-act="addItem" data-id="' + s.id + '">＋ 이 구분에 항목 더하기</button>';
      }
      html += '</details>';
    });
    html += '<div class="adm-row"><button type="button" class="btn outline" data-act="addSec">＋ 새 구분 더하기</button></div>';
    return html;
  }
  // ---------- 탭: 관리자 계정 ----------
  function paneAdmins() {
    var me = K.current();
 var rows = work.admins.map(function (a) {
      return '<tr><td>' + esc(a.id) + (K.isOwner(a.id) ? ' <span class="tag star">최고 관리자</span>' : '') + '</td><td>' + esc(a.name) + '</td><td>' +
        (K.isOwner(a.id) ? '' : '<button type="button" class="btn text sm danger" data-act="delAdmin" data-id="' + esc(a.id) + '">지우기</button>') + '</td></tr>';
    }).join('');
    return '<p class="hint">이 화면은 최고 관리자(' + esc(me) + ')만 볼 수 있습니다. 관리자는 점검 기준을 바꾸고 공개 파일을 만들 수 있고, 관리자를 더하거나 지우는 일은 최고 관리자만 할 수 있습니다. 계정은 기준 파일에 들어가므로, 계정을 더하거나 지운 뒤 [저장·공개]까지 하면 모든 PC에 똑같이 적용됩니다.</p>' +
      '<div class="tbl-wrap"><table class="tbl small adm-tbl"><thead><tr><th>아이디</th><th>이름</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<h4>관리자 더하기</h4><div class="adm-grid"><label>아이디 <input id="nId" autocomplete="off" placeholder="영문·숫자 3자 이상"></label><label>이름 <input id="nName"></label>' +
      '<label>비밀번호 <input id="nPw" type="password" autocomplete="new-password" placeholder="8자 이상"></label><label>비밀번호 확인 <input id="nPw2" type="password" autocomplete="new-password"></label></div>' +
      '<p class="adm-err" id="aErr"></p><button type="button" class="btn tonal" data-act="addAdmin">관리자 더하기</button>';
  }
  // ---------- 탭: 사용 현황 ----------
  // 깃허브 릴리스의 파일별 내려받기 횟수(공개 정보)만 읽어 보여 줍니다. 이 PC나 학생 정보는 보내지 않습니다.
  var stats = null; // null: 아직, 'loading', 'error', { releases: [...] }
  var VISITS_URL = 'https://saenggibu-dotbogi.goatcounter.com/';
  var STATS_URL = 'https://api.github.com/repos/SharuSam/dongpaehighschool/releases?per_page=100';
  function loadStats() {
    stats = 'loading';
    var host = window.sgbHost;
    var p = host && host.downloadStats ? host.downloadStats()
      : fetch(STATS_URL, { headers: { Accept: 'application/vnd.github+json' } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (list) {
          return { releases: list.filter(function (r) { return r && !r.draft && /^saenggibu-checker-v/.test(r.tag_name || ''); }).map(function (r) {
            return { tag: r.tag_name, date: r.published_at, assets: (r.assets || []).map(function (a) { return { name: String(a.name || ''), count: Number(a.download_count) || 0 }; }) };
          }) };
        });
    Promise.resolve(p).then(function (d) { stats = d && d.releases ? d : 'error'; }, function () { stats = 'error'; })
      .then(function () { if (tab === 'stats' && !$('#admModal').hidden) render(); });
  }
  // 파일 이름으로 판과 종류를 가름: saenggibu-checker[-national]-(setup|portable)[-버전].exe
  function kindOf(name) {
    var m = /^saenggibu-checker(-national)?-(setup|portable)(?:-[0-9.]+)?\.exe$/.exec(name);
    return m ? (m[1] ? 'n' : 'd') + (m[2] === 'setup' ? 'S' : 'P') : '';
  }
  function statsSum(rel) {
    var t = { dS: 0, dP: 0, nS: 0, nP: 0 };
    rel.assets.forEach(function (a) { var k = kindOf(a.name); if (k) t[k] += a.count; });
    t.all = t.dS + t.dP + t.nS + t.nP;
    return t;
  }
  function num(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function paneStats() {
    if (stats === null) loadStats();
    var intro = '<p class="hint">설치 파일과 실행 파일을 <b>내려받은 횟수</b>입니다. 깃허브가 공개하는 숫자를 그대로 읽어 오며, 학생 자료나 이 PC 정보는 보내지 않습니다.</p>' +
      '<ul class="adm-note"><li>사람 수가 아니라 <b>내려받은 횟수</b>입니다. 같은 선생님이 여러 번 받거나, 앱 안 [지금 업데이트]로 새 버전을 받을 때마다 1씩 늘어납니다.</li>' +
      '<li>그래서 <b>가장 많이 받은 한 버전의 숫자</b>가 실제 사용자 수에 더 가깝습니다. 버전별 합계를 모두 더하면 같은 사람이 여러 번 세어집니다.</li>' +
      '<li><b>안내 페이지와 웹 버전(설치 없이 바로 실행)</b>을 연 횟수는 방문 집계(GoatCounter)에서 봅니다. 쿠키 없이 페이지 주소만 세며, 설치 프로그램은 세지 않습니다.</li></ul>' +
      '<div class="adm-row"><a class="btn tonal sm" id="admVisits" href="' + VISITS_URL + '" target="_blank" rel="noopener">🌐 웹 방문 통계 열기</a></div>';
    if (stats === 'loading' || stats === null) return intro + '<p class="hint">불러오는 중…</p>';
    if (stats === 'error') return intro + '<p class="adm-err">숫자를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.</p><button type="button" class="btn outline sm" data-act="reloadStats">🔄 다시 불러오기</button>';
    var rels = stats.releases.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    var tot = { dS: 0, dP: 0, nS: 0, nP: 0, all: 0 }, top = null;
    var rows = rels.map(function (r) {
      var t = statsSum(r);
      Object.keys(tot).forEach(function (k) { tot[k] += t[k]; });
      if (!top || t.all > top.all) top = { v: r.tag.replace(/^saenggibu-checker-v/, ''), all: t.all };
      return '<tr><td>' + esc(r.tag.replace(/^saenggibu-checker-v/, '')) + '</td><td>' + esc(when(r.date).replace(/ 오[전후].*$/, '')) + '</td>' +
        '<td class="n">' + num(t.dS) + '</td><td class="n">' + num(t.dP) + '</td><td class="n">' + num(t.nS) + '</td><td class="n">' + num(t.nP) + '</td><td class="n"><b>' + num(t.all) + '</b></td></tr>';
    }).join('');
    var latest = rels[0] ? statsSum(rels[0]) : null;
    var cards = '<div class="adm-stats">' +
      '<div><span>최신 버전(' + esc(rels[0] ? rels[0].tag.replace(/^saenggibu-checker-v/, '') : '-') + ') 내려받기</span><b>' + num(latest ? latest.all : 0) + '</b><small>동패고판 ' + num(latest ? latest.dS + latest.dP : 0) + ' · 전국판 ' + num(latest ? latest.nS + latest.nP : 0) + '</small></div>' +
      '<div><span>가장 많이 받은 버전</span><b>' + num(top ? top.all : 0) + '</b><small>' + esc(top ? top.v : '-') + '</small></div>' +
      '<div><span>모든 버전 내려받기 합계</span><b>' + num(tot.all) + '</b><small>같은 사람이 여러 번 세어짐</small></div></div>';
    return intro + cards +
      '<div class="tbl-wrap"><table class="tbl small adm-tbl"><thead><tr><th>버전</th><th>공개일</th><th>동패고판 설치</th><th>동패고판 실행 파일</th><th>전국판 설치</th><th>전국판 실행 파일</th><th>합계</th></tr></thead><tbody>' + rows +
      '<tr><td><b>합계</b></td><td></td><td class="n">' + num(tot.dS) + '</td><td class="n">' + num(tot.dP) + '</td><td class="n">' + num(tot.nS) + '</td><td class="n">' + num(tot.nP) + '</td><td class="n"><b>' + num(tot.all) + '</b></td></tr></tbody></table></div>' +
      '<div class="adm-row"><button type="button" class="btn outline sm" data-act="reloadStats">🔄 새로 불러오기</button></div>';
  }
  // ---------- 탭: 저장·공개 ----------
  function panePublish() {
    var d = K.state.draft;
    var text = d ? K.toJSON(d) : '';
    return '<h4>1. 이 PC에서 먼저 적용해 보기</h4><p class="hint">[저장하고 이 PC에 적용]을 누르면 이 PC(브라우저)에서만 새 기준으로 점검합니다. 다른 선생님들께는 아직 바뀌지 않습니다.</p>' +
      '<div class="adm-row"><button type="button" class="btn outline sm" data-act="dropDraft"' + (d ? '' : ' disabled') + '>이 PC 초안 지우기(공개 기준으로 돌아가기)</button>' +
      '<button type="button" class="btn outline sm" data-act="resetAll">처음 기준으로 모두 되돌리기</button></div>' +
      '<h4>2. 모든 선생님께 공개하기</h4>' +
      (d ? (dirty ? '<p class="adm-err">저장하지 않은 변경이 있습니다. 먼저 [저장하고 이 PC에 적용]을 눌러 주세요.</p>' : '') +
        '<ol class="adm-steps"><li><button type="button" class="btn primary sm" data-act="copy">📋 공개용 기준 복사</button> (또는 <button type="button" class="btn text sm" data-act="download">파일로 내려받기</button>)</li>' +
        '<li><button type="button" class="btn tonal sm" data-act="openPublish">깃허브 기준 파일 편집 화면 열기</button> — 저장소 관리 권한이 있는 깃허브 계정으로 로그인해야 합니다.</li>' +
        '<li>편집 칸의 내용을 모두 지우고(Ctrl+A) 복사한 기준을 붙여 넣은 뒤(Ctrl+V) 초록색 <b>[Commit changes…]</b>를 누릅니다.</li>' +
        '<li>1~2분 뒤부터 모든 설치 앱과 웹 버전이 켤 때 새 기준을 받아 적용합니다. 학생 자료는 오가지 않습니다.</li></ol>' +
        '<textarea class="adm-json" id="admJson" rows="8" readonly>' + esc(text) + '</textarea>'
        : '<p class="hint">이 PC에 저장한 초안이 없습니다. 기준을 바꾸고 [저장하고 이 PC에 적용]을 누르면 공개할 수 있습니다.</p>') +
      '<h4>기준 파일 가져오기</h4><p class="hint">다른 곳에서 만든 기준 파일(criteria.json)을 이 PC 초안으로 가져옵니다.</p>' +
      '<label class="btn outline sm">📂 기준 파일 가져오기<input type="file" id="admImport" accept=".json,application/json" hidden></label>';
  }

  // ---------- 입력 반영 ----------
  function onInput(e) {
    var el = e.target, f = el.getAttribute('data-f'); if (!f) return;
    var id = el.getAttribute('data-id'), k = el.getAttribute('data-k'), v = el.value;
    if (f === 'top') { work[k] = k === 'baseYear' ? (parseInt(v, 10) === B.baseYear ? 0 : parseInt(v, 10) || 0) : v; }
    else if (f === 'area') {
      var a = baseArea(id), o = work.areas[id] = work.areas[id] || { name: '', limit: 0 };
      if (k === 'limit') o.limit = parseInt(v, 10) === a.limit ? 0 : (parseInt(v, 10) || 0); else o.name = v.trim() === a.name ? '' : v;
    } else if (f === 'sec') { var so = work.sections[id] = work.sections[id] || { title: '', deleted: false }; so.title = v.trim() === (B.sections.filter(function (s) { return s.id === id; })[0] || {}).title ? '' : v; }
    else if (f === 'nsec') { work.newSections.forEach(function (s) { if (s.id === id) s[k] = v; }); }
    else if (f === 'nsecRole') { work.newSections.forEach(function (s) { if (s.id === id) s.roles = $$('[data-f="nsecRole"][data-id="' + id + '"]:checked').map(function (c) { return c.value; }); }); }
    else if (f === 'item') { var b = baseItem(id), io = work.items[id] = work.items[id] || { title: '', ref: '', how: '', deleted: false }; io[k] = v.trim() === String(b[k] || '').trim() ? '' : v; }
    else if (f === 'nitem') { work.newItems.forEach(function (n) { if (n.id === id) n[k] = k === 'words' ? v.split(/[,，\n]/).map(function (w) { return w.trim(); }).filter(Boolean) : v; }); }
    else if (f === 'nitemArea') { work.newItems.forEach(function (n) { if (n.id === id) n.areas = $$('[data-f="nitemArea"][data-id="' + id + '"]:checked').map(function (c) { return c.value; }); }); }
    markDirty();
  }
  function keepOpen(fn) {
    var opened = $$('#admBody details[open]').map(function (d) { return $$('#admBody details').indexOf(d); }), y = $('#admBody').scrollTop;
    fn(); render();
    var all = $$('#admBody details'); opened.forEach(function (i) { if (all[i]) all[i].open = true; });
    $('#admBody').scrollTop = y;
  }
  function onClick(e) {
    if (e.target.closest('#admVisits') && window.sgbHost && window.sgbHost.openVisits) { e.preventDefault(); window.sgbHost.openVisits(); return; }
    var b = e.target.closest('[data-tab],[data-act]'); if (!b) return;
    if (b.hasAttribute('data-tab')) { tab = b.getAttribute('data-tab'); render(); return; }
    var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
    if (act === 'first') return doFirst();
    if (act === 'login') return doLogin();
    if (act === 'save') return save();
    if (act === 'reloadStats') { stats = null; render(); return; }
    if (act === 'togSec') return keepOpen(function () { var s = work.sections[id] = work.sections[id] || { title: '', deleted: false }; s.deleted = !s.deleted; markDirty(); });
    if (act === 'togItem') return keepOpen(function () { var o = work.items[id] = work.items[id] || { title: '', ref: '', how: '', deleted: false }; o.deleted = !o.deleted; markDirty(); });
    if (act === 'delNitem') { if (!window.confirm('이 추가 항목을 지울까요?')) return; return keepOpen(function () { work.newItems = work.newItems.filter(function (n) { return n.id !== id; }); markDirty(); }); }
    if (act === 'delNsec') {
      if (!window.confirm('이 구분과 그 안의 추가 항목을 모두 지울까요?')) return;
      return keepOpen(function () { work.newSections = work.newSections.filter(function (s) { return s.id !== id; }); work.newItems = work.newItems.filter(function (n) { return n.section !== id; }); delete work.sections[id]; markDirty(); });
    }
    if (act === 'addItem') return keepOpen(function () {
      var cnt = work.newItems.filter(function (n) { return n.section === id; }).length + 1, sec = sectionsList().filter(function (s) { return s.id === id; })[0];
      work.newItems.push({ id: K.newId('c-'), section: id, no: sec.no + '-추가' + cnt, title: '', ref: '', how: '', words: [], areas: R.NARRATIVE.slice(), sev: 'check', why: '', fix: '' });
      markDirty();
    });
    if (act === 'addSec') {
      work.newSections.push({ id: K.newId('cs'), no: String(15 + work.newSections.length), title: '새 구분', roles: ['subject', 'homeroom'] });
      markDirty(); render(); var ds = $$('#admBody details'); if (ds.length) { ds[ds.length - 1].open = true; ds[ds.length - 1].scrollIntoView({ block: 'start' }); }
      return;
    }
    if ((act === 'addAdmin' || act === 'delAdmin') && !K.isOwner(K.current())) { toast('관리자 계정은 최고 관리자만 바꿀 수 있습니다.'); return; }
    if (act === 'addAdmin') {
      if ($('#nPw').value !== $('#nPw2').value) return err('비밀번호 확인이 다릅니다.');
      K.makeAdmin($('#nId').value, $('#nPw').value, $('#nName').value, work.admins).then(function (a) { work.admins.push(a); markDirty(); render(); toast(a.id + ' 관리자를 더했습니다. [저장하고 이 PC에 적용]을 눌러야 반영됩니다.'); }, function (e2) { err(e2.message); });
      return;
    }
    if (act === 'delAdmin') { if (!window.confirm(id + ' 관리자를 지울까요?')) return; work.admins = work.admins.filter(function (a) { return a.id !== id; }); markDirty(); render(); return; }
    if (act === 'dropDraft') { if (!window.confirm('이 PC에 저장한 초안을 지우고 공개 기준으로 돌아갈까요?')) return; K.clearDraft(); dirty = false; reloadKeep(); return; }
    if (act === 'resetAll') {
      if (!window.confirm('바꾼 기준을 모두 지우고 처음 기준으로 되돌릴까요? (관리자 계정은 남습니다)')) return;
      var keep = work.admins; work = K.empty(); work.admins = keep; markDirty(); save(); return;
    }
    if (act === 'copy') return copyJson();
    if (act === 'download') return downloadJson();
    if (act === 'openPublish') { if (host && host.openPublish) host.openPublish(); else window.open(K.PUBLISH_EDIT_URL, '_blank', 'noopener'); return; }
  }
  function save() {
    if (!work.admins.some(function (a) { return K.isOwner(a.id); })) { toast('최고 관리자 계정이 있어야 합니다.'); return; }
    // 최고 관리자가 아니면 계정 목록은 바꿀 수 없음(공개 기준·초안에 있던 그대로)
    if (!K.isOwner(K.current())) { var orig = K.state.draft || K.state.published; work.admins = K.validAdmins(orig ? orig.admins : []); }
    work.by = K.current() || work.by;
    K.saveDraft(work); dirty = false; reloadKeep();
  }
  function copyJson() {
    var ta = $('#admJson'); if (!ta) return;
    var done = function () { toast('공개용 기준을 복사했습니다. 이제 깃허브 편집 화면에 붙여 넣으세요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(done, function () { ta.select(); document.execCommand('copy'); done(); });
    else { ta.select(); document.execCommand('copy'); done(); }
  }
  function downloadJson() {
    var ta = $('#admJson'); if (!ta) return;
    var blob = new Blob([ta.value], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'criteria.json'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function onImport(e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      var o = null; try { o = JSON.parse(fr.result); } catch (x) { o = null; }
      if (!o) { toast('기준 파일을 읽지 못했습니다.'); return; }
      var c = K.clean(o);
      c.admins = work.admins; // 관리자 계정은 가져오지 않고 지금 그대로 둠(최고 관리자만 관리)
      work = c; save();
    };
    fr.readAsText(f);
  }

  // ---------- 공개 기준 받기 (켤 때 한 번) ----------
  function changed() {
    var hasFiles = window.SGB_UI && window.SGB_UI.hasFiles && window.SGB_UI.hasFiles();
    if (!hasFiles && $('#admModal').hidden) { location.reload(); return; }
    $('#critBar').hidden = false;
  }
  function fetchPublished() {
    if (host && host.fetchCriteria) { host.fetchCriteria().then(function (c) { if (c) changed(); }, function () {}); return; }
    if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
    fetch('criteria.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { if (t && K.storeRemote(t)) changed(); }, function () {});
  }

  function init() {
    showSource();
    $('#btnAdmin').addEventListener('click', open);
    $('#btnAdminFoot').addEventListener('click', open);
    $('#admClose').addEventListener('click', close);
    $('#admLogout').addEventListener('click', function () { K.logout(); render(); });
    $('#admBody').addEventListener('input', onInput);
    $('#admBody').addEventListener('change', function (e) { if (e.target.id === 'admImport') onImport(e); else if (e.target.type === 'checkbox') onInput(e); });
    $('#admBody').addEventListener('click', onClick);
    $('#admBody').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'aPw') { var b = $('[data-act="login"]') || $('[data-act="first"]'); if (b) b.click(); } });
    $('#btnCritReload').addEventListener('click', function () { location.reload(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#admModal').hidden) close(); });
    var re = ''; try { re = sessionStorage.getItem(REOPEN) || ''; sessionStorage.removeItem(REOPEN); } catch (e) { re = ''; }
    if (re) { tab = re; open(); toast('저장했습니다. 이 PC에서는 새 기준으로 점검합니다.'); }
    setTimeout(fetchPublished, 800);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
