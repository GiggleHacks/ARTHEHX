/*!
 * arthehx-working v4.0.0
 * Tiny Windows 98-style and hacker-style "working" icons for ArtHEHx.
 *
 *   <arthehx-working icon="globe" look="black" state="thinking"></arthehx-working>
 *
 * icon   see ArtHEHxWorking.icons at the bottom, or HANDOFF.md
 * look   silver (Windows 98 grey) | black (black hardware, green screens)
 * state  thinking | scanning | connecting
 * scale  whole-number zoom, default 1
 * motion "always" animates even when the system asks for reduced motion
 *
 * Transparent background, 30 frames a second. Every pixel is drawn in code: no images,
 * fonts, network or dependencies.
 */
// biome-ignore-all lint/style/noNestedTernary: tone ramps read best as one line
// biome-ignore-all format: sprite and lookup tables are laid out by hand
(() => {
  // Safe to import during server rendering: does nothing without a DOM.
  if (typeof window === "undefined" || typeof customElements === "undefined") return;

  const VERSION = "4.0.0";
  const FPS = 30;
  const LOOP = 12; // seconds. Every movement below repeats a whole number of times in it.
  const STATES = ["thinking", "scanning", "connecting"];

  const SILVER = {
    // hardware: light, face, shade, detail
    w: "#ffffff", s: "#c0c0c0", S: "#808088", g: "#5c5c68",
    // Windows screens
    t: "#005858", T: "#008080", c: "#40b8b8", C: "#a8f0f0",
    // globe: sea, then land
    e: "#000060", b: "#0000a0", B: "#1070c0", L: "#60a8e8", m: "#006000", N: "#009048", a: "#60c878",
    // hacker screens: black glass, then green from dim to hot
    k: "#020a05", 1: "#04391b", 2: "#0a7a38", 3: "#18c95e", 4: "#b4ffcf",
    // lamps and paper
    r: "#5a0c16", R: "#ff4456", W: "#ffffff",
  };
  const BLACK = {
    ...SILVER,
    w: "#c4c4d4", s: "#62626f", S: "#3c3c48", g: "#6c6c7a",
    t: "#04391b", T: "#03130a", c: "#0f9446", C: "#9dffc0",
    e: "#001a0b", b: "#003416", B: "#065026", L: "#0e8440", m: "#0e8c42", N: "#22cc64", a: "#9dffc0",
  };
  const inks = (pal) =>
    Object.fromEntries(Object.entries(pal).map(([k, hex]) => {
      const n = Number.parseInt(hex.slice(1), 16);
      return [k, [n >> 16, (n >> 8) & 255, n & 255]];
    }));
  const LOOKS = { silver: inks(SILVER), black: inks(BLACK) };

  // ------------------------------------------------------------------ helpers

  const TAU = Math.PI * 2;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  /** Position 0..1 inside a cycle of `every` seconds. */
  const cycle = (t, every, shift = 0) => (((t / every + shift) % 1) + 1) % 1;
  /** Smooth 0..1..0 once per cycle. */
  const wave = (t, every, shift = 0) => 0.5 - 0.5 * Math.cos(cycle(t, every, shift) * TAU);
  const ease = (p) => p * p * (3 - 2 * p);
  /** Same number in, same 0..1 out. */
  const rnd = (n) => {
    const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return v - Math.floor(v);
  };

  // ----------------------------------------------------------- pixel surface

  class Surface {
    constructor(w, h) {
      this.w = w;
      this.h = h;
      this.image = new ImageData(w, h);
      this.open();
    }
    open() {
      this.x0 = 0;
      this.y0 = 0;
      this.x1 = this.w;
      this.y1 = this.h;
    }
    /** Draws only inside one box, such as the glass of a monitor. */
    inside(x, y, w, h, fn) {
      this.x0 = x;
      this.y0 = y;
      this.x1 = x + w;
      this.y1 = y + h;
      fn();
      this.open();
    }
    /** One pixel. k is its strength, 0..1: that is what makes movement glide between pixels. */
    dot(x, y, c, k = 1) {
      if (k <= 0 || x < this.x0 || y < this.y0 || x >= this.x1 || y >= this.y1) return;
      const d = this.image.data;
      const i = (y * this.w + x) * 4;
      const ink = this.ink[c];
      const under = (d[i + 3] / 255) * (1 - Math.min(1, k));
      const alpha = Math.min(1, k) + under;
      for (let n = 0; n < 3; n++) d[i + n] = (ink[n] * (alpha - under) + d[i + n] * under) / alpha;
      d[i + 3] = alpha * 255;
    }
    /** Back to transparent. */
    wipe(x, y, w, h) {
      for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++)
        for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) this.image.data[(j * this.w + i) * 4 + 3] = 0;
    }
    /** Box at any position, whole pixels or not. */
    rect(x, y, w, h, c, k = 1) {
      for (let j = Math.floor(y); j < y + h; j++)
        for (let i = Math.floor(x); i < x + w; i++) {
          const across = Math.min(i + 1, x + w) - Math.max(i, x);
          const down = Math.min(j + 1, y + h) - Math.max(j, y);
          this.dot(i, j, c, across * down * k);
        }
    }
    /** Raised box, light from the top left. */
    box3d(x, y, w, h) {
      this.rect(x, y, w, h, "s");
      this.rect(x, y, w, 1, "w");
      this.rect(x, y, 1, h, "w");
      this.rect(x, y + h - 1, w, 1, "S");
      this.rect(x + w - 1, y, 1, h, "S");
    }
    /** rows of palette letters, "." = see-through. ink: draw every letter in this colour. */
    art(rows, x, y, ink, k) {
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) if (row[i] !== ".") this.rect(x + i, y + j, 1, 1, ink ?? row[i], k);
      });
    }
    disc(cx, cy, r, fn) {
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const d = Math.hypot(x - cx, y - cy);
          if (d <= r) fn(x, y, d, Math.atan2(y - cy, x - cx));
        }
    }
    line(x0, y0, x1, y1, c, k = 1) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) this.dot(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c, k);
    }
  }

  // ------------------------------------------------------------------- globes

  // 36x16 world map, one cell per ten degrees or so.
  const WORLD = [
    "......####....####..................", "..########.####....#####.##########.", ".##########.##...##.################",
    "..#########.#...##################..", "....#######.....#################...", "....######......################.#..",
    ".....####.......#.##.##########.#...", "......###......########.#####.......", ".......##.#....#########.##.##......",
    ".........####..########...#..##.....", ".........######..#####.......#.##...", ".........#####...#####.........###..",
    "..........####...####.#......######.", "..........###....###.........######.", "..........##......#............##..#",
    "..........#.........................",
  ];

  function globe(g, cx, cy, r, t) {
    const spin = (t / LOOP) * 36;
    g.disc(cx, cy, r, (x, y) => {
      const ny = (y - cy) / r;
      const lat = Math.min(15, Math.floor((Math.asin(ny) / Math.PI + 0.5) * 16));
      const light = (-(x - cx) - (y - cy)) / r;
      let land = 0;
      for (const sub of [-0.375, -0.125, 0.125, 0.375]) {
        const nx = (x + sub - cx) / (r * Math.sqrt(Math.max(0.02, 1 - ny * ny)));
        const lon = Math.floor((Math.asin(Math.max(-1, Math.min(1, nx))) / Math.PI) * 18 + spin + 72) % 36;
        if (WORLD[lat][lon] === "#") land += 0.25;
      }
      g.dot(x, y, light > 0.95 ? "L" : light > 0 ? "B" : light > -0.9 ? "b" : "e");
      g.dot(x, y, light > 0.7 ? "a" : light > -0.7 ? "N" : "m", land);
    });
  }

  /** Green line globe. */
  function wireGlobe(g, cx, cy, r, t, state) {
    const spin = (t / LOOP) * TAU;
    const gap = TAU / 10;
    const ring = (cycle(t, 3) * 2.6 - 1.3) * r;
    g.disc(cx, cy, r, (x, y, d) => {
      const ny = (y - cy) / r;
      const round = Math.sqrt(Math.max(0.02, 1 - ny * ny));
      const nx = Math.max(-1, Math.min(1, (x - cx) / (r * round)));
      const lon = Math.asin(nx) + spin;
      const off = Math.abs(((lon % gap) + gap) % gap - gap / 2);
      const away = off * r * round * Math.sqrt(Math.max(0.05, 1 - nx * nx));
      const across = Math.min(Math.abs(y - cy), Math.abs(Math.abs(y - cy) - r * 0.55));
      g.dot(x, y, "k");
      g.dot(x, y, "2", clamp(1 - across) * 0.7);
      g.dot(x, y, "3", clamp(1.15 - away));
      g.dot(x, y, "3", clamp(d - r + 1.1));
      if (state === "scanning") g.dot(x, y, "4", clamp(1.4 - Math.abs(y - cy - ring)));
    });
    if (state === "connecting") {
      const p = cycle(t, 2);
      g.disc(cx, cy, r, (x, y) => {
        const d = Math.hypot(x - cx - 3, y - cy + 2);
        g.dot(x, y, "4", clamp(1.2 - Math.abs(d - p * 9)) * (1 - p));
        g.dot(x, y, "4", clamp(1.4 - d));
      });
    }
  }

  // ------------------------------------------------------------------ hardware

  /** Windows 98 screen. turn = which of two linked screens this is. */
  function screen(g, x, y, w, h, t, state, turn = 0) {
    g.inside(x, y, w, h, () => {
      g.rect(x, y, w, h, "T");
      if (state === "connecting") {
        const on = wave(t, 2, turn / 2);
        g.rect(x, y, w, h, "c", on);
        g.rect(x, y, 2, 1, "C", on);
      } else if (state === "scanning") {
        const at = y - 1 + cycle(t, 2, turn / 3) * (h + 3);
        for (let i = 3; i > 0; i--) g.rect(x, at - i, w, 1, "c", 1 - i * 0.28);
        g.rect(x, at, w, 1, "C");
      } else {
        const p = cycle(t, 2, turn / 2) * 5;
        const x0 = x + Math.floor((w - 5) / 2);
        for (let i = 0; i < 3; i++) {
          g.rect(x0 + i * 2, y + Math.floor(h / 2), 1, 1, "t");
          g.rect(x0 + i * 2, y + Math.floor(h / 2), 1, 1, "C", clamp((p - i) * 3) * clamp((5 - p) * 2));
        }
      }
    });
  }

  /** Black screen with green light. */
  function glass(g, x, y, w, h, t, state) {
    g.inside(x, y, w, h, () => {
      g.rect(x, y, w, h, "k");
      if (state === "scanning") {
        const at = y - 1 + cycle(t, 1.5) * (h + 4);
        for (let i = 4; i > 0; i--) g.rect(x, at - i, w, 1, "2", 1 - i * 0.22);
        g.rect(x, at, w, 1, "4");
      } else if (state === "connecting") {
        g.rect(x + 1, y + h - 2, 1, 1, "3");
        g.rect(x + 3, y + h - 2, 2, 1, "4", clamp(wave(t, 1) * 3 - 1));
      } else typing(g, x + 1, y, w - 2, h, t);
    });
  }

  /** Lines of code being typed, scrolling up. */
  function typing(g, x, y, w, h, t) {
    const at = t / 1.5;
    const now = Math.floor(at);
    const p = at - now;
    const slide = 2 * (1 - ease(clamp(p / 0.2)));
    for (let back = Math.ceil(h / 2); back >= 0; back--) {
      const row = (now - back + 8) % 8;
      const len = 0.45 + rnd(row + 3) * 0.55;
      const shown = back ? w * len : w * len * clamp((p - 0.15) / 0.6);
      const ry = y + h - 2 - back * 2 + slide;
      for (let i = 0; i < shown; i++)
        if (rnd(row * 31 + i) > 0.2) g.rect(x + i, ry, Math.min(1, shown - i), 1, back ? "2" : "3");
      if (!back) g.rect(x + shown, ry, 1, 1, "4");
    }
  }

  /** Monitor on a foot. 10x9 */
  function monitor(g, x, y, t, state, turn) {
    g.wipe(x - 1, y - 1, 12, 11);
    g.box3d(x, y, 10, 8);
    screen(g, x + 2, y + 2, 6, 4, t, state, turn);
    g.rect(x + 3, y + 8, 4, 1, "S");
  }

  /** Monitor on a desktop case. 14x14 */
  function computer(g, x, y, t, state, turn, show = screen) {
    g.wipe(x - 1, y - 1, 16, 16);
    g.box3d(x + 1, y, 12, 9);
    show(g, x + 3, y + 2, 8, 5, t, state, turn);
    g.rect(x + 4, y + 9, 6, 1, "g");
    g.box3d(x, y + 10, 14, 4);
    g.rect(x + 8, y + 12, 4, 1, "g");
    g.rect(x + 2, y + 12, 1, 1, "m");
    g.rect(x + 2, y + 12, 1, 1, "a", wave(t, 2));
  }

  /** Big monitor, 18x17. Returns nothing: draws `show` on a 12x10 black glass. */
  function tube(g, show) {
    g.box3d(0, 0, 18, 15);
    g.rect(2, 2, 14, 11, "S");
    g.rect(3, 2, 12, 10, "k");
    g.inside(3, 2, 12, 10, () => show(3, 2, 12, 10));
    g.rect(14, 13, 1, 1, "3");
    g.rect(6, 15, 6, 1, "g");
    g.rect(4, 16, 10, 1, "S");
  }

  /** Light with a short tail. going: 1 right, -1 left. */
  function spark(g, x, y, going, c = "C") {
    for (let i = 3; i > 0; i--) g.rect(x - i * going, y, 1, 1, c, 0.6 - i * 0.15);
    g.rect(x, y, 1, 1, c);
  }

  /** Dotted line with one light travelling out and back. */
  function wire(g, x0, x1, y, t, every = 4) {
    for (let x = x0; x <= x1; x += 2) g.dot(x, y, "g");
    const p = cycle(t, every);
    g.inside(x0, y, x1 - x0 + 1, 1, () => spark(g, x0 + wave(t, every) * (x1 - x0), y, p < 0.5 ? 1 : -1));
  }

  // ------------------------------------------------------------ hacker screens

  /** Falling code. */
  function rain(g, x, y, w, h, t, state) {
    for (let i = 0; i < w; i++) {
      if (state === "connecting" && i % 3) continue;
      const drops = 4 + Math.floor(rnd(i + 5) * 4); // falls per loop
      const head = cycle(t, LOOP / drops, rnd(i)) * (h + 8);
      for (let j = 0; j < h; j++) {
        const gone = head - j;
        if (gone < 0 || gone > 8) continue;
        const glyph = 0.55 + 0.45 * rnd(i * 13 + j * 7 + (Math.floor(t * 5) % 60));
        g.dot(x + i, y + j, gone < 1.2 ? "4" : gone < 4 ? "3" : "2", (1 - gone / 8) * glyph * (i % 2 ? 0.65 : 1));
      }
    }
    if (state === "scanning") {
      const at = y - 1 + cycle(t, 2) * (h + 2);
      g.rect(x, at, w, 1, "4", 0.85);
      g.rect(x, at - 2, w, 2, "3", 0.35);
    }
  }

  const SKULL = ["..######..", ".########.", "##########", "#...##...#", "#...##...#", "####..####", ".########.", "..#.##.#..", "..#.##.#.."];

  function skull(g, x, y, w, h, t, state) {
    const sx = x + 1;
    if (state === "connecting") {
      // Comes in out of static.
      const p = cycle(t, 3);
      const here = clamp(p * 1.8) * clamp((1 - p) * 6);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) g.dot(x + i, y + j, "2", rnd(i * 7 + j * 29 + (Math.floor(t * 15) % 45)) * (1 - here) * 0.8);
      SKULL.forEach((row, j) => { g.art([row], sx + (rnd(j + (Math.floor(t * 10) % 30) * 9) - 0.5) * 8 * (1 - here), y + 1 + j, "3", here); });
      return;
    }
    // A short sideways slip every three seconds.
    const slip = clamp(1 - cycle(t, 3) * 14);
    SKULL.forEach((row, j) => { g.art([row], sx + slip * (rnd(j) - 0.5) * 5, y + 1 + j, "3"); });
    const look = Math.max(-1, Math.min(1, Math.sin((t / 6) * TAU) * 1.6));
    const lit = clamp(wave(t, 3, 0.5) * 1.6);
    for (const eye of [2, 7]) g.rect(sx + eye + look, y + 4, 1, 2, "R", lit);
    if (state === "scanning") {
      const at = y - 1 + cycle(t, 2) * (h + 2);
      g.rect(x, at, w, 1, "4");
      g.rect(x, at - 2, w, 2, "4", 0.35);
    }
  }

  const DIGITS = ["###/#.#/#.#/#.#/###", ".#./##./.#./.#./###", "###/..#/###/#../###", "###/..#/.##/..#/###", "#.#/#.#/###/..#/..#",
    "###/#../###/..#/###", "###/#../###/#.#/###", "###/..#/..#/.#./.#.", "###/#.#/###/#.#/###", "###/#.#/###/..#/###"].map((d) => d.split("/"));

  // ------------------------------------------------------------------- icons

  const ICONS = [
    {
      id: "wireglobe", set: "hacker", name: "Line globe and computer", what: "The globe one, redone in green lines with code on the screen", w: 26, h: 20,
      draw(g, t, state) {
        wireGlobe(g, 17.5, 7.5, 7.9, t, state);
        computer(g, 0, 6, t, state, 0, glass);
      },
    },
    {
      id: "terminal", set: "hacker", name: "Terminal", what: "Code types itself and scrolls up", w: 18, h: 17,
      draw(g, t, state) {
        tube(g, (x, y, w, h) => {
          if (state === "connecting") {
            const p = cycle(t, 3) * 8;
            g.art(["#..", ".#.", "#.."], x + 1, y + 2, "3");
            for (let i = 0; i < 6; i++) g.rect(x + 1 + i * 2 - (i > 4 ? 1 : 0), y + 7, 1, 1, i < 5 ? "3" : "k", clamp(p - i) * clamp((8 - p) * 2));
            g.rect(x + 5, y + 4, 3, 1, "4", clamp(wave(t, 1) * 3 - 1));
            return;
          }
          typing(g, x + 1, y, w - 2, h, t);
          if (state === "scanning") {
            const at = y - 1 + cycle(t, 2) * (h + 3);
            g.rect(x, at - 3, w, 3, "3", 0.3);
            g.rect(x, at, w, 1, "4", 0.9);
          }
        });
      },
    },
    {
      id: "matrix", set: "hacker", name: "Code rain", what: "Green code falls down the screen", w: 18, h: 17,
      draw(g, t, state) {
        tube(g, (x, y, w, h) => rain(g, x, y, w, h, t, state));
      },
    },
    {
      id: "skull", set: "hacker", name: "Skull", what: "A skull on the screen. Its red eyes look around and the picture slips now and then", w: 18, h: 17,
      draw(g, t, state) {
        tube(g, (x, y, w, h) => skull(g, x, y, w, h, t, state));
      },
    },
    {
      id: "radar", set: "hacker", name: "Radar", what: "A sweep goes round and dots light up as it passes", w: 18, h: 18,
      draw(g, t, state) {
        const c = 8.5;
        g.disc(c, c, 8.9, (x, y) => g.dot(x, y, x + y < 14 ? "w" : x + y < 20 ? "s" : "S"));
        const turn = cycle(t, state === "scanning" ? 2 : 4) * TAU;
        const blips = [[3.5, -3, 0], [-4, 1.5, 1], [1.5, 4.5, 2], [-2, -4.5, 3], [5, 2, 4]].slice(0, state === "scanning" ? 5 : 3);
        g.disc(c, c, 7.4, (x, y, d, a) => {
          g.dot(x, y, "k");
          g.dot(x, y, "1", clamp(1 - Math.abs(d - 4)) + clamp(1 - Math.abs(d - 7.2)));
          if (Math.abs(x - c) < 1 || Math.abs(y - c) < 1) g.dot(x, y, "1", 0.5);
          if (state === "connecting") {
            for (const s of [0, 0.5]) {
              const p = cycle(t, 3, s);
              g.dot(x, y, "3", clamp(1.3 - Math.abs(d - p * 8)) * (1 - p * 0.8));
            }
            g.dot(x, y, "4", clamp(1.5 - d));
            return;
          }
          const behind = ((turn - a) % TAU + TAU) % TAU;
          g.dot(x, y, "3", clamp(1 - behind / 1.9) * 0.75);
          g.dot(x, y, "4", clamp(1.2 - Math.min(behind, TAU - behind) * d) * (Math.min(behind, TAU - behind) < 1 ? 0.9 : 0));
          for (const [bx, by] of blips) {
            const since = (((turn - Math.atan2(by, bx)) % TAU) + TAU) % TAU;
            g.dot(x, y, "4", clamp(1.4 - Math.hypot(x - c - bx, y - c - by)) * clamp(1.1 - since / 5));
          }
        });
      },
    },
    {
      id: "signal", set: "hacker", name: "Signal", what: "A live signal runs across a small scope", w: 28, h: 14,
      draw(g, t, state) {
        g.box3d(0, 0, 28, 14);
        g.rect(2, 2, 20, 10, "k");
        g.inside(2, 2, 20, 10, () => {
          for (let i = 4; i < 20; i += 5) g.rect(2 + i, 2, 1, 10, "1", 0.6);
          g.rect(2, 7, 20, 1, "1", 0.6);
          const at = (i) => {
            if (state === "connecting") {
              const d = i - (cycle(t, 2) * 28 - 4);
              return 6.5 - 4 * Math.exp(-d * d * 0.7) + 3 * Math.exp(-(d + 2) * (d + 2) * 0.7);
            }
            if (state === "scanning") {
              const s = i * 0.9 - t * TAU;
              return 6.5 + Math.sin(s) * Math.sin(s * 0.5 + 1) * 3 + Math.sin(i * 2.4 + t * TAU * 1.5) * 1.3;
            }
            return 6.5 + Math.sin(i * 0.55 - t * Math.PI) * 2.6 * (0.6 + 0.4 * Math.sin(i * 0.2 + t * (TAU / 6)));
          };
          for (let i = 0; i < 20; i++) {
            const a = at(i);
            const b = at(i + 1);
            g.rect(2 + i, Math.min(a, b), 1, Math.max(1, Math.abs(a - b)), "3");
          }
          if (state === "connecting") g.rect(cycle(t, 2) * 28 - 2, 2, 1, 10, "4", 0.25);
        });
        for (const [i, y] of [3, 7].entries()) {
          g.rect(23, y, 3, 3, "S");
          g.rect(24 + (wave(t, 6, i / 2) > 0.5 ? 1 : 0), y, 1, 1, "w");
        }
        g.rect(24, 11, 1, 1, "3", 0.4 + 0.6 * wave(t, 2));
      },
    },
    {
      id: "cracker", set: "hacker", name: "Code breaker", what: "Four numbers spin, stop one at a time, and the lock opens", w: 32, h: 13,
      draw(g, t, state) {
        const p = cycle(t, 6) * 6;
        const thinking = state === "thinking";
        const open = thinking ? ease(clamp((p - 4.3) * 4)) * ease(clamp((6 - p) * 4)) : 0;
        // lock
        const top = 1 - open;
        g.rect(2, top, 5, 1, "s");
        g.rect(1, top + 1, 1, 5, "s");
        g.rect(7, top + 1, 1, 5 - open * 3, "s");
        g.box3d(0, 6, 9, 7);
        g.rect(4, 8, 1, 3, open > 0.5 ? "3" : "k");
        // numbers
        g.box3d(11, 1, 21, 11);
        g.rect(13, 3, 17, 7, "k");
        g.inside(13, 3, 17, 7, () => {
          for (let i = 0; i < 4; i++) {
            const x = 14 + i * 4;
            if (state === "connecting") {
              g.rect(x, 6, 3, 1, "2");
              g.rect(x, 6, 3, 1, "4", clamp(1 - Math.abs(cycle(t, 2) * 6 - 1 - i)));
              continue;
            }
            const stop = 1 + i;
            const done = thinking && p >= stop;
            // Rolls at 6 numbers a second and eases into its last one.
            const roll = thinking ? 7 * i + 3 + (done ? 0 : -(stop - p) * 6 * clamp(0.35 + (stop - p))) : t * 5 + i * 2.7;
            const n = Math.floor(roll);
            const off = roll - n;
            const c = done ? "3" : "2";
            g.art(DIGITS[((n % 10) + 10) % 10], x, 4 - off * 7, "3", 1);
            g.art(DIGITS[(((n + 1) % 10) + 10) % 10], x, 11 - off * 7, "3", 1);
            if (c === "2") g.rect(x, 3, 3, 7, "k", 0.3);
            if (done) g.art(DIGITS[n % 10], x, 4, "4", clamp(1 - (p - stop) * 2) + open * 0.8);
          }
          if (state === "scanning") {
            const at = 13 + cycle(t, 1.5) * 21 - 2;
            g.rect(at, 3, 1, 7, "4", 0.9);
            g.rect(at - 3, 3, 3, 7, "3", 0.3);
          }
        });
      },
    },
    {
      id: "chip", set: "hacker", name: "Chip", what: "Sparks run in and out of a processor", w: 19, h: 19,
      draw(g, t, state) {
        for (let i = 0; i < 12; i++) {
          const side = Math.floor(i / 3);
          const at = 6 + (i % 3) * 3;
          const p = cycle(t, 2 + (i % 3 === 1 ? 1 : 0), rnd(i));
          const inward = i % 2;
          const lit = state === "connecting" ? clamp(1.6 - Math.abs(cycle(t, 3) * 14 - 1 - i)) : 0;
          for (let j = 0; j < 5; j++) {
            const far = 4 - j; // 0 next to the chip
            const [x, y] = side === 0 ? [at, j] : side === 1 ? [18 - j, at] : side === 2 ? [18 - at, 18 - j] : [j, 18 - at];
            g.dot(x, y, far === 0 ? "s" : "g");
            if (state === "connecting") g.dot(x, y, "4", lit);
            else {
              const d = Math.abs(far - (inward ? 1 - p : p) * 9 + 1);
              g.dot(x, y, "4", clamp(1.3 - d));
            }
          }
        }
        g.box3d(5, 5, 9, 9);
        g.rect(7, 7, 5, 5, "k");
        g.inside(7, 7, 5, 5, () => {
          if (state === "scanning") {
            const at = 6 + cycle(t, 1.5) * 9;
            g.rect(7, at - 3, 5, 3, "3", 0.35);
            g.rect(7, at, 5, 1, "4");
          } else {
            const k = state === "connecting" ? cycle(t, 3) : wave(t, 2);
            g.rect(8, 8, 3, 3, "3", 0.3 + 0.6 * k);
            g.rect(9, 9, 1, 1, "4", k);
          }
        });
      },
    },
    {
      id: "rack", set: "hacker", name: "Server", what: "A small server with busy lights", w: 16, h: 19,
      draw(g, t, state) {
        for (let i = 0; i < 4; i++) {
          const y = i * 5;
          g.box3d(0, y, 16, 4);
          g.rect(6, y + 1, 8, 2, "k");
          let lamp = wave(t, 2, i * 0.27);
          let fill = 0;
          if (state === "scanning") {
            lamp = clamp(1.5 - Math.abs(cycle(t, 2) * 6 - 1 - i));
            g.rect(6, y + 1, 8, 2, "3", lamp);
            g.rect(6, y + 1, 8, 1, "4", clamp(lamp * 2 - 1));
          } else if (state === "connecting") {
            const p = cycle(t, 4) * 6;
            lamp = clamp(p - (3 - i)) * clamp((6 - p) * 2);
            fill = lamp * 8;
          } else fill = 2 + 6 * wave(t, [2, 3, 1.5, 4][i], rnd(i)) * (0.6 + 0.4 * wave(t, 1, i / 3));
          g.inside(6, y + 1, 8, 2, () => g.rect(6, y + 1, fill, 2, "3", 0.85));
          g.rect(2, y + 1, 2, 1, "1");
          g.rect(2, y + 1, 2, 1, "4", lamp);
        }
      },
    },
    {
      id: "trace", set: "hacker", name: "Route trace", what: "A light hops from machine to machine", w: 42, h: 15,
      draw(g, t, state) {
        const stops = [[2, 11], [11, 3], [20, 10], [30, 2], [39, 10]];
        const n = stops.length - 1;
        const p = state === "connecting" ? clamp(cycle(t, 4) * 1.35) * n : cycle(t, 4) * (n + 1.4) - 0.2;
        const fade = state === "connecting" ? clamp((1 - cycle(t, 4)) * 8) : 1;
        for (let i = 0; i < n; i++) {
          const [ax, ay] = stops[i];
          const [bx, by] = stops[i + 1];
          for (let x = ax; x <= bx; x++) {
            const at = i + (x - ax) / (bx - ax);
            const y = Math.round(ay + ((by - ay) * (x - ax)) / (bx - ax));
            if (state === "connecting") {
              if (x % 2 === 0) g.dot(x, y, "g");
              g.dot(x, y, "3", clamp((p - at) * 9) * fade);
            } else {
              g.dot(x, y, "g", 0.75);
              const lights = state === "scanning" ? [p, (p + (n + 1.4) / 2) % (n + 1.4)] : [p];
              for (const q of lights) if (q >= at) g.dot(x, y, "4", clamp(1.1 - (q - at) * 2.6));
            }
          }
        }
        stops.forEach(([x, y], i) => {
          const since = p - i;
          const lit = state === "connecting" ? clamp(since * 6 + 1) * fade * (0.6 + 0.4 * wave(t, 1, i / 5)) : since >= -0.1 ? clamp(1.2 - since * 0.8) : 0;
          g.wipe(x - 2, y - 2, 5, 5);
          g.box3d(x - 2, y - 2, 5, 5);
          g.rect(x - 1, y - 1, 3, 3, "k");
          g.rect(x - 1, y - 1, 3, 3, "3", lit);
          g.rect(x, y, 1, 1, "4", lit);
          if (state === "scanning" && since > 0 && since < 1) {
            const at = y - 1 + since * 3;
            g.inside(x - 1, y - 1, 3, 3, () => g.rect(x - 1, at, 3, 1, "4"));
          }
        });
      },
    },
    {
      id: "modem", set: "hacker", name: "Modem", what: "An old modem with flickering red lights", w: 26, h: 11,
      draw(g, t, state) {
        g.box3d(0, 2, 26, 8);
        g.rect(1, 10, 3, 1, "g");
        g.rect(22, 10, 3, 1, "g");
        g.rect(2, 4, 22, 4, "k");
        for (let i = 0; i < 6; i++) {
          const x = 4 + i * 3;
          let on;
          if (state === "scanning") on = clamp(1.5 - Math.abs(wave(t, 2) * 5 - i));
          else if (state === "connecting") on = clamp(cycle(t, 3) * 8 - i) * clamp((1 - cycle(t, 3)) * 8);
          else on = i === 0 ? 1 : clamp((Math.sin(t * TAU * (1 + (i % 3) * 0.5) + i * 2) + Math.sin(t * Math.PI * (1 + i) + i)) * 1.4 + 0.3);
          g.rect(x, 5, 2, 2, "r");
          g.rect(x, 5, 2, 2, "R", on);
          g.rect(x, 5, 1, 1, "W", on * 0.55);
        }
        g.rect(2, 0, 1, 2, "g");
        g.rect(23, 0, 1, 2, "g");
      },
    },
    {
      id: "defrag", set: "hacker", name: "Defrag", what: "The Windows 98 disk blocks, sorting themselves out", w: 32, h: 14,
      draw(g, t, state) {
        const COLS = 11;
        const ALL = COLS * 5;
        const block = (i, c, k = 1) => g.rect((i % COLS) * 3, Math.floor(i / COLS) * 3, 2, 2, c, k);
        const p = cycle(t, LOOP) * (ALL + 7);
        const over = clamp((ALL + 6 - p) * 1);
        const head = state === "scanning" ? cycle(t, 4) * (ALL + 8) - 1 : p;
        for (let i = 0; i < ALL; i++) {
          block(i, "g", 0.4);
          if (state === "connecting") {
            block(i, "c", wave(t, [2, 3, 4][i % 3], rnd(i)) ** 2);
            continue;
          }
          if (state === "scanning") {
            block(i, rnd(i) > 0.35 ? "c" : "B", rnd(i + 90) > 0.2 ? 1 : 0);
            const d = head - i;
            if (d >= 0) block(i, "C", clamp(1.2 - d / 5));
            continue;
          }
          const sorted = clamp((p - i) * 1.5) * over;
          if (rnd(i) > 0.45) block(i, "B", 1 - sorted);
          block(i, "c", sorted);
          block(i, "C", clamp(1 - Math.abs(p - i - 0.7)) * over);
        }
        if (state === "thinking" && p < ALL - 6) {
          // The block being fetched, further along.
          const from = Math.floor(p) + 5 + Math.floor(rnd(Math.floor(p)) * (ALL - p - 5));
          block(Math.min(ALL - 1, from), "R", 1 - ease(p % 1));
        }
      },
    },
    {
      id: "globe", set: "classic", name: "Globe and computer", what: "A computer in front of a slowly turning globe", w: 26, h: 20,
      draw(g, t, state) {
        globe(g, 17.5, 7.5, 7.9, t);
        computer(g, 0, 6, t, state, 0);
      },
    },
    {
      id: "screens", set: "classic", name: "Two screens", what: "The tiny one you liked on the A", w: 16, h: 16,
      draw(g, t, state) {
        monitor(g, 6, 0, t, state, 0);
        g.rect(13, 9, 1, 5, "S");
        g.rect(10, 13, 4, 1, "S");
        g.inside(13, 9, 1, 5, () => g.rect(13, 8 + wave(t, 3) * 5, 1, 1.5, "C"));
        monitor(g, 0, 7, t, state, 1);
      },
    },
    {
      id: "link", set: "classic", name: "Online", what: "A computer and a globe with one light passing between them", w: 44, h: 16,
      draw(g, t, state) {
        computer(g, 0, 1, t, state, 0);
        wire(g, 16, 26, 12, t);
        globe(g, 35.5, 7.5, 7.6, t);
      },
    },
    {
      id: "network", set: "classic", name: "Network", what: "Two screens sharing one globe", w: 30, h: 20,
      draw(g, t, state) {
        globe(g, 14.5, 7.5, 7.6, t);
        monitor(g, 0, 10, t, state, 0);
        monitor(g, 20, 10, t, state, 1);
        g.rect(4, 19, 22, 1, "g");
        g.inside(4, 19, 22, 1, () => spark(g, 4 + wave(t, 4) * 21, 19, cycle(t, 4) < 0.5 ? 1 : -1));
      },
    },
    {
      id: "solo", set: "classic", name: "One computer", what: "Just the computer. The simplest one", w: 14, h: 14,
      draw(g, t, state) {
        computer(g, 0, 0, t, state, 0);
      },
    },
    {
      id: "transfer", set: "classic", name: "File copy", what: "A page drifts from one computer to the other", w: 44, h: 16,
      draw(g, t, state) {
        const p = cycle(t, 4) * 1.2;
        if (p < 1) g.art(["WWW.", "WSSW", "WWWW", "WSSW", "WWWW"], 13 + ease(p) * 14, 5 - Math.sin(p * Math.PI) * 4);
        computer(g, 0, 1, t, state, 0);
        computer(g, 30, 1, t, state, 1);
      },
    },
  ];
  const BY_ID = Object.fromEntries(ICONS.map((i) => [i.id, i]));

  // -------------------------------------------------------------- the element

  // One shared clock, running only while something is on the page. The browser
  // stops it by itself while the tab is hidden.
  const live = new Set();
  let clock = 0;
  let last = 0;
  const frame = (now) => {
    clock = requestAnimationFrame(frame);
    const passed = now - last;
    if (passed < 1000 / FPS - 4) return;
    last = now;
    for (const el of live) el._tick(Math.min(passed, 100) / 1000);
  };
  const join = (el) => {
    live.add(el);
    clock ||= requestAnimationFrame(frame);
  };
  const leave = (el) => {
    live.delete(el);
    if (live.size) return;
    cancelAnimationFrame(clock);
    clock = 0;
  };

  class ArtHEHxWorking extends HTMLElement {
    static get observedAttributes() {
      return ["icon", "look", "state", "scale", "motion"];
    }

    constructor() {
      super();
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML =
        "<style>:host{display:inline-block;flex:none;vertical-align:middle;line-height:0}:host([hidden]){display:none}" +
        "canvas{display:block}</style><canvas></canvas>";
      this._canvas = root.querySelector("canvas");
      this._t = 0;
    }

    connectedCallback() {
      if (!this.hasAttribute("role")) this.setAttribute("role", "img");
      if (!this.hasAttribute("aria-label")) this.setAttribute("aria-label", "Working");
      this._still = matchMedia("(prefers-reduced-motion: reduce)");
      this._onMotion = () => this._setup();
      this._still.addEventListener("change", this._onMotion);
      this._setup();
    }

    disconnectedCallback() {
      this._still.removeEventListener("change", this._onMotion);
      leave(this);
    }

    attributeChangedCallback(_name, was, now) {
      // The clock keeps running through a change, so nothing jumps.
      if (this.isConnected && this._still && was !== now) this._setup();
    }

    /** Freezes at one moment, 0..12 seconds. For previews and tests. */
    seek(seconds) {
      leave(this);
      this._t = seconds;
      this._paint();
    }

    get _icon() {
      return BY_ID[this.getAttribute("icon")] ?? BY_ID.screens;
    }

    _setup() {
      const { w, h } = this._icon;
      if (this._g?.w !== w || this._g?.h !== h) this._g = new Surface(w, h);
      this._g.ink = LOOKS[this.getAttribute("look")] ?? LOOKS.silver;
      const scale = Math.max(1, Math.round(Number(this.getAttribute("scale")) || 1));
      const exact = scale * (window.devicePixelRatio || 1);
      // Fractional display zoom: draw oversized and let the browser smooth it down.
      this._zoom = Number.isInteger(exact) ? 1 : Math.ceil(exact) * 2;
      this._canvas.width = w * this._zoom;
      this._canvas.height = h * this._zoom;
      this._canvas.style.width = `${w * scale}px`;
      this._canvas.style.height = `${h * scale}px`;
      this._canvas.style.imageRendering = this._zoom === 1 ? "pixelated" : "auto";
      const moves = this.getAttribute("motion") === "always" || !this._still.matches;
      if (moves) join(this);
      else {
        leave(this);
        this._t = 2.4; // held still
      }
      this._paint();
    }

    _tick(seconds) {
      this._t = (this._t + seconds) % LOOP;
      this._paint();
    }

    _paint() {
      const g = this._g;
      const state = this.getAttribute("state");
      g.image.data.fill(0);
      this._icon.draw(g, this._t, STATES.includes(state) ? state : "thinking");
      const ctx = this._canvas.getContext("2d");
      if (this._zoom === 1) ctx.putImageData(g.image, 0, 0);
      else {
        this._buf ||= document.createElement("canvas");
        if (this._buf.width !== g.w || this._buf.height !== g.h) {
          this._buf.width = g.w;
          this._buf.height = g.h;
        }
        this._buf.getContext("2d").putImageData(g.image, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
        ctx.drawImage(this._buf, 0, 0, this._canvas.width, this._canvas.height);
      }
    }
  }

  ArtHEHxWorking.version = VERSION;
  ArtHEHxWorking.states = STATES;
  ArtHEHxWorking.looks = Object.keys(LOOKS);
  ArtHEHxWorking.icons = ICONS.map(({ id, set, name, what, w, h }) => ({ id, set, name, what, w, h }));

  if (!customElements.get("arthehx-working")) customElements.define("arthehx-working", ArtHEHxWorking);
})();
