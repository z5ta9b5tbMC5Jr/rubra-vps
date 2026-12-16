/**
 * Rubra VPS: Every interface text and backend message has an English version.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const en = require('../src/en.json');

const read = folder => readdirSync(join(__dirname, '..', folder)).filter(name => /\.(jsx?|cjs|rb)$/.test(name))
  .map(name => readFileSync(join(__dirname, '..', folder, name), 'utf8')).join('\n');
const find = (text, pattern) => [...text.matchAll(pattern)].map(match => match[1]);
const placeholders = text => (text.match(/\{\w+\}/g) ?? []).sort().join();

test('English covers the whole interface', () => {
  const ruby = read('ruby');
  const texts = new Set([
    ...find(read('src'), /\b(?:t|msg)\('([^']+)'/g),
    ...find(read('electron'), /(?:userError\(|publicMessage \|\| )'([^']+)'/g),
    ...find(ruby, /(?:OperationError|IdentityChanged|AccessDenied), '([^']+)'/g),
    ...find(ruby, /error: (?:[^'\n]+ : )?'([^']+)'/g),
    ...find(ruby, /^\s+'(A VPS (?:recusou o usuário|não aceitou)[^']+)'$/gm)
  ]);
  assert.ok(texts.size > 120);
  assert.deepEqual([...texts].filter(text => !en[text]), []);
  assert.deepEqual(Object.keys(en).filter(text => !texts.has(text)), []);
  assert.deepEqual(Object.entries(en).filter(([text, english]) => placeholders(text) !== placeholders(english)), []);
});
