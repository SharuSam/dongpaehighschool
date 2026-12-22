// 생기부 점검 도우미 웹 버전: 프로그램 파일만 저장해 두어 인터넷이 끊겨도 열리게 합니다.
// 학생 파일은 여기에 저장하지 않습니다(브라우저 메모리에서만 읽음).
'use strict';
var CACHE = 'sgb-web-1.4.4';
var FILES = ['./', './index.html', './style.css', './rules.js', './checklist.js', './criteria.js', './criteria.json', './parser.js', './analyzer.js', './pdfreader.js', './ui.js', './admin.js', './visit.js', './edition.js',
  './vendor/xlsx.full.min.js', './vendor/pdf.min.js', './vendor/pdf.worker.min.js', './school-logo.png', './maker-logo.png', './icon.png', './icon-192.png', './icon-512.png', './manifest.webmanifest'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.all(FILES.map(function (f) { return c.add(f).catch(function () {}); })); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
// 새 버전이 바로 보이도록 먼저 인터넷에서 받고, 안 되면 저장본을 씁니다.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return res;
  }).catch(function () { return caches.match(e.request); }));
});
