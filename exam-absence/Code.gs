/**
 * 정기시험 결시자 현황 웹앱 (Apps Script, 독립 실행형)
 *
 * 한 번 배포하면 앱 주소(URL)는 계속 그대로입니다.
 * 시험이 바뀌면 시험본부 화면의 [시험 전환]에 새 시험의 '결시자 현황' 구글 시트 주소만 넣으면 됩니다.
 *
 * 각 시험 시트에서 쓰는 것
 *  - 초기 설정 : 시험명, 응시 학년, 입력 허용 도메인, 관리자 이메일   (없는 항목은 앱이 아래에 추가)
 *  - 명부      : 학번 | 학년 | 반 | 번호 | 성명                     (기존 syncAll 동기화 결과)
 *  - 일정표    : 날짜 | 교시 | 1학년 | 2학년 | 3학년                 (기존 syncAll 동기화 결과)
 *  - 결시 입력 : 결시자 한 명당 한 줄                               (앱이 만듦)
 *  - 제출 현황 : 학급 × 일자 × 교시별 '입력완료' / '결시없음'        (앱이 만듦)
 *  - 앱 기록   : 누가 언제 무엇을 저장했는지                         (앱이 만듦)
 *  - 담임 등록 : 학년 | 반 | 교사명 | (빈칸) | (빈칸) | 담임 계정 | 등록 시각 (앱이 만듦, 시험 전환 때 이전 시트에서 복사)
 *
 * 스크립트 속성(프로젝트 설정 → 스크립트 속성)
 *  - EXAM_SHEET_ID : 지금 사용 중인 시험 시트 ID (시험 전환 때 앱이 바꿈)
 *  - OWNER_EMAILS  : 시험 전환을 할 수 있는 담당자 이메일 (쉼표 구분). 비워 두면 배포한 계정만.
 *
 * 담임 권한: 처음 접속할 때 학년·반·교사명을 등록하면 그 학교 계정이 그 반 담임으로 연결되어, 그 뒤로는 그 반만 입력할 수 있습니다(비밀번호 없음).
 * 관리자(초기 설정의 관리자 이메일)는 모든 반을 입력할 수 있고, 시험본부 화면에서 등록을 해제할 수 있습니다.
 */

const SHEET = {
  init: '초기 설정',
  roster: '명부',
  schedule: '일정표',
  entries: '결시 입력',
  status: '제출 현황',
  log: '앱 기록',
  teachers: '담임 등록',
  subjects: '교과 등록',
};

const REASONS = ['인정결', '병결', '미인정결', '기타'];
const NO_EXAM = /^(자습|하교|자율학습|-)$/;

/* ───────────── 속도: 한 번의 요청 안에서 같은 시트를 다시 읽지 않도록 기억 ─────────────
 * Apps Script 는 요청마다 새로 실행되므로 이 객체는 한 요청 동안만 살아 있습니다.
 * 명부·일정표·초기 설정은 자주 바뀌지 않아 CacheService 에도 6시간 담아 둡니다(시트를 열지 않고 바로 씀). */
const MEMO_ = {};
function memo_(key, fn) {
  if (!(key in MEMO_)) MEMO_[key] = fn();
  return MEMO_[key];
}
const CACHE_TTL = 21600; // 6시간(최대). 초기 설정·명부·일정표를 손으로 고쳤으면 [현재 시험 점검]으로 바로 반영
function cached_(ss, name, fn, ttl) {
  return memo_('c:' + ss.getId() + ':' + name, () => {
    const key = 'v1:' + ss.getId() + ':' + name;
    const cache = CacheService.getScriptCache();
    try { const hit = cache.get(key); if (hit) return JSON.parse(hit); } catch (e) {}
    const val = fn();
    putCache_(ss.getId(), name, val, ttl);
    return val;
  });
}
/** 캐시에 넣기. 실패(100KB 초과 등)하면 예전 값이 남지 않도록 지움. */
function putCache_(id, name, val, ttl) {
  const key = 'v1:' + id + ':' + name;
  const cache = CacheService.getScriptCache();
  try { cache.put(key, JSON.stringify(val), ttl || CACHE_TTL); }
  catch (e) { try { cache.remove(key); } catch (_) {} }
  MEMO_['c:' + id + ':' + name] = val;
}
function dropCache_(id, names) {
  CacheService.getScriptCache().removeAll(names.map(n => 'v1:' + id + ':' + n));
  names.forEach(n => { delete MEMO_['c:' + id + ':' + n]; });
}
/* 결시 입력·제출 현황은 앱이 저장할 때마다 캐시를 새 값으로 바꿈. 시트를 손으로 고친 경우 2분 안에 반영. */
const ROWS_TTL = 120;
/* 담임 등록은 앱에서 바꿀 때마다 캐시를 지움. */
const TEACHER_TTL = 21600;
/** 초기 설정·명부·일정표 캐시 비우기(시험 전환·시트 점검 때). */
function clearCache_(id) {
  if (!id) return;
  CacheService.getScriptCache().removeAll(['settings', 'roster', 'schedule', 'teachers', 'subjects', 'entries', 'status', 'elect'].map(n => 'v1:' + id + ':' + n));
  Object.keys(MEMO_).forEach(k => { if (k.indexOf('c:') === 0) delete MEMO_[k]; });
}

const HEADERS = {
  entries: ['시험일자', '교시', '학년', '반', '번호', '성명', '과목명', '결시 사유', '비고', '입력자', '입력 시각'],
  status: ['시험일자', '교시', '학년', '반', '상태', '결시 인원', '제출자', '제출 시각'],
  log: ['기록 일시', '계정', '일자·교시', '학급', '이전 값', '새 값'],
  teachers: ['학년', '반', '교사명', '비밀번호 해시', '솔트', '등록 계정', '등록 시각'],
  subjects: ['학년', '과목', '교사명', '등록 계정', '등록 시각', '지도 반'],
};

/** 초기 설정 시트에 들어갈 앱 설정 항목. 없으면 시트 아래쪽에 이 기본값으로 추가됩니다. */
const SETTING_ROWS = [
  ['[결시자 앱 설정]', '', ''],
  ['응시 학년', '1,2,3', '<== 이번 시험을 보는 학년을 쉼표로 (예: 1,2)'],
  ['입력 허용 도메인', 'goedu.kr', '<== 이 도메인 계정만 담임 등록·입력 가능'],
  ['관리자 이메일', '', '<== 시험본부 화면을 볼 계정, 쉼표로 여러 명'],
];

/* ───────────── 웹앱 진입 ───────────── */

