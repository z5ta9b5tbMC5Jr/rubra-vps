/**
 * Rubra VPS: Installs one version, updates it to another and checks the result.
 * It replaces any installed copy, so it only runs in CI.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createReadStream, existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { basename, join, relative } = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

if (!process.env.CI) throw new Error('This test replaces the installed Rubra VPS. Run it only in CI.');

const [current, next] = process.argv.slice(2);
// The installer compares process paths with this one, so it cannot be a short 8.3 path like tmpdir() in CI.
const target = join(process.env.LOCALAPPDATA, 'Programs', 'Rubra VPS');
const program = join(target, 'Rubra VPS.exe');
const setup = readdirSync(current).find(name => /^Rubra-VPS-Setup-.*\.exe$/.test(name));

async function until(description, attempt, seconds = 180) {
  const limit = Date.now() + seconds * 1000;
  while (Date.now() < limit) {
    const value = await Promise.resolve().then(attempt).catch(() => null);
    if (value) {
      console.log('Done: ' + description);
      return value;
    }
    await sleep(1000);
  }
  throw new Error('Timed out: ' + description);
}

const powershell = command => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8', timeout: 60000 }).trim();
const installed = () => existsSync(program) ? powershell(`(Get-Item '${program}').VersionInfo.ProductVersion`) : '';

async function evaluate(expression) {
  const pages = await (await fetch('http://127.0.0.1:9333/json')).json();
  const socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const answer = new Promise(resolve => { socket.onmessage = message => resolve(JSON.parse(message.data)); });
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
  const { result } = await answer;
  socket.close();
  return result.result.value;
}

(async () => {
  execFileSync(join(current, setup), ['/S', '/D=' + target], { windowsVerbatimArguments: true });
  await until('installation', () => existsSync(program));
  const before = installed();

  const server = createServer((request, response) => {
    const file = join(next, basename(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
    console.log(request.method, request.url);
    if (!existsSync(file)) return response.writeHead(404).end();
    createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  writeFileSync(join(target, 'resources', 'app-update.yml'),
    `provider: generic\nurl: http://127.0.0.1:${server.address().port}\nupdaterCacheDirName: rubra-vps-updater\n`);

  // An assistant keeps the bundled Ruby open while the installer replaces it.
  const ruby = join(target, 'resources', 'ruby-runtime', 'bin', 'ruby.exe');
  const backend = join(target, 'resources', 'rubra-backend', 'backend.rb');
  const data = mkdtempSync(join(tmpdir(), 'rubra-data-'));
  const assistant = spawn(ruby, [backend, 'mcp', data], { stdio: ['pipe', 'pipe', 'inherit'] });
  const ping = () => new Promise(resolve => {
    assistant.stdout.once('data', data => resolve(JSON.parse(data).result));
    assistant.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"listar_vps"}}\n');
  });
  assert.equal((await ping()).content[0].text, '[]');
  assistant.stdin.on('error', () => {});

  spawn(program, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }).unref();
  await until('update offer', () => evaluate('!!document.querySelector(".update button:not(:disabled)")'));
  await evaluate('document.querySelector(".update button").click()');
  // The assistant above runs from the install folder, so Rubra warns first and waits for a second click.
  await until('warning', () => evaluate('/perder a conexão|lose the connection/.test(document.querySelector(".update").textContent)'));
  await evaluate('document.querySelector(".update button").click()');
  await until('new version', () => installed().startsWith('99.0.0'));
  await until('application restart', () => Number(powershell(`@(Get-Process | Where-Object Path -eq '${program}').Count`)) > 0);
  assert.notEqual(installed(), before);

  const closed = assistant.exitCode !== null || assistant.signalCode !== null;
  console.log('Assistant process ' + (closed ? 'was closed' : 'survived'));
  if (!closed) assert.equal((await Promise.race([ping(), sleep(10000)]))?.content[0].text, '[]');

  const unpacked = join(next, 'win-unpacked');
  const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
  const files = readdirSync(unpacked, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
    .map(entry => relative(unpacked, join(entry.parentPath, entry.name)));
  assert.ok(files.length > 500);
  assert.deepEqual(files.filter(file => !existsSync(join(target, file)) || digest(join(target, file)) !== digest(join(unpacked, file))), []);
  assert.deepEqual(JSON.parse(execFileSync(ruby, [backend, 'list', data], { input: 'null', encoding: 'utf8', timeout: 60000 })), { value: [] });
  console.log(`Updated from ${before} to ${installed()}`);
  process.exit(0);
})().catch(error => {
  console.error(error, installed());
  console.error(powershell("Get-CimInstance Win32_Process | Where-Object Path -match 'rubra|ruby|setup' | Format-List ProcessId, Path, CommandLine"));
  process.exit(1);
});
