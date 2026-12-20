const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shefraDesktop', {
  getAppUrl: () => ipcRenderer.invoke('shefra:get-app-url'),
  setAppUrl: (url) => ipcRenderer.invoke('shefra:set-app-url', url),
  retry: () => ipcRenderer.invoke('shefra:retry'),
});
