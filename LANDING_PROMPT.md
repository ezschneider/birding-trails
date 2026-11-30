# birding-trails — Landing page + immersive "enter the map" transition

> **Fill in before running** (values shown on the site, in Portuguese):
> - Name: `<Seu Nome>`
> - Region: `<cidade, UF>`
> - Instagram: `<@usuario>` · WikiAves: `<link>` · Email: `<email>`
> - Number of species photographed so far: `<N>` (or compute from all birds.json)

You are the orchestrator, same rules as `PROMPT.md` (read `CLAUDE.md` and
`PROGRESS.md` first). **Talk to me in Brazilian Portuguese; all code, file names,
comments and commits in English; visitor-facing text only in `src/i18n/pt-BR.js`.**

---

## 0. Before coding

1. Make sure the official design skill is active. If `/plugin` does not list
   `frontend-design`, tell me to run
   `/plugin install frontend-design@claude-plugins-official` and `/reload-plugins`,
   then wait. Follow that skill for every UI task in this file.
2. Move the 4 images I placed in the project root into `public/brand/`:
   - `hero-bw-1920.jpg`, `hero-bw-1280.jpg` — hero, black & white, wide
   - `hero-bw-mobile.jpg` — hero crop 4:5 for portrait screens
   - `about-color.jpg` — portrait for the "Sobre" section, natural color
   Extend `scripts/thumbs.mjs` (sharp) to emit AVIF + WebP + JPEG at 640/1280/1920
   widths for `public/brand/*`, and use `<picture>` with `srcset`/`sizes`.
   The hero source is only 1280 px native: never upscale beyond the 1920 file;
   keep the film grain, do not apply extra sharpening.

---

## 1. Design direction: "caderno de campo" (field notebook)

The site should feel like a naturalist's field notebook that became a website:
editorial, calm, tactile, honest. Amateur nature photographer — authentic, not a
luxury brand.

- **Palette**: paper off-white (`#F3EFE6`-ish) and deep forest ink
  (`#141A16`-ish) as the two base tones; one accent taken from the Atlantic Forest
  (moss green or the turquoise of a saíra) used sparingly. Hero is monochrome; color
  enters the page through the bird photos themselves.
- **Type**: a characterful serif for display (e.g. Fraunces or Cormorant
  Garamond) + a clean grotesk for body (e.g. Inter Tight / Figtree) + a monospace
  for field data (coordinates, dates, species codes, counters), like specimen
  labels. Self-host via Fontsource; `font-display: swap`; subset to latin.
- **Texture**: very subtle paper grain overlay (CSS, < 2% opacity), thin rules,
  small caps labels, hand-drawn-feeling contour lines. No glassmorphism, no purple
  gradients, no generic SaaS cards.
- **Motion**: slow and organic (ease-out, 400–900 ms). Everything respects
  `prefers-reduced-motion` (replace with simple fades).
- Must look impeccable at 390 px, 768 px, 1440 px and 2560 px wide.

---

## 2. Page structure (home route `#/`)

1. **Hero** (full viewport)
   - B&W photo full-bleed (`hero-bw-mobile` on portrait screens), photographer on
     the right; text on the left over the darker area, with a soft gradient for
     legibility.
   - Small label (mono): `DIÁRIO DE CAMPO · MATA ATLÂNTICA · <região>`
   - Title (serif, large): see copy in section 5.
   - Subtitle + primary button "Escolher uma trilha" (scrolls to trails) and a
     secondary text link "Sobre mim".
   - Optional sound toggle (off by default) that plays the trail ambience softly.
   - Subtle slow zoom (scale 1.00 → 1.04 over 20 s) on the hero image; scroll cue.
2. **Trilhas** — the trail maps (section 3). One card per registered trail.
3. **Destaques** — 6 favorite photos. Add optional `"featured": true` to
   `birds.json`; pick featured entries across trails (fallback: first 6). Editorial
   asymmetric grid; each photo with a mono caption (common name · scientific name
   · place · date). Click opens the same photo overlay used in the trails, with a
   link "ver na trilha" that enters the trail at that station.
