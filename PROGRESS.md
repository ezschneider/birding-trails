# PROGRESS

## Current phase
Phase 2 — Flora (next). flora-kit + scatter already built (not yet seen in a scene).

## Phases
- [x] 0 Foundation
- [x] 1 Terrain and atmosphere (3 critic rounds; no CRITICAL left)
- [ ] 2 Flora
- [ ] 3 Gallery
- [ ] 4 Sound, touch, guided tour
- [ ] 5 Polish
- [ ] 6 Delivery

## Decisions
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
- GitHub Pages must be enabled manually by the user (Settings > Pages > Source: GitHub Actions).
- Only one agent should run `shots`/stop `dev` at a time (parallel runs collided).

## Unresolved critic findings (Phase 1 round 3)
- [MAJOR] god rays read as thin hard streaks on ground; horizontal sky streak in view 5 -> atmosphere
- [MAJOR] near stream water blown out white in view 2 (specular/fresnel) -> atmosphere (water shader)
- [MINOR] smeared foreground ground (litter should help); view 3 fog too dense; sun halo large
- [MINOR] home card label/cover placeholder -> gallery (Phase 3)
