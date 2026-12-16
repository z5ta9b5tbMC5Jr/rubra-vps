/**
 * Rubra VPS: MCP registration tests, using temporary assistant folders.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const assert = require('node:assert/strict');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { beforeEach, afterEach, test } = require('node:test');
const { parse } = require('smol-toml');
const { prepareIntegrations } = require('../electron/integrations.cjs');

const options = { skip: process.platform !== 'win32' && 'Assistant folders are specific to Windows' };
const entry = { command: 'C:\\Rubra\\ruby.exe', args: ['C:\\Rubra\\backend.rb', 'mcp', 'C:\\dados'] };
const old = { command: 'C:/Ruby40-x64/bin/ruby.exe', args: ['C:\\projeto em produção\\ruby\\backend.rb', 'mcp', 'C:\\dados'] };
const environment = { ...process.env };
let root, context, desktop, codex;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'rubra-'));
  context = { home: join(root, 'home'), roaming: join(root, 'roaming'), local: join(root, 'local') };
  mkdirSync(join(context.roaming, 'Claude'), { recursive: true });
  mkdirSync(join(context.local, 'Packages', 'OpenAI.Codex_2p2nqsd0c76g0'), { recursive: true });
  mkdirSync(join(context.home, '.codex'), { recursive: true });
  desktop = join(context.roaming, 'Claude', 'claude_desktop_config.json');
  codex = join(context.home, '.codex', 'config.toml');
  process.env.PATH = '';
  delete process.env.CODEX_HOME;
});
afterEach(() => {
  Object.assign(process.env, environment);
  rmSync(root, { recursive: true, force: true });
});

const json = () => JSON.parse(readFileSync(desktop, 'utf8'));
const run = (client, force) => prepareIntegrations(context, entry, client, force).then(result => result[client]);

test('updates an entry left by another copy of Rubra', options, async () => {
  writeFileSync(desktop, JSON.stringify({ theme: 'dark', mcpServers: { outro: { command: 'x' }, 'rubra-vps': old } }));
  assert.equal(await run('desktop'), 'registered');
  assert.deepEqual(json(), { theme: 'dark', mcpServers: { outro: { command: 'x' }, 'rubra-vps': entry } });
  assert.equal(await run('desktop'), 'ready');
});

test('replaces a foreign or customized entry only on request', options, async () => {
  for (const other of [{ command: 'node', args: ['server.js'] }, { ...old, env: { A: '1' } }, { ...old, cwd: 'C:\\' }]) {
    writeFileSync(desktop, JSON.stringify({ mcpServers: { 'rubra-vps': other } }));
    assert.equal(await run('desktop'), 'conflict');
    assert.deepEqual(json().mcpServers['rubra-vps'], other);
    assert.equal(await run('desktop', true), 'registered');
    assert.deepEqual(json().mcpServers['rubra-vps'], entry);
  }
});

test('updates the Codex file and keeps everything else', options, async () => {
  writeFileSync(codex, `# comentário\nmodel = "x"\n\n[mcp_servers.outro]\ncommand = "y"\n\n[mcp_servers.rubra-vps]\ncommand = "${old.command}"\nargs = ['${old.args[0]}', "mcp", 'C:\\dados']\n\n[desktop]\nmode = "a"\n`);
  assert.equal(await run('codex'), 'registered');
  const text = readFileSync(codex, 'utf8');
  assert.match(text, /^# comentário\n/);
  assert.deepEqual(JSON.parse(JSON.stringify(parse(text))), { model: 'x', mcp_servers: { outro: { command: 'y' }, 'rubra-vps': entry }, desktop: { mode: 'a' } });
});

test('respects an entry disabled by the user', options, async () => {
  writeFileSync(codex, `[mcp_servers.rubra-vps]\ncommand = '${entry.command}'\nargs = ['${entry.args.join("', '")}']\nenabled = false\n`);
  assert.equal(await run('codex'), 'disabled');
  assert.equal(parse(readFileSync(codex, 'utf8')).mcp_servers['rubra-vps'].enabled, false);
});