function doGet() {
  const t = HtmlService.createTemplateFromFile('Index');
  // 첫 화면 자료를 페이지에 바로 넣어 서버 왕복 한 번을 줄임('/'는 \\/ 로 바꿔 HtmlService 주석 처리 문제를 피함)
  t.boot = 'null';
  try { t.boot = JSON.stringify(getBootstrap({})).replace(/</g, '\\u003c').replace(/\//g, '\\/'); } catch (e) {}
  return t.evaluate()
    .setTitle('정기시험 결시자 현황')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** 화면이 처음 열릴 때: 사용자 역할, 시험 정보, 일정, 반 목록. */
function getBootstrap(pref) {
  // 로그인하지 않았거나 학교 밖 계정이면 Google 이 이메일을 알려 주지 않음 → 안내 화면
  const email = (Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!email) return { needLogin: true, appUrl: appUrl_() };
  const owner = isOwner_(email);
  const id = examSheetId_();
  if (!id) {
    if (owner) return { email: email, isOwner: true, isAdmin: true, noExam: true };
    throw new Error('아직 시험이 설정되지 않았습니다. 담당자에게 문의해 주세요.');
  }
  const ss = examSheet_();
  const settings = getSettings_(ss);
  const isAdmin = owner || adminsOf_(ss, settings).indexOf(email) >= 0;
  if (!isAdmin && !inAllowedDomain_(email, settings)) {
    return { needLogin: true, email: email, domains: settings.domains, appUrl: appUrl_() };
  }
  return {
    email: email,
    isOwner: isAdmin, // 시험본부 담당자도 시험 전환 가능
    isAdmin: isAdmin,
    examName: settings.examName || ss.getName(),
    sheetUrl: isAdmin ? ss.getUrl() : '',
    grades: settings.grades,
    classes: classesByGrade_(ss, settings.grades),
    schedule: readSchedule_(ss, settings.grades),
    reasons: REASONS,
    registered: readTeachers_(ss).map(t => t.grade + '-' + t.cls),
    admins: isAdmin ? adminsOf_(ss, settings) : [],
    me: myClass_(ss),
    mySubjects: mySubjects_(ss),
    subjectTeachers: isAdmin ? readSubjects_(ss) : [],
    classData: bootClass_(ss, settings, isAdmin, pref),
    teachers: isAdmin ? readTeachers_(ss).map(t => ({ grade: t.grade, cls: t.cls, name: t.name, by: t.by, at: t.at })) : [],
  };
}

/** 로그인 뒤 돌아올 앱 주소. 스크립트 속성 APP_URL 이 있으면 그 값(ScriptApp 은 추가 권한이 필요해 쓰지 않음). */
function appUrl_() {
  return PropertiesService.getScriptProperties().getProperty('APP_URL') ||
    'https://script.google.com/a/macros/goedu.kr/s/AKfycbzdWltsqkLVM3jo-7PuDvGwpHAZOAToY1owzkkLpZOZ_y9J3UnzfD0fVYGFIch-bBMN/exec';
}

/* ───────────── 담임 등록·로그인 ───────────── */

/** 담임 등록: 학년·반·교사명. 지금 접속한 학교 계정이 그 반 담임으로 연결됩니다(비밀번호 없음). */
function registerTeacher(p) {
  const ss = examSheet_();
  const grade = Number(p.grade), cls = Number(p.cls);
  const name = String(p.name || '').trim().slice(0, 20);
  const email = currentEmail_();
  assertCanEdit_(ss, grade, cls, null, true);
  if (!(classesByGrade_(ss, getSettings_(ss).grades)[grade] || []).includes(cls)) throw new Error('명부에 없는 학급입니다.');
  if (!name) throw new Error('교사명을 입력해 주세요.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const list = readTeachersRaw_(ss);
    const mine = list.find(t => t.by === email);
    if (mine) throw new Error(email + ' 계정은 이미 ' + mine.grade + '학년 ' + mine.cls + '반 담임으로 등록되어 있습니다. 바꾸려면 시험본부에 요청해 주세요.');
    const other = list.find(t => t.grade === grade && t.cls === cls);
    if (other) throw new Error(grade + '학년 ' + cls + '반은 이미 ' + other.name + ' 선생님(' + other.by + ')으로 등록되어 있습니다. 잘못 등록되었다면 시험본부에 요청해 주세요.');
    const at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    ensureSheet_(ss, SHEET.teachers, HEADERS.teachers).appendRow([grade, cls, name, '', '', email, at]);
    dropCache_(ss.getId(), ['teachers']);
    appendLog_(ss, email, '담임 등록', grade + '학년 ' + cls + '반', '', name);
    return { grade: grade, cls: cls, name: name, email: email };
  } finally {
    lock.releaseLock();
  }
}

/** 지금 접속한 계정의 담임 반(없으면 null). */
function myClass_(ss) {
  const email = currentEmail_();
  const t = readTeachers_(ss).find(x => x.by === email);
  return t ? { grade: t.grade, cls: t.cls, name: t.name, email: email } : null;
}

/** 관리자: 담임 등록 해제(잘못 등록한 경우 등). */
function resetTeacher(grade, cls) {
  const ss = examSheet_();
  assertAdmin_(ss);
  grade = Number(grade); cls = Number(cls);
  const sh = ensureSheet_(ss, SHEET.teachers, HEADERS.teachers);
  const removed = replaceRows_(sh, r => Number(r[0]) === grade && Number(r[1]) === cls, []).removed;
  appendLog_(ss, currentEmail_(), '담임 등록 해제', grade + '학년 ' + cls + '반', removed.map(r => r[2]).join(', '), '');
  return teacherList_(ss);
}

/** 관리자: 담임 등록 수정. 교사명, 학년·반, 담임 계정(이메일)을 바꿉니다. */
function updateTeacher(p) {
  const ss = examSheet_();
  assertAdmin_(ss);
  const grade = Number(p.grade), cls = Number(p.cls);
  const ng = Number(p.newGrade || grade), nc = Number(p.newCls || cls);
  const name = String(p.name || '').trim().slice(0, 20);
  const email = String(p.email || '').trim().toLowerCase();
  if (!name) throw new Error('교사명을 입력해 주세요.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('담임 계정(이메일)을 확인해 주세요.');
  const settings = getSettings_(ss);
  if (!(classesByGrade_(ss, settings.grades)[ng] || []).includes(nc)) throw new Error(ng + '학년 ' + nc + '반은 명부에 없는 학급입니다.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const list = readTeachersRaw_(ss);
    const t = list.find(x => x.grade === grade && x.cls === cls);
    if (!t) throw new Error(grade + '학년 ' + cls + '반은 등록되어 있지 않습니다.');
    const moved = ng !== grade || nc !== cls;
    if (moved && list.some(x => x.grade === ng && x.cls === nc)) throw new Error(ng + '학년 ' + nc + '반은 이미 등록되어 있습니다. 그 반을 먼저 해제해 주세요.');
    const dup = list.find(x => x.by === email && x !== t);
    if (dup) throw new Error(email + ' 계정은 이미 ' + dup.grade + '학년 ' + dup.cls + '반 담임으로 등록되어 있습니다.');
    const sh = ensureSheet_(ss, SHEET.teachers, HEADERS.teachers);
    replaceRows_(sh, r => Number(r[0]) === grade && Number(r[1]) === cls, [[ng, nc, name, '', '', email, t.at]]);
    const what = [t.name !== name ? '교사명 ' + t.name + '→' + name : '', moved ? '학급 ' + ng + '학년 ' + nc + '반으로' : '', t.by !== email ? '계정 ' + t.by + '→' + email : ''].filter(Boolean).join(', ');
    appendLog_(ss, currentEmail_(), '담임 등록 수정', grade + '학년 ' + cls + '반', t.name, what || '변경 없음');
  } finally {
    lock.releaseLock();
  }
  return teacherList_(ss);
}

/** 관리자: 담임 등록 전체 초기화(새 학기 등). */
function resetAllTeachers() {
  const ss = examSheet_();
  assertAdmin_(ss);
  const sh = ensureSheet_(ss, SHEET.teachers, HEADERS.teachers);
  const removed = replaceRows_(sh, r => r[0] !== '', []).removed;
  appendLog_(ss, currentEmail_(), '담임 등록 전체 초기화', removed.length + '개 반', removed.map(r => r[0] + '-' + r[1] + ' ' + r[2]).join(', '), '');
  return teacherList_(ss);
}

function teacherList_(ss) {
  dropCache_(ss.getId(), ['teachers']);
  return readTeachersRaw_(ss).map(t => ({ grade: t.grade, cls: t.cls, name: t.name, by: t.by, at: t.at }));
}

/** (예전 이름 유지) 지금 접속한 계정의 담임 등록 정보. token 은 더 이상 쓰지 않습니다. */
function teacherFromToken_(ss) {
  const email = currentEmail_();
  return readTeachers_(ss).find(t => t.by === email) || null;
}

function readTeachers_(ss) {
  return cached_(ss, 'teachers', () => readTeachersRaw_(ss), TEACHER_TTL);
}
function readTeachersRaw_(ss) {
  const sh = ss.getSheetByName(SHEET.teachers);
  if (!sh) return [];
  return sh.getDataRange().getDisplayValues().slice(1).filter(r => r[0] && r[1] && r[5]).map(r => ({
    grade: Number(r[0]), cls: Number(r[1]), name: r[2], by: String(r[5]).trim().toLowerCase(), at: r[6],
  }));
}

/* ───────────── 교과교사 ───────────── */

/** 일정표에서 학년별 시험 과목 이름(‘A/B’는 나눠서). */
function examSubjects_(ss) {
  const out = {};
  readSchedule_(ss, getSettings_(ss).grades).forEach(s => Object.keys(s.subjects).forEach(g => {
    String(s.subjects[g]).split(/[\/,]/).map(x => x.trim()).filter(Boolean).forEach(x => {
      out[g] = out[g] || [];
      if (out[g].indexOf(x) < 0) out[g].push(x);
    });
  }));
  return out;
}

function readSubjects_(ss) {
  return cached_(ss, 'subjects', () => {
    const sh = ss.getSheetByName(SHEET.subjects);
    if (!sh) return [];
    return sh.getDataRange().getDisplayValues().slice(1).filter(r => r[0] && r[1] && r[3]).map(r => ({
      grade: Number(r[0]), subject: r[1], name: r[2], by: String(r[3]).trim().toLowerCase(), at: r[4],
      classes: String(r[5] || '').split(/[^0-9]+/).filter(Boolean).map(Number),
    }));
  }, TEACHER_TTL);
}

/** 지금 계정이 등록한 교과 [{grade, subject, name, classes}] (classes 가 비면 전체 반) */
function mySubjects_(ss) {
  const email = currentEmail_();
  return readSubjects_(ss).filter(x => x.by === email).map(x => ({ grade: x.grade, subject: x.subject, name: x.name, classes: x.classes }));
}

/**
 * 교과교사 등록·수정(여러 과목·여러 반). 이 계정의 교과 등록을 items 로 통째로 바꿉니다.
 * p.edit=true 이면 빈 목록도 허용(모든 과목 등록 해제).
 * @param {{name:string, items:{grade:number, subject:string, classes:number[]}[]}} p
 */
function registerSubjects(p) {
  const ss = examSheet_();
  const email = currentEmail_();
  const settings = getSettings_(ss);
  if (!email || !(isPrivileged_(ss, email, settings) || inAllowedDomain_(email, settings))) throw new Error('학교 계정으로 접속해 주세요.');
  const name = String(p.name || '').trim().slice(0, 20);
  if (!name) throw new Error('교사명을 입력해 주세요.');
  const valid = examSubjects_(ss);
  const cl = classesByGrade_(ss, settings.grades);
  const items = (p.items || []).map(x => ({ grade: Number(x.grade), subject: String(x.subject || '').trim(),
    classes: (x.classes || []).map(Number).filter(c => (cl[Number(x.grade)] || []).indexOf(c) >= 0).sort((a, b) => a - b) }))
    .filter(x => (valid[x.grade] || []).indexOf(x.subject) >= 0);
  if (!items.length && !p.edit) throw new Error('담당 과목을 하나 이상 골라 주세요.');
  const noCls = items.find(x => !x.classes.length);
  if (noCls) throw new Error(noCls.grade + '학년 지도 반을 하나 이상 골라 주세요.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    const rows = items.map(x => [x.grade, x.subject, name, email, at, x.classes.join(',')]);
    const sh = ensureSheet_(ss, SHEET.subjects, HEADERS.subjects);
    if (sh.getLastColumn() < HEADERS.subjects.length) sh.getRange(1, 1, 1, HEADERS.subjects.length).setValues([HEADERS.subjects]);
    replaceRows_(sh, r => String(r[3]).trim().toLowerCase() === email, rows);
    appendLog_(ss, email, p.edit ? '교과교사 등록 수정' : '교과교사 등록', name, '', rows.map(r => r[0] + '학년 ' + r[1] + '(' + r[5] + '반)').join(', ') || '모두 해제');
    dropCache_(ss.getId(), ['subjects']);
  } finally {
    lock.releaseLock();
  }
  return mySubjects_(ss);
}

/** 교과 등록 해제: 본인 것은 누구나, 다른 사람 것(email 지정)은 관리자만. */
function removeSubject(grade, subject, email) {
  const ss = examSheet_();
  const me = currentEmail_();
  const who = String(email || me).trim().toLowerCase();
  if (who !== me) assertAdmin_(ss);
  grade = Number(grade); subject = String(subject);
  const sh = ss.getSheetByName(SHEET.subjects);
  if (sh) replaceRows_(sh, r => Number(r[0]) === grade && r[1] === subject && String(r[3]).trim().toLowerCase() === who, []);
  dropCache_(ss.getId(), ['subjects']);
  appendLog_(ss, me, '교과교사 등록 해제', who, grade + '학년 ' + subject, '');
  return { mine: mySubjects_(ss), all: isPrivileged_(ss, me, getSettings_(ss)) ? readSubjects_(ss) : [] };
}

/**
 * 교과교사 화면: 한 과목의 시험 일자, 반별 수강 학생, 반별 결시 현황.
 * 선택과목 파일에 그 과목이 있으면 수강 학생만, 없으면(공통과목) 반 전체를 응시 대상으로 봅니다.
 */
function getSubjectView(grade, subject) {
  grade = Number(grade); subject = String(subject || '').trim();
  const ss = examSheet_();
  const email = currentEmail_();
  const settings = getSettings_(ss);
  const admin = isPrivileged_(ss, email, settings);
  const reg = readSubjects_(ss).find(x => x.by === email && x.grade === grade && x.subject === subject);
  if (!admin && !reg) throw new Error('등록한 과목만 볼 수 있어요. 먼저 교과교사로 이 과목을 등록해 주세요.');
  const only = reg && reg.classes.length ? reg.classes : null; // 지도 반만
  const n = normSubj_(subject);
  const slots = readSchedule_(ss, settings.grades).filter(s => s.subjects[grade] &&
    String(s.subjects[grade]).split(/[\/,]/).some(x => normSubj_(x) === n));
  let idx = null, file = '', students = {};
  if (ELECT_ON) {
    try {
      const t = electives_(ss).grades[grade];
      if (t && t.subjects && t.subjects.length) { const m = matchSubjects_(subject, t.subjects); if (m) { idx = m[0]; file = t.file; } }
      if (t && t.students) students = t.students;
    } catch (e) { idx = null; }
  }
  const roster = readRoster_(ss).filter(r => r.grade === grade);
  const entries = readEntriesFast_(ss).filter(e => e.grade === grade);
  const status = readStatusFast_(ss).filter(s => s.grade === grade);
  const classes = (classesByGrade_(ss, settings.grades)[grade] || []).filter(c => !only || only.indexOf(c) >= 0).map(cls => {
    const all = roster.filter(r => r.cls === cls);
    const takers = idx == null ? all : all.filter(r => { const v = students[cls + '-' + r.num]; return v && (v.split('|')[1] || '')[idx] === '1'; });
    const nums = takers.map(r => r.num);
    return {
      cls: cls, total: all.length,
      takers: takers.map(r => ({ num: r.num, name: r.name })),
      slots: slots.map(s => {
        const st = status.find(x => x.cls === cls && x.date === s.date && x.period === s.period);
        const abs = entries.filter(e => e.cls === cls && e.date === s.date && e.period === s.period && nums.indexOf(e.num) >= 0)
          .map(e => ({ num: e.num, name: e.name, reason: e.reason, note: e.note }));
        return { state: st ? st.state : '', absents: abs };
      }),
    };
  });
  return {
    grade: grade, subject: subject, elective: idx != null, file: file, only: only,
    slots: slots.map(s => ({ date: s.date, period: s.period, full: s.subjects[grade] })),
    classes: classes,
  };
}

/** 첫 화면에서 바로 보여 줄 학급 자료(담임은 자기 반, 관리자는 마지막으로 본 반). 왕복 한 번을 줄임. */
function bootClass_(ss, settings, isAdmin, pref) {
  try {
    let g, c;
    if (isAdmin) {
      g = Number(pref && pref.grade); c = Number(pref && pref.cls);
      const cl = classesByGrade_(ss, settings.grades);
      if (!(cl[g] || []).includes(c)) { g = settings.grades[0]; c = (cl[g] || [])[0]; }
    } else {
      const me = myClass_(ss); if (!me) return null; g = me.grade; c = me.cls;
    }
    if (!g || !c) return null;
    const d = classData_(ss, g, c); d.grade = g; d.cls = c; return d;
  } catch (e) { return null; }
}

/** 한 학급의 명부와 지금까지 입력한 내용. */
function getClassData(grade, cls, token) {
  grade = Number(grade); cls = Number(cls);
  const ss = examSheet_();
  assertCanEdit_(ss, grade, cls, token);
  return classData_(ss, grade, cls);
}

function classData_(ss, grade, cls) {
  return {
    roster: rosterOf_(ss, grade, cls),
    entries: readEntriesFast_(ss).filter(e => e.grade === grade && e.cls === cls),
    status: readStatusFast_(ss).filter(s => s.grade === grade && s.cls === cls),
    pick: pickFor_(ss, grade, cls),
  };
}

function rosterOf_(ss, grade, cls) {
  return readRoster_(ss).filter(r => r.grade === grade && r.cls === cls).map(r => ({ num: r.num, name: r.name }));
}

/**
 * 한 학급 한 교시의 결시 현황을 통째로 저장합니다. list 가 비어 있으면 '결시없음'으로 제출됩니다.
 * @param {{grade:number, cls:number, date:string, period:string, list:{num:number, reason:string, note:string}[]}} p
 */
function saveSlot(p) {
  const grade = Number(p.grade), cls = Number(p.cls);
  const ss = examSheet_();
  const settings = assertCanEdit_(ss, grade, cls, p.token);
  const email = currentEmail_();
  const slot = readSchedule_(ss, settings.grades)
    .find(s => s.date === p.date && s.period === p.period && s.subjects[grade]);
  if (!slot) throw new Error('해당 학년의 시험 일정에 없는 교시입니다.');

  const roster = rosterOf_(ss, grade, cls);
  const names = {};
  roster.forEach(r => { names[r.num] = r.name; });
  const seen = {};
  const list = (p.list || []).map(x => {
    const num = Number(x.num);
    if (!names[num]) throw new Error(grade + '학년 ' + cls + '반 ' + num + '번 학생이 명부에 없습니다.');
    if (seen[num]) throw new Error(num + '번이 두 번 입력되었습니다.');
    if (REASONS.indexOf(x.reason) < 0) throw new Error(num + '번 학생의 결시 사유를 골라 주세요.');
    seen[num] = true;
    return { num: num, reason: x.reason, note: String(x.note || '').slice(0, 200) };
  }).sort((a, b) => a.num - b.num);

  const who = isPrivileged_(ss, email, settings) ? email : email + ' (' + (teacherFromToken_(ss, p.token) || {}).name + ')';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let en, st;
  try {
    const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    const subject = slot.subjects[grade];
    const same = r => r[0] === p.date && r[1] === p.period && Number(r[2]) === grade && Number(r[3]) === cls;
    en = replaceRows_(ensureSheet_(ss, SHEET.entries, HEADERS.entries), same, list.map(x =>
      [p.date, p.period, grade, cls, x.num, names[x.num], subject, x.reason, x.note, email, now]));
    // clear: 마지막 학생을 지워 명단이 비면 '결시없음'이 아니라 미입력 상태로 되돌림
    st = replaceRows_(ensureSheet_(ss, SHEET.status, HEADERS.status), same, (p.clear && !list.length) ? [] :
      [[p.date, p.period, grade, cls, list.length ? '입력완료' : '결시없음', list.length, email, now]]);
    const fmt = rows => rows.length ? rows.map(r => r[4] + '번 ' + r[7]).join(', ') : '(없음)';
    putCache_(ss.getId(), 'entries', en.rows.filter(r => r[0]), ROWS_TTL);
    putCache_(ss.getId(), 'status', st.rows.filter(r => r[0]), ROWS_TTL);
    appendLog_(ss, who, p.date + ' ' + p.period, grade + '학년 ' + cls + '반',
      fmt(en.removed), list.length ? list.map(x => x.num + '번 ' + x.reason).join(', ') : (p.clear ? '미입력으로 되돌림' : '결시없음'));
  } finally {
    lock.releaseLock();
  }
  // 방금 읽고 쓴 내용으로 바로 돌려줌(시트를 다시 읽지 않음)
  const mineRow = r => Number(r[2]) === grade && Number(r[3]) === cls;
  return {
    roster: roster,
    entries: en.rows.filter(r => r[0] && mineRow(r)).map(entryFromRow_),
    status: st.rows.filter(r => r[0] && mineRow(r)).map(statusFromRow_),
    pick: pickFor_(ss, grade, cls),
  };
}

/**
 * 여러 교시를 한 번에 '결시없음'으로 제출합니다. 이미 결시자 명단이 있는 교시는 덮어쓰지 않고 건너뜁니다.
 * @param {{grade:number, cls:number, slots:{date:string, period:string}[]}} p
 */
function saveNoneMany(p) {
  const grade = Number(p.grade), cls = Number(p.cls);
  const ss = examSheet_();
  const settings = assertCanEdit_(ss, grade, cls, p.token);
  const email = currentEmail_();
  const sched = readSchedule_(ss, settings.grades).filter(s => s.subjects[grade]);
  const want = {};
  (p.slots || []).forEach(x => {
    if (!sched.some(s => s.date === x.date && s.period === x.period)) throw new Error(x.date + ' ' + x.period + '은(는) 이 학년의 시험 교시가 아닙니다.');
    want[x.date + '|' + x.period] = true;
  });
  if (!Object.keys(want).length) throw new Error('제출할 교시를 골라 주세요.');
  const key = r => r[0] + '|' + r[1];
  const mine = r => Number(r[2]) === grade && Number(r[3]) === cls;
  const who = isPrivileged_(ss, email, settings) ? email : email + ' (' + (teacherFromToken_(ss, p.token) || {}).name + ')';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let st, entryRows, skipped, done;
  try {
    ensureSheet_(ss, SHEET.entries, HEADERS.entries);
    const allEntries = rowsOf_(ss, SHEET.entries);
    putCache_(ss.getId(), 'entries', allEntries, ROWS_TTL);
    entryRows = allEntries.filter(r => mine(r));
    const hasList = {};
    entryRows.forEach(r => { hasList[key(r)] = true; });
    skipped = Object.keys(want).filter(k => hasList[k]);
    done = Object.keys(want).filter(k => !hasList[k]);
    if (done.length) {
      const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
      const set = {}; done.forEach(k => { set[k] = true; });
      st = replaceRows_(ensureSheet_(ss, SHEET.status, HEADERS.status), r => mine(r) && set[key(r)],
        done.map(k => { const d = k.split('|'); return [d[0], d[1], grade, cls, '결시없음', 0, email, now]; }));
      putCache_(ss.getId(), 'status', st.rows.filter(r => r[0]), ROWS_TTL);
      appendLog_(ss, who, done.map(k => k.replace('|', ' ')).join(', '), grade + '학년 ' + cls + '반', '', '결시없음(일괄)');
    }
  } finally {
    lock.releaseLock();
  }
  return {
    done: done.map(k => k.replace('|', ' ')),
    skipped: skipped.map(k => k.replace('|', ' ')),
    data: {
      roster: rosterOf_(ss, grade, cls),
      entries: entryRows.map(entryFromRow_),
      status: (st ? st.rows.filter(r => r[0] && mine(r)).map(statusFromRow_) : readStatusFast_(ss).filter(x => x.grade === grade && x.cls === cls)),
      pick: pickFor_(ss, grade, cls),
    },
  };
}

/** 시험본부 화면 자료. */
function getDashboard() {
  const ss = examSheet_();
  assertAdmin_(ss);
  return { entries: readEntries_(ss), status: readStatus_(ss), updatedAt: new Date().toISOString() };
}

/**
 * 시험 전환: 새 시험 시트 주소(또는 ID)를 받아 앱 시트를 준비하고, 앞으로 그 시트를 쓰도록 바꿉니다.
 * 담당자(OWNER_EMAILS 또는 배포 계정)만 할 수 있습니다.
 */
function switchExam(urlOrId) {
  const email = currentEmail_();
  let can = isOwner_(email);
  if (!can && examSheetId_()) { try { can = adminsOf_(examSheet_()).indexOf(email) >= 0; } catch (e) {} }
  if (!can) throw new Error('시험 전환은 시험본부 담당자만 할 수 있습니다.');
  const m = String(urlOrId || '').match(/[-\w]{25,}/);
  if (!m) throw new Error('구글 시트 주소를 확인해 주세요.');
  let ss;
  try { ss = SpreadsheetApp.openById(m[0]); }
  catch (e) { throw new Error('시트를 열 수 없습니다. 앱을 배포한 계정에 그 시트의 편집 권한이 있는지 확인해 주세요.'); }
  clearCache_(ss.getId());
  const report = prepareExamSheet_(ss, email);
  copyTeachersFrom_(examSheetId_(), ss);
  copyAdminsFrom_(examSheetId_(), ss.getId());
  PropertiesService.getScriptProperties().setProperty('EXAM_SHEET_ID', ss.getId());
  return report;
}

/** 지금 시험 시트를 다시 점검합니다(초기 설정을 고친 뒤 확인용). */
function checkExam() {
  const ss = examSheet_();
  assertAdmin_(ss);
  clearCache_(ss.getId());
  return prepareExamSheet_(ss, currentEmail_());
}

/* ───────────── 시험본부 담당자 ─────────────
 * 시험마다 스크립트 속성 'ADMINS:<시트ID>'에 저장(초기 설정 시트가 보호되어 있어도 앱에서 바꿀 수 있게).
 * 아직 앱에서 정한 적이 없으면 초기 설정의 '관리자 이메일'을 씁니다. 앱을 배포한 계정은 항상 담당자입니다. */
function adminKey_(id) { return 'ADMINS:' + id; }

function adminsOf_(ss, settings) {
  return memo_('admins:' + ss.getId(), () => {
    const raw = PropertiesService.getScriptProperties().getProperty(adminKey_(ss.getId()));
    if (raw !== null) { try { return JSON.parse(raw); } catch (e) {} }
    return (settings || getSettings_(ss)).admins;
  });
}

/** 시험본부 담당자 목록 저장(담당자만). 이메일 목록을 통째로 바꿉니다. */
function setAdmins(list) {
  const ss = examSheet_();
  assertAdmin_(ss);
  const email = currentEmail_();
  const clean = [];
  (list || []).forEach(x => {
    const v = String(x || '').trim().toLowerCase();
    if (!v) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new Error(v + ' 은(는) 이메일 주소가 아닙니다.');
    if (clean.indexOf(v) < 0) clean.push(v);
  });
  if (!clean.length && !isOwner_(email)) throw new Error('담당자를 한 명 이상 남겨 주세요.');
  const before = adminsOf_(ss).join(', ');
  PropertiesService.getScriptProperties().setProperty(adminKey_(ss.getId()), JSON.stringify(clean));
  delete MEMO_['admins:' + ss.getId()];
  appendLog_(ss, email, '시험본부 담당자', '', before, clean.join(', '));
  return clean;
}

/** 시험 전환 때, 새 시험에 담당자가 정해지지 않았으면 이전 시험 담당자를 그대로 가져옵니다(앱에서 바로 고칠 수 있음). */
function copyAdminsFrom_(prevId, newId) {
  const props = PropertiesService.getScriptProperties();
  if (!prevId || prevId === newId || props.getProperty(adminKey_(newId)) !== null) return;
  const prev = props.getProperty(adminKey_(prevId));
  if (prev !== null) props.setProperty(adminKey_(newId), prev);
}

/* ───────────── 시험 시트 준비 ───────────── */

function prepareExamSheet_(ss, email) {
  const problems = [];
  ['init', 'roster', 'schedule'].forEach(k => {
    if (!ss.getSheetByName(SHEET[k])) problems.push("'" + SHEET[k] + "' 시트가 없습니다.");
  });
  if (problems.length) throw new Error(problems.join(' '));

  // 초기 설정에 앱 설정 항목이 없으면 아래쪽에 추가
  const init = ss.getSheetByName(SHEET.init);
  const labels = init.getRange(1, 1, Math.max(init.getLastRow(), 1), 1).getDisplayValues().map(r => r[0].trim());
  const missing = SETTING_ROWS.filter(r => labels.indexOf(r[0]) < 0).map(r => r.slice());
  let settingWarning = '';
  if (missing.length) {
    missing.forEach(r => { if (r[0] === '관리자 이메일' && !r[1]) r[1] = email; });
    try {
      init.getRange(init.getLastRow() + 2, 1, missing.length, 3).setValues(missing);
      clearCache_(ss.getId());
    } catch (e) {
      // 초기 설정 시트가 보호되어 있으면 앱 계정이 쓸 수 없음 → 기본값으로 동작하고 안내
      settingWarning = "초기 설정 시트가 보호되어 있어 앱 설정 항목을 추가하지 못했습니다. 시트 담당자가 A열에 '"
        + missing.filter(r => r[1] !== '').map(r => r[0] + "'(예: " + r[1] + ')').join(", '")
        + ' 를 직접 추가해 주세요. 그 전까지는 기본값(응시 학년 1,2,3 / goedu.kr)으로 동작합니다.';
    }
  }

  ensureSheet_(ss, SHEET.entries, HEADERS.entries)
    .getRange('H2:H').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(REASONS, true).build());
  ensureSheet_(ss, SHEET.status, HEADERS.status);
  ensureSheet_(ss, SHEET.log, HEADERS.log);

  const settings = getSettings_(ss);
  const classes = classesByGrade_(ss, settings.grades);
  const schedule = readSchedule_(ss, settings.grades);
  const entries = readEntries_(ss);
  return {
    examName: settings.examName || ss.getName(),
    grades: settings.grades.map(g => ({
      grade: g,
      classes: (classes[g] || []).length,
      students: readRoster_(ss).filter(r => r.grade === g).length,
      slots: schedule.filter(s => s.subjects[g]).length,
    })),
    leftover: entries.length,
    warnings: [
      settingWarning,
      settings.grades.some(g => !(classes[g] || []).length) ? '명부에 응시 학년 학생이 없습니다. syncAll 동기화를 확인해 주세요.' : '',
      !schedule.length ? '일정표에서 시험 교시를 찾지 못했습니다.' : '',
      entries.length ? '결시 입력 시트에 이미 ' + entries.length + '건이 있습니다. 이전 시험 자료라면 지워 주세요.' : '',
    ].filter(Boolean),
  };
}

/** 새 시험 시트에 담임 등록이 비어 있으면 이전 시험 시트의 등록을 그대로 가져옵니다(같은 학년도 안에서 재등록 불필요). */
function copyTeachersFrom_(prevId, ss) {
  if (!prevId || prevId === ss.getId() || readTeachers_(ss).length) return;
  try {
    const prev = SpreadsheetApp.openById(prevId).getSheetByName(SHEET.teachers);
    if (!prev || prev.getLastRow() < 2) return;
    const rows = prev.getRange(2, 1, prev.getLastRow() - 1, HEADERS.teachers.length).getDisplayValues();
    ensureSheet_(ss, SHEET.teachers, HEADERS.teachers).getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    dropCache_(ss.getId(), ['teachers']);
  } catch (e) { /* 이전 시트를 못 열면 새로 등록 */ }
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:B').setNumberFormat('@'); // 시험일자·교시를 글자 그대로 저장(날짜로 바뀌지 않게)
  }
  return sh;
}

/* ───────────── 권한 ───────────── */

function currentEmail_() {
  const email = memo_('email', () => (Session.getActiveUser().getEmail() || '').toLowerCase());
  if (!email) throw new Error('로그인한 계정을 확인할 수 없습니다. 학교 계정으로 다시 접속해 주세요.');
  return email;
}

function isOwner_(email) {
  const owners = memo_('owners', () => {
    const raw = PropertiesService.getScriptProperties().getProperty('OWNER_EMAILS') || '';
    const o = raw.split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    o.push((Session.getEffectiveUser().getEmail() || '').toLowerCase());
    return o;
  });
  return owners.indexOf(email) >= 0;
}

function inAllowedDomain_(email, settings) {
  return settings.domains.indexOf(email.split('@')[1] || '') >= 0;
}

function isPrivileged_(ss, email, settings) {
  return isOwner_(email) || adminsOf_(ss, settings).indexOf(email) >= 0;
}

/**
 * 입력 권한 확인. 관리자는 모든 반, 담임은 로그인한 반만.
 * skipTeacher=true 는 등록·로그인 화면용(학교 계정인지만 확인).
 */
function assertCanEdit_(ss, grade, cls, token, skipTeacher) {
  const email = currentEmail_();
  const settings = getSettings_(ss);
  if (settings.grades.indexOf(grade) < 0) throw new Error(grade + '학년은 이번 시험 응시 학년이 아닙니다.');
  if (isPrivileged_(ss, email, settings)) return settings;
  if (!inAllowedDomain_(email, settings)) {
    throw new Error(email + ' 계정은 입력 권한이 없습니다. 학교(' + settings.domains.join(', ') + ') 계정으로 접속해 주세요.');
  }
  if (skipTeacher) return settings;
  const t = teacherFromToken_(ss, token);
  if (!t) throw new Error(email + ' 계정은 아직 담임으로 등록되지 않았습니다. 페이지를 새로고침한 뒤 [담임교사 등록]을 해 주세요.');
  if (t.grade !== grade || t.cls !== cls) throw new Error(t.grade + '학년 ' + t.cls + '반 담임으로 등록되어 있어 다른 반은 입력할 수 없습니다.');
  return settings;
}

function assertAdmin_(ss) {
  const email = currentEmail_();
  if (isOwner_(email) || adminsOf_(ss).indexOf(email) >= 0) return;
  throw new Error('시험본부 화면을 볼 권한이 없습니다. 초기 설정의 관리자 이메일을 확인해 주세요.');
}

/* ───────────── 읽기 ───────────── */

function examSheetId_() {
  return PropertiesService.getScriptProperties().getProperty('EXAM_SHEET_ID') || '';
}

function examSheet_() {
  const id = examSheetId_();
  if (!id) throw new Error('아직 시험이 설정되지 않았습니다. 시험본부 화면에서 [시험 전환]을 해 주세요.');
  // 캐시만으로 끝나는 요청은 시트를 열지 않도록, 실제로 필요할 때만 openById
  return memo_('ss', () => {
    const real = () => memo_('ssReal', () => SpreadsheetApp.openById(id));
    return {
      getId: () => id,
      getUrl: () => 'https:' + '//docs.google.com/spreadsheets/d/' + id + '/edit',
      getName: () => real().getName(),
      getSheetByName: n => real().getSheetByName(n),
      insertSheet: n => real().insertSheet(n),
    };
  });
}

/** 초기 설정 시트의 A열 항목명 → B열 값. */
function getSettings_(ss) {
  const map = cached_(ss, 'settings', () => {
    const sh = ss.getSheetByName(SHEET.init);
    const m = {};
    if (sh) sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 2).getDisplayValues()
      .forEach(r => { const k = r[0].trim(); if (k && !(k in m)) m[k] = r[1].trim(); });
    return m;
  });
  const list = v => String(v || '').split(/[,\s]+/).map(s => s.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  const grades = list(map['응시 학년'] || '1,2,3').map(Number).filter(g => g >= 1 && g <= 3);
  return {
    examName: map['시험명'] || '',
    grades: grades.length ? grades : [1, 2, 3],
    domains: list(map['입력 허용 도메인'] || 'goedu.kr'),
    admins: list(map['관리자 이메일']),
  };
}

function readRoster_(ss) {
  return memo_('roster:' + ss.getId(), () => cached_(ss, 'roster', () =>
    ss.getSheetByName(SHEET.roster).getDataRange().getDisplayValues().slice(1)
      .filter(r => r[1] && r[2] && r[3] && r[4])
      .map(r => [Number(r[1]), Number(r[2]), Number(r[3]), r[4]]))
    .map(r => ({ grade: r[0], cls: r[1], num: r[2], name: r[3] })));
}

function classesByGrade_(ss, grades) {
  const out = {};
  readRoster_(ss).forEach(r => {
    if (grades.indexOf(r.grade) < 0) return;
    out[r.grade] = out[r.grade] || [];
    if (out[r.grade].indexOf(r.cls) < 0) out[r.grade].push(r.cls);
  });
  Object.keys(out).forEach(g => out[g].sort((a, b) => a - b));
  return out;
}

/**
 * 일정표 → [{date, period, subjects:{1:'과목',2:'과목'}}]
 * 날짜는 하루의 첫 줄에만 있으므로 아래 줄로 이어 받습니다. 과목이 빈 칸이면 그 학년은 시험이 없는 교시입니다.
 */
function readSchedule_(ss, grades) {
  const rows = cached_(ss, 'schedule', () => ss.getSheetByName(SHEET.schedule).getDataRange().getDisplayValues()
    .map(r => r.slice(0, 5)));
  const out = [];
  let date = '';
  rows.slice(1).forEach(r => {
    if (r[0] && /\d/.test(r[0])) date = r[0].trim();
    const period = (r[1] || '').trim();
    if (!date || !/교시/.test(period)) return;
    const subjects = {};
    grades.forEach(g => {
      const v = (r[1 + g] || '').replace(/\s*\n\s*/g, ' ').trim();
      if (v && !NO_EXAM.test(v)) subjects[g] = v; // 자습·하교는 시험이 없는 교시
    });
    if (Object.keys(subjects).length) out.push({ date: date, period: period, subjects: subjects });
  });
  return out;
}

/** 시트를 직접 읽음(시험본부·점검용). 읽은 값으로 캐시도 새로 고침. */
function readEntries_(ss) {
  const rows = rowsOf_(ss, SHEET.entries);
  putCache_(ss.getId(), 'entries', rows, ROWS_TTL);
  return rows.map(entryFromRow_);
}
/** 캐시 우선(담임 화면용). */
function readEntriesFast_(ss) {
  return cached_(ss, 'entries', () => rowsOf_(ss, SHEET.entries), ROWS_TTL).map(entryFromRow_);
}
function rowsOf_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) return [];
  return sh.getDataRange().getDisplayValues().slice(1).filter(r => r[0]);
}

