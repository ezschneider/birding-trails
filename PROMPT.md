# birding-trails — interactive 3D bird photography portfolio

> **Fill in before running:**
> - GitHub user: `ezschneider`
> - Repository: `https://github.com/ezschneider/birding-trails` (already created, empty)

You are the **orchestrator** of this project. Read this whole file before acting.
Your job is to plan, delegate to subagents, integrate and verify — not to write all
the code yourself. Work autonomously, phase by phase, through Phase 6. Only stop to
ask me something if a decision is irreversible or if something is missing that only
I can provide (e.g. my photos).

---

## 0. Language rules (mandatory)

- **Talk to me in Brazilian Portuguese, always**: questions, explanations, phase
  summaries, and any subagent report you relay to me (translate/summarize it).
- **Everything in the codebase is in English**: variable, function, class, file and
  folder names, comments, JSON keys, branch names and **commit messages**. Also in
  English: `CLAUDE.md`, `PROGRESS.md`, `CREDITS.md`, `docs/` and all subagent files.
- **Exceptions (Portuguese):**
  - Visitor-facing text (titles, buttons, instructions, field-notebook labels).
    Keep it all in `src/i18n/pt-BR.js` (keys in English, values in Portuguese) so
    an English version can be added later as `src/i18n/en.js`.
  - The content I write in each trail's `birds.json` (common names, location,
    note) — **keys** are English, **values** are mine.
  - `README.md`, which is documentation for me.
- Scientific names stay in Latin.

---

## 1. Goal

A browser site where visitors **walk along nature trails in first person** and,
along the way, find **stations displaying my bird photos**. When the visitor gets
close to a station, the photo opens with common name, scientific name, location
and date, and (if available) the bird's song plays.

The site is a **collection of trails, one per Brazilian biome**. The first trail is
the **Atlantic Forest (Mata Atlântica)**. Later I will add others (Pantanal,
Cerrado, Caatinga, Amazon...). The architecture must make adding a trail a matter
of adding a folder, not rewriting the engine.

Inspiration: https://github.com/Noniv/abyssal-garden — a WebGPU underwater scene,
100% procedural, fog hiding the distance, light shafts, synthesized sound. We adapt
the same philosophy to land biomes.

**Priorities, in order:**
1. Atmosphere and beauty (light filtered through the canopy, fog, sense of place)
2. Photos presented well (they are the main content; the biome is the stage)
3. Smoothness (60 fps on an average laptop; usable on a mid-range phone)
4. Small bundle size

---

## 2. Technical decisions (already made)

- **Three.js + Vite**, plain JavaScript (ES modules). WebGL2 renderer (wider device
  support than WebGPU). No UI framework — plain HTML/CSS for overlays.
- **Procedural content**: terrain, plants, trees, lighting and sound generated in
  code. External 3D models only if a large tree looks bad procedurally, and then
  only CC0 (e.g. Poly Haven), recorded in `CREDITS.md`.
- **Everything runs in Docker** (Docker Desktop is already running on my machine).
  Do not assume Node is installed on the host. Use `docker compose`.
- **Git**: `git init`, add remote `origin` from the header of this file, commit at
  the end of every phase and push. Conventional, short English messages
  (e.g. `feat(atlantic-forest): add tree fern generator`).
- **Hosting**: GitHub Pages. Vite `base: '/birding-trails/'`. Add a GitHub Actions
  workflow (`.github/workflows/deploy.yml`) that builds and deploys `dist/` on push
  to `main`.
- **Routing**: hash-based, works on GitHub Pages without server config:
  `#/` = trail picker, `#/atlantic-forest` = trail, `#/atlantic-forest?view=3` etc.
- **Code splitting**: each trail is loaded with dynamic `import()`, so opening one
  trail never downloads another trail's code.

### Docker

Create:
- `Dockerfile` (base `node:22-alpine`) for dev and build.
- `docker-compose.yml` with:
  - `dev`: runs `npm run dev -- --host 0.0.0.0`, port `5173:5173`, source mounted
    as a volume, `node_modules` in a named volume.
  - `build`: runs `npm run build`, outputs `dist/`.
  - `shots`: official Playwright image (`mcr.microsoft.com/playwright:<same version
    as @playwright/test in package.json>-noble`) running `scripts/shots.mjs`
    against the `dev` service, saving PNGs to `shots/`. Headless Chromium with
    WebGL through SwiftShader (`--use-angle=swiftshader --enable-unsafe-swiftshader`).
