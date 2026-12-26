// Shape of the ground. Flat everywhere except the suspension test lanes and the hill. Used by the physics (what the
// tyres roll over) and by the picture (the same heights are drawn), so what you see is what the car feels.
// Lane dimensions come from m2cs-data.json, group "track". `Terrain` lets the car drive on any other landscape.
import { clamp } from './physics.js';

const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const hash = (a, b) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Road {
  constructor(data) {
    const K = {}; for (const k in data.parameters.track) K[k] = data.parameters.track[k].value; this.K = K;
    this.half = K.width / 2; this.lanes = [];
    const X0 = 80, add = (name, paint, mph, len, h, info, o = {}) => { const y = -40 - this.lanes.length * 11; this.lanes.push({ name, paint, mph, x0: X0, len, y, h, info, dx: 0.1, ny: 9, ...o }); };
    // 1-4 random roads to ISO 8608
    const desc = ['very good', 'good', 'average', 'poor'];
    K.isoGd.forEach((Gd, i) => { const p = this._random(Gd, K.isoLength, i); add(`Road class ${'ABCD'[i]} (${desc[i]})`, `CLASS ${'ABCD'[i]}`, [60, 50, 40, 25][i], K.isoLength, p, `Random road, ISO 8608 class ${'ABCD'[i]}`, { profile: p, dx: 0.12 }); });
    // 5 speed humps
    const hump = (c, L, H, kind) => x => { const u = x - c; if (Math.abs(u) >= L / 2) return 0;
      if (kind === 'sine') return H * 0.5 * (1 + Math.cos(2 * Math.PI * u / L));
      if (kind === 'flat') return H * clamp((L / 2 - Math.abs(u)) / K.flatTop[1], 0, 1);
      const r = (L * L / 4 + H * H) / (2 * H); return Math.sqrt(r * r - u * u) - (r - H); };
    const L = K.humpLength, humps = [hump(20, L, K.humpHeight, 'arc'), hump(65, L, K.humpLow, 'arc'), hump(110, L, K.humpLow, 'sine'), hump(155, K.flatTop[0], K.humpLow, 'flat')];
    add('Speed humps', 'HUMPS', 20, 175, x => humps.reduce((s, f) => s + f(x), 0), 'Watts 100 mm; then 75 mm round, sinusoidal and flat-topped (TRL)', { humpAt: [20, 65, 110, 155] });
    // 6-7 washboard, wavelength shortening along the lane; phase is the integral of wave number
    const [w0, w1] = K.washWave, WL = K.washLength, wave = x => { const k0 = 1 / w0, k1 = 1 / w1; return 2 * Math.PI * (k0 * x + (k1 - k0) * x * x / (2 * WL)); }, fade = (x, n) => smooth(x / 3) * smooth((n - x) / 3), A = K.washHeight / 2;
    add('Washboard, both wheels', 'WASHBOARD', 22, WL, x => A * (1 - Math.cos(wave(x))) * fade(x, WL), '20 mm waves, 2.0 m shrinking to 0.4 m', { dx: 0.04, ny: 3 });
    add('Washboard, left and right opposed', 'WASHBOARD L-R', 22, WL, (x, y) => { const s = clamp(y / 0.5, -1, 1); return (A - A * Math.cos(wave(x)) * s) * fade(x, WL); }, 'The same waves, out of step side to side', { dx: 0.04, ny: 9 });
    // 8 potholes under alternate wheels
    const holes = []; for (let i = 0; i < 10; i++) { const t = (i % 5) / 4; holes.push({ x: 8 + i * (K.holeTrack - 16) / 9, l: K.holeLength[0] + (K.holeLength[1] - K.holeLength[0]) * t, d: K.holeDepth[0] + (K.holeDepth[1] - K.holeDepth[0]) * t, s: i % 2 ? -1 : 1 }); }
    add('Potholes', 'POTHOLES', 15, K.holeTrack, (x, y) => { for (const q of holes) { const u = Math.abs(x - q.x), w = Math.abs(y - q.s * 0.75); if (u < q.l / 2 + 0.03 && w < 0.48) return -q.d * clamp((q.l / 2 + 0.03 - u) / 0.06, 0, 1) * clamp((0.48 - w) / 0.06, 0, 1); } return 0; }, '0.7 to 1.4 m long, 60 to 100 mm deep, left then right', { dx: 0.05, ny: 41 });
    // 9 twist blocks, left and right in turn
    const TL = K.twistLength, S = K.twistShape, twist = (x, off) => { let h = 0; for (let c = 3 + off; c < TL; c += K.twistPitch) { const u = Math.abs(x - c); if (u < S / 2) h += K.twistHeight * 0.5 * (1 + Math.cos(2 * Math.PI * u / S)); } return h; };
    add('Twist blocks', 'TWIST', 3, TL, (x, y) => twist(x, y > 0 ? 0 : K.twistPitch / 2) * smooth((Math.abs(y) - 0.25) / 0.2), '200 mm ramps, left then right. Walking pace', { dx: 0.1, ny: 33 });
    // 10 Belgian pave
    const [sa, sl] = K.paveSett, PH = K.paveHeight;
    add('Belgian pavé', 'PAVE', 20, K.paveLength, (x, y) => { const r = Math.floor(x / sl), off = (r & 1) * sa / 2, c = Math.floor((y + off + 50) / sa), u = (x / sl - r) * 2 - 1, w = ((y + off + 50) / sa - c) * 2 - 1; const h = PH * (2 * hash(r, c) - 1), e = Math.max(Math.abs(u) - 0.8, Math.abs(w) - 0.86, 0); return (h - 0.10 * e * e * 2) * fade(x, K.paveLength); }, 'Uneven granite setts', { dx: 0.065, ny: 41, pave: true });
    // 11 raised manhole covers
    const cov = [0, 1, 2, 3, 4, 5].map(i => [8 + i * 9, i % 2 ? -0.66 : 0.66]), rad = K.coverDia / 2;
    add('Manhole covers', 'MANHOLES', 16, 62, (x, y) => { for (const [cx, cy] of cov) { const d = Math.hypot(x - cx, y - cy); if (d < rad + 0.01) return K.coverHeight * clamp((rad + 0.01 - d) / 0.02, 0, 1); } return 0; }, 'Six covers standing 17 mm proud', { dx: 0.05, ny: 61, covers: cov });
    // 12 hill, wide enough to drive about on: 12% climb, crest, 9% descent, dip, 20% ramp, then a road tilted 6% sideways
    const g = [[0, 0], [30, 0], [60, .12], [130, .12], [170, 0], [190, 0], [220, -.09], [300, -.09], [330, 0], [350, 0], [365, .20], [385, .20], [400, 0], [470, 0], [500, -.04], [660, -.04], [690, 0]], P = [0]; const len = 690, slope = u => { let i = 0; while (i < g.length - 2 && u > g[i + 1][0]) i++; const t = smooth((u - g[i][0]) / (g[i + 1][0] - g[i][0])); return g[i][1] + (g[i + 1][1] - g[i][1]) * t; }; for (let i = 1; i <= len; i++) P.push(P[i - 1] + slope(i - .5)); const end = P[len];
    this.hill = { name: 'Hill', paint: 'HILL', mph: 25, x0: -1000, y: -700, len, half: 110, smooth: true, info: '12% up, crest, 9% down, 20% ramp, 6% side slope. Try a hill start', height: (u, w) => { if (u <= 0 || u >= len) return 0; const i = Math.min(len - 1, u | 0), h = P[i] + (P[i + 1] - P[i]) * (u - i) - end * smooth((u - 500) / 160), e = 110 - Math.abs(w); return e <= 0 ? 0 : (h + .06 * w * smooth((u - 395) / 40) * smooth((500 - u) / 40)) * smooth(e / 80); } };
    this.xMin = X0 - 1; this.xMax = X0 + Math.max(...this.lanes.map(l => l.len)) + 1; this.yMax = this.lanes[0].y + this.half + 1; this.yMin = this.lanes[this.lanes.length - 1].y - this.half - 1;
  }

  // Random road to ISO 8608: many cosines with the standard's spectrum and random phases (repeatable)
  _random(Gd, len, seed) {
    const [n0, n1] = this.K.isoBand, N = 420, step = 0.05, M = Math.ceil(len / step) + 2, L = new Float32Array(M), Rr = new Float32Array(M), dn = (n1 - n0) / N; let s = 1000 + seed * 77; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      const n = n0 + (i + 0.5) * dn, a = Math.sqrt(2 * Gd * (n / 0.1) ** -2 * dn), g = Math.exp(-this.K.isoCoherence * n), a2 = Math.sqrt(1 - g * g), p = rnd() * 2 * Math.PI, q = rnd() * 2 * Math.PI, nn = n + (rnd() - 0.5) * dn * 0.9;
      const w = 2 * Math.PI * nn * step; for (let k = 0; k < M; k++) { const l = Math.cos(w * k + p); L[k] += a * l; Rr[k] += a * (g * l + a2 * Math.cos(w * k + q)); }
    }
    const at = (T, x) => { const f = clamp(x / step, 0, M - 2), i = f | 0; return T[i] + (T[i + 1] - T[i]) * (f - i); };
    const f = (x, y) => { const t = clamp(0.5 - y / 1.33, -0.5, 1.5); return (at(L, x) * (1 - t) + at(Rr, x) * t) * smooth(x / 12) * smooth((len - x) / 12); };
    f.left = L; f.right = Rr; f.step = step; return f;
  }

  lane(x, y, m = 0) { const H = this.hill; if (x > H.x0 && x < H.x0 + H.len && Math.abs(y - H.y) < H.half) return H; if (x < this.xMin - m || x > this.xMax + m || y > this.yMax + m || y < this.yMin - m) return null; const i = Math.round((-40 - y) / 11), l = this.lanes[i]; return l && Math.abs(y - l.y) < this.half + m && x > l.x0 - m && x < l.x0 + l.len + m ? l : null; }
  height(x, y) { const l = this.lane(x, y); return l === this.hill ? l.height(x - l.x0, y - l.y) : l ? this.at(l, x - l.x0, y - l.y) : 0; }
  at(l, u, w) { if (u <= 0 || u >= l.len) return 0; const e = this.half - Math.abs(w); return e <= 0 ? 0 : l.h(u, w) * smooth(e / 0.35); }
}

