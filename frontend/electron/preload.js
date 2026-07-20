const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  toggleMini: () => ipcRenderer.send('toggle-mini'),
  restoreFromMini: () => ipcRenderer.send('restore-from-mini'),
  closeApp: () => ipcRenderer.send('app-close'),
  takeScreenshot: () => ipcRenderer.invoke('take-screenshot'),
  selectFile: (type) => ipcRenderer.invoke('select-file', type),

  // Loopback control (provided by electron-audio-loopback)
  enableLoopbackAudio: () => ipcRenderer.invoke('enable-loopback-audio'),
  disableLoopbackAudio: () => ipcRenderer.invoke('disable-loopback-audio'),

  // Fallback screen capture (kept for compatibility)
  captureScreenWithAudio: async () => {
    const streamId = await ipcRenderer.invoke('get-screen-stream-id');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: streamId } },
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: streamId } }
    });
    return stream;
  }
});