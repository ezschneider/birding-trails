# birding-trails

Interactive 3D first-person bird photography portfolio. One trail per Brazilian biome.
Full spec: `PROMPT.md`. Project memory / current phase: `PROGRESS.md` (resume from it).

## Stack
Three.js + Vite, plain JS (ES modules), WebGL2. No UI framework. Hosted on GitHub Pages
(`base: '/birding-trails/'`, workflow `.github/workflows/deploy.yml`). Hash routing.

## Docker (Node is NOT on the host)
- Dev server: `docker compose up dev` → http://localhost:5173/birding-trails/
- Build: `docker compose run --rm build` → `dist/`
- Install deps: `docker compose run --rm dev npm install <pkg>`
- Screenshots: `docker compose up -d dev && docker compose run --rm shots` → `shots/`

## Architecture rule
`src/engine/` is biome-agnostic and must NEVER import from `src/trails/`.
Trails import from the engine. Each trail is a folder `src/trails/<id>/` exporting the
trail contract, loaded via dynamic `import()` from `src/trails/index.js`.
No `new` allocations inside the render loop.

## Language rules
- Talk to the user in Brazilian Portuguese.
- Code, identifiers, files, comments, JSON keys, commits, docs: English.
- Visitor-facing text only in `src/i18n/pt-BR.js` (English keys, PT-BR values).
- `birds.json` values and `README.md`: Portuguese. Scientific names in Latin.

## Subagent scopes (`.claude/agents/`)
- engine: main.js, renderer, terrain base, scatter, flora-kit, util, trail registry, vite, docs
- flora: src/trails/<trail>/flora/ + buildFlora
- atmosphere: engine/atmosphere, engine/shaders, trail terrain/atmosphere/viewpoints
- gallery: gallery, controls, audio, ui, i18n, trail audio, thumbs script, index.html, CSS
- visual-critic (read-only, screenshots), performance (read-only, metrics), explorer (read-only)

## Safety
Never delete/modify the user's real photos/songs in `public/trails/*/photos|songs/`.
No `rm -rf` outside dist/ or shots/, no force push, no `git reset --hard` without asking.
