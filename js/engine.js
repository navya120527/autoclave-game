/**
 * Core game loop, state machine, responsive resize orchestration,
 * lightweight procedural Web Audio foley, and HUD synchronization.
 */
(function (root) {
  "use strict";

  const ManuscriptGame = (root.ManuscriptGame = root.ManuscriptGame || {});
  const {
    CONFIG,
    STATE,
    Puzzles,
    ManuscriptRenderer,
    InputController,
  } = ManuscriptGame;

  class SoundEffects {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }

    _ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTurn() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.065);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playSolved() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const notes = [392.0, 493.88, 587.33, 783.99];
      notes.forEach((freq, i) => {
        const now = ctx.currentTime + i * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.48);
      });
    }
  }

  class GameEngine {
    constructor(dom) {
      this.dom = dom;
      this.renderer = new ManuscriptRenderer(dom.canvas);
      this.sound = new SoundEffects();

      this.gameState = STATE.TITLE;
      this.folioIndex = 0;
      this.folio = null;
      this.status = { litSeals: 0, totalSeals: 1, solved: false };

      this.moves = 0;
      this.folioTime = 0;
      this.elapsed = 0;
      this.solveGlow = 0;

      this.rafId = null;
      this.lastTimestamp = 0;
      this.resizeObserver = null;

      this.input = new InputController(
        dom.canvas,
        () => this.renderer.getTransform(),
        {
          onPointerMove: (pt) => this._handlePointerMove(pt),
          onPointerDown: (pt) => this._handlePointerDown(pt),
          onPointerLeave: () => {
            this.renderer.hoveredIndex = -1;
          },
          onKeyDown: (key, event) => this._handleKeyDown(key, event),
        }
      );

      this._bindControls();
      this._observeResize();
      this.loadFolio(0, false);
      this.setState(STATE.TITLE);
    }

    start() {
      if (this.rafId !== null) return;
      this.lastTimestamp = performance.now();
      const tick = (now) => {
        const dt = Math.min(CONFIG.MAX_DT, Math.max(0, (now - this.lastTimestamp) / 1000));
        this.lastTimestamp = now;
        this.update(dt);
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    destroy() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
      }
      this.input.destroy();
    }

    loadFolio(index, autoPlay) {
      this.folioIndex = ((index % Puzzles.FOLIOS.length) + Puzzles.FOLIOS.length) % Puzzles.FOLIOS.length;
      this.folio = Puzzles.createFolioInstance(this.folioIndex);
      this.moves = 0;
      this.folioTime = 0;
      this.solveGlow = 0;
      this.renderer.hoveredIndex = -1;

      this.status = Puzzles.evaluateFolio(this.folio);
      this._syncHud();

      if (autoPlay) {
        this.setState(STATE.PLAYING);
      }
    }

    setState(nextState) {
      this.gameState = nextState;

      this._toggleOverlay(this.dom.overlayTitle, nextState === STATE.TITLE);
      this._toggleOverlay(this.dom.overlayPause, nextState === STATE.PAUSED);
      this._toggleOverlay(this.dom.overlaySolved, nextState === STATE.SOLVED);

      if (nextState === STATE.SOLVED) {
        this.dom.solvedSummary.textContent = `Completed ${this.folio.title} in ${this.moves} turns and ${this._formatTime(this.folioTime)}.`;
        const isLast = this.folioIndex === Puzzles.FOLIOS.length - 1;
        this.dom.btnNextFolio.textContent = isLast ? "Return to Folio I" : "Next Folio";
      }

      if (nextState === STATE.PLAYING) {
        this.dom.canvas.focus({ preventScroll: true });
      }
    }

    update(dt) {
      this.elapsed += dt;
      this.renderer.updateAmbient(dt);

      if (this.gameState === STATE.PLAYING) {
        this.folioTime += dt;
        this._updateTimerDisplay();
      }

      // Smoothly interpolate each tile's rotation angle toward target rot
      const speed = 1 - Math.exp(-16 * dt);
      for (let i = 0; i < this.folio.tiles.length; i += 1) {
        const t = this.folio.tiles[i];
        const target = t.rot * (Math.PI / 2);
        const diff = target - t.displayAngle;
        if (Math.abs(diff) > 0.001) {
          t.displayAngle += diff * speed;
        } else {
          t.displayAngle = target;
        }
      }

      // Smooth golden glow when folio is solved
      const glowTarget = this.status.solved ? 1 : 0;
      this.solveGlow += (glowTarget - this.solveGlow) * (1 - Math.exp(-4 * dt));
    }

    render() {
      this.renderer.render({
        folio: this.folio,
        elapsed: this.elapsed,
        solveGlow: this.solveGlow,
        gameState: this.gameState,
      });
    }

    rotateTile(index) {
      if (this.gameState !== STATE.PLAYING || !this.folio) return;
      const tile = this.folio.tiles[index];
      if (!tile || tile.locked || tile.type === "empty") return;

      tile.rot += 1;
      this.moves += 1;
      this.sound.playTurn();

      this.status = Puzzles.evaluateFolio(this.folio);
      this._syncHud();

      if (this.status.solved) {
        this.sound.playSolved();
        this.setState(STATE.SOLVED);
      }
    }

    _handlePointerMove(pt) {
      if (this.gameState !== STATE.PLAYING) {
        this.renderer.hoveredIndex = -1;
        this.dom.canvas.style.cursor = "default";
        return;
      }
      const idx = this.renderer.hitTestTile(this.folio, pt.x, pt.y);
      this.renderer.hoveredIndex = idx;
      const tile = idx >= 0 ? this.folio.tiles[idx] : null;
      this.dom.canvas.style.cursor =
        tile && !tile.locked && tile.type !== "empty" ? "pointer" : "default";
    }

    _handlePointerDown(pt) {
      if (this.gameState !== STATE.PLAYING) return;
      const idx = this.renderer.hitTestTile(this.folio, pt.x, pt.y);
      if (idx >= 0) {
        this.rotateTile(idx);
      }
    }

    _handleKeyDown(key, event) {
      if (key === "d") {
        this.renderer.showDebugGrid = !this.renderer.showDebugGrid;
        return;
      }
      if (key === "m") {
        this._toggleSound();
        return;
      }
      if (key === "r" && (this.gameState === STATE.PLAYING || this.gameState === STATE.PAUSED)) {
        this.loadFolio(this.folioIndex, true);
        return;
      }
      if (key === "escape" || key === "p") {
        if (this.gameState === STATE.PLAYING) {
          this.setState(STATE.PAUSED);
        } else if (this.gameState === STATE.PAUSED) {
          this.setState(STATE.PLAYING);
        }
        return;
      }
      if ((key === "enter" || key === " ") && this.gameState === STATE.TITLE) {
        event.preventDefault();
        this.setState(STATE.PLAYING);
      }
    }

    _toggleSound() {
      this.sound.enabled = !this.sound.enabled;
      this.dom.btnSound.textContent = this.sound.enabled ? "Sound: On" : "Sound: Off";
      this.dom.btnSound.setAttribute("aria-pressed", String(this.sound.enabled));
    }

    _bindControls() {
      this.dom.btnStart.addEventListener("click", () => this.setState(STATE.PLAYING));
      this.dom.btnResume.addEventListener("click", () => this.setState(STATE.PLAYING));
      this.dom.btnPause.addEventListener("click", () => {
        if (this.gameState === STATE.PLAYING) this.setState(STATE.PAUSED);
        else if (this.gameState === STATE.PAUSED) this.setState(STATE.PLAYING);
      });
      this.dom.btnReset.addEventListener("click", () => {
        if (this.gameState !== STATE.TITLE) this.loadFolio(this.folioIndex, true);
      });
      this.dom.btnPauseReset.addEventListener("click", () => this.loadFolio(this.folioIndex, true));
      this.dom.btnPauseTitle.addEventListener("click", () => this.setState(STATE.TITLE));
      this.dom.btnSound.addEventListener("click", () => this._toggleSound());

      this.dom.btnNextFolio.addEventListener("click", () => {
        this.loadFolio(this.folioIndex + 1, true);
      });
      this.dom.btnReplayFolio.addEventListener("click", () => {
        this.loadFolio(this.folioIndex, true);
      });

      this.dom.folioTabs.forEach((tab) => {
        tab.addEventListener("click", () => {
          const idx = Number(tab.dataset.folioIndex);
          this.loadFolio(idx, this.gameState !== STATE.TITLE);
        });
      });
    }

    _observeResize() {
      const syncSize = () => {
        const rect = this.dom.canvasFrame.getBoundingClientRect();
        this.renderer.resize(rect.width, rect.height);
      };

      syncSize();

      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver(syncSize);
        this.resizeObserver.observe(this.dom.canvasFrame);
      }
      window.addEventListener("resize", syncSize);
    }

    _toggleOverlay(el, show) {
      if (!el) return;
      if (show) {
        el.hidden = false;
        // Force style flush so opacity transition runs cleanly
        void el.offsetWidth;
        el.classList.add("is-visible");
      } else {
        el.classList.remove("is-visible");
        el.hidden = true;
      }
    }

    _syncHud() {
      this.dom.folioLabel.textContent = `Folio ${this.folio.numeral} · ${this.folio.title}`;
      this.dom.moves.textContent = String(this.moves);
      this.dom.seals.textContent = `${this.status.litSeals} / ${this.status.totalSeals}`;
      this.dom.inscription.textContent = this.folio.inscription;
      this._updateTimerDisplay();

      this.dom.folioTabs.forEach((tab) => {
        const idx = Number(tab.dataset.folioIndex);
        tab.classList.toggle("is-active", idx === this.folioIndex);
      });
    }

    _updateTimerDisplay() {
      this.dom.timer.textContent = this._formatTime(this.folioTime);
    }

    _formatTime(totalSeconds) {
      const secs = Math.floor(totalSeconds);
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
    }
  }

  ManuscriptGame.GameEngine = GameEngine;
})(window);
