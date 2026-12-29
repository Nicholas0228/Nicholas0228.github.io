// The moving figures of the blog post. No library. Data: data/digits.json, data/rows.json, data/search.json.
{
const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const load = file => fetch(file).then(r => { if (!r.ok) throw Error(file); return r.json(); });
const clip = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;
const list = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// Random numbers with a fixed start: every reader sees the same first pictures.
let seed = 20;
const U = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const normal = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());

// Canvas with sharp pixels on every screen.
const size = (canvas, ratio) => {
  const d = Math.min(2.5, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * d);
  canvas.width = w; canvas.height = Math.round(w * ratio);
  const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high'; return g;
};
const onResize = (element, draw) => { let w = 0; const watch = new ResizeObserver(() => { if (element.clientWidth !== w) { w = element.clientWidth; draw(); } }); watch.observe(element); };
const onView = (element, f) => { const watch = new IntersectionObserver(e => f(e[e.length - 1].isIntersecting), { threshold: .35 }); watch.observe(element); };

// A slider that shows its effect once when it comes into view: different, same, different.
const slider = (input, figure, draw) => {
  let wait = 0, busy = 0;
  const show = () => { if (!wait) wait = requestAnimationFrame(() => { wait = 0; draw(input.value / 100); }); };
  input.addEventListener('input', () => { busy = 2; show(); });
  onView(figure, seen => {
    if (!seen || busy || calm) return;
    busy = 1; let start;
    const move = now => {
      if (busy === 2) return;
      start ??= now; const s = (now - start) / 1000 - .5, v = s < 0 ? 1 : s < 1 ? 1 - ease(s) : s < 1.6 ? 0 : s < 3 ? ease((s - 1.6) / 1.4) : 1;
      input.value = Math.round(v * 100); draw(v); if (s < 3) requestAnimationFrame(move);
    };
    requestAnimationFrame(move);
  });
};

/* ---------- Digits: the drawing code of the program, rewritten from Python ---------- */

let M;                                                        // stored numbers: 302 averages, 16 patterns for each
const GAIN = 1.32;                                            // the agent found that the bends must be 1.32 times stronger

// Cubic spline through a small table (same rules as scipy).
const spline = (a, h, w, p) => {
  const H = h + 2 * p, W = w + 2 * p, c = new Float64Array(H * W), cl = (v, n) => Math.min(n - 1, Math.max(0, v)), z = Math.sqrt(3) - 2;
  for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) c[i * W + j] = a[cl(i - p, h) * w + cl(j - p, w)];
  const line = (o, s, n) => {
    const g = i => o + i * s, e = z ** (n - 1); let zi = z;
    for (let i = 0; i < n; i++) c[g(i)] *= 6;
    let v = c[o] + e * c[g(n - 1)];
    for (let i = 1; i < n - 1; i++) { v += zi * (c[g(i)] + e * c[g(n - 1 - i)]); zi *= z; }
    c[o] = v / (1 - e * e);
    for (let i = 1; i < n; i++) c[g(i)] += z * c[g(i - 1)];
    c[g(n - 1)] = (z * c[g(n - 2)] + c[g(n - 1)]) * z / (z * z - 1);
    for (let i = n - 2; i >= 0; i--) c[g(i)] = z * (c[g(i + 1)] - c[g(i)]);
  };
  for (let i = 0; i < H; i++) line(i * W, 1, W);
  for (let j = 0; j < W; j++) line(j, W, H);
  return { c, H, W, p };
};
const weights = t => { const s = 1 - t; return [s * s * s / 6, (4 - 6 * t * t + 3 * t * t * t) / 6, (4 - 6 * s * s + 3 * s * s * s) / 6, t * t * t / 6]; };
const at = (S, y, x, out) => {
  y += S.p; x += S.p;
  if (out !== undefined && (y < 0 || x < 0 || y > S.H - 1 || x > S.W - 1)) return out;
  y = clip(y, 0, S.H - 1); x = clip(x, 0, S.W - 1);
  const i = Math.floor(y), j = Math.floor(x), a = weights(y - i), b = weights(x - j), m = (v, n) => v < 0 ? -v : v > n - 1 ? 2 * n - 2 - v : v;
  let r = 0;
  for (let k = 0; k < 4; k++) { const o = m(i - 1 + k, S.H) * S.W; let q = 0; for (let l = 0; l < 4; l++) q += b[l] * S.c[o + m(j - 1 + l, S.W)]; r += a[k] * q; }
  return r;
};
const cdf = x => { const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + z / 2), e = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (.37409196 + t * (.09678418 + t * (-.18628806 + t * (.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-.82215223 + t * .17087277))))))))); return x > 0 ? 1 - e / 2 : e / 2; };
const half = (lo, hi, n, big) => { let m; for (let i = 0; i < n; i++) { m = (lo + hi) / 2; if (big(m)) lo = m; else hi = m; } return m; };
const shape = g => spline(Float64Array.from({ length: 576 }, (_, i) => M.atlas[g * 576 + i] / 30), 24, 24, 12);
const level = (f, area) => half(-6, 4, 13, l => { let s = 0; for (const v of f) s += clip(v - l + .5, 0, 1); return s > area; });
const total = (g, n) => { const o = g * 17 * 129, q = new Float64Array(129); for (let k = 0; k < 17; k++) { const f = (k ? n[k - 1] : 1) * M.scale[g * 17 + k]; for (let i = 0; i < 129; i++) q[i] += f * M.b[o + k * 129 + i]; } return q; };
const zero = new Array(16).fill(0);
const ink = (g, n) => clip(total(g, n)[128], 5, 15) ** 2;     // area of the ink

