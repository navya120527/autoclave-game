/**
 * 2D HTML5 Canvas renderer for the illuminated medieval manuscript puzzle spread
 * and surrounding historical alchemical laboratory desk atmosphere.
 *
 * Handles DPR-aware scaling, responsive framing, procedural parchment & oak desk
 * textures, illuminated borders, incidental margin illustrations, lab props,
 * candlelit dust motes, tile geometry, and optional layout debug grid.
 */
(function (root) {
  "use strict";

  const ManuscriptGame = (root.ManuscriptGame = root.ManuscriptGame || {});
  const { CONFIG, DIR, Textures } = ManuscriptGame;

  class ManuscriptRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");

      this.cssWidth = CONFIG.VIRTUAL_WIDTH;
      this.cssHeight = CONFIG.VIRTUAL_HEIGHT;
      this.dpr = 1;

      this.transform = {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      };

      this.showDebugGrid = CONFIG.SHOW_DEBUG_GRID;
      this.reducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Procedural offscreen surfaces (zero external image assets)
      this.deskCanvas = Textures.createDeskTexture(
        CONFIG.VIRTUAL_WIDTH,
        CONFIG.VIRTUAL_HEIGHT
      );
      this.parchmentCanvas = Textures.createParchmentTexture(
        CONFIG.VIRTUAL_WIDTH - CONFIG.PAGE_MARGIN_X * 2,
        CONFIG.VIRTUAL_HEIGHT - CONFIG.PAGE_MARGIN_Y * 2
      );

      this.dust = this._createDustParticles(CONFIG.DUST_PARTICLE_COUNT);
      this.steam = this._createSteamWisps(7);
      this.hoveredIndex = -1;
      this.hoveredValveIndex = -1;
      this.hoveredMirrorIndex = -1;
    }

    _createDustParticles(count) {
      const rng = Textures.createRng(2026);
      const list = [];
      for (let i = 0; i < count; i += 1) {
        list.push({
          x: rng() * CONFIG.VIRTUAL_WIDTH,
          y: rng() * CONFIG.VIRTUAL_HEIGHT,
          r: 1.0 + rng() * 2.2,
          vx: (rng() - 0.5) * 9,
          vy: -4 - rng() * 9,
          alpha: 0.1 + rng() * 0.28,
          phase: rng() * Math.PI * 2,
        });
      }
      return list;
    }

    _createSteamWisps(count) {
      const rng = Textures.createRng(1666);
      const list = [];
      for (let i = 0; i < count; i += 1) {
        list.push({
          phase: i / count + rng() * 0.12,
          drift: (rng() - 0.5) * 18,
          size: 7 + rng() * 9,
        });
      }
      return list;
    }

    /**
     * Resize the backing canvas buffer to match container CSS pixels × DPR.
     */
    resize(containerWidth, containerHeight) {
      const width = Math.max(1, Math.floor(containerWidth));
      const height = Math.max(1, Math.floor(containerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.cssWidth = width;
      this.cssHeight = height;
      this.dpr = dpr;

      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);

      const scaleX = width / CONFIG.VIRTUAL_WIDTH;
      const scaleY = height / CONFIG.VIRTUAL_HEIGHT;
      const scale = Math.min(scaleX, scaleY);

      this.transform = {
        scale,
        offsetX: (width - CONFIG.VIRTUAL_WIDTH * scale) * 0.5,
        offsetY: (height - CONFIG.VIRTUAL_HEIGHT * scale) * 0.5,
      };
    }

    getTransform() {
      return this.transform;
    }

    /**
     * Compute the square puzzle board bounds in virtual coordinates.
     * Single source of truth used by both rendering and pointer hit-testing.
     */
    getBoardMetrics(folio) {
      const panelX = 368;
      const panelY = 88;
      const panelW = 720;
      const panelH = 574;

      const pad = 26;
      const maxW = panelW - pad * 2;
      const maxH = panelH - pad * 2;
      const tileSize = Math.floor(
        Math.min(maxW / folio.cols, maxH / folio.rows)
      );
      const gridW = tileSize * folio.cols;
      const gridH = tileSize * folio.rows;

      return {
        panelX,
        panelY,
        panelW,
        panelH,
        gridX: Math.round(panelX + (panelW - gridW) * 0.5),
        gridY: Math.round(panelY + (panelH - gridH) * 0.5),
        gridW,
        gridH,
        tileSize,
      };
    }

    /**
     * Exact virtual-space coordinates for the interactive steam valves
     * around the autoclave mechanism (shared by rendering and hit-testing).
     */
    getValveControls(folio) {
      const m = this.getBoardMetrics(folio);
      return [
        {
          id: "upper",
          keyLabel: "1",
          label: "Feed",
          x: m.panelX - 6,
          y: m.panelY + 126,
          r: 21,
        },
        {
          id: "lower",
          keyLabel: "2",
          label: "Vent",
          x: m.panelX - 6,
          y: m.panelY + m.panelH - 126,
          r: 18,
        },
      ];
    }

    /**
     * Exact virtual-space coordinates for the interactive 45° mirror panels
     * around the manuscript environment (shared by rendering and hit-testing).
     */
    getMirrorControls(folio) {
      const base = [
        { id: "mirror-1", keyLabel: "3", x: 312, y: 286, r: 22, alignedStep: 1 },
        { id: "mirror-2", keyLabel: "4", x: 312, y: 472, r: 22, alignedStep: 3 },
      ];
      if (folio && folio.index >= 2) {
        base.push(
          { id: "mirror-3", keyLabel: "5", x: 1094, y: 214, r: 20, alignedStep: 2 },
          { id: "mirror-4", keyLabel: "6", x: 1094, y: 534, r: 20, alignedStep: 1 }
        );
      }
      return base;
    }

    hitTestMirror(folio, vx, vy) {
      const mirrors = this.getMirrorControls(folio);
      for (let i = 0; i < mirrors.length; i += 1) {
        const mr = mirrors[i];
        const dx = vx - mr.x;
        const dy = vy - mr.y;
        if (dx * dx + dy * dy <= (mr.r + 8) * (mr.r + 8)) {
          return i;
        }
      }
      return -1;
    }

    hitTestValve(folio, vx, vy) {
      if (!folio) return -1;
      const valves = this.getValveControls(folio);
      for (let i = 0; i < valves.length; i += 1) {
        const v = valves[i];
        const dx = vx - v.x;
        const dy = vy - v.y;
        const hitR = v.r + 8;
        if (dx * dx + dy * dy <= hitR * hitR) {
          return i;
        }
      }
      return -1;
    }

    hitTestTile(folio, vx, vy) {
      if (!folio) return -1;
      const m = this.getBoardMetrics(folio);
      if (
        vx < m.gridX ||
        vy < m.gridY ||
        vx >= m.gridX + m.gridW ||
        vy >= m.gridY + m.gridH
      ) {
        return -1;
      }
      const col = Math.floor((vx - m.gridX) / m.tileSize);
      const row = Math.floor((vy - m.gridY) / m.tileSize);
      if (col < 0 || row < 0 || col >= folio.cols || row >= folio.rows) {
        return -1;
      }
      return row * folio.cols + col;
    }

    updateAmbient(dt) {
      if (this.reducedMotion) return;
      for (let i = 0; i < this.dust.length; i += 1) {
        const p = this.dust[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y < -10) p.y = CONFIG.VIRTUAL_HEIGHT + 10;
        if (p.x < -10) p.x = CONFIG.VIRTUAL_WIDTH + 10;
        else if (p.x > CONFIG.VIRTUAL_WIDTH + 10) p.x = -10;
      }
    }

    render(state) {
      const ctx = this.ctx;
      const { folio, elapsed, solveGlow, gameState } = state;
      const animTime = this.reducedMotion ? 0 : elapsed;

      // Natural candle flicker factor (subtle, never distracting)
      const flicker = this.reducedMotion
        ? 0.94
        : 0.92 +
          0.05 * Math.sin(animTime * 6.3) +
          0.03 * Math.sin(animTime * 11.7 + 1.4);

      // 1. Fill physical viewport with rich laboratory wood tone
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const coverScale = Math.max(
        this.cssWidth / this.deskCanvas.width,
        this.cssHeight / this.deskCanvas.height
      );
      const dw = this.deskCanvas.width * coverScale;
      const dh = this.deskCanvas.height * coverScale;
      ctx.drawImage(
        this.deskCanvas,
        (this.cssWidth - dw) * 0.5,
        (this.cssHeight - dh) * 0.5,
        dw,
        dh
      );

      // Enter logical virtual coordinate space (1200 × 750)
      ctx.translate(this.transform.offsetX, this.transform.offsetY);
      ctx.scale(this.transform.scale, this.transform.scale);

      // 2. Leather-bound codex spread & illuminated vellum parchment
      this._drawBookSpread(ctx, animTime);
      this._drawIlluminatedBorders(ctx);

      // 3. Incidental historical & alchemical illustrations in the margins (fade with inkLevel)
      const inkRatio = Math.max(0.18, Math.min(1, (state.inkLevel !== undefined ? state.inkLevel : 100) / 100));
      ctx.save();
      ctx.globalAlpha = inkRatio;
      this._drawMarginIllustrations(ctx, folio);
      ctx.restore();

      // Visual warning banner when marginalia ink begins fading
      if (state.inkLevel !== undefined && state.inkLevel < 55) {
        const critical = state.inkLevel < 25;
        const pulse = this.reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(animTime * (critical ? 10 : 5));
        ctx.save();
        ctx.fillStyle = critical
          ? `rgba(116, 26, 18, ${(0.88 * pulse).toFixed(3)})`
          : `rgba(92, 62, 24, ${(0.8 * pulse).toFixed(3)})`;
        this._roundRect(ctx, 434, 52, 332, 24, 4);
        ctx.fill();
        ctx.strokeStyle = critical ? "#ff9d8f" : "#f1cf7a";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#fff5dc";
        ctx.font = `700 10.5px ${CONFIG.FONTS.display}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          critical
            ? `⚠ CRITICAL: INK FADING (${Math.round(state.inkLevel)}%) · PRESS [I]`
            : `⚠ MARGINALIA INK FADING (${Math.round(state.inkLevel)}%) · PRESS [I]`,
          600,
          64.5
        );
        ctx.restore();
      }

      // 4. Left manuscript column text & legend
      this._drawMarginColumn(ctx, folio, gameState);

      // 5. Puzzle plate & playable ink/gold tiles
      const autoclave = state.autoclave || {
        statusCode: "standby",
        statusLabel: "STANDBY",
        pressure: 0,
        litSeals: 0,
        totalSeals: 1,
        valveAngle: 0,
      };
      this._drawBoardFrame(ctx, folio, solveGlow, autoclave, animTime);
      this._drawTiles(ctx, folio, animTime, solveGlow);
      this._drawMirrorPanels(ctx, folio, state.mirrors || [], animTime);
      this._drawTelemetryCard(ctx, folio, autoclave, state.mirrors || [], state.inkLevel, state.cycleInfo);

      // 6. Historical laboratory props resting around the manuscript edges
      this._drawDeskProps(ctx, animTime, flicker);

      // 7. Candlelight pool, floating dust motes & vignette atmosphere
      this._drawCandleAtmosphere(ctx, animTime, flicker);
      this._drawDustMotes(ctx, animTime);

      if (this.showDebugGrid) {
        this._drawDebugOverlay(ctx, folio);
      }
    }

    _drawBookSpread(ctx, animTime) {
      const x = CONFIG.PAGE_MARGIN_X;
      const y = CONFIG.PAGE_MARGIN_Y;
      const w = CONFIG.VIRTUAL_WIDTH - CONFIG.PAGE_MARGIN_X * 2;
      const h = CONFIG.VIRTUAL_HEIGHT - CONFIG.PAGE_MARGIN_Y * 2;

      // Deep book shadow on the oak desk
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
      ctx.shadowBlur = 44;
      ctx.shadowOffsetX = 4;
      ctx.shadowOffsetY = 16;
      this._roundRect(ctx, x - 14, y - 10, w + 28, h + 20, 12);
      ctx.fillStyle = "#331e12";
      ctx.fill();
      ctx.restore();

      // Tooled leather binding cover with brass corner clasps
      const leatherGrad = ctx.createLinearGradient(x - 14, y - 10, x + w + 14, y + h + 10);
      leatherGrad.addColorStop(0, "#4e2d1a");
      leatherGrad.addColorStop(0.5, "#361e11");
      leatherGrad.addColorStop(1, "#2a160c");
      ctx.fillStyle = leatherGrad;
      this._roundRect(ctx, x - 14, y - 10, w + 28, h + 20, 12);
      ctx.fill();

      ctx.strokeStyle = "#9d723d";
      ctx.lineWidth = 2;
      this._roundRect(ctx, x - 11, y - 7, w + 22, h + 14, 10);
      ctx.stroke();

      // Ornate brass corner protectors on the leather binding
      this._drawBrassClasp(ctx, x - 14, y - 10, 1, 1);
      this._drawBrassClasp(ctx, x + w + 14, y - 10, -1, 1);
      this._drawBrassClasp(ctx, x - 14, y + h + 10, 1, -1);
      this._drawBrassClasp(ctx, x + w + 14, y + h + 10, -1, -1);

      // Crimson silk ribbon bookmark trailing from the spine
      const sway = this.reducedMotion ? 0 : Math.sin(animTime * 1.4) * 3.5;
      ctx.save();
      ctx.fillStyle = "#8a241b";
      ctx.beginPath();
      ctx.moveTo(336, y + h - 8);
      ctx.lineTo(352, y + h - 8);
      ctx.lineTo(354 + sway, y + h + 38);
      ctx.lineTo(345 + sway, y + h + 28);
      ctx.lineTo(336 + sway, y + h + 38);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#d9a955";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(340, y + h - 8);
      ctx.lineTo(340 + sway * 0.9, y + h + 32);
      ctx.stroke();
      ctx.restore();

      // Stacked parchment page edges showing codex thickness
      const layers = [
        { insetX: 7, insetY: 4, color: "#bda072" },
        { insetX: 4, insetY: 2.5, color: "#cfb485" },
        { insetX: 2, insetY: 1, color: "#e1ca9d" },
      ];
      layers.forEach((l) => {
        ctx.fillStyle = l.color;
        this._roundRect(ctx, x - l.insetX, y + l.insetY, w + l.insetX * 2, h + 3, 4);
        ctx.fill();
      });

      // Main aged calfskin parchment spread
      ctx.save();
      this._roundRect(ctx, x, y, w, h, 4);
      ctx.clip();
      ctx.drawImage(this.parchmentCanvas, x, y, w, h);

      // Vertical spine gutter shadow & stitched binding threads
      const gutterX = 344;
      const gutterGrad = ctx.createLinearGradient(gutterX - 36, 0, gutterX + 36, 0);
      gutterGrad.addColorStop(0, "rgba(62, 38, 18, 0)");
      gutterGrad.addColorStop(0.45, "rgba(62, 38, 18, 0.12)");
      gutterGrad.addColorStop(0.5, "rgba(38, 22, 10, 0.28)");
      gutterGrad.addColorStop(0.55, "rgba(62, 38, 18, 0.12)");
      gutterGrad.addColorStop(1, "rgba(62, 38, 18, 0)");
      ctx.fillStyle = gutterGrad;
      ctx.fillRect(gutterX - 36, y, 72, h);

      // Delicate binding stitches along the spine
      ctx.strokeStyle = "rgba(86, 56, 30, 0.38)";
      ctx.lineWidth = 1.6;
      [115, 255, 395, 535, 635].forEach((sy) => {
        ctx.beginPath();
        ctx.moveTo(gutterX - 6, sy);
        ctx.quadraticCurveTo(gutterX, sy + 2, gutterX + 6, sy);
        ctx.stroke();
      });
      ctx.restore();
    }

    _drawBrassClasp(ctx, cx, cy, sx, sy) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      const grad = ctx.createLinearGradient(0, 0, 26, 26);
      grad.addColorStop(0, "#e6c16c");
      grad.addColorStop(0.5, "#b38132");
      grad.addColorStop(1, "#704d1b");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(28, 0);
      ctx.lineTo(20, 9);
      ctx.lineTo(9, 9);
      ctx.lineTo(9, 20);
      ctx.lineTo(0, 28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#4d3210";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tiny rivet
      ctx.fillStyle = "#f4d88c";
      ctx.beginPath();
      ctx.arc(6, 6, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawIlluminatedBorders(ctx) {
      const x = CONFIG.PAGE_MARGIN_X;
      const y = CONFIG.PAGE_MARGIN_Y;
      const w = CONFIG.VIRTUAL_WIDTH - CONFIG.PAGE_MARGIN_X * 2;
      const h = CONFIG.VIRTUAL_HEIGHT - CONFIG.PAGE_MARGIN_Y * 2;

      const bx = x + 16;
      const by = y + 16;
      const bw = w - 32;
      const bh = h - 32;

      ctx.save();

      // Outer ink hair-line
      ctx.strokeStyle = "rgba(45, 33, 24, 0.5)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx, by, bw, bh);

      // Gold leaf principal border frame
      ctx.strokeStyle = CONFIG.PALETTE.goldLeaf;
      ctx.lineWidth = 3.2;
      ctx.strokeRect(bx + 4, by + 4, bw - 8, bh - 8);

      // Inner lapis & sepia double-rule
      ctx.strokeStyle = "rgba(44, 76, 107, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(bx + 10, by + 10, bw - 20, bh - 20);

      ctx.strokeStyle = "rgba(74, 52, 34, 0.38)";
      ctx.lineWidth = 0.9;
      ctx.strokeRect(bx + 14, by + 14, bw - 28, bh - 28);

      // Repeating medieval illuminated lozenge & bead pattern along top & bottom edges
      const step = 36;
      for (let px = bx + 54; px <= bx + bw - 54; px += step) {
        this._drawBorderLozenge(ctx, px, by + 7, ((px - bx) / step) % 2 === 0);
        this._drawBorderLozenge(ctx, px, by + bh - 7, ((px - bx) / step) % 2 === 1);
      }

      // Repeating pattern along left & right edges
      for (let py = by + 54; py <= by + bh - 54; py += step) {
        this._drawBorderLozenge(ctx, bx + 7, py, ((py - by) / step) % 2 === 0);
        this._drawBorderLozenge(ctx, bx + bw - 7, py, ((py - by) / step) % 2 === 1);
      }

      // Delicate herbal ivy vine tendrils creeping along horizontal borders
      this._drawVineRail(ctx, bx + 76, by + 21, 1, 1, 3);
      this._drawVineRail(ctx, bx + bw - 76, by + 21, -1, 1, 3);
      this._drawVineRail(ctx, bx + 76, by + bh - 21, 1, -1, 3);
      this._drawVineRail(ctx, bx + bw - 76, by + bh - 21, -1, -1, 3);

      // Gilded acanthus & lapis corner medallions
      this._drawIlluminatedCorner(ctx, bx + 12, by + 12, 1, 1);
      this._drawIlluminatedCorner(ctx, bx + bw - 12, by + 12, -1, 1);
      this._drawIlluminatedCorner(ctx, bx + 12, by + bh - 12, 1, -1);
      this._drawIlluminatedCorner(ctx, bx + bw - 12, by + bh - 12, -1, -1);

      ctx.restore();
    }

    _drawBorderLozenge(ctx, cx, cy, isRubric) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = isRubric ? CONFIG.PALETTE.rubricRed : CONFIG.PALETTE.lapisAccent;
      ctx.beginPath();
      ctx.moveTo(0, -4.2);
      ctx.lineTo(4.2, 0);
      ctx.lineTo(0, 4.2);
      ctx.lineTo(-4.2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = CONFIG.PALETTE.goldBright;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    _drawVineRail(ctx, startX, y, sx, sy, leaves) {
      ctx.save();
      ctx.translate(startX, y);
      ctx.scale(sx, sy);
      ctx.strokeStyle = "rgba(86, 62, 36, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let i = 0; i < leaves; i += 1) {
        const x1 = i * 44;
        ctx.quadraticCurveTo(x1 + 14, -6, x1 + 28, 0);
        ctx.quadraticCurveTo(x1 + 36, 4, x1 + 44, 0);
      }
      ctx.stroke();

      // Tiny herbal leaves & gilded berries
      for (let i = 0; i < leaves; i += 1) {
        const lx = i * 44 + 22;
        ctx.fillStyle = i % 2 === 0 ? "rgba(68, 96, 62, 0.58)" : "rgba(44, 76, 107, 0.5)";
        ctx.beginPath();
        ctx.ellipse(lx, -5, 6, 2.7, -0.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = i % 2 === 0 ? CONFIG.PALETTE.rubricRed : CONFIG.PALETTE.goldLeaf;
        ctx.beginPath();
        ctx.arc(lx + 18, 3, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawIlluminatedCorner(ctx, cx, cy, sx, sy) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);

      // Lapis lazuli square backing
      ctx.fillStyle = CONFIG.PALETTE.lapisAccent;
      this._roundRect(ctx, -10, -10, 30, 30, 4);
      ctx.fill();

      // Gold leaf inner border
      ctx.strokeStyle = CONFIG.PALETTE.goldBright;
      ctx.lineWidth = 2;
      this._roundRect(ctx, -7, -7, 24, 24, 3);
      ctx.stroke();

      // Vermilion diamond core
      ctx.fillStyle = CONFIG.PALETTE.rubricRed;
      ctx.beginPath();
      ctx.moveTo(5, -4);
      ctx.lineTo(14, 5);
      ctx.lineTo(5, 14);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();

      // Central gilded dot
      ctx.fillStyle = CONFIG.PALETTE.goldBright;
      ctx.beginPath();
      ctx.arc(5, 5, 3, 0, Math.PI * 2);
      ctx.fill();

      // Sweeping gold acanthus curls extending into the margin
      ctx.strokeStyle = CONFIG.PALETTE.goldLeaf;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(20, 2);
      ctx.quadraticCurveTo(42, -2, 52, 8);
      ctx.moveTo(2, 20);
      ctx.quadraticCurveTo(-2, 42, 8, 52);
      ctx.stroke();

      ctx.restore();
    }

    /**
     * Incidental medieval scientific & alchemical illustrations in the open margins
     * around the puzzle plate. Delicate ink/wash opacity ensures zero clutter.
     */
    _drawMarginIllustrations(ctx, folio) {
      const m = this.getBoardMetrics(folio);

      // 1. Subtle Alembic distillation vessel in upper-left margin corner beside title
      this._drawAlembicSketch(ctx, 134, 152, 0.56);

      // 2. Delicate Sun & Crescent miniature flanking the drop-cap folio badge
      this._drawSunSketch(ctx, 294, 178, 17);

      // 3. Subtle autoclave / celestial brass ring diagram on the right plate margin
      if (m.gridX + m.gridW < 1030) {
        this._drawAstrolabeSketch(ctx, 1052, 166, 36);
        this._drawPressureGaugeSketch(ctx, 1052, 578, 30);
      } else {
        // Still show crisp mini-diagrams in the corner pockets for 4×4+ boards
        this._drawAstrolabeSketch(ctx, 1054, 134, 28);
        this._drawPressureGaugeSketch(ctx, 1054, 616, 25);
      }

      // 4. Tiny botanical quill flourish under the legend box in the left column
      this._drawBotanicalSprig(ctx, 216, 650, 0.9);
    }

    _drawAlembicSketch(ctx, cx, cy, scale) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.strokeStyle = "rgba(88, 58, 34, 0.42)";
      ctx.lineWidth = 2;

      // Soft amber wash inside the flask bulb
      ctx.fillStyle = "rgba(218, 160, 66, 0.16)";
      ctx.beginPath();
      ctx.arc(0, 18, 22, 0.15, Math.PI - 0.15);
      ctx.closePath();
      ctx.fill();

      // Bulb body
      ctx.beginPath();
      ctx.arc(0, 14, 24, -Math.PI * 0.34, Math.PI * 1.34);
      ctx.stroke();

      // Neck & domed alembic cap
      ctx.beginPath();
      ctx.moveTo(-11, -7);
      ctx.lineTo(-10, -24);
      ctx.arc(0, -24, 10, Math.PI, 0);
      ctx.lineTo(11, -7);
      ctx.stroke();

      // Condensing spout curving right
      ctx.beginPath();
      ctx.moveTo(8, -28);
      ctx.quadraticCurveTo(30, -34, 34, -8);
      ctx.stroke();

      // Liquid meniscus line
      ctx.strokeStyle = "rgba(159, 51, 36, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-21, 18);
      ctx.lineTo(21, 18);
      ctx.stroke();

      ctx.font = `italic 15px ${CONFIG.FONTS.serif}`;
      ctx.fillStyle = "rgba(92, 62, 36, 0.55)";
      ctx.textAlign = "center";
      ctx.fillText("Fig. I", 0, 56);
      ctx.restore();
    }

    _drawSunSketch(ctx, cx, cy, r) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = "rgba(182, 128, 44, 0.58)";
      ctx.fillStyle = "rgba(224, 184, 97, 0.28)";
      ctx.lineWidth = 1.3;

      // Rays
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        const inner = r * 0.62;
        const outer = i % 2 === 0 ? r * 1.15 : r * 0.92;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    _drawAstrolabeSketch(ctx, cx, cy, r) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = "rgba(44, 76, 107, 0.38)";
      ctx.lineWidth = 1.2;

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(168, 120, 48, 0.42)";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      // Tilted armillary ellipse
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.96, r * 0.36, -0.45, 0, Math.PI * 2);
      ctx.stroke();

      // Degree ticks & center cross
      ctx.beginPath();
      ctx.moveTo(-r * 1.15, 0);
      ctx.lineTo(r * 1.15, 0);
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(0, r * 1.15);
      ctx.stroke();

      ctx.fillStyle = "rgba(159, 51, 36, 0.55)";
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawPressureGaugeSketch(ctx, cx, cy, r) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = "rgba(88, 58, 34, 0.42)";
      ctx.lineWidth = 1.4;

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
      ctx.stroke();

      // Dial ticks
      for (let i = -3; i <= 3; i += 1) {
        const a = -Math.PI * 0.5 + i * 0.38;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
        ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
        ctx.stroke();
      }
      // Brass needle
      ctx.strokeStyle = "rgba(159, 51, 36, 0.62)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(r * 0.5, -r * 0.48);
      ctx.stroke();

      ctx.font = `italic 12px ${CONFIG.FONTS.serif}`;
      ctx.fillStyle = "rgba(92, 62, 36, 0.55)";
      ctx.textAlign = "center";
      ctx.fillText("Fig. II", 0, r + 15);
      ctx.restore();
    }

    _drawBotanicalSprig(ctx, cx, cy, scale) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.strokeStyle = "rgba(86, 62, 36, 0.46)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-48, 0);
      ctx.quadraticCurveTo(0, -8, 48, 0);
      ctx.stroke();
      [-28, 0, 28].forEach((lx, idx) => {
        ctx.fillStyle =
          idx === 1 ? "rgba(159, 51, 36, 0.45)" : "rgba(68, 96, 62, 0.45)";
        ctx.beginPath();
        ctx.ellipse(lx, -5, 7, 3, -0.35, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    _drawMarginColumn(ctx, folio) {
      const colX = 110;
      const colW = 212;
      const centerX = colX + colW * 0.5;

      ctx.save();
      ctx.textAlign = "center";

      ctx.fillStyle = CONFIG.PALETTE.rubricRed;
      ctx.font = `600 13px ${CONFIG.FONTS.display}`;
      ctx.fillText("SCRIPTORIUM", centerX, 118);

      // Illuminated Drop-Cap Folio Numeral badge
      ctx.fillStyle = CONFIG.PALETTE.rubricRed;
      this._roundRect(ctx, centerX - 42, 138, 84, 84, 6);
      ctx.fill();
      ctx.strokeStyle = CONFIG.PALETTE.goldBright;
      ctx.lineWidth = 2.6;
      this._roundRect(ctx, centerX - 36, 144, 72, 72, 4);
      ctx.stroke();

      ctx.fillStyle = "#fae7bf";
      ctx.font = `700 42px ${CONFIG.FONTS.display}`;
      ctx.textBaseline = "middle";
      ctx.fillText(folio.numeral, centerX, 182);

      // Folio title
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = CONFIG.PALETTE.inkDark;
      ctx.font = `700 22px ${CONFIG.FONTS.display}`;
      this._drawWrappedText(ctx, folio.title, centerX, 266, colW, 28);

      // Ornamental rule
      ctx.strokeStyle = CONFIG.PALETTE.goldLeaf;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(centerX - 64, 314);
      ctx.lineTo(centerX - 12, 314);
      ctx.moveTo(centerX + 12, 314);
      ctx.lineTo(centerX + 64, 314);
      ctx.stroke();

      ctx.fillStyle = CONFIG.PALETTE.goldLeaf;
      ctx.font = `14px ${CONFIG.FONTS.serif}`;
      ctx.fillText("✦", centerX, 319);

      // Italic margin inscription
      ctx.fillStyle = CONFIG.PALETTE.inkSepia;
      ctx.font = `italic 500 20px ${CONFIG.FONTS.serif}`;
      this._drawWrappedText(ctx, folio.inscription, centerX, 358, colW, 28);

      // Legend box near bottom of margin column
      const legendY = 496;
      ctx.fillStyle = "rgba(248, 236, 210, 0.35)";
      this._roundRect(ctx, colX + 8, legendY, colW - 16, 124, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(108, 82, 58, 0.38)";
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.font = `600 12px ${CONFIG.FONTS.display}`;
      ctx.fillStyle = CONFIG.PALETTE.inkSepia;
      ctx.fillText("KEY TO SYMBOLS", colX + 26, legendY + 26);

      this._drawLegendDot(ctx, colX + 36, legendY + 56, CONFIG.PALETTE.rubricRed, "✦");
      ctx.fillStyle = CONFIG.PALETTE.inkDark;
      ctx.font = `500 17px ${CONFIG.FONTS.serif}`;
      ctx.fillText("Rubric Source", colX + 58, legendY + 62);

      this._drawLegendDot(ctx, colX + 36, legendY + 94, CONFIG.PALETTE.goldLeaf, "◈");
      ctx.fillStyle = CONFIG.PALETTE.inkDark;
      ctx.fillText("Wax Seal Goal", colX + 58, legendY + 100);

      // Latin rubric annotation at bottom
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(108, 82, 58, 0.78)";
      ctx.font = `italic 500 15px ${CONFIG.FONTS.serif}`;
      ctx.fillText(folio.marginNote, centerX, 668);

      ctx.restore();
    }

    _drawLegendDot(ctx, x, y, color, symbol) {
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f9efda";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "#fff6e3";
      ctx.font = `12px ${CONFIG.FONTS.serif}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(symbol, x, y + 0.5);
      ctx.restore();
    }

    _drawBoardFrame(ctx, folio, solveGlow, autoclave, animTime) {
      const m = this.getBoardMetrics(folio);
      const px = m.panelX;
      const py = m.panelY;
      const pw = m.panelW;
      const ph = m.panelH;

      ctx.save();

      // Copper steam feed pipes connecting into left/right flanks of the autoclave chamber
      this._drawCopperPipe(ctx, px - 24, py + 118, 28, 16);
      this._drawCopperPipe(ctx, px - 24, py + ph - 134, 28, 16);
      this._drawCopperPipe(ctx, px + pw - 4, py + ph * 0.5 - 8, 26, 16);

      // Outer riveted brass autoclave housing
      const shellGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
      shellGrad.addColorStop(0, "rgba(118, 86, 46, 0.28)");
      shellGrad.addColorStop(0.5, "rgba(92, 66, 38, 0.16)");
      shellGrad.addColorStop(1, "rgba(74, 52, 28, 0.30)");
      ctx.fillStyle = shellGrad;
      this._roundRect(ctx, px, py, pw, ph, 10);
      ctx.fill();

      ctx.strokeStyle = "#8a6230";
      ctx.lineWidth = 3.5;
      this._roundRect(ctx, px + 1, py + 1, pw - 2, ph - 2, 10);
      ctx.stroke();

      ctx.strokeStyle = "rgba(232, 194, 114, 0.48)";
      ctx.lineWidth = 1.2;
      this._roundRect(ctx, px + 7, py + 7, pw - 14, ph - 14, 7);
      ctx.stroke();

      // Corner brass rivets along the autoclave hatch rim
      const rivetOffsets = [
        [px + 14, py + 14],
        [px + pw - 14, py + 14],
        [px + 14, py + ph - 14],
        [px + pw - 14, py + ph - 14],
        [px + pw * 0.5 - 88, py + 14],
        [px + pw * 0.5 + 88, py + 14],
      ];
      rivetOffsets.forEach(([rx, ry]) => {
        ctx.fillStyle = "#c9963f";
        ctx.beginPath();
        ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#4d3316";
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      // Top-center parchment wax-seal hatch clasp
      const claspX = px + pw * 0.5;
      const claspY = py + 4;
      ctx.fillStyle = "#b38132";
      this._roundRect(ctx, claspX - 42, claspY - 11, 84, 20, 4);
      ctx.fill();
      ctx.strokeStyle = "#4d3316";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = autoclave.statusCode === "sterilized" ? "#3b7a4b" : CONFIG.PALETTE.rubricRed;
      ctx.beginPath();
      ctx.arc(claspX, claspY - 1, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f4d88c";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = "#fff5dc";
      ctx.font = `700 10px ${CONFIG.FONTS.serif}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(autoclave.statusCode === "sterilized" ? "✓" : "✦", claspX, claspY);

      // Left-flank interactive rotary brass steam valves
      const valveDefs = this.getValveControls(folio);
      const valveStates = autoclave.valves || [];
      valveDefs.forEach((vd, idx) => {
        const vs = valveStates[idx] || { open: false, angle: autoclave.valveAngle * (idx === 0 ? 1 : -0.8), flash: 0 };
        const hovered = idx === this.hoveredValveIndex;
        this._drawSteamValve(ctx, vd.x, vd.y, vd.r, vs.angle, {
          open: vs.open,
          flash: vs.flash,
          hovered,
          keyLabel: vd.keyLabel,
          animTime,
        });
      });

      // Right-flank sealed sterilization trays (reflecting each seal in the folio)
      this._drawSterilizationTrays(ctx, px + pw - 78, py + 216, autoclave);

      // Live analog brass pressure gauge mounted at upper-right of the chamber
      this._drawLivePressureGauge(ctx, px + pw - 46, py + 76, 28, autoclave.pressure, animTime);

      // Exhaust vent steam wisps when pressure builds
      if (autoclave.pressure > 0.05) {
        const intensity = Math.min(1, autoclave.pressure);
        for (let i = 0; i < 4; i += 1) {
          const t = (animTime * (0.35 + intensity * 0.45) + i * 0.25) % 1;
          const vx = claspX + Math.sin(t * 6 + i) * 7;
          const vy = py - 14 - t * 28;
          ctx.fillStyle = `rgba(244, 232, 206, ${(Math.sin(t * Math.PI) * 0.22 * intensity).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(vx, vy, 5 + t * 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Inner puzzle grid frame with golden glow when sterilized
      if (solveGlow > 0.01) {
        ctx.shadowColor = "rgba(224, 184, 97, 0.75)";
        ctx.shadowBlur = 26 * solveGlow;
      }

      ctx.strokeStyle =
        solveGlow > 0.01
          ? CONFIG.PALETTE.goldBright
          : "rgba(108, 82, 58, 0.48)";
      ctx.lineWidth = 2.2;
      this._roundRect(ctx, m.gridX - 10, m.gridY - 10, m.gridW + 20, m.gridH + 20, 6);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Bottom-center engraved brass operating status nameplate with real-time PSI band bar
      const plateW = 390;
      const plateH = 34;
      const plateX = Math.round(px + (pw - plateW) * 0.5);
      const plateY = py + ph - 20;
      const psiVal = autoclave.pressurePsi !== undefined ? autoclave.pressurePsi : autoclave.pressure * 22;
      const band = autoclave.band || (psiVal > 17 ? "high" : psiVal >= 11 ? "safe" : "low");
      const warnPulse = band === "high" && !this.reducedMotion ? 0.5 + 0.5 * Math.sin(animTime * 14) : 1;

      const plateGrad = ctx.createLinearGradient(plateX, plateY, plateX, plateY + plateH);
      plateGrad.addColorStop(0, band === "high" ? "#5c2019" : "#4a331d");
      plateGrad.addColorStop(1, band === "high" ? "#38120d" : "#2a1b0e");
      ctx.fillStyle = plateGrad;
      this._roundRect(ctx, plateX, plateY, plateW, plateH, 5);
      ctx.fill();
      ctx.strokeStyle =
        band === "high"
          ? `rgba(255, 118, 92, ${(0.55 + warnPulse * 0.45).toFixed(3)})`
          : autoclave.statusCode === "sterilized" || band === "safe"
            ? "#8ce0a3"
            : "#d9a955";
      ctx.lineWidth = band === "high" ? 2 : 1.4;
      ctx.stroke();

      // Status indicator lamp
      const lampColor =
        band === "high"
          ? "#ff6b57"
          : autoclave.statusCode === "sterilized" || band === "safe"
            ? "#72e092"
            : autoclave.statusCode === "active" || autoclave.statusCode === "pressurizing"
              ? "#f5c25b"
              : "#9c7d5c";
      ctx.fillStyle = lampColor;
      ctx.beginPath();
      ctx.arc(plateX + 16, plateY + plateH * 0.5, 4.4, 0, Math.PI * 2);
      ctx.fill();

      // Operating status & exact real-time PSI reading
      ctx.fillStyle = band === "high" ? "#ffd2c9" : "#fae7bf";
      ctx.font = `700 10.5px ${CONFIG.FONTS.display}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const bandText =
        band === "high" ? "⚠ OVERPRESSURE" : band === "safe" ? "SAFE BAND" : autoclave.statusLabel.toUpperCase();
      ctx.fillText(`${bandText} · ${psiVal.toFixed(1)} PSI`, plateX + 28, plateY + 11.5);

      // Compact operating band bar (0–22 PSI; safe band 11–17 PSI highlighted green)
      const barX = plateX + 28;
      const barY = plateY + 21;
      const barW = plateW - 44;
      const barH = 6;
      ctx.fillStyle = "rgba(255, 240, 210, 0.16)";
      this._roundRect(ctx, barX, barY, barW, barH, 3);
      ctx.fill();

      // Safe zone (11..17 PSI)
      ctx.fillStyle = "rgba(114, 224, 146, 0.58)";
      ctx.fillRect(barX + (11 / 22) * barW, barY, (6 / 22) * barW, barH);

      // Danger zone (17..22 PSI)
      ctx.fillStyle = "rgba(235, 92, 72, 0.6)";
      ctx.fillRect(barX + (17 / 22) * barW, barY, (5 / 22) * barW, barH);

      // Current pressure pointer
      const ptrX = barX + Math.max(0, Math.min(1, psiVal / 22)) * barW;
      ctx.fillStyle = "#fff8e8";
      ctx.fillRect(ptrX - 1.5, barY - 2, 3, barH + 4);

      ctx.restore();
    }

    _drawMirrorPanels(ctx, folio, mirrorStates, animTime) {
      const defs = this.getMirrorControls(folio);

      for (let i = 0; i < defs.length; i += 1) {
        const def = defs[i];
        const st = mirrorStates[i] || { step: 0, angle: 0, flash: 0 };
        const deg = ((st.step * 45) % 360 + 360) % 360;
        const isAligned = st.step % 4 === def.alignedStep;
        const hovered = i === this.hoveredMirrorIndex;
        const pulse = 0.65 + 0.35 * Math.sin(animTime * 4.5 + i);

        const isRight = def.x > 600;
        const prismX = isRight ? 1054 : 368;
        const inX = isRight ? def.x + 56 : def.x - 62;
        const inY = i % 2 === 0 ? def.y - 34 : def.y + 34;
        const beamAngle = st.angle * 2 - Math.PI * 0.25;
        const beamLen = isAligned ? 58 : 48;
        const outX = isAligned ? prismX : def.x + Math.cos(beamAngle) * beamLen;
        const outY = isAligned ? def.y : def.y + Math.sin(beamAngle) * beamLen;

        ctx.save();
        // Draw incoming beam
        ctx.strokeStyle = "rgba(244, 198, 98, 0.35)";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(inX, inY);
        ctx.lineTo(def.x, def.y);
        ctx.stroke();

        // Draw reflected beam
        ctx.strokeStyle = isAligned
          ? `rgba(116, 226, 152, ${(0.58 + pulse * 0.3).toFixed(3)})`
          : `rgba(244, 208, 120, ${(0.42 + st.flash * 0.4).toFixed(3)})`;
        ctx.lineWidth = isAligned ? 4 : 2.6;
        ctx.beginPath();
        ctx.moveTo(def.x, def.y);
        ctx.lineTo(outX, outY);
        ctx.stroke();

        // Alignment receiver prism on the autoclave housing edge
        ctx.fillStyle = isAligned ? "#53b874" : "#8f714a";
        ctx.beginPath();
        ctx.arc(prismX, def.y, isAligned ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f9efda";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Mirror housing & rotating glass plate
        ctx.translate(def.x, def.y);

        if (st.flash > 0.02) {
          ctx.strokeStyle = `rgba(241, 207, 122, ${(st.flash * 0.85).toFixed(3)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, def.r + 5 + (1 - st.flash) * 14, 0, Math.PI * 2);
          ctx.stroke();
        } else if (hovered) {
          ctx.strokeStyle = "rgba(241, 207, 122, 0.82)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, def.r + 4, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Brass mount ring
        ctx.fillStyle = "#3a2515";
        ctx.beginPath();
        ctx.arc(0, 0, def.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isAligned ? "#8ce0a3" : "#d4a246";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Rotating reflective mirror blade (rotates by exact 45° steps)
        ctx.save();
        ctx.rotate(st.angle);
        ctx.fillStyle = "#b8d6e6";
        ctx.strokeStyle = "#f4e6c9";
        ctx.lineWidth = 1.2;
        this._roundRect(ctx, -16, -3.5, 32, 7, 2);
        ctx.fill();
        ctx.stroke();
        // Specular center line
        ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
        ctx.fillRect(-11, -1.5, 22, 2);
        ctx.restore();

        // Angle & hotkey badge below mirror
        ctx.fillStyle = isAligned ? "#234f30" : "#3a2515";
        this._roundRect(ctx, -26, def.r + 4, 52, 13, 3);
        ctx.fill();
        ctx.strokeStyle = isAligned ? "#8ce0a3" : "#d9a955";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#fae7bf";
        ctx.font = `700 8px ${CONFIG.FONTS.display}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`[${def.keyLabel}] ${deg}°`, 0, def.r + 10.5);

        ctx.restore();
      }
    }

    _drawTelemetryCard(ctx, folio, autoclave, mirrorStates, inkLevel, cycleInfo) {
      const x = 96;
      const y = 398;
      const w = 186;
      const h = 232;

      const psi = autoclave.pressurePsi !== undefined ? autoclave.pressurePsi : autoclave.pressure * 22;
      const ink = inkLevel !== undefined ? inkLevel : 100;
      const defs = this.getMirrorControls(folio);
      let alignedCount = 0;
      for (let i = 0; i < defs.length; i += 1) {
        const st = mirrorStates[i];
        if (st && st.step % 4 === defs[i].alignedStep) alignedCount += 1;
      }
      const inkRate = cycleInfo && cycleInfo.inkRate ? cycleInfo.inkRate : 1.4;
      const inkTimeLeft = Math.max(0, Math.ceil(ink / inkRate));
      const cyclePct = cycleInfo
        ? cycleInfo.complete
          ? 1
          : (cycleInfo.stageIndex + 0.5) / Math.max(1, cycleInfo.stageCount)
        : 0;
      const traysDone = autoclave.traySterilized || autoclave.cycleComplete ? autoclave.totalSeals : autoclave.litSeals;

      ctx.save();
      ctx.fillStyle = "rgba(44, 30, 18, 0.88)";
      this._roundRect(ctx, x, y, w, h, 6);
      ctx.fill();
      ctx.strokeStyle = "#c9963f";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = "#fae7bf";
      ctx.font = `700 9.5px ${CONFIG.FONTS.display}`;
      ctx.textAlign = "left";
      ctx.fillText("STATUS & OBJECTIVES", x + 10, y + 17);

      const drawBar = (label, valueText, ratio, barColor, ry) => {
        ctx.fillStyle = "#e8d5b0";
        ctx.font = `600 9px ${CONFIG.FONTS.display}`;
        ctx.textAlign = "left";
        ctx.fillText(label, x + 10, ry);
        ctx.textAlign = "right";
        ctx.fillText(valueText, x + w - 10, ry);

        ctx.fillStyle = "rgba(255,240,210,0.16)";
        this._roundRect(ctx, x + 10, ry + 5, w - 20, 6, 3);
        ctx.fill();
        ctx.fillStyle = barColor;
        this._roundRect(ctx, x + 10, ry + 5, (w - 20) * Math.max(0, Math.min(1, ratio)), 6, 3);
        ctx.fill();
      };

      const pColor = psi > 17 ? "#ff6b57" : psi >= 11 ? "#72e092" : "#f5c25b";
      drawBar("PRESSURE", `${psi.toFixed(1)} PSI`, psi / 22, pColor, y + 38);

      const inkColor = ink < 25 ? "#ff6b57" : ink < 55 ? "#f5c25b" : "#8ce0a3";
      drawBar("INK LEVEL", `${Math.round(ink)}%`, ink / 100, inkColor, y + 66);

      const cLabel = cycleInfo ? (cycleInfo.complete ? "DONE" : cycleInfo.stageName.toUpperCase()) : "READY";
      drawBar("CYCLE", cLabel, cyclePct, "#e0b861", y + 94);

      drawBar("TRAYS", `${traysDone}/${autoclave.totalSeals} STERILE`, autoclave.totalSeals ? traysDone / autoclave.totalSeals : 0, "#72e092", y + 122);

      // Mirror alignment & remaining time line
      ctx.fillStyle = alignedCount === defs.length ? "#a8f0bc" : "#f6d99c";
      ctx.font = `600 9px ${CONFIG.FONTS.display}`;
      ctx.textAlign = "left";
      ctx.fillText(`MIRRORS: ${alignedCount}/${defs.length} ALIGNED`, x + 10, y + 150);
      ctx.fillStyle = inkTimeLeft < 12 ? "#ffaaa0" : "#e8d5b0";
      ctx.fillText(`TIME LEFT: ~${inkTimeLeft}s`, x + 10, y + 165);

      // Compact objectives checklist
      const objs = [
        { done: autoclave.litSeals >= autoclave.totalSeals, text: "Connect all wax seals" },
        { done: psi >= 11 && psi <= 17, text: "Hold 11–17 PSI band" },
        { done: alignedCount === defs.length, text: "Align mirror panels" },
        { done: Boolean(autoclave.cycleComplete), text: "Finish steam cycle [C]" },
      ];
      objs.forEach((obj, i) => {
        ctx.fillStyle = obj.done ? "#8ce0a3" : "rgba(244, 232, 206, 0.72)";
        ctx.font = `600 9px ${CONFIG.FONTS.serif}`;
        ctx.fillText(`${obj.done ? "✓" : "○"} ${obj.text}`, x + 10, y + 184 + i * 13);
      });

      ctx.restore();
    }

    _drawCopperPipe(ctx, x, y, w, h) {
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, "#d79f62");
      grad.addColorStop(0.5, "#8f5b2f");
      grad.addColorStop(1, "#4e2e16");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "#3a2210";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x, y, w, h);
    }

    _drawSteamValve(ctx, cx, cy, r, angle, opts) {
      const o = opts || {};
      const isOpen = Boolean(o.open);
      const flash = Math.max(0, Math.min(1, o.flash || 0));
      const hovered = Boolean(o.hovered);
      const animTime = o.animTime || 0;

      ctx.save();
      ctx.translate(cx, cy);

      // Activation steam puff & pulse ring feedback
      if (flash > 0.02) {
        const ringR = r + 6 + (1 - flash) * 18;
        ctx.strokeStyle = isOpen
          ? `rgba(124, 228, 152, ${(flash * 0.85).toFixed(3)})`
          : `rgba(244, 202, 112, ${(flash * 0.85).toFixed(3)})`;
        ctx.lineWidth = 3 * flash + 1;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Short burst of steam radiating sideways
        for (let i = 0; i < 4; i += 1) {
          const a = -0.6 + i * 0.4 + (1 - flash) * 0.25;
          const dist = r + (1 - flash) * 24;
          ctx.fillStyle = `rgba(248, 240, 220, ${(flash * 0.45).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * dist * -1, Math.sin(a) * dist, 3.5 + (1 - flash) * 5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (hovered) {
        ctx.strokeStyle = "rgba(241, 207, 122, 0.85)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Continuous subtle steam jet while valve is OPEN
      if (isOpen) {
        for (let i = 0; i < 3; i += 1) {
          const t = (animTime * 0.9 + i * 0.33) % 1;
          ctx.fillStyle = `rgba(244, 232, 206, ${(Math.sin(t * Math.PI) * 0.28).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(-r - 2 - t * 18, Math.sin(t * 7 + i) * 4, 3 + t * 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Rotating handwheel
      ctx.save();
      ctx.rotate(angle);
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 8;

      const wheelColor = isOpen ? "#3f8d53" : "#a63626";
      const spokeColor = isOpen ? "#2d6b3e" : "#8a2b20";

      ctx.strokeStyle = spokeColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-r + 3, 0);
      ctx.lineTo(r - 3, 0);
      ctx.moveTo(0, -r + 3);
      ctx.lineTo(0, r - 3);
      ctx.stroke();

      ctx.strokeStyle = wheelColor;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = isOpen ? "#b8f2c8" : "#f0c975";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
      ctx.stroke();

      // Center brass hub nut
      ctx.fillStyle = flash > 0.2 ? "#fff0be" : "#d9a955";
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#4d3316";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      // Keycap badge & OPEN/SHUT indicator below valve
      if (o.keyLabel) {
        ctx.fillStyle = isOpen ? "#234f30" : "#3a2515";
        this._roundRect(ctx, -16, r + 4, 32, 13, 3);
        ctx.fill();
        ctx.strokeStyle = isOpen ? "#8ce0a3" : "#d9a955";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#fae7bf";
        ctx.font = `700 8px ${CONFIG.FONTS.display}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`[${o.keyLabel}]`, 0, r + 10.5);
      }

      ctx.restore();
    }

    _drawSterilizationTrays(ctx, x, startY, autoclave) {
      const count = Math.max(1, Math.min(4, autoclave.totalSeals));
      const trayW = 66;
      const trayH = count >= 4 ? 38 : 44;
      const gap = count >= 4 ? 9 : 12;
      const allSterile = Boolean(autoclave.traySterilized || autoclave.cycleComplete);
      const cycling = Boolean(autoclave.cycleRunning && !allSterile);

      ctx.save();
      ctx.font = `700 9px ${CONFIG.FONTS.display}`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(88, 58, 34, 0.85)";
      ctx.fillText("TRAYS", x + trayW * 0.5, startY - 10);

      for (let i = 0; i < count; i += 1) {
        const ty = startY + i * (trayH + gap);
        const lit = allSterile || i < autoclave.litSeals;

        // Connecting brass conduit tube from the autoclave chamber edge to each sealed tray
        ctx.strokeStyle = lit ? "#3b7a4b" : cycling ? "#d49a3a" : "#8f6b41";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 12, ty + trayH * 0.5);
        ctx.lineTo(x, ty + trayH * 0.5);
        ctx.stroke();

        // Tray housing
        ctx.fillStyle = lit ? "#d9ead8" : cycling ? "#f6e7c4" : "#e9d7b5";
        this._roundRect(ctx, x, ty, trayW, trayH, 4);
        ctx.fill();
        ctx.strokeStyle = lit ? "#3b7a4b" : cycling ? "#c98b2c" : "#9c7442";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Sealed tray slats
        ctx.strokeStyle = lit
          ? "rgba(59, 122, 75, 0.45)"
          : cycling
            ? "rgba(201, 139, 44, 0.35)"
            : "rgba(108, 82, 58, 0.28)";
        ctx.lineWidth = 1;
        for (let s = 10; s <= 24; s += 7) {
          ctx.beginPath();
          ctx.moveTo(x + 8, ty + s);
          ctx.lineTo(x + trayW - 8, ty + s);
          ctx.stroke();
        }

        // Seal status badge
        ctx.fillStyle = lit ? "#275e36" : cycling ? "#8a5a14" : "#742116";
        ctx.font = `700 8px ${CONFIG.FONTS.display}`;
        ctx.fillText(lit ? "STERILE ✓" : cycling ? "CYCLING" : "SEALED", x + trayW * 0.5, ty + trayH - 8);
      }
      ctx.restore();
    }

    _drawLivePressureGauge(ctx, cx, cy, r, pressure, animTime) {
      const clamped = Math.max(0, Math.min(1, pressure));
      const wobble = clamped > 0.05 && !this.reducedMotion ? Math.sin(animTime * 9) * 0.025 : 0;
      const needleAngle = -Math.PI * 0.8 + (clamped + wobble) * Math.PI * 1.6;

      ctx.save();
      ctx.translate(cx, cy);

      // Brass bezel
      ctx.fillStyle = "#b38132";
      ctx.beginPath();
      ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#4d3316";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Parchment dial face
      ctx.fillStyle = "#fbf2dc";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Colored safe/peak arc
      ctx.strokeStyle = clamped >= 0.99 ? "#3b7a4b" : CONFIG.PALETTE.rubricRed;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, -Math.PI * 0.8, needleAngle);
      ctx.stroke();

      // Dial tick marks
      ctx.strokeStyle = "#3d2a1b";
      ctx.lineWidth = 1.2;
      for (let i = 0; i <= 6; i += 1) {
        const a = -Math.PI * 0.8 + (i / 6) * Math.PI * 1.6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r - 10), Math.sin(a) * (r - 10));
        ctx.lineTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3));
        ctx.stroke();
      }

      // Needle
      ctx.strokeStyle = "#7a1f15";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(needleAngle) * (r - 7), Math.sin(needleAngle) * (r - 7));
      ctx.stroke();

      // Hub pin
      ctx.fillStyle = "#2d2118";
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#5b4129";
      ctx.font = `700 8px ${CONFIG.FONTS.display}`;
      ctx.textAlign = "center";
      ctx.fillText("PSI", 0, r - 9);
      ctx.restore();
    }

    _drawTiles(ctx, folio, elapsed, solveGlow) {
      const m = this.getBoardMetrics(folio);
      const gap = Math.max(4, Math.round(m.tileSize * 0.032));

      for (let i = 0; i < folio.tiles.length; i += 1) {
        const t = folio.tiles[i];
        const tx = m.gridX + t.col * m.tileSize;
        const ty = m.gridY + t.row * m.tileSize;
        const cx = tx + m.tileSize * 0.5;
        const cy = ty + m.tileSize * 0.5;
        const inner = m.tileSize - gap * 2;
        const hovered = i === this.hoveredIndex && !t.locked && t.type !== "empty";

        ctx.save();
        if (t.type === "empty") {
          ctx.fillStyle = "rgba(218, 194, 152, 0.24)";
          this._roundRect(ctx, tx + gap, ty + gap, inner, inner, 5);
          ctx.fill();
          ctx.strokeStyle = "rgba(138, 106, 68, 0.22)";
          ctx.lineWidth = 1;
          ctx.stroke();

          if (t.glyph) {
            ctx.fillStyle = "rgba(138, 106, 68, 0.36)";
            ctx.font = `${Math.round(m.tileSize * 0.26)}px ${CONFIG.FONTS.serif}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(t.glyph, cx, cy + 1);
          }
          ctx.restore();
          continue;
        }

        ctx.fillStyle = t.locked
          ? CONFIG.PALETTE.tileLockedFill
          : hovered
            ? "#fdf5e4"
            : CONFIG.PALETTE.tileFill;

        if (hovered) {
          ctx.shadowColor = "rgba(198, 146, 56, 0.4)";
          ctx.shadowBlur = 13;
        }

        this._roundRect(ctx, tx + gap, ty + gap, inner, inner, 6);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = t.lit
          ? "rgba(178, 56, 38, 0.58)"
          : hovered
            ? CONFIG.PALETTE.goldLeaf
            : CONFIG.PALETTE.tileBorder;
        ctx.lineWidth = hovered ? 2.2 : 1.4;
        ctx.stroke();

        ctx.strokeStyle = "rgba(108, 82, 58, 0.14)";
        ctx.lineWidth = 1;
        this._roundRect(ctx, tx + gap + 6, ty + gap + 6, inner - 12, inner - 12, 4);
        ctx.stroke();

        if (!t.locked) {
          ctx.fillStyle = hovered ? CONFIG.PALETTE.goldLeaf : "rgba(148, 114, 68, 0.48)";
          const o = gap + 11;
          ctx.beginPath();
          ctx.arc(tx + o, ty + o, 2, 0, Math.PI * 2);
          ctx.arc(tx + m.tileSize - o, ty + o, 2, 0, Math.PI * 2);
          ctx.arc(tx + o, ty + m.tileSize - o, 2, 0, Math.PI * 2);
          ctx.arc(tx + m.tileSize - o, ty + m.tileSize - o, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t.displayAngle);
        this._drawTilePassages(ctx, t, m.tileSize, elapsed, solveGlow);
        ctx.restore();
      }
    }

    _drawTilePassages(ctx, tile, size, elapsed, solveGlow) {
      const half = size * 0.5;
      const mask = tile.baseMask;
      const channelW = Math.max(10, size * 0.15);
      const pulse = tile.lit ? 0.5 + 0.5 * Math.sin(elapsed * 4.2 + tile.index * 0.7) : 0;

      const strokeArms = (strokeStyle, lineWidth) => {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (mask & DIR.N) {
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -half + 2);
        }
        if (mask & DIR.E) {
          ctx.moveTo(0, 0);
          ctx.lineTo(half - 2, 0);
        }
        if (mask & DIR.S) {
          ctx.moveTo(0, 0);
          ctx.lineTo(0, half - 2);
        }
        if (mask & DIR.W) {
          ctx.moveTo(0, 0);
          ctx.lineTo(-half + 2, 0);
        }
        ctx.stroke();
      };

      strokeArms(CONFIG.PALETTE.inkDark, channelW + 5);
      strokeArms(tile.lit ? CONFIG.PALETTE.inkChannelLit : "#8f7454", channelW);

      if (tile.lit) {
        const innerColor =
          solveGlow > 0.05
            ? CONFIG.PALETTE.goldBright
            : `rgba(241, 207, 122, ${(0.72 + pulse * 0.25).toFixed(3)})`;
        strokeArms(innerColor, Math.max(3, channelW * 0.36));
      } else {
        strokeArms("rgba(248, 238, 217, 0.3)", Math.max(2, channelW * 0.2));
      }

      if (tile.type === "source") {
        this._drawSourceEmblem(ctx, size, elapsed);
      } else if (tile.type === "seal") {
        this._drawSealEmblem(ctx, size, tile.lit, elapsed, solveGlow);
      } else if (tile.type === "cross") {
        ctx.fillStyle = tile.lit ? CONFIG.PALETTE.goldLeaf : "#7b6246";
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = CONFIG.PALETTE.inkDark;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fae7bf";
        ctx.font = `${Math.round(size * 0.16)}px ${CONFIG.FONTS.serif}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("✦", 0, 1);
      } else {
        ctx.fillStyle = tile.lit ? CONFIG.PALETTE.goldBright : CONFIG.PALETTE.inkDark;
        ctx.beginPath();
        ctx.arc(0, 0, channelW * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawSourceEmblem(ctx, size, elapsed) {
      const r = size * 0.24;
      const glow = 0.7 + 0.3 * Math.sin(elapsed * 3.4);

      ctx.save();
      ctx.shadowColor = "rgba(182, 52, 35, 0.65)";
      ctx.shadowBlur = 14 * glow;
      ctx.fillStyle = CONFIG.PALETTE.rubricRed;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = CONFIG.PALETTE.goldBright;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#fff4d9";
      ctx.font = `700 ${Math.round(size * 0.23)}px ${CONFIG.FONTS.display}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("✦", 0, 1);
      ctx.restore();
    }

    _drawSealEmblem(ctx, size, lit, elapsed, solveGlow) {
      const r = size * 0.25;
      ctx.save();

      if (lit) {
        const pulse = 0.75 + 0.25 * Math.sin(elapsed * 5);
        ctx.shadowColor = "rgba(235, 190, 92, 0.85)";
        ctx.shadowBlur = (16 + solveGlow * 12) * pulse;
      }

      ctx.fillStyle = lit ? CONFIG.PALETTE.rubricRed : "#6e5543";
      ctx.beginPath();
      const lobes = 12;
      for (let i = 0; i <= lobes * 2; i += 1) {
        const angle = (i / (lobes * 2)) * Math.PI * 2;
        const rad = i % 2 === 0 ? r * 1.06 : r * 0.92;
        const px = Math.cos(angle) * rad;
        const py = Math.sin(angle) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = lit ? CONFIG.PALETTE.goldBright : "rgba(44, 32, 23, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = lit ? "#fff2cf" : "#cbb799";
      ctx.font = `700 ${Math.round(size * 0.21)}px ${CONFIG.FONTS.serif}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("◈", 0, 1);
      ctx.restore();
    }

    /**
     * Historical laboratory desk props framing the manuscript corners.
     */
    _drawDeskProps(ctx, animTime, flicker) {
      // Upper-left: Flickering brass candlestick
      this._drawCandleProp(ctx, 42, 60, animTime, flicker);

      // Upper-right: Glass inkwell & goose-feather quill resting diagonally
      this._drawInkwellAndQuill(ctx, 1152, 86);

      // Lower-left: Brass magnifying lens resting on the wood desk corner
      this._drawMagnifierProp(ctx, 44, 672);

      // Lower-right: Glowing alchemical round-bottom flask with rising steam wisps
      this._drawAlchemyFlaskProp(ctx, 1152, 668, animTime);
    }

    _drawCandleProp(ctx, cx, cy, animTime, flicker) {
      ctx.save();
      ctx.translate(cx, cy);

      // Brass saucer shadow
      ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      const brass = ctx.createRadialGradient(-6, -6, 3, 0, 0, 29);
      brass.addColorStop(0, "#f2cf7c");
      brass.addColorStop(0.55, "#b38132");
      brass.addColorStop(1, "#5c3f14");
      ctx.fillStyle = brass;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Beeswax stub
      ctx.fillStyle = "#efe0bc";
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#c9ab78";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Animated flame glow
      const swayX = this.reducedMotion ? 0 : Math.sin(animTime * 7.8) * 1.6;
      const flameR = 11 * flicker;
      const glow = ctx.createRadialGradient(swayX, -2, 1, swayX, -2, flameR * 4.5);
      glow.addColorStop(0, "rgba(255, 226, 138, 0.68)");
      glow.addColorStop(0.45, "rgba(255, 166, 62, 0.24)");
      glow.addColorStop(1, "rgba(255, 140, 40, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(swayX, -2, flameR * 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Flame core
      ctx.fillStyle = "#fff5cb";
      ctx.beginPath();
      ctx.arc(swayX, -1, 5.2 * flicker, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffae42";
      ctx.beginPath();
      ctx.arc(swayX, 0, 7 * flicker, 0, Math.PI * 2);
      ctx.globalAlpha = 0.55;
      ctx.fill();

      ctx.restore();
    }

    _drawInkwellAndQuill(ctx, cx, cy) {
      ctx.save();
      ctx.translate(cx, cy);

      // Inkwell shadow & octagonal glass bottle
      ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = "#1c181d";
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = "#9d8360";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Specular ink sheen
      ctx.fillStyle = "rgba(182, 206, 228, 0.28)";
      ctx.beginPath();
      ctx.ellipse(-6, -6, 6, 3.2, -0.6, 0, Math.PI * 2);
      ctx.fill();

      // Goose-feather quill resting downward-left
      ctx.rotate(2.15);
      ctx.strokeStyle = "#d9c9a8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(74, 0);
      ctx.stroke();

      const featherGrad = ctx.createLinearGradient(18, -10, 78, 10);
      featherGrad.addColorStop(0, "#f3ead4");
      featherGrad.addColorStop(0.65, "#dfd0b2");
      featherGrad.addColorStop(1, "#a8916f");
      ctx.fillStyle = featherGrad;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.quadraticCurveTo(42, -16, 80, -2);
      ctx.quadraticCurveTo(46, 13, 18, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawMagnifierProp(ctx, cx, cy) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.78);

      // Handle
      ctx.fillStyle = "#5a3219";
      ctx.strokeStyle = "#c89b49";
      ctx.lineWidth = 1.6;
      this._roundRect(ctx, -38, -5, 28, 10, 4);
      ctx.fill();
      ctx.stroke();

      // Brass ring & glass lens
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "rgba(196, 222, 226, 0.22)";
      ctx.beginPath();
      ctx.arc(8, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = "#d7aa54";
      ctx.lineWidth = 4;
      ctx.stroke();

      // Lens specular highlight
      ctx.strokeStyle = "rgba(255, 248, 226, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(8, 0, 14, -2.3, -1.0);
      ctx.stroke();

      ctx.restore();
    }

    _drawAlchemyFlaskProp(ctx, cx, cy, animTime) {
      ctx.save();
      ctx.translate(cx, cy);

      // Rising gentle steam wisps (nod to historical autoclave lab)
      for (let i = 0; i < this.steam.length; i += 1) {
        const w = this.steam[i];
        const t = (animTime * 0.22 + w.phase) % 1;
        const sy = -18 - t * 62;
        const sx = Math.sin(t * Math.PI * 2 + i) * 8 + w.drift * t * 0.4;
        const alpha = Math.sin(t * Math.PI) * 0.17;
        ctx.fillStyle = `rgba(244, 232, 206, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, w.size * (0.65 + t * 0.75), 0, Math.PI * 2);
        ctx.fill();
      }

      // Flask glow on oak table
      const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
      glow.addColorStop(0, "rgba(116, 178, 134, 0.35)");
      glow.addColorStop(1, "rgba(116, 178, 134, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();

      // Round-bottom glass bulb viewed overhead-angled
      ctx.fillStyle = "rgba(42, 82, 62, 0.85)";
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(218, 224, 204, 0.55)";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Glass neck rim
      ctx.fillStyle = "rgba(214, 228, 212, 0.26)";
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#d9c9a8";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Highlight arc
      ctx.strokeStyle = "rgba(255, 252, 235, 0.42)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17, -2.5, -1.25);
      ctx.stroke();

      ctx.restore();
    }

    _drawCandleAtmosphere(ctx, animTime, flicker) {
      // Soft warm directional candle wash coming from upper-left prop
      const light = ctx.createRadialGradient(54, 68, 40, 220, 220, 820);
      light.addColorStop(0, `rgba(255, 198, 108, ${(0.12 * flicker).toFixed(3)})`);
      light.addColorStop(0.45, `rgba(255, 178, 86, ${(0.045 * flicker).toFixed(3)})`);
      light.addColorStop(1, "rgba(255, 160, 68, 0)");
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, CONFIG.VIRTUAL_WIDTH, CONFIG.VIRTUAL_HEIGHT);

      // Gentle vignette around outer frame corners for historical studio depth
      const vig = ctx.createRadialGradient(
        CONFIG.VIRTUAL_WIDTH * 0.5,
        CONFIG.VIRTUAL_HEIGHT * 0.5,
        360,
        CONFIG.VIRTUAL_WIDTH * 0.5,
        CONFIG.VIRTUAL_HEIGHT * 0.5,
        740
      );
      vig.addColorStop(0, "rgba(0, 0, 0, 0)");
      vig.addColorStop(1, "rgba(10, 5, 2, 0.34)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, CONFIG.VIRTUAL_WIDTH, CONFIG.VIRTUAL_HEIGHT);
    }

    _drawDustMotes(ctx, elapsed) {
      ctx.save();
      for (let i = 0; i < this.dust.length; i += 1) {
        const p = this.dust[i];
        const flicker = 0.65 + 0.35 * Math.sin(elapsed * 1.6 + p.phase);
        ctx.fillStyle = `rgba(250, 226, 166, ${(p.alpha * flicker).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawDebugOverlay(ctx, folio) {
      const m = this.getBoardMetrics(folio);
      ctx.save();
      ctx.strokeStyle = "rgba(38, 128, 210, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(0, 0, CONFIG.VIRTUAL_WIDTH, CONFIG.VIRTUAL_HEIGHT);
      ctx.strokeRect(m.gridX, m.gridY, m.gridW, m.gridH);

      ctx.fillStyle = "rgba(18, 42, 70, 0.85)";
      ctx.fillRect(10, 10, 300, 28);
      ctx.fillStyle = "#e6f2ff";
      ctx.font = "12px monospace";
      ctx.fillText(
        `Canvas ${this.cssWidth}×${this.cssHeight} @${this.dpr}x  scale=${this.transform.scale.toFixed(2)}`,
        18,
        28
      );
      ctx.restore();
    }

    _drawWrappedText(ctx, text, x, startY, maxWidth, lineHeight) {
      const words = text.split(" ");
      let line = "";
      let y = startY;
      for (let i = 0; i < words.length; i += 1) {
        const test = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(test).width > maxWidth && line) {
          ctx.fillText(line, x, y);
          line = words[i];
          y += lineHeight;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, x, y);
    }

    _roundRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    }
  }

  ManuscriptGame.ManuscriptRenderer = ManuscriptRenderer;
})(window);
