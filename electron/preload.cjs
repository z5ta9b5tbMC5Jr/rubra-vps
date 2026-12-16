/**
 * Rubra VPS: Minimal API exposed to the sandboxed interface.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('rubra', {
  launchReady: () => ipcRenderer.invoke('launch-ready'),
  list: () => ipcRenderer.invoke('list'),
  save: (profile) => ipcRenderer.invoke('save', profile),
  remove: (id) => ipcRenderer.invoke('remove', id),
  onProgress: (callback) => {
    const listener = (_event, step) => callback(step);
    ipcRenderer.on('progress', listener);
    return () => ipcRenderer.off('progress', listener);
  },
  copy: (text) => ipcRenderer.invoke('copy', text),
  probe: (id) => ipcRenderer.invoke('probe', id),
  integrate: (options) => ipcRenderer.invoke('integrate', options),
  integrationStatus: () => ipcRenderer.invoke('integration-status')
});
