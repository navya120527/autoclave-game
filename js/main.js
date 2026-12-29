/**
 * Application entry point — wires DOM references and boots the game engine.
 */
(function () {
  "use strict";

  function boot() {
    const dom = {
      canvas: document.getElementById("game-canvas"),
      canvasFrame: document.getElementById("canvas-frame"),
      folioLabel: document.getElementById("hud-folio-label"),
      moves: document.getElementById("stat-moves"),
      timer: document.getElementById("stat-timer"),
      seals: document.getElementById("stat-seals"),
      inscription: document.getElementById("footer-inscription"),
      btnReset: document.getElementById("btn-reset"),
      btnSound: document.getElementById("btn-sound"),
      btnPause: document.getElementById("btn-pause"),
      btnStart: document.getElementById("btn-start"),
      btnResume: document.getElementById("btn-resume"),
      btnPauseReset: document.getElementById("btn-pause-reset"),
      btnPauseTitle: document.getElementById("btn-pause-title"),
      btnNextFolio: document.getElementById("btn-next-folio"),
      btnReplayFolio: document.getElementById("btn-replay-folio"),
      overlayTitle: document.getElementById("overlay-title"),
      overlayPause: document.getElementById("overlay-pause"),
      overlaySolved: document.getElementById("overlay-solved"),
      solvedSummary: document.getElementById("solved-summary"),
      folioTabs: Array.from(document.querySelectorAll(".folio-tab")),
    };

    const engine = new window.ManuscriptGame.GameEngine(dom);
    engine.start();

    // Helpful handle for quick inspection during development
    window.gameEngine = engine;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
