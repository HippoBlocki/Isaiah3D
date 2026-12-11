> Easiest way to run this without Node or a server: see CLOUDFLARE.md (GitHub + Cloudflare, free).

# Isaiah 3D

Run: `npm install && npm start` (Node 22.13+), then open http://localhost:3000.
First visit to `/#/admin` creates the owner (Administrator) account. Staff accounts and permissions: Admin > Staff.

Environment: `PORT`, `DATA_DIR` (database, uploads, backups), `BASE_URL` (for QR codes/SEO), `RESEND_API_KEY` + `MAIL_FROM` (real email delivery; without them emails are saved in the Admin Outbox).
Business clock: orders Mon-Sat, none Sunday; the processing timer counts Monday-Friday and skips pause-mode days. Time zone is set in Admin > Settings.

## AI complete: pictures → angles → staging → 3D model
Admin → Quick setup → add 1–4 of your own pictures and mark which side each shows (front/side/back/top).
The job (`lib/pipeline.js`, runs in a worker thread) draws a first 3D draft, renders it from 6 angles, makes staged shots
(pedestal, shadow, several backdrops and your filament colors), then rebuilds the final model from the set of pictures by carving
(`lib/multiview.js`). Front+side(+top) photos give a real 3D shape; a single photo means the other angles are inferred.
No pictures → a standard shape is detailed with the SDF engine (`lib/sdf.js`, tiers low/medium/high/ultra; Ultra ≈ 7 s, ~20 MB).

## Models, photos and detail levels
- Detail tiers: low / medium / high / ultra / **master** (finest: 0.1 mm feature spacing on small models, coarser on big ones; ~1 minute and a very large STL).
- Shapes: dragon, animal, robot, vase, keychain, tower, car, rocket, stand, figurine and a detailed cabin **boat** (`lib/sdf.js`).
- Photos with busy backgrounds are cut out with `lib/grabcut.js` (GrabCut); plain backgrounds use simple color keying.
- Voice chat uses the browser's built-in speech recognition and speech synthesis (no AI fee).

## Notes
- `npm install` runs `scripts/postinstall.js`, which copies three.js and the fonts into `public/`.
- The database, uploads and backups live in `DATA_DIR` (default `./data`) and are not stored in git.
