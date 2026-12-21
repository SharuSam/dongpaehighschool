// 관리자 점검 기준(criteria.js) 테스트: node test/criteria-tests.js
'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path');
// 브라우저 저장소 흉내
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const sess = {};
globalThis.sessionStorage = { getItem: k => (k in sess ? sess[k] : null), setItem: (k, v) => { sess[k] = String(v); }, removeItem: k => { delete sess[k]; } };

const R = require('../app/rules.js');
const C = require('../app/checklist.js');
const K = require('../app/criteria.js');
const A = require('../app/analyzer.js');

let pass = 0;
const jobs = [];
function t(name, fn) {
  jobs.push(Promise.resolve().then(fn).then(() => { pass++; console.log('  ✓ ' + name); }, e => { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }));
}
function issues(text, area, extra) {
  const rec = Object.assign({ text, area, subject: '', name: '' }, extra || {});
  return A.checkRecord(rec, { disabled: C.disabledRules(C.ITEMS.map(i => i.id)) });
}

console.log('관리자 점검 기준');
t('공개용 기준 파일(app/criteria.json)이 올바른 모양', () => {
  const o = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'criteria.json'), 'utf8'));
  const c = K.clean(o);
  assert.strictEqual(c.schema, 1);
  assert(Array.isArray(c.newItems) && Array.isArray(c.admins));
});
t('받은 파일의 엉뚱한 값은 버림', () => {
  const c = K.clean({ baseYear: 'abc', areas: { nope: { name: 'x' }, jinro: { name: '진로', limit: 99999 } }, newItems: [{ id: 'bad id', section: 's2' }, { id: 'c-ok', section: 'zz' }], admins: [{ id: 'a', salt: 'x', hash: 'y' }] });
  assert.strictEqual(c.baseYear, 0);
  assert(!c.areas.nope); assert.strictEqual(c.areas.jinro.limit, 0);
  assert.strictEqual(c.newItems.length, 0); assert.strictEqual(c.admins.length, 0);
});

// 실제 적용 (한 번만: 기준이 프로그램 전체에 얹힘)
const before = { items: C.ITEMS.length, sections: C.SECTIONS.length };
const delItem = C.ITEMS.find(i => i.rules.includes('mock'));
K.apply({
  baseYear: 2027, versionLabel: '2027학년도 기재요령(고) 기준',
  areas: { haengteuk: { name: '행동특성 및 종합의견(수정)', limit: 200 } },
  sections: { s12: { title: '독서활동(이름 바꿈)' }, s9: { deleted: true } },
  items: { [delItem.id]: { deleted: true } },
  newSections: [{ id: 'csx1', no: '15', title: '학교 자체 점검', roles: ['homeroom'] }],
  newItems: [{ id: 'c-t1', section: 'csx1', no: '15-1', title: '학교 행사명 쓰지 않기', words: ['한마음축제', '푸른제'], areas: ['jayul', 'haengteuk'], sev: 'error' },
    { id: 'c-t2', section: 's2', no: '2-추가', title: '직접 확인할 항목' }]
});
t('기준 학년도와 기준 이름이 바뀜', () => { assert.strictEqual(R.BASE_YEAR, 2027); assert.strictEqual(R.VERSION, '2027학년도 기재요령(고) 기준'); });
t('영역 이름·글자 수가 바뀜', () => { const a = R.AREAS.find(x => x.id === 'haengteuk'); assert.strictEqual(a.limit, 200); assert(/수정/.test(a.name)); });
t('새 글자 수는 기준 학년도부터, 그 전 학년도는 처음 기준', () => {
  const long = '가'.repeat(250) + '.';
  assert(issues(long, 'haengteuk', { year: 2027 }).some(i => i.rule === 'limit'));
  assert(!issues(long, 'haengteuk', { year: 2026 }).some(i => i.rule === 'limit'));
  assert(!issues('가'.repeat(450) + '.', 'haengteuk', { year: 2025 }).some(i => i.rule === 'limit'), '2025학년도는 500자');
});
t('구분 이름 바꾸기·삭제', () => {
  assert(C.SECTIONS.find(s => s.id === 's12').title === '독서활동(이름 바꿈)');
  assert(!C.SECTIONS.find(s => s.id === 's9'));
  assert.strictEqual(C.SECTIONS.length, before.sections); // 하나 지우고 하나 더함
});
t('항목을 지우면 그 자동 규칙도 꺼짐', () => {
  assert(!C.ITEMS.find(i => i.id === delItem.id));
  assert(C.REMOVED_RULES.mock);
  assert(!issues('모의고사 성적이 오름.', 'seteuk').some(i => i.rule === 'mock'));
});
t('새 항목의 찾을 단어를 자동으로 찾음', () => {
  const f = issues('한마음축제에서 사회를 맡음.', 'jayul').filter(i => i.rule === 'c-t1');
  assert.strictEqual(f.length, 1); assert.strictEqual(f[0].sev, 'error'); assert.strictEqual(C.RULE_NO['c-t1'], '15-1');
  assert(!issues('한마음축제에서 사회를 맡음.', 'seteuk').some(i => i.rule === 'c-t1'), '고른 영역에서만');
});
t('찾을 단어가 없는 새 항목은 직접 확인 항목', () => { const it = C.ITEMS.find(i => i.id === 'c-t2'); assert.strictEqual(it.mode, 'manual'); assert(it.how); });
t('특수문자가 든 찾을 단어도 안전하게 찾음', () => {
  const c = K.clean({ newItems: [{ id: 'c-t3', section: 's2', words: '(주)가나, a+b' }] });
  assert.deepStrictEqual(c.newItems[0].words, ['(주)가나', 'a+b']);
});

