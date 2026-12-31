# RokaPls Stats

Tracks friend-group hangouts: whose idea, who came first or last, who paid (euros). Has a monthly and yearly "Wrapped" (add `?preview` to the address to see it any day with made-up numbers).

## Who can do what

- **Visitor password:** stats and history, read only.
- **Admin password:** everything.

## How sharing works

- The admin's phone keeps the log in its browser storage.
- After connecting a GitHub key once (Gang → Share with visitors), each change is published to `stats.bin` on the `data` branch. Visitors read that file.
- The key is a fine-grained token with Contents read/write on this repository only. It stays on the admin's phone.
- The file is scrambled with a key that both passwords unlock. The passwords are short and this code is public, so treat that as privacy from snooping, not real security.

## Calendar

Tap a day for its hangouts, timeline and photos. Birthdays are set per friend in Gang. Photos are filed
under the day the camera says they were taken, or the day you add them from in the calendar.

## Crew pictures

Put a picture in the project folder, named after the person (`Alex.jpg`), then run
`node tools/upload-crew.mjs --admin Johnny`. They go to the private gallery server, not to this repository.

## Gallery

- Photos are shrunk on the phone (1600 px, camera details removed), then stored in a private Cloudflare R2 bucket.
- `worker/gallery.js` is the only way in. Either password: look. Upload and delete need the admin password and the GitHub key on the owner's phone.
- Cost guard: uploads stop at 9 GB (R2 gives 10 GB free), and viewing stays within the free reads.
- Deploy the server with `npm run deploy`. Change passwords with `node tools/set-passwords.mjs`, then commit and push.

## Development

- The site is plain HTML, CSS and JavaScript, hosted on GitHub Pages. Only the gallery needs a server.
- The bottom bar is React Bits `GlassSurface` (`glass/`). After editing it, run `npm run build` and commit `vendor/`.
- The animated background is React Bits `PixelSnow` (`background/`), with its settings in `background/mount.jsx`. It is built the same way.
- Tests: `npm test`
- Publish the site: commit and push to `main`.
- On iPhone, open the site in Safari, then Share → Add to Home Screen.