function entryFromRow_(r) {
  return {
    date: r[0], period: r[1], grade: Number(r[2]), cls: Number(r[3]), num: Number(r[4]),
    name: r[5], subject: r[6], reason: r[7], note: r[8], by: r[9], at: r[10],
  };
}

function readStatus_(ss) {
  const rows = rowsOf_(ss, SHEET.status);
  putCache_(ss.getId(), 'status', rows, ROWS_TTL);
  return rows.map(statusFromRow_);
}
function readStatusFast_(ss) {
  return cached_(ss, 'status', () => rowsOf_(ss, SHEET.status), ROWS_TTL).map(statusFromRow_);
}

function statusFromRow_(r) {
  return {
    date: r[0], period: r[1], grade: Number(r[2]), cls: Number(r[3]),
    state: r[4], count: Number(r[5]), by: r[6], at: r[7],
  };
}

/* ───────────── 쓰기 ───────────── */

/**
 * match(row)가 참인 줄을 지우고 newRows 를 끝에 붙입니다.
 * 줄을 하나씩 지우면(deleteRow) 아주 느려서, 첫 일치 줄부터 끝까지를 한 번에 다시 씁니다.
 * @return {{removed: string[][], rows: string[][]}} 지운 줄들, 저장 뒤 시트의 데이터 줄(머리글 제외, 글자값)
 */
