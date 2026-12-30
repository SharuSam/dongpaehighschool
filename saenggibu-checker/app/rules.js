/*
 * 생기부 점검 도우미 — 점검 규칙
 * 근거: 2026학년도 학교생활기록부 기재요령(고등학교), 교육부 (2026.2.)
 *   - 학교생활기록부 작성 시 유의사항 (p.18~19)
 *   - 서술형 항목 입력 시 유의사항 (p.30)
 *   - 창의적 체험활동상황 (p.82 이후), 교과학습발달상황 (p.117, p.148), 독서활동상황 (p.157), 행동특성 및 종합의견 (p.158)
 *   - 영역별 입력 가능 최대 글자수 (p.207)
 * 쪽수는 위 PDF 기준이며, 자동 점검은 보조 수단입니다. 최종 판단은 기재요령 원문으로 해 주세요.
 */
(function (root) {
  'use strict';

  // 영역 정의 — limit: 한글 기준 최대 글자수(나이스는 바이트 단위: 한글 3, 영문·숫자·엔터 1)
  var AREAS = [
    { id: 'hakjeok',   group: '인적·학적',        name: '인적·학적사항 특기사항',        limit: 500, needText: false },
    { id: 'chulgyeol', group: '출결',             name: '출결상황 특기사항',            limit: 500, needText: false },
    { id: 'susang',    group: '수상·자격',         name: '수상경력',                    limit: 100, needText: false },
    { id: 'jagyeok',   group: '수상·자격',         name: '자격증 및 인증 취득상황',       limit: 100, needText: false },
    { id: 'jayul',     group: '창의적 체험활동',    name: '자율·자치활동',               limit: 500, needText: true },
    { id: 'dongari',   group: '창의적 체험활동',    name: '동아리활동',                  limit: 500, needText: true },
    { id: 'jinro',     group: '창의적 체험활동',    name: '진로활동',                    limit: 500, needText: true },
    { id: 'bongsa',    group: '창의적 체험활동',    name: '봉사활동실적',                limit: 50,  needText: false },
    { id: 'seteuk',    group: '교과학습발달상황',   name: '과목별 세부능력 및 특기사항',   limit: 500, needText: true },
    { id: 'gaein',     group: '교과학습발달상황',   name: '개인별 세부능력 및 특기사항',   limit: 500, needText: false },
    { id: 'dokseo',    group: '독서활동상황',       name: '독서활동상황',                limit: 250, needText: false },
    { id: 'haengteuk', group: '행동특성 및 종합의견', name: '행동특성 및 종합의견',          limit: 300, needText: true }
  ];

  // 2025학년도 이전 기록의 최대 글자수(2026학년도에 줄어든 항목만). 그 밖의 항목은 AREAS의 limit과 같음
  var PREV_LIMITS = { jinro: 700, bongsa: 250, haengteuk: 500 };
  var LIMIT_YEAR = 2026;

  var SEV = {
    error: { label: '오류', desc: '기재 금지 또는 기준 위반, 반드시 수정' },
    check: { label: '확인 필요', desc: '금지 사항일 수 있으니 문맥을 보고 판단' },
    style: { label: '표기 권고', desc: '기재 형식·표기 원칙' }
  };

  var REF = {
    caution: '기재요령(고) 학교생활기록부 작성 시 유의사항 p.18~19',
    writing: '기재요령(고) 서술형 항목 입력 시 유의사항 p.30',
    chang: '기재요령(고) 창의적 체험활동상황 p.82~',
    gyogwa: '기재요령(고) 교과학습발달상황 세부능력 및 특기사항 p.117, p.148',
    dokseo: '기재요령(고) 독서활동상황 p.157',
    haeng: '기재요령(고) 행동특성 및 종합의견 p.158',
    limit: '기재요령(고) 영역별 입력 가능 최대 글자수 p.207',
    chul: '기재요령(고) 출결상황 특기사항',
    hakjeok: '기재요령(고) 인적·학적사항 p.40',
    susang: '기재요령(고) 수상경력 p.61~65',
    sv: '기재요령(고) 학교폭력 조치상황 관리 p.72',
    bongsa: '기재요령(고) 봉사활동 p.86~87',
    self: '기재요령(고) 서술형 항목 기재 p.27 (학생 작성 내용 인용 금지)'
  };

  var ALL_TEXT = ['hakjeok', 'chulgyeol', 'jayul', 'dongari', 'jinro', 'seteuk', 'gaein', 'haengteuk', 'bongsa', 'dokseo'];
  function except() {
    var ex = Array.prototype.slice.call(arguments);
    return ALL_TEXT.filter(function (a) { return ex.indexOf(a) < 0; });
  }
  var NARRATIVE = ['hakjeok', 'chulgyeol', 'jayul', 'dongari', 'jinro', 'seteuk', 'gaein', 'haengteuk'];

  // 교육관련기관 등 허용 표현: 이 범위 안에 걸린 표현은 지적하지 않음
  var DEFAULT_ALLOW = [
    '교육부', '교육청', '교육지원청', '교육연수원', '교육연구원', '교육과학연구원', '교육정보원', '교육연구정보원',
    '학생교육원', '학생교육문화원', '교육문화원', '국립특수교육원', '중앙교육연수원', '국사편찬위원회',
    '국립국제교육원', '대한민국학술원', '교원소청심사위원회', '학교도서관', '교내 도서관', '학교 도서관',
    '방과후학교스포츠클럽', '학교스포츠클럽'
  ];

  // 학교교과 중 연구보고서(소논문) 작성이 가능한 과목 (p.117)
  var THESIS_SUBJECTS = /수학\s?과제\s?탐구|사회\s?문제\s?탐구|융합\s?과학\s?탐구|과학\s?과제\s?연구|사회\s?과제\s?연구|윤리\s?문제\s?탐구/;

  var UNI = '(?:서울|연세|고려|서강|성균관|한양|중앙|경희|한국외|외국어|서울시립|시립|건국|동국|홍익|국민|숭실|세종|단국|광운|명지|상명|가톨릭|아주|인하|이화여|숙명여|성신여|동덕여|덕성여|서울여|한성|삼육|가천|경기|부산|경북|경상국립|경상|전남|전북|충남|충북|강원|제주|부경|울산|한국교원|한국체|서울교|경인교|포항공|한국항공|한국기술교육|서울과기|한국해양|인천|경인|조선|계명|영남|동아|한림|순천향|단국|숭실|KAIST|카이스트)';

  // 규칙 목록
  // sev: error | check | style, areas: 적용 영역, re: 정규식(g 플래그), why: 이유, fix: 수정 제안
  var RULES = [
    {
      id: 'lang-test', sev: 'error', title: '공인어학시험', areas: ALL_TEXT, ref: REF.caution,
      re: /(?<![A-Za-z])(?:TOEIC|TOEFL|TEPS|HSK|JLPT|JPT|DELF|DALF|TestDaF|TESTDAF|DSH|DSD|TORFL|DELE|OPIC|IELTS|Toeic|Toefl|Teps|OPIc)(?![A-Za-z])|토익|토플|텝스|(?<![가-힣])오픽|아이엘츠|한자\s?능력\s?검정|한자\s?검정|한자\s?급수|실용\s?한자|상공회의소\s?한자|상무\s?한검|공인\s?어학|어학\s?시험|어학\s?성적/g,
      why: '공인어학시험 참여 사실과 성적은 학교생활기록부 어떤 항목에도 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요. 어학 능력은 수업 중 관찰한 구체적 수행으로 서술합니다.'
    },
    {
      id: 'contest', sev: 'error', title: "'대회' 표현", areas: ALL_TEXT, ref: REF.caution,
      re: /대회(?!의실)/g,
      why: "'대회'라는 용어는 수상경력 외 항목에 입력할 수 없고, 교내·외 대회 참여 사실도 기재할 수 없습니다.",
      fix: '대회 참여 사실을 삭제하세요. 대회 명칭을 행사·활동으로 바꿔 쓰는 것도 금지입니다.'
    },
    {
      id: 'contest-like', sev: 'check', title: '대회성 행사 의심', areas: ALL_TEXT, ref: REF.gyogwa,
      re: /경진|경시|올림피아드|공모전|콘테스트|챌린지|겨루기|토너먼트|선발전|본선|예선|결선/g,
      why: '대회를 단순 행사로 이름만 바꿔 입력하는 것은 금지입니다.',
      fix: '시상 계획이 있는 대회·행사라면 준비 과정과 참가 사실을 모두 삭제하세요.'
    },
    {
      id: 'award', sev: 'check', title: '수상 실적 언급', areas: ALL_TEXT, ref: REF.caution,
      re: /수상(?!록|스키|가옥|구조|도시|버스|레저|택시|교통|안전|생활|운송)|(?<![가-힣])입상|입상(?:을|하|했|함|자|권|작)|최우수상|우수상|장려상|금상|은상|(?<![가-힣])동상|대상을\s?받|(?<![0-9])[1-3]\s?[위등](?:을|를|으로|로|에)?\s?(?:차지|입상|수상|올라|선정)|준?우승|시상식/g,
      why: '수상 실적은 수상경력 항목에만 입력하며, 교외상은 어디에도 기재할 수 없습니다.',
      fix: '수상 관련 표현을 삭제하고 활동 과정에서 보인 역량을 서술하세요.'
    },
    {
      id: 'outside-award', sev: 'error', title: '교외상', areas: ALL_TEXT.concat(['susang']), ref: REF.caution,
      re: /표창장?|감사장|공로상|(?:교육감|시장|도지사|구청장|군수|국회의원|장관|총리|대통령)\s?상(?![가-힣])/g,
      why: '교외 기관·단체(장)에게 받은 상(표창장, 감사장, 공로상 포함)은 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'cert-test', sev: 'check', title: '인증시험', areas: ALL_TEXT, ref: REF.caution,
      re: /인증\s?시험|인증\s?평가|검정\s?시험|능력\s?시험|능력\s?검정|[0-9]\s?급\s?(?:취득|합격)|급수\s?(?:취득|시험)/g,
      why: '교내·외 인증시험 참여 사실이나 그 성적은 기재할 수 없습니다.',
      fix: '인증시험 관련 내용을 삭제하세요.'
    },
    {
      id: 'mock', sev: 'error', title: '모의고사·학력평가', areas: ALL_TEXT, ref: REF.caution,
      re: /모의\s?고사|모의\s?평가|학력\s?평가|전국\s?연합|수능\s?모의/g,
      why: '모의고사·전국연합학력평가 성적과 관련 내용 일체는 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'score', sev: 'check', title: '성적 수치', areas: ALL_TEXT, ref: REF.caution,
      re: /(?<![0-9])[1-9]\s?등급|백분위|석차|원점수|표준\s?점수/g,
      why: '모의고사 등의 성적(원점수, 석차, 등급, 백분위 등)은 기재할 수 없습니다.',
      fix: '성적 수치를 삭제하고 성취 과정을 서술하세요.'
    },
    {
      id: 'paper', sev: 'error', title: '논문 투고·학회 발표', areas: ALL_TEXT, ref: REF.caution,
      re: /학술\s?대회|논문.{0,8}(?:투고|게재|등재|발표)|학회.{0,6}(?:발표|투고|게재)|(?<![A-Za-z])(?:KCI|SSCI|SCIE)(?![A-Za-z])|SCI\s?(?:급|논문|저널)/g,
      why: '논문을 학회지 등에 투고·등재하거나 학회에서 발표한 사실은 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'paper-like', sev: 'check', title: '학회·등재 언급', areas: ALL_TEXT, ref: REF.caution,
      re: /학회지|학술지|학회(?!장)|등재/g,
      why: '논문 투고·등재, 학회 발표 사실은 기재할 수 없습니다.',
      fix: '학회·논문 관련 실적이면 삭제하세요.'
    },
    {
      id: 'thesis', sev: 'error', title: '소논문(연구보고서)', areas: ALL_TEXT, ref: REF.gyogwa,
      re: /소논문|연구\s?보고서|R&E/g,
      why: '연구보고서(소논문) 관련 사항은 기재할 수 없습니다(수학과제 탐구 등 일부 과목은 실적을 뺀 특기사항만 가능).',
      fix: '소논문 관련 내용을 삭제하세요.'
    },
    {
      id: 'book', sev: 'check', title: '도서 출간', areas: except('dokseo'), ref: REF.caution,
      re: /출간|출판(?!사)|저서|전자책|독립\s?출판|책을\s?(?:펴냄|펴내|집필)/g,
      why: '도서 출간 사실은 기재할 수 없습니다.',
      fix: '출간 관련 내용이면 삭제하세요.'
    },
    {
      id: 'patent', sev: 'error', title: '지식재산권', areas: ALL_TEXT, ref: REF.caution,
      re: /특허|실용\s?신안|상표\s?(?:등록|출원)|디자인\s?(?:등록|출원)|지[식적]\s?재산권|출원/g,
      why: '지식재산권(특허, 실용신안, 상표, 디자인) 출원 또는 등록 사실은 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요. 수업 중 특허 개념을 학습한 내용이라면 문맥을 확인하세요.'
    },
    {
      id: 'abroad', sev: 'error', title: '해외 활동', areas: ALL_TEXT, ref: REF.caution,
      re: /어학\s?연수|(?:해외|국외)\s?(?:봉사|연수|체험\s?학습|캠프|탐방|교류\s?활동|봉사\s?활동)/g,
      why: '어학연수, 봉사활동 등 해외 활동실적과 관련 내용은 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'abroad-like', sev: 'check', title: '해외 관련 언급', areas: except('dokseo'), ref: REF.caution,
      re: /(?<![공])유학(?!생|자|사상|경전)|외국에서|해외에서|국외에서|해외\s?(?:여행|체험|활동|프로그램)/g,
      why: '해외 활동실적은 기재할 수 없습니다.',
      fix: '학생의 해외 활동 실적이라면 삭제하세요.'
    },
    {
      id: 'parents', sev: 'check', title: '부모·친인척 언급', areas: except('chulgyeol', 'dokseo'), ref: REF.caution,
      re: /아버지|어머니|(?<![학한조])부모(?!\s?급여|\s?교육|\s?세대)|아빠|엄마|부친|모친|조부모|외삼촌|이모부|고모부|친척|가족의?\s?직업/g,
      why: '부모(친인척 포함)의 사회·경제적 지위(직종·직업·직장·직위)를 암시하는 내용은 기재할 수 없습니다.',
      fix: '부모의 직업·직장·지위가 드러나면 삭제하세요.'
    },
    {
      id: 'scholarship', sev: 'error', title: '장학생·장학금', areas: ALL_TEXT, ref: REF.caution,
      re: /장학생|장학금|장학\s?재단|장학\s?증서/g,
      why: '장학생·장학금 관련 내용은 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'univ', sev: 'error', title: '대학명', areas: except('dokseo'), ref: REF.caution,
      re: new RegExp(UNI + '\\s?대(?:학교)?(?![가-힣]*(?:회|왕|로|공원|교(?!수)|표|비|상|기|가|사|응|화|체|부|단|형|칭|략|폭|량|규모|중|안|조|입|접|도|관))|[가-힣]{2,10}대학교|(?<![A-Za-z])(?:MIT|KAIST|POSTECH|UNIST|DGIST|GIST)(?![A-Za-z])', 'g'),
      why: '구체적인 특정 대학명은 기재할 수 없습니다.',
      fix: "대학명을 삭제하거나 '대학'처럼 일반 명칭으로 바꾸세요."
    },
    {
      id: 'univ-foreign', sev: 'check', title: '외국 대학명', areas: except('dokseo'), ref: REF.caution,
      re: /하버드|스탠[퍼포]드|옥스[퍼포]드|케임브리지|캠브리지|프린스턴|칼텍|예일\s?대/g,
      why: '구체적인 특정 대학명은 기재할 수 없습니다. 도시 이름 등 다른 뜻으로 쓴 것인지 확인하세요.',
      fix: '대학을 가리키면 삭제하거나 일반 명칭으로 바꾸세요.'
    },
    {
      id: 'univ-program', sev: 'check', title: '대학 연계 활동', areas: except('dokseo'), ref: REF.caution,
      re: /대학\s?(?:탐방|방문|연계|캠퍼스|교수|강의|강좌|프로그램|체험|연구실|실험실)/g,
      why: '학교교육계획 외 체험활동은 교육관련기관이 주최·주관한 경우만 기재할 수 있고, 대학명·강사명은 기재할 수 없습니다.',
      fix: '주최·주관 기관이 교육관련기관인지 확인하고 대학명·강사명이 없는지 확인하세요.'
    },
    {
      id: 'org', sev: 'check', title: '기관명·상호명', areas: except('dokseo'), ref: REF.caution,
      re: /[가-힣A-Za-z0-9]{2,12}(?:재단|협회|연구소|박물관|미술관|과학관|기념관|도서관|문화원|복지관|복지센터|수련관|청소년센터|병원|은행|그룹|방송국|방송사|신문사|출판사|구청|시청|군청|도청|주민센터|행정복지센터|경찰서|소방서|법원|검찰청|공사|공단|위원회)|주식회사|\(주\)|㈜/g,
      skip: /^(?:공공|지역|마을|학교|교내|우리|동네|작은|대형|종합|사립|공립|민간|국내|해외|주변|인근|관련|전문|해당|각종|여러|다양한|일반|근처|대학|특수|가상|미래)/,
      why: '구체적인 기관명(기구·단체·조직 포함)과 상호명은 기재할 수 없습니다(교육관련기관은 가능).',
      fix: "기관명을 삭제하거나 '지역 박물관'처럼 일반 명칭으로 바꾸세요."
    },
    {
      id: 'brand', sev: 'check', title: '상호명(제품·서비스명)', areas: except('dokseo'), ref: REF.caution,
      re: /(?<![A-Za-z가-힣])(?:삼성|엘지|네이버|카카오|구글|애플(?!리케이션|파이)|유튜브|인스타그램|페이스북|넷플릭스|테슬라|마이크로소프트|아마존|쿠팡|스타벅스|맥도날드|챗\s?GPT|ChatGPT|제미나이|Gemini|뤼튼|파파고|패들렛|Padlet|캔바|Canva|미리캔버스|노션|Notion|엔트리|스크래치|Scratch|지오지브라|GeoGebra|데스모스|Desmos|띵커벨|클래스카드|퀴즈앤|구글\s?클래스룸|YouTube|Google|Apple|Microsoft|Netflix|Tesla|Samsung|LG|SK|EBS|TED|테드)(?![A-Za-z])/g,
      why: '구체적인 상호명은 기재할 수 없습니다. 제품·서비스 이름도 상호명으로 보아 점검에서 자주 지적됩니다.',
      fix: "'생성형 인공지능', '동영상 공유 플랫폼', '협업 도구'처럼 일반 명사로 바꾸세요."
    },
    {
      id: 'lecturer', sev: 'check', title: '강사명', areas: except('dokseo'), ref: REF.caution,
      re: /강사(?!진)|교수님|[가-힣]{2,4}\s?교수(?!\s?[-·]?\s?학습|법|자료|평가|설계|활동|전략|모형)|[가-힣]{2,4}\s?박사(?!\s?과정)|명사\s?특강|초청\s?강연/g,
      why: '학생이 참여한 강의(교육활동)의 특정 강사명은 기재할 수 없습니다.',
      fix: '강사 이름을 삭제하세요.'
    },
    {
      id: 'license', sev: 'error', title: '자격증', areas: ALL_TEXT, ref: REF.caution,
      re: /자격증|기능사|산업기사|컴퓨터\s?활용\s?능력|컴활|워드\s?프로세서|(?<![A-Za-z])(?:ITQ|GTQ|MOS|DIAT|COS)(?![A-Za-z])|한국사\s?능력\s?검정|한능검/g,
      why: "자격증 명칭과 취득 사실은 '자격증 및 인증 취득상황' 외 항목에 입력할 수 없습니다.",
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'school-name', sev: 'check', title: '학교명', areas: except('hakjeok', 'bongsa'), ref: REF.caution,
      re: /[가-힣]{2,8}(?:고등학교|중학교|초등학교|여자고|여고|고교)(?![가-힣]*(?:생|과정|교육과정|시절|때))/g,
      why: '재학 학교를 알 수 있는 내용(학교명, 재단명, 축제명, 학교 별칭 등)은 기재할 수 없습니다.',
      fix: "'본교' 또는 일반 표현으로 바꾸거나 삭제하세요."
    },
    {
      id: 'mooc', sev: 'error', title: 'K-MOOC 등', areas: ALL_TEXT, ref: REF.gyogwa,
      re: /K-?MOOC|MOOC|KOCW|케이무크/gi,
      why: 'K-MOOC, MOOC, KOCW 등 관련 사항은 기재할 수 없습니다.',
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'afterschool', sev: 'error', title: '방과후학교', areas: ALL_TEXT, ref: REF.gyogwa,
      re: /방과\s?후\s?학교(?!\s?스포츠)|방과\s?후\s?(?:수업|교실|강좌|프로그램)/g,
      why: '방과후학교 활동(수강) 내용은 세특·창체·행특 등 어떤 항목에도 입력할 수 없습니다.',
      fix: '해당 내용을 삭제하세요.'
    },
    {
      id: 'afterschool-like', sev: 'check', title: '방과 후 활동', areas: ALL_TEXT, ref: REF.gyogwa,
      re: /방과\s?후(?!\s?학교|\s?수업|\s?교실|\s?강좌|\s?프로그램)/g,
      why: '방과후학교 활동(수강) 내용은 입력할 수 없습니다.',
      fix: '방과후학교 수강 내용이면 삭제하세요. 다른 뜻(예: 계획·제안 내용)이면 그대로 두어도 됩니다.'
    },
    {
      id: 'gifted', sev: 'error', title: '영재교육', areas: ['jayul', 'dongari', 'jinro', 'haengteuk', 'chulgyeol', 'hakjeok'], ref: REF.haeng,
      re: /영재\s?(?:교육원|학급|학교|교육)|발명\s?교육원/g,
      why: "영재교육 이수 내용은 교과 세특의 '영재·발명교육 기록사항'에만 입력합니다.",
      fix: "해당 내용을 삭제하고 '영재·발명교육 기록사항'에 입력하세요."
    },
    {
      id: 'outside', sev: 'check', title: '교외 활동', areas: ALL_TEXT, ref: REF.caution,
      re: /교외\s?(?:활동|체험|행사|캠프|프로그램|봉사)|외부\s?(?:기관|강사|행사|프로그램|단체)|캠프/g,
      why: '학교교육계획 외 체험활동은 교육관련기관이 주최·주관하고 학교장이 승인한 경우만 기재할 수 있습니다.',
      fix: '주최·주관 기관과 학교장 승인 여부를 확인하세요.'
    },
    {
      id: 'disease', sev: 'check', title: '민감한 질병명', areas: ['chulgyeol', 'haengteuk', 'hakjeok'], ref: REF.chul,
      re: /우울|공황|불안\s?장애|ADHD|정신(?:과|건강의학)|자해|자살|조현|틱\s?장애|섭식|거식|임신|성병|HIV/g,
      why: '개인정보 보호가 필요한 질병은 학업성적관리위원회 심의를 거쳐 사유를 입력하지 않을 수 있습니다.',
      fix: '질병명을 기재해도 되는지 확인하세요.'
    },
    {
      id: 'negative', sev: 'check', title: '부정적 기재', areas: ['haengteuk'], ref: REF.haeng,
      re: /불성실|산만|문제\s?행동|게으|나태|반항|(?<!언어\s?|학교\s?)폭력(?!\s?예방)|무단(?!\s?횡단)|잦은\s?지각|지각이\s?잦|태도가\s?불량/g,
      why: '부정적인 내용을 기재할 때는 근거가 되는 누가기록이 있어야 합니다.',
      fix: '누가기록 근거를 확인하고, 변화 가능성과 함께 서술했는지 확인하세요.'
    },
    {
      id: 'self-write', sev: 'check', title: '학생이 쓴 글 인용(셀프 학생부)', areas: ['jayul', 'dongari', 'jinro', 'seteuk', 'gaein', 'haengteuk'], ref: REF.self,
      re: /(?<![가-힣])(?:저는|제가|저의|저희는|저희가)(?=\s)|(?:했|였|겠|싶|됐|었|있|합|됩|없)습니다|(?:해요|했어요|싶어요|거예요)(?=[.\s]|$)/g,
      why: "1인칭 표현이나 '~습니다'체는 학생이 쓴 자기소개서·소감문을 그대로 옮긴 것처럼 보입니다. 서술형 항목은 교사가 직접 관찰·평가한 내용으로 씁니다.",
      fix: '교사의 관찰 문장(~함, ~임)으로 다시 쓰세요. 학생 자료(자기평가서·소감문 등)는 참고만 하고 그대로 인용하지 않습니다.'
    },
    {
      id: 'ai-trace', sev: 'check', title: '생성형 AI 출력 흔적', areas: NARRATIVE, ref: REF.caution,
      re: /\*\*[^*\n]{1,40}\*\*|^#{1,4}\s|^\s*[-*•]\s|다음과\s?같(?:습니다|이\s?정리)|요약하면|도움이\s?되(?:셨|었)기를|물론입니다|(?<![가-힣])아래는\s|\[학생\s?이름\]|\[(?:과목|활동)명?\]|OO\s?학생은/gm,
      why: '마크다운 기호, 안내 문구, 빈칸 표시 등 생성형 AI 결과를 그대로 붙여 넣은 흔적이 보입니다. AI로 만든 자료를 서술형 항목에 그대로 입력할 수 없습니다.',
      fix: '교사가 관찰한 사실인지 확인하고 직접 다듬어 입력하세요.'
    },
    {
      id: 'research-meta', sev: 'check', title: '탐구·연구 실적(제목·인원·시간)', areas: ['jayul', 'dongari', 'jinro', 'seteuk', 'gaein'], ref: REF.chang,
      re: /\d+\s?명(?:이|의)?\s?(?:함께|공동|모둠|팀|참여)|참여\s?인원|소요\s?시간|\d+\s?(?:시간|주|개월)\s?(?:동안|에\s?걸쳐)\s?(?:연구|탐구|조사|실험)|(?:연구|탐구|보고서)\s?(?:제목|주제)\s?[:은는]?\s?['‘"“<《「]/g,
      why: '자율탐구활동·연구보고서는 산출물의 실적(제목, 연구 주제, 참여인원, 소요시간)이 아니라 학생의 특기사항만 기재합니다.',
      fix: '제목·인원·시간을 지우고, 탐구 과정에서 드러난 학생의 역량을 쓰세요.'
    },
    {
      id: 'sv-edu', sev: 'error', title: '학교폭력 특별교육·심리치료', areas: ALL_TEXT, ref: REF.sv,
      re: /특별\s?교육(?:을)?\s?(?:이수|받|수료)|심리\s?치료(?:를)?\s?(?:받|이수)|학교\s?폭력\s?(?:가해|조치|심의)/g,
      why: '가해학생이 교육감이 정한 기관에서 특별교육을 이수하거나 심리치료를 받은 사실은 입력할 수 없습니다.',
      fix: '해당 내용을 삭제하세요. 조치사항은 학교폭력 조치상황 관리에만 입력합니다.'
    },
    {
      id: 'abroad-school', sev: 'error', title: '해외 수학기간·외국학교명', areas: ALL_TEXT, ref: REF.hakjeok,
      re: /(?:High\s?School|Middle\s?School|International\s?School|Academy)(?![A-Za-z])|국제\s?학교|외국\s?학교|해외\s?(?:학교|수학|재학)|(?:미국|캐나다|중국|일본|영국|호주|뉴질랜드|필리핀|베트남|싱가포르|말레이시아|독일|프랑스)\s?(?:소재\s?)?[가-힣A-Za-z]{0,12}\s?(?:고등학교|중학교|학교)(?:에서|에\s?재학|\s?수학|\s?재학)/g,
      why: '해외 수학기간과 외국 학교명은 학교생활기록부에 기재할 수 없습니다.',
      fix: '외국 학교명과 수학기간을 지우세요. 학적 처리는 학적변동 메뉴로만 합니다.'
    },
    {
      id: 'online-supp', sev: 'check', title: '온라인 보충과정 이수', areas: ['gaein', 'seteuk'], ref: '기재요령(고) 개인별 세부능력 및 특기사항 p.148~149',
      re: /온라인\s?보충\s?과정|온라인\s?보충\s?수업|보충\s?과정을?\s?(?:온라인|원격)/g,
      why: '전·편입학, 귀국 등에 해당하지 않는 일반 학생이 온라인 보충과정으로 수강한 내용은 기재할 수 없습니다.',
      fix: '전·편입학·귀국 학생의 미이수 과목 이수가 아니라면 삭제하세요.'
    },
    {
      id: 'blood', sev: 'check', title: '헌혈 봉사 시간', areas: ['bongsa', 'jayul', 'dongari', 'jinro', 'haengteuk'], ref: '기재요령(고) 봉사활동 p.87',
      re: /헌혈/g,
      why: '헌혈은 1회당 4시간으로, 당해 학년도 3회까지 봉사활동 시간으로 인정합니다(1일 최대 8시간 제한과는 별개).',
      fix: '헌혈 횟수와 인정 시간(1회 4시간, 연 3회 이내)이 맞는지 봉사활동실적에서 확인하세요.'
    },
    {
      id: 'donation', sev: 'check', title: '물품·현금 기부', areas: ALL_TEXT, ref: REF.bongsa,
      re: /(?:물품|현금|성금|용돈|돈|기부금|후원금)을?\s?(?:기부|기탁|후원)|기부\s?(?:함|하였|했|하여)|성금을?\s?(?:모아|모금|전달)/g,
      why: '물품·현금의 단순 기부는 봉사활동 실적을 포함해 어떠한 항목에도 기재할 수 없습니다.',
      fix: '단순 기부라면 삭제하세요. 직접 참여한 봉사활동만 기재합니다.'
    },
    {
      id: 'discipline', sev: 'check', title: '징계·조치에 따른 활동', areas: except('hakjeok'), ref: REF.bongsa,
      re: /징계|출석\s?정지|(?:사회|교내|학교)\s?봉사\s?(?:처분|조치|명령)|선도\s?위원회|교권\s?보호\s?위원회/g,
      why: '징계나 학교폭력·교권 침해 조치로 한 봉사, 출석정지 기간의 봉사, 미인정 결석 중 봉사는 봉사활동 실적이 아니며, 징계 사실을 서술형 항목에 쓰지 않습니다.',
      fix: '해당 내용을 지우세요.'
    },
    {
      id: 'susang-group', sev: 'error', title: '단체수상·임명장', areas: ['susang'], ref: REF.susang,
      re: /응원상|미화상|환경\s?미화|학급\s?(?:단체|합창)|합창\s?대회|우수\s?학급|모범\s?학급|당선증|임명장|인증서/g,
      why: '학년·학급 단위의 단체수상(체육대회 응원상, 환경 미화상, 합창대회 등)과 당선증·임명장·인증서는 수상경력에 입력하지 않습니다.',
      fix: '수상대장에만 두고 학생부 수상경력에서는 빼세요.'
    },
    {
      id: 'susang-night', sev: 'check', title: '야간자율학습 근거 수상', areas: ['susang'], ref: REF.susang,
      re: /야간\s?자율\s?학습|야자|방과\s?후\s?자율\s?학습|자율\s?학습\s?(?:우수|성실|모범)/g,
      why: '야간자율학습을 근거로 한 수상실적은 기재하지 않습니다.',
      fix: '시상 근거를 확인하고 해당하면 삭제하세요.'
    },
    {
      id: 'symbol', sev: 'style', title: '특수문자·문단 기호', areas: NARRATIVE, ref: REF.writing,
      re: /[★☆●○◎◆◇■□▲△▼▽▶◀►♥♡※☞→←↑↓⇒⇔♣♠#@▷◁]|[①-⑳]|^\s*(?:[0-9]{1,2}[.)]|[-•·*]|[가-하][.)])\s/gm,
      why: '서술형 항목 입력 시 특수문자, 문단구분 기호(번호) 입력은 지양합니다.',
      fix: '기호를 지우고 문장으로 이어 쓰세요.'
    },
    {
      id: 'hanja', sev: 'style', title: '한자', areas: ALL_TEXT, ref: REF.writing,
      re: /[\u4E00-\u9FFF]+/g,
      why: '학교생활기록부의 문자는 한글로 입력하고, 부득이한 경우에만 영문을 씁니다.',
      fix: '한자를 한글로 바꾸세요.'
    },
    {
      id: 'spaces', sev: 'style', title: '연속 공백', areas: ALL_TEXT, ref: REF.writing,
      re: / {2,}/g,
      why: '불필요한 공백은 바이트를 차지하고 출력물이 어색해집니다.',
      fix: '공백을 하나로 줄이세요.'
    }
  ];

  // 영문 허용어(일반화된 명사, 단위 등)
  var EN_ALLOW = ('CEO PD UCC IT POP CF TV PAPS SNS PPT AI IoT DNA RNA mRNA PCR pH CO UN SDGs ESG VR AR XR STEAM OX PDF URL GPS LED OECD WHO UNESCO UNICEF GDP GNP IMF ' +
    'CPU GPU USB PC CCTV QR QnA Q A B C D E F G H I J K L M N O P Q R S T U V W X Y Z km cm mm kg mg mL ml L g m s kWh Hz dB K-POP KPOP DIY ' +
    'PET CT MRI ATP ADP NASA FTA NGO NPO EU MZ SW HW API App UX UI KTX SOS DMZ ICT ODA OTT BTS EV ATM ID PW OS').split(' ');

  // 영문 → 추천 한국어(영문 표기 점검에서 함께 안내). 소문자로 찾습니다. 여러 단어는 먼저 찾음.
  var EN_KO = {
    'machine learning': '머신러닝(기계 학습)',
    'deep learning': '딥러닝(심층 학습)',
    'big data': '빅데이터',
    'data science': '데이터 과학',
    'artificial intelligence': '인공지능',
    'open source': '오픈 소스',
    'social media': '소셜 미디어',
    'fake news': '가짜 뉴스',
    'card news': '카드뉴스',
    'mind map': '마인드맵',
    'role play': '역할극',
    'peer review': '동료 평가',
    'self check': '자기 점검',
    'problem solving': '문제 해결',
    'critical thinking': '비판적 사고',
    'design thinking': '디자인 사고',
    'global citizen': '세계 시민',
    'climate change': '기후 변화',
    'carbon neutral': '탄소 중립',
    'zero waste': '제로 웨이스트',
    'fair trade': '공정 무역',
    'python': '파이썬',
    'java': '자바',
    'javascript': '자바스크립트',
    'scratch': '스크래치',
    'entry': '엔트리',
    'arduino': '아두이노',
    'raspberry': '라즈베리파이',
    'excel': '엑셀(스프레드시트)',
    'word': '워드(문서 작성)',
    'powerpoint': '파워포인트(발표 자료)',
    'canva': '캔바(디자인 도구)',
    'padlet': '패들렛(온라인 게시판)',
    'google': '구글',
    'youtube': '유튜브',
    'instagram': '인스타그램',
    'facebook': '페이스북',
    'chatgpt': '챗GPT(생성형 AI)',
    'gpt': 'GPT(생성형 AI)',
    'gemini': '제미나이(생성형 AI)',
    'metaverse': '메타버스',
    'coding': '코딩',
    'code': '코드',
    'program': '프로그램',
    'programming': '프로그래밍',
    'algorithm': '알고리즘',
    'data': '데이터',
    'database': '데이터베이스',
    'software': '소프트웨어',
    'hardware': '하드웨어',
    'app': '앱',
    'application': '응용 프로그램',
    'web': '웹',
    'website': '웹사이트',
    'online': '온라인',
    'offline': '오프라인',
    'digital': '디지털',
    'smart': '스마트',
    'robot': '로봇',
    'drone': '드론',
    'sensor': '센서',
    'chatbot': '챗봇',
    'blog': '블로그',
    'podcast': '팟캐스트',
    'video': '영상',
    'vlog': '브이로그',
    'infographic': '인포그래픽',
    'poster': '포스터',
    'presentation': '발표',
    'present': '발표하다',
    'speech': '연설',
    'debate': '토론',
    'discussion': '토의',
    'project': '프로젝트(과제)',
    'report': '보고서',
    'essay': '에세이(글)',
    'writing': '글쓰기',
    'reading': '읽기',
    'listening': '듣기',
    'speaking': '말하기',
    'grammar': '문법',
    'vocabulary': '어휘',
    'quiz': '퀴즈',
    'test': '시험',
    'feedback': '피드백(조언)',
    'portfolio': '포트폴리오',
    'survey': '설문 조사',
    'interview': '인터뷰(면담)',
    'research': '탐구',
    'experiment': '실험',
    'model': '모형',
    'simulation': '시뮬레이션(모의 실험)',
    'graph': '그래프',
    'chart': '도표',
    'table': '표',
    'diagram': '도식',
    'design': '디자인(설계)',
    'idea': '아이디어',
    'team': '팀(모둠)',
    'leader': '리더',
    'leadership': '리더십',
    'mentor': '멘토',
    'mentoring': '멘토링',
    'coaching': '코칭',
    'workshop': '워크숍',
    'seminar': '세미나',
    'forum': '포럼',
    'conference': '회의',
    'campaign': '캠페인',
    'event': '행사',
    'festival': '축제',
    'concert': '공연',
    'performance': '공연',
    'musical': '뮤지컬',
    'drama': '연극',
    'dance': '춤',
    'music': '음악',
    'song': '노래',
    'band': '밴드',
    'art': '미술',
    'sports': '스포츠',
    'soccer': '축구',
    'football': '축구',
    'basketball': '농구',
    'baseball': '야구',
    'volleyball': '배구',
    'badminton': '배드민턴',
    'tennis': '테니스',
    'fitness': '체력',
    'health': '건강',
    'diet': '식단',
    'career': '진로',
    'job': '직업',
    'major': '전공',
    'startup': '창업',
    'business': '경영',
    'marketing': '마케팅',
    'brand': '브랜드',
    'logo': '로고',
    'economy': '경제',
    'global': '세계',
    'energy': '에너지',
    'battery': '배터리',
    'plastic': '플라스틱',
    'recycling': '재활용',
    'upcycling': '업사이클링(새활용)',
    'eco': '친환경',
    'green': '친환경',
    'vegan': '채식',
    'media': '미디어',
    'news': '뉴스',
    'article': '기사',
    'magazine': '잡지',
    'newspaper': '신문',
    'book': '책',
    'novel': '소설',
    'story': '이야기',
    'storytelling': '스토리텔링',
    'character': '인물',
    'movie': '영화',
    'film': '영화',
    'animation': '애니메이션',
    'cartoon': '만화',
    'webtoon': '웹툰',
    'game': '게임',
    'puzzle': '퍼즐',
    'challenge': '도전',
    'mission': '미션(과제)',
    'service': '서비스',
    'volunteer': '봉사',
    'community': '공동체',
    'club': '동아리',
    'member': '구성원',
    'online class': '온라인 수업',
    'e-book': '전자책',
    'ebook': '전자책',
    'email': '전자우편',
    'e-mail': '전자우편',
    'homepage': '홈페이지',
    'camp': '캠프',
    'tour': '견학',
    'trip': '여행',
    'global leader': '글로벌 리더',
    'model un': '모의 유엔',
    'mock trial': '모의재판'
  };

  root.SGB_RULES = {
    AREAS: AREAS, PREV_LIMITS: PREV_LIMITS, LIMIT_YEAR: LIMIT_YEAR, SEV: SEV, REF: REF, RULES: RULES, DEFAULT_ALLOW: DEFAULT_ALLOW,
    THESIS_SUBJECTS: THESIS_SUBJECTS, EN_ALLOW: EN_ALLOW, EN_KO: EN_KO, NARRATIVE: NARRATIVE,
    VERSION: '2026.3 (2026학년도 기재요령 고등학교 기준)', BASE_YEAR: 2026
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SGB_RULES;
})(typeof window !== 'undefined' ? window : globalThis);
