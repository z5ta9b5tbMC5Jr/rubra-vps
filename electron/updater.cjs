/**
 * Rubra VPS: Downloads new versions from GitHub Releases and installs them on request.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const INTERVAL = 6 * 60 * 60 * 1000;

// Installing replaces files and may close the MCP processes that assistants are using, so it waits for the user.
function createUpdater(app, notify) {
  let state = null;
  if (!app.isPackaged) return { status: () => state, install: () => {} };
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('update-downloaded', ({ version }) => {
    state = { version };
    notify(state);
  });
  // Being offline is normal; the next check tries again.
  autoUpdater.on('error', error => console.error('Atualização:', error.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, INTERVAL).unref();
  return {
    status: () => state,
    install: () => { if (state) autoUpdater.quitAndInstall(true, true); }
  };
}

module.exports = { createUpdater };