function replaceRows_(sh, match, newRows) {
  const range = sh.getDataRange();
  const shown = range.getDisplayValues();
  const width = Math.max(shown[0].length, newRows.length ? newRows[0].length : 0);
  const pad = r => { const x = r.slice(); while (x.length < width) x.push(''); return x; };
  const add = newRows.map(r => pad(r.map(v => v === null || v === undefined ? '' : v)));
  const first = shown.findIndex((r, i) => i >= 1 && match(r));
  const removed = shown.filter((r, i) => i >= 1 && match(r));
  if (first < 0) {
    if (add.length) sh.getRange(shown.length + 1, 1, add.length, width).setValues(add);
  } else {
    // 첫 일치 줄 아래만 다시 씀. 원래 값(getValues)을 써야 날짜·숫자 서식이 그대로 유지됨
    const raw = sh.getRange(first + 1, 1, shown.length - first, width).getValues();
    const tail = raw.filter((r, i) => !match(shown[first + i])).concat(add);
    const old = shown.length - first;
    if (tail.length) sh.getRange(first + 1, 1, tail.length, width).setValues(tail);
    if (old > tail.length) sh.getRange(first + 1 + tail.length, 1, old - tail.length, width).clearContent();
  }
  const rows = shown.slice(1).filter(r => !match(r)).map(pad)
    .concat(add.map(r => r.map(v => String(v))));
  return { removed: removed, rows: rows };
}

