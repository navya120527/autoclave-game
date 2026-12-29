/**
 * Centralized game configuration, coordinate space, theme palette, and enums.
 */
(function (root) {
  "use strict";

  const ManuscriptGame = (root.ManuscriptGame = root.ManuscriptGame || {});

  // Direction bitmasks for tile connections (clockwise rotation shifts left by 1)
  const DIR = Object.freeze({
    N: 1, // 0001
    E: 2, // 0010
    S: 4, // 0100
    W: 8, // 1000
  });

  // High-level game state machine
  const STATE = Object.freeze({
    TITLE: "title",
    PLAYING: "playing",
    PAUSED: "paused",
    SOLVED: "solved",
    FAILED: "failed",
  });

  const CONFIG = Object.freeze({
    // Logical canvas coordinate space (16:10 manuscript folio spread).
    // The renderer fits this cleanly inside any viewport size while preserving DPR sharpness.
    VIRTUAL_WIDTH: 1200,
    VIRTUAL_HEIGHT: 750,
    PAGE_MARGIN_X: 64,
    PAGE_MARGIN_Y: 42,
    MAX_DT: 0.05, // Clamp dt to keep animations stable after tab switching

    // Visual toggles
    SHOW_DEBUG_GRID: false, // Toggle at runtime with "D"
    DUST_PARTICLE_COUNT: 26,

    // Palette mirrors CSS theme tokens
    PALETTE: Object.freeze({
      deskDeep: "#1b130e",
      deskMid: "#2c1f16",
      parchmentBase: "#f4e6c9",
      parchmentShade: "#dec597",
      parchmentEdge: "#c9aa76",
      inkDark: "#2d2118",
      inkSepia: "#6c523a",
      inkChannelIdle: "#4e3c2d",
      inkChannelLit: "#b63423",
      goldLeaf: "#c9963f",
      goldBright: "#f1cf7a",
      rubricRed: "#9f3324",
      rubricDark: "#6e1f15",
      lapisAccent: "#2c4c6b",
      tileFill: "#f8eed9",
      tileLockedFill: "#efe0be",
      tileBorder: "#b59666",
    }),

    FONTS: Object.freeze({
      display: '"Cinzel", Georgia, "Times New Roman", serif',
      serif: '"Cormorant Garamond", Georgia, "Palatino Linotype", serif',
    }),
  });

  /**
   * Rotate a 4-bit direction mask clockwise by `steps` quarter-turns.
   */
  function rotateMask(mask, steps) {
    const s = ((steps % 4) + 4) % 4;
    if (s === 0) return mask & 15;
    return ((mask << s) | (mask >> (4 - s))) & 15;
  }

  ManuscriptGame.DIR = DIR;
  ManuscriptGame.STATE = STATE;
  ManuscriptGame.CONFIG = CONFIG;
  ManuscriptGame.rotateMask = rotateMask;
})(window);
