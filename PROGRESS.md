# PROGRESS

## Current phase
Phase 5 — Polish (next): flora adopts zones+backdrop, Phase 2 MAJORs, perf, critic loop

## Phases
- [x] 0 Foundation
- [x] 1 Terrain and atmosphere (3 critic rounds; no CRITICAL left)
- [x] 2 Flora (3 critic rounds; leaf atlas)
- [x] 3 Gallery (stations by habitat, overlay, notebook, ?station=N&open=1&notebook=1)
- [x] 4 Sound, touch, guided tour, corridor (scripts/test-tour.mjs all PASS)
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
- USER DECISION (2026-11-29): restrict walkable area to a corridor (~8-10 m from trail axis, wider at bridge/stations, soft push-back). Detail zones: 0-15 m full, 15-40 m reduced density + far LOD, >40 m painted backdrop cards (procedural forest silhouettes, layered in fog). Terrain mesh dense only near trail. Apply after Phase 3.
- CI builds inside node:22-alpine (lockfile is musl; sharp needs matching platform).
- Water station sits at the bridge (out of data order); guided tour should visit stations in trail order.
- Terrain adaptive mesh: 819k -> 257k tris. Zones (near<15, mid<40, far) + backdrop cards available; flora not yet using them.
- Only one agent should run `shots`/stop `dev` at a time (parallel runs collided).

## Unresolved critic findings (Phase 2 round 3 — PASS, carry to Phase 5)
- [MAJOR] canopy single flat layer; trunks still evenly spaced/similar -> flora (3 tiers, emergents, clustering)
- [MAJOR] ground flat-shaded faceted slabs (v1 left bank), needs litter texture/normal detail -> atmosphere
- [MAJOR] stream still reads hard-edged teal tube (v3/v4) -> atmosphere (water)
- [MAJOR] trunks flat faces, no bark; pale buttress triangles at distance -> flora
- [MINOR] path litter floating discs; few epiphytes/tree ferns visible; home card placeholder
- Engine bug: createFoliageMaterial overrides onBeforeCompile without chaining shared-uniform installer (worked around in flora/common.js makeFoliage)
- Perf: 113-133 draw calls, 1.8-2.2M tris high (terrain ~0.8M) -> Phase 5
