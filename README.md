# Cube Buddy — 3×3 Rubik's Cube Coach (8-Step EasiestSolve Edition)

A kid-friendly, **100% offline-capable iPad PWA** designed to teach a 4th grader how to solve a 3×3 Rubik's Cube from scratch using the playful **8-Step EasiestSolve Method** ([EasiestSolve.com](https://easiestsolve.com/)) — combining animated 3D lessons, official per-step YouTube video links, a rhythmic **Pattern & Chant Drill**, and a deterministic **"I'm Stuck!"** camera-assisted Live Helper with Voice Coach.

## Live App (Install on iPad)
1. Open **`https://yoyocode007.github.io/rubiks-cube-coach/`** in **iPad Safari**.
2. Tap **Share → Add to Home Screen** to install as a full-screen offline iPad app.

## Features
- **Interactive 60fps 3D Rubik's Cube (Three.js, bundled locally):** Touch-rotatable beveled 3D cube with directional curved arrows (amber outer turns, emerald middle slices for the Step 4 *Delicious Sandwich*, sky-blue whole-cube tilts), **Focus Mode** piece masking, **Peek Bottom** toggle, Slow (0.5×) / Normal (1×) playback, plain-English kid cues, and an optional standard cube notation toggle (`R U R'`).
- **Full 8-Step EasiestSolve Curriculum + Official YouTube Links:**
  1. **The Daisy** (*Park the 4 White Cars around the Yellow House*)
  2. **The White Plus** (*Match petal tips & flip 180°*)
  3. **Find the Lost Dogs** (*White Plus on top — hide the dog, farmer down, dog smells farmer, go home!*)
  4. **ABC's** (*Yellow in front — Away, Bottom, Column, Delicious Sandwich, Everything Up, Fix Your Whites!*)
  5. **The Furry Yellow Plus** (*"F-U-R clockwise, U-R-F counter-clockwise!"*)
  6. **The Yellow Fish** (*Feed the fish — "Clock, Clock, Counter — Clock, Clock, FLIP, Counter!"*)
  7. **Thumbs Up For Final Corners** (*Left thumb anchor — match all 4 corner pairs!*)
  8. **Final Move: "Finish Him!"** (*Solved side in back — win the cube!*)
  - Each step includes stage-accurate 3D walkthroughs, interactive *"My cube looks like THIS"* cards, an offline-safe outbound YouTube video button (no embedded trackers or iframes), practice mini-scrambles, and `localStorage` stars.
- **Pattern & Chant Drill:** Hands-on rhythm pad with magic loops back to solved (`6×` for Lost Dog, FUR-URF, and Yellow Fish; `3×` for Thumbs Up and Finish Him!).
- **"I'm Stuck!" Live Helper (Deterministic, Zero Hallucinations):**
  - Guided 6-face rear-camera iPad scanner with 3×3 grid, lighting-resilient CIELAB + CIEDE2000 relative color detection, 1-tap sticker correction, and a full Manual Paint-the-Cube mode.
  - Full mathematical validity checker (sticker counts, piece validity, edge flip, corner twist, and permutation parity) with kid-friendly diagnostics.
  - Deterministic 8-step EasiestSolve solver (verified 100% across 1,500+ random legal scrambles with zero infinite loops) + hands-free Web Speech API Voice Coach.
- **100% Offline, Static & Kid-Safe:** Zero ads, zero tracking, zero CDN requests, zero backend. All assets are precached by a generated Service Worker.

## Local Development & Verification
```bash
npm install
npm test        # Vitest suite (cube mechanics, 1,500-scramble solver, 8-step curriculum, parity, CIELAB)
npm run lint    # oxlint
npm run build   # TypeScript check + Vite production bundle + offline Service Worker
```
