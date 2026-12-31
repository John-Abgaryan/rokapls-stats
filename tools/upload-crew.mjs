// Puts the crew's names and pictures on the gallery server, which only shows them to
// people with the password. The pictures are never committed to the public repository.
//
// Put a picture in the project folder, named after the person (Alex.jpg), then run the line below.
// Only the people with a file there are changed; everyone else keeps their picture.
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
const r2 = (...args) => spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'r2', 'object', ...args, '--remote'], { cwd: root, encoding: 'utf8' });
const object = 'rokapls-gallery/crew.json';

// Start from what is on the server, so people without a file here are kept.
const current = r2('get', object, '--file', temporary);
if (current.status !== 0 && !/not exist|not found|NoSuchKey/i.test(current.stderr + current.stdout)) throw new Error(current.stderr || current.stdout);
const kept = current.status === 0 ? JSON.parse(readFileSync(temporary, 'utf8')).people : [];
const merged = new Map(kept.map((p) => [p.key, p]));
for (const person of people) merged.set(person.key, { ...merged.get(person.key), ...person });

writeFileSync(temporary, JSON.stringify({ people: [...merged.values()] }));
const result = r2('put', object, '--file', temporary, '--content-type', 'application/json');
rmSync(temporary);
if (result.status !== 0) throw new Error(result.stderr || result.stdout);
console.log(`Updated ${people.map((p) => p.name).join(', ')}. ${merged.size} people on the server.`);
