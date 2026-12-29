/**
 * Core game loop, state machine, smooth main menu navigation,
 * persistent folio progress/sound preferences, responsive resize orchestration,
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

  const STORAGE_KEY = "chronicle-autoclave-state-v1";

  class SoundEffects {
    constructor(initialEnabled) {
      this.enabled = initialEnabled !== undefined ? Boolean(initialEnabled) : true;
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

    playPageFlip() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.055);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    playValve(isOpen) {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(isOpen ? 190 : 130, now);
      osc.frequency.exponentialRampToValueAtTime(isOpen ? 95 : 70, now + 0.14);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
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

      this.progress = this._loadProgress();
      this.sound = new SoundEffects(this.progress.soundEnabled);

      this.gameState = STATE.TITLE;
      this.menuView = "home";
      this.folioIndex = 0;
      this.folio = null;
      this.status = { litSeals: 0, totalSeals: 1, solved: false };

      this.moves = 0;
      this.folioTime = 0;
      this.elapsed = 0;
      this.solveGlow = 0;
      this.autoclavePressure = 0; // Normalized 0..1 (maps to 0..22 PSI)
      this.pressurePsi = 0;
      this.valveAngle = 0;
      this.valves = [
        { open: false, angle: 0, targetAngle: 0, flash: 0 },
        { open: false, angle: 0, targetAngle: 0, flash: 0 },
      ];
      this.mirrors = [
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
      ];
      this.cycleStages = ["Pre-Heat", "Purge", "Sterilize", "Dry"];
      this.cycleStageIndex = 0;
      this.cycleElapsed = 0;
      this.cycleDuration = 10;
      this.cycleRunning = false;
      this.cycleComplete = false;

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
      this._syncSoundUi();
      this.loadFolio(0, false);
      this._renderLevelGrid();
      this.setMenuView("home", true);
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
      this.renderer.hoveredValveIndex = -1;
      this.renderer.hoveredMirrorIndex = -1;

      // Reset valves & mirror angles cleanly for each folio
      this.valveAngle = 0;
      this.valves = [
        { open: false, angle: 0, targetAngle: 0, flash: 0 },
        { open: false, angle: 0, targetAngle: 0, flash: 0 },
      ];
      this.mirrors = [
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
        { step: 0, angle: 0, targetAngle: 0, flash: 0 },
      ];

      // Reset chamber pressure & steam cycle on new folio load
      this.pressurePsi = 0;
      this.autoclavePressure = 0;
      this.cycleStageIndex = 0;
      this.cycleElapsed = 0;
      this.cycleRunning = false;
      this.cycleComplete = false;
      this.traySterilized = false;
      this.inkLevel = 100;
      this.laneAProgress = 0;
      this.laneBProgress = 0;
      // Tighter default cycle timing on Level 2+ (Folio II, III, IV), standard 10s on 0/I
      this.cycleDuration = this.folioIndex >= 2 ? 5 : 10;
      if (this.dom.selectCycleDuration) {
        this.dom.selectCycleDuration.value = String(this.cycleDuration);
      }
      this._syncCycleUi();
      this._syncInkDisplay();
      this._syncLaneUi();
      this._updatePressureDisplay();

      this.status = Puzzles.evaluateFolio(this.folio);
      this._syncHud();
      this._renderLevelGrid();

      if (autoPlay) {
        this.setState(STATE.PLAYING);
      }
    }

    setState(nextState) {
      this.gameState = nextState;

      this._toggleOverlay(this.dom.overlayTitle, nextState === STATE.TITLE);
      this._toggleOverlay(this.dom.overlayPause, nextState === STATE.PAUSED);
      this._toggleOverlay(this.dom.overlaySolved, nextState === STATE.SOLVED);
      this._toggleOverlay(this.dom.overlayFailed, nextState === STATE.FAILED);

      if (nextState === STATE.TITLE) {
        this._renderLevelGrid();
      }

      if (nextState === STATE.FAILED && this.dom.failedSummary) {
        this.dom.failedSummary.textContent =
          this.failureReason || "Pressure limit or ink timing condition was violated.";
      }

      if (nextState === STATE.SOLVED) {
        this.dom.solvedSummary.textContent = `Completed ${this.folio.title} in ${this.moves} turns and ${this._formatTime(this.folioTime)}.`;
        const isLast = this.folioIndex === Puzzles.FOLIOS.length - 1;
        this.dom.btnNextFolio.textContent = isLast ? "Return to Folio I" : "Next Folio";
      }

      if (nextState === STATE.PLAYING) {
        this.dom.canvas.focus({ preventScroll: true });
      }
    }

    setMenuView(view, silent) {
      const valid = view === "levels" || view === "instructions" ? view : "home";
      this.menuView = valid;
      this.dom.overlayTitle.dataset.menuView = valid;

      const views = [
        { name: "home", el: this.dom.menuViewHome },
        { name: "levels", el: this.dom.menuViewLevels },
        { name: "instructions", el: this.dom.menuViewInstructions },
      ];
      views.forEach((v) => {
        if (!v.el) return;
        const active = v.name === valid;
        v.el.classList.toggle("is-active", active);
        v.el.setAttribute("aria-hidden", String(!active));
      });

      if (valid === "levels") {
        this._renderLevelGrid();
      }
      if (!silent) {
        this.sound.playPageFlip();
      }
    }

    openMainMenu(view) {
      this.setMenuView(view || "home", true);
      this.setState(STATE.TITLE);
      this.sound.playPageFlip();
    }

    update(dt) {
      this.elapsed += dt;
      this.renderer.updateAmbient(dt);

      if (this.gameState === STATE.PLAYING) {
        this.folioTime += dt;
        this._updateTimerDisplay();
        this._updateTutorialHint();

        // Marginalia ink progressively fades (faster on Level 2+ for tighter timing)
        if (!this.status.solved && !this.cycleComplete) {
          const fadeRate = this.folioIndex >= 2 ? 2.6 : 1.4;
          this.inkLevel = Math.max(0, this.inkLevel - fadeRate * dt);
          this._syncInkDisplay();

          if (this.inkLevel <= 0 && this.folioIndex >= 2) {
            this.cycleRunning = false;
            this.failureReason = `Marginalia ink depleted before ${this.folio.title} could be sterilized (${this.moves} turns, ${this._formatTime(this.folioTime)}).`;
            this.setState(STATE.FAILED);
          }
        }

        // Critical overpressure violation (> 21.8 PSI) triggers failure screen
        if (!this.status.solved && this.pressurePsi >= 21.8) {
          this.cycleRunning = false;
          this.failureReason = `Critical overpressure reached (${this.pressurePsi.toFixed(1)} PSI). Open Vent Valve [2] earlier to stay within 11–17 PSI.`;
          this.setState(STATE.FAILED);
        }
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

      // Cycle-driven pressure control physics (safe band: 11–17 PSI, max: 22 PSI)
      if (this.gameState === STATE.PLAYING) {
        const feedOpen = this.valves[0].open;
        const ventOpen = this.valves[1].open;
        let rate = 0;

        if (this.status.solved) {
          rate = (15.0 - this.pressurePsi) * 2.2;
        } else {
          // Natural ambient boiler heat drift proportional to connected seals
          const sealHeat = 0.35 + (this.status.totalSeals > 0 ? (this.status.litSeals / this.status.totalSeals) * 0.95 : 0);
          rate += sealHeat;
          if (feedOpen) rate += 3.4;
          if (ventOpen) rate -= 3.8;
          // Gentle cycle oscillation to keep pressure control active
          rate += Math.sin(this.elapsed * 0.85) * 0.45;
        }

        this.pressurePsi = Math.max(0, Math.min(22, this.pressurePsi + rate * dt));
        this.autoclavePressure = this.pressurePsi / 22;
        this._updatePressureDisplay();

        // Advance active steam sterilization cycle timer
        if (this.cycleRunning && !this.cycleComplete) {
          this.cycleElapsed += dt;
          if (this.cycleElapsed >= this.cycleDuration) {
            this.advanceCycleStage();
          } else {
            this._syncCycleUi();
          }
        }

        // Advance separate Lane A & Lane B targets while inside the 11–17 PSI safe band
        const inSafe = this.pressurePsi >= 11 && this.pressurePsi <= 17;
        if (inSafe || this.status.solved) {
          const laneARate = this.status.solved ? 18 : 6.5;
          const laneBRate = this.status.solved ? 18 : (this.status.litSeals > 0 ? 7.5 : 4.5);
          this.laneAProgress = Math.min(100, this.laneAProgress + laneARate * dt);
          this.laneBProgress = Math.min(100, this.laneBProgress + laneBRate * dt);
          this._syncLaneUi();
        }
      } else if (this.status.solved) {
        this.pressurePsi += (15.0 - this.pressurePsi) * (1 - Math.exp(-3 * dt));
        this.autoclavePressure = this.pressurePsi / 22;
      }

      if (this.gameState === STATE.PLAYING && this.autoclavePressure > 0.08) {
        this.valveAngle += dt * (0.4 + this.autoclavePressure * 1.1);
      }

      // Smooth individual steam valve wheel turns & activation flash decay
      const valveLerp = 1 - Math.exp(-12 * dt);
      for (let i = 0; i < this.valves.length; i += 1) {
        const v = this.valves[i];
        v.angle += (v.targetAngle - v.angle) * valveLerp;
        if (v.open && this.gameState === STATE.PLAYING) {
          v.targetAngle += dt * (i === 0 ? 1.4 : -1.2);
        }
        v.flash = Math.max(0, v.flash - dt * 2.1);
      }

      // Smooth 45-degree optical mirror rotations & flash decay
      const mirrorLerp = 1 - Math.exp(-14 * dt);
      for (let i = 0; i < this.mirrors.length; i += 1) {
        const mr = this.mirrors[i];
        mr.angle += (mr.targetAngle - mr.angle) * mirrorLerp;
        mr.flash = Math.max(0, mr.flash - dt * 2.4);
      }
    }

    rotateMirror(index) {
      if (this.gameState !== STATE.PLAYING) return;
      const mr = this.mirrors[index];
      if (!mr) return;
      mr.step += 1;
      mr.targetAngle = mr.step * (Math.PI / 4); // Exact 45° increment
      mr.flash = 1;
      this.sound.playTurn();
    }

    toggleValve(index) {
      if (this.gameState !== STATE.PLAYING) return;
      const v = this.valves[index];
      if (!v) return;
      v.open = !v.open;
      v.targetAngle += v.open ? Math.PI * 0.75 : -Math.PI * 0.75;
      v.flash = 1;
      this.sound.playValve(v.open);
      this._syncHud();
    }

    render() {
      const info = this._getAutoclaveStatus();
      const band = this._getPressureBand();
      this.renderer.render({
        folio: this.folio,
        elapsed: this.elapsed,
        solveGlow: this.solveGlow,
        gameState: this.gameState,
        autoclave: {
          statusCode: info.code,
          statusLabel: info.label,
          pressure: this.autoclavePressure,
          pressurePsi: this.pressurePsi,
          band,
          litSeals: this.status.litSeals,
          totalSeals: this.status.totalSeals,
          cycleRunning: this.cycleRunning,
          cycleComplete: this.cycleComplete,
          traySterilized: this.traySterilized || this.status.solved,
          valveAngle: this.valveAngle,
          valves: this.valves,
        },
        mirrors: this.mirrors,
        inkLevel: this.inkLevel,
        cycleInfo: {
          stageName: this.cycleStages[this.cycleStageIndex],
          stageIndex: this.cycleStageIndex,
          stageCount: this.cycleStages.length,
          running: this.cycleRunning,
          complete: this.cycleComplete,
          remainingSec: Math.max(0, Math.ceil((this.cycleStages.length - this.cycleStageIndex - 1) * this.cycleDuration + Math.max(0, this.cycleDuration - this.cycleElapsed))),
          inkRate: this.folioIndex >= 2 ? 2.6 : 1.4,
        },
      });
    }

    _getPressureBand() {
      if (this.pressurePsi > 17) return "high";
      if (this.pressurePsi >= 11) return "safe";
      return "low";
    }

    _updatePressureDisplay() {
      if (!this.dom.pressure) return;
      const band = this._getPressureBand();
      const warning = band === "high" ? " !" : "";
      this.dom.pressure.textContent = `${this.pressurePsi.toFixed(1)} PSI${warning}`;
      const pill = this.dom.pressure.closest(".stat-pill--pressure");
      if (pill) pill.dataset.band = this.pressurePsi > 0.2 ? band : "idle";
    }

    _getAutoclaveStatus() {
      if (this.status.solved) {
        return { code: "sterilized", label: "Sterilized", short: "Sterilized" };
      }
      if (this.gameState === STATE.PAUSED) {
        return { code: "paused", label: "Hold · Paused", short: "Paused" };
      }
      if (this.pressurePsi > 17 && this.gameState === STATE.PLAYING) {
        return { code: "overpressure", label: "Overpressure!", short: "High PSI" };
      }
      if (this.status.litSeals > 0) {
        return { code: "active", label: "Steam Flowing", short: "Active" };
      }
      if (this.pressurePsi >= 11 && this.gameState === STATE.PLAYING) {
        return { code: "active", label: "In Safe Band", short: "Safe Band" };
      }
      if (this.moves > 0 && this.gameState === STATE.PLAYING) {
        return { code: "pressurizing", label: "Pressurizing", short: "Pressurizing" };
      }
      return { code: "standby", label: "Standby", short: "Standby" };
    }

    rotateTile(index) {
      if (this.gameState !== STATE.PLAYING || !this.folio) return;
      const tile = this.folio.tiles[index];
      if (!tile || tile.locked || tile.type === "empty") return;

      tile.rot += 1;
      this.moves += 1;
      this.sound.playTurn();

      // Reset chamber pressure & steam cycle on new folio load
      this.pressurePsi = 0;
      this.autoclavePressure = 0;
      this.cycleStageIndex = 0;
      this.cycleElapsed = 0;
      this.cycleRunning = false;
      this.cycleComplete = false;
      this.traySterilized = false;
      this.inkLevel = 100;
      this.laneAProgress = 0;
      this.laneBProgress = 0;
      // Tighter default cycle timing on Level 2+ (Folio II, III, IV)
      if (this.folioIndex >= 2) {
        this.cycleDuration = 5;
        if (this.dom.selectCycleDuration) this.dom.selectCycleDuration.value = "5";
      }
      this._syncCycleUi();

      this.status = Puzzles.evaluateFolio(this.folio);
      this._syncHud();

      if (this.status.solved) {
        this._recordSolved(this.folio.id, this.moves, this.folioTime);
        this.sound.playSolved();
        this.setState(STATE.SOLVED);
      }
    }

    _handlePointerMove(pt) {
      if (this.gameState !== STATE.PLAYING) {
        this.renderer.hoveredIndex = -1;
        this.renderer.hoveredValveIndex = -1;
        this.renderer.hoveredMirrorIndex = -1;
        this.dom.canvas.style.cursor = "default";
        return;
      }
      const mirrorIdx = this.renderer.hitTestMirror(this.folio, pt.x, pt.y);
      this.renderer.hoveredMirrorIndex = mirrorIdx;
      if (mirrorIdx >= 0) {
        this.renderer.hoveredValveIndex = -1;
        this.renderer.hoveredIndex = -1;
        this.dom.canvas.style.cursor = "pointer";
        return;
      }
      const valveIdx = this.renderer.hitTestValve(this.folio, pt.x, pt.y);
      this.renderer.hoveredValveIndex = valveIdx;
      if (valveIdx >= 0) {
        this.renderer.hoveredIndex = -1;
        this.dom.canvas.style.cursor = "pointer";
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
      const mirrorIdx = this.renderer.hitTestMirror(this.folio, pt.x, pt.y);
      if (mirrorIdx >= 0) {
        this.rotateMirror(mirrorIdx);
        return;
      }
      const valveIdx = this.renderer.hitTestValve(this.folio, pt.x, pt.y);
      if (valveIdx >= 0) {
        this.toggleValve(valveIdx);
        return;
      }
      const idx = this.renderer.hitTestTile(this.folio, pt.x, pt.y);
      if (idx >= 0) {
        this.rotateTile(idx);
      }
    }

    _handleKeyDown(key, event) {
      if (key === "i" && this.gameState === STATE.PLAYING) {
        this.inkLevel = 100;
        this.sound.playPageFlip();
        this._syncInkDisplay();
        return;
      }
      if (key === "c") {
        this.toggleCycle();
        return;
      }
      if (key === "3") {
        this.rotateMirror(0);
        return;
      }
      if (key === "4") {
        this.rotateMirror(1);
        return;
      }
      if (key === "5") {
        this.rotateMirror(2);
        return;
      }
      if (key === "6") {
        this.rotateMirror(3);
        return;
      }
      if (key === "1" || key === "q") {
        this.toggleValve(0);
        return;
      }
      if (key === "2" || key === "e") {
        this.toggleValve(1);
        return;
      }
      if (key === "d") {
        this.renderer.showDebugGrid = !this.renderer.showDebugGrid;
        return;
      }
      if (key === "m") {
        this._toggleSound();
        return;
      }
      if (
        key === "r" &&
        (this.gameState === STATE.PLAYING ||
          this.gameState === STATE.PAUSED ||
          this.gameState === STATE.FAILED)
      ) {
        this.loadFolio(this.folioIndex, true);
        return;
      }
      if (key === "escape" || key === "p") {
        if (this.gameState === STATE.TITLE && this.menuView !== "home" && key === "escape") {
          this.setMenuView("home");
          return;
        }
        if (this.gameState === STATE.PLAYING) {
          this.setState(STATE.PAUSED);
        } else if (this.gameState === STATE.PAUSED) {
          this.setState(STATE.PLAYING);
        }
        return;
      }
      if ((key === "enter" || key === " ") && this.gameState === STATE.TITLE && this.menuView === "home") {
        // Only start via keyboard when focus isn't already on a menu button
        const tag = event.target && event.target.tagName;
        if (tag !== "BUTTON") {
          event.preventDefault();
          this.sound.playPageFlip();
          this.setState(STATE.PLAYING);
        }
      }
    }

    _toggleSound() {
      this.sound.enabled = !this.sound.enabled;
      this.progress.soundEnabled = this.sound.enabled;
      this._saveProgress();
      this._syncSoundUi();
      if (this.sound.enabled) {
        this.sound.playPageFlip();
      }
    }

    _syncSoundUi() {
      const label = this.sound.enabled ? "Sound: On" : "Sound: Off";
      const pressed = String(this.sound.enabled);

      this.dom.btnSound.textContent = label;
      this.dom.btnSound.setAttribute("aria-pressed", pressed);

      if (this.dom.btnMenuSound) {
        this.dom.btnMenuSound.setAttribute("aria-pressed", pressed);
      }
      if (this.dom.menuSoundLabel) {
        this.dom.menuSoundLabel.textContent = label;
      }
    }

    toggleCycle() {
      if (this.cycleComplete) {
        this.cycleStageIndex = 0;
        this.cycleElapsed = 0;
        this.cycleComplete = false;
        this.cycleRunning = true;
      } else {
        this.cycleRunning = !this.cycleRunning;
      }
      this.sound.playValve(this.cycleRunning);
      this._syncCycleUi();
    }

    advanceCycleStage() {
      if (this.cycleComplete) return;
      this.cycleElapsed = 0;
      if (this.cycleStageIndex < this.cycleStages.length - 1) {
        this.cycleStageIndex += 1;
        this.sound.playPageFlip();
      } else {
        this.cycleComplete = true;
        this.cycleRunning = false;
        this.traySterilized = true;
        this.sound.playSolved();
        this._syncHud();
      }
      this._syncCycleUi();
    }

    _syncCycleUi() {
      if (this.dom.cycleStageEls) {
        this.dom.cycleStageEls.forEach((el, idx) => {
          const done = this.cycleComplete || idx < this.cycleStageIndex;
          const active = !this.cycleComplete && idx === this.cycleStageIndex;
          el.classList.toggle("is-done", done);
          el.classList.toggle("is-active", active);
        });
      }
      if (this.dom.cycleProgressFill) {
        const pct = this.cycleComplete
          ? 100
          : Math.min(100, ((this.cycleStageIndex + this.cycleElapsed / this.cycleDuration) / this.cycleStages.length) * 100);
        this.dom.cycleProgressFill.style.width = `${pct.toFixed(1)}%`;
      }
      if (this.dom.btnCycleToggle) {
        this.dom.btnCycleToggle.textContent = this.cycleComplete
          ? "Restart Cycle"
          : this.cycleRunning
            ? "Pause Cycle"
            : "Start Cycle";
      }
      if (this.dom.cycleSterileStatus) {
        const sterilized = this.cycleComplete || this.traySterilized || this.status.solved;
        this.dom.cycleSterileStatus.classList.toggle("is-sterilized", sterilized);
        if (sterilized) {
          this.dom.cycleSterileStatus.textContent = "All Trays Sterilized ✓";
        } else if (this.cycleRunning) {
          const rem = Math.max(0, Math.ceil(this.cycleDuration - this.cycleElapsed));
          this.dom.cycleSterileStatus.textContent = `Sterilizing · ${this.cycleStages[this.cycleStageIndex]} ${rem}s`;
        } else {
          this.dom.cycleSterileStatus.textContent = "Trays Sealed";
        }
      }
    }

    _bindControls() {
      if (this.dom.btnCycleToggle) {
        this.dom.btnCycleToggle.addEventListener("click", () => this.toggleCycle());
      }
      if (this.dom.btnCycleNext) {
        this.dom.btnCycleNext.addEventListener("click", () => this.advanceCycleStage());
      }
      if (this.dom.selectCycleDuration) {
        this.dom.selectCycleDuration.addEventListener("change", () => {
          const val = Number(this.dom.selectCycleDuration.value);
          if (val > 0) {
            this.cycleDuration = val;
            this.cycleElapsed = Math.min(this.cycleElapsed, val);
            this._syncCycleUi();
          }
        });
      }
      // Main menu navigation
      this.dom.btnStart.addEventListener("click", () => {
        this.sound.playPageFlip();
        this.setState(STATE.PLAYING);
      });
      this.dom.btnOpenLevels.addEventListener("click", () => this.setMenuView("levels"));
      this.dom.btnOpenInstructions.addEventListener("click", () => this.setMenuView("instructions"));
      this.dom.btnLevelsBack.addEventListener("click", () => this.setMenuView("home"));
      this.dom.btnInstructionsBack.addEventListener("click", () => this.setMenuView("home"));
      this.dom.btnInstructionsPlay.addEventListener("click", () => {
        this.sound.playPageFlip();
        this.setState(STATE.PLAYING);
      });
      this.dom.btnMenuSound.addEventListener("click", () => this._toggleSound());

      // HUD controls
      this.dom.btnMenu.addEventListener("click", () => this.openMainMenu("home"));
      this.dom.btnSound.addEventListener("click", () => this._toggleSound());
      this.dom.btnPause.addEventListener("click", () => {
        if (this.gameState === STATE.PLAYING) this.setState(STATE.PAUSED);
        else if (this.gameState === STATE.PAUSED) this.setState(STATE.PLAYING);
      });
      this.dom.btnReset.addEventListener("click", () => {
        if (this.gameState !== STATE.TITLE) this.loadFolio(this.folioIndex, true);
      });

      // Pause overlay controls
      this.dom.btnResume.addEventListener("click", () => this.setState(STATE.PLAYING));
      this.dom.btnPauseReset.addEventListener("click", () => this.loadFolio(this.folioIndex, true));
      this.dom.btnPauseLevels.addEventListener("click", () => this.openMainMenu("levels"));
      this.dom.btnPauseTitle.addEventListener("click", () => this.openMainMenu("home"));

      // Solved overlay controls
      this.dom.btnNextFolio.addEventListener("click", () => {
        this.loadFolio(this.folioIndex + 1, true);
      });
      this.dom.btnReplayFolio.addEventListener("click", () => {
        this.loadFolio(this.folioIndex, true);
      });
      this.dom.btnSolvedMenu.addEventListener("click", () => this.openMainMenu("home"));

      // Failure overlay controls
      if (this.dom.btnRetryFailed) {
        this.dom.btnRetryFailed.addEventListener("click", () => this.loadFolio(this.folioIndex, true));
      }
      if (this.dom.btnFailedMenu) {
        this.dom.btnFailedMenu.addEventListener("click", () => this.openMainMenu("home"));
      }

      // Footer quick-jump tabs
      this.dom.folioTabs.forEach((tab) => {
        tab.addEventListener("click", () => {
          const idx = Number(tab.dataset.folioIndex);
          this.sound.playPageFlip();
          this.loadFolio(idx, this.gameState !== STATE.TITLE);
        });
      });
    }

    _renderLevelGrid() {
      const container = this.dom.levelGrid;
      if (!container) return;
      container.innerHTML = "";

      Puzzles.FOLIOS.forEach((bp, idx) => {
        const sealCount = bp.tiles.filter((t) => t.type === "seal").length;
        const record = this.progress.solved[bp.id];

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "level-card";
        if (idx === this.folioIndex) btn.classList.add("is-current");
        btn.setAttribute("role", "listitem");

        const num = document.createElement("span");
        num.className = "level-numeral";
        num.textContent = bp.numeral;

        const title = document.createElement("span");
        title.className = "level-title";
        title.textContent = bp.title;

        const meta = document.createElement("span");
        meta.className = "level-meta";
        meta.textContent = `${bp.cols}×${bp.rows} · ${sealCount} ${sealCount === 1 ? "Seal" : "Seals"}`;

        const status = document.createElement("span");
        status.className = "level-status";
        if (record) {
          status.classList.add("is-solved");
          status.textContent = `Sealed · ${record.bestMoves}t`;
        } else {
          status.textContent = "Open Folio";
        }

        btn.append(num, title, meta, status);
        btn.addEventListener("click", () => {
          this.sound.playPageFlip();
          this.loadFolio(idx, true);
        });

        container.appendChild(btn);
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
      el.classList.toggle("is-visible", Boolean(show));
      el.setAttribute("aria-hidden", String(!show));
    }

    _syncHud() {
      this.dom.folioLabel.textContent = `Folio ${this.folio.numeral} · ${this.folio.title}`;
      this.dom.moves.textContent = String(this.moves);
      this.dom.seals.textContent = `${this.status.litSeals} / ${this.status.totalSeals}`;
      if (this.dom.autoclaveStatus) {
        const info = this._getAutoclaveStatus();
        this.dom.autoclaveStatus.textContent = info.short;
        const pill = this.dom.autoclaveStatus.closest(".stat-pill--status");
        if (pill) pill.dataset.status = info.code;
      }
      this.dom.inscription.textContent = this.folio.inscription;
      this._updateTimerDisplay();

      this.dom.folioTabs.forEach((tab) => {
        const idx = Number(tab.dataset.folioIndex);
        tab.classList.toggle("is-active", idx === this.folioIndex);
      });
    }

    _syncLaneUi() {
      const a = Math.round(this.laneAProgress);
      const b = Math.round(this.laneBProgress);
      if (this.dom.laneAFill) this.dom.laneAFill.style.width = `${a}%`;
      if (this.dom.laneAPct) this.dom.laneAPct.textContent = `${a}%`;
      if (this.dom.laneBFill) this.dom.laneBFill.style.width = `${b}%`;
      if (this.dom.laneBPct) this.dom.laneBPct.textContent = `${b}%`;
    }

    _syncInkDisplay() {
      if (!this.dom.ink) return;
      const pct = Math.round(this.inkLevel);
      const warn = pct < 25 ? " !" : "";
      this.dom.ink.textContent = `${pct}%${warn}`;
      const pill = this.dom.ink.closest(".stat-pill--ink");
      if (pill) {
        pill.dataset.ink = pct < 25 ? "critical" : pct < 55 ? "fading" : "fresh";
      }
    }

    _updateTutorialHint() {
      if (!this.dom.inscription || !this.folio) return;
      if (this.folio.id !== "folio-0-tutorial") return;

      const mirror1Aligned = this.mirrors[0] && this.mirrors[0].step % 4 === 1;
      const inSafeBand = this.pressurePsi >= 11 && this.pressurePsi <= 17;

      if (this.status.solved && (this.cycleComplete || this.traySterilized)) {
        this.dom.inscription.textContent =
          "✓ Tutorial Complete! All valves, mirrors, and sterilization seals are mastered.";
      } else if (!this.status.solved) {
        this.dom.inscription.textContent =
          "Hint 1/4: Click the top-right brass corner tile to connect the Rubric Source to the Wax Seal.";
      } else if (this.pressurePsi > 17) {
        this.dom.inscription.textContent =
          "⚠ Overpressure! Press [2] or click the Vent Valve to bleed pressure back into 11–17 PSI.";
      } else if (!inSafeBand) {
        this.dom.inscription.textContent =
          "Hint 2/4: Press [1] or click the Feed Valve to raise pressure into the green 11–17 PSI safe band.";
      } else if (!mirror1Aligned) {
        this.dom.inscription.textContent =
          "Hint 3/4: Press [3] or click Mirror I to rotate it 45° until the reflected beam turns green.";
      } else if (!this.cycleRunning && !this.cycleComplete) {
        this.dom.inscription.textContent =
          "Hint 4/4: Press [C] or click Start Cycle to run the steam sequence and sterilize the sealed tray.";
      } else {
        this.dom.inscription.textContent =
          "Steam cycle running — keep pressure inside 11–17 PSI using valves [1] and [2]!";
      }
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

    _loadProgress() {
      const fallback = { soundEnabled: true, solved: {} };
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return {
          soundEnabled: parsed.soundEnabled !== false,
          solved: parsed.solved && typeof parsed.solved === "object" ? parsed.solved : {},
        };
      } catch (_err) {
        return fallback;
      }
    }

    _saveProgress() {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
      } catch (_err) {
        // Ignore storage quota or restricted file:// privacy errors
      }
    }

    _recordSolved(folioId, moves, seconds) {
      const prev = this.progress.solved[folioId];
      if (!prev || moves < prev.bestMoves || (moves === prev.bestMoves && seconds < prev.bestTime)) {
        this.progress.solved[folioId] = {
          bestMoves: moves,
          bestTime: Math.round(seconds),
        };
        this._saveProgress();
      }
    }
  }

  ManuscriptGame.GameEngine = GameEngine;
})(window);
