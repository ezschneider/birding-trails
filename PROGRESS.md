# PROGRESS

## Current phase
Phase 2 — Flora (critic round 2 failed; leaf-atlas rework in progress)

## Phases
- [x] 0 Foundation
- [x] 1 Terrain and atmosphere (3 critic rounds; no CRITICAL left)
- [ ] 2 Flora
- [ ] 3 Gallery
- [ ] 4 Sound, touch, guided tour
- [ ] 5 Polish
- [ ] 6 Delivery

## Decisions
- GitHub Pages enabled by user (2026-11-29); URL https://ezschneider.github.io/birding-trails/
- Versions pinned: three 0.170.0, vite 6.0.7, sharp 0.33.5, @playwright/test 1.49.1.
- Custom subagents in .claude/agents/ are registered (usable via subagent_type).
- Dockerfile installs font-dejavu so placeholder text renders.
- .gitattributes forces LF (scripts run inside Linux containers).
- Terrain: heightAt includes bridge deck (collision); heightAt.ground/groundAt excludes it (mesh).
- Stream: 2.6 m meandering channel, ends hidden behind fold mounds; scripts/check-stream.mjs validates banks.
- Wind: applyWind(material, opts) in engine/shaders/wind.js (call last; also on customDepthMaterial).
  Flora geometry carries aWindWeight attribute.
- Atmosphere preset flag canopy.shadowAware -> set true once trees cast shadows.

## Open issues
- ?bench=1 not implemented yet (Phase 5). Controls untested headless.
- CI builds inside node:22-alpine (lockfile is musl; sharp needs matching platform).
- Only one agent should run `shots`/stop `dev` at a time (parallel runs collided).

## Unresolved critic findings (Phase 2 round 2 — FAIL)
- [CRIT] canopy = flat opaque paper triangles -> engine adding procedural leaf atlas + alpha cutout + crown clusters, then flora redo
- [CRIT] ~90% trunks thin same-width poles; few buttresses -> flora
- [MAJOR] bare ground patches; signature species not readable; stream ribbon edges (atmosphere)
- [MINOR] juçara rings too white; path shadows too dark
- Perf: ~125 draw calls, ~2.5M tris on high (target <=120 / <=1.5M) -> LOD work in engine
