// 생기부 점검 도우미 — Windows 프로그램 껍데기 (Electron)
// 인터넷을 쓰지 않으며, 지정 폴더의 엑셀 파일만 읽습니다.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const CONFIG = () => path.join(app.getPath('userData'), 'config.json');
const README_NAME = '여기에 나이스 엑셀 파일을 넣으세요.txt';
const EXT = /\.(xlsx|xls|xlsm|csv|pdf)$/i;
let win = null;
// 자동 업데이트·백그라운드 통신 끄기 (학생 정보 보호를 위해 인터넷을 쓰지 않음)
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('no-pings');
let watcher = null;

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
      '생기부 점검 도우미에서 [파일 다시 읽기] → [분석하기]를 누르세요.',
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
    title: '생기부 점검 도우미',
    backgroundColor: '#FEF7FF',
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
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  watch(currentFolder());
}

app.whenReady().then(() => {
  // 인터넷 요청 차단: 프로그램 안의 파일(file://)만 허용
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok = /^(file|devtools|data|blob):/i.test(details.url);
    cb({ cancel: !ok });
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '파일', submenu: [{ label: '점검 폴더 열기', click: () => shell.openPath(currentFolder()) }, { type: 'separator' }, { role: 'quit', label: '끝내기' }] },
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
