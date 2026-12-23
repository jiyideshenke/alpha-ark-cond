const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('client', Object.freeze({
  desktop: true,
  getLocalToken: () => ipcRenderer.invoke('client:local-token'),
  getLocalUrl: () => ipcRenderer.invoke('client:local-url'),
  chooseModelFile: () => ipcRenderer.invoke('client:choose-model-file'),
  chooseDirectory: (title) => ipcRenderer.invoke('client:choose-directory', title),
  chooseTlsKey: () => ipcRenderer.invoke('client:choose-tls-key'),
  chooseTlsCert: () => ipcRenderer.invoke('client:choose-tls-cert'),
}));
