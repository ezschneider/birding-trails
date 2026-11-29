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
