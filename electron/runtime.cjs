/**
 * Rubra VPS: Keeps a copy of Ruby and the backend per version for the assistants, outside the install folder.
 *
 * Updating replaces the install folder and closes what runs from it. Assistants keep a single MCP process
 * open and do not start it again, so they run a copy the installer never touches. A connection that is open
 * keeps the old version until the assistant is reopened.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const { execFile } = require('node:child_process');
const { cp, open, readdir, rename, rm, stat, writeFile } = require('node:fs/promises');
const { join, resolve, sep } = require('node:path');
const { promisify } = require('node:util');

const run = promisify(execFile);
const MARK = '.rubra-completo';
const PARTS = ['ruby-runtime', 'rubra-backend'];

const exists = path => stat(path).then(() => true, () => false);

// Returns the copy for this version, making it when missing; older copies are removed if nothing runs them.
async function stableRuntime(resources, base, version) {
  const name = version.replace(/[^\w.-]/g, '_');
  const target = join(base, name);
  if (!await exists(join(target, MARK))) {
    const temporary = join(base, `${name}.parcial-${process.pid}`);
    await rm(temporary, { recursive: true, force: true });
    for (const part of PARTS) await cp(join(resources, part), join(temporary, part), { recursive: true });
    await writeFile(join(temporary, MARK), version);
    await rm(target, { recursive: true, force: true });
    await rename(temporary, target);
  }
  await prune(base, name);
  return { ruby: join(target, 'ruby-runtime', 'bin', 'ruby.exe'), backend: join(target, 'rubra-backend', 'backend.rb') };
}

// Windows refuses to open a running program for writing, so a copy an assistant still runs is kept.
async function running(folder) {
  const file = await open(join(folder, 'ruby-runtime', 'bin', 'ruby.exe'), 'r+').catch(error => error);
  if (!(file instanceof Error)) { await file.close(); return false; }
  return file.code !== 'ENOENT';
}

async function prune(base, keep) {
  for (const entry of await readdir(base, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() || entry.name === keep) continue;
    const old = join(base, entry.name);
    if (await running(old)) continue;
    const doomed = entry.name.includes('.removendo-') ? old : `${old}.removendo-${process.pid}`;
    if (doomed !== old && await rename(old, doomed).then(() => false, () => true)) continue;
    await rm(doomed, { recursive: true, force: true }).catch(() => {});
  }
}

// Counts Ruby processes run from the install folder that this app did not start: assistants the update closes.
async function exposedAssistants(resources) {
  if (process.platform !== 'win32') return 0;
  // Folder names may have accents, which the console's default code page would garble.
  const script = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter \"Name='ruby.exe'\" | " +
    "ForEach-Object { \"$($_.ParentProcessId)`t$($_.ExecutablePath)\" }";
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { timeout: 15000, windowsHide: true }).catch(() => ({ stdout: '' }));
  const folder = resolve(resources).toLowerCase() + sep;
  return stdout.split(/\r?\n/).filter(line => {
    const [parent, path = ''] = line.split('\t');
    return path.toLowerCase().startsWith(folder) && Number(parent) !== process.pid;
  }).length;
}

module.exports = { stableRuntime, exposedAssistants };
