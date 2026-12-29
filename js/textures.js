/**
 * Procedural offscreen canvas textures for:
 *  - Medieval aged calfskin vellum parchment (laid lines, foxing, water stains, watermark)
 *  - Warm oak/walnut scriptorium laboratory desk (planks, wood grain, patina)
 * Zero external image assets required — works cleanly on file:// and HTTP servers.
 */
(function (root) {
  "use strict";

  const ManuscriptGame = (root.ManuscriptGame = root.ManuscriptGame || {});
  const { CONFIG } = ManuscriptGame;

  /**
   * Deterministic PRNG (Mulberry32) so textures look identical every session.
   */
  function createRng(seed) {
    let state = seed >>> 0;
    return function next() {
      state += 0x6d2b79f5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Generate an aged oak/walnut scriptorium desk background texture.
   */
  function createDeskTexture(width, height) {
    const offscreen = document.createElement("canvas");
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext("2d");
    const rng = createRng(1519);

    // Rich walnut base
    const baseGrad = ctx.createRadialGradient(
      width * 0.42,
      height * 0.34,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    baseGrad.addColorStop(0, "#4a3322");
    baseGrad.addColorStop(0.45, "#2f2015");
    baseGrad.addColorStop(1, "#160e09");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle horizontal timber plank seams
    const plankCount = 5;
    const plankH = height / plankCount;
    for (let i = 1; i < plankCount; i += 1) {
      const py = Math.round(i * plankH);
      ctx.fillStyle = "rgba(10, 5, 2, 0.36)";
      ctx.fillRect(0, py - 1, width, 2);
      ctx.fillStyle = "rgba(128, 86, 52, 0.12)";
      ctx.fillRect(0, py + 1, width, 1);
    }

    // Flowing organic wood grain streaks
    for (let i = 0; i < 210; i += 1) {
      const y0 = rng() * height;
      const amp = 2 + rng() * 9;
      const freq = 0.002 + rng() * 0.006;
      const phase = rng() * Math.PI * 2;
      const isLight = rng() > 0.62;
      ctx.strokeStyle = isLight
        ? `rgba(138, 92, 54, ${(0.03 + rng() * 0.045).toFixed(3)})`
        : `rgba(18, 10, 5, ${(0.05 + rng() * 0.09).toFixed(3)})`;
      ctx.lineWidth = 0.8 + rng() * 2.2;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 24) {
        const y = y0 + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Faint antique cup / flask ring stain near lower right
    ctx.save();
    ctx.strokeStyle = "rgba(18, 10, 6, 0.2)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(width * 0.91, height * 0.72, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(120, 82, 48, 0.08)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(width * 0.91, height * 0.72, 38, 0.4, 2.8);
    ctx.stroke();
    ctx.restore();

    // Fine surface dust & patina specks
    for (let i = 0; i < 420; i += 1) {
      ctx.fillStyle =
        rng() > 0.5
          ? `rgba(218, 178, 126, ${(0.02 + rng() * 0.035).toFixed(3)})`
          : `rgba(8, 4, 2, ${(0.04 + rng() * 0.08).toFixed(3)})`;
      ctx.fillRect(rng() * width, rng() * height, 1.5, 1.5);
    }

    return offscreen;
  }

  /**
   * Generate an illuminated medieval calfskin vellum parchment spread.
   */
  function createParchmentTexture(width, height) {
    const offscreen = document.createElement("canvas");
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext("2d");
    const rng = createRng(1452);

    // Warm base vellum gradient slightly brighter near upper-left candle side
    const baseGrad = ctx.createRadialGradient(
      width * 0.34,
      height * 0.38,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.68
    );
    baseGrad.addColorStop(0, "#fbf3e2");
    baseGrad.addColorStop(0.55, CONFIG.PALETTE.parchmentBase);
    baseGrad.addColorStop(0.88, CONFIG.PALETTE.parchmentShade);
    baseGrad.addColorStop(1, "#c8a974");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    // Laid rag-paper horizontal lines + faint vertical chain lines
    ctx.strokeStyle = "rgba(110, 82, 50, 0.048)";
    ctx.lineWidth = 1;
    for (let y = 10; y < height; y += 13) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(110, 82, 50, 0.028)";
    for (let x = 44; x < width; x += 72) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Broad sepia aging washes & vellum clouding
    for (let i = 0; i < 42; i += 1) {
      const cx = rng() * width;
      const cy = rng() * height;
      const r = 40 + rng() * 155;
      const spot = ctx.createRadialGradient(cx, cy, 6, cx, cy, r);
      const warm = rng() > 0.35;
      const alpha = 0.02 + rng() * 0.05;
      spot.addColorStop(
        0,
        warm
          ? `rgba(146, 102, 52, ${alpha.toFixed(3)})`
          : `rgba(182, 138, 86, ${(alpha * 0.75).toFixed(3)})`
      );
      spot.addColorStop(1, "rgba(146, 102, 52, 0)");
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle medieval water-stain rings near outer margins
    const stains = [
      { x: width * 0.08, y: height * 0.88, r: 68 },
      { x: width * 0.93, y: height * 0.14, r: 54 },
    ];
    stains.forEach((s) => {
      ctx.strokeStyle = "rgba(128, 90, 48, 0.075)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(140, 98, 52, 0.03)";
      ctx.fill();
    });

    // Faint historical alchemical watermark behind the right puzzle plate
    ctx.save();
    ctx.translate(width * 0.655, height * 0.5);
    ctx.strokeStyle = "rgba(124, 92, 54, 0.065)";
    ctx.lineWidth = 1.6;
    [220, 198, 132].forEach((radius) => {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
    });
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 198, Math.sin(a) * 198);
      ctx.lineTo(Math.cos(a) * 220, Math.sin(a) * 220);
      ctx.stroke();
    }
    // Delicate compass rose diagonals
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
      ctx.lineTo(Math.cos(a) * 196, Math.sin(a) * 196);
      ctx.stroke();
    }
    ctx.restore();

    // Fine vellum foxing specks & fibers
    for (let i = 0; i < 1150; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const size = 0.6 + rng() * 1.5;
      const roll = rng();
      if (roll > 0.36) {
        ctx.fillStyle = `rgba(92, 62, 36, ${(0.03 + rng() * 0.075).toFixed(3)})`;
      } else if (roll > 0.1) {
        ctx.fillStyle = `rgba(255, 250, 238, ${(0.05 + rng() * 0.09).toFixed(3)})`;
      } else {
        // Rare tiny dark foxing pinpoint
        ctx.fillStyle = `rgba(68, 42, 22, ${(0.12 + rng() * 0.12).toFixed(3)})`;
      }
      ctx.fillRect(x, y, size, size * (0.55 + rng() * 0.85));
    }

    // Subtle horizontal plummet ruling in the left scribal margin
    ctx.strokeStyle = "rgba(159, 51, 36, 0.08)";
    ctx.lineWidth = 0.8;
    for (let y = 224; y < 445; y += 26) {
      ctx.beginPath();
      ctx.moveTo(58, y);
      ctx.lineTo(246, y);
      ctx.stroke();
    }

    // Warm darkened deckled edge vignette
    const edgeGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.34,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.63
    );
    edgeGrad.addColorStop(0, "rgba(86, 56, 28, 0)");
    edgeGrad.addColorStop(0.75, "rgba(86, 56, 28, 0.10)");
    edgeGrad.addColorStop(1, "rgba(68, 42, 20, 0.32)");
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle dark-brown scorching kiss along the extreme parchment edge
    ctx.strokeStyle = "rgba(88, 56, 28, 0.36)";
    ctx.lineWidth = 4;
    ctx.strokeRect(1, 1, width - 2, height - 2);

    return offscreen;
  }

  ManuscriptGame.Textures = {
    createDeskTexture,
    createParchmentTexture,
    createRng,
  };
})(window);
