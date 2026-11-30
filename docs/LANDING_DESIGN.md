# Landing page design plan ("caderno de campo")

Source brief: `LANDING_PROMPT.md`. This file is the agreed design system for the home route
`#/`. Brief wins where it is explicit; this plan fills the free axes.

## Subject, audience, job
- Subject: Ezequiel Schneider Reinholtz, a data scientist who photographs birds (and the odd
  lizard) as a beginner hobby around Domingos Martins, ES. Honest, unhurried, not a pro brand.
- Audience: friends, birders (WikiAves/Instagram), curious visitors.
- Primary job: invite the visitor into a trail map; secondary: show a few favourite photos and
  who is behind them.

## Color (tokens on :root)
| token | hex | use |
|---|---|---|
| `--paper` | `#F2EEE4` | page background, map paper |
| `--ink` | `#16201A` | text, rules, trail line on maps |
| `--graphite` | `#5B625C` | secondary text, captions |
| `--contour` | `#B9B29F` | contour lines, thin rules, borders |
| `--saira` | `#1F8A86` | the single accent: links, focus ring, station dots, active states |
| `--stream` | `#3E7CA8` | water on maps only |
No terracotta/clay, no gradients except the hero legibility scrim. Colour enters through photos.

## Type
- Display: **IM Fell English** (+ italic) — the Fell types of old natural-history books.
  Headings, hero title, trail names; italic for scientific names everywhere.
- Body: **Figtree** 400/500, 17–18 px, line-height 1.55, measure ≤ 68ch.
- Field data: **Courier Prime** — typewriter specimen labels: dates, coordinates, lengths,
  captions, EXIF. Sentence case, small size (13–14 px), never tracked-out caps except the
  hero label the brief pins.
- Self-host via Fontsource, latin subset, `font-display: swap`, preload the hero title face.
- Scale (1.25 ratio from 17 px): 13 / 17 / 21 / 27 / 33 / 42 / 52 / 72+ (hero clamp).

## Layout
```
HERO (100svh, B&W photo full-bleed, photographer on the right)
| DIÁRIO DE CAMPO · DOMINGOS MARTINS, ES          (Courier, small)
| Trilhas de quem                                  (Fell, huge, 2 lines)
| para para ouvir
| subtitle (Figtree, 1 short paragraph)
| [Escolher uma trilha]  Sobre mim                 (button + text link)
|                                          scroll cue ─┘ (thin contour line, not an arrow)

TRILHAS — one big "map plate" per trail, not a card grid
| heading (Fell) + one-line intro
| ┌──────────── topo map (≈ 8/12 cols) ────────────┐ ┌ specimen label ┐
| │ contours, stream, dashed trail, station dots   │ │ Mata Atlântica │
| │ north arrow, scale bar                         │ │ 0,4 km · 6 sp. │
| └────────────────────────────────────────────────┘ └ Domingos M., ES┘
| (stacks on mobile: map then label)

ENCONTROS FAVORITOS — only real, featured photos; layout adapts to count
| 2 photos → diptych of different sizes; 3–6 → asymmetric notebook spread
| caption under each in Courier: nome · Nome científico · lugar · data

SOBRE MIM — portrait left (≈5/12), text right (≈6/12), left-aligned
| bio paragraph(s) · equipment line in Courier · no numeric stats row

CONTATO — three plain links (Instagram, WikiAves, e-mail) + footer credits
```
Left-aligned text throughout; generous vertical rhythm (multiples of 8 px; sections ≈ 120–160 px
apart on desktop, 72–96 px on mobile). Breakpoints checked at 390 / 768 / 1440 / 2560.

## Principles
1. Spend boldness once: the topographic map and the dive into it. Everything else is quiet.
2. Specimen labels, not SaaS cards: data blocks look like typed museum labels (Courier, thin
   rule, no shadows, no rounded corners beyond 2 px).
3. Only real content: featured photos are only the owner's real photos; no fake stats.
4. Motion answers actions (map hover, entering the map). Ambient motion only: hero slow zoom
   (brief) — nothing else animates on load. `prefers-reduced-motion` → simple fades.
5. Paper grain overlay ≤ 2% opacity; thin `--contour` rules; no glassmorphism.

## Review against defaults (what changed and why)
- Cream + serif is pinned by the brief, so the difference comes from IM Fell (natural-history
  heritage) instead of Fraunces/Cormorant, turquoise saíra accent instead of clay, and Courier
  Prime specimen labels instead of generic mono.
- Dropped: eyebrow label on every section (only the hero keeps the brief's label), "→" on links,
  numbered markers, identical card grid (single map plate + label instead), stats row (owner is
  a beginner hobbyist; a small number in big type would misrepresent the site's intent).
