/**
 * Rubra VPS: Tests for the per-version copy of Ruby and the backend used by the assistants.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, mkdir, readdir, readFile, rm, writeFile, copyFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { stableRuntime } = require('../electron/runtime.cjs');

async function resources(root, content) {
  await mkdir(join(root, 'ruby-runtime', 'bin'), { recursive: true });
  await mkdir(join(root, 'rubra-backend'), { recursive: true });
  await writeFile(join(root, 'ruby-runtime', 'bin', 'ruby.exe'), 'ruby');
  await writeFile(join(root, 'rubra-backend', 'backend.rb'), content);
}

test('copies each version once, outside the install folder, and removes old copies', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rubra-runtime-'));
  try {
    const install = join(root, 'install');
    const base = join(root, 'runtime');
    await resources(install, 'v1');
    const first = await stableRuntime(install, base, '0.9.1');
    assert.equal(first.backend, join(base, '0.9.1', 'rubra-backend', 'backend.rb'));
    assert.equal(first.ruby, join(base, '0.9.1', 'ruby-runtime', 'bin', 'ruby.exe'));
    assert.equal(await readFile(first.backend, 'utf8'), 'v1');

    // The installer replaces its own folder; the copy stays as it was.
    await resources(install, 'v2');
    await stableRuntime(install, base, '0.9.1');
    assert.equal(await readFile(first.backend, 'utf8'), 'v1');

    const second = await stableRuntime(install, base, '0.9.2');
    assert.equal(await readFile(second.backend, 'utf8'), 'v2');
    assert.deepEqual(await readdir(base), ['0.9.2']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('an unfinished copy is made again', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rubra-runtime-'));
  try {
    const install = join(root, 'install');
    const base = join(root, 'runtime');
    await resources(install, 'whole');
    await mkdir(join(base, '0.9.1', 'rubra-backend'), { recursive: true });
    await writeFile(join(base, '0.9.1', 'rubra-backend', 'backend.rb'), 'half');
    const copy = await stableRuntime(install, base, '0.9.1');
    assert.equal(await readFile(copy.backend, 'utf8'), 'whole');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a copy still running is kept', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rubra-runtime-'));
  let child;
  try {
    const install = join(root, 'install');
    const base = join(root, 'runtime');
    await resources(install, 'old');
    const old = await stableRuntime(install, base, '0.9.1');
    // A real program stands in for an assistant's Ruby process.
    await copyFile(process.execPath, old.ruby);
    child = spawn(old.ruby, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });
    await new Promise(resolve => child.once('spawn', resolve));
    await stableRuntime(install, base, '0.9.2');
    assert.deepEqual((await readdir(base)).sort(), ['0.9.1', '0.9.2']);
    assert.equal(await readFile(old.backend, 'utf8'), 'old');
    child.kill();
    await new Promise(resolve => child.once('exit', resolve));
    await stableRuntime(install, base, '0.9.2');
    assert.deepEqual(await readdir(base), ['0.9.2']);
  } finally {
    child?.kill();
    await rm(root, { recursive: true, force: true });
  }
});
