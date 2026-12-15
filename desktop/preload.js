'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopWorkspace', {
  getStatus: () => ipcRenderer.invoke('workspace:status'),
  choose: () => ipcRenderer.invoke('workspace:choose'),
  selectFiles: () => ipcRenderer.invoke('workspace:select-files')
});