function appendLog_(ss, email, where, col, before, after) {
  const sh = ensureSheet_(ss, SHEET.log, HEADERS.log);
  const ts = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  sh.appendRow([ts, email, where, col, before, after]);
}

/* ───────────── 선택과목 명단 ─────────────
 * 시험 시트와 같은 폴더에 'N학년 선택과목 현황.xlsx'(또는 같은 이름의 구글 시트)를 두면 자동으로 읽습니다.
 * 형식: 1행 '학년·반·번호·성명·성별', 1~2행에 과목명, 학생 줄의 과목 칸에 값(1)이 있으면 그 과목 수강.
 * 일정표의 과목명(예: '경제/지구시스템과학')과 맞춰, 그 교시엔 해당 과목 학생 번호만 담임 화면에 보여 줍니다.
 * 과목명을 찾지 못한 교시나 파일이 없는 학년은 전체 번호를 보여 줍니다. 파일에 없는 학생은 선택과목 교시에서 빠집니다. */
const ELECT_TTL = 21600;
const ELECT_ON = true; // false 로 두면 선택과목 거르기를 끄고 모든 교시에 전체 번호 표시

function electives_(ss) {
  return memo_('elect:' + ss.getId(), () => {
    const r = cached_(ss, 'elect', () => loadElectives_(ss), ELECT_TTL);
    if (r.error) dropCache_(ss.getId(), ['elect']); // 권한 승인 전 오류 등은 캐시하지 않음
    return r;
  });
}

