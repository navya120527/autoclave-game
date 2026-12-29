/**
 * Manuscript folio definitions and puzzle connectivity solver.
 *
 * Tile base masks (rot = 0):
 *   straight: N | S (5)
 *   corner:   N | E (3)
 *   tee:      N | E | W (11)
 *   cross:    N | E | S | W (15)
 *   source:   N (1)
 *   seal:     N (1)
 *
 * Adding a new puzzle: append another folio object to FOLIOS with
 * { id, numeral, title, inscription, cols, rows, tiles }.
 */
(function (root) {
  "use strict";

  const ManuscriptGame = (root.ManuscriptGame = root.ManuscriptGame || {});
  const { DIR, rotateMask } = ManuscriptGame;

  const BASE_MASK = Object.freeze({
    empty: 0,
    straight: DIR.N | DIR.S,
    corner: DIR.N | DIR.E,
    tee: DIR.N | DIR.E | DIR.W,
    cross: DIR.N | DIR.E | DIR.S | DIR.W,
    source: DIR.N,
    seal: DIR.N,
  });

  const NEIGHBORS = Object.freeze([
    { dir: DIR.N, opp: DIR.S, dc: 0, dr: -1 },
    { dir: DIR.E, opp: DIR.W, dc: 1, dr: 0 },
    { dir: DIR.S, opp: DIR.N, dc: 0, dr: 1 },
    { dir: DIR.W, opp: DIR.E, dc: -1, dr: 0 },
  ]);

  function tile(type, rot, opts) {
    const options = opts || {};
    return {
      type,
      rot: ((rot % 4) + 4) % 4,
      locked: Boolean(options.locked),
      glyph: options.glyph || "",
    };
  }

  const FOLIOS = [
    {
      id: "folio-0-tutorial",
      numeral: "0",
      title: "Tutorial Room",
      inscription: "Rotate the corner tile, balance 11–17 PSI with [1]/[2], align mirror [3], and run cycle [C].",
      marginNote: "Cap. 0 — Camera Tyronum",
      cols: 2,
      rows: 2,
      tiles: [
        // Row 0
        tile("source", 1, { locked: true }), tile("corner", 0),
        // Row 1
        tile("empty", 0, { glyph: "✦" }),   tile("seal", 0, { locked: true }),
      ],
    },
    {
      id: "folio-1",
      numeral: "I",
      title: "The First Margin",
      inscription: "Bind the rubric ink from the drop cap to the waiting wax seal.",
      marginNote: "Cap. I — De Fluxu Atramenti",
      cols: 3,
      rows: 3,
      tiles: [
        // Row 0
        tile("corner", 0),                  tile("corner", 1),                  tile("empty", 0, { glyph: "✦" }),
        // Row 1
        tile("source", 0, { locked: true }), tile("corner", 2),                 tile("corner", 0),
        // Row 2
        tile("empty", 0, { glyph: "❦" }),   tile("seal", 1, { locked: true }),  tile("corner", 1),
      ],
    },
    {
      id: "folio-2",
      numeral: "II",
      title: "The Twin Seals",
      inscription: "Split the passage at the trefoil junction to awaken both seals.",
      marginNote: "Cap. II — Sigilla Gemina",
      cols: 4,
      rows: 4,
      tiles: [
        // Row 0
        tile("empty", 0, { glyph: "✶" }),   tile("corner", 3),                  tile("straight", 0), tile("seal", 3, { locked: true }),
        // Row 1
        tile("source", 1, { locked: true }), tile("tee", 2),                    tile("corner", 0),   tile("empty", 0, { glyph: "·" }),
        // Row 2
        tile("empty", 0, { glyph: "·" }),   tile("empty", 0, { glyph: "✧" }),   tile("straight", 1), tile("empty", 0, { glyph: "·" }),
        // Row 3
        tile("empty", 0, { glyph: "❦" }),   tile("empty", 0, { glyph: "·" }),   tile("corner", 2),   tile("seal", 3, { locked: true }),
      ],
    },
    {
      id: "folio-3",
      numeral: "III",
      title: "The Archive Cross",
      inscription: "From the gilded compass at the heart, guide light to all three seals.",
      marginNote: "Cap. III — Clavis Archivi",
      cols: 4,
      rows: 4,
      tiles: [
        // Row 0
        tile("empty", 0, { glyph: "✧" }),   tile("source", 2, { locked: true }), tile("empty", 0, { glyph: "·" }), tile("empty", 0, { glyph: "✶" }),
        // Row 1
        tile("corner", 2),                  tile("cross", 0, { locked: true }), tile("straight", 0), tile("corner", 0),
        // Row 2
        tile("straight", 1),                tile("corner", 3),                  tile("seal", 3, { locked: true }), tile("straight", 1),
        // Row 3
        tile("seal", 0, { locked: true }),  tile("empty", 0, { glyph: "·" }),   tile("empty", 0, { glyph: "❦" }), tile("seal", 0, { locked: true }),
      ],
    },
    {
      id: "folio-4-split",
      numeral: "IV",
      title: "The Split Sanctum",
      inscription: "Route twin split lanes to four separate autoclave seals while balancing valves and mirrors.",
      marginNote: "Cap. IV — Sanctum Bipartitum",
      cols: 5,
      rows: 5,
      tiles: [
        // Row 0
        tile("empty", 0, { glyph: "✧" }),   tile("seal", 2, { locked: true }),   tile("empty", 0, { glyph: "·" }),   tile("seal", 2, { locked: true }),   tile("empty", 0, { glyph: "✶" }),
        // Row 1
        tile("corner", 0),                  tile("tee", 2),                      tile("tee", 0),                     tile("tee", 3),                      tile("corner", 0),
        // Row 2
        tile("straight", 1),                tile("empty", 0, { glyph: "·" }),    tile("source", 0, { locked: true }), tile("empty", 0, { glyph: "·" }),   tile("straight", 1),
        // Row 3
        tile("corner", 2),                  tile("seal", 3, { locked: true }),   tile("empty", 0, { glyph: "❦" }),   tile("seal", 1, { locked: true }),   tile("corner", 1),
        // Row 4
        tile("empty", 0, { glyph: "·" }),   tile("empty", 0, { glyph: "✦" }),    tile("empty", 0, { glyph: "·" }),   tile("empty", 0, { glyph: "✦" }),    tile("empty", 0, { glyph: "·" }),
      ],
    },
  ];

  function createFolioInstance(index) {
    const safeIndex = ((index % FOLIOS.length) + FOLIOS.length) % FOLIOS.length;
    const blueprint = FOLIOS[safeIndex];
    const tiles = blueprint.tiles.map((t, i) => ({
      index: i,
      col: i % blueprint.cols,
      row: Math.floor(i / blueprint.cols),
      type: t.type,
      baseMask: BASE_MASK[t.type] || 0,
      rot: t.rot,
      displayAngle: t.rot * (Math.PI / 2), // Smoothed visual angle in radians
      locked: t.locked,
      glyph: t.glyph,
      lit: t.type === "source",
      pulse: 0,
    }));

    return {
      index: safeIndex,
      id: blueprint.id,
      numeral: blueprint.numeral,
      title: blueprint.title,
      inscription: blueprint.inscription,
      marginNote: blueprint.marginNote,
      cols: blueprint.cols,
      rows: blueprint.rows,
      tiles,
    };
  }

  function getTileMask(t) {
    return rotateMask(t.baseMask, t.rot);
  }

  /**
   * BFS from every source tile to mark connected ink channels and count lit seals.
   */
  function evaluateFolio(folio) {
    const { cols, rows, tiles } = folio;
    const queue = [];

    let totalSeals = 0;
    let litSeals = 0;

    for (let i = 0; i < tiles.length; i += 1) {
      const t = tiles[i];
      if (t.type === "seal") totalSeals += 1;
      t.lit = false;
      if (t.type === "source") {
        t.lit = true;
        queue.push(t);
      }
    }

    while (queue.length > 0) {
      const current = queue.shift();
      const currentMask = getTileMask(current);

      for (let i = 0; i < NEIGHBORS.length; i += 1) {
        const n = NEIGHBORS[i];
        if ((currentMask & n.dir) === 0) continue;

        const nc = current.col + n.dc;
        const nr = current.row + n.dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;

        const neighbor = tiles[nr * cols + nc];
        if (!neighbor || neighbor.lit || neighbor.type === "empty") continue;

        const neighborMask = getTileMask(neighbor);
        if ((neighborMask & n.opp) !== 0) {
          neighbor.lit = true;
          queue.push(neighbor);
        }
      }
    }

    for (let i = 0; i < tiles.length; i += 1) {
      if (tiles[i].type === "seal" && tiles[i].lit) {
        litSeals += 1;
      }
    }

    return {
      totalSeals,
      litSeals,
      solved: totalSeals > 0 && litSeals === totalSeals,
    };
  }

  ManuscriptGame.Puzzles = {
    FOLIOS,
    BASE_MASK,
    NEIGHBORS,
    createFolioInstance,
    getTileMask,
    evaluateFolio,
  };
})(window);
