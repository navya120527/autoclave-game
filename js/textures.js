/**
 * Procedural offscreen canvas textures for aged parchment and subtle scriptorium grain.
 * Keeps the project 100% self-contained with zero external image dependencies.
 */
(function (root) {
  "use strict";

  const ManuscriptGame = (root.ManuscriptGame = root.ManuscriptGame || {});
  const { CONFIG } = ManuscriptGame;

  /**
   * Deterministic PRNG (Mulberry32) so parchment grain looks identical each session.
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

  function createParchmentTexture(width, height) {
    const offscreen = document.createElement("canvas");
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext("2d");
    const rng = createRng(1452);

    // Base warm vellum gradient
    const baseGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.12,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.65
    );
    baseGrad.addColorStop(0, "#f9f0dc");
    baseGrad.addColorStop(0.65, CONFIG.PALETTE.parchmentBase);
    baseGrad.addColorStop(1, CONFIG.PALETTE.parchmentShade);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle horizontal laid-paper lines (like medieval rag paper)
    ctx.strokeStyle = "rgba(110, 82, 50, 0.045)";
    ctx.lineWidth = 1;
    for (let y = 12; y < height; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Soft aging clouds / foxing patches
    for (let i = 0; i < 34; i += 1) {
      const cx = rng() * width;
      const cy = rng() * height;
      const r = 36 + rng() * 140;
      const spot = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      const alpha = 0.02 + rng() * 0.045;
      spot.addColorStop(0, `rgba(148, 108, 60, ${alpha.toFixed(3)})`);
      spot.addColorStop(1, "rgba(148, 108, 60, 0)");
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine parchment fibers & ink flecks
    for (let i = 0; i < 900; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const size = 0.7 + rng() * 1.4;
      const dark = rng() > 0.35;
      ctx.fillStyle = dark
        ? `rgba(88, 62, 38, ${(0.03 + rng() * 0.06).toFixed(3)})`
        : `rgba(255, 250, 238, ${(0.05 + rng() * 0.08).toFixed(3)})`;
      ctx.fillRect(x, y, size, size * (0.6 + rng() * 0.8));
    }

    // Warm edge darkening vignette
    const edgeGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.38,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.62
    );
    edgeGrad.addColorStop(0, "rgba(92, 62, 34, 0)");
    edgeGrad.addColorStop(1, "rgba(92, 62, 34, 0.24)");
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, width, height);

    return offscreen;
  }

  ManuscriptGame.Textures = {
    createParchmentTexture,
    createRng,
  };
})(window);
