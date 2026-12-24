import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const html = await readFile(path.join(dist, 'index.html'), 'utf8');
assert.ok(!html.includes('/src/main.jsx'), 'HTML must reference the compiled entry');
const assets = [...html.matchAll(/(?:src|href)="(\/(?:assets\/[^"?]+|favicon\.svg))"/g)];
assert.ok(assets.length >= 3, 'HTML must include the entry, stylesheet and favicon');
for (const [, asset] of assets) await access(path.join(dist, asset));
const files = (await readdir(path.join(dist, 'assets'))).filter((file) => file.endsWith('.js'));
assert.ok(files.length > 1, 'Pages must be split into multiple chunks');
for (const file of files) {
  const source = await readFile(path.join(dist, 'assets', file), 'utf8');
  assert.ok(!source.includes('import.meta.env'), `${file} contains unresolved environment values`);
  for (const [, relative] of source.matchAll(/(?:from\s*|import\s*\()\s*['"](\.\/[^'"]+\.js)['"]/g)) {
    await access(path.join(dist, 'assets', relative));
  }
}
console.log(`Verified HTML assets and imports across ${files.length} JavaScript chunks`);