/** 같은 폴더에서 학년별 선택과목 파일을 찾아 읽음 → {grades:{2:{file, updated, subjects:[], students:{'반-번호':'이름|0101..'}}}, error} */
function loadElectives_(ss) {
  const out = { grades: {}, error: '' };
  try {
    const parents = DriveApp.getFileById(ss.getId()).getParents();
    if (!parents.hasNext()) return out;
    const folder = parents.next();
    const best = {};
    const it = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      const m = f.getName().match(/([1-3])\s*학년.*선택\s*과목/);
      if (!m) continue;
      const mt = f.getMimeType();
      if (!/spreadsheetml|google-apps\.spreadsheet/.test(mt)) continue;
      const g = Number(m[1]);
      if (!best[g] || f.getLastUpdated() > best[g].getLastUpdated()) best[g] = f;
    }
    Object.keys(best).forEach(g => {
      const f = best[g];
      try {
        const rows = f.getMimeType().indexOf('google-apps') >= 0
          ? SpreadsheetApp.openById(f.getId()).getSheets()[0].getDataRange().getDisplayValues()
          : xlsxRows_(f.getBlob());
        const t = electTable_(rows, Number(g));
        t.file = f.getName();
        t.updated = Utilities.formatDate(f.getLastUpdated(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
        out.grades[g] = t;
      } catch (e) {
        out.grades[g] = { file: f.getName(), error: '읽지 못했습니다: ' + (e && e.message || e), subjects: [], students: {} };
      }
    });
  } catch (e) {
    out.error = '선택과목 파일을 찾지 못했습니다: ' + (e && e.message || e);
  }
  return out;
}

/** xlsx 첫 시트를 2차원 문자열 배열로 (Drive 고급 서비스 없이 압축을 풀어 읽음).
 * XmlService 는 이 크기의 시트에 50초 가까이 걸려 정규식으로 바로 읽습니다(1초 안팎). */
function xlsxRows_(blob) {
  const files = {};
  Utilities.unzip(blob.setContentType('application/zip')).forEach(b => { files[b.getName()] = b; });
  const unesc = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
  const texts = x => { const out = []; const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g; let m; while ((m = re.exec(x))) out.push(m[1]); return unesc(out.join('')); };
  const strings = [];
  if (files['xl/sharedStrings.xml']) {
    const re = /<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g; let m;
    const x = files['xl/sharedStrings.xml'].getDataAsString('UTF-8');
    while ((m = re.exec(x))) strings.push(texts(m[1]));
  }
  const sheetName = Object.keys(files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!sheetName) throw new Error('시트가 없습니다.');
  const xml = files[sheetName].getDataAsString('UTF-8');
  const out = [];
  const reRow = /<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g;
  const reCell = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
  const attr = (a, k) => { const m = a.match(new RegExp('\\b' + k + '="([^"]*)"')); return m ? m[1] : ''; };
  let rm, rowNo = 0;
  while ((rm = reRow.exec(xml))) {
    const rAttr = attr(rm[1], 'r');
    const r = (rAttr ? Number(rAttr) : rowNo + 1) - 1; rowNo = r + 1;
    const vals = [];
    let cm, colNo = 0;
    const body = rm[2] || '';
    reCell.lastIndex = 0;
    while ((cm = reCell.exec(body))) {
      const ref = (attr(cm[1], 'r').match(/^[A-Z]+/) || [''])[0];
      let col = 0; for (let i = 0; i < ref.length; i++) col = col * 26 + ref.charCodeAt(i) - 64;
      if (!col) col = colNo + 1; colNo = col;
      const t = attr(cm[1], 't'), inner = cm[2] || '';
      const vm = inner.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/);
      let val = '';
      if (t === 's' && vm) val = strings[Number(vm[1])] || '';
      else if (t === 'inlineStr') val = texts(inner);
      else if (vm) val = unesc(vm[1]);
      vals[col - 1] = val;
    }
    out[r] = vals;
  }
  for (let i = 0; i < out.length; i++) out[i] = Array.from(out[i] || [], x => x == null ? '' : String(x));
  return out;
}