// All random numbers of one digit. g is the average.
const draw16 = () => list(16, normal);
const chance = g => { const q = U(); return { g, n: draw16(), c: [13.5 + U(), 13.5 + U()], e: list(400, normal), b: normal(), p: q < .21 ? 252 : q < .72 ? 253 : 254, r: list(400, U) }; };
const START = [0, 31, 60, 92, 124, 156, 187, 216, 246, 274, 302];   // first average of each digit 0 to 9
const pick = d => { const a = d === undefined ? 0 : START[d], b = d === undefined ? 302 : START[d + 1]; let s = 0; for (let g = a; g < b; g++) s += M.mix[g]; let v = U() * s; for (let g = a; g < b; g++) if ((v -= M.mix[g]) <= 0) return g; return b - 1; };

// One finished digit, 28 x 28 pixels. t is the strength of all changes: 0 gives the average, 1 gives the program.
const render = (r, t = 1) => {
  const q = total(r.g, r.n), u = spline(q.slice(0, 64).map(v => v * GAIN * t), 8, 8, 12), v = spline(q.slice(64, 128).map(v => v * GAIN * t), 8, 8, 12), area = mix(ink(r.g, zero), clip(q[128], 5, 15) ** 2, t), T = shape(r.g), n = 24, f = new Float64Array(576);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let y = i, x = j; for (let k = 0; k < 2; k++) { const a = (y - 1) / 3, b = (x - 1) / 3; y = i - at(u, a, b); x = j - at(v, a, b); } f[i * n + j] = at(T, y, x); }
  const L = level(f, area), z = new Float64Array(576), d = (o, s, i) => i === 0 ? f[o + s] - f[o] : i === n - 1 ? f[o] - f[o - s] : (f[o + s] - f[o - s]) / 2;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const o = i * n + j; z[o] = (f[o] - L) / clip(Math.hypot(d(o, n, i), d(o, 1, j)), .47, 1.25); }
  const edge = v => { const a = v.findIndex(q => q >= 0); if (a < 0) return [0, 23]; let b = 23; while (v[b] < 0) b--; return [a - (a ? v[a] / (v[a] - v[a - 1]) : .5), b + (b < 23 ? v[b] / (v[b] - v[b + 1]) : .5)]; };
  const row = [], col = [];
  for (let i = 0; i < n; i++) { let a = -1e9, b = -1e9; for (let j = 0; j < n; j++) { a = Math.max(a, z[i * n + j]); b = Math.max(b, z[j * n + i]); } row.push(a); col.push(b); }
  const E = [edge(row), edge(col)], z1 = E.map(e => e[1] - e[0]), big = Math.max(...z1), s = clip(big / 20, .75, 1.22), ax = E.map((e, k) => (e[0] + e[1]) / 2 + (r.c[k] - 14) * t * Math.min(big - z1[k], 1)), Z = spline(z, 24, 24, 0), p = new Float64Array(400);
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) p[i * 20 + j] = at(Z, (i - 9.5) * s + ax[0], (j - 9.5) * s + ax[1], -6) / s + r.e[i * 20 + j] * .085 * t;
  const w = clip(.365 + r.b * .055 * t, .23, .52), l = half(-3, 3, 12, m => { let q = 0; for (const v of p) q += cdf((v - m) / w); return q > area; }), o = Array.from(p, (v, i) => v > l + 1.3 ? Math.min(255, r.p + (r.r[i] < .15 ? 255 - r.p : 0)) : Math.round(cdf((v - l) / w) * r.p));
  let sum = 0, cy = 0, cx = 0; o.forEach((v, i) => { sum += v; cy += v * (i / 20 | 0); cx += v * (i % 20); });
  const a = clip(14 - Math.round(cy / sum), 0, 8), b = clip(14 - Math.round(cx / sum), 0, 8), im = new Uint8ClampedArray(784);
  o.forEach((v, i) => { im[((i / 20 | 0) + a) * 28 + i % 20 + b] = v; }); return im;
};