- Always install dependencies via `docker compose run --rm dev npm install ...`.

---

## 3. Architecture: shared engine + pluggable trails

```
src/
  main.js                # boot, router, trail loading
  i18n/pt-BR.js          # visitor-facing strings
  engine/                # biome-agnostic, reused by every trail
    renderer.js          # renderer, loop, quality levels, dynamic resolution
    terrain/             # heightfield, trail spline, water (stream/river/lagoon)
    flora-kit/           # generic procedural generators: rosette, fern, palm,
                         # branching tree, grass, liana, ground cover, rocks
    scatter.js           # instanced placement with density maps and trail clearance
    atmosphere/          # sky, fog, light shafts, particles, wind; driven by presets
    shaders/             # wind, moss, water, fog, light shafts
    gallery/             # stations, photo overlay, field notebook
    controls/            # desktop, touch, guided tour, collision
    audio/               # ambience synth engine, spatial bird songs
    util/                # noise, seeded rng, mesh helpers
  trails/
    index.js             # trail registry: id, i18n title key, thumbnail, loader
    atlantic-forest/
      index.js           # exports the trail definition (see contract below)
      terrain.js         # valley shape, trail path, stream
      flora/             # species built on top of engine/flora-kit
      atmosphere.js      # light/fog/color preset
      audio.js           # ambience preset
      viewpoints.js      # the 6 fixed views for screenshots
  ui/
    home.js              # trail picker screen
public/
  trails/
    atlantic-forest/
      photos/birds.json  # my bird data
      photos/*.jpg
      songs/*.mp3
      cover.jpg          # card image on the trail picker
scripts/
  shots.mjs              # screenshots for every trail's viewpoints
  thumbs.mjs             # photo thumbnails for every trail
docs/
  ADDING_A_TRAIL.md      # step-by-step guide to create a new biome trail
```

### Trail contract

Every `src/trails/<id>/index.js` default-exports an object like:

```js
export default {
  id: 'atlantic-forest',
  titleKey: 'trails.atlanticForest.title',
  buildTerrain,   // (ctx) => { heightAt, trailCurve, water, bounds }
  buildFlora,     // (ctx, terrain) => Object3D[]  (uses engine/flora-kit + scatter)
  atmosphere,     // preset object consumed by engine/atmosphere
  audio,          // preset object consumed by engine/audio
  viewpoints,     // [{ position, target }] x6
  dataUrl: 'trails/atlantic-forest/photos/birds.json',
};
```

The engine must never import from `src/trails/`. Trails import from the engine.
If a trail needs a new generic capability, add it to the engine and keep the trail
code thin.

### Home screen (trail picker)

- Site title, one-line intro, and a card per registered trail (cover image, name,
  number of birds). Today there is only the Atlantic Forest card.
- Do not show "coming soon" cards for trails that don't exist.

---

## 4. First trail: Atlantic Forest

### World
- A **winding trail** (spline) of ~300–500 m in a valley with a slope, crossed by a
  small stream at one point (simple wooden bridge or stepping stones).
- Bounded world, but edges must never be visible: use relief, dense vegetation and
  fog to close the horizon.
- The visitor walks **on and slightly off the trail**; collision with terrain and
  thick trunks; passes through low foliage.
- Camera height ~1.65 m, with subtle walking head-bob.

### Flora (procedural, instanced)
Signature species, in priority order (file name in parentheses), built on
`engine/flora-kit` wherever possible:
1. **Bromeliads** (`bromeliad.js`) — spiral rosettes; on the ground and as epiphytes
2. **Tree fern / samambaiaçu** (`tree-fern.js`) — fibrous trunk + crown of arching fronds
3. **Juçara palm** (`jucara-palm.js`) — thin tall stem, arching pinnate leaves
4. **Cecropia / embaúba** (`cecropia.js`) — candelabra branching, large palmate
   leaves with silvery undersides
5. **Canopy trees** (`canopy-tree.js`) — thick trunks with buttress roots; the crown
   can be suggested — visitors mostly see trunks and light, not crowns
6. **Lianas** (`liana.js`) hanging between trees (splines), **moss** on trunks (shader)
7. **Understory** (`understory.js`): heliconias, broad-leaf plants, saplings, ferns
8. **Forest floor** (`forest-floor.js`): leaf litter, exposed roots, mossy rocks

