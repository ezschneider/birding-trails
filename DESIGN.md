---
name: Caderno de Trilhas
description: A field notebook you walk through — ink, watercolour and typed specimen labels on paper.
colors:
  field-paper: "#F2EEE4"
  iron-gall-ink: "#16201A"
  pencil-graphite: "#5B625C"
  contour-khaki: "#B9B29F"
  saira-teal: "#1F8A86"
  saira-teal-light: "#6FD6CF"
  stream-blue: "#3E7CA8"
  wash-rufous: "#C8642A"
  wash-ochre: "#D8A02A"
  wash-crimson: "#C21A2C"
typography:
  display:
    fontFamily: "IM Fell English, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(3rem, 0.6rem + 3.9vw, 6.25rem)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.012em"
  headline:
    fontFamily: "IM Fell English, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(2.1rem, 1.5rem + 2.4vw, 3.3rem)"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "-0.005em"
  title:
    fontFamily: "IM Fell English, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(1.75rem, 1.3rem + 1.4vw, 2.6rem)"
    fontWeight: 400
    lineHeight: 1.1
  body:
    fontFamily: "Figtree, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Courier Prime, Courier New, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  hairline: "2px"
spacing:
  gutter: "clamp(20px, 5vw, 72px)"
  gutter-wide: "max(5vw, 128px)"
  section: "clamp(72px, 10vw, 152px)"
  measure: "68ch"
components:
  button-primary:
    backgroundColor: "{colors.iron-gall-ink}"
    textColor: "{colors.field-paper}"
    rounded: "{rounded.hairline}"
    padding: "14px 26px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "#2a372e"
    textColor: "{colors.field-paper}"
  link-quiet:
    textColor: "{colors.iron-gall-ink}"
  specimen-label:
    backgroundColor: "{colors.field-paper}"
    textColor: "{colors.iron-gall-ink}"
    typography: "{typography.label}"
  notebook-panel:
    backgroundColor: "{colors.field-paper}"
    textColor: "{colors.iron-gall-ink}"
    rounded: "{rounded.hairline}"
    padding: "26px 24px 22px"
  print-mat:
    backgroundColor: "{colors.field-paper}"
    textColor: "{colors.iron-gall-ink}"
    rounded: "{rounded.hairline}"
---

# Design System: Caderno de Trilhas

## Overview

**Creative North Star: "The Field Notebook"**

Everything on the site should look like it was set down during a day in the field: a page of warm paper, iron-gall ink lines, a wash of watercolour where colour matters, and typed specimen labels for the facts. The owner's own hand is part of the system — his line tracing of himself photographing opens the site, and procedural ink branches and sketched birds grow in the margins. The notebook is personal and handmade, and it invites curiosity: every page leads to something to find.

Density is low and the rhythm unhurried: generous vertical space, left-aligned columns, one strong move per section. Colour arrives through the photographs and the watercolour washes; the interface itself stays ink-on-paper with a single teal accent. Motion belongs to the notebook's living things — lines drawing in, birds landing, the tiê-sangue guide flying ahead as you scroll — never to chrome.

Rejected outright: anything that reads as a template or SaaS product (identical card grids, soft drop shadows, gradients, pill buttons), and anything childish or cartoonish (saturated flat colour, rounded "cute" shapes, caricature).

**Key Characteristics:**
- Ink on warm paper; one teal accent; colour from photos and watercolour washes.
- IM Fell English (old natural-history books) + Figtree body + Courier Prime typed labels.
- Specimen labels with thin and double rules instead of cards; corners at most 2 px.
- Hand-drawn ink illustration (branches, birds, the photographer) with soft, irregular washes.
- Calm, purposeful motion: things draw in, land, and rest.

## Colors

Ink and paper carry the interface; a single teal marks what you can act on; watercolour washes are for illustration only.