// Many digits in one canvas, black ink on white.
const digitWall = (canvas, R, cols, t = 1) => {
  const rows = Math.ceil(R.length / cols), g = size(canvas, rows / cols), s = document.createElement('canvas'); s.width = 28 * cols; s.height = 28 * rows;
  const h = s.getContext('2d'), im = h.createImageData(s.width, s.height); im.data.fill(255);
  R.forEach((r, k) => { const a = render(r, t), y0 = Math.floor(k / cols) * 28, x0 = k % cols * 28; for (let p = 0; p < 784; p++) { const o = 4 * ((y0 + (p / 28 | 0)) * s.width + x0 + p % 28); im.data[o] = im.data[o + 1] = im.data[o + 2] = 255 - a[p] * .935; } });
  h.putImageData(im, 0, 0); g.drawImage(s, 0, 0, canvas.width, canvas.height);
};

/* ---------- The rubber sheet ---------- */

const LOW = -1.25, HIGH = 24.25, SPAN = 31, SHIFT = 4;       // the sheet goes from -1.25 to 24.25, the canvas shows 31 units
const makeSheet = g => {
  const T = shape(g), f = new Float64Array(576); for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) f[i * 24 + j] = at(T, i, j);
  const L = level(f, ink(g, zero)), n = 99, pos = i => clip(i - 1, 0, 96) / 4 - .5, q = new Float64Array(n * n).fill(-1e6);       // the ring around it is empty, so every outline is closed
  for (let i = 1; i < n - 1; i++) for (let j = 1; j < n - 1; j++) q[i * n + j] = at(T, pos(i), pos(j)) - L;
  // Outline of the digit: points where the height crosses the level, joined to closed loops.
  const point = new Map(), next = new Map(), cross = (i, j, k, l) => { const a = q[i * n + j], b = q[k * n + l]; if (a >= 0 === b >= 0) return; const id = 2 * (i * n + j) + (k > i), t = a / (a - b); point.set(id, [mix(pos(i), pos(k), t), mix(pos(j), pos(l), t)]); return id; }, join = (a, b) => { for (const [u, v] of [[a, b], [b, a]]) next.set(u, [...next.get(u) || [], v]); };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const e = [cross(i, j, i, j + 1), cross(i, j + 1, i + 1, j + 1), cross(i + 1, j, i + 1, j + 1), cross(i, j, i + 1, j)].filter(v => v !== undefined); for (let k = 0; k + 1 < e.length; k += 2) join(e[k], e[k + 1]); }
  const P = [], loops = [], lines = [], add = p => P.push(p) - 1, seen = new Set();
  for (const s of point.keys()) { if (seen.has(s)) continue; const loop = []; let a = s; while (a !== undefined) { seen.add(a); loop.push(add(point.get(a))); a = next.get(a).find(v => !seen.has(v)); } if (loop.length > 5) loops.push(loop); }
  for (let a = LOW; a <= HIGH; a += 1.5) for (const f2 of [t => [a, t], t => [t, a]]) { const l = []; for (let t = LOW; t <= HIGH + .01; t += .75) l.push(add(f2(t))); lines.push(l); }
  // How far every point moves for each of the 17 patterns (the first one is the mean bend).
  const N = P.length, D = new Float32Array(17 * 2 * N);
  for (let k = 0; k < 17; k++) { const o = (g * 17 + k) * 129, s = M.scale[g * 17 + k] * GAIN, part = c => spline(Float64Array.from({ length: 64 }, (_, i) => M.b[o + c * 64 + i] * s), 8, 8, 12), u = part(0), v = part(1); P.forEach(([y, x], i) => { D[2 * (k * N + i)] = at(u, (y - 1) / 3, (x - 1) / 3); D[2 * (k * N + i) + 1] = at(v, (y - 1) / 3, (x - 1) / 3); }); }
  const place = m => { const X = new Float32Array(2 * N); P.forEach(([y, x], i) => { X[2 * i] = y; X[2 * i + 1] = x; }); for (let k = 0; k < 17; k++) if (m[k]) for (let i = 0, o = 2 * k * N; i < 2 * N; i++) X[i] += m[k] * D[o + i]; return X; };
  return { g, N, D, loops, lines, place };
};
const paintSheet = (canvas, S, m) => {
  const g = size(canvas, 1), k = canvas.width / SPAN, X = S.place(m), path = (groups, close) => { const p = new Path2D(); for (const l of groups) { l.forEach((i, a) => p[a ? 'lineTo' : 'moveTo']((X[2 * i + 1] + SHIFT) * k, (X[2 * i] + SHIFT) * k)); if (close) p.closePath(); } return p; }, net = path(S.lines), digit = path(S.loops, true);
  g.lineWidth = k * .085; g.lineJoin = 'round'; g.strokeStyle = '#b5b5b5'; g.stroke(net);
  g.fillStyle = '#111'; g.fill(digit, 'evenodd'); g.save(); g.clip(digit, 'evenodd'); g.strokeStyle = '#666'; g.stroke(net); g.restore();
  return X;
};
// The smallest change of the 16 numbers that moves point i by (dy, dx). So the whole digit follows the hand.
const pull = (S, i, m0, dy, dx) => {
  const J = list(16, k => { const o = 2 * ((k + 1) * S.N + i); return [S.D[o], S.D[o + 1]]; }); let a = .03, b = 0, c = .03; for (const [u, v] of J) { a += u * u; b += u * v; c += v * v; }
  const e = a * c - b * b, p = (c * dy - b * dx) / e, q = (a * dx - b * dy) / e, d = J.map(([u, v]) => u * p + v * q);
  let nn = 0, nd = 0, dd = 0; d.forEach((v, k) => { nn += m0[k + 1] ** 2; nd += m0[k + 1] * v; dd += v * v; });
  const R = Math.max(26, nn), s = nn + 2 * nd + dd > R ? clip((Math.sqrt(Math.max(0, nd * nd - dd * (nn - R))) - nd) / dd, 0, 1) : 1;   // stay in the range of real handwriting
  return [1, ...d.map((v, k) => m0[k + 1] + s * v)];
};

