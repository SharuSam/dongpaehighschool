/*
 * 생기부 점검 도우미 — 관리자가 바꾼 점검 기준 적용
 * 기본 기준(rules.js, checklist.js) 위에 관리자 설정(덧씌우기)을 얹습니다.
 *  - 기준 학년도, 점검 영역 이름·글자 수, 점검 구분·항목(항목명·세부 내용·근거) 추가·수정·삭제, 관리자 계정
 *  - 새 항목에 '찾을 단어'를 넣으면 그 단어를 자동으로 찾는 규칙이 됩니다.
 *
 * 기준이 오는 곳 (뒤에 있는 것이 이김)
 *  1) 공개 기준: 관리자가 깃허브에 올린 criteria.json — 모든 앱·웹이 켤 때 받아 옴
 *  2) 이 PC 초안: 관리자가 저장했지만 아직 공개하지 않은 기준 — 그 PC(브라우저)에서만 적용
 * 학생 자료는 이 파일과 아무 관련이 없고, 어디에도 보내지 않습니다.
 * 분석기(analyzer.js)보다 먼저 불러와야 합니다.
 */
(function (root) {
  'use strict';
  var R = root.SGB_RULES, C = root.SGB_CHECKLIST;
  var KEY = 'sgb-criteria';            // 이 PC 초안
  var RKEY = 'sgb-criteria-remote';    // 웹 버전이 받아 둔 공개 기준
  var SCHEMA = 1;
  // 최고 관리자: 이 계정만 처음 관리자가 될 수 있고, 다른 관리자를 더하거나 지울 수 있음
  var OWNER = 'gabby74@goedu.kr';
  // 관리자가 공개할 때 여는 깃허브 편집 화면 (저장소 쓰기 권한이 있어야 저장됨)
  var PUBLISH_PATH = 'saenggibu-checker/app/criteria.json';
  var PUBLISH_EDIT_URL = 'https://github.com/SharuSam/dongpaehighschool/edit/main/' + PUBLISH_PATH;

  // 기본값 보관(관리 화면의 '처음 기준'에 씀)
  var BASE = {
    baseYear: R.BASE_YEAR,
    version: R.VERSION,
    areas: R.AREAS.map(function (a) { return { id: a.id, group: a.group, name: a.name, limit: a.limit }; }),
    sections: C.SECTIONS.map(function (s) { return { id: s.id, no: s.no, title: s.title }; }),
    items: C.ITEMS.map(function (it) { return { id: it.id, section: it.section, no: it.no, title: it.title, ref: it.ref, how: it.how || '', mode: it.mode, rules: it.rules.slice() }; })
  };
  var BASE_RULE_IDS = R.RULES.map(function (r) { return r.id; });

  function ls() { try { return root.localStorage || null; } catch (e) { return null; } }
  function parse(t) { try { var o = JSON.parse(t || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; } }
  function loadDraft() { var s = ls(); return s ? parse(s.getItem(KEY)) : null; }
  function saveDraft(o) {
    var c = clean(o); c.updated = new Date().toISOString();
    ls().setItem(KEY, JSON.stringify(c));
    return c;
  }
  function clearDraft() { var s = ls(); if (s) s.removeItem(KEY); }
  function loadPublished() {
    var host = root.sgbHost;
    if (host && host.criteriaPublished) { try { return parse(host.criteriaPublished()); } catch (e) { return null; } }
    var s = ls(); return s ? parse(s.getItem(RKEY)) : null;
  }

  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function str(v, max) { return String(v == null ? '' : v).slice(0, max || 500); }
  function empty() { return { schema: SCHEMA, updated: '', by: '', baseYear: 0, versionLabel: '', areas: {}, sections: {}, newSections: [], items: {}, newItems: [], admins: [] }; }
  function clean(o) {
    // 받은 파일을 믿지 않고 필요한 모양으로만 다시 만듦 (코드는 들어갈 수 없음)
    var out = empty();
    if (!o || typeof o !== 'object') return out;
    if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(o.updated || '')) out.updated = o.updated;
    out.by = str(o.by, 40);
    var y = parseInt(o.baseYear, 10); if (y >= 2000 && y <= 2100) out.baseYear = y;
    out.versionLabel = str(o.versionLabel, 80);
    var areaIds = BASE.areas.map(function (a) { return a.id; });
    Object.keys(o.areas || {}).forEach(function (id) {
      if (areaIds.indexOf(id) < 0) return; var a = o.areas[id] || {};
      var lim = parseInt(a.limit, 10);
      out.areas[id] = { name: str(a.name, 40), limit: lim > 0 && lim <= 5000 ? lim : 0 };
    });
    var newSecIds = [];
    (Array.isArray(o.newSections) ? o.newSections : []).forEach(function (s) {
      if (!s || !/^cs[0-9a-z]{1,16}$/.test(s.id) || newSecIds.indexOf(s.id) >= 0) return;
      newSecIds.push(s.id);
      var roles = (Array.isArray(s.roles) ? s.roles : []).filter(function (r) { return r === 'subject' || r === 'homeroom'; });
      out.newSections.push({ id: s.id, no: str(s.no, 10) || '+', title: str(s.title, 80) || '추가 구분', roles: roles.length ? roles : ['subject', 'homeroom'] });
    });
    var secIds = BASE.sections.map(function (s) { return s.id; }).concat(newSecIds);
    Object.keys(o.sections || {}).forEach(function (id) {
      if (secIds.indexOf(id) < 0) return; var s = o.sections[id] || {};
      out.sections[id] = { title: str(s.title, 80), deleted: !!s.deleted };
    });
    var itemIds = BASE.items.map(function (i) { return i.id; });
    Object.keys(o.items || {}).forEach(function (id) {
      if (itemIds.indexOf(id) < 0) return; var it = o.items[id] || {};
      out.items[id] = { title: str(it.title, 200), ref: str(it.ref, 80), how: str(it.how, 600), deleted: !!it.deleted };
    });
    var newItemIds = [];
    (Array.isArray(o.newItems) ? o.newItems : []).forEach(function (it) {
      if (!it || !/^c-[0-9a-z]{1,16}$/.test(it.id) || secIds.indexOf(it.section) < 0 || newItemIds.indexOf(it.id) >= 0) return;
      newItemIds.push(it.id);
      var words = (Array.isArray(it.words) ? it.words : String(it.words || '').split(/[,，\n]/)).map(function (w) { return str(w, 40).trim(); }).filter(Boolean).slice(0, 100);
      var areas = (Array.isArray(it.areas) ? it.areas : []).filter(function (a) { return areaIds.indexOf(a) >= 0; });
      out.newItems.push({
        id: it.id, section: it.section, no: str(it.no, 12) || '추가', title: str(it.title, 200) || '추가 항목',
        ref: str(it.ref, 80), how: str(it.how, 600), words: words, areas: areas.length ? areas : R.NARRATIVE.slice(),
        sev: ['error', 'check', 'style'].indexOf(it.sev) >= 0 ? it.sev : 'check', why: str(it.why, 300), fix: str(it.fix, 300)
      });
    });
    var adminIds = [];
    (Array.isArray(o.admins) ? o.admins : []).forEach(function (a) {
      if (!a || !/^[A-Za-z0-9_.@-]{3,40}$/.test(a.id) || !/^[0-9a-f]{32}$/.test(a.salt) || !/^[0-9a-f]{64}$/.test(a.hash) || adminIds.indexOf(a.id) >= 0) return;
      adminIds.push(a.id);
      out.admins.push({ id: a.id, name: str(a.name, 40), salt: a.salt, hash: a.hash });
    });
    return out;
  }

  function apply(o) {
    if (!o) return;
    o = clean(o);
    if (o.baseYear && o.baseYear !== BASE.baseYear) {
      // 기준 학년도를 바꾸면: 그 학년도부터 새 글자 수, 그 전 학년도 기록은 처음(기본) 기준의 글자 수
      R.OLDER = { year: R.LIMIT_YEAR, limits: Object.assign({}, R.PREV_LIMITS) };
      R.BASE_YEAR = o.baseYear; R.LIMIT_YEAR = o.baseYear;
      Object.keys(R.PREV_LIMITS).forEach(function (k) { delete R.PREV_LIMITS[k]; });
      BASE.areas.forEach(function (b) { var x = o.areas[b.id]; if (x && x.limit && x.limit !== b.limit) R.PREV_LIMITS[b.id] = b.limit; });
    }
    if (o.versionLabel) R.VERSION = o.versionLabel;
    else if (o.baseYear && o.baseYear !== BASE.baseYear) R.VERSION = o.baseYear + '학년도 기재요령 고등학교 기준 (관리자 설정)';
    R.AREAS.forEach(function (a) {
      var x = o.areas[a.id]; if (!x) return;
      if (x.name) a.name = x.name;
      if (x.limit) a.limit = x.limit;
    });
    o.newSections.forEach(function (s) { C.SECTIONS.push({ id: s.id, no: s.no, title: s.title, items: [], custom: true, roles: s.roles }); });
    C.SECTIONS.forEach(function (s) { var x = o.sections[s.id]; if (x && x.title) s.title = x.title; });
    // 항목 수정·삭제
    C.SECTIONS.forEach(function (s) {
      s.items = s.items.filter(function (it) { var x = o.items[it.id]; return !(x && x.deleted); });
      s.items.forEach(function (it) {
        var x = o.items[it.id]; if (!x) return;
        if (x.title) it.title = x.title; if (x.ref) it.ref = x.ref; if (x.how) it.how = x.how;
      });
    });
    // 새 항목 (+ 찾을 단어가 있으면 자동 점검 규칙)
    o.newItems.forEach(function (n) {
      var sec = C.SECTIONS.filter(function (s) { return s.id === n.section; })[0]; if (!sec) return;
      var it = { id: n.id, section: n.section, no: n.no, title: n.title, ref: n.ref, how: n.how || (n.words.length ? '' : '관리자가 추가한 항목입니다. 기록을 직접 확인하세요.'), mode: n.words.length ? 'auto' : 'manual', rules: [], tags: ['custom'] };
      if (n.words.length) {
        it.rules = [n.id];
        R.RULES.push({
          id: n.id, sev: n.sev, title: n.title, areas: n.areas, ref: n.ref || '관리자 추가 기준',
          re: new RegExp(n.words.map(escRe).join('|'), 'g'),
          why: n.why || '관리자가 추가한 점검 기준에 해당하는 표현입니다.', fix: n.fix || '기재요령과 학교 기준을 확인해 고치세요.'
        });
      }
      sec.items.push(it);
    });
    // 삭제된 구분 빼기
    for (var i = C.SECTIONS.length - 1; i >= 0; i--) { var x = o.sections[C.SECTIONS[i].id]; if (x && x.deleted) C.SECTIONS.splice(i, 1); }
    // ITEMS·RULE_NO 다시 만들기 (배열·객체는 그대로 두고 내용만 바꿈)
    C.ITEMS.length = 0;
    C.SECTIONS.forEach(function (s) { s.items.forEach(function (it) { it.section = s.id; it.rules = it.rules || []; it.tags = it.tags || []; C.ITEMS.push(it); }); });
    Object.keys(C.RULE_NO).forEach(function (k) { delete C.RULE_NO[k]; });
    C.ITEMS.forEach(function (it) { it.rules.forEach(function (r) { if (!C.RULE_NO[r]) C.RULE_NO[r] = it.no; }); });
    // 지운 항목에만 딸린 자동 규칙은 아예 끔
    var used = {}; C.ITEMS.forEach(function (it) { it.rules.forEach(function (r) { used[r] = true; }); });
    BASE.items.forEach(function (b) { b.rules.forEach(function (r) { if (!used[r]) C.REMOVED_RULES[r] = true; }); });
    api.active = o;
  }

  // 지금 적용할 기준 고르기: 이 PC 초안 > 공개 기준
  var state = { published: null, draft: null, source: 'base' };
  function pick() {
    var p = loadPublished(), d = loadDraft();
    p = p ? clean(p) : null;
    // 초안을 공개해서 같은 것이 내려오면 초안은 지움
    if (d && p && d.updated && d.updated === p.updated) { clearDraft(); d = null; }
    state.published = p; state.draft = d ? clean(d) : null;
    state.source = state.draft ? 'draft' : (p && p.updated ? 'published' : 'base');
    return state.draft || p;
  }

  // ---------- 관리자 계정 (비밀번호는 PBKDF2-SHA256으로 바꿔 저장, 원래 비밀번호는 남지 않음) ----------
  // 계정은 기준 파일 안에 들어 있어, 공개하면 모든 PC에서 같은 계정으로 들어갈 수 있습니다.
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function unhex(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function subtle() { return (root.crypto && root.crypto.subtle) || null; }
  function derive(pw, saltHex) {
    var enc = new TextEncoder();
    return subtle().importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return subtle().deriveBits({ name: 'PBKDF2', salt: unhex(saltHex), iterations: 150000, hash: 'SHA-256' }, k, 256);
    }).then(hex);
  }
  function makeAdmin(id, pw, name, list) {
    id = String(id || '').trim();
    if (!(list || []).length && id !== OWNER) return Promise.reject(new Error('처음 관리자는 최고 관리자(' + OWNER + ') 계정으로만 만들 수 있습니다.'));
    if (!/^[A-Za-z0-9_.@-]{3,40}$/.test(id)) return Promise.reject(new Error('아이디는 영문·숫자 3~40자로 써 주세요.'));
    if (String(pw || '').length < 8) return Promise.reject(new Error('비밀번호는 8자 이상으로 써 주세요.'));
    if ((list || []).some(function (a) { return a.id === id; })) return Promise.reject(new Error('이미 있는 아이디입니다.'));
    var salt = hex(root.crypto.getRandomValues(new Uint8Array(16)));
    return derive(pw, salt).then(function (h) { return { id: id, name: str(name, 40), salt: salt, hash: h }; });
  }
  // 최고 관리자가 들어 있지 않은 계정 목록은 믿지 않음(누가 파일을 고쳐 최고 관리자를 뺐을 때)
  function validAdmins(list) { return (list || []).some(function (a) { return a.id === OWNER; }) ? list : []; }
  function admins() { var o = api.active; return validAdmins(o && o.admins ? o.admins : []); }
  function isOwner(id) { return String(id || '') === OWNER; }
  function check(list, id, pw) {
    var a = (list || []).filter(function (x) { return x.id === String(id || '').trim(); })[0];
    if (!a) return Promise.resolve(null);
    return derive(pw, a.salt).then(function (h) { return h === a.hash ? a : null; });
  }
  function login(id, pw) {
    return check(admins(), id, pw).then(function (a) {
      if (!a) return false;
      try { root.sessionStorage.setItem('sgb-admin-session', a.id); } catch (e) { /* 무시 */ }
      return true;
    });
  }
  function current() {
    var id = ''; try { id = root.sessionStorage.getItem('sgb-admin-session') || ''; } catch (e) { id = ''; }
    return admins().some(function (a) { return a.id === id; }) ? id : '';
  }
  function setSession(id) { try { root.sessionStorage.setItem('sgb-admin-session', id); } catch (e) { /* 무시 */ } }
  function logout() { try { root.sessionStorage.removeItem('sgb-admin-session'); } catch (e) { /* 무시 */ } }

  // 웹 버전: 공개 기준을 같은 사이트에서 받아 둠 (바뀌었으면 true)
  function storeRemote(text) {
    var o = parse(text); if (!o) return false;
    var c = clean(o), s = ls(); if (!s) return false;
    var old = parse(s.getItem(RKEY));
    if (old && old.updated === c.updated) return false;
    s.setItem(RKEY, JSON.stringify(c));
    return (c.updated || '') !== ((state.published && state.published.updated) || '');
  }

  var api = {
    OWNER: OWNER, isOwner: isOwner, validAdmins: validAdmins,
    BASE: BASE, BASE_RULE_IDS: BASE_RULE_IDS, SCHEMA: SCHEMA, PUBLISH_PATH: PUBLISH_PATH, PUBLISH_EDIT_URL: PUBLISH_EDIT_URL,
    empty: empty, clean: clean, apply: apply, pick: pick, state: state, active: null,
    loadDraft: loadDraft, saveDraft: saveDraft, clearDraft: clearDraft, loadPublished: loadPublished, storeRemote: storeRemote,
    makeAdmin: makeAdmin, admins: admins, check: check, login: login, current: current, setSession: setSession, logout: logout,
    newId: function (p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); },
    toJSON: function (o) { return JSON.stringify(clean(o), null, 2) + '\n'; }
  };
  if (!C.REMOVED_RULES) C.REMOVED_RULES = {};
  root.SGB_CRITERIA = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (ls() || root.sgbHost) apply(pick());
})(typeof window !== 'undefined' ? window : globalThis);