console.log('관리자 계정');
t('처음 관리자는 최고 관리자 계정만', async () => {
  await assert.rejects(K.makeAdmin('admin01', 'secret-pass-1', '관리자', []));
  const o = await K.makeAdmin(K.OWNER, 'secret-pass-1', '최고', []);
  assert.strictEqual(o.id, 'gabby74@goedu.kr');
});
t('계정 만들기·로그인 (비밀번호는 저장되지 않음)', async () => {
  const o = await K.makeAdmin(K.OWNER, 'owner-pass-1', '최고', []);
  const a = await K.makeAdmin('admin01', 'secret-pass-1', '관리자', [o]);
  assert(!JSON.stringify(a).includes('secret-pass-1'));
  assert(/^[0-9a-f]{64}$/.test(a.hash));
  const list = K.clean({ admins: [o, a] }).admins;
  assert(await K.check(list, 'admin01', 'secret-pass-1'));
  assert(!(await K.check(list, 'admin01', 'wrong-pass')));
  await assert.rejects(K.makeAdmin('admin01', 'another-pass', '', list));
  await assert.rejects(K.makeAdmin('ab', 'secret-pass-1', '', list));
  await assert.rejects(K.makeAdmin('admin02', 'short', '', list));
});
t('최고 관리자가 빠진 계정 목록은 믿지 않음', async () => {
  const a = await K.makeAdmin(K.OWNER, 'owner-pass-1', '', []);
  const b = Object.assign({}, a, { id: 'someone' });
  assert.strictEqual(K.validAdmins([b]).length, 0);
  assert.strictEqual(K.validAdmins([a, b]).length, 2);
  assert(K.isOwner('gabby74@goedu.kr') && !K.isOwner('someone'));
});

console.log('공개 기준 받기');
t('초안을 공개해 같은 것이 내려오면 초안은 지움', () => {
  const d = K.saveDraft({ baseYear: 2027 });
  assert(K.loadDraft());
  K.storeRemote(JSON.stringify(d));
  K.pick();
  assert.strictEqual(K.loadDraft(), null);
  assert.strictEqual(K.state.source, 'published');
});
t('공개 기준이 바뀌면 알려 줌, 같으면 그대로', () => {
  assert.strictEqual(K.storeRemote(JSON.stringify({ updated: '2030-01-01T00:00:00.000Z' })), true);
  assert.strictEqual(K.storeRemote(JSON.stringify({ updated: '2030-01-01T00:00:00.000Z' })), false);
  assert.strictEqual(K.storeRemote('이상한 글'), false);
});

Promise.all(jobs).then(() => console.log('\n' + pass + '개 통과' + (process.exitCode ? ', 실패 있음' : '')));
