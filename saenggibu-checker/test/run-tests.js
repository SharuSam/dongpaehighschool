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

console.log('점검표 항목 (v1.2)');
const C = require('../app/checklist.js');
function an(recs, opt) { return A.analyze(recs.map(r => Object.assign({ cls: '1', grade: '2' }, r)), opt || {}); }
function ids(res) { return [].concat(...res.records.map(r => r.issues.map(i => i.rule))); }
t('셀프 학생부(1인칭·습니다체)', () => assert(rules('저는 이 활동으로 진로가 확고해졌습니다.', 'jinro').includes('self-write')));
t('소리가 나는 원리는 오탐 없음', () => assert(!rules('스피커에서 소리가 나는 원리를 설명함.', 'seteuk').includes('self-write')));
t('AI 흔적', () => assert(rules('**탐구 역량** 자료를 분석함.', 'seteuk').includes('ai-trace')));
t('위아래는 오탐 없음', () => assert(!rules('위아래는 밀도를 나타내도록 배치함.', 'seteuk').includes('ai-trace')));
t('자율탐구 실적', () => assert(rules('4명이 모둠을 이루어 탐구 보고서를 작성함.', 'jayul').includes('research-meta')));
t('특별교육·심리치료', () => assert(rules('특별교육을 이수함.', 'haengteuk').includes('sv-edu')));
t('외국학교명', () => assert(rules('미국 소재 OO고등학교에서 수학함.', 'hakjeok').includes('abroad-school')));
t('기부', () => assert(rules('모은 성금을 전달함.', 'jayul').includes('donation')));
t('청소년단체 2026 오류', () => { const r = A.checkRecord({ text: '걸스카우트 단원으로 활동함.', area: 'dongari', year: '2026' }, {}); assert.strictEqual(r.find(i => i.rule === 'youth-org').sev, 'error'); });
t('청소년단체 2025 확인', () => { const r = A.checkRecord({ text: '걸스카우트 단원으로 활동함.', area: 'dongari', year: '2025' }, {}); assert.strictEqual(r.find(i => i.rule === 'youth-org').sev, 'check'); });
t('특이사항 없음', () => assert(rules('특이사항 없음.', 'seteuk').includes('no-remark')));
t('장기결석으로 특이사항 없음은 통과', () => assert(!rules('장기결석으로 특이사항 없음.', 'seteuk').includes('no-remark')));
t('0시간 사유', () => assert(rules('', 'dongari', { hours: '0' }).includes('zero-hours')));
t('희망분야 비어 있음', () => assert(rules('진로 탐색 활동에 성실히 참여함.', 'jinro', { hopeRow: true, hope: '' }).includes('hope-empty')));
t('나열식', () => assert(rules('독서 캠페인에 참여함. 환경 정화 활동에 참여함. 학급 회의에 참여함. 진로 특강에 참여함. 체육 행사에 참가함.', 'jayul').includes('list-only')));
t('개인별 세특 범위', () => assert(rules('수학 문제 풀이에 뛰어남.', 'gaein').includes('gaein-scope')));
t('수여기관', () => assert(rules('교과우수상(수학)', 'susang', { org: '동패고등학교' }).includes('susang-org')));
t('교과우수상 참가인원', () => assert(rules('교과우수상(수학)', 'susang', { org: 'OO고등학교장', target: '2학년(250명)' }).includes('susang-subject')));
t('단체수상', () => assert(rules('체육대회 응원상', 'susang').includes('susang-group')));
t('다른 학생 이름', () => assert(ids(an([{ num: '1', name: '김하늘', area: 'haengteuk', text: '친구 이바다와 함께 실험을 설계함.' }, { num: '2', name: '이바다', area: 'haengteuk', text: '성실함.' }])).includes('other-name')));
t('영역 간 같은 문장', () => assert(ids(an([
  { num: '1', area: 'jinro', text: '생명공학 연구원의 역할을 조사하여 발표하며 진로 목표를 구체화함.' },
  { num: '1', area: 'dongari', text: '생명공학 연구원의 역할을 조사하여 발표하며 진로 목표를 구체화함.' }])).includes('cross-dup')));
t('같은 책 중복', () => assert(ids(an([
  { num: '1', grade: '1', curGrade: '2', area: 'dokseo', subject: '국어', text: '데미안(헤르만 헤세)' },
  { num: '1', grade: '2', curGrade: '2', area: 'dokseo', subject: '문학', text: '데미안(헤르만 헤세), 코스모스(칼 세이건)' }])).includes('dokseo-dup')));