### Primary
- **Saíra Teal** (#1F8A86): the one interactive accent — focus rings, link hovers, station dots on maps, active states. Named after the saíra-sete-cores.
- **Saíra Teal Light** (#6FD6CF): focus and hover only on dark photo areas or dark overlays, where Saíra Teal lacks contrast.

### Secondary
- **Stream Blue** (#3E7CA8): water only — streams on topographic maps, the hero's water strokes. Never a UI colour.

### Tertiary (illustration washes)
- **Wash Rufous** (#C8642A): skin and shirt washes in the hero sketch, the sabiá's belly. Used at 0.24–0.45 opacity.
- **Wash Ochre** (#D8A02A): hair, bills, warm highlights in sketches.
- **Wash Crimson** (#C21A2C): the tiê-sangue's plumage.

### Neutral
- **Field Paper** (#F2EEE4): every page and panel background, the print passe-partout.
- **Iron-Gall Ink** (#16201A): text, rules, line art, the primary button, the print frame. Never pure black.
- **Pencil Graphite** (#5B625C): secondary text, captions, data keys, quiet labels.
- **Contour Khaki** (#B9B29F): thin rules, borders, map contour lines, image placeholders.

### Named Rules
**The One Accent Rule.** Saíra Teal is the only interface accent and marks only what is interactive or selected. If something teal can't be clicked or focused, it shouldn't be teal.

**The Wash Stays in the Drawing Rule.** Rufous, ochre and crimson exist as watercolour inside illustrations, at partial opacity with irregular edges. They never fill a button, a background or a text block.

## Typography

**Display Font:** IM Fell English (with Iowan Old Style, Georgia)
**Body Font:** Figtree (with system-ui)
**Label/Mono Font:** Courier Prime (with Courier New)

**Character:** The Fell types of old natural-history books give the headings their age and warmth; Figtree keeps reading modern and calm; Courier Prime is the typewriter on the specimen label, where every fact and date lives.

### Hierarchy
- **Display** (400, clamp(3rem → 6.25rem), 1.0): the hero sentence only, max 9.5em wide, balanced.
- **Headline** (400, clamp(2.1rem → 3.3rem), 1.08): section titles (Trilhas, Encontros favoritos, Sobre mim, Vamos conversar).
- **Title** (400, clamp(1.75rem → 2.6rem), 1.1): trail names on specimen labels, notebook and print-overlay titles.
- **Body** (400/500, 1.0625rem, 1.55): paragraphs and buttons, measure ≤ 68ch (intros ≤ 46ch).
- **Label** (400, 0.875rem, 1.5): Courier field data — dates, places, lengths, EXIF, captions, footer.

### Named Rules
**The Latin in Italic Rule.** Scientific names are always italic, in Fell beside display text and in Courier inside labels.

**The Typed Facts Rule.** Any data (date, place, measurement, camera setting) is set in Courier Prime, sentence case. Tracked-out capitals appear once: the hero's DIÁRIO DE CAMPO label.

## Layout

Left-aligned single column inside a shared gutter (clamp(20px, 5vw, 72px); max(5vw, 128px) from 1100 px, leaving the side margins for ink branches). Content width caps at 1480 px (1680 px ≥ 1800, 1900 px ≥ 1920). Sections are separated by clamp(72px, 10vw, 152px) of paper, not by rules or backgrounds.

- Hero: full viewport; type on the left, the owner's sketch anchored bottom-right; on phones and portrait tablets the sketch sits above the type.
- Trails: one large map plate (≈ 8/12) beside its specimen label (≈ 4/12) per trail; stacks on mobile.
- Featured encounters: an asymmetric notebook spread that adapts to the number of real photos (diptych of different sizes for two).
- About: portrait ≈ 5/12, text ≈ 6/12.
- Breakpoints verified at 390 / 768 / 1440 / 1920 / 2560.

## Elevation & Depth

Flat. Depth comes from paper, ink and layering of illustration, not from shadows. Panels and labels sit on the page with thin Contour Khaki rules; the print overlay darkens the scene with an ink veil (rgba(22, 32, 26, .93)) and frames the photo in an ink frame and paper mat. A paper-grain overlay below 2% opacity gives the page its tooth.

### Named Rules
**The No-Shadow Rule.** No drop shadows on cards, buttons or panels. The only "shadows" are 1 px hairline outlines (box-shadow 0 0 0 1px) that act as borders.

## Shapes

Square and printed: corners are at most 2 px everywhere (buttons, plates, photos, panels). Structure is drawn with rules — a 3 px double rule opens a specimen label or a notebook panel, 1 px rules separate rows. Organic shapes belong only to the illustration layer (leaves, birds, branches, washes with displaced edges).

## Components

### Buttons
- **Shape:** squared (2px).
- **Primary:** Iron-Gall Ink fill, Field Paper text, Figtree 500 1.0625rem, 14px 26px padding, 48px min height. One per view.
- **Hover / Focus:** hover deepens to #2a372e; focus is a 3px Saíra Teal outline, 3px offset.
- **Quiet link (secondary):** ink text with a Contour Khaki underline (1px, offset .3em) that darkens to ink on hover.

### Specimen Label (signature)
Typed museum label beside each trail map: a 3px double Contour Khaki top rule, the trail name in Title Fell, then Courier rows (key in Pencil Graphite, value in ink) separated by 1px rules, ending in a quiet "Entrar na trilha" link that turns Saíra Teal on hover.

### Map Plate (signature)
The trail's watercolour topographic map on paper inside a 1px Contour Khaki border (2px corners), with the dashed ink trail and teal station dots; the border darkens to Pencil Graphite on hover and the label's focus draws a teal outline around the plate.

### Framed Print (signature)
A photo opens as a print: ink frame, Field Paper passe-partout, and a wider right margin carrying the camera data as a specimen label (Fell title, italic Latin name, double rule, Courier rows).

### Notebook Panel
Trail HUD dialogs (field notebook, settings): Field Paper panel, 1px Contour Khaki border with a 3px double top rule, Fell title, Courier summary; segmented options separated by ink hairlines, the selected option inverted to ink.

### Ink Illustration (signature)
Procedural ink branches with leaves, sketched Atlantic Forest birds that fly in and perch, and the owner's line drawing of himself photographing — ink strokes drawn in with DrawSVG, then watercolour washes fade in with irregular (displaced) edges. Birds idle with small head turns and tail flicks.

## Do's and Don'ts

### Do:
- **Do** keep the interface ink-on-paper (#16201A on #F2EEE4) and let photographs and washes bring the colour.
- **Do** set every fact, date, place and camera setting in Courier Prime, sentence case.
- **Do** separate data with thin (1px) and double (3px) Contour Khaki rules instead of boxes.
- **Do** keep illustration hand-made: the owner's tracing, ink branches, sketched birds with watercolour washes.
- **Do** make motion answer the visitor (scrolling, opening, entering) and respect prefers-reduced-motion with finished, still frames.

### Don't:
- **Don't** use template/SaaS patterns: identical card grids, soft drop shadows, gradients, pill-shaped buttons, numbered feature rows.
- **Don't** go childish or cartoonish: saturated flat fills, bubbly rounded shapes, caricature illustration.
- **Don't** round corners beyond 2px or add shadows to lift elements.
- **Don't** use Saíra Teal for anything that isn't interactive or selected, or Stream Blue outside water.
- **Don't** add tracked-out uppercase labels above sections; the hero's DIÁRIO DE CAMPO is the only one.