// Any landscape: give it a function for the height at (x, y) in metres. Heights are kept in small tiles, so a slow function is
// only asked once per grid point, and joined by smooth curves, so the tyres feel no steps. grip(x, y) is 1 on dry road.
export class Terrain {
  constructor(height, o = {}) { this.h = height; this.c = o.cell || 0.5; this.n = 32; this.tiles = new Map(); this.max = o.tiles || 400; if (o.grip) this.grip = o.grip; this.patch = { smooth: true }; }
  lane() { return this.patch; }
  _tile(i, j) { const k = i * 65536 + j; let t = this.tiles.get(k); if (!t) { const n = this.n + 3, c = this.c; t = new Float64Array(n * n); for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) t[a * n + b] = this.h((i * this.n + a - 1) * c, (j * this.n + b - 1) * c); if (this.tiles.size > this.max) this.tiles.delete(this.tiles.keys().next().value); this.tiles.set(k, t); } return t; }
  height(x, y) {
    const u = x / this.c, v = y / this.c, a = Math.floor(u), b = Math.floor(v), i = Math.floor(a / this.n), j = Math.floor(b / this.n), t = this._tile(i, j), n = this.n + 3, p = a - i * this.n, q = b - j * this.n, f = u - a, g = v - b;
    const w = s => [((2 - s) * s - 1) * s / 2, ((3 * s - 5) * s * s + 2) / 2, ((4 - 3 * s) * s + 1) * s / 2, (s - 1) * s * s / 2], A = w(f), B = w(g); let h = 0; for (let k = 0; k < 4; k++) for (let l = 0; l < 4; l++) h += A[k] * B[l] * t[(p + k) * n + q + l]; return h;
  }
}
