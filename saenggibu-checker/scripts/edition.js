// 사용법: node scripts/edition.js <dongpae|national> [앱 폴더] [안내 페이지 폴더]
// 고른 판의 설정을 앱 폴더의 edition.js 로 복사하고, 화면(HTML)의 학교 이름·로고 글자도 그 판에 맞게 미리 바꿉니다.
// (화면이 처음 그려질 때 다른 판 이름이 잠깐 보이지 않도록)
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const id = process.argv[2] || 'dongpae';
const appDir = path.resolve(process.argv[3] || path.join(root, 'app'));
const siteDir = process.argv[4] ? path.resolve(process.argv[4]) : null;
const src = path.join(root, 'editions', id + '.js');
if (!/^[a-z]+$/.test(id) || !fs.existsSync(src)) { console.error('알 수 없는 판: ' + id); process.exit(1); }
const E = require(src);

fs.copyFileSync(src, path.join(appDir, 'edition.js'));

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function rewrite(file, logoPrefix) {
  if (!fs.existsSync(file)) return;
  let h = fs.readFileSync(file, 'utf8');
  h = h.replace(/(<(\w+)\b[^>]*\bdata-ed="(\w+)"[^>]*>)([^<]*)(<\/\2>)/g, (m, open, tag, key, inner, close) => (E[key] !== undefined ? open + esc(E[key]) + close : m));
  h = h.replace(/<img\b([^>]*)\bdata-ed-logo="([^"]*)"([^>]*)>/g, (m) =>
    m.replace(/\bsrc="[^"]*"/, 'src="' + esc(m.match(/data-ed-logo="([^"]*)"/)[1] + E.logo) + '"').replace(/\balt="[^"]*"/, 'alt="' + esc(E.logoAlt) + '"')
      .replace(/\bclass="logo[^"]*"/, 'class="logo' + (E.logoWide ? '' : ' square') + '"'));
  h = h.replace(/(\bdata-ed-ph\s+placeholder=")[^"]*(")/, '$1' + esc(E.bannedHint) + '$2');
  h = h.replace(/<title>[^<]*<\/title>/, '<title>' + esc(E.appName) + (logoPrefix ? ' · 설치와 사용 안내' : '') + '</title>');
  fs.writeFileSync(file, h);
}
rewrite(path.join(appDir, 'index.html'), '');
const mf = path.join(appDir, 'manifest.webmanifest');
if (fs.existsSync(mf)) { const m = JSON.parse(fs.readFileSync(mf, 'utf8')); m.name = E.appName; fs.writeFileSync(mf, JSON.stringify(m, null, 2)); }
if (siteDir) rewrite(path.join(siteDir, 'index.html'), 'app/');
console.log('판 설정: ' + id + ' → ' + appDir + (siteDir ? ', ' + siteDir : ''));
