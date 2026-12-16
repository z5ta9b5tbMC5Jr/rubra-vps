/**
 * Rubra VPS: Electron main process: window, IPC and the bridge to the Ruby backend.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const { app, BrowserWindow, clipboard, ipcMain } = require('electron');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { pathToFileURL } = require('node:url');
const { prepareIntegrations } = require('./integrations.cjs');

const run = promisify(execFile);
const page = join(__dirname, '../dist/index.html');
const backend = app.isPackaged
  ? join(process.resourcesPath, 'rubra-backend', 'backend.rb')
  : join(__dirname, '../ruby/backend.rb');
let pending = Promise.resolve();

function handle(action, callback) {
  ipcMain.handle(action, async (event, input) => {
    if (event.senderFrame?.url !== pathToFileURL(page).href ||
        event.senderFrame.parent) throw new Error('Origem inválida.');
    try {
      return { value: await callback(input) };
    } catch (error) {
      return { error: error.publicMessage || 'A operação falhou. Confira os requisitos no README.' };
    }
  });
}

function userError(message) {
  return Object.assign(new Error(message), { publicMessage: message });
}

async function rubyPath() {
  if (app.isPackaged) return join(process.resourcesPath, 'ruby-runtime', 'bin', 'ruby.exe');
  const { stdout } = await run('ruby', ['-rrbconfig', '-e', 'puts RbConfig.ruby'], {
    timeout: 4000, windowsHide: true
  }).catch(() => { throw userError('Instale Ruby e confirme que ruby está no PATH.'); });
  return stdout.trim();
}

async function ruby(action, input, onStep) {
  const operation = run(await rubyPath(), [backend, action, app.getPath('userData')],
    { timeout: 90000, maxBuffer: 1048576, windowsHide: true });
  // Credentials travel through stdin because command lines are visible to other processes.
  operation.child.stdin.on('error', () => {});
  if (onStep) operation.child.stderr.on('data', data => {
    for (const [, step] of String(data).matchAll(/^step:(\w+)/gm)) onStep(step);
  });
  operation.child.stdin.end(JSON.stringify(input ?? null));
  const { stdout } = await operation;
  const result = JSON.parse(stdout);
  if (result.error) throw userError(result.error);
  return result.value;
}

function serialized(callback) {
  const operation = pending.then(callback);
  pending = operation.catch(() => {});
  return operation;
}

// Runs the metrics process while the window is visible and restarts it if it stops.
function createMonitor(window) {
  let child;
  let timer;
  let wanted = false;
  let generation = 0;
  function stop() {
    generation += 1;
    clearTimeout(timer);
    child?.kill();
    child = undefined;
  }
  async function start() {
    stop();
    if (!wanted || window.isDestroyed() || window.isMinimized()) return;
    const current = generation;
    const retry = () => { if (current === generation) timer = setTimeout(start, 5000); };
    const executable = await rubyPath().catch(() => null);
    if (current !== generation) return;
    if (!executable) return retry();
    child = spawn(executable, [backend, 'watch', app.getPath('userData')], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    child.stdin.on('error', () => {});
    child.on('error', retry);
    child.on('exit', retry);
    createInterface({ input: child.stdout }).on('line', line => {
      if (current === generation && !window.isDestroyed()) window.webContents.send('metrics', JSON.parse(line));
    });
  }
  window.on('minimize', stop);
  window.on('restore', start);
  window.on('closed', stop);
  return active => { wanted = active === true; return start(); };
}

let automaticPreparation;

async function prepare({ client, force } = {}) {
  const command = await rubyPath();
  const context = {
    home: app.getPath('home'),
    roaming: app.getPath('appData'),
    local: process.env.LOCALAPPDATA || app.getPath('appData')
  };
  const entry = { command, args: [backend, 'mcp', app.getPath('userData')] };
  await ruby('list');
  return prepareIntegrations(context, entry, client, force === true);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(async () => {
    if (process.platform === 'win32') app.setAppUserModelId('org.rubravps.desktop');
    const window = new BrowserWindow({
      width: 1180, height: 780, minWidth: 820, minHeight: 600,
      backgroundColor: '#2a0a15', autoHideMenuBar: true, show: false,
      // The page draws its own frame; Windows keeps the native window buttons on top of it.
      ...(process.platform === 'win32' && {
        titleBarStyle: 'hidden', titleBarOverlay: { color: '#2a0a15', symbolColor: '#f6e6e4', height: 40 }
      }),
      icon: join(__dirname, '../dist/rubra-icon.png'),
      webPreferences: { preload: join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true }
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    window.webContents.session.setPermissionCheckHandler(() => false);
    handle('launch-ready', async () => {
      if (!window.isVisible()) await new Promise(resolve => window.once('show', resolve));
      return true;
    });
    handle('list', () => ruby('list'));
    const monitor = createMonitor(window);
    handle('watch', async (active) => { await monitor(active); return true; });
    handle('remove', (id) => serialized(() => ruby('remove', id)));
    handle('save', (profile) => serialized(() => ruby('save', profile, step => {
      if (!window.isDestroyed()) window.webContents.send('progress', step);
    })));
    handle('copy', (text) => { clipboard.writeText(String(text)); return true; });
    if (app.isPackaged) {
      automaticPreparation = serialized(() => prepare());
      automaticPreparation.catch(() => {});
    }
    handle('integration-status', () => automaticPreparation ?? {});
    handle('integrate', (options) => serialized(() => prepare(options)));
    window.once('ready-to-show', () => window.show());
    await window.loadFile(page);
  }).catch(error => {
    console.error('Falha ao abrir o Rubra VPS:', error);
    app.exit(1);
  });
  app.on('window-all-closed', () => app.quit());
}
