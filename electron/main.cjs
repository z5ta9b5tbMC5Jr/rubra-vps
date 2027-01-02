/**
 * Rubra VPS: Electron main process: window, IPC and the bridge to the Ruby backend.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const { app, BrowserWindow, clipboard, dialog, ipcMain, Notification, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { pathToFileURL } = require('node:url');
const { prepareIntegrations } = require('./integrations.cjs');
const { createUpdater } = require('./updater.cjs');
const { exposedAssistants, stableRuntime } = require('./runtime.cjs');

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

async function ruby(action, input, onStep, { timeout = 90000, maxBuffer = 1048576 } = {}) {
  const operation = run(await rubyPath(), [backend, action, app.getPath('userData')],
    { timeout, maxBuffer, windowsHide: true });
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

// Starts a backend action that prints one JSON value per line. Closing its stdin ends it.
function open(executable, action, input, deliver) {
  const child = spawn(executable, [backend, action, app.getPath('userData')], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  child.stdin.on('error', () => {});
  if (input) child.stdin.write(JSON.stringify(input) + '\n');
  createInterface({ input: child.stdout }).on('line', line => deliver(JSON.parse(line)));
  return child;
}

// Keeps a backend action running and restarts it if it stops.
function createStream(action, deliver) {
  let child;
  let timer;
  let generation = 0;
  function stop() {
    generation += 1;
    clearTimeout(timer);
    child?.kill();
    child = undefined;
  }
  async function start(input) {
    stop();
    const current = generation;
    const retry = () => { if (current === generation) timer = setTimeout(start, 5000, input); };
    const executable = await rubyPath().catch(() => null);
    if (current !== generation) return;
    if (!executable) return retry();
    child = open(executable, action, input, value => { if (current === generation) deliver(value); });
    child.on('error', retry);
    child.on('exit', retry);
  }
  return { start, stop };
}

// Reads the machines only while the window is visible. Receives what to follow, or nothing to stop.
function createMonitor(window, action, deliver) {
  const stream = createStream(action, deliver);
  let wanted;
  const update = () => wanted && !window.isDestroyed() && !window.isMinimized() ? stream.start(wanted) : stream.stop();
  window.on('minimize', stream.stop);
  window.on('restore', update);
  window.on('closed', stream.stop);
  return async input => { wanted = input; await update(); return true; };
}

// One interactive shell per machine, kept until it ends or the window closes.
function createTerminals(window, deliver) {
  const children = new Map();
  const close = id => { children.get(id)?.kill(); children.delete(id); };
  window.on('closed', () => [...children.keys()].forEach(close));
  return {
    close,
    async open({ id, cols, rows }) {
      const executable = await rubyPath();
      close(id);
      const child = open(executable, 'terminal', { id, cols, rows }, value => { if (children.get(id) === child) deliver(value); });
      children.set(id, child);
      const ended = () => {
        if (children.get(id) !== child) return;
        children.delete(id);
        deliver({ id, closed: true });
      };
      child.on('error', ended);
      // Unlike "exit", "close" waits for the remaining output.
      child.on('close', ended);
    },
    send({ id, ...message }) {
      children.get(id)?.stdin.write(JSON.stringify(message) + '\n');
    }
  };
}

function reveal(window) {
  if (window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.focus();
}

// Calls the user back when a request arrives while they are in another program.
function callAttention(window, { title, body }) {
  if (window.isFocused()) return;
  window.flashFrame(true);
  // From source, Windows notifications would add an "Electron" shortcut to the Start menu.
  if (!app.isPackaged || !Notification.isSupported()) return;
  const notification = new Notification({ title: String(title), body: String(body) });
  notification.on('click', () => reveal(window));
  notification.show();
}

let automaticPreparation;

async function prepare({ client, force } = {}) {
  const command = await rubyPath();
  const context = {
    home: app.getPath('home'),
    roaming: app.getPath('appData'),
    local: process.env.LOCALAPPDATA || app.getPath('appData')
  };
  // Installed, assistants run a copy per version that survives updates; from source, the files themselves.
  const stable = app.isPackaged
    ? await stableRuntime(process.resourcesPath, join(context.local, 'rubra-vps', 'runtime'), app.getVersion())
    : { ruby: command, backend };
  const entry = { command: stable.ruby, args: [stable.backend, 'mcp', app.getPath('userData')] };
  await ruby('list');
  return prepareIntegrations(context, entry, client, force === true);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) reveal(window);
  });
  app.whenReady().then(async () => {
    // Windows takes the taskbar icon from the shortcut with this ID. Running from source needs another one,
    // or the installed app would appear with Electron's name and icon.
    if (process.platform === 'win32') app.setAppUserModelId('org.rubravps.desktop' + (app.isPackaged ? '' : '.development'));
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
    const send = (channel, value) => { if (!window.isDestroyed()) window.webContents.send(channel, value); };
    const monitor = createMonitor(window, 'watch', value => send('metrics', value));
    const overview = createMonitor(window, 'overview', value => send('overview', value));
    const logs = createMonitor(window, 'logs', value => send('logs', value));
    const terminals = createTerminals(window, value => send('terminal', value));
    // Stays on while minimized: assistants may only ask for approval while the app is open.
    const inbox = createStream('inbox', value => send('events', value));
    window.on('closed', inbox.stop);
    window.on('focus', () => window.flashFrame(false));
    handle('follow-events', async () => { await inbox.start(); return true; });
    handle('decide', (answer) => ruby('decide', answer));
    handle('clear-history', () => ruby('clear-history'));
    handle('undo', (id) => ruby('undo', { id: String(id) }));
    handle('attention', (message) => { callAttention(window, message); return true; });
    const updater = createUpdater(app, value => send('update', value));
    handle('update-status', () => updater.status());
    // Assistants still running from the install folder lose their connection, so the user confirms first.
    handle('install-update', async (options) => {
      if (options?.confirmed !== true && app.isPackaged) {
        const exposed = await exposedAssistants(process.resourcesPath);
        if (exposed > 0) return { exposed };
      }
      updater.install();
      return true;
    });
    handle('watch', (active) => monitor(active ? {} : null));
    handle('overview', (id) => overview(id ? { id } : null));
    handle('logs', (target) => logs(target));
    handle('restart', (target) => ruby('restart', target));
    // The backend stops the command at 600 seconds; this only covers the connection around it.
    handle('run-command', (input) => ruby('run-command', input, null, { timeout: 660000, maxBuffer: 4194304 }));
    handle('terminal-open', async (target) => { await terminals.open(target); return true; });
    handle('terminal-send', (message) => { terminals.send(message); return true; });
    handle('terminal-close', (id) => { terminals.close(id); return true; });
    handle('visit', async ({ hostname, secure }) => {
      // Host names come from the VPS, so nothing but a web address may reach the system.
      if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(hostname)) throw userError('Endereço inválido.');
      await shell.openExternal(`${secure ? 'https' : 'http'}://${hostname}/`);
      return true;
    });
    // Watches every machine while the app is open, minimized included, and warns about problems.
    const alerts = createStream('alerts', value => send('alerts', value));
    window.on('closed', alerts.stop);
    handle('alerts', async (enabled) => { if (enabled) await alerts.start(); else alerts.stop(); return true; });
    // Local paths only come from the system dialogs, never from the page.
    const files = (input, limits) => ruby('files', input, null, { timeout: 660000, maxBuffer: 16777216, ...limits });
    handle('files', (input) => {
      if (!['list', 'read', 'write', 'create', 'rename', 'delete'].includes(input?.operation)) throw userError('Operação desconhecida.');
      return files(input);
    });
    handle('files-download', async ({ id, path, name, folder }) => {
      const { canceled, filePath } = await dialog.showSaveDialog(window, {
        defaultPath: join(app.getPath('downloads'), String(name).replace(/[\\/:*?"<>|]/g, '_') + (folder ? '.tar.gz' : ''))
      });
      return canceled || !filePath ? null : files({ id, operation: 'download', path, target: filePath });
    });
    handle('files-upload', async ({ id, path, folders }) => {
      const { canceled, filePaths } = await dialog.showOpenDialog(window, {
        properties: [folders ? 'openDirectory' : 'openFile', 'multiSelections']
      });
      return canceled || !filePaths.length ? null : files({ id, operation: 'upload', path, sources: filePaths });
    });
    handle('security', (id) => ruby('security', { id }));
    handle('password-login', (input) => ruby('password-login', input, null, { timeout: 120000 }));
    handle('remove', (id) => serialized(() => ruby('remove', id)));
    handle('save', (profile) => serialized(() => ruby('save', profile, step => send('progress', step))));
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