4. **Sobre** — `about-color.jpg` + short bio + small stats row (mono numbers:
   espécies fotografadas, trilhas, anos fotografando) + a casual "equipamento"
   line.
5. **Contato** — Instagram, WikiAves, email. Footer with credits and license note
   ("fotos © <Seu Nome>, todos os direitos reservados").

---

## 3. Trail cards as topographic maps

Each trail card is a **topographic map of that trail's actual terrain**:
- Add a build/dev script `scripts/topo.mjs` (or an in-engine offscreen render)
  that renders each trail from straight above with a **topo shader**: paper
  background, contour lines from the real heightfield (every N meters, thicker
  every 5th), stream in the accent blue, the trail path as a dashed ink line,
  small dots for photo stations, a north arrow and a scale bar. Output
  `public/trails/<id>/topo.webp` (2x for retina).
- Card content (mono labels): trail name, biome, length (km), number of species,
  region. Hover: contour lines drift slightly, the trail line "draws" itself
  (stroke-dashoffset on an SVG overlay of the path), station dots pulse once.
- Hover/focus also **prefetches** the trail chunk (`import()`), so the click feels
  instant.

---

## 4. Immersive transition: "entrar no mapa"

Goal: clicking a map feels like falling *into* the screen and landing on the trail.

1. **Lift** (150 ms): card scales to 1.02, other cards and page content dim/blur.
2. **Expand** (500 ms): the card's map grows to full screen using the View
   Transitions API (`document.startViewTransition`, shared
   `view-transition-name: trail-map`); FLIP fallback where unsupported.
3. **Tilt & dive** (≈1.8 s): the Three.js scene starts in **topo mode**, with an
   overhead camera framed to exactly match `topo.webp`, so the swap from image to
   live canvas is invisible. Then, in one continuous camera move:
   - the camera pitches from top-down to ~35° and descends toward the trailhead;
   - the material blends from topo shading (paper + contour lines) to the real
     terrain/vegetation/lighting (`uTopoMix` uniform 1 → 0, also fading vegetation
     density/scale in);
   - fog rises, light shafts fade in, ambience audio fades in;
   - final ease into first-person at the trailhead, FOV 70 → 60, tiny head-bob
     starts. Then show the trail intro overlay ("Entrar na trilha").
4. **Back** (Esc / "voltar ao mapa"): reverse — camera lifts, scene goes topo,
   view-transition back into the card.
5. `prefers-reduced-motion` or Low quality: crossfade map → scene, no camera flight.
6. Loading never blocks the animation: if assets are still loading, hold on the
   tilted topo view with a thin mono progress line; never show a spinner.
