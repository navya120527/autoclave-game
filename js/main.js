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
      pressure: document.getElementById("stat-pressure"),
      ink: document.getElementById("stat-ink"),
      autoclaveStatus: document.getElementById("stat-autoclave"),
      cycleProgressFill: document.getElementById("cycle-progress-fill"),
      laneAFill: document.getElementById("lane-a-fill"),
      laneAPct: document.getElementById("lane-a-pct"),
      laneBFill: document.getElementById("lane-b-fill"),
      laneBPct: document.getElementById("lane-b-pct"),
      btnCycleToggle: document.getElementById("btn-cycle-toggle"),
      btnCycleNext: document.getElementById("btn-cycle-next"),
      selectCycleDuration: document.getElementById("select-cycle-duration"),
      cycleSterileStatus: document.getElementById("cycle-sterile-status"),
      cycleStageEls: Array.from(document.querySelectorAll(".cycle-stage")),
      inscription: document.getElementById("footer-inscription"),

      // HUD buttons
      btnMenu: document.getElementById("btn-menu"),
      btnReset: document.getElementById("btn-reset"),
      btnSound: document.getElementById("btn-sound"),
      btnPause: document.getElementById("btn-pause"),

      // Main menu overlay & sub-views
      overlayTitle: document.getElementById("overlay-title"),
      menuViewHome: document.getElementById("menu-view-home"),
      menuViewLevels: document.getElementById("menu-view-levels"),
      menuViewInstructions: document.getElementById("menu-view-instructions"),
      levelGrid: document.getElementById("level-grid"),
      btnStart: document.getElementById("btn-start"),
      btnOpenLevels: document.getElementById("btn-open-levels"),
      btnOpenInstructions: document.getElementById("btn-open-instructions"),
      btnMenuSound: document.getElementById("btn-menu-sound"),
      menuSoundLabel: document.getElementById("menu-sound-label"),
      btnLevelsBack: document.getElementById("btn-levels-back"),
      btnInstructionsBack: document.getElementById("btn-instructions-back"),
      btnInstructionsPlay: document.getElementById("btn-instructions-play"),

      // Pause overlay
      overlayPause: document.getElementById("overlay-pause"),
      btnResume: document.getElementById("btn-resume"),
      btnPauseReset: document.getElementById("btn-pause-reset"),
      btnPauseLevels: document.getElementById("btn-pause-levels"),
      btnPauseTitle: document.getElementById("btn-pause-title"),

      // Solved overlay
      overlaySolved: document.getElementById("overlay-solved"),
      solvedSummary: document.getElementById("solved-summary"),
      btnNextFolio: document.getElementById("btn-next-folio"),
      btnReplayFolio: document.getElementById("btn-replay-folio"),
      btnSolvedMenu: document.getElementById("btn-solved-menu"),

      // Failure overlay
      overlayFailed: document.getElementById("overlay-failed"),
      failedSummary: document.getElementById("failed-summary"),
      btnRetryFailed: document.getElementById("btn-retry-failed"),
      btnFailedMenu: document.getElementById("btn-failed-menu"),

      folioTabs: Array.from(document.querySelectorAll(".folio-tab")),
    };

    const engine = new window.ManuscriptGame.GameEngine(dom);
    engine.start();

    window.gameEngine = engine;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
