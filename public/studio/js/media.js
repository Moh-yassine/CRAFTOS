// Lecture rapide des vidéos (WebCodecs), détection des plans et suivi de mouvement, sans serveur.
let lib; const load = () => lib ||= import('./demux.mjs');
export async function open(m) {
  if (m.sink !== undefined) return m.sink; m.sink = null;
  try { if (!('VideoDecoder' in self) || !m.blob) return null; const { Input, BlobSource, ALL_FORMATS, VideoSampleSink } = await load(), i = new Input({ source: new BlobSource(m.blob), formats: ALL_FORMATS }), tr = await i.getPrimaryVideoTrack(); if (tr && await tr.canDecode()) { m.sink = new VideoSampleSink(tr); m.t0 = Math.max(0, await tr.getFirstTimestamp()); } } catch (e) { console.info('Décodage rapide indisponible', e.message); }
  return m.sink;
}
// Donne l'image exacte de chaque instant demandé, dans l'ordre, sans jamais déplacer la tête de lecture du lecteur vidéo.
export class Reader {
  constructor(m, times) { this.m = m; this.it = m.sink.samplesAtTimestamps(times.map(x => x + m.t0)); this.key = -1; }
  async next() { const r = await this.it.next(), s = r.value; if (!s) return !!this.src; if (s.timestamp !== this.key) { this.free(); this.key = s.timestamp; if (s.rotation) { const c = this.cv ||= new OffscreenCanvas(this.m.w, this.m.h); s.draw(c.getContext('2d'), 0, 0, c.width, c.height); this.src = c; } else this.src = this.vf = s.toVideoFrame(); } s.close(); return true; }
  free() { this.vf?.close(); this.vf = null; this.src = null; }
  async end() { this.free(); try { await this.it.return(); } catch {} }
}
// Parcourt les images entre a et b en petite taille grise ou couleur.
async function scan(m, a, b, w, cb, stop) {
  const h = Math.round(w * m.h / m.w), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }), get = T => cb(x.getImageData(0, 0, w, h).data, T, w, h);
  if (await open(m)) { for await (const s of m.sink.samples(a + m.t0, b + m.t0)) { s.draw(x, 0, 0, w, h); const T = s.timestamp - m.t0; s.close(); get(T); if (stop?.()) return; } return; }
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = m.url; await new Promise((r, j) => { v.onloadeddata = r; v.onerror = j; });
  for (let T = a; T < b && !stop?.(); T += 1 / 30) { await new Promise(r => { v.onseeked = r; v.currentTime = T; }); x.drawImage(v, 0, 0, w, h); get(T); }
}
/* ---------- changements de plan ---------- */
export async function cuts(m, onP) {
  const D = []; let prev = null;
  await scan(m, 0, m.dur, 64, (d, T) => { const H = new Float32Array(216), n = d.length / 4; for (let i = 0; i < d.length; i += 4) H[(d[i] / 43 | 0) * 36 + (d[i + 1] / 43 | 0) * 6 + (d[i + 2] / 43 | 0)] += 1 / n; let px = 0; if (prev) { for (let i = 0; i < d.length; i += 4) px += Math.abs(d[i + 1] - prev.d[i + 1]); let s = 0; for (let i = 0; i < 216; i++) s += Math.abs(H[i] - prev.H[i]); D.push([T, s / 2, px / n / 255]); } prev = { H, d }; onP?.(T / m.dur); });
  const out = []; D.forEach(([T, s, p], i) => { const near = D.slice(Math.max(0, i - 8), i + 9).filter((_, k) => k !== Math.min(i, 8)).map(q => q[1]).sort((a, b) => a - b), med = near[near.length >> 1] || 0; if (s > .32 && p > .06 && s > med * 3 + .1 && T - (out.at(-1) ?? 0) > .25) out.push(T); }); return out;
}
/* ---------- suivi d'un point : flot optique pyramidal de Lucas-Kanade ---------- */
const half = I => { const w = I.w >> 1, h = I.h >> 1, d = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * 2 * I.w + x * 2; d[y * w + x] = (I.d[i] + I.d[i + 1] + I.d[i + I.w] + I.d[i + I.w + 1]) / 4; } return { d, w, h }; };
const pyr = I => { const o = [I]; while (o.length < 4 && o.at(-1).w > 50) o.push(half(o.at(-1))); return o; };
const smp = (I, x, y) => { x = Math.max(0, Math.min(I.w - 1.001, x)); y = Math.max(0, Math.min(I.h - 1.001, y)); const X = x | 0, Y = y | 0, a = x - X, b = y - Y, i = Y * I.w + X, d = I.d; return (d[i] * (1 - a) + d[i + 1] * a) * (1 - b) + (d[i + I.w] * (1 - a) + d[i + I.w + 1] * a) * b; };
function lk(A, B, x, y) {
  let gx = 0, gy = 0; const R = 5, n = (2 * R + 1) ** 2, ix = new Float32Array(n), iy = new Float32Array(n), v = new Float32Array(n);
  for (let l = A.length - 1; l >= 0; l--) { const k = 1 / (1 << l), X = x * k, Y = y * k, I = A[l], J = B[l]; let a = 0, b = 0, c = 0, q = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, q++) { v[q] = smp(I, X + i, Y + j); const p = ix[q] = (smp(I, X + i + 1, Y + j) - smp(I, X + i - 1, Y + j)) / 2, r = iy[q] = (smp(I, X + i, Y + j + 1) - smp(I, X + i, Y + j - 1)) / 2; a += p * p; b += p * r; c += r * r; }
    const D = a * c - b * b; if (D < 1) { if (!l) return null; gx *= 2; gy *= 2; continue; }
    for (let it = 0; it < 12; it++) { let e = 0, f = 0; q = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, q++) { const z = v[q] - smp(J, X + gx + i, Y + gy + j); e += z * ix[q]; f += z * iy[q]; } const dx = (c * e - b * f) / D, dy = (a * f - b * e) / D; gx += dx; gy += dy; if (dx * dx + dy * dy < 4e-4) break; } if (l) { gx *= 2; gy *= 2; } }
  return [x + gx, y + gy];
}
function seeds(I, cx, cy, r) { const c = []; for (let y = Math.max(3, cy - r | 0); y < Math.min(I.h - 3, cy + r); y += 2) for (let x = Math.max(3, cx - r | 0); x < Math.min(I.w - 3, cx + r); x += 2) { let a = 0, b = 0, d = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const p = smp(I, x + i + 1, y + j) - smp(I, x + i - 1, y + j), q = smp(I, x + i, y + j + 1) - smp(I, x + i, y + j - 1); a += p * p; b += p * q; d += q * q; } c.push([(a + d) / 2 - Math.sqrt(((a - d) / 2) ** 2 + b * b), x, y]); }
  c.sort((p, q) => q[0] - p[0]); const o = []; for (const [s, x, y] of c) { if (s < 60 || o.length > 35) break; if (o.every(p => Math.hypot(p[0] - x, p[1] - y) > 4)) o.push([x, y]); } return o; }
