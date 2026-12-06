// After changing any file sw.js keeps for offline: rewrites FILES in sw.js, the fingerprint of every file in SHELL
// (sha1 of each, in the list's order, an address like './' read as its index.html; the first 8 hex of the sha1 of
// those), so the next visit replaces the whole offline copy at once.
//   node tools/fingerprint.mjs          rewrite it
//   node tools/fingerprint.mjs --check  only say whether it is up to date (exits 1 if not)
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let sw = await readFile(join(root, 'sw.js'), 'utf8');
const shell = [...sw.match(/SHELL = \[([^\]]*)\]/)[1].replace(/\/\/.*/g, '').matchAll(/'([^']*)'/g)].map(m => m[1]);
const all = createHash('sha1');
for (const f of shell) all.update(createHash('sha1').update(await readFile(join(root, f.endsWith('/') ? f + 'index.html' : f))).digest());
const files = all.digest('hex').slice(0, 8);
const now = sw.match(/const FILES = '([0-9a-f]*)'/)[1];
if (process.argv.includes('--check')) {
  if (now !== files) { console.error(`sw.js says FILES = '${now}', but the files it keeps make '${files}': run node tools/fingerprint.mjs`); process.exit(1); }
  console.log(`FILES '${files}' is up to date (${shell.length} files)`);
} else {
  await writeFile(join(root, 'sw.js'), sw.replace(/const FILES = '[0-9a-f]*'/, `const FILES = '${files}'`));
  console.log(now === files ? `FILES '${files}' was already up to date` : `FILES '${now}' → '${files}' (${shell.length} files)`);
}
