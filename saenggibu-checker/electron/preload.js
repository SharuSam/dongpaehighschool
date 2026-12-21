'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sgbHost', {
  readFolder: () => ipcRenderer.invoke('read-folder'),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
  onFolderChanged: (cb) => ipcRenderer.on('folder-changed', () => cb())
});
