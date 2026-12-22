'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sgbHost', {
  readFolder: () => ipcRenderer.invoke('read-folder'),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  readCmap: (name) => ipcRenderer.invoke('read-cmap', name),
  checkUpdate: (force) => ipcRenderer.invoke('check-update', !!force),
  setUpdateCheck: (on) => ipcRenderer.invoke('set-update-check', on),
  appInfo: () => ipcRenderer.invoke('app-info'),
  openSite: () => ipcRenderer.invoke('open-site'),
  criteriaPublished: () => ipcRenderer.sendSync('criteria-get'),
  fetchCriteria: () => ipcRenderer.invoke('criteria-fetch'),
  openPublish: () => ipcRenderer.invoke('open-publish'),
  downloadStats: () => ipcRenderer.invoke('download-stats'),
  openVisits: () => ipcRenderer.invoke('open-visits'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateProgress: (cb) => ipcRenderer.on('update-progress', (_e, p) => cb(Number(p) || 0)),
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
  onFolderChanged: (cb) => ipcRenderer.on('folder-changed', () => cb())
});
