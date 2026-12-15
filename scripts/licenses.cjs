/**
 * Rubra VPS: Collects the license texts of the npm packages shipped with the app.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
const { readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const { packages } = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));

const sections = Object.entries(packages)
  .filter(([path, entry]) => path && !entry.dev && !entry.optional && !entry.peer)
  .map(([path]) => {
    const directory = join(root, path);
    const { name, version, license } = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    const file = readdirSync(directory).find(entry => /^(licen[cs]e|copying)/i.test(entry));
    const text = file ? readFileSync(join(directory, file), 'utf8').trim() : 'License text not included in the package.';
    return `${name} ${version} (${license})\n\n${text}`;
  });

writeFileSync(join(root, 'dist', 'THIRD_PARTY_LICENSES.txt'), [
  'Rubra VPS includes the packages below. Electron and Chromium licenses are in LICENSE.electron.txt and LICENSES.chromium.html.\n' +
  'Ruby and its gems keep their licenses in resources/ruby-runtime.',
  ...sections
].join(`\n\n${'-'.repeat(78)}\n\n`) + '\n');
