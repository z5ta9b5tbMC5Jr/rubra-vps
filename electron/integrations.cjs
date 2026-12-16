/**
 * Rubra VPS: Finds Codex, Claude Code and Claude Desktop and registers the MCP server in them.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const { execFile } = require('node:child_process');
const { isDeepStrictEqual, promisify } = require('node:util');
const { basename, delimiter, dirname, isAbsolute, join, resolve } = require('node:path');
const { stat, readFile, writeFile, mkdir, rename, unlink } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');

const exec = promisify(execFile);
const WINDOWS = process.platform === 'win32';
const SERVER = 'rubra-vps';
const CLIENTS = ['codex', 'claude', 'desktop'];

async function exists(path, directory = false) {
  if (!path) return false;
  const info = await stat(path).catch(error => {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  });
  return directory ? info?.isDirectory() : info?.isFile();
}

async function readOptional(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function firstExisting(paths) {
  for (const path of paths) {
    if (await exists(path)) return path;
  }
  return null;
}

function executablePaths(home, local) {
  return [...new Set([
    ...(process.env.PATH || '').split(delimiter).map(path => path.replace(/^"|"$/g, '')),
    join(home, '.local', 'bin'),
    join(local, 'Programs', 'OpenAI', 'Codex', 'bin'),
    join(home, '.npm-global', 'bin')
  ].filter(isAbsolute))];
}

async function cli(name, home, roaming, local) {
  const directories = executablePaths(home, local);
  const executable = await firstExisting(directories.map(directory => join(directory, name + (WINDOWS ? '.exe' : ''))));
  if (executable) return { executable, args: [] };
  if (!WINDOWS) return null;

  // npm shims are batch files on Windows. Invoke the installed JS entry point directly.
  const modules = [...directories, join(roaming, 'npm')];
  const npmEntry = name === 'codex'
    ? ['@openai', 'codex', 'bin', 'codex.js']
    : ['@anthropic-ai', 'claude-code', 'cli.js'];
  const entry = await firstExisting(modules.map(directory => join(directory, 'node_modules', ...npmEntry)));
  if (!entry) return null;
  const node = await firstExisting(directories.map(directory => join(directory, 'node.exe')));
  return node ? { executable: node, args: [entry] } : null;
}

async function claudeDesktop(home, roaming, local) {
  const filename = 'claude_desktop_config.json';
  if (process.platform === 'darwin') {
    const installed = await exists('/Applications/Claude.app', true) ||
      await exists(join(home, 'Applications', 'Claude.app'), true);
    return installed ? join(roaming, 'Claude', filename) : null;
  }
  if (!WINDOWS) return null;

  const legacy = join(roaming, 'Claude', filename);
  const families = ['Claude_pzs8sxrjxfjjc', 'AnthropicPBC.Claude_fnn82j28hfe8t'];
  for (const family of families) {
    const current = join(local, 'Claude-Data', family.toLowerCase());
    const packageDirectory = join(local, 'Packages', family);
    const redirected = join(packageDirectory, 'LocalCache', 'Roaming', 'Claude');
    if (await exists(current, true)) return join(current, filename);
    if (await exists(redirected, true)) return join(redirected, filename);
    if (await exists(packageDirectory, true)) return join(redirected, filename);
  }
  const installed = await firstExisting([
    join(local, 'AnthropicClaude', 'Claude.exe'),
    join(local, 'Programs', 'Claude', 'Claude.exe')
  ]);
  return installed || await exists(legacy) ? legacy : null;
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function jsonConfig(raw, section) {
  const config = raw === undefined ? {} : JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!object(config) || (section in config && !object(config[section]))) throw new Error('Invalid configuration');
  return config;
}

async function writeConfig(path, original, next) {
  await mkdir(dirname(path), { recursive: true });
  const suffix = '.rubra-' + randomUUID();
  const temporary = path + suffix + '.tmp';
  try {
    await writeFile(temporary, next, { mode: 0o600, flag: 'wx' });
    if (await readOptional(path) !== original) throw new Error('Configuration changed concurrently');
    if (original !== undefined) await writeFile(path + suffix + '.bak', original, { flag: 'wx', mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

function matches(config, entry) {
  return config?.command === entry.command && JSON.stringify(config.args) === JSON.stringify(entry.args);
}

// Another copy of Rubra wrote this entry, for example one run from source or installed in another folder.
function stale(config) {
  const { command, args, type, env, ...custom } = object(config) ? config : {};
  const file = path => typeof path === 'string' ? basename(path.replaceAll('\\', '/')).toLowerCase() : '';
  return ['ruby', 'ruby.exe'].includes(file(command)) && Array.isArray(args) && args.length === 3 &&
    file(args[0]) === 'backend.rb' && args[1] === 'mcp' &&
    Object.keys(env ?? {}).length === 0 && Object.keys(custom).length === 0;
}

// Returns the final state, or null when the entry must be written.
function inspect(servers, entry, force, disabled = false) {
  if (!Object.hasOwn(servers ?? {}, SERVER)) return null;
  const current = servers[SERVER];
  if (matches(current, entry)) return disabled || current.enabled === false ? 'disabled' : 'ready';
  return force || stale(current) ? null : 'conflict';
}

function replaceToml(original, entry, { parse, stringify }) {
  const lines = original.split('\n');
  const kept = [];
  let skipping = false;
  for (const line of lines) {
    if (/^\s*\[/.test(line)) skipping = /^\s*\[\s*mcp_servers\s*\.\s*["']?rubra-vps["']?\s*[.\]]/.test(line);
    if (!skipping) kept.push(line);
  }
  const next = kept.join('\n').trimEnd() + '\n\n' + stringify({ mcp_servers: { [SERVER]: entry } });
  const rest = text => {
    const config = parse(text);
    if (config.mcp_servers) delete config.mcp_servers[SERVER];
    if (!Object.keys(config.mcp_servers ?? {}).length) delete config.mcp_servers;
    return config;
  };
  // Never write a file in which anything besides this entry changed.
  if (!matches(parse(next).mcp_servers?.[SERVER], entry) || !isDeepStrictEqual(rest(original), rest(next))) {
    throw new Error('Invalid MCP configuration');
  }
  return next;
}

async function configure(client, context, entry, force) {
  const { home, roaming, local } = context;
  if (client === 'desktop') {
    const path = await claudeDesktop(home, roaming, local);
    if (!path) return 'missing';
    const original = await readOptional(path);
    const config = jsonConfig(original, 'mcpServers');
    const state = inspect(config.mcpServers, entry, force);
    if (state) return state;
    config.mcpServers = { ...config.mcpServers, [SERVER]: entry };
    await writeConfig(path, original, JSON.stringify(config, null, 2) + '\n');
    return 'registered';
  }

  const command = await cli(client, home, roaming, local);
  const codexDesktop = client === 'codex' && WINDOWS &&
    await exists(join(local, 'Packages', 'OpenAI.Codex_2p2nqsd0c76g0'), true);
  if (!command && !codexDesktop) return 'missing';
  const run = (args) => exec(command.executable, [...command.args, ...args], {
    cwd: home, windowsHide: true, timeout: 12000, maxBuffer: 65536
  });
  if (command) await run(['--version']);

  if (client === 'claude') {
    const directory = resolve(home, process.env.CLAUDE_CONFIG_DIR || '.');
    const config = jsonConfig(await readOptional(join(directory, '.claude.json')), 'mcpServers');
    const disabled = Array.isArray(config.disabledMcpServers) && config.disabledMcpServers.includes(SERVER);
    const state = inspect(config.mcpServers, entry, force, disabled);
    if (state) return state;
    if (Object.hasOwn(config.mcpServers ?? {}, SERVER)) await run(['mcp', 'remove', '--scope', 'user', SERVER]);
    await run(['mcp', 'add', '--scope', 'user', '--transport', 'stdio', SERVER, '--', entry.command, ...entry.args]);
    const updated = jsonConfig(await readOptional(join(directory, '.claude.json')), 'mcpServers');
    if (!matches(updated.mcpServers?.[SERVER], entry)) throw new Error('MCP registration could not be verified');
    return 'registered';
  }

  const { parse, stringify } = require('smol-toml');
  const path = join(resolve(home, process.env.CODEX_HOME || '.codex'), 'config.toml');
  const original = await readOptional(path);
  const config = parse(original ?? '');
  if ('mcp_servers' in config && !object(config.mcp_servers)) return 'conflict';
  const state = inspect(config.mcp_servers, entry, force);
  if (state) return state;
  if (command) {
    await run(['mcp', 'add', SERVER, '--', entry.command, ...entry.args]);
  } else {
    await writeConfig(path, original, replaceToml(original ?? '', entry, { parse, stringify }));
  }
  const updated = parse(await readFile(path, 'utf8'));
  if (!matches(updated.mcp_servers?.[SERVER], entry)) throw new Error('MCP registration could not be verified');
  return 'registered';
}

async function prepareIntegrations(context, entry, client, force = false) {
  const clients = client === undefined ? CLIENTS : CLIENTS.filter(id => id === client);
  const results = await Promise.all(clients.map(async id => {
    try {
      return [id, await configure(id, context, entry, force)];
    } catch {
      return [id, 'error'];
    }
  }));
  return Object.fromEntries(results);
}

module.exports = { prepareIntegrations };
