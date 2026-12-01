# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Birdwatchers and nature photographers** (WikiAves members, birding groups) who want to see the owner's records: which species, where, when, with what gear.
- **Friends and followers** arriving from the owner's Instagram (@ezschwildlife) or personal circle, curious about his hobby.
- **Lay visitors** who don't know birds and can discover Brazilian fauna through the experience.

All three arrive on a phone or a desktop browser, usually from a shared link, with no prior knowledge of the site.

## Product Purpose

Caderno de Trilhas is Ezequiel Schneider Reinholtz's interactive field notebook of wildlife photography. Each Brazilian biome gets its own first-person 3D trail; along it, viewing spots show a procedural 3D model of the animal in its habitat, a field card with facts and conservation status, and the real photo as a framed print with the camera data.

Success means a visitor:
1. enters a trail and finds the animals at their stations;
2. looks at the photos and field cards calmly;
3. follows the owner (Instagram, WikiAves) or gets in touch.

## Positioning

A photo portfolio you walk through: every animal is shown where it actually lives (canopy, trunk, ground, stream bank), on a trail built procedurally for its biome, by a hobbyist photographer who also wrote the engine. Galleries and Instagram show the picture; this shows the encounter.

## Operating Context

- Owner: hobbyist nature photographer (beginner, data scientist by profession) based in Domingos Martins, ES. Gear: Sony α6700 + FE 200–600 mm f/5.6–6.3 G OSS.
- Content workflow: the owner adds a photo to `public/trails/<trail>/photos/`, an entry in `birds.json`, optionally a song `.mp3`; EXIF is read at build time (GPS never published).
- Visitors browse the landing page (trail map cards, favourite encounters, about, contact), dive into a trail, walk with WASD/mouse or the touch joystick / guided tour, and open photos with E or a tap.
- Hosted on GitHub Pages at https://ezschneider.github.io/birding-trails/.

## Capabilities and Constraints

- Three.js + Vite, plain JS, WebGL2; no UI framework. Hash routing; each trail is a lazily loaded chunk; the landing page loads no 3D code.
- Everything except the owner's photos and recordings is generated in code (terrain, flora, light, sound, animal models). No third-party models or textures; only CC0 or code-generated assets.
- Visitor-facing text lives in `src/i18n/pt-BR.js` (Brazilian Portuguese). Scientific names in Latin.
- Trails today: Atlantic Forest (Mata Atlântica), 6 stations; 4 real photos (saíra-sete-cores, teiú, araçari-de-bico-branco, lavadeira-mascarada) and 2 placeholders (tovaca-campainha, pica-pau-verde-carijó).
- Confirmed future directions (not built yet, details undecided):
  - new trails for other biomes (e.g. Pantanal, Cerrado);
  - selling prints of photos (pricing, fulfilment, licensing undecided);
  - including photos by friends, fellow photographers and birding associations, credited to their authors (attribution and rights model undecided).

## Brand Commitments

- Name: **Caderno de Trilhas**. Owner credited as Ezequiel Schneider Reinholtz.
- Field-notebook voice in Portuguese: calm, first person, unhurried ("O que a natureza mostra a quem espera").
- The hero illustration is the owner's own line tracing of himself photographing (`src/ui/decor/photographer-paths.js`); keep it his drawing.
- Contact channels: Instagram @ezschwildlife, WikiAves profile, e-mail ezequielschneiderr@gmail.com (approved for publication).

## Evidence on Hand

- Real photos: `public/trails/atlantic-forest/photos/` (4 species above), plus hero/about portraits in `public/brand/`.
- Species records with facts and conservation status: `public/trails/atlantic-forest/photos/birds.json`.
- No testimonials, press, follower counts, sales, or third-party photos exist yet; do not invent them.

## Product Principles

1. **The animal in its place.** Every photo is presented where the animal lives, never as a loose thumbnail.
2. **Calm over spectacle.** Motion and sound serve attention and patience; nothing rushes the visitor.
3. **Honest records.** Only real photos, real data, real places; credit every author.
4. **One engine, many biomes.** Each new trail describes only its biome; the shared engine and design system carry the rest.
5. **Easy to wander, easy to follow.** Any visitor, birder or not, finds the next thing to look at and a way to follow the photographer.

## Accessibility & Inclusion

- Reduced motion is respected (landing animations render finished; guided tour and dive have static fallbacks).
- Touch devices get a guided tour and joystick; keyboard users get visible focus and Esc/Tab shortcuts.
