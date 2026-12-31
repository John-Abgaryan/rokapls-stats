// Prints a new VAULT for js/auth.js.
// Usage: node tools/make-keys.mjs <visitor password> <admin password>
import { sealKey } from '../js/auth.js';

const [visitor, admin] = process.argv.slice(2);
if (!visitor || !admin || visitor === admin) {
  console.error('Give two different passwords: visitor first, then admin.');
  process.exit(1);
}
const key = crypto.getRandomValues(new Uint8Array(32));
console.log(JSON.stringify({ admin: await sealKey(admin, key), visitor: await sealKey(visitor, key) }, null, 2));
