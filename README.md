# RokaPls Stats

Tracks friend-group hangouts: whose idea, who came first or last, who paid (euros). Has a yearly "Wrapped".

## Who can do what

- **Visitor password:** stats and history, read only.
- **Admin password:** everything.

## How sharing works

- The admin's phone keeps the log in its browser storage.
- After connecting a GitHub key once (Crew → Share with visitors), each change is published to `stats.bin` on the `data` branch. Visitors read that file.
- The key is a fine-grained token with Contents read/write on this repository only. It stays on the admin's phone.
- The file is scrambled with a key that both passwords unlock. The passwords are short and this code is public, so treat that as privacy from snooping, not real security.

## Development

- No server. Plain HTML, CSS and JavaScript, hosted on GitHub Pages.
- The bottom bar is React Bits `GlassSurface` (`glass/`). After editing it, run `npm run build` and commit `vendor/`.
- New passwords: `node tools/make-keys.mjs <visitor> <admin>`, then paste the result into `VAULT` in `js/auth.js` and publish again from the admin phone.
- Tests: `npm test`
- Publish the site: commit and push to `main`.
- On iPhone, open the site in Safari, then Share → Add to Home Screen.
