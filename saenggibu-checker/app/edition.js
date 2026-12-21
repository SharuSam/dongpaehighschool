// 판(edition) 설정: 동패고등학교판
// 빌드할 때 scripts/edition.js 가 이 파일을 app/edition.js 로 복사합니다.
(function (root) {
  'use strict';
  var E = {
    id: 'dongpae',
    appName: '생기부 돋보기',
    logo: 'school-logo.png',
    logoAlt: '동패고등학교 DONGPAE HIGH SCHOOL',
    logoWide: true,
    title: '동패고등학교',
    subtitle: '2026학년도 생기부 돋보기 · 생기부 점검 도우미',
    footName: '동패고등학교',
    footDesc: '생기부 돋보기 · 생기부 점검 도우미 (교직원용)',
    maker: '동패고등학교 교사 주홍열(gabby74@goedu.kr)',
    bannedHint: '예: 동패고, 동패고등학교, 동패제',
    site: 'https://sharusam.github.io/dongpaehighschool/saenggibu-checker/',
    // 깃허브 릴리스에서 이 판의 설치 파일을 고르는 이름 규칙
    setupAsset: '^saenggibu-checker-setup-[0-9.]+\\.exe$',
    portableAsset: '^saenggibu-checker-portable-[0-9.]+\\.exe$',
    setupName: 'saenggibu-checker-setup'
  };
  // 화면에서 data-ed="이름" 이 붙은 곳의 글자와 로고를 이 판에 맞게 바꿈
  E.apply = function (doc) {
    var els = doc.querySelectorAll('[data-ed]');
    for (var i = 0; i < els.length; i++) { var k = els[i].getAttribute('data-ed'); if (E[k] !== undefined) els[i].textContent = E[k]; }
    var logos = doc.querySelectorAll('img[data-ed-logo]');
    for (var j = 0; j < logos.length; j++) { logos[j].src = logos[j].getAttribute('data-ed-logo') + E.logo; logos[j].alt = E.logoAlt; logos[j].classList.toggle('square', !E.logoWide); }
    var ph = doc.querySelector('[data-ed-ph]'); if (ph) ph.setAttribute('placeholder', E.bannedHint);
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  root.SGB_EDITION = E;
})(typeof window !== 'undefined' ? window : this);
