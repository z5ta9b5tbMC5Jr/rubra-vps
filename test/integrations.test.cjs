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
  process.env.ProgramFiles = join(root, 'programs');
  for (const name of ['CODEX_HOME', 'COPILOT_HOME', 'GEMINI_CLI_HOME']) delete process.env[name];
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

function install(...path) {
  mkdirSync(join(root, ...path.slice(0, -1)), { recursive: true });
  writeFileSync(join(root, ...path), '');
}

test('registers in Cursor, VS Code and Gemini CLI only when installed', options, async () => {
  for (const client of ['cursor', 'vscode', 'gemini']) assert.equal(await run(client), 'missing');
  install('local', 'Programs', 'cursor', 'Cursor.exe');
  install('programs', 'Microsoft VS Code', 'Code.exe');
  install('roaming', 'npm', 'gemini.cmd');
  const files = {
    cursor: [['.cursor', 'mcp.json'], entry],
    vscode: [['.copilot', 'mcp-config.json'], { type: 'stdio', ...entry, tools: ['*'] }],
    gemini: [['.gemini', 'settings.json'], entry]
  };
  for (const [client, [path, server]] of Object.entries(files)) {
    assert.equal(await run(client), 'registered');
    assert.deepEqual(JSON.parse(readFileSync(join(context.home, ...path), 'utf8')), { mcpServers: { 'rubra-vps': server } });
    assert.equal(await run(client), 'ready');
  }
});

test('finds programs installed elsewhere through PATH', options, async () => {
  install('outro', 'Code.exe');
  process.env.PATH = join(root, 'outro', 'bin');
  assert.equal(await run('vscode'), 'registered');
  assert.equal(await run('cursor'), 'missing');
});

test('keeps comments and other servers, and leaves broken files alone', options, async () => {
  install('local', 'Programs', 'cursor', 'Cursor.exe');
  mkdirSync(join(context.home, '.cursor'));
  const path = join(context.home, '.cursor', 'mcp.json');
  writeFileSync(path, '{\n  // meu servidor\n  "mcpServers": {\n    "outro": { "command": "x" }, // fica\n  },\n}\n');
  assert.equal(await run('cursor'), 'registered');
  const text = readFileSync(path, 'utf8');
  assert.ok(text.includes('// meu servidor') && text.includes('// fica') && /"outro": \{\s*"command": "x"\s*\}/.test(text));
  assert.equal(await run('cursor'), 'ready');
  writeFileSync(path, '{ "mcpServers": ');
  assert.equal(await run('cursor'), 'error');
  assert.equal(readFileSync(path, 'utf8'), '{ "mcpServers": ');
});

test('registers in OpenCode with its own format', options, async () => {
  assert.equal(await run('opencode'), 'missing');
  install('roaming', 'npm', 'opencode.cmd');
  const directory = join(context.home, '.config', 'opencode');
  const path = join(directory, 'opencode.jsonc');
  mkdirSync(directory, { recursive: true });
  const command = [old.command, ...old.args];
  writeFileSync(path, `{\n  // tema\n  "theme": "x",\n  "mcp": { "servers": { "outro": { "type": "remote", "url": "https://a" }, "rubra-vps": ${JSON.stringify({ type: 'local', command })} } },\n}\n`);
  assert.equal(await run('opencode'), 'registered');
  const text = readFileSync(path, 'utf8');
  assert.ok(text.includes('// tema'));
  const { parse: parseJsonc } = require('jsonc-parser');
  assert.deepEqual(parseJsonc(text).mcp.servers, { outro: { type: 'remote', url: 'https://a' }, 'rubra-vps': { type: 'local', command: [entry.command, ...entry.args] } });
  assert.equal(await run('opencode'), 'ready');
  writeFileSync(path, JSON.stringify({ mcp: { servers: { 'rubra-vps': { type: 'local', command: [entry.command, ...entry.args], disabled: true } } } }));
  assert.equal(await run('opencode'), 'disabled');
  writeFileSync(path, JSON.stringify({ mcp: { servers: { 'rubra-vps': { type: 'local', command: ['node', 'x.js'] } } } }));
  assert.equal(await run('opencode'), 'conflict');
  assert.equal(await run('opencode', true), 'registered');
  writeFileSync(path, JSON.stringify({ mcp: { servers: [] } }));
  assert.equal(await run('opencode'), 'error');
});

test('reports servers disabled in VS Code and Gemini CLI', options, async () => {
  install('programs', 'Microsoft VS Code', 'Code.exe');
  install('roaming', 'npm', 'gemini.cmd');
  await run('vscode');
  await run('gemini');
  writeFileSync(join(context.home, '.copilot', 'settings.json'), '{"disabledMcpServers":["rubra-vps"]}');
  writeFileSync(join(context.home, '.gemini', 'mcp-server-enablement.json'), '{"rubra-vps":{"enabled":false}}');
  assert.equal(await run('vscode'), 'disabled');
  assert.equal(await run('gemini'), 'disabled');
});
