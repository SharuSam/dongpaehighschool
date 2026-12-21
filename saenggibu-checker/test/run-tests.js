// 간단한 점검 규칙 테스트: node test/run-tests.js
'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path');
const XLSX = require('xlsx');
require('../app/rules.js');
const P = require('../app/parser.js');
const A = require('../app/analyzer.js');

let pass = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; } }
function rules(text, area, extra) {
  const rec = Object.assign({ text, area, subject: '', name: '' }, extra || {});
  return A.checkRecord(rec, {}).map(i => i.rule);
}

console.log('바이트 계산');
t('한글 3, 영문·공백 1', () => assert.strictEqual(A.neisBytes('가 a'), 5));
t('엔터 1', () => assert.strictEqual(A.neisBytes('가\r\n나'), 7));

console.log('금지어');
t('대회', () => assert(rules('교내 토론대회에 참가함.', 'seteuk').includes('contest')));
t('어학시험', () => assert(rules('TOEIC 900점을 받음.', 'haengteuk').includes('lang-test')));
t('대학명', () => assert(rules('서울대 교수의 강의를 들음.', 'jinro').includes('univ')));
t('세종대왕은 대학명 아님', () => assert(!rules('세종대왕의 업적을 조사함.', 'seteuk').includes('univ')));
t('경기대회는 대학명 아님', () => assert(!rules('경기대회 운영을 도움.', 'jayul').includes('univ')));
t('모의고사', () => assert(rules('모의고사 성적이 오름.', 'seteuk').includes('mock')));
t('방과후', () => assert(rules('방과후학교 수업에서 배운 내용을 정리함.', 'seteuk').includes('afterschool')));
t('교육청은 허용', () => assert(!rules('경기도교육청 주관 행사에 참여함.', 'jinro').includes('org')));
t('박물관 기관명 확인', () => assert(rules('국립중앙박물관을 방문함.', 'jinro').includes('org')));
t('소논문 일반 과목 오류', () => { const r = A.checkRecord({ text: '소논문을 작성함.', area: 'seteuk', subject: '통합사회1' }, {}); assert.strictEqual(r.find(i => i.rule === 'thesis').sev, 'error'); });
t('소논문 허용 과목은 확인', () => { const r = A.checkRecord({ text: '소논문을 작성함.', area: 'seteuk', subject: '사회문제 탐구' }, {}); assert.strictEqual(r.find(i => i.rule === 'thesis').sev, 'check'); });
t('순위 표현 오탐 없음', () => assert(!rules('후보 3개를 1위부터 3위까지 배치함.', 'seteuk').includes('award')));
t('1위 차지는 확인', () => assert(rules('발표에서 1위를 차지함.', 'seteuk').includes('award')));

console.log('영역별 원칙');
t('글자 수 초과', () => assert(rules('가'.repeat(501) + '.', 'seteuk').includes('limit')));
t('행특 300자', () => assert(rules('가'.repeat(301) + '.', 'haengteuk').includes('limit')));
t('행특 300자 이내 통과', () => assert(!rules('가'.repeat(299) + '.', 'haengteuk').includes('limit')));
t('봉사 평가 문장', () => assert(rules('말벗 활동을 하며 보람을 느낌', 'bongsa').includes('bongsa-qual')));
t('독서 감상', () => assert(rules('코스모스(칼 세이건)를 읽고 감명받음.', 'dokseo').includes('dokseo-form')));
t('독서 형식 정상', () => assert.deepStrictEqual(rules('(1학기) 데미안(헤르만 헤세), 코스모스(칼 세이건)', 'dokseo'), []));
t('임원 재임기간', () => assert(rules('학급 반장으로 학급 회의를 이끎.', 'jayul').includes('officer-term')));
t('임원 재임기간 있음', () => assert(!rules('1학기 학급 반장(2026.03.01.-2026.08.18.)으로 학급 회의를 이끎.', 'jayul').includes('officer-term')));
t('서술형 종결', () => assert(rules('열심히 참여했다.', 'seteuk').includes('ending')));
t('빈 세특', () => assert(rules('', 'seteuk').includes('empty')));

