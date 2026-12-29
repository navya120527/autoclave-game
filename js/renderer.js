/**
 * 2D HTML5 Canvas renderer for the illuminated manuscript puzzle spread.
 * Handles DPR-aware scaling, responsive letterboxing, procedural parchment
 * textures, ambient dust motes, tile geometry, and optional layout debug grid.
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

      // Active CSS-space transform mapping the virtual page cleanly into the canvas
      this.transform = {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      };

      this.showDebugGrid = CONFIG.SHOW_DEBUG_GRID;
      this.parchmentCanvas = Textures.createParchmentTexture(
        CONFIG.VIRTUAL_WIDTH - CONFIG.PAGE_MARGIN_X * 2,
        CONFIG.VIRTUAL_HEIGHT - CONFIG.PAGE_MARGIN_Y * 2
      );

      this.dust = this._createDustParticles(CONFIG.DUST_PARTICLE_COUNT);
      this.hoveredIndex = -1;
    }

    _createDustParticles(count) {
      const rng = Textures.createRng(2026);
      const list = [];
      for (let i = 0; i < count; i += 1) {
        list.push({
          x: rng() * CONFIG.VIRTUAL_WIDTH,
          y: rng() * CONFIG.VIRTUAL_HEIGHT,
          r: 1.0 + rng() * 2.1,
          vx: (rng() - 0.5) * 9,
          vy: -4 - rng() * 10,
          alpha: 0.1 + rng() * 0.28,
          phase: rng() * Math.PI * 2,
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
      for (let i = 0; i < this.dust.length; i += 1) {
        const p = this.dust[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y < -10) {
          p.y = CONFIG.VIRTUAL_HEIGHT + 10;
        }
        if (p.x < -10) {
          p.x = CONFIG.VIRTUAL_WIDTH + 10;
        } else if (p.x > CONFIG.VIRTUAL_WIDTH + 10) {
          p.x = -10;
        }
      }
    }

    render(state) {
      const ctx = this.ctx;
      const { folio, elapsed, solveGlow, gameState } = state;

      // Clear in physical pixels with deep scriptorium wood tone
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = "#201610";
      ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

      // Draw subtle radial desk light behind the folio
      const bgGrad = ctx.createRadialGradient(
        this.cssWidth * 0.5,
        this.cssHeight * 0.48,
        Math.min(this.cssWidth, this.cssHeight) * 0.1,
        this.cssWidth * 0.5,
        this.cssHeight * 0.5,
        Math.max(this.cssWidth, this.cssHeight) * 0.72
      );
      bgGrad.addColorStop(0, "#3a291d");
      bgGrad.addColorStop(0.55, "#241912");
      bgGrad.addColorStop(1, "#160f0a");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

      // Enter virtual coordinate space
      ctx.translate(this.transform.offsetX, this.transform.offsetY);
      ctx.scale(this.transform.scale, this.transform.scale);

      this._drawBookSpread(ctx);
      this._drawMarginColumn(ctx, folio, gameState);
      this._drawBoardFrame(ctx, folio, solveGlow);
      this._drawTiles(ctx, folio, elapsed, solveGlow);
      this._drawDustMotes(ctx, elapsed);

      if (this.showDebugGrid) {
        this._drawDebugOverlay(ctx, folio);
      }
    }

    _drawBookSpread(ctx) {
      const x = CONFIG.PAGE_MARGIN_X;
      const y = CONFIG.PAGE_MARGIN_Y;
      const w = CONFIG.VIRTUAL_WIDTH - CONFIG.PAGE_MARGIN_X * 2;
      const h = CONFIG.VIRTUAL_HEIGHT - CONFIG.PAGE_MARGIN_Y * 2;

      // Deep book cover shadow
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.58)";
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 14;
      this._roundRect(ctx, x - 12, y - 8, w + 24, h + 16, 10);
      ctx.fillStyle = "#3c2618";
      ctx.fill();
      ctx.restore();

      // Leather binding rim
      ctx.strokeStyle = "#8a6234";
      ctx.lineWidth = 2;
      this._roundRect(ctx, x - 12, y - 8, w + 24, h + 16, 10);
      ctx.stroke();

      // Stacked parchment page edges underneath
      ctx.fillStyle = "#cbb084";
      this._roundRect(ctx, x - 5, y + 3, w + 10, h + 4, 4);
      ctx.fill();
      ctx.fillStyle = "#dcc49a";
      this._roundRect(ctx, x - 2, y + 1, w + 4, h + 2, 4);
      ctx.fill();

      // Main parchment sheet texture
      ctx.save();
      this._roundRect(ctx, x, y, w, h, 4);
      ctx.clip();
      ctx.drawImage(this.parchmentCanvas, x, y, w, h);

      // Subtle vertical fold line between margin page and puzzle plate
      const gutterX = 344;
      const gutterGrad = ctx.createLinearGradient(gutterX - 28, 0, gutterX + 28, 0);
      gutterGrad.addColorStop(0, "rgba(66, 44, 24, 0)");
      gutterGrad.addColorStop(0.5, "rgba(66, 44, 24, 0.14)");
      gutterGrad.addColorStop(1, "rgba(66, 44, 24, 0)");
      ctx.fillStyle = gutterGrad;
      ctx.fillRect(gutterX - 28, y, 56, h);
      ctx.restore();

      // Double-ruled illuminated border
      ctx.strokeStyle = CONFIG.PALETTE.goldLeaf;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 18, y + 18, w - 36, h - 36);

      ctx.strokeStyle = "rgba(74, 52, 34, 0.42)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 24, y + 24, w - 48, h - 48);

      // Corner flourishes
      this._drawCornerFlourish(ctx, x + 24, y + 24, 1, 1);
      this._drawCornerFlourish(ctx, x + w - 24, y + 24, -1, 1);
      this._drawCornerFlourish(ctx, x + 24, y + h - 24, 1, -1);
      this._drawCornerFlourish(ctx, x + w - 24, y + h - 24, -1, -1);
    }

    _drawCornerFlourish(ctx, cx, cy, sx, sy) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      ctx.strokeStyle = CONFIG.PALETTE.goldLeaf;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 26);
      ctx.lineTo(0, 0);
      ctx.lineTo(26, 0);
      ctx.stroke();

      ctx.fillStyle = CONFIG.PALETTE.rubricRed;
      ctx.beginPath();
      ctx.arc(8, 8, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = CONFIG.PALETTE.inkSepia;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(16, 16, 5, Math.PI, Math.PI * 1.5);
      ctx.stroke();
      ctx.restore();
    }

    _drawMarginColumn(ctx, folio) {
      const colX = 110;
      const colW = 212;
      const centerX = colX + colW * 0.5;

      ctx.save();
      ctx.textAlign = "center";

      // Small chapter caption
      ctx.fillStyle = CONFIG.PALETTE.rubricRed;
      ctx.font = `600 13px ${CONFIG.FONTS.display}`;
      ctx.fillText("SCRIPTORIUM", centerX, 118);

      // Illuminated Drop-Cap Folio Numeral badge
      ctx.fillStyle = CONFIG.PALETTE.rubricRed;
      this._roundRect(ctx, centerX - 42, 138, 84, 84, 6);
      ctx.fill();
      ctx.strokeStyle = CONFIG.PALETTE.goldBright;
      ctx.lineWidth = 2.5;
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
      const legendY = 505;
      ctx.strokeStyle = "rgba(108, 82, 58, 0.34)";
      ctx.lineWidth = 1;
      ctx.strokeRect(colX + 8, legendY, colW - 16, 126);

      ctx.textAlign = "left";
      ctx.font = `600 12px ${CONFIG.FONTS.display}`;
      ctx.fillStyle = CONFIG.PALETTE.inkSepia;
      ctx.fillText("KEY TO SYMBOLS", colX + 26, legendY + 26);

      // Source legend swatch
      this._drawLegendDot(ctx, colX + 36, legendY + 56, CONFIG.PALETTE.rubricRed, "✦");
      ctx.fillStyle = CONFIG.PALETTE.inkDark;
      ctx.font = `500 17px ${CONFIG.FONTS.serif}`;
      ctx.fillText("Rubric Source", colX + 58, legendY + 62);

      // Seal legend swatch
      this._drawLegendDot(ctx, colX + 36, legendY + 94, CONFIG.PALETTE.goldLeaf, "◈");
      ctx.fillStyle = CONFIG.PALETTE.inkDark;
      ctx.fillText("Wax Seal Goal", colX + 58, legendY + 100);

      // Subtle Latin rubric note at bottom
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(108, 82, 58, 0.72)";
      ctx.font = `italic 500 15px ${CONFIG.FONTS.serif}`;
      ctx.fillText(folio.marginNote, centerX, 660);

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

    _drawBoardFrame(ctx, folio, solveGlow) {
      const m = this.getBoardMetrics(folio);

      ctx.save();
      // Subtle recessed parchment plate for the puzzle grid
      ctx.fillStyle = "rgba(116, 86, 52, 0.08)";
      this._roundRect(ctx, m.panelX, m.panelY, m.panelW, m.panelH, 6);
      ctx.fill();

      // Glowing golden halo when solved
      if (solveGlow > 0.01) {
        ctx.shadowColor = "rgba(224, 184, 97, 0.7)";
        ctx.shadowBlur = 24 * solveGlow;
      }

      ctx.strokeStyle =
        solveGlow > 0.01
          ? CONFIG.PALETTE.goldBright
          : "rgba(108, 82, 58, 0.45)";
      ctx.lineWidth = 2;
      this._roundRect(ctx, m.gridX - 10, m.gridY - 10, m.gridW + 20, m.gridH + 20, 6);
      ctx.stroke();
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

        // Base parchment tile card
        ctx.save();
        if (t.type === "empty") {
          ctx.fillStyle = "rgba(218, 194, 152, 0.28)";
          this._roundRect(ctx, tx + gap, ty + gap, inner, inner, 5);
          ctx.fill();
          ctx.strokeStyle = "rgba(138, 106, 68, 0.2)";
          ctx.lineWidth = 1;
          ctx.stroke();

          if (t.glyph) {
            ctx.fillStyle = "rgba(138, 106, 68, 0.34)";
            ctx.font = `${Math.round(m.tileSize * 0.26)}px ${CONFIG.FONTS.serif}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(t.glyph, cx, cy + 1);
          }
          ctx.restore();
          continue;
        }

        // Card fill & border
        ctx.fillStyle = t.locked
          ? CONFIG.PALETTE.tileLockedFill
          : hovered
            ? "#fdf5e4"
            : CONFIG.PALETTE.tileFill;

        if (hovered) {
          ctx.shadowColor = "rgba(198, 146, 56, 0.36)";
          ctx.shadowBlur = 12;
        }

        this._roundRect(ctx, tx + gap, ty + gap, inner, inner, 6);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = t.lit
          ? "rgba(178, 56, 38, 0.55)"
          : hovered
            ? CONFIG.PALETTE.goldLeaf
            : CONFIG.PALETTE.tileBorder;
        ctx.lineWidth = hovered ? 2.2 : 1.4;
        ctx.stroke();

        // Subtle inner ruled square
        ctx.strokeStyle = "rgba(108, 82, 58, 0.14)";
        ctx.lineWidth = 1;
        this._roundRect(
          ctx,
          tx + gap + 6,
          ty + gap + 6,
          inner - 12,
          inner - 12,
          4
        );
        ctx.stroke();

        // Small rotation-hint brass pins on movable tiles
        if (!t.locked) {
          ctx.fillStyle = hovered ? CONFIG.PALETTE.goldLeaf : "rgba(148, 114, 68, 0.45)";
          const o = gap + 11;
          ctx.beginPath();
          ctx.arc(tx + o, ty + o, 2, 0, Math.PI * 2);
          ctx.arc(tx + m.tileSize - o, ty + o, 2, 0, Math.PI * 2);
          ctx.arc(tx + o, ty + m.tileSize - o, 2, 0, Math.PI * 2);
          ctx.arc(tx + m.tileSize - o, ty + m.tileSize - o, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Draw rotated ink conduits & center ornament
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

      // Helper draws all arms present in baseMask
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

      // Outer ink border
      strokeArms(CONFIG.PALETTE.inkDark, channelW + 5);

      // Base brass/sepia ink channel
      strokeArms(
        tile.lit ? CONFIG.PALETTE.inkChannelLit : "#8f7454",
        channelW
      );

      // Illuminated golden center ribbon when connected to the source
      if (tile.lit) {
        const innerColor =
          solveGlow > 0.05
            ? CONFIG.PALETTE.goldBright
            : `rgba(241, 207, 122, ${(0.72 + pulse * 0.25).toFixed(3)})`;
        strokeArms(innerColor, Math.max(3, channelW * 0.36));
      } else {
        strokeArms("rgba(248, 238, 217, 0.3)", Math.max(2, channelW * 0.2));
      }

      // Draw specialized centerpiece ornament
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
        // Neat circular joint cap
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

      // Scalloped wax seal silhouette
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

    _drawDustMotes(ctx, elapsed) {
      ctx.save();
      for (let i = 0; i < this.dust.length; i += 1) {
        const p = this.dust[i];
        const flicker = 0.65 + 0.35 * Math.sin(elapsed * 1.6 + p.phase);
        ctx.fillStyle = `rgba(248, 224, 168, ${(p.alpha * flicker).toFixed(3)})`;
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
      ctx.fillRect(10, 10, 290, 28);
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