const digits = () => {
  const flat = $('flat'), bent = $('bent'), rest = new Array(17).fill(0); let S, now = rest, X, same = [], view = 1, timer = 0, frame = 0, visible = false, auto = calm ? 0 : 6, held = null;
  const paint = () => { X = paintSheet(bent, S, now); };
  const go = (to, ms, then) => { cancelAnimationFrame(frame); const from = now, step = t0 => { const f = t => { const s = clip((t - t0) / ms, 0, 1), e = ease(s); now = from.map((v, k) => mix(v, to[k], e)); paint(); if (s < 1) frame = requestAnimationFrame(f); else if (then) then(); }; frame = requestAnimationFrame(f); }; frame = requestAnimationFrame(step); };
  seed = 15; const opening = [1, ...draw16()]; seed = 20;       // a clear first bend, the same for every reader
  const next = wait => { clearTimeout(timer); if (auto > 0 && visible) timer = setTimeout(() => { auto--; go([1, ...draw16()], 1300, () => next(700)); }, wait); };
  const wall = t => { view = t; const cols = same.length === 56 ? 14 : 7; digitWall($('same'), same, cols, t); };
  const start = (g, first) => {
    S = makeSheet(g); const d = START.findIndex(a => a > g) - 1; $('count').textContent = `${Math.round(M.mix[g] * 20000)} handwritten ${d}s`;
    paintSheet(flat, S, rest); same = list($('same').clientWidth < 560 ? 35 : 56, () => chance(g)); wall(view);
    if (first || calm) { now = first ? opening : [1, ...draw16()]; paint(); next(900); } else { now = rest; paint(); auto = 2; go([1, ...draw16()], 1300, () => next(900)); }
  };
  $('another').addEventListener('click', () => { const d = START.findIndex(a => a > S.g) - 1; let g; do g = pick(); while (START.findIndex(a => a > g) - 1 === d); start(g); });
  const where = e => { const b = bent.getBoundingClientRect(); return [(e.clientY - b.top) / b.height * SPAN - SHIFT, (e.clientX - b.left) / b.width * SPAN - SHIFT]; };
  bent.addEventListener('pointerdown', e => {
    if (e.button) return; auto = 0; clearTimeout(timer); cancelAnimationFrame(frame); const [y, x] = where(e); let best = 0, d = 1e9;
    for (let i = 0; i < S.N; i++) { const q = (X[2 * i] - y) ** 2 + (X[2 * i + 1] - x) ** 2; if (q < d) { d = q; best = i; } }
    held = { i: best, y, x, from: now[0] ? now.slice() : [1, ...zero] }; bent.setPointerCapture(e.pointerId); bent.classList.add('held');
  });
  bent.addEventListener('pointermove', e => { if (!held) return; const [y, x] = where(e); now = pull(S, held.i, held.from, y - held.y, x - held.x); paint(); });
  for (const name of ['pointerup', 'pointercancel']) bent.addEventListener(name, () => { held = null; bent.classList.remove('held'); });
  start(235, true); onView(bent, seen => { visible = seen; next(500); });
  onResize(flat, () => { paintSheet(flat, S, rest); paint(); }); onResize($('same'), () => { const n = $('same').clientWidth < 560 ? 35 : 56; if (same.length !== n) same = list(n, () => chance(S.g)); wall(view); });
  slider($('change'), $('same'), wall);
  const ten = list(30, k => chance(pick(k % 10))); onResize($('ten'), () => digitWall($('ten'), ten, 10));
};

