const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('iconApi', {
  restore: () => ipcRenderer.send('restore-from-mini'),
});