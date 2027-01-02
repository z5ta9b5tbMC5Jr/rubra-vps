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
  undo: (id) => ipcRenderer.invoke('undo', id),
  attention: (message) => ipcRenderer.invoke('attention', message),
  updateStatus: () => ipcRenderer.invoke('update-status'),
  installUpdate: (options) => ipcRenderer.invoke('install-update', options),
  copy: (text) => ipcRenderer.invoke('copy', text),
  watch: (active) => ipcRenderer.invoke('watch', active),
  onOverview: (callback) => subscribe('overview', callback),
  overview: (id) => ipcRenderer.invoke('overview', id),
  onLogs: (callback) => subscribe('logs', callback),
  logs: (target) => ipcRenderer.invoke('logs', target),
  restart: (target) => ipcRenderer.invoke('restart', target),
  runCommand: (input) => ipcRenderer.invoke('run-command', input),
  onTerminal: (callback) => subscribe('terminal', callback),
  terminalOpen: (target) => ipcRenderer.invoke('terminal-open', target),
  terminalSend: (message) => ipcRenderer.invoke('terminal-send', message),
  terminalClose: (id) => ipcRenderer.invoke('terminal-close', id),
  onAlerts: (callback) => subscribe('alerts', callback),
  alerts: (enabled) => ipcRenderer.invoke('alerts', enabled),
  files: (input) => ipcRenderer.invoke('files', input),
  filesDownload: (input) => ipcRenderer.invoke('files-download', input),
  filesUpload: (input) => ipcRenderer.invoke('files-upload', input),
  security: (id) => ipcRenderer.invoke('security', id),
  passwordLogin: (input) => ipcRenderer.invoke('password-login', input),
  visit: (site) => ipcRenderer.invoke('visit', site),
  integrate: (options) => ipcRenderer.invoke('integrate', options),
  integrationStatus: () => ipcRenderer.invoke('integration-status')
});
