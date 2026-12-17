/**
 * Rubra VPS: Disposable SSH server used by the backend tests.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
// Disposable SSH server on localhost. Commands run in a real `sh` with HOME set to a temporary folder.
const { Server, utils } = require('ssh2');
const { spawn } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const [home, sh = 'sh', port = '0'] = process.argv.slice(2);
const PASSWORD = 'senha ção$1\'"';

function authorized(key) {
  try {
    return readFileSync(join(home, '.ssh', 'authorized_keys'), 'utf8').split('\n').filter(Boolean)
      .map(line => utils.parseKey(line)).some(entry => entry.getPublicSSH?.().equals(key.data) && entry);
  } catch {
    return false;
  }
}

// ssh2 occasionally generates a key that it cannot parse back.
let hostKey;
do hostKey = utils.generateKeyPairSync('ed25519').private; while (utils.parseKey(hostKey) instanceof Error);

const server = new Server({ hostKeys: [hostKey] }, client => {
  client.on('error', () => {});
  client.on('authentication', context => {
    if (context.username !== 'root' && context.username !== 'operador') return context.reject();
    if (context.method === 'password' && context.password === PASSWORD) return context.accept();
    if (context.method === 'publickey' && authorized(context.key)) {
      if (!context.signature) return context.accept();
      const entry = utils.parseKey(`${context.key.algo} ${context.key.data.toString('base64')}`);
      if (entry.verify(context.blob, context.signature, context.hashAlgo) === true) return context.accept();
    }
    return context.reject(['password', 'publickey']);
  });
  client.on('ready', () => client.on('session', accept => {
    const session = accept();
    const start = (stream, args, size = '') => {
      const child = spawn(sh, args, { env: { ...process.env, HOME: home, TAMANHO: size }, windowsHide: true });
      stream.pipe(child.stdin);
      child.stdin.on('error', () => {});
      child.stdout.on('data', data => stream.write(data));
      child.stderr.on('data', data => stream.stderr.write(data));
      child.on('close', code => { stream.exit(code ?? 1); stream.end(); });
    };
    let size;
    session.on('exec', (acceptExec, _reject, info) => start(acceptExec(), ['-c', info.command]));
    // There is no real terminal here: the shell reads lines from a pipe and knows only the initial size.
    session.on('pty', (acceptPty, _reject, info) => { size = `${info.cols}x${info.rows}`; acceptPty?.(); });
    session.on('window-change', (acceptChange, _reject, info) => {
      writeFileSync(join(home, 'tamanho'), `${info.cols}x${info.rows}`);
      acceptChange?.();
    });
    session.on('shell', acceptShell => start(acceptShell(), [], size));
  }));
});
server.listen(Number(port), '127.0.0.1', () => console.log(server.address().port));