Seed-based variation: no plant should look cloned.

### Light and atmosphere
- Green-golden light filtered by the canopy; **god rays** in clearings.
- Layered **fog**, denser in the low parts of the valley.
- Particles: dust/spores in light beams, a few insects/butterflies.
- Gentle wind on leaves (vertex shader, zero JS cost).
- Optional: early morning → mid-morning, adjustable.

### Sound
- Synthesized ambience (Web Audio API): wind in leaves, stream (louder nearby),
  background insects.
- Bird songs: if `public/trails/<id>/songs/<song>.mp3` exists, play it spatialized
  (PannerNode) near the matching station. Otherwise nothing.
- Sound on/off toggle; audio starts only after a user gesture (browser policy).

---

## 5. Photo stations (the most important part, shared by all trails)

- Data comes from each trail's `birds.json`. Create the Atlantic Forest one with
  **6 example entries** using placeholder images (generate simple images in code:
  solid color + the bird's name). I will replace them later.

```json
[
  {
    "id": "saira-sete-cores",
    "file": "saira-sete-cores.jpg",
    "commonName": "Saíra-sete-cores",
    "scientificName": "Tangara seledon",
    "location": "Domingos Martins, ES",
    "date": "2025-08-14",
    "note": "Texto curto opcional que eu escrevo sobre a foto.",
    "habitat": "canopy",
    "song": "saira-sete-cores.mp3"
  }
]
```

- `habitat` decides where the station is placed: `ground`, `understory`, `trunk`,
  `canopy`, `water`, `clearing`, `open-field`, `sky`. (The last two are for future
  open biomes like the Pantanal.) Example: canopy bird → frame on a high branch,
  visitor looks up; water bird → by the stream.
- Distribute stations in order along the trail, spaced out, each with something
  that draws attention from a distance (a light beam hitting it, a subtle glow).
- Station look: rustic wooden frame/sign OR the photo floating in a discreet frame.
  Pick whichever looks better and more coherent; allow trails to override the style.
- Within ~4 m, show a prompt ("pressione E / toque para ver"). When opened: HTML
  overlay with the photo full screen (high resolution, never distorted), metadata
  and note. Close with Esc / tap outside.
- **Lazy loading**: lightweight thumbnail in the scene, full image only when
  opened. Generate thumbnails at build time (`sharp`) for every trail.
- **Field notebook** (Tab key or button): checklist of birds seen / still missing
  on the current trail, like a birding checklist. Clicking teleports to the station.
  The home screen shows overall progress across trails.
- Never delete or modify my real photos or songs; only placeholders you created.

---

## 6. Controls and quality (engine)

- Desktop: mouse look (pointer lock), WASD to walk, Shift to run.
- Mobile: virtual joystick on the left, drag on the right to look.
- **Guided tour**: camera follows the trail automatically, stopping at each station.
  Default mode on mobile.
- Trail intro screen: title, short instructions, "Entrar na trilha" button.
- Quality levels High / Medium / Low (vegetation density, shadows, resolution,
  draw distance). Auto-selected on first visit, persisted in localStorage (wrapped
  in try/catch), changeable in the menu. Dynamic resolution targeting ~60 fps.
- Debug params: `?view=N` (N=1..6) opens the camera at the trail's fixed
  viewpoints; `?bench=1` runs a 30 s automatic walk and shows avg fps, p99 and draw
  calls in an overlay. Screenshots use the viewpoints.

---

## 7. Subagents (create in Phase 0)

Create these files in `.claude/agents/`. Each subagent owns a **file scope** and
does not edit outside it without asking the orchestrator. Each ends with a **short
report (max 150 words)**: what changed, files touched, open issues. Never paste
code in reports.

### `.claude/agents/explorer.md`
```markdown
---
name: explorer
description: Use to locate code, answer "where is X?" or summarize how a module works, without loading whole files into the main context. Read-only.
tools: Read, Grep, Glob
model: haiku
---
You locate and summarize. Use Grep/Glob before Read; read only the lines you need.
Answer in at most 120 words with file paths and line numbers. Never edit files.
```

### `.claude/agents/engine.md`
```markdown
---
name: engine
description: Use for biome-agnostic engine work: renderer loop, quality levels, router, trail registry and loading, terrain base, scatter, flora-kit generic generators, and the trail contract.
tools: Read, Write, Edit, Grep, Glob, Bash
model: sonnet
---
Scope: src/main.js, src/engine/renderer.js, src/engine/terrain/, src/engine/scatter.js,
src/engine/flora-kit/, src/engine/util/, src/trails/index.js, vite config, docs/ADDING_A_TRAIL.md.
The engine must never import from src/trails/. Keep APIs small and documented with JSDoc.
No per-frame allocations in the render loop.
All code, identifiers, file names, comments, JSON keys and commit messages must be in English.
Verify by running the build through docker compose. Final report: max 150 words.
```

### `.claude/agents/flora.md`
```markdown
---
name: flora
description: Use to create or improve the species of a specific trail (e.g. src/trails/atlantic-forest/flora/) and their placement, built on engine/flora-kit.
tools: Read, Write, Edit, Grep, Glob, Bash
model: sonnet
---
Scope: src/trails/<trail>/flora/ and the trail's buildFlora. If you need a new generic
generator, describe it in your report for the engine agent instead of adding it yourself.
Each species is a pure function (seed, params) -> geometry; use InstancedMesh, merged
geometries and LOD. Aim for silhouettes recognizable as the real species of that biome.
Budget: no more than +10 draw calls per new species.
All code, identifiers, file names, comments, JSON keys and commit messages must be in English.
Final report: max 150 words.
```

### `.claude/agents/atmosphere.md`
```markdown
---
name: atmosphere
description: Use for lighting, fog, light shafts, shaders (wind, moss, water), particles, color grading, and each trail's terrain shape, atmosphere preset and viewpoints.
tools: Read, Write, Edit, Grep, Glob, Bash
model: sonnet
---
Scope: src/engine/atmosphere/, src/engine/shaders/, src/trails/<trail>/terrain.js,
src/trails/<trail>/atmosphere.js, src/trails/<trail>/viewpoints.js.
Atlantic Forest target: early morning, green-golden light, low fog, soft contrast.
Presets must be data-driven so other biomes (e.g. Pantanal: open sky, water, haze)
only need a new preset. Wind always in the vertex shader, no per-frame JS allocations.
All code, identifiers, file names, comments, JSON keys and commit messages must be in English.
Final report: max 150 words.
```

### `.claude/agents/gallery.md`
```markdown
---
name: gallery
description: Use for photo stations, photo overlay, field notebook, home trail picker, controls (desktop/touch/guided tour), menus, audio, i18n and the thumbnail script.
tools: Read, Write, Edit, Grep, Glob, Bash
model: sonnet
---
Scope: src/engine/gallery/, src/engine/controls/, src/engine/audio/, src/ui/, src/i18n/,
src/trails/<trail>/audio.js, scripts/thumbs.mjs, index.html, CSS.
Photos are the main content: never distort, crop or over-compress them.
Accessible: readable text, keyboard focus, works at 390px width.
All code, identifiers, file names, comments, JSON keys and commit messages must be in English.
Visitor-facing UI text goes only in src/i18n/pt-BR.js (keys in English, values in Brazilian Portuguese).
Final report: max 150 words.
```

### `.claude/agents/visual-critic.md`
```markdown
---
name: visual-critic
description: Use after each visual phase to render the fixed viewpoints and review defects and aesthetic quality. Does not edit code.
tools: Read, Bash, Glob
model: opus
---
Run: docker compose run --rm shots (writes shots/<trail>/view-1..6.png at 1280x720,
plus shots/home.png).
Open each PNG with Read and review it like an art director on a nature game:
defects (z-fighting, holes, popping, obvious repetition, floating plants, terrain
seams, distorted photos), fidelity to the real Brazilian biome, composition,
lighting and UI legibility.
Reply with a prioritized list: [CRITICAL] / [MAJOR] / [MINOR], each item with
viewpoint, problem, concrete fix, and which subagent should fix it.
Max 200 words. Never edit files.
```

### `.claude/agents/performance.md`
```markdown
---
name: performance
description: Use at the end of phases to measure bundle size per chunk, draw calls, triangles, per-frame allocations and suggest optimizations.
tools: Read, Grep, Glob, Bash
model: sonnet
---
Run the build in Docker and report: bundle size (gzip) for the engine chunk and each
trail chunk, draw calls and triangles per quality level (via ?bench=1 in Playwright),
and any allocation (`new`) inside the render loop. Confirm a trail chunk is not loaded
on the home screen. Note: fps inside the container (SwiftShader) is not meaningful;
use draw calls/triangles as the metric and leave real fps to the user's browser.
List at most 5 optimizations ranked by gain/effort. Max 150 words.
```

### Token-saving rules (for you, the orchestrator)
- Delegate exploration to `explorer` instead of reading many files yourself.
- Run subagents **in parallel** when scopes are independent (e.g. `flora` and
  `atmosphere` in the same phase).
- Give each subagent a closed task with acceptance criteria and target files.
- Don't re-read files a subagent just summarized.
- Keep `PROGRESS.md` (≤ 60 lines): current phase, decisions, open issues and
  unresolved critic findings. It is the project memory: if the session restarts,
  resume from it.
- Keep `CLAUDE.md` short (≤ 40 lines): stack, Docker commands, architecture rule
  (engine never imports trails), language rules (section 0), subagent scopes, and
  pointers to this PROMPT.md and PROGRESS.md.
- Screenshots at 1280x720 (not larger) to save tokens.
- Never paste long terminal output: filter it (`tail`, `grep`).

---

## 8. Phases

At the end of each phase: build passes in Docker, `PROGRESS.md` updated, commit +
push, and a short summary **in Portuguese** for me.

**Phase 0 — Foundation** (you + `engine`)
`git init`, remote, `.gitignore`, Docker (dev/build/shots), Vite + Three.js,
subagents, `CLAUDE.md`, `PROGRESS.md`, `CREDITS.md`, `src/i18n/pt-BR.js`, router,
trail registry, trail contract, empty `atlantic-forest` trail, home screen with one
card, `birds.json` with 6 placeholders, GitHub Pages workflow. Minimal scene:
ground, sky, WASD walking.
✅ Acceptance: `docker compose up dev` opens http://localhost:5173, the home screen
lists the trail, clicking it loads the trail and you can walk.

**Phase 1 — Terrain and atmosphere** (`atmosphere`, `engine` for terrain base)
Valley, trail, stream, fog, filtered light, god rays. `?view=N` working.
✅ Acceptance: critic reports no [CRITICAL].

**Phase 2 — Flora** (`engine` for flora-kit, then `flora`; `atmosphere` tuning in parallel)
All 8 categories from section 4, believable density, clear trail.
✅ Acceptance: no [CRITICAL]; it reads as Atlantic Forest, not a generic forest.

**Phase 3 — Gallery** (`gallery`)
Habitat-based stations, overlay, field notebook, build-time thumbnails.
✅ Acceptance: all 6 stations open; photos undistorted; works at 390px width.

**Phase 4 — Sound, touch controls and guided tour** (`gallery`)
✅ Acceptance: the guided tour walks the whole trail and stops at every station.

**Phase 5 — Polish** (critic → fix loop)
Run `visual-critic` and `performance`; dispatch fixes to subagents; repeat until no
[CRITICAL] or [MAJOR] remains, or at most 4 cycles. Quality levels and dynamic
resolution.

**Phase 6 — Delivery**
- `docs/ADDING_A_TRAIL.md` (English): how to create a new trail folder, the
  contract, which flora-kit generators exist, how to make presets, data folder
  layout. Validate it by scaffolding a throwaway `example` trail with flat terrain
  and two placeholder stations, confirm it works, then delete it.
- `README.md` in **Portuguese**: how to run (Docker), how to build, **how to add my
  photos** (drop the .jpg in `public/trails/<trail>/photos/`, the song in
  `songs/`, add the entry to `birds.json`, explaining each field), how to create a
  new trail (summary + link to docs), how GitHub Pages deploy works, controls,
  credits.
- Final report to me, in Portuguese: what was built, final screenshots in
  `shots/`, the critic's last review, performance metrics, the live GitHub Pages
  URL, and suggested next steps (e.g. what the Pantanal trail would need).

---

## 9. Constraints

- No images/models with unclear licenses. Only CC0 or generated in code.
- No object/vector allocation (`new`) inside the render loop.
- Don't invent scientific names: placeholders must use real, common Atlantic Forest
  species with correct scientific names, marked as examples.
- Never delete anything in `public/trails/*/photos/` or `songs/` that you didn't
  create as a placeholder.
- Destructive commands (`rm -rf` outside `dist/`/`shots/`, `git reset --hard`,
  force push) require my confirmation.

Start with Phase 0 now.
