/*
 * 생기부 점검 도우미 — 점검 항목 목록
 *
 * 2026학년도 학교생활기록부 기재 길라잡이(고) 현장점검 도움자료 점검표(1~14)를 뼈대로,
 * 학교생활기록부 종합지원포털의 '학생부 필수 점검 체크리스트'(2026.8. 카드뉴스, 6가지)와
 * 경기도교육청 현장지원단 연수 자료의 '자주 나타나는 오류 9가지'를 함께 표시합니다.
 *
 * mode: auto   프로그램이 엑셀 내용으로 찾아 줌
 *       part   일부를 프로그램이 찾고, 나머지는 서류·나이스에서 직접 확인
 *       manual 엑셀에 드러나지 않아 직접 확인(결과 화면의 '직접 확인 목록'에 나옴)
 * rules: 이 항목에 딸린 자동 규칙 id. 항목을 끄면 다른 켜진 항목에 없는 규칙은 돌리지 않음.
 * tags:  star = 종합지원포털 필수 점검 6가지, err9 = 자주 나타나는 오류 9가지,
 *        edu = 파주 학교생활기록부 현장지원단 '항목별 점검 내용 및 작성 기준'(2026)에서 더한 항목
 */
(function (root) {
  'use strict';

  var PRESETS = [
    { id: 'all', label: '전체' },
    { id: 'auto', label: '자동 점검 항목만' },
    { id: 'star', label: '종합지원포털 필수 점검 6가지' },
    { id: 'err9', label: '자주 나타나는 오류 9가지' },
    { id: 'edu', label: '교육청 점검 기준 추가 항목' },
    { id: 'none', label: '모두 해제' }
  ];

  var STAR6 = [
    '1. 기재금지 사항을 입력하지는 않았나요? (대학명·기관명·상호명·강사명, \'대회\' 용어, 해외 활동실적, 외국학교명, 불필요한 영문·외국어·특수문자)',
    '2. 학생이 하지 않은 활동을 입력하지는 않았나요? (과장·허위, 학생 간 내용 뒤바뀜·동일 내용, 생성형 AI 결과 확인)',
    '3. 출결 특기사항을 바르게 입력했나요? (기타결석 사유, 질병·미인정 결석 등 학교장이 정한 기준)',
    '4. 봉사활동 실적을 바르게 입력했나요? (창체 영역 연계 시 실제 봉사 시간만)',
    '5. 학생이 직접 작성한 자료를 그대로 인용하거나 활동 결과를 단순 나열하지는 않았나요?',
    '6. 각 기재 영역에 적합한 내용을 입력했나요? (글자 수 초과로 다른 영역에 쓰거나 같은 활동을 중복 입력 금지)'
  ];

  var SECTIONS = [
    {
      id: 's1', no: '1', title: '학교생활기록부 관리', items: [
        { id: '1-1', no: '1-①', title: '학교생활기록부 대조·확인을 위한 자체 점검계획 수립', ref: 'p.165', mode: 'manual', how: '학교 자체 점검계획(내부결재)이 있는지 확인합니다.' },
        { id: '1-2', no: '1-②', title: '관리계획(연수, 누가기록 여부와 관리 방법) 수립·연수 실시', ref: 'p.20, p.28', mode: 'manual', how: '연수 기안문, 연수 자료, 연수 등록부를 확인합니다.' },
        { id: '1-3', no: '1-③', title: '자율탐구활동이 정규교육과정 중 이루어졌음을 증빙', ref: 'p.82', mode: 'manual', how: '학교교육계획서, 창체 영역별 세부 계획(시수 확보), 학생 산출물을 확인합니다.' },
        { id: '1-4', no: '1-④', title: '입력 주체별 권한 부여·변경 절차', ref: 'p.27', mode: 'manual', how: '나이스 메뉴별 업무분장 소유자 조회, 교사 교체 시 권한 위임 결재(사유·기간)를 확인합니다.' },
        { id: '1-5', no: '1-⑤', title: '학업성적관리위원회 심의 사항(출결 기준, 자율동아리 범위, \'특이사항 없음\' 등)', ref: 'p.28', mode: 'manual', how: '학업성적관리위원회 회의록을 확인합니다.' },
        { id: '1-6', no: '1-⑥~⑨', title: '정정대장 4단 결재와 객관적 증빙자료', ref: 'p.165~170', mode: 'manual', how: '[학생부-정정대장관리-정정대장조회]에서 결재 상태와 증빙서류(합철) 여부를 확인합니다. 정정 오류 내용·사유를 구체적으로 입력했는지, 학업성적관리위원회 심의를 거쳤는지, 학년 말 정정대장 출력물을 준영구 보관하는지도 봅니다.' }
      ]
    },
    {
      id: 's2', no: '2', title: '기재 금지 사항 (모든 항목)', items: [
        { id: '2-ga', no: '2-①가', title: '공인어학시험 참여 사실·성적·수상', ref: 'p.18', mode: 'auto', rules: ['lang-test'] },
        { id: '2-na', no: '2-①나', title: "교내·외 대회 참여 사실·성적·수상, '대회' 용어", ref: 'p.18, p.61', mode: 'auto', rules: ['contest', 'contest-like', 'award'], tags: ['star', 'err9'] },
        { id: '2-da', no: '2-①다', title: '교외상(표창장·감사장·공로상 포함)', ref: 'p.18', mode: 'auto', rules: ['outside-award'], tags: ['err9'] },
        { id: '2-ra', no: '2-①라', title: '교내·외 인증시험 참여 사실·성적', ref: 'p.18', mode: 'auto', rules: ['cert-test'] },
        { id: '2-ma', no: '2-①마', title: '모의고사·전국연합학력평가 성적', ref: 'p.18', mode: 'auto', rules: ['mock', 'score'] },
        { id: '2-ba', no: '2-①바', title: '논문 학회지 투고·등재, 학회 발표', ref: 'p.18', mode: 'auto', rules: ['paper', 'paper-like'] },
        { id: '2-sa', no: '2-①사', title: '도서 출간 사실', ref: 'p.18', mode: 'auto', rules: ['book'] },
        { id: '2-a', no: '2-①아', title: '지식재산권(특허·실용신안·상표·디자인) 출원·등록', ref: 'p.18', mode: 'auto', rules: ['patent'] },
        { id: '2-ja', no: '2-①자', title: '어학연수·봉사활동 등 해외 활동실적', ref: 'p.18', mode: 'auto', rules: ['abroad', 'abroad-like'], tags: ['star'] },
        { id: '2-cha', no: '2-①차', title: '부모(친인척)의 사회·경제적 지위 암시', ref: 'p.18', mode: 'auto', rules: ['parents'], tags: ['err9'] },
        { id: '2-ka', no: '2-①카', title: '장학생·장학금 관련 내용', ref: 'p.18', mode: 'auto', rules: ['scholarship'] },
        { id: '2-ta1', no: '2-①타', title: '구체적인 대학명', ref: 'p.18~19', mode: 'auto', rules: ['univ', 'univ-foreign', 'univ-program'], tags: ['star', 'err9'] },
        { id: '2-ta2', no: '2-①타', title: '기관명(기구·단체·조직)·상호명·강사명', ref: 'p.18~19', mode: 'auto', rules: ['org', 'brand', 'lecturer'], tags: ['star', 'err9'] },
        { id: '2-pa', no: '2-①파', title: "자격증 명칭·취득 사실('자격증' 항목 외)", ref: 'p.18', mode: 'auto', rules: ['license'] },
        { id: '2-2', no: '2-②', title: '고교블라인드: 학교명·재단명·축제명·학교 별칭', ref: 'p.19', mode: 'part', rules: ['school-name', 'custom'], how: "학교 설정의 '학교 지정 금지어'에 학교명·별칭·축제명을 넣으면 찾아 줍니다. 수상명·동아리명·행사명도 함께 확인합니다." },
        { id: '2-3', no: '2-③', title: '과장·허위 기재, 학생에게 작성시키기, 생성형 AI 결과 그대로 입력', ref: 'p.19', mode: 'part', rules: ['ai-trace'], tags: ['star'], how: '프로그램은 AI 출력 흔적(마크다운 기호, 안내 문구 등)만 찾습니다. 사실 여부는 누가기록·증빙과 대조합니다.' }
      ]
    },
    {
      id: 's3', no: '3', title: '처리 요령 (서술형 항목 공통)', items: [
        { id: '3-1', no: '3-①', title: "학생이 작성한 내용 그대로 인용 금지('셀프 학생부')", ref: 'p.27', mode: 'auto', rules: ['self-write'], tags: ['star', 'err9'] },
        { id: '3-1b', no: '3-①·10-①', title: '복사·붙여넣기: 여러 학생 같은 문장, 전체 동일 내용', ref: 'p.27, p.82', mode: 'auto', rules: ['duplicate', 'duplicate-all'], tags: ['star', 'err9'] },
        { id: '3-1c', no: '3-①', title: '학생 간 내용 뒤바뀜(다른 학생 이름, 본인 이름)', ref: 'p.27', mode: 'auto', rules: ['other-name', 'own-name'], tags: ['star'] },
        { id: '3-2', no: '3-②', title: '영역별 내용은 해당 영역에만(같은 활동 중복 입력 금지)', ref: 'p.28', mode: 'auto', rules: ['cross-dup'], tags: ['star'] },
        { id: '3-2b', no: '3-②', title: '영역별 최대 글자 수(2026 기준, 지난 학년도는 이전 기준)', ref: 'p.207', mode: 'auto', rules: ['limit', 'common-sum'], tags: ['star'] },
        { id: '3-3', no: '3-③', title: '문자는 한글로(부득이한 경우만 영문), 한자 지양', ref: 'p.28', mode: 'auto', rules: ['english', 'hanja'], tags: ['star'] },
        { id: '3-4', no: '3-④', title: '특수문자·문단 구분 기호(번호) 지양', ref: 'p.30', mode: 'auto', rules: ['symbol', 'spaces', 'paren'], tags: ['star'] },
        { id: '3-5', no: '3-⑤', title: '명사형 종결어미(~함, ~임), 마침표', ref: 'p.30', mode: 'auto', rules: ['ending', 'period'] }
      ]
    },
    {
      id: 's4', no: '4·5', title: '인적·학적사항', items: [
        { id: '4-1', no: '4-①', title: '졸업학년도 사진 교체', ref: 'p.160', mode: 'manual', how: '[학적-기본학적관리-기본신상관리]에서 사진을 확인합니다.' },
        { id: '4-2', no: '4-②', title: '학기 중 담임교사 변경 시 모두 누가 입력', ref: 'p.161', mode: 'manual', how: '[기본신상관리] 학생 선택 → {학년반이력조회}에서 담임 이력(순서 포함)을 확인합니다.' },
        { id: '5-1', no: '5-①·②', title: '학생정보 증명서 확인, 변경 주소 누가기록', ref: 'p.36', mode: 'manual', how: '{누가주소등록}, [학생주소연계]-{연계결과 확인 및 반영}을 확인합니다. 전입생은 학생이동부로 확인합니다.' },
        { id: '5-3', no: '5-③', title: '학적변동(자퇴·휴학·유급 등) 사유를 특기사항에 입력', ref: 'p.37', mode: 'manual', how: "[학교생활기록부 조회 및 출력]에서 '재학아닌학생'으로 학적 특기사항을 확인합니다." },
        { id: '5-4', no: '5-④', title: '해외 수학기간·외국학교명 기재 불가', ref: 'p.40', mode: 'auto', rules: ['abroad-school'], tags: ['star'] },
        { id: '5-5', no: '5-⑤', title: '학적변동 학생 중복기간 정정', ref: 'p.38', mode: 'manual', how: '재입학·편입학·재취학 학생의 중복기간과 정정대장 작성을 확인합니다.' },
        { id: '5-6', no: '교육청', title: '외국인 학생 성명 표기, 검정고시 합격·이전 학력 입력', ref: 'p.32~34', mode: 'manual', tags: ['edu'], how: "외국인 학생 성명 표기와, 학적사항에 입학 전 졸업 연월일·학교명(검정고시 합격자는 합격 연월일과 '졸업학력 검정고시 합격')이 빠지지 않았는지 확인합니다." },
        { id: '5-7', no: '교육청', title: '재취학·편입학 학생 기초자료, 학적변동 학생 현재 거주지·주소연계 반영', ref: 'p.36', mode: 'manual', tags: ['edu'], how: '재취학·편입학 학생의 성명·주민번호·주소 등 기초자료 입력, 주소연계 후 변경사항 반영, 학적변동(유예·면제·자퇴 등) 학생의 현재 거주지와 학적특기사항 입력을 확인합니다.' }
      ]
    },
    {
      id: 's6', no: '6', title: '출결상황', items: [
        { id: '6-1', no: '6-①', title: '기타결석 사유 기재(1일이라도)', ref: 'p.47', mode: 'manual', tags: ['star', 'err9'], how: '출결 집계에 기타결석이 있는 학생의 특기사항에 사유가 있는지 확인합니다. 학생부항목별조회 출결상황을 엑셀로 넣으면 특기사항 문구는 함께 점검합니다.' },
        { id: '6-1b', no: '6-①', title: '일일출결 사유란 입력', ref: 'p.59', mode: 'manual', tags: ['err9'], how: '[학적-출결관리-일일출결관리(담임용)]에서 결석·지각·조퇴·결과의 사유란이 비어 있지 않은지 확인합니다.' },
        { id: '6-2', no: '6-②', title: '개근 기재(결석·지각·조퇴·결과 0회)', ref: 'p.47', mode: 'manual', how: '출결 집계가 모두 0인 학생의 특기사항에 개근이 들어갔는지 확인합니다.' },
        { id: '6-3', no: '6-③', title: '질병·미인정 결석, 잦은 지각·조퇴·결과 사유는 학교장이 정한 기준대로', ref: 'p.47', mode: 'manual', tags: ['star'], how: '학교 자체 기준(학업성적관리위원회)과 같은 방식으로 학교 안에서 통일되었는지 확인합니다.' },
        { id: '6-4', no: '6-④', title: '개인정보 보호가 필요한 질병명 기재 주의', ref: 'p.47', mode: 'auto', rules: ['disease'] },
        { id: '6-5', no: '6-⑤·⑥', title: '학생선수 출석인정, 전·편입생 출석률', ref: 'p.49, p.60', mode: 'manual', how: '학생선수 출석인정 일수(고 50일 범위)와 전입생 수업일수를 [출결현황및통계]에서 확인합니다. 인정 일수를 넘은 훈련·대회 날짜를 체험학습으로 처리하지 않았는지도 봅니다.' },
        { id: '6-6', no: '교육청', title: '수업일수: 1학기 학급별 동일, 재취학·편입학생 과다·입급월 수업일수', ref: 'p.38~41', mode: 'manual', tags: ['edu'], how: '같은 학년의 1학기 수업일수가 학급별로 같은지, 재취학·편입학생의 수업일수가 다른 학생보다 많게 나오지 않는지, 전입·재취학·편입학생의 입급 월 수업일수가 맞는지 확인합니다.' }
      ]
    },
    {
      id: 's7', no: '7·8', title: '수상경력·자격증', items: [
        { id: '7-1', no: '7-①', title: '교내상 관련 내용을 수상경력 외 항목에 기재 금지', ref: 'p.61', mode: 'auto', rules: ['award', 'contest'] },
        { id: '7-2', no: '7-②', title: '수상명을 연간 시상계획과 일치하게(부문 포함), 상위등급 인원 초과 금지', ref: 'p.65', mode: 'manual', tags: ['err9'], how: '연간 시상계획·대회 운영계획·상장의 대회명과 나이스 수상대장의 수상명을 대조합니다. 결재가 끝나지 않은 수상이 없는지도 봅니다.' },
        { id: '7-3', no: '7-③', title: "교과우수상 참가대상은 '수강자', 참가인원 미입력", ref: 'p.63', mode: 'auto', rules: ['susang-subject'] },
        { id: '7-4', no: '7-④', title: "수여기관은 'OO고등학교장', 등위·참가대상(인원) 정확히", ref: 'p.62~63', mode: 'part', rules: ['susang-org'], how: '수상경력 엑셀에 수여기관 열이 있을 때 자동으로 봅니다. 등위·참가인원은 수상대장과 대조합니다.' },
        { id: '7-5', no: '7-⑤', title: '학년·학급 단체수상, 당선증·임명장·인증서 입력 금지', ref: 'p.64', mode: 'auto', rules: ['susang-group'] },
        { id: '7-6', no: '7-⑥', title: '야간자율학습 등 금지 실적에 근거한 수상 금지', ref: 'p.64', mode: 'auto', rules: ['susang-night'] },
        { id: '7-7', no: '교육청', title: '시상계획대로 운영·결재 완료, 수상대장에 교내상 외 상 학생부반영 금지', ref: 'p.62~64', mode: 'manual', tags: ['edu'], how: "계획에 있으나 나이스에 없는 상의 사유, 참가대상에 맞는 시상 비율, 등위(필수)·등급(계획에 있을 때), 공동수상·부문 입력 형식, 결재 완료 여부를 확인하고, 수상대장에 교내상이 아닌 상이 '학생부반영'으로 체크되어 있지 않은지 봅니다." },
        { id: '8-1', no: '8-①·②', title: '기재 가능한 자격증만, 자격증 번호 정확히', ref: 'p.66~68', mode: 'manual', how: "국가기술자격증, 개별 법령에 따른 국가자격증, 교육부장관이 정한 국가공인 민간자격증인지 확인하고, 번호의 'O'와 '0'을 구분합니다. 재학 중 취득한 자격증만 입력했는지, 자격증 사본을 보관하는지도 확인합니다." }
      ]
    },
    {
      id: 's9', no: '9', title: '학교폭력 조치상황 관리', items: [
        { id: '9-1', no: '9-①·②·④', title: '조치사항 입력(1칸에 1개 조치)과 삭제 시기·절차', ref: 'p.72~74', mode: 'manual', how: '학교폭력 조치사항 관리대장, 전담기구·학업성적관리위원회 회의록과 대조합니다.' },
        { id: '9-3', no: '9-③', title: '특별교육 이수·심리치료 사실 입력 금지', ref: 'p.72', mode: 'auto', rules: ['sv-edu'] }
      ]
    },
    {
      id: 's10', no: '10', title: '창의적 체험활동', items: [
        { id: '10-1', no: '10-①', title: '개별적 특성이 드러나게, 활동 실적 단순 나열 지양', ref: 'p.77, p.82', mode: 'part', rules: ['list-only'], tags: ['star'], how: "'~에 참여함.'만 이어지는 글을 찾아 줍니다. 개별 관찰 내용이 있는지는 직접 읽어 봅니다." },
        { id: '10-2', no: '10-②', title: '진로활동 모든 학생 기재, 이수시간 0시간이면 사유 입력', ref: 'p.83', mode: 'auto', rules: ['empty', 'zero-hours'] },
        { id: '10-3', no: '10-③', title: '자율탐구활동 실적(제목·주제·참여인원·소요시간) 기재 금지', ref: 'p.82', mode: 'auto', rules: ['research-meta'] },
        { id: '10-4', no: '10-④', title: "체험활동 범위, 학교 밖 교육기관은 '학교 밖 교육기관(기관 유형)'으로", ref: 'p.80', mode: 'auto', rules: ['org', 'outside'], tags: ['err9'] },
        { id: '10-5', no: '10-⑤', title: '임원 재임기간 바르게', ref: 'p.83', mode: 'auto', rules: ['officer-term'] },
        { id: '10-6', no: '10-⑥', title: '자율동아리 학년당 1개, 동아리명과 소개 30자 이내', ref: 'p.84', mode: 'auto', rules: ['auto-club'] },
        { id: '10-7', no: '10-⑦', title: '청소년단체 활동 단체명·특기사항 모두 기재 안 함(2026)', ref: 'p.78', mode: 'auto', rules: ['youth-org'] },
        { id: '10-8', no: '10-⑧', title: '정규교육과정 외 학교스포츠클럽은 클럽명만', ref: 'p.84', mode: 'auto', rules: ['sport-club'] },
        { id: '10-9', no: '10-⑨', title: "진로 '희망분야' 입력(정하지 못했으면 '진로탐색 중임.')", ref: 'p.85', mode: 'auto', rules: ['hope-empty'] },
        { id: '10-10', no: '10-⑩', title: '직업기초능력평가 응시 영역 기재(직업계열)', ref: 'p.85', mode: 'manual', how: '응시한 학생의 진로활동 특기사항에 자가진단평가(1~2학년)·본평가(3학년) 참여가 들어갔는지 확인합니다.' },
        { id: '10-11', no: '10-⑪·⑫', title: '봉사활동: 창체 연계 시 실제 봉사 시간만, 1일 8시간 이내', ref: 'p.86~87', mode: 'manual', tags: ['star'], how: '[봉사활동실적관리]에서 창체 영역명과 시간이 실제 봉사 시간인지, 수업시간 포함 1일 8시간을 넘지 않는지 확인합니다.' },
        { id: '10-12', no: '교육청', title: "헌혈 1회 4시간·연 3회, 실적 기간 3.1.~2.28.", ref: 'p.87~88', mode: 'part', tags: ['edu'], rules: ['blood'], how: '헌혈은 1회 4시간으로 연 3회까지 인정되는지, 당해 학년도(3월 1일~다음 해 2월 말일) 실적이 빠지지 않았는지 [봉사활동실적관리]에서 확인합니다.' },
        { id: '10-13', no: '10-⑬', title: '단순 기부, 징계·학폭 조치로 한 봉사, 해외 봉사는 실적 불가', ref: 'p.87', mode: 'auto', rules: ['donation', 'discipline', 'abroad'] },
        { id: '10-14', no: '10-⑭', title: "봉사 '활동 내용'에 정성 평가(성장·감상) 기재 금지", ref: 'p.86', mode: 'auto', rules: ['bongsa-qual'] },
        { id: '10-15', no: '10-⑮~⑰', title: "봉사 실적 연계 사이트 반영, 장소·주관기관명, '(학교)·(개인)' 구분, 누락 확인", ref: 'p.86~88', mode: 'manual', how: '[봉사활동실적관리]-{개인별}에서 * 표시(미반영 나눔포털 자료)를 확인하고, 학교 계획 봉사는 (학교), 청소년단체 봉사는 (개인)인지 봅니다.' }
      ]
    },
    {
      id: 's11', no: '11', title: '교과학습발달상황', items: [
        { id: '11-1', no: '11-①', title: "모든 과목 모든 학생 입력, 미참여 시 사유('특이사항 없음.'은 학업성적관리위원회 심의)", ref: 'p.117, p.148', mode: 'auto', rules: ['empty', 'no-remark'], tags: ['err9'] },
        { id: '11-1b', no: '11-①', title: '위탁교육기관·병원학교·원격수업기관 자료 입력', ref: 'p.117', mode: 'manual', tags: ['err9'], how: '위탁 학생의 세특이 기관에서 받은 자료로 기재요령을 지켜 입력되었는지 확인합니다.' },
        { id: '11-2', no: '11-②', title: '성취기준 근거, 활동 단순 나열·지식 단순 서술 지양', ref: 'p.95, p.126', mode: 'part', rules: ['list-only'], tags: ['star'], how: '나열식 글은 찾아 주고, 성취수준과 변화·성장이 드러나는지는 직접 읽어 봅니다.' },
        { id: '11-3', no: '11-③', title: '기재 범위(교사가 직접 관찰한 내용, 학교 밖 교육은 객관적 내용만)', ref: 'p.117, p.127', mode: 'part', rules: ['outside'], how: '창체에서 한 체험활동을 세특에 옮겨 쓰지 않았는지 확인합니다.' },
        { id: '11-4', no: '11-④', title: '개인별 세특은 정해진 기재 범위만(글자 수 초과분 옮겨 쓰기 금지)', ref: 'p.118, p.148', mode: 'auto', rules: ['gaein-scope'] },
        { id: '11-5', no: '11-⑤·⑥', title: '영재·발명교육: 기관 명칭 없이 이수 내용만, 대회·수상 금지', ref: 'p.118~119', mode: 'auto', rules: ['gifted', 'gifted-contest'] },
        { id: '11-7', no: '11-⑦', title: 'K-MOOC 등, 방과후학교, 연구보고서(소논문) 기재 불가', ref: 'p.118, p.149', mode: 'auto', rules: ['mooc', 'afterschool', 'afterschool-like', 'thesis'] },
        { id: '11-8', no: '교육청', title: '일반 학생의 온라인 보충과정 이수 내용 기재 불가', ref: 'p.148~149', mode: 'auto', tags: ['edu'], rules: ['online-supp'] }
      ]
    },
    {
      id: 's12', no: '12', title: '독서활동상황', items: [
        { id: '12-1', no: '12-①', title: '독서기록장·포트폴리오·독서로 증빙에 근거', ref: 'p.156', mode: 'manual', how: '증빙자료가 없는 학생은 기재하지 않았는지 확인합니다.' },
        { id: '12-2', no: '12-②', title: "'도서명(저자)' 형식으로만, 독서 성향·감상 금지", ref: 'p.157', mode: 'auto', rules: ['dokseo-form', 'dokseo-format'] },
        { id: '12-3', no: '12-③', title: '같은 책을 여러 학년에 중복 입력', ref: 'p.157', mode: 'auto', rules: ['dokseo-dup'] }
      ]
    },
    {
      id: 's13', no: '13·14', title: '행동특성 및 종합의견, 자료 검증', items: [
        { id: '13-1', no: '13-①·②', title: '총체적·교육적 관점, 부정적 특성은 구체적으로(누가기록 권장)', ref: 'p.158', mode: 'part', rules: ['negative'], how: '부정적 표현을 찾아 주며, 그 학생의 누가기록이 있는지는 직접 확인합니다.' },
        { id: '13-3', no: '13-③', title: '다른 항목에 넣을 수 없는 내용(방과후학교 등)을 행특에 기재 금지', ref: 'p.159', mode: 'auto', rules: ['afterschool', 'gifted'] },
        { id: '13-4', no: '-', title: '누가기록 관리', ref: 'p.28, p.158', mode: 'manual', how: '[학생부자료기록]에 학기 중 관찰 내용을 누가 기록했는지 확인합니다.' },
        { id: '14-1', no: '14-①', title: '나이스 자료 반영 및 검증(확인필요가 없어질 때까지)', ref: 'p.165', mode: 'manual', how: "[학생부 자료검증]을 실행해 '확인필요'를 확인합니다. 성적·과세특은 담임이 '자료반영'을 해야 학생부에 반영됩니다." }
      ]
    }
  ];

  // 모든 항목을 평평한 목록으로
  var ITEMS = [];
  SECTIONS.forEach(function (s) { s.items.forEach(function (it) { it.section = s.id; it.rules = it.rules || []; it.tags = it.tags || []; ITEMS.push(it); }); });

  // 규칙 → 처음 나오는 점검표 번호
  var RULE_NO = {};
  ITEMS.forEach(function (it) { it.rules.forEach(function (r) { if (!RULE_NO[r]) RULE_NO[r] = it.no; }); });

  function presetIds(p) {
    return ITEMS.filter(function (it) {
      if (p === 'all') return true;
      if (p === 'none') return false;
      if (p === 'auto') return it.mode !== 'manual';
      return it.tags.indexOf(p) >= 0;
    }).map(function (it) { return it.id; });
  }

  var REMOVED_RULES = {};
  // 선택한 항목으로 켤 규칙 계산 → 꺼야 할 규칙 목록
  function disabledRules(selectedIds) {
    var on = {}, all = {};
    ITEMS.forEach(function (it) {
      var sel = selectedIds.indexOf(it.id) >= 0;
      it.rules.forEach(function (r) { all[r] = true; if (sel) on[r] = true; });
    });
    var off = {};
    Object.keys(all).forEach(function (r) { if (!on[r]) off[r] = true; });
    // 관리자가 지운 항목에만 딸린 규칙(criteria.js가 채움)
    Object.keys(REMOVED_RULES).forEach(function (r) { off[r] = true; });
    return off;
  }

  var api = { SECTIONS: SECTIONS, ITEMS: ITEMS, PRESETS: PRESETS, STAR6: STAR6, RULE_NO: RULE_NO, REMOVED_RULES: REMOVED_RULES, presetIds: presetIds, disabledRules: disabledRules };
  root.SGB_CHECKLIST = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
