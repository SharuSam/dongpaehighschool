// 생기부 점검 도우미 — Windows 프로그램 껍데기 (Electron)
// 화면(학생 자료)은 인터넷을 쓰지 않으며, 사용자가 불러온 엑셀·PDF 파일만 읽습니다.
// 인터넷은 새 버전 확인(깃허브 릴리스 정보)과 관리자가 공개한 점검 기준(criteria.json) 받기에만 쓰고, 학생 자료는 보내지 않습니다.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu } = require('electron');
const path = require('path');
const https = require('https');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const CONFIG = () => path.join(app.getPath('userData'), 'config.json');
const README_NAME = '여기에 나이스 엑셀 파일을 넣으세요.txt';
const EXT = /\.(xlsx|xls|xlsm|csv|pdf)$/i;
let win = null;
// 자동 업데이트·백그라운드 통신 끄기 (학생 정보 보호를 위해 인터넷을 쓰지 않음)
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('no-pings');
let watcher = null;

// ---------- 새 버전 확인 ----------
const REPO = 'SharuSam/dongpaehighschool';
const TAG_PREFIX = 'saenggibu-checker-v';
const EDITION = require('../app/edition.js');
const SITE = EDITION.site;
const SETUP_RE = new RegExp(EDITION.setupAsset);
function cmpVer(a, b) {
  const x = String(a).split('.').map(n => parseInt(n, 10) || 0), y = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
  return 0;
}
function checkUpdate() {
  return new Promise((resolve) => {
    // 학생 자료나 PC 정보는 보내지 않고, 공개된 릴리스 목록만 읽음
    const req = https.get({ host: 'api.github.com', path: '/repos/' + REPO + '/releases?per_page=20', headers: { 'User-Agent': 'saenggibu-checker', Accept: 'application/vnd.github+json' }, timeout: 8000 }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
      res.on('end', () => {
        try {
          const list = JSON.parse(body).filter(r => r && !r.draft && !r.prerelease && String(r.tag_name).startsWith(TAG_PREFIX));
          let best = null;
          list.forEach(r => {
            const v = r.tag_name.slice(TAG_PREFIX.length);
            if (best && cmpVer(v, best.version) <= 0) return;
            const a = (r.assets || []).find(x => SETUP_RE.test(x.name || ''));
            best = { version: v, notes: String(r.body || '').slice(0, 2000), date: r.published_at, url: r.html_url,
              setup: a ? { name: a.name, url: a.browser_download_url, size: a.size, digest: a.digest || '' } : null };
          });
          if (best && cmpVer(best.version, app.getVersion()) > 0) {
            pendingSetup = best.setup;
            resolve({ version: best.version, notes: best.notes, date: best.date, url: best.url, current: app.getVersion(), site: SITE,
              canInstall: !!(best.setup && process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_FILE) });
          }
          else resolve({ none: true, current: app.getVersion(), latest: best ? best.version : '' });
        } catch (e) { resolve({ error: true }); }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve({ error: true }));
  });
}

// ---------- 관리자 [사용 현황]: 공개된 릴리스의 내려받기 횟수 ----------
// 깃허브가 공개하는 릴리스 목록(파일별 download_count)만 읽습니다. 이 PC나 학생 정보는 보내지 않습니다.
function downloadStats() {
  return new Promise((resolve) => {
    const req = https.get({ host: 'api.github.com', path: '/repos/' + REPO + '/releases?per_page=100', headers: { 'User-Agent': 'saenggibu-checker', Accept: 'application/vnd.github+json' }, timeout: 10000 }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(); });
      res.on('end', () => {
        try {
          const list = JSON.parse(body);
          if (!Array.isArray(list)) return resolve({ error: true });
          resolve({ releases: list.filter(r => r && !r.draft && String(r.tag_name).startsWith(TAG_PREFIX)).map(r => ({
            tag: r.tag_name, date: r.published_at,
            assets: (r.assets || []).map(a => ({ name: String(a.name || ''), count: Number(a.download_count) || 0 }))
          })) });
        } catch (e) { resolve({ error: true }); }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve({ error: true }));
  });
}

// ---------- 관리자가 공개한 점검 기준 받기 ----------
// 안내 페이지와 같은 곳(깃허브 Pages)의 criteria.json 하나만 읽습니다. 학생 자료는 보내지 않습니다.
// 받은 파일은 이 PC에 저장해 두고, 다음에 켤 때(인터넷이 없어도) 씁니다.
const CRITERIA_URL = SITE + 'app/criteria.json';
const CRITERIA_CACHE = () => path.join(app.getPath('userData'), 'criteria-remote.json');
const CRITERIA_BUNDLED = path.join(__dirname, '..', 'app', 'criteria.json');
function readJson(p) { try { const o = JSON.parse(fs.readFileSync(p, 'utf8')); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; } }
let servedCriteria = null;
function criteriaNow() {
  if (servedCriteria) return servedCriteria;
  const b = readJson(CRITERIA_BUNDLED), c = readJson(CRITERIA_CACHE());
  // 프로그램에 들어 있던 것과 받아 둔 것 중 더 최근 것
  const pick = (c && String(c.updated || '') >= String((b && b.updated) || '')) ? c : b;
  servedCriteria = JSON.stringify(pick || {});
  return servedCriteria;
}
function fetchCriteria() {
  return new Promise((resolve) => {
    const u = new URL(CRITERIA_URL);
    if (u.protocol !== 'https:' || u.hostname !== 'sharusam.github.io') return resolve(false);
    const req = https.get({ host: u.hostname, path: u.pathname + '?t=' + Date.now(), headers: { 'User-Agent': 'saenggibu-checker', 'Cache-Control': 'no-cache' }, timeout: 8000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve(false); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (ch) => { body += ch; if (body.length > 1e6) req.destroy(); });
      res.on('end', () => {
        let o = null; try { o = JSON.parse(body); } catch (e) { o = null; }
        if (!o || typeof o !== 'object' || Array.isArray(o)) return resolve(false);
        const now = JSON.parse(criteriaNow() || '{}');
        if (String(o.updated || '') === String(now.updated || '')) return resolve(false);
        try { fs.writeFileSync(CRITERIA_CACHE(), JSON.stringify(o)); } catch (e) { return resolve(false); }
        resolve(true);
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

// ---------- 새 버전 바로 설치 ----------
// 프로그램이 깃허브 릴리스의 설치 파일을 직접 받아 조용히 설치(/S)한 뒤 새 버전을 다시 엽니다.
// 받는 곳은 이 저장소의 릴리스 주소로만 한정하고, 깃허브가 알려 준 SHA-256 값과 맞을 때만 실행합니다.
let pendingSetup = null;
const DL_HOSTS = ['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];
function download(url, dest, size, onProgress, hops) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(new Error('주소 오류')); }
    if (u.protocol !== 'https:' || DL_HOSTS.indexOf(u.hostname) < 0) return reject(new Error('허용되지 않은 주소'));
    const req = https.get(u, { headers: { 'User-Agent': 'saenggibu-checker' }, timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if ((hops || 0) > 5) return reject(new Error('너무 많은 이동'));
        return resolve(download(new URL(res.headers.location, u).toString(), dest, size, onProgress, (hops || 0) + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('내려받기 실패 ' + res.statusCode)); }
      const out = fs.createWriteStream(dest);
      const hash = crypto.createHash('sha256');
      let got = 0, last = 0;
      res.on('data', (c) => {
        got += c.length; hash.update(c);
        const now = Date.now();
        if (now - last > 200) { last = now; onProgress(size ? got / size : 0); }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve('sha256:' + hash.digest('hex'))));
      out.on('error', reject);
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('시간 초과')));
    req.on('error', reject);
  });
}
async function installUpdate(sender) {
  const a = pendingSetup;
  if (!a || !/^https:\/\/github\.com\/SharuSam\/dongpaehighschool\/releases\/download\//.test(a.url)) throw new Error('설치 파일 정보를 찾지 못했습니다.');
  if (process.platform !== 'win32') throw new Error('Windows에서만 바로 설치할 수 있습니다.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sgb-update-'));
  const dest = path.join(dir, path.basename(a.name).replace(/[^A-Za-z0-9._-]/g, '_'));
  const digest = await download(a.url, dest, a.size, (p) => { try { sender.send('update-progress', p); } catch (e) { /* 창 닫힘 */ } });
  if (a.size && fs.statSync(dest).size !== a.size) throw new Error('받은 파일 크기가 맞지 않습니다.');
  if (a.digest && a.digest.toLowerCase() !== digest) throw new Error('받은 파일 확인값이 맞지 않습니다.');
  // /S: 묻지 않고 설치, --force-run: 설치가 끝나면 새 버전 실행
  const child = spawn(dest, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
  setTimeout(() => app.quit(), 500);
  return true;
}

function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG(), 'utf8')); } catch (e) { return {}; }
}
function writeConfig(c) {
  try { fs.mkdirSync(path.dirname(CONFIG()), { recursive: true }); fs.writeFileSync(CONFIG(), JSON.stringify(c, null, 2), 'utf8'); } catch (e) { /* 무시 */ }
}
function defaultFolder() {
  return path.join(app.getPath('documents'), '생기부점검', '나이스엑셀');
}
function ensureFolder(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const readme = path.join(dir, README_NAME);
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(readme, [
      '이 폴더에 나이스에서 내려받은 엑셀 파일(.xlsx, .xls)이나 PDF 파일을 넣은 뒤',
      '생기부 돋보기에서 [파일 다시 읽기] → [분석하기]를 누르세요.',
      '',
      '- 교과 세특: [성적] → [성적처리] → [과목별세부능력및특기사항] → 엑셀 저장',
      '- 학급 항목: [학생부] → [학교생활기록부] → [학생부항목별조회] → 항목 선택 → 엑셀 저장',
      '',
      '파일은 이 PC 안에서만 읽으며 인터넷으로 보내지 않습니다.',
      '점검이 끝나면 학생 개인정보가 담긴 파일은 지워 주세요.'
    ].join('\r\n'), 'utf8');
  }
}
function currentFolder() {
  const c = readConfig();
  let dir = c.folder && fs.existsSync(c.folder) ? c.folder : defaultFolder();
  ensureFolder(dir);
  return dir;
}

function watch(dir) {
  try { if (watcher) watcher.close(); } catch (e) { /* 무시 */ }
  let t = null;
  try {
    watcher = fs.watch(dir, () => {
      clearTimeout(t);
      t = setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.send('folder-changed'); }, 800);
    });
  } catch (e) { watcher = null; }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 900, minWidth: 900, minHeight: 600,
    title: EDITION.appName || '생기부 돋보기',
    backgroundColor: '#F2F3F5',
    icon: path.join(__dirname, '..', 'app', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, '..', 'app', 'index.html'));
  // 외부 페이지로 이동하거나 새 창을 여는 것을 막음
  // 같은 화면 새로 고침(관리자 기준 적용 뒤)만 허용
  win.webContents.on('will-navigate', (e, url) => { if (url.split('#')[0] !== win.webContents.getURL().split('#')[0]) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

app.whenReady().then(() => {
  // 인터넷 요청 차단: 프로그램 안의 파일(file://)만 허용
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok = /^(file|devtools|data|blob):/i.test(details.url);
    cb({ cancel: !ok });
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '파일', submenu: [{ role: 'quit', label: '끝내기' }] },
    { label: '보기', submenu: [{ role: 'reload', label: '새로 고침' }, { role: 'zoomIn', label: '크게' }, { role: 'zoomOut', label: '작게' }, { role: 'resetZoom', label: '원래 크기' }, { role: 'togglefullscreen', label: '전체 화면' }] }
  ]));

  ipcMain.handle('read-folder', async () => {
    const dir = currentFolder();
    const files = [], skipped = [];
    for (const name of fs.readdirSync(dir)) {
      if (!EXT.test(name) || name.startsWith('~$')) continue;
      const p = path.join(dir, name);
      try {
        const st = fs.statSync(p);
        if (!st.isFile() || st.size > 50 * 1024 * 1024) { skipped.push(name); continue; }
        files.push({ name, data: new Uint8Array(fs.readFileSync(p)) });
      } catch (e) { skipped.push(name); }
    }
    files.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return { folder: dir, files, skipped };
  });
  // 폴더 밖 파일을 골라 점검 (여러 개)
  ipcMain.handle('pick-files', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '점검할 파일 고르기', defaultPath: currentFolder(), properties: ['openFile', 'multiSelections'],
      filters: [{ name: '나이스 엑셀·PDF', extensions: ['xlsx', 'xls', 'xlsm', 'csv', 'pdf'] }]
    });
    if (r.canceled) return [];
    const out = [];
    for (const p of r.filePaths) {
      try {
        const st = fs.statSync(p);
        if (st.isFile() && st.size <= 50 * 1024 * 1024) out.push({ name: path.basename(p), data: new Uint8Array(fs.readFileSync(p)) });
      } catch (e) { /* 건너뜀 */ }
    }
    return out;
  });
  // PDF 한글 글꼴 정보(CMap): 앱 안의 파일만 읽음
  ipcMain.handle('read-cmap', async (_e, name) => {
    const n = String(name || '');
    if (!/^[A-Za-z0-9_.\-]+$/.test(n)) return null;
    const p = path.join(__dirname, '..', 'app', 'vendor', 'cmaps', n + '.bcmap');
    try { return new Uint8Array(fs.readFileSync(p)); } catch (e) { return null; }
  });
  ipcMain.handle('check-update', async (_e, force) => {
    const c = readConfig();
    // [업데이트 확인] 단추(force)는 자동 확인을 꺼 둔 경우에도 확인함
    if (c.noUpdateCheck && !force) return { off: true, current: app.getVersion() };
    return checkUpdate();
  });
  ipcMain.handle('set-update-check', async (_e, on) => { const c = readConfig(); c.noUpdateCheck = !on; writeConfig(c); return true; });
  ipcMain.handle('app-info', async () => ({ version: app.getVersion(), updateCheck: !readConfig().noUpdateCheck, site: SITE }));
  ipcMain.handle('open-site', async () => { await shell.openExternal(SITE); return true; });
  // 점검 기준: 화면이 켜질 때 바로(동기) 건네고, 인터넷의 공개 기준은 따로 받아 바뀌었으면 알림
  ipcMain.on('criteria-get', (e) => { e.returnValue = criteriaNow(); });
  ipcMain.handle('criteria-fetch', async () => {
    if (readConfig().noUpdateCheck) return false;
    const changed = await fetchCriteria();
    if (changed) servedCriteria = null;
    return changed;
  });
  // 관리자 [공개]: 이 저장소의 기준 파일 편집 화면만 엶 (다른 주소는 열지 않음)
  ipcMain.handle('open-publish', async () => { await shell.openExternal('https://github.com/' + REPO + '/edit/main/saenggibu-checker/app/criteria.json'); return true; });
  ipcMain.handle('download-stats', async () => downloadStats());
  // 관리자 [웹 방문 통계 열기]: 방문 집계 화면 주소만 엶
  ipcMain.handle('open-visits', async () => { await shell.openExternal('https://saenggibu-dotbogi.goatcounter.com/'); return true; });
  ipcMain.handle('install-update', async (e) => {
    try { await installUpdate(e.sender); return { ok: true }; } catch (err) { return { ok: false, message: String(err && err.message || err) }; }
  });
  ipcMain.handle('open-folder', async () => { await shell.openPath(currentFolder()); return true; });
  ipcMain.handle('choose-folder', async () => {
    const r = await dialog.showOpenDialog(win, { title: '점검 폴더 고르기', defaultPath: currentFolder(), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return false;
    const c = readConfig(); c.folder = r.filePaths[0]; writeConfig(c);
    watch(currentFolder());
    return true;
  });
  ipcMain.handle('save-file', async (_e, name, data) => {
    const base = path.join(app.getPath('documents'), '생기부점검');
    fs.mkdirSync(base, { recursive: true });
    const r = await dialog.showSaveDialog(win, { title: '점검 결과 저장', defaultPath: path.join(base, String(name).replace(/[\\/:*?"<>|]/g, '_')), filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
    if (r.canceled || !r.filePath) return '';
    fs.writeFileSync(r.filePath, Buffer.from(data));
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  });

  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { app.quit(); });
