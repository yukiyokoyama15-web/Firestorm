// Firestorm Royale — Electron Preload Bridge (Desktop Info + Live Update IPC)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('firestormDesktop', {
  platform: process.platform,
  isDesktop: true,
  getBuildInfo: () => ipcRenderer.invoke('update:get-build-info'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  applyLiveUpdate: () => ipcRenderer.invoke('update:apply'),
  onUpdateProgress: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on('update:progress', listener);
    return () => {
      ipcRenderer.removeListener('update:progress', listener);
    };
  },
});