console.log('엑셀 읽기');
const sample = path.join(__dirname, '..', 'samples', '2026_2학년3반_과목별세특_예시.xlsx');
const parsed = P.parseFile(new Uint8Array(fs.readFileSync(sample)), path.basename(sample), XLSX);
t('나이스 과목별 세특 형식 인식', () => {
  const s = parsed.sheets[0];
  assert.strictEqual(s.area, 'seteuk');
  assert.strictEqual(s.header[s.textCol].replace(/\s/g, ''), '세부능력및특기사항');
  assert.strictEqual(s.records[0].cls, '3');
  assert.strictEqual(s.records[0].num, '1');
  assert.strictEqual(s.records[0].subject, '통합사회1');
});
const chang = P.parseFile(new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'samples', '학교생활기록부 창의적 체험활동_출력양식_예시.xlsx'))), 'c.xlsx', XLSX);
t('창체 영역 열로 나누기', () => {
  const areas = new Set(chang.sheets[0].records.map(r => r.area));
  assert(areas.has('jayul') && areas.has('dongari') && areas.has('jinro'));
});
t('같은 문장 반복 찾기', () => {
  const same = '학급 행사에서 친구들과 협력하여 역할을 나누고 맡은 일을 책임감 있게 수행함.';
  const recs = [1, 2, 3].map(n => ({ cls: '1', num: String(n), area: 'jayul', text: same + ' 학생' + n + '만의 활동을 구체적으로 서술함.' }));
  const out = A.analyze(recs, { dupMin: 3 });
  assert(out.records.every(r => r.issues.some(i => i.rule === 'duplicate')));
});

console.log('나이스 출력 양식(학생부 항목별 조회)');
function load(name) { return P.parseFile(new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'samples', name))), name, XLSX).sheets[0]; }
const pc = load('학교생활기록부 창의적 체험활동_출력양식_예시.xlsx');
t('쪽을 넘어간 동아리 글 이어 붙이기', () => {
  const r = pc.records.find(x => x.num === '1' && x.grade === '1' && x.area === 'dongari');
  assert(r.text.includes('변인의 통제가'), r.text);
});
t('희망분야 따로 보관', () => {
  const r = pc.records.find(x => x.num === '1' && x.area === 'jinro');
  assert.strictEqual(r.hope, '의료계열');
  assert(r.text.startsWith('진로 탐색'));
});
t('학급·학년도 계산', () => {
  const r = pc.records.find(x => x.num === '2' && x.grade === '1');
  assert.strictEqual(r.cls, '3'); assert.strictEqual(r.curGrade, '2'); assert.strictEqual(r.year, '2025');
});
const ps = load('학교생활기록부 세부능력 및 특기사항_출력양식_예시.xlsx');
t('세특 과목명으로 나누기', () => {
  const subj = ps.records.map(x => x.subject);
  assert.deepStrictEqual(subj, ['공통국어1·공통국어2', '통합사회1·통합사회2', '문학', '공통수학1·공통수학2']);
  assert(ps.records[1].text.endsWith('태도를 보임.'));
});
const ph = load('학교생활기록부 행동특성 및 종합의견_출력양식_예시.xlsx');
t('행특 쪽 넘김 이어 붙이기', () => {
  const r = ph.records.find(x => x.num === '2' && x.grade === '1');
  assert(r.text.endsWith('관심을 가짐.'), r.text);
});
t('2025학년도 행특은 500자 기준', () => {
  const r = A.checkRecord({ text: '가'.repeat(400) + '.', area: 'haengteuk', year: '2025' }, {});
  assert(!r.some(i => i.rule === 'limit'));
  const r2 = A.checkRecord({ text: '가'.repeat(400) + '.', area: 'haengteuk', year: '2026' }, {});
  assert(r2.some(i => i.rule === 'limit'));
});

console.log('\n' + pass + '개 통과' + (process.exitCode ? ', 실패 있음' : ''));
