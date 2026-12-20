const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shefraDesktop', {
  isDesktop: true,
  getAppUrl: () => ipcRenderer.invoke('shefra:get-app-url'),
  setAppUrl: (url) => ipcRenderer.invoke('shefra:set-app-url', url),
  retry: () => ipcRenderer.invoke('shefra:retry'),
  startBrowserAuth: () => ipcRenderer.invoke('shefra:start-browser-auth'),
});
