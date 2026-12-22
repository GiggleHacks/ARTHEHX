/*!
 * arthehx-logo v1.0.0
 * Ten one-shot, white, pixel/ASCII boot animations of the ArtHEHx wordmark.
 *
 *   <arthehx-logo variant="1"></arthehx-logo>      variant = 1..10
 *
 * Plays once when it enters the page, then holds its last frame and stops
 * completely (no timers, no loop). Transparent background. No fonts, no images,
 * no network, no dependencies. See HANDOFF.md.
 */
// biome-ignore lint/nursery/noFloatingPromises: self-contained boot IIFE; play() promises are explicitly voided
(() => {
  // Safe to import during server rendering: does nothing without a DOM.
  if (typeof window === "undefined" || typeof customElements === "undefined") return;

  const VERSION = "1.0.0";

  // ---------------------------------------------------------------- helpers

  const clamp = (v) => {
    if (v < 0) return 0;
    if (v > 1) return 1;
    return v;
  };
  /** Progress of p through the window from..to, as 0..1. */
  const span = (p, from, to) => clamp((p - from) / (to - from));
  const easeOut = (t) => 1 - (1 - t) ** 3;

  /** Seeded random, so every run of a design is identical. */
  function seeded(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rnd) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /** A one-byte-per-pixel brightness buffer. 0 = transparent, 255 = full ink. */
  class Plane {
    constructor(w, h) {
      this.w = w;
      this.h = h;
      this.a = new Uint8ClampedArray(w * h);
    }
    clear() {
      this.a.fill(0);
    }
    get(x, y) {
      return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.a[y * this.w + x];
    }
    set(x, y, v = 255) {
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.a[y * this.w + x] = v;
    }
    rect(x, y, w, h, v = 255) {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, v);
    }
    /** rows: array of strings, "#" = ink. */
    stamp(rows, x, y, v = 255) {
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) if (row[i] === "#") this.set(x + i, y + j, v);
      });
    }
  }

  /** Sets letter bitmaps side by side into one list of row strings. */
  function setLine(letters, gap) {
    const h = Math.max(...letters.map((l) => l.length));
    return Array.from({ length: h }, (_, y) =>
      letters.map((l) => (l[y] ?? "").padEnd(Math.max(...l.map((r) => r.length)), ".")).join(".".repeat(gap)),
    );
  }

  /** All "#" cells of a bitmap as [x, y]. */
  function cells(rows) {
    const out = [];
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === "#") out.push([x, y]);
    });
    return out;
  }

  const fromHex = (hex) =>
    hex
      .match(/../g)
      .map((b) => Number.parseInt(b, 16).toString(2).padStart(8, "0").replace(/1/g, "#").replace(/0/g, "."));

  // ------------------------------------------------------------- lettering

  // Two-cell stroke, 10-row caps, 7-row lowercase.
  const BOLD = {
    A: [
      "..####..",
      ".######.",
      "##....##",
      "##....##",
      "##....##",
      "########",
      "########",
      "##....##",
      "##....##",
      "##....##",
    ],
    r: ["", "", "", "##.###", "######", "###...", "##....", "##....", "##....", "##...."],
    t: ["", ".##...", ".##...", "######", "######", ".##...", ".##...", ".##...", ".#####", "..####"],
    H: [
      "##....##",
      "##....##",
      "##....##",
      "##....##",
      "########",
      "########",
      "##....##",
      "##....##",
      "##....##",
      "##....##",
    ],
    E: ["#######", "#######", "##.....", "##.....", "######.", "######.", "##.....", "##.....", "#######", "#######"],
    x: ["", "", "", "##...##", "##...##", ".##.##.", "..###..", ".##.##.", "##...##", "##...##"],
  };

  // One-cell stroke, 5x7.
  const DOT = {
    A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    r: ["", "", "#.##", "##..", "#...", "#...", "#..."],
    t: [".#..", ".#..", "####", ".#..", ".#..", ".#..", "..##"],
    H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    x: ["", "", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  };

  // Three-cell stroke, chamfered.
  const CUT = {
    A: [
      "...#########",
      "..##########",
      ".####....###",
      "####.....###",
      "###......###",
      "###......###",
      "###......###",
      "############",
      "############",
      "###......###",
      "###......###",
      "###......###",
    ],
    r: [
      "",
      "",
      "",
      "###.#####",
      "#########",
      "####.....",
      "###......",
      "###......",
      "###......",
      "###......",
      "###......",
      "###......",
    ],
    t: [
      "",
      ".###.....",
      ".###.....",
      "#########",
      "#########",
      ".###.....",
      ".###.....",
      ".###.....",
      ".###.....",
      ".###.....",
      ".########",
      "..#######",
    ],
    H: [
      "###......###",
      "###......###",
      "###......###",
      "###......###",
      "############",
      "############",
      "###......###",
      "###......###",
      "###......###",
      "###......###",
      "###......###",
      "###......###",
    ],
    E: [
      "###########",
      "##########.",
      "###........",
      "###........",
      "##########.",
      "#########..",
      "###........",
      "###........",
      "###........",
      "###........",
      "##########.",
      "###########",
    ],
    x: [
      "",
      "",
      "",
      "###.....###",
      ".###...###.",
      "..###.###..",
      "...#####...",
      "....###....",
      "...#####...",
      "..###.###..",
      ".###...###.",
      "###.....###",
    ],
  };

  const WORD = [..."ArtHEHx"];
  const line = (font, gap) =>
    setLine(
      WORD.map((c) => font[c]),
      gap,
    );

  // 8x16 text-mode glyphs, only the ones the prompt needs.
  const VGA = {
    C: "00003c66c2c0c0c0c0c2663c00000000",
    ":": "00000000181800000018180000000000",
    "\\": "00000080c0e070381c0e060200000000",
    ">": "0000006030180c060c18306000000000",
    A: "000010386cc6c6fec6c6c6c600000000",
    r: "0000000000dc7666606060f000000000",
    t: "0000103030fc30303030361c00000000",
    H: "0000c6c6c6c6fec6c6c6c6c600000000",
    E: "0000fe6662687868606266fe00000000",
    x: "0000000000c66c3838386cc600000000",
  };

  // 5x7 characters used as scramble noise.
  const NOISE = [
    "0e11131519110e",
    "040c040404040e",
    "0e11010204081f",
    "1f02040201110e",
    "02060a121f0202",
    "1f101e0101110e",
    "0608101e11110e",
    "1f010204080808",
    "0e11110e11110e",
    "0e11110f01020c",
    "0e11111f111111",
    "1e11111e11111e",
    "0e11101010110e",
    "1c12111111121c",
    "1f10101e10101f",
    "1f10101e101010",
    "0a0a1f0a1f0a0a",
    "18190204081303",
    "00040015150e04",
    "0e02020202020e",
  ].map((h) => fromHex(h).map((r) => r.slice(3)));

  // ------------------------------------------------- text-mode line drawing

  // Arms of each double-line character: up, right, down, left.
  const BOX = {
    "═": [0, 2, 0, 2],
    "║": [2, 0, 2, 0],
    "╔": [0, 2, 2, 0],
    "╗": [0, 0, 2, 2],
    "╚": [2, 2, 0, 0],
    "╝": [2, 0, 0, 2],
    "╠": [2, 2, 2, 0],
    "╣": [2, 0, 2, 2],
    "╦": [0, 2, 2, 2],
    "╩": [2, 2, 0, 2],
  };

  /** Draws one character in a w*h cell. t = line weight, gap = space inside a double line. */
  function boxChar(pl, ch, x, y, w, h, t, gap) {
    if (ch === "█") return pl.rect(x, y, w, h);
    const arms = BOX[ch];
    if (!arms) return;
    const band = (size, thick) => {
      const a = Math.floor((size - thick) / 2);
      return [a, a + thick];
    };
    const arm = (dir, thick, core, v) => {
      const [x0, x1] = band(w, thick);
      const [y0, y1] = band(h, thick);
      const [cx0, cx1] = band(w, core);
      const [cy0, cy1] = band(h, core);
      if (dir === 0) pl.rect(x + x0, y, x1 - x0, cy1, v);
      if (dir === 1) pl.rect(x + cx0, y + y0, w - cx0, y1 - y0, v);
      if (dir === 2) pl.rect(x + x0, y + cy0, x1 - x0, h - cy0, v);
      if (dir === 3) pl.rect(x, y + y0, cx1, y1 - y0, v);
    };
    // Lay down solid bands, then hollow out the double ones.
    const outer = 2 * t + gap;
    arms.forEach((n, d) => {
      if (n) arm(d, n === 2 ? outer : t, n === 2 ? outer : t, 255);
    });
    arms.forEach((n, d) => {
      if (n === 2) arm(d, gap, gap, 0);
    });
  }

  // -------------------------------------------------------------- the designs
  //
  // Each entry: name, what (one line), ms (length), w/h (pixel grid), and
  // build(w, h) -> draw(plane, p). p runs 0..1; p = 1 is the resting frame.

  const DESIGNS = [];

  // 1 ── typed at a DOS prompt
  DESIGNS.push({
    name: "Prompt",
    what: "Typed at a DOS prompt, one key at a time",
    ms: 1300,
    w: 96,
    h: 16,
    build() {
      const text = [..."C:\\>ArtHEHx"].map((c) => fromHex(VGA[c]));
      // Uneven key timing reads as a person typing.
      const keys = [0.3, 0.4, 0.46, 0.58, 0.66, 0.73, 0.84];
      return (pl, p) => {
        const n = 4 + keys.filter((k) => p >= k).length;
        for (let i = 0; i < n; i++) pl.stamp(text[i], i * 8, 0);
        const blinkedOff = p > 0.1 && p < 0.2;
        if (!blinkedOff) pl.rect(n * 8 + 1, 2, 7, 10);
      };
    },
  });

  // 2 ── ANSI Shadow lettering arriving over a slow modem
  const SHADOW = {
    A: [" █████╗ ", "██╔══██╗", "███████║", "██╔══██║", "██║  ██║", "╚═╝  ╚═╝"],
    r: ["       ", "       ", "██████╗", "██╔═══╝", "██║    ", "╚═╝    "],
    t: ["  ██╗   ", "███████╗", "╚═██╔══╝", "  ██║   ", "  █████╗", "  ╚════╝"],
    H: ["██╗  ██╗", "██║  ██║", "███████║", "██╔══██║", "██║  ██║", "╚═╝  ╚═╝"],
    E: ["███████╗", "██╔════╝", "█████╗  ", "██╔══╝  ", "███████╗", "╚══════╝"],
    x: ["       ", "       ", "██╗ ██╗", "╚████╔╝", "██╔═██╗", "╚═╝ ╚═╝"],
  };
  DESIGNS.push({
    name: "2400 baud",
    what: "Block lettering painted line by line, like a BBS screen over a modem",
    ms: 1500,
    w: 54 * 4,
    h: 6 * 8,
    build() {
      const rows = Array.from({ length: 6 }, (_, y) => WORD.map((c) => SHADOW[c][y]).join(""));
      const total = rows.length * rows[0].length;
      return (pl, p) => {
        const n = Math.floor(p * total);
        rows.forEach((row, y) => {
          [...row].forEach((ch, x) => {
            if (y * row.length + x < n) boxChar(pl, ch, x * 4, y * 8, 4, 8, 1, 1);
          });
        });
        if (p < 1) pl.rect((n % rows[0].length) * 4, Math.floor(n / rows[0].length) * 8, 4, 8);
      };
    },
  });

  // 3 ── slanted ASCII tool banner, decrypted in place
  const SLANT = [
    "    ___         __  __  __________  __     ",
    "   /   |  _____/ /_/ / / / ____/ / / /  __ ",
    "  / /| | / ___/ __/ /_/ / __/ / /_/ / |/_/ ",
    " / ___ |/ /  / /_/ __  / /___/ __  />  <   ",
    "/_/  |_/_/   \\__/_/ /_/_____/_/ /_/_/|_|   ",
  ];
  DESIGNS.push({
    name: "Decrypt",
    what: "Terminal banner in slashes, resolving out of scrambled characters",
    ms: 1400,
    w: 42 * 6,
    h: 5 * 12,
    build() {
      const rnd = seeded(3);
      const chars = [];
      SLANT.forEach((row, y) => {
        [...row].forEach((ch, x) => {
          if (ch !== " ") chars.push({ ch, x, y, at: 0.2 + 0.55 * (x / 42) + 0.25 * rnd(), n: Math.floor(rnd() * 97) });
        });
      });
      const glyph = (pl, ch, x, y) => {
        if (ch === "_") return pl.rect(x, y + 11, 6, 1);
        for (let j = 0; j < 12; j++) {
          const half = Math.floor(j / 2);
          if (ch === "/") pl.set(x + 5 - half, y + j);
          if (ch === "\\") pl.set(x + half, y + j);
          if (ch === "|") pl.set(x + 3, y + j);
          const v = Math.floor(Math.abs(j - 6) * 0.8);
          if (ch === ">" && j > 0) pl.set(x + 4 - v, y + j);
          if (ch === "<" && j > 0) pl.set(x + 1 + v, y + j);
        }
      };
      return (pl, p) => {
        const tick = Math.floor(p * 26);
        for (const c of chars) {
          if (p >= c.at) glyph(pl, c.ch, c.x * 6, c.y * 12);
          else if (p > c.at - 0.55) pl.stamp(NOISE[(c.n + tick * 7) % NOISE.length], c.x * 6, c.y * 12 + 3, 150);
        }
      };
    },
  });

  // 4 ── ordered-dither dissolve with a halftone shadow
  DESIGNS.push({
    name: "Dither",
    what: "Heavy letters condense out of 1-bit dither and keep a halftone shadow",
    ms: 1200,
    w: 62 * 4 + 6,
    h: 10 * 4 + 6,
    build(w, h) {
      const lit = new Plane(w, h);
      for (const [x, y] of cells(line(BOLD, 2))) lit.rect(x * 4, y * 4, 5, 4);
      const goal = new Plane(w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (lit.get(x, y)) goal.set(x, y);
          else {
            let shade = false;
            // One clear pixel of air, then the shadow.
            let touching = false;
            for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) touching ||= lit.get(x + i, y + j) > 0;
            for (let k = 2; k <= 5; k++) shade ||= lit.get(x - k, y - k) > 0;
            if (shade && !touching && (x + y) % 2 === 0) goal.set(x, y);
          }
        }
      const BAYER = [
        0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62,
        30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31,
        55, 23, 61, 29, 53, 21,
      ];
      return (pl, p) => {
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const threshold = (BAYER[((y >> 1) % 8) * 8 + ((x >> 1) % 8)] + 0.5) / 64;
            const wave = p * 1.75 - (x / w) * 0.75; // sweeps left to right
            // A cloud of dither blooms, then only the letters survive it.
            const cloud = Math.sin(clamp(wave) * Math.PI) * 0.42;
            if (goal.get(x, y) ? wave >= 1 || threshold < wave : threshold < cloud) pl.set(x, y);
          }
      };
    },
  });

  // 5 ── cathode-ray tube warming up
  DESIGNS.push({
    name: "Cold tube",
    what: "A dot, a line, then the picture snaps open like an old monitor",
    ms: 1000,
    w: 62 * 5,
    h: 10 * 6 - 2,
    build(w, h) {
      const goal = new Plane(w, h);
      // Letters built from scan lines: two rows lit, one dark.
      for (const [x, y] of cells(line(BOLD, 2)))
        for (let j = 0; j < 6; j++) if ((y * 6 + j) % 3 !== 2) goal.rect(x * 5, y * 6 + j, 5, 1);
      const mid = h / 2;
      return (pl, p) => {
        const dot = span(p, 0, 0.1);
        const beam = easeOut(span(p, 0.12, 0.38));
        const open = p >= 1 ? 1 : easeOut(span(p, 0.4, 0.72));
        if (open === 0) {
          const half = Math.max(1 + dot * 2, (beam * w) / 2);
          const thick = beam > 0 ? 1 : 1 + Math.round(dot);
          return pl.rect(Math.round(w / 2 - half), Math.round(mid - thick), Math.round(half * 2), thick * 2);
        }
        const glare = 1 - span(p, 0.4, 0.8);
        const dip = p > 0.8 && p < 0.87 ? 110 : 255; // one brightness sag as it settles
        for (let y = 0; y < h; y++) {
          const src = Math.floor(mid + (y + 0.5 - mid) / open);
          if (src < 0 || src >= h) continue;
          for (let x = 0; x < w; x++) pl.set(x, y, goal.get(x, src) ? dip : glare * glare * 230);
        }
      };
    },
  });

  // 6 ── disk defragmenter
  DESIGNS.push({
    name: "Defrag",
    what: "Scattered disk clusters hop into place, block by block",
    ms: 1700,
    w: 39 * 7 - 1,
    h: 7 * 7 - 1,
    build() {
      const rnd = seeded(6);
      const rows = line(DOT, 1);
      // Fill order is column by column, the way the word is read.
      const goal = cells(rows).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const free = [];
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) if (row[x] !== "#") free.push([x, y]);
      });
      const from = shuffle(free.slice(), rnd);
      const block = (pl, [x, y], v = 255) => pl.rect(x * 7, y * 7, 6, 6, v);
      return (pl, p) => {
        const done = p >= 1 ? goal.length : Math.floor(span(p, 0.12, 0.94) * goal.length);
        const swept = goal[Math.min(done, goal.length - 1)][0];
        if (p < 1) for (const [x, y] of free) if (x >= swept) pl.rect(x * 7 + 2, y * 7 + 2, 2, 2, 90);
        goal.forEach((cell, i) => {
          if (i < done) block(pl, cell);
          else block(pl, from[i], 165);
        });
        // The cluster being written: hollow target.
        if (p < 1 && done < goal.length && p > 0.12) {
          const [x, y] = goal[done];
          block(pl, [x, y]);
          pl.rect(x * 7 + 1, y * 7 + 1, 4, 4, 0);
        }
      };
    },
  });

  // 7 ── box-drawing characters with a torn signal
  // Double-line capitals. Lowercase is single-line, drawn as strokes [x0, y0, x1, y1]
  // so it shares the capitals' baseline; its cells here only reserve the width.
  const TUI = {
    A: ["╔═╗", "╠═╣", "╩ ╩"],
    r: ["  ", "  ", "  "],
    t: ["  ", "  ", "  "],
    H: ["╦ ╦", "╠═╣", "╩ ╩"],
    E: ["╔══", "╠══", "╚══"],
    x: ["  ", "  ", "  "],
  };
  const STROKES = {
    r: [
      [2, 20, 2, 40],
      [2, 20, 16, 20],
    ],
    t: [
      [7, 2, 7, 40],
      [0, 20, 17, 20],
      [7, 40, 17, 40],
    ],
    x: [
      [0, 20, 16, 40],
      [16, 20, 0, 40],
    ],
  };
  DESIGNS.push({
    name: "Signal tear",
    what: "Box-drawing letters ripped sideways, then locked to sync",
    ms: 900,
    w: 24 * 10 + 8,
    h: 42,
    build(w, h) {
      const goal = new Plane(w, h);
      const rows = [0, 1, 2].map((y) => WORD.map((c) => TUI[c][y]).join(" "));
      rows.forEach((row, y) => {
        [...row].forEach((ch, x) => {
          boxChar(goal, ch, x * 10, y * 18 - 6, 10, 18, 2, 2);
        });
      });
      let pen = 0;
      for (const c of WORD) {
        for (const [x0, y0, x1, y1] of STROKES[c] ?? []) {
          const n = Math.max(Math.abs(x1 - x0), y1 - y0);
          for (let i = 0; i <= n; i++)
            goal.rect(pen + Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 2, 2);
        }
        pen += (TUI[c][0].length + 1) * 10;
      }
      // Hand-paced frames: long rips, a near miss, a relapse, then lock.
      const rip = [70, 46, 58, 24, 9, 0, 34, 12, 0, 4, 0];
      return (pl, p) => {
        const f = Math.min(rip.length - 1, Math.floor(p * rip.length));
        const force = p >= 1 ? 0 : rip[f];
        const rnd = seeded(700 + f);
        let y = 0;
        while (y < h) {
          const band = force ? 2 + Math.floor(rnd() * 9) : h;
          const calm = rnd() < 0.3;
          const dx = calm ? 0 : Math.round((rnd() - 0.5) * 2 * force);
          const lost = force > 30 && rnd() < 0.22;
          for (let j = y; j < Math.min(h, y + band); j++)
            for (let x = 0; x < w; x++) {
              if (lost) {
                if (rnd() < 0.16) pl.set(x, j, 200);
              } else if (goal.get(x - dx, j)) pl.set(x, j);
              else if (force > 20 && goal.get(x - dx - 5, j)) pl.set(x, j, 90);
            }
          y += band;
        }
      };
    },
  });

  // 8 ── falling binary
  const BIT = { 0: ["###", "#.#", "#.#", "#.#", "###"], 1: [".#.", "##.", ".#.", ".#.", "###"] };
  DESIGNS.push({
    name: "Bitfall",
    what: "Ones and zeros rain down and stick. The bits spell ArtHEHx in ASCII",
    ms: 1700,
    w: 62 * 4 - 1,
    h: 10 * 6 - 1,
    build() {
      const rnd = seeded(8);
      const rows = line(BOLD, 2);
      const bits = WORD.map((c) => c.charCodeAt(0).toString(2).padStart(8, "0")).join("");
      const cols = Array.from({ length: rows[0].length }, () => ({ at: rnd() * 0.5, speed: 26 + rnd() * 14 }));
      // Bits run in reading order through the letters.
      const value = new Map(cells(rows).map(([x, y], i) => [y * 100 + x, bits[i % bits.length]]));
      return (pl, p) => {
        cols.forEach((c, x) => {
          const head = p >= 1 ? 99 : Math.floor((p - c.at) * c.speed);
          for (let y = 0; y < 10; y++) {
            if (y > head) break;
            const fixed = value.get(y * 100 + x);
            const age = head - y;
            if (fixed) pl.stamp(BIT[fixed], x * 4, y * 6);
            else if (age < 5) pl.stamp(BIT[(x * 7 + y * 3 + head) % 2], x * 4, y * 6, 210 - age * 42);
          }
        });
      };
    },
  });

  // 9 ── vector monitor tracing solid letters
  const VEC = {
    A: [
      8,
      [
        [3, 0],
        [5, 0],
        [8, 10],
        [5.8, 10],
        [5.2, 8],
        [2.8, 8],
        [2.2, 10],
        [0, 10],
      ],
      [
        [4, 2.8],
        [3.2, 6],
        [4.8, 6],
      ],
    ],
    r: [
      5,
      [
        [0, 3],
        [2, 3],
        [2, 4],
        [3, 3],
        [5, 3],
        [5, 5],
        [3, 5],
        [2, 6],
        [2, 10],
        [0, 10],
      ],
    ],
    t: [
      5,
      [
        [1.4, 0.4],
        [3.4, 0.4],
        [3.4, 3],
        [5, 3],
        [5, 5],
        [3.4, 5],
        [3.4, 8],
        [5, 8],
        [5, 10],
        [2.4, 10],
        [1.4, 9],
        [1.4, 5],
        [0, 5],
        [0, 3],
        [1.4, 3],
      ],
    ],
    H: [
      7,
      [
        [0, 0],
        [2, 0],
        [2, 4],
        [5, 4],
        [5, 0],
        [7, 0],
        [7, 10],
        [5, 10],
        [5, 6],
        [2, 6],
        [2, 10],
        [0, 10],
      ],
    ],
    E: [
      6,
      [
        [0, 0],
        [6, 0],
        [6, 2],
        [2, 2],
        [2, 4],
        [5, 4],
        [5, 6],
        [2, 6],
        [2, 8],
        [6, 8],
        [6, 10],
        [0, 10],
      ],
    ],
    x: [
      7,
      [
        [0, 3],
        [2.2, 3],
        [3.5, 5],
        [4.8, 3],
        [7, 3],
        [4.7, 6.5],
        [7, 10],
        [4.8, 10],
        [3.5, 8],
        [2.2, 10],
        [0, 10],
        [2.3, 6.5],
      ],
    ],
  };
  DESIGNS.push({
    name: "Vector",
    what: "An electron beam traces solid 3D letters, arcade style",
    ms: 1600,
    w: 306,
    h: 60,
    build(w, h) {
      const S = 5;
      const [DX, DY] = [8, -8];
      const ink = new Plane(w, h);
      const when = new Float32Array(w * h); // moment each pixel is traced
      const inside = (polys, x, y) => {
        let hit = false;
        for (const q of polys)
          for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
            const [xi, yi] = q[i];
            const [xj, yj] = q[j];
            if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
          }
        return hit;
      };
      const fill = (polys, fn) => {
        const xs = polys.flat().map((q) => q[0]);
        const ys = polys.flat().map((q) => q[1]);
        for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++)
          for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++)
            if (inside(polys, x + 0.01, y + 0.01)) fn(x, y);
      };
      const trace = ([x0, y0], [x1, y1], t0, t1) => {
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
        for (let i = 0; i <= n; i++) {
          const x = Math.round(x0 + ((x1 - x0) * i) / n);
          const y = Math.round(y0 + ((y1 - y0) * i) / n);
          ink.set(x, y);
          if (x >= 0 && y >= 0 && x < w && y < h) when[y * w + x] = t0 + ((t1 - t0) * i) / n;
        }
      };
      let pen = 0;
      WORD.forEach((c, n) => {
        const [adv, ...shape] = VEC[c];
        const polys = shape.map((q) => q.map(([x, y]) => [Math.round(pen + x * S), Math.round(8 + y * S)]));
        const start = n * 0.065;
        const faceEnd = start + 0.36;
        // Side walls that face the depth direction, far ones first.
        const walls = [];
        for (const q of polys)
          q.forEach((a, i) => {
            const b = q[(i + 1) % q.length];
            const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
            if (ey * DX - ex * DY > 0) walls.push([a, b]);
          });
        const depth = ([a, b]) => (a[0] + b[0]) * DX + (a[1] + b[1]) * DY;
        walls.sort((p, q) => depth(q) - depth(p));
        for (const [a, b] of walls) {
          const a2 = [a[0] + DX, a[1] + DY];
          const b2 = [b[0] + DX, b[1] + DY];
          fill([[a, b, b2, a2]], (x, y) => ink.set(x, y, 0));
          trace(a, a2, faceEnd, faceEnd + 0.07);
          trace(b, b2, faceEnd, faceEnd + 0.07);
          trace(a2, b2, faceEnd + 0.07, faceEnd + 0.17);
        }
        fill(polys, (x, y) => ink.set(x, y, 0));
        for (const q of polys) {
          const lens = q.map((a, i) => Math.hypot(q[(i + 1) % q.length][0] - a[0], q[(i + 1) % q.length][1] - a[1]));
          const sum = lens.reduce((s, v) => s + v, 0);
          let run = 0;
          q.forEach((a, i) => {
            const t = (d) => start + (0.36 * d) / sum;
            trace(a, q[(i + 1) % q.length], t(run), t(run + lens[i]));
            run += lens[i];
          });
        }
        pen += (adv + 2.4) * S;
      });
      return (pl, p) => {
        for (let i = 0; i < when.length; i++) {
          if (!ink.a[i] || (p < 1 && when[i] > p)) continue;
          const [x, y] = [i % w, Math.floor(i / w)];
          pl.set(x, y);
          if (p < 1 && p - when[i] < 0.012) pl.rect(x - 1, y - 1, 3, 3);
        }
      };
    },
  });

  // 10 ── one inverse-video pass
  DESIGNS.push({
    name: "Flash",
    what: "One inverse-video bar whips across and leaves sliced letters behind",
    ms: 650,
    w: 188,
    h: 24,
    build(w, h) {
      const goal = new Plane(w, h);
      for (const [x, y] of cells(line(CUT, 2))) {
        if (y === 6) continue; // the slice
        for (let j = 0; j < 2; j++) {
          const lean = Math.floor((h - 1 - (y * 2 + j)) / 4);
          const slip = y < 6 ? 2 : 0; // top half sits slightly out of register
          goal.rect(x * 2 + lean + slip, y * 2 + j, 2, 1);
        }
      }
      return (pl, p) => {
        const lead = p >= 1 ? w : Math.round(easeOut(span(p, 0, 0.6)) * w);
        const tail = p >= 1 ? w : Math.round(span(p, 0.3, 1) ** 1.6 * w);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < lead; x++) {
            const on = goal.get(x, y) > 0;
            if (x < tail ? on : !on) pl.set(x, y);
          }
      };
    },
  });

  // -------------------------------------------------------------- the element

  class ArtHEHxLogo extends HTMLElement {
    static get observedAttributes() {
      return ["variant"];
    }

    constructor() {
      super();
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML =
        "<style>:host{display:flex;align-items:center;justify-content:center;width:100%;color:#fff}" +
        ":host([hidden]){display:none}canvas{display:block;flex:none}</style><canvas></canvas>";
      this._canvas = root.querySelector("canvas");
      this._style = root.querySelector("style");
      this._p = 0;
      this._raf = 0;
      this._run = 0;
      this.done = false; // true once the resting frame is on screen
    }

    connectedCallback() {
      if (!this.hasAttribute("role")) this.setAttribute("role", "img");
      if (!this.hasAttribute("aria-label")) this.setAttribute("aria-label", "ArtHEHx");
      this._load();
      this._watch = new ResizeObserver(() => this._fit());
      this._watch.observe(this);
      if (this.hasAttribute("manual")) this._paint(0);
      else if (this._alreadyPlayed()) this.finish();
      else void this.play();
    }

    disconnectedCallback() {
      this._stop();
      this._watch?.disconnect();
    }

    attributeChangedCallback(_name, was, now) {
      if (!this.isConnected || was === now || !this._design) return;
      this._load();
      this._fit();
      if (this.hasAttribute("manual")) this._paint(0);
      else void this.play();
    }

    /** Plays from the start. Resolves when the resting frame is on screen. */
    play() {
      this._stop();
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (still && this.getAttribute("motion") !== "always") {
        this.finish();
        return Promise.resolve();
      }
      this.done = false;
      const run = this._run;
      return new Promise((resolve) => {
        let began = 0;
        const step = (now) => {
          if (run !== this._run) return resolve();
          began ||= now;
          const p = clamp((now - began) / this._design.ms);
          if (p >= 1) {
            this.finish();
            return resolve();
          }
          this._paint(p);
          this._raf = requestAnimationFrame(step);
        };
        this._paint(0);
        this._raf = requestAnimationFrame(step);
      });
    }

    /** Jumps straight to the resting frame. */
    finish() {
      this._stop();
      this._paint(1);
      this.done = true;
      // Deferred, so a listener added right after inserting the element still hears it.
      queueMicrotask(() => this.dispatchEvent(new CustomEvent("arthehx-done", { bubbles: true })));
    }

    /** Shows one moment of the animation, 0..1. For previews and tests. */
    seek(p) {
      this._stop();
      this._paint(clamp(p));
    }

    _stop() {
      this._run++;
      cancelAnimationFrame(this._raf);
    }

    _alreadyPlayed() {
      if (this.getAttribute("once") !== "session") return false;
      try {
        if (sessionStorage.getItem("arthehx-logo-played")) return true;
        sessionStorage.setItem("arthehx-logo-played", "1");
      } catch {
        // Storage blocked: just play.
      }
      return false;
    }

    _load() {
      const n = Number.parseInt(this.getAttribute("variant") ?? "1", 10);
      const d = DESIGNS[n - 1] ?? DESIGNS[0];
      this._design = d;
      this._plane = new Plane(d.w, d.h);
      d.draw ||= d.build(d.w, d.h);
      this._canvas.width = d.w;
      this._canvas.height = d.h;
      this._image = new ImageData(d.w, d.h);
      // Reserves the space up front, so nothing shifts around the logo.
      this._style.sheet.cssRules[0].style.aspectRatio = `${d.w} / ${d.h}`;
      this._fit();
    }

    /** Whole-number scaling in device pixels keeps every logo pixel square. */
    _fit() {
      const d = this._design;
      const box = this.getBoundingClientRect();
      if (!d || !box.width) return;
      const dpr = window.devicePixelRatio || 1;
      const room = Math.min(box.width / d.w, (box.height + 0.5) / d.h) * dpr;
      const scale = (room >= 1 ? Math.floor(room + 0.01) : room) / dpr;
      this._canvas.style.width = `${d.w * scale}px`;
      this._canvas.style.height = `${d.h * scale}px`;
      this._canvas.style.imageRendering = room >= 1 ? "pixelated" : "auto";
    }

    _paint(p) {
      const { w, h, draw } = this._design;
      const plane = this._plane;
      plane.clear();
      draw(plane, p);
      const px = this._image.data;
      for (let i = 0; i < plane.a.length; i++) px[i * 4 + 3] = plane.a[i];
      const ctx = this._canvas.getContext("2d");
      ctx.putImageData(this._image, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = getComputedStyle(this).color; // white unless CSS `color` says otherwise
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  ArtHEHxLogo.version = VERSION;
  ArtHEHxLogo.designs = DESIGNS.map(({ name, what, ms, w, h }, i) => ({ variant: i + 1, name, what, ms, w, h }));

  if (!customElements.get("arthehx-logo")) customElements.define("arthehx-logo", ArtHEHxLogo);
})();
