# Chronicle Autoclave — Manuscript Puzzle Game

A 2D HTML5 Canvas illuminated manuscript puzzle game built with plain **HTML**, **CSS**, and **JavaScript** (no build step or external dependencies required).

## Features Included

- **Main Menu (`Chronicle Autoclave`):** Parchment-styled menu with **Play**, **Level Selection** (with completion stamps & best turn counts saved in `localStorage`), **Instructions**, and **Sound** toggle, using smooth opacity/scale panel transitions.
- **DPR-aware Canvas Initialization:** Scales cleanly across standard and high-DPI displays using a logical `1200 × 750` manuscript spread coordinate space.
- **Responsive Screen Layout:** Adapts to desktop, tablet, compact landscape, and mobile viewports with `100dvh` framing, `ResizeObserver` updates, and safe-area padding.
- **Illuminated Environment & Laboratory Desk:** Procedural oak/walnut table and calfskin vellum parchment textures, leather binding with brass clasps, illuminated borders, incidental scientific sketches, flickering candlelight, inkwell & quill, magnifying lens, and steaming alchemical flask.
- **5 Playable Folios (`0`–`IV`):** Includes **Folio 0 (Tutorial Room)**, **Folio I (The First Margin)**, **Folio II (The Twin Seals)**, **Folio III (The Archive Cross)**, and **Folio IV (The Split Sanctum — 5×5 split lanes)**.
- **Interactive Autoclave & Steam Valves:** Riveted brass chamber, copper pipes, live analog `PSI` dial gauge, **Feed Valve (`[1]` / `Q`)**, **Vent Valve (`[2]` / `E`)**, and cycle-driven pressure physics (**11–17 PSI** safe band).
- **45° Optical Mirror Panels:** Rotate mirrors with `[3]`, `[4]` (`[5]`, `[6]` on Folio II+) or click/tap to align reflected beams with receiver prisms.
- **Steam Cycles, Dual Lanes & Sealed Trays:** 4-stage cycle (`Pre-Heat → Purge → Sterilize → Dry`) with timing controls (`5s` / `10s` / `15s`), **Lane A & Lane B** progress meters, and live tray status badges (`SEALED → CYCLING → STERILE ✓`).
- **Fading Marginalia Ink & Failure Conditions:** Progressive ink decay (re-ink with `[I]`), overpressure/ink-depletion failure screen (**Folio Compromised**), pause menu, instant restart (`[R]`), and victory screen (**Folio Illuminated**).

## Project Structure

```text
├── index.html        # App shell, HUD, canvas stage, and manuscript overlays
├── css/
│   └── styles.css    # Responsive layout, palette variables, parchment UI
└── js/
    ├── config.js     # Logical dimensions, theme palette, enums, bitmask helpers
    ├── textures.js   # Procedural offscreen parchment texture generator
    ├── puzzles.js    # Folio level definitions & BFS connectivity evaluator
    ├── input.js      # Unified pointer (mouse/touch) & keyboard input mapping
    ├── renderer.js   # 2D Canvas renderer, hit-testing, and debug grid overlay
    ├── engine.js     # Game loop, state machine, Web Audio foley, HUD sync
    └── main.js       # Entry point bootstrapping the engine
```

## How to Run

Open [index.html](index.html) directly in any modern browser, or serve the folder over HTTP:

```powershell
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- **Click / Tap tile:** Rotate tile 90° clockwise
- **R:** Reset current folio
- **P / Esc:** Pause / Resume
- **M:** Toggle sound effects
- **D:** Toggle canvas layout debug grid

## Adding New Manuscript Folios

Append a new entry to `FOLIOS` in `js/puzzles.js` with `id`, `numeral`, `title`, `inscription`, `marginNote`, `cols`, `rows`, and `tiles`. The renderer and footer navigation automatically adapt to grid dimensions.
