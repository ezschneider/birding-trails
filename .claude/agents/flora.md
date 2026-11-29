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