const med = a => { a = [...a].sort((x, y) => x - y); return a[a.length >> 1]; };
function run(F, x, y, r0) {
  const out = [[x, y, 1, 0]]; let s = 1, ro = 0, P = seeds(F[0][0], x, y, r0), lost = 0;
  let avg = 0; for (let i = 1; i < F.length; i++) { const A = F[i - 1], B = F[i], ok = [], a = A.at(-1).d, b0 = B.at(-1).d; let df = 0; for (let j = 0; j < a.length; j++) df += Math.abs(a[j] - b0[j]) / a.length; if (df > 9 && df > avg * 4 + 3) break; avg = avg * .8 + df * .2; // changement de plan : on s'arrête là
    for (const p of P) { const q = lk(A, B, ...p); if (!q) continue; const b = lk(B, A, ...q); if (b && Math.hypot(b[0] - p[0], b[1] - p[1]) < 1) ok.push([p, q]); }
    if (ok.length > 2) { const dx = med(ok.map(([p, q]) => q[0] - p[0])), dy = med(ok.map(([p, q]) => q[1] - p[1])), g = ok.filter(([p, q]) => Math.hypot(q[0] - p[0] - dx, q[1] - p[1] - dy) < 3 + r0 * .08), mx = [0, 1].map(k => g.reduce((z, e) => z + e[0][k], 0) / g.length), mq = [0, 1].map(k => g.reduce((z, e) => z + e[1][k], 0) / g.length); let ds = 1, dr = 0;
      if (g.length > 5) { let a = 0, b = 0, n = 0; for (const [p, q] of g) { const px = p[0] - mx[0], py = p[1] - mx[1], qx = q[0] - mq[0], qy = q[1] - mq[1]; a += px * qx + py * qy; b += px * qy - py * qx; n += px * px + py * py; } ds = Math.max(.9, Math.min(1.1, Math.hypot(a, b) / n)); dr = Math.atan2(b, a); if (Math.abs(dr) > .2) dr = 0; }
      const ux = x - mx[0], uy = y - mx[1], co = Math.cos(dr) * ds, si = Math.sin(dr) * ds; x = mq[0] + ux * co - uy * si; y = mq[1] + ux * si + uy * co; s = Math.max(.2, Math.min(5, s * ds)); ro += dr; P = g.map(e => e[1]); lost = 0; } else lost++;
    if (lost > 6 || x < -r0 || y < -r0 || x > F[0][0].w + r0 || y > F[0][0].h + r0) break; if (P.length < 14 || i % 20 === 0) { const n = seeds(B[0], x, y, r0 * s); if (n.length > 5) P = n; } out.push([x, y, s, ro]); }
  return out;
}
// x, y entre 0 et 1 dans l'image. Renvoie [[temps, x, y, taille, rotation], …] en temps source.
export async function track(m, a, b, at, x, y, onP) {
  const F = [], T = []; b = Math.min(b, a + 30); let W, H; await scan(m, a, b, 400, (d, tt, w, h) => { W = w; H = h; const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114; F.push(pyr({ d: g, w, h })); T.push(tt); onP?.((tt - a) / (b - a)); });
  if (!F.length) throw new Error('aucune image lue'); let k = 0; T.forEach((q, i) => { if (q <= at + .001) k = i; }); const r = W * .055, f = run(F.slice(k), x * W, y * H, r), z = run(F.slice(0, k + 1).reverse(), x * W, y * H, r), R = [...z.slice(1).reverse(), ...f], s0 = k - z.length + 1;
  const n = (v, p) => +v.toFixed(p); return { pts: R.map((q, i) => [n(T[s0 + i], 3), n(q[0] / W, 4), n(q[1] / H, 4), n(q[2], 3), n(q[3], 4)]), full: R.length >= F.length - 1 };
}
export function at(P, T) { if (T <= P[0][0]) return P[0]; if (T >= P.at(-1)[0]) return P.at(-1); let a = 0, b = P.length - 1; while (b - a > 1) { const k = a + b >> 1; P[k][0] <= T ? a = k : b = k; } const u = (T - P[a][0]) / (P[b][0] - P[a][0] || 1); return P[a].map((v, i) => v + (P[b][i] - v) * u); }