/* ---------- Color images: three averages, eight new images from each ---------- */

const rows = J => {
  const canvas = $('rows'), K = J.map(r => ({ a: bytes(r.average), m: new Int8Array(bytes(r.move).buffer), x: bytes(r.image) })), s = document.createElement('canvas'); let t = 1;
  const look = (a, y, x, c) => { y = clip(y, 0, 31); x = clip(x, 0, 31); const i = Math.min(30, y | 0), j = Math.min(30, x | 0), u = y - i, v = x - j, o = 3 * (i * 32 + j) + c; return (a[o] * (1 - v) + a[o + 3] * v) * (1 - u) + (a[o + 96] * (1 - v) + a[o + 99] * v) * u; };
  const paint = v => {
    t = v; const cols = canvas.clientWidth < 560 ? 5 : 8, gap = 2.5, w = canvas.clientWidth, tile = (w - gap * (cols - 1)) / cols, g = size(canvas, (3 * tile + 2 * gap) / w), d = canvas.width / w; s.width = 32 * cols; s.height = 96;
    const h = s.getContext('2d'), im = h.createImageData(s.width, 96);
    K.forEach(({ a, m, x }, r) => { for (let n = 0; n < cols; n++) for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) {
      const o = i * 32 + j, my = m[(2 * n) * 1024 + o] / 8, mx = m[(2 * n + 1) * 1024 + o] / 8, p = 4 * ((r * 32 + i) * s.width + n * 32 + j);
      for (let c = 0; c < 3; c++) im.data[p + c] = look(a, i + my * t, j + mx * t, c) + t * (x[3 * (n * 1024 + o) + c] - look(a, i + my, j + mx, c)); im.data[p + 3] = 255;
    } });
    h.putImageData(im, 0, 0);
    for (let r = 0; r < 3; r++) for (let n = 0; n < cols; n++) g.drawImage(s, n * 32, r * 32, 32, 32, n * (tile + gap) * d, r * (tile + gap) * d, tile * d, tile * d);
  };
  onResize(canvas, () => paint(t)); slider($('change2'), canvas, paint);
};

/* ---------- Charts ---------- */

