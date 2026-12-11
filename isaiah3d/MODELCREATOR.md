# Model creator update (builds models FROM SCRATCH)

Drop-in update for Isaiah 3D. Copy the files in this zip over your site (same folders). Restart the server (or redeploy the Worker). Nothing else to set up; the database tables are created automatically.

## What it does
* **Design Studio and the chat assistant build every model from the customer's words**, part by part (body plan, legs, heads, wings, handles, windows...). They no longer pick the "closest" catalog item. Ready-made shapes are still in the Shape menu.
* **"This isn't what I wanted"** button in the Studio sends the description to the owner.
* **Admin → AI bot (Teach the AI) → "Model creator"**: open reports, upload a **picture or a 3D model (STL)** of what it should have made, press *Use the suggestion*, adjust body plan / parts / proportions, watch the **live 3D preview** (and your reference model beside it), then **Save lesson**. Every future description that contains your words is built that way. The creator only studies your file and builds its own model like it; customers never receive your file.
* **Sizes**: type length / width / height, or pick Tiny / Small / Medium / Large. Every side is 10 mm to 200 mm (Large = up to 200 × 200 × 200, Tiny can be as small as 10 × 10 × 10). Typing `80 x 60 x 40 mm` in the description works too.

## Files
New: `lib/scratch.js`, `lib/scratch-build.js`, `lib/scratch-build2.js`, `lib/modelcreator.js`, `public/modelcreator-ui.js`
Changed (small hooks): `lib/core.js`, `lib/sdf.js`, `lib/assistant.js`, `server.js`, `public/app.js`, `public/admin.js`, `public/viewer.js`

## If you edited those 7 files yourself, these are the hooks to re-apply
* `server.js`: `cleanSpec` returns `shape: preset or 'scratch'` plus `dims_mm` and size cap 200; `shapeJob` passes `prompt`/`dims_mm` to `estimate` and returns `cuts` + `key`; cache keys include `job.key` and `dims_mm`; one `require('./lib/modelcreator').install(app, {...})` line next to the AI routes; `scratch:<prompt>` shapes for published custom designs.
* `lib/core.js`: `partsFor`, `stretchPart`, `estimate` (cuts, typed sizes), `require('./modelcreator').init(db, q)`.
* `lib/sdf.js`: `buildMesh` accepts `cuts` (holes / hollows).
* `lib/assistant.js`: `scratchConcept` / `scratchWanted`.
* `public/*`: viewer draws tapered tubes + plates and can post to another preview URL; Studio size controls + "How I built this" + report button; admin mounts the Model creator under the AI bot screens.

## Limits
It is rule-based (no paid AI). Words it does not know become a generic figure until you teach a lesson. Letters/text are not modelled. STL analysis uses silhouette, size and ground contacts, so it is a suggestion you confirm.
