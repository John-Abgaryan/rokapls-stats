// Changes the passwords. Run it yourself in a terminal, from the project folder:
//   node tools/set-passwords.mjs
// What you type is not shown and is not saved. Add --dry-run to change nothing.

import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VAULT, openVault, rotateVault, galleryToken } from '../js/auth.js';

const MIN_ADMIN = 12;
const dryRun = process.argv.includes('--dry-run');
const root = fileURLToPath(new URL('..', import.meta.url));

const silent = new Writable({ write: (chunk, encoding, done) => done() });
const rl = createInterface({ input: process.stdin, output: silent, terminal: !!process.stdin.isTTY });
rl.on('SIGINT', () => process.exit(1));
const lines = rl[Symbol.asyncIterator]();

async function ask(question) {
  process.stdout.write(question);
  const { value = '' } = await lines.next();
  process.stdout.write('\n');
  return value;
}

function stop(message) {
  console.error(`\n${message}\nNothing was changed.`);
  process.exit(1);
}

const current = await ask('Current admin password: ');
if ((await openVault(current, VAULT))?.role !== 'admin') stop('That is not the current admin password.');

const admin = await ask(`New admin password (at least ${MIN_ADMIN} characters, a few random words is good): `);
if (admin.length < MIN_ADMIN) stop(`Use at least ${MIN_ADMIN} characters.`);
if (admin !== (await ask('Type it again: '))) stop('The two did not match.');

const friends = await ask("New password for friends (just press Enter to keep the current one): ");
if (friends && friends.length < 4) stop('Use at least 4 characters for friends.');
const clash = friends ? friends === admin : await openVault(admin, { visitor: VAULT.visitor });
if (clash) stop('The admin password must be different from the friends’ password.');

const vault = await rotateVault(VAULT, current, admin, friends || null);
const secrets = { ADMIN_TOKEN: await galleryToken(admin), ...(friends && { VIEW_TOKEN: await galleryToken(friends) }) };

if (dryRun) {
  console.log('Dry run finished. Nothing was changed.');
  process.exit(0);
}

console.log('Saving, this takes a few seconds...');
for (const [name, value] of Object.entries(secrets)) {
  const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'secret', 'put', name], { cwd: root, input: value, encoding: 'utf8' });
  if (result.status !== 0) stop(`Cloudflare did not accept the change:\n${result.stderr || result.stdout}`);
}
const file = new URL('../js/auth.js', import.meta.url);
writeFileSync(file, readFileSync(file, 'utf8').replace(/export const VAULT = \{[\s\S]*?\n\};/, () => `export const VAULT = ${JSON.stringify(vault, null, 2)};`));
console.log('Done. Now tell Kiro "done" so the site gets published.');
process.exit(0);