// The names of the steps stand right at the drops of the line. Each name belongs to one dot.
const search = J => {
  const svg = $('search'), NS = 'http://www.w3.org/2000/svg';
  const draw = () => {
    const W = svg.clientWidth, small = W < 560, H = W < 340 || !small ? 500 : 450, font = small ? 17 : 19, left = small ? 30 : 34, top = font * 2.2, bottom = H - 42; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren();
    const add = (tag, a, text) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text !== undefined) e.textContent = text; svg.append(e); return e; };
    const words = (t, px, py, anchor = 'start', weight = 400) => add('text', { x: px, y: py, 'text-anchor': anchor, 'font-size': font, 'font-weight': weight, fill: '#111', stroke: '#fff', 'stroke-width': 6, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, t);
    const probe = words('Better groups', 0, 0), room = probe.getComputedTextLength(); probe.remove();
    const right = left + 8 + (W - room - 10 - left - 8) * 18 / 16.74, x = h => left + 8 + h / 18 * (right - left - 8), y = f => bottom - Math.log(f / 15) / Math.log(50 / 15) * (bottom - top);
    for (const f of [15, 20, 30, 50]) { add('line', { x1: left, x2: right, y1: y(f), y2: y(f), stroke: '#e4e4e4' }); words(f, left - 8, y(f) + font * .34, 'end'); }
    words('FID', 0, font); for (const h of [0, 6, 12]) words(h, x(h), H - 10, 'middle'); words('18 hours', right, H - 10, 'middle');
    add('line', { x1: left, x2: right, y1: y(19.4), y2: y(19.4), stroke: '#111', 'stroke-width': 1.5, 'stroke-dasharray': '6 5' }); (W < 340 ? ['DDPM,', '100 steps'] : ['DDPM, 100 steps']).forEach((t, i) => words(t, x(.2), y(19.4) + font * 1.3 * (i + 1)));
    const last = J.first.at(-1), [h, start] = J.final[0], gray = '#8c8c8c', black = '#111', side = 9;
    // name, hour, FID after the step, height of the text on the FID scale
    const steps = [['First averages', .39, 50, 50], ['Sharper averages', .99, 29.6, 35.5], ['Shapes that fit the class', 1.78, 26.9, 28], ['Colors that fit the image', 3.35, 24.6, 25.6], ['Best programs merged', 7.12, 21.6, 23.4]];
    for (const [t, a, , at] of steps) words(t, x(a) + side + (a < .5 ? 6 : 0), y(at) + font * .34);
    if (small) { words('16.3 with', x(last[0]) - side, y(16.3) + font * .2, 'end'); words('hidden copies', x(last[0]) - side, y(16.3) + font * 1.35, 'end'); } else { words('16.3 with hidden copies', x(last[0]) - side, y(16.3) + font * 1.05, 'end'); words('Larger program', x(11.99) - 2, y(19.4) + font * 1.3, 'end'); } words('New rule', x(h) - 2, y(start) - font * .62); words('Better groups', x(16.74) + side, y(18.2) - font * .3); words('17.4', right + side, y(17.4) + font * .45, 'start', 700);
    const stairs = P => P.map(([a, f], i) => (i ? `H${x(a)}V${y(f)}` : `M${x(a)} ${y(f)}`)).join('');
    for (const [P, c] of [[J.first, gray], [J.final, black]]) add('path', { d: stairs(P), fill: 'none', stroke: c, 'stroke-width': 3, 'stroke-linejoin': 'round' });
    for (const [a, f, c] of [...steps.map(s => [s[1], s[2], gray]), ...(small ? [] : [[11.99, 19.23, gray]]), [last[0], last[1], gray], [h, start, black], [16.74, 18.2, black], [18, 17.4, black]]) add('circle', { cx: x(a), cy: y(f), r: 5.5, fill: c, stroke: '#fff', 'stroke-width': 2 });
  };
  onResize(svg, draw); document.fonts?.ready.then(draw);
};

const bars = $('bars');
for (const [name, fid, ours] of [['Real images', 10.2], ['EDM, 18 steps', 10.8], ['ADM, 100 steps', 12.3], ['DDPM with DDIM, 100 steps', 14.5], ['Ours, one pass', 17.2, 1], ['DDPM, 100 steps', 19.1], ['NCSN, 1,000 steps', 34.5]]) {
  const row = document.createElement('div'), a = document.createElement('span'), b = document.createElement('b'), i = document.createElement('i'); if (ours) row.className = 'ours';
  a.textContent = name; i.style.width = `calc((100% - 60px) * ${fid / 34.5})`; b.append(i, fid.toFixed(1)); row.append(a, b); bars.append(row);
}

// Copy the citation. Some pages do not allow the clipboard: then the text is selected, so the reader can copy it.
$('copy').onclick = async () => {
  const text = $('bibtex'), button = $('copy'); let done = false;
  try { await navigator.clipboard.writeText(text.textContent); done = true; } catch { getSelection().selectAllChildren(text); done = document.execCommand('copy'); if (done) getSelection().removeAllRanges(); }
  button.textContent = done ? 'Copied' : 'Selected'; setTimeout(() => { button.textContent = 'Copy'; }, 2000);
};

load('data/digits.json').then(j => { M = { b: new Int8Array(bytes(j.b).buffer), atlas: new Int8Array(bytes(j.atlas).buffer), scale: new Float32Array(bytes(j.scale).buffer), mix: new Float32Array(bytes(j.mix).buffer) }; digits(); });
load('data/rows.json').then(rows);
load('data/search.json').then(search);
}
