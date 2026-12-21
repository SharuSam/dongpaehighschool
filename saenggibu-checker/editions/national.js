// 판(edition) 설정: 전국 고등학교판 (특정 학교 이름·로고 없음)
// 빌드할 때 scripts/edition.js 가 이 파일을 app/edition.js 로 복사합니다.
(function (root) {
  'use strict';
  var E = {
    id: 'national',
    appName: '생기부 점검 도우미 (전국 고등학교용)',
    logo: 'maker-logo.png',
    logoAlt: '생기부 점검 도우미',
    logoWide: false,
    title: '생기부 점검 도우미',
    subtitle: '2026학년도 고등학교 학교생활기록부 점검',
    footName: '생기부 점검 도우미',
    footDesc: '전국 고등학교 교원용',
    maker: '동패고등학교 교사 주홍열(gabby74@goedu.kr)',
    bannedHint: '예: ○○고, ○○고등학교, ○○제(학교 축제명)',
    site: 'https://sharusam.github.io/dongpaehighschool/saenggibu-checker/national/',
    setupAsset: '^saenggibu-checker-national-setup-[0-9.]+\\.exe$',
    portableAsset: '^saenggibu-checker-national-portable-[0-9.]+\\.exe$',
    setupName: 'saenggibu-checker-national-setup'
  };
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