t('영문 표기에 추천 한국어 안내', () => {
  const r = A.checkRecord({ text: 'Python coding으로 presentation 자료를 만듦.', area: 'seteuk', subject: '통합사회1' }, {});
  const e = r.filter(i => i.rule === 'english');
  assert(e.length >= 1, '영문 지적 없음');
  const all = e.map(i => i.fix).join(' ');
  assert(/파이썬/.test(all) && /코딩/.test(all) && /발표/.test(all), all);
});
t('사전에 없는 영문은 기본 안내', () => {
  const r = A.checkRecord({ text: 'Zyxwv 방식을 조사함.', area: 'seteuk', subject: '통합사회1' }, {});
  assert(/한글로 바꿀 수 있는지/.test(r.find(i => i.rule === 'english').fix));
});
t('복수형·여러 단어 표현도 추천', () => {
  const r = A.checkRecord({ text: 'machine learning과 games를 탐구함.', area: 'seteuk', subject: '통합사회1' }, {});
  const all = r.filter(i => i.rule === 'english').map(i => i.fix).join(' ');
  assert(/머신러닝/.test(all) && /게임/.test(all), all);
});
t('온라인 보충과정 확인', () => assert(rules('온라인 보충과정으로 이수함.', 'gaein').includes('online-supp')));
t('헌혈 봉사 확인', () => assert(rules('학교 단체 헌혈에 참여함', 'bongsa').includes('blood')));
t('항목 끄면 규칙 결과 빠짐', () => {
  const off = C.disabledRules(C.presetIds('all').filter(id => id !== '3-1'));
  assert(off['self-write'] && !off['contest']);
  assert(!ids(an([{ num: '1', area: 'jinro', text: '저는 진로를 정했습니다.' }], { disabled: off })).includes('self-write'));
});
t('여러 항목에 걸친 규칙은 하나라도 켜면 실행', () => {
  const off = C.disabledRules(['10-4']);
  assert(!off['org'] && off['brand']);
});
t('모든 규칙이 점검표 항목에 연결됨', () => {
  const linked = new Set(C.ITEMS.flatMap(i => i.rules));
  const missing = require('../app/rules.js').RULES.map(r => r.id).filter(id => !linked.has(id));
  assert.deepStrictEqual(missing, []);
});

// PDF (비동기)
async function pdfTests() {
  console.log('PDF 읽기');
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  const PDF = require('../app/pdfreader.js');
  const cMapUrl = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'cmaps') + '/';
  const load = async f => (await PDF.parsePdf(new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'samples', f))), f, pdfjs, { cMapUrl })).sheets[0];
  const tbl = await load('창의적 체험활동_PDF_예시.pdf');
  t('PDF 표 양식: 학생·영역 나누기', () => {
    const keys = tbl.records.map(r => r.num + r.name + ':' + r.area).join(',');
    assert.strictEqual(keys, '1가나다:jayul,1가나다:dongari,1가나다:jinro,2라마바:jayul,2라마바:dongari,2라마바:jinro');
  });
  t('PDF 표 양식: 쪽·학급·희망분야', () => {
    const r = tbl.records.find(x => x.num === '1' && x.area === 'jinro');
    assert.strictEqual(r.hope, '의료계열'); assert.strictEqual(r.cls, '3'); assert.strictEqual(r.page, 1); assert.strictEqual(r.year, '2026');
    assert(r.text.endsWith('되고 싶습니다.'), r.text);
  });
  const ind = await load('학교생활기록부_개인_PDF_예시.pdf');
  t('PDF 개인 학생부: 영역 제목으로 나누기', () => {
    const keys = ind.records.map(r => r.area + (r.subject ? '/' + r.subject : '')).join(',');
    assert.strictEqual(keys, 'jayul,dongari,jinro,seteuk/문학,seteuk/수학Ⅰ,haengteuk');
    assert.strictEqual(ind.records[0].name, '사아자');
    assert.strictEqual(ind.records[2].hope, '공학계열');
  });
  t('PDF 개인 학생부: 금지어 찾기', () => {
    const out = A.analyze(ind.records, {});
    const ids = [].concat(...out.records.map(r => r.issues.map(i => i.rule)));
    assert(ids.includes('mock') && ids.includes('lecturer'), ids.join(','));
  });
}

// 판(동패고판·전국판) 설치 파일 이름이 서로 섞이지 않는지
{
  const D = require('../editions/dongpae.js'), N = require('../editions/national.js');
  const names = ['saenggibu-checker-setup-1.3.0.exe', 'saenggibu-checker-portable-1.3.0.exe', 'saenggibu-checker-national-setup-1.3.0.exe', 'saenggibu-checker-national-portable-1.3.0.exe'];
  t('동패고판은 자기 설치 파일만 고름', () => { const m = names.filter(n => new RegExp(D.setupAsset).test(n)); assert(m.length === 1 && m[0] === names[0], m.join(',')); });
  t('전국판은 자기 설치 파일만 고름', () => { const m = names.filter(n => new RegExp(N.setupAsset).test(n)); assert(m.length === 1 && m[0] === names[2], m.join(',')); });
  t('전국판 화면(로고·머리·학교 설정 예시)에는 동패고 이름이 없음', () => { ['logo', 'logoAlt', 'title', 'subtitle', 'footName', 'footDesc', 'bannedHint', 'appName'].forEach(k => assert(!/동패|dongpae/i.test(N[k]), k)); });
  t('두 판 모두 만든 사람 표시가 같음', () => assert(D.maker === N.maker && /주홍열/.test(D.maker), D.maker + ' / ' + N.maker));
}

pdfTests().catch(e => { console.error(e); process.exitCode = 1; }).then(() => console.log('\n' + pass + '개 통과' + (process.exitCode ? ', 실패 있음' : '')));
