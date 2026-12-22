// 방문 집계: 안내 페이지와 웹 버전을 몇 번 열었는지만 셉니다 (GoatCounter, 쿠키 없음).
// 보내는 것은 페이지 경로와 제목, 이전 페이지 주소뿐이며 학생 자료는 보내지 않습니다.
// 설치 프로그램(window.sgbHost)과 내 PC에서 연 화면에서는 아무것도 보내지 않습니다.
(function () {
  'use strict';
  var COUNTER = 'https://saenggibu-dotbogi.goatcounter.com/count';
  try {
    if (window.sgbHost || location.protocol !== 'https:' || location.hostname !== 'sharusam.github.io') return;
    if (navigator.webdriver) return;
    var q = 'p=' + encodeURIComponent(location.pathname) + '&t=' + encodeURIComponent(document.title || '') +
      '&r=' + encodeURIComponent(document.referrer || '') + '&s=' + encodeURIComponent((screen.width || 0) + ',' + (screen.height || 0) + ',' + (window.devicePixelRatio || 1)) +
      '&rnd=' + Math.random().toString(36).slice(2);
    var img = new Image(); img.referrerPolicy = 'no-referrer-when-downgrade'; img.src = COUNTER + '?' + q;
  } catch (e) { /* 집계 실패는 무시 */ }
})();