7. Implement the camera flight and topo blend in the **engine** (generic, data
   from the trail's `viewpoints`/terrain), not in the trail folder.

---

## 5. Copy (Portuguese, put in `src/i18n/pt-BR.js`)

Use these as defaults; keep keys structured (`home.hero.title`, etc.):

- hero.label: `DIÁRIO DE CAMPO · <região>`
- hero.title: `Trilhas de quem para para ouvir`
- hero.subtitle: `Fotos de aves feitas sem pressa, na mata e nas beiras de rio. Escolha uma trilha, caminhe e encontre cada uma no lugar onde ela vive.`
- hero.cta: `Escolher uma trilha` · hero.secondary: `Sobre mim`
- trails.title: `Trilhas` · trails.intro: `Cada mapa é um lugar de verdade. Clique para entrar.`
- trails.card.species: `{n} espécies` · trails.card.length: `{km} km`
- featured.title: `Encontros favoritos`
- about.title: `Sobre mim`
- about.body: `Sou <Seu Nome>, fotógrafo amador de aves em <região>. Comecei por curiosidade e fiquei pela paciência: horas esperando um canto virar foto. Este site é meu caderno de campo — cada trilha reúne as aves que encontrei em um bioma.`
- about.stats: `espécies fotografadas` · `trilhas` · `anos fotografando`
- contact.title: `Vamos conversar` · contact.body: `Sugestões de trilha, identificação de alguma ave ou só trocar uma ideia sobre fotografia.`
- footer.credits: `Fotos © <Seu Nome>. Site feito com Three.js.`

Also set: `<title>`, meta description, Open Graph image (a 1200×630 crop of the
hero with the title), favicon (simple ink-drawn bird silhouette, SVG), and
`lang="pt-BR"`.

---

## 5b. Low-resolution hero photo (important)

The hero photos are soft, low-resolution sources (already denoised and graded,
with film grain). Hide this, never emphasize it:
- Never display the hero image larger than ~1.25x its pixel width; on screens
  wider than that, keep it full-bleed but add a dark gradient on the text side
  and a CSS grain overlay so the softness reads as a film look.
- Slow hero zoom: max scale 1.02 (not 1.04). No sharpening, no `image-rendering` hacks.
- Use AVIF/WebP at quality ~70: compression artifacts get hidden by the grain.

## 5c. Scroll animation: branches and landing birds

Install GSAP (free, all plugins included) + Lenis for smooth scrolling:
`docker compose run --rm dev npm install gsap lenis`. Use ScrollTrigger,
DrawSVGPlugin and MotionPathPlugin. Follow the GSAP skills if installed.

- **Branches**: ink-style SVG branches (field-notebook illustration style, single
  ink color, slight hand-drawn wobble) growing in from the left and right edges of
  the viewport as the visitor scrolls. Draw them with DrawSVG, scrubbed to scroll
  (`scrub: 1`), leaves popping in with a small stagger. Generate the branch paths
  procedurally (seeded), not as copied artwork. They sit in fixed side gutters,
  `pointer-events: none`, behind content, never overlapping text.
- **Birds**: simple ink silhouettes of real Atlantic Forest birds (e.g. saíra,
  sabiá, beija-flor, tucano), each a small SVG rig: body, 2–3 wing poses, tail,
  head. When a section enters the viewport, one bird flies in along a MotionPath
  (wing-flap cycle), lands on a branch perch point (small squash + branch dip),
  then idles (head turn, tail flick every few seconds). Scrolling back up makes it
  fly away. Max ~6 birds on the page, one per section. Optional: a soft chirp on
  landing only if sound is on.
- Tie each bird to the section's content when possible (e.g. the bird that lands
  next to "Encontros favoritos" is one of the featured species).
- **Performance**: animate only transforms/opacity; one ScrollTrigger per section;
  pause idle loops off-screen.
- **Mobile**: narrower gutters, branches only on one side, max 3 birds.
- **prefers-reduced-motion**: branches appear already drawn, birds already perched, no flight.
- The `gallery` agent owns this (`src/ui/decor/`). Add screenshot states for
  `visual-critic` at 3 scroll positions plus a short frame sequence of one landing.

## 6. Agents and verification

- `gallery` owns the landing UI (`src/ui/`, CSS, i18n); `engine` owns the
  camera flight + `uTopoMix` blend + topo render; `atmosphere` owns the topo shader
  look. Run `gallery` and `engine` in parallel.
- Extend `scripts/shots.mjs`: `shots/home-{390,768,1440}.png`, `shots/home-trails.png`,
  and 4 frames of the transition (`?transition=0.0|0.33|0.66|1.0` debug param that
  freezes the animation at that progress).
- `visual-critic`: review all of them with this checklist — typography hierarchy,
  spacing rhythm, contrast/legibility over the photo, alignment, consistency of the
  field-notebook style, no generic AI look, seamless image→canvas swap, mobile
  layout. Loop until no [CRITICAL]/[MAJOR] (max 4 cycles).
- `performance`: Lighthouse-style budget on the home route — LCP image < 200 KB
  (AVIF), no trail chunk loaded before hover/click, CLS ≈ 0, fonts subset.
- Commit + push per step; final summary to me in Portuguese with screenshots.
