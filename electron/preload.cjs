/**
 * Rubra VPS: Minimal API exposed to the sandboxed interface.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, value) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.off(channel, listener);
}

contextBridge.exposeInMainWorld('rubra', {
  launchReady: () => ipcRenderer.invoke('launch-ready'),
  list: () => ipcRenderer.invoke('list'),
  save: (profile) => ipcRenderer.invoke('save', profile),
  remove: (id) => ipcRenderer.invoke('remove', id),
  onProgress: (callback) => subscribe('progress', callback),
  onMetrics: (callback) => subscribe('metrics', callback),
  onEvents: (callback) => subscribe('events', callback),
  onUpdate: (callback) => subscribe('update', callback),
  followEvents: () => ipcRenderer.invoke('follow-events'),
  decide: (answer) => ipcRenderer.invoke('decide', answer),
  clearHistory: () => ipcRenderer.invoke('clear-history'),
  attention: (message) => ipcRenderer.invoke('attention', message),
  updateStatus: () => ipcRenderer.invoke('update-status'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  copy: (text) => ipcRenderer.invoke('copy', text),
  watch: (active) => ipcRenderer.invoke('watch', active),
  onOverview: (callback) => subscribe('overview', callback),
  overview: (id) => ipcRenderer.invoke('overview', id),
  onLogs: (callback) => subscribe('logs', callback),
  logs: (target) => ipcRenderer.invoke('logs', target),
  restart: (target) => ipcRenderer.invoke('restart', target),
  onTerminal: (callback) => subscribe('terminal', callback),
  terminalOpen: (target) => ipcRenderer.invoke('terminal-open', target),
  terminalSend: (message) => ipcRenderer.invoke('terminal-send', message),
  terminalClose: (id) => ipcRenderer.invoke('terminal-close', id),
  visit: (site) => ipcRenderer.invoke('visit', site),
  integrate: (options) => ipcRenderer.invoke('integrate', options),
  integrationStatus: () => ipcRenderer.invoke('integration-status')
});
