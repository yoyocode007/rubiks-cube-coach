# Cube Buddy — 3×3 Rubik's Cube Coach (Offline iPad PWA)

A dedicated, kid-friendly, **100% offline-capable iPad PWA** designed to teach a 4th grader how to solve a 3×3 Rubik's Cube from scratch — combining a full 7-step interactive 3D tutorial with a deterministic **"I'm Stuck!"** camera-assisted Live Helper.

- **100% Offline, Static & Kid-Safe:** Zero ads, zero tracking, zero backend, zero API keys, and zero external CDN requests. All libraries (including Three.js) are bundled locally and precached by the Service Worker.
- **Install on iPad:** Open the GitHub Pages URL in iPad Safari → tap **Share** → **Add to Home Screen**. Works offline even in Airplane Mode, in both landscape (`1024×768`) and portrait (`768×1024`).

## Features
1. **Interactive 60fps 3D Rubik's Cube** — Touch-rotatable beveled cubies, animated layer turns with 3D curved directional turn arrows, active-piece focus highlighting, Slow (`0.5×`) & Normal (`1×`) playback, Back / Replay / Next controls, plain-English move cues, and an optional standard notation (`R U R' U'`) toggle.
2. **Full 7-Step Beginner's Method Tutorial** — (1) The Daisy, (2) White Cross, (3) White Corners, (4) Middle Layer Edges, (5) Yellow Cross, (6) Yellow Edges, (7) Yellow Corners — with interactive *"My cube looks like THIS"* visual case cards, *"Practice This Step"* mini-scrambles, and saved stars/badges in `localStorage`.
3. **4-Move Trigger Drill** — Muscle-memory trainer for the Right Trigger (`R U R' U'`) and Left Trigger (`L' U' L U`) featuring the **Magic 6× Loop** counter.
4. **"I'm Stuck!" Live Helper / Rescue Mode** —
   - Guided 6-face iPad rear-camera scanner (`playsInline`/`muted`, 3×3 alignment grid, explicit tilt/orientation prompts between faces).
   - Lighting-resilient **CIELAB + CIEDE2000** color classification calibrated against the cube's 6 scanned center tiles, plus 1-tap sticker correction and a full **Paint My Cube** manual fallback.
   - Complete **Cube Validity & Parity Checker** (centers, chirality, sticker counts, pieces, edge flip, corner twist, permutation parity) with kid-friendly diagnostics.
   - **Deterministic Beginner's Method Solver** (verified 100% across 1,500+ random legal scrambles) that detects the exact beginner stage and coaches step-by-step to solved.
   - **Hands-Free iPad Voice Coach** via Web Speech API (`speechSynthesis`) + large Next / Repeat / Back buttons + optional voice commands (`"Next"`, `"Repeat"`, `"Back"`) with graceful Safari fallback.

## Development & Verification

```bash
npm install
npm test        # Runs Vitest suite (move mechanics, parity, CIELAB, 1,500-scramble solver, curriculum)
npm run build   # Type-checks and builds static offline PWA + precache sw.js into dist/
npm run preview # Local preview server
```
