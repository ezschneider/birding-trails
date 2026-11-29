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
