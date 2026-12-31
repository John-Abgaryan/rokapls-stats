// Puts the crew's names and pictures on the gallery server, which only shows them to
// people with the password. The pictures are never committed to the public repository.
//
// Put one picture per person in the project folder, named after them (Alex.jpg), then run:
//   node tools/upload-crew.mjs --admin Johnny

import { readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const admin = process.argv[process.argv.indexOf('--admin') + 1];
const TYPES = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp' };

const people = readdirSync(root).flatMap((file) => {
  const [, name, extension] = file.match(/^(.+)\.(jpe?g|png|webp)$/i) ?? [];
  if (!name) return [];
  const bytes = readFileSync(join(root, file));
  if (bytes.length > 300_000) throw new Error(`${file} is over 300 KB. Use a smaller picture.`);
  return [{
    key: `p${createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 12)}`,
    name,
    ...(name === admin ? { admin: true } : {}),
    picture: `data:image/${TYPES[extension.toLowerCase()]};base64,${bytes.toString('base64')}`,
  }];
});
if (!people.length) throw new Error('No pictures found in the project folder.');

const temporary = join(tmpdir(), 'rokapls-crew.json');
writeFileSync(temporary, JSON.stringify({ people }));
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'put', 'rokapls-gallery/crew.json', '--file', temporary, '--content-type', 'application/json', '--remote'], { cwd: root, encoding: 'utf8' });
rmSync(temporary);
if (result.status !== 0) throw new Error(result.stderr || result.stdout);
console.log(`Uploaded ${people.length}: ${people.map((p) => p.name + (p.admin ? ' (admin)' : '')).join(', ')}`);