/** 표에서 머리글(번호 칸)과 과목 칸을 찾아 학생별 수강 과목을 만듦. */
function electTable_(rows, grade) {
  const h = rows.findIndex(r => r && r.some(v => String(v).trim() === '번호'));
  if (h < 0) throw new Error("'번호' 머리글을 찾지 못했습니다.");
  const head = rows[h].map(v => String(v || '').trim());
  const iG = head.indexOf('학년'), iC = head.indexOf('반'), iN = head.indexOf('번호'), iName = head.indexOf('성명');
  const sub = (rows[h + 1] || []).map(v => String(v || '').trim());
  const subRow = sub.some(Boolean) && !/^\d+$/.test(sub[iN] || '');
  const width = Math.max(head.length, sub.length);
  const cols = [];
  for (let j = 0; j < width; j++) {
    if ([iG, iC, iN, iName].indexOf(j) >= 0 || head[j] === '성별') continue;
    const name = (subRow && sub[j]) || head[j];
    if (!name || /이동|통합|비고|성별/.test(name + head[j])) continue;
    cols.push({ j: j, name: name });
  }
  const students = {};
  rows.slice(h + (subRow ? 2 : 1)).forEach(r => {
    if (!r) return;
    const c = Number(r[iC]), n = Number(r[iN]);
    if (!c || !n) return;
    if (iG >= 0 && r[iG] && Number(r[iG]) !== grade) return;
    students[c + '-' + n] = String(r[iName] || '').trim() + '|' +
      cols.map(x => { const v = String(r[x.j] || '').trim(); return v && v !== '0' ? '1' : '0'; }).join('');
  });
  return { subjects: cols.map(x => x.name), students: students };
}

const normSubj_ = s => String(s || '').replace(/[\s·・.\-_()（）]/g, '').replace(/Ⅰ/g, '1').replace(/Ⅱ/g, '2').replace(/Ⅲ/g, '3').toUpperCase();

/** 일정표 과목명(여러 과목은 '/'로 구분) → 파일의 과목 번호들. 하나라도 못 찾으면 null(전체 번호). */
function matchSubjects_(slotSubject, subjects) {
  const parts = String(slotSubject || '').split(/[\/,]/).map(s => s.trim()).filter(Boolean);
  if (!parts.length || !subjects.length) return null;
  const norm = subjects.map(normSubj_);
  const idx = [];
  for (const p of parts) {
    const n = normSubj_(p);
    let i = norm.indexOf(n);
    if (i < 0) {
      const cand = norm.map((x, k) => (x && (n.indexOf(x) >= 0 || x.indexOf(n) >= 0)) ? k : -1).filter(k => k >= 0);
      if (cand.length !== 1) return null;
      i = cand[0];
    }
    idx.push(i);
  }
  return idx;
}

/** 한 학급의 교시별 응시 번호: {'날짜|교시': [번호…]}. 필터가 필요 없는 교시는 빠짐. */
function pickFor_(ss, grade, cls) {
  if (!ELECT_ON) return {};
  try {
    const t = electives_(ss).grades[grade];
    if (!t || !t.subjects || !t.subjects.length) return {};
    const roster = rosterOf_(ss, grade, cls);
    const out = {};
    readSchedule_(ss, getSettings_(ss).grades).forEach(s => {
      const idx = matchSubjects_(s.subjects[grade], t.subjects);
      if (!idx) return;
      const nums = roster.filter(r => {
        const v = t.students[cls + '-' + r.num];
        if (!v) return false; // 선택과목 파일에 없는 학생은 응시 대상이 아님
        const bits = v.split('|')[1] || '';
        return idx.some(i => bits[i] === '1');
      }).map(r => r.num);
      if (nums.length < roster.length) out[s.date + '|' + s.period] = nums;
    });
    return out;
  } catch (e) { return {}; }
}

/** 시험본부: 선택과목 파일 인식 결과(교시별로 어느 과목과 맞췄는지). reload=true 이면 파일을 다시 읽음. */
function getElectives(reload) {
  const ss = examSheet_();
  assertAdmin_(ss);
  if (reload) { dropCache_(ss.getId(), ['elect']); delete MEMO_['elect:' + ss.getId()]; }
  const el = electives_(ss);
  const settings = getSettings_(ss);
  const schedule = readSchedule_(ss, settings.grades);
  return {
    error: el.error,
    grades: settings.grades.map(g => {
      const t = el.grades[g];
      if (!t) return { grade: g, file: '', slots: [] };
      const count = i => Object.keys(t.students).filter(k => (t.students[k].split('|')[1] || '')[i] === '1').length;
      return {
        grade: g, file: t.file, updated: t.updated || '', error: t.error || '',
        students: Object.keys(t.students).length,
        slots: schedule.filter(s => s.subjects[g]).map(s => {
          const idx = matchSubjects_(s.subjects[g], t.subjects || []);
          return { date: s.date, period: s.period, subject: s.subjects[g],
            matched: idx ? idx.map(i => t.subjects[i] + ' ' + count(i) + '명') : null };
        }),
      };
    }),
  };
}

/** 편집기에서 한 번 실행: 드라이브 읽기 권한을 승인하고, 선택과목 파일 인식 결과를 실행 로그에 보여 줍니다. */
function checkElectives() {
  // 드라이브 권한을 빼고 승인했으면 여기서 권한 창을 다시 띄움
  ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, ['https:' + '//www.googleapis.com/auth/drive.readonly']);
  const r = getElectives(true);
  console.log(JSON.stringify(r, null, 1));
  return r;
}
