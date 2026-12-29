import { Engine } from './engine.js'; import { FX, ADJ, LOOKS } from './fx.js';
import { exportVideo } from './export.js'; import { SOUNDS, synth, decode, beats, peaks } from './sound.js';
const $ = s => document.querySelector(s), FPS = 30, uid = () => Math.random().toString(36).slice(2, 9), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const I = Object.fromEntries(Object.entries({ undo:'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo:'m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', play:'M7 4v16l13-8z', pause:'M8 4v16M16 4v16', cut:'M6 3v0a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6M20 4 8.5 16M14 14l6 6M8.5 8 12 11.5', dup:'M9 9h12v12H9zM5 15H3V3h12v2', del:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', media:'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5', fx:'M13 2 4 14h7l-1 8 9-12h-7z', text:'M5 5h14M12 5v15', cube:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10', look:'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18', son:'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0', ai:'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 17v4M17 19h4', search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5', eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', tools:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', back:'M15 5l-7 7 7 7', adj:'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', plus:'M12 5v14M5 12h14' }).map(([k, d]) => [k, `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`]));
const LANES = [['Effets','fx'],['Effets 2','fx'],['Titres','top'],['3D','top'],['Vidéo 2','vis'],['Vidéo 1','vis'],['Son','snd'],['Son 2','snd']];
const kindOf = c => c.type === 'fx' ? 'fx' : c.type === 'audio' ? 'snd' : c.type === 'text' || c.type === 'sprite' ? 'top' : 'vis';
const fits = (c, l) => LANES[l][1] === kindOf(c) || (c.type === 'sprite' && LANES[l][1] === 'vis'); // un élément 3D peut aussi passer sous les titres
const SPR = { boom:{name:'Explosion',n:24,cols:6,dur:1.2,size:1.25,blend:'normal'}, debris:{name:'Débris de lave',n:24,cols:6,dur:1.3,size:1.7}, star:{name:'Étoile chrome',n:20,cols:5,loop:1.8,dur:3,size:.6}, diamond:{name:'Diamant',n:20,cols:5,loop:2.2,dur:3,size:.6}, ball:{name:'Boule de lave',n:20,cols:5,loop:3.2,dur:3,size:.7} };
const STYLES = [['chrome','Chrome'],['lave','Lave'],['emeraude','Émeraude'],['jaune','Jaune 3D'],['plat','Plein'],['contour','Contour'],['sous','Sous-titre']];
const ANIMS = [['slam','Impact'],['lettres','Lettre par lettre'],['pulse','Pulsation'],['flicker','Néon'],['none','Aucune']];

let pid = uid(), pname = 'Volcan', fresh = null, demoFrame = null;
let S = { w:1920, h:1080, clips:[], demo:false, off:[] }, sel = null, t = 0, playing = false, pps = 150, tab = 'fx', tool = null, exporting = false, thumbs = {}, dirty = true;
const M = new Map(), RT = new Map(); let G, eng, seg = null, segState = 0;
const say = (m, ms = 3200) => { const e = $('#msg'); e.textContent = m; e.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => e.classList.remove('on'), ms); };
const total = () => Math.max(.1, ...S.clips.map(c => c.start + c.dur)), get = id => S.clips.find(c => c.id === id), cur = () => get(sel);

/* ---------- stockage local ---------- */
const idb = new Promise(r => { try { const q = indexedDB.open('craftos', 1); q.onupgradeneeded = () => { q.result.createObjectStore('media'); q.result.createObjectStore('proj'); }; q.onsuccess = () => r(q.result); q.onerror = () => r(null); } catch { r(null); } });
const tx = async (st, mode, fn) => { const d = await idb; if (!d) return; return new Promise(r => { try { const q = fn(d.transaction(st, mode).objectStore(st)); q.onsuccess = () => r(q.result); q.onerror = () => r(); } catch { r(); } }); };
let hist = [], hi = -1, saveT;
function commit() { const j = JSON.stringify(S); if (hist[hi] === j) return; hist = hist.slice(0, hi + 1); hist.push(j); if (hist.length > 120) hist.shift(); hi = hist.length - 1; after(); }
function after() { $('#undo').disabled = hi <= 0; $('#redo').disabled = hi >= hist.length - 1; clearTimeout(saveT); saveT = setTimeout(saveProj, 500); }
function saveProj() { if (exporting) return; let thumb = ''; try { thumb = shrink($('#cv')); } catch {} tx('proj', 'readwrite', s => { s.put(pid, 'last'); return s.put({ id:pid, name:pname, thumb, at:Date.now(), json:JSON.stringify(S) }, 'p:' + pid); }); }
function travel(d) { if (!hist[hi + d]) return; hi += d; S = JSON.parse(hist[hi]); if (!get(sel)) sel = null; setSize(); after(); ui(); }

/* ---------- médias ---------- */
const once = (e, ok, ms = 8000) => new Promise((r, j) => { const T = setTimeout(() => j(new Error('délai dépassé')), ms); e.addEventListener(ok, () => { clearTimeout(T); r(); }, { once: true }); e.addEventListener('error', () => { clearTimeout(T); j(new Error('format non lu')); }, { once: true }); });
async function loadMedia({ id = uid(), name, blob, url }) {
  const m = { id, name, blob, url: url || URL.createObjectURL(blob) }, ty = blob?.type || 'video/mp4', ext = name.split('.').pop().toLowerCase();
  if (ty.startsWith('image/')) { m.kind = 'image'; const b = await createImageBitmap(blob, { imageOrientation: 'from-image' }), k = Math.min(1, 4096 / Math.max(b.width, b.height)); m.cv = new OffscreenCanvas(Math.round(b.width * k), Math.round(b.height * k)); m.cv.getContext('2d', { willReadFrequently: true }).drawImage(b, 0, 0, m.cv.width, m.cv.height); m.w = m.cv.width; m.h = m.cv.height; m.tex = eng.tex(); eng.upload(m.tex, m.cv); m.thumb = shrink(m.cv); }
  else if (ty.startsWith('audio/') || ['mp3','wav','m4a','ogg','flac','aac'].includes(ext)) { m.kind = 'audio'; const b = await decode(blob); m.dur = b.duration; m.peaks = peaks(b); m.beats = beats(b); }
  else { m.kind = 'video'; const v = vid(m.url); await once(v, 'loadeddata', 20000); m.w = v.videoWidth; m.h = v.videoHeight; m.dur = isFinite(v.duration) ? v.duration : 5; if (!m.w) throw new Error('codec vidéo non lu par ce navigateur'); const s = once(v, 'seeked'); v.currentTime = Math.min(.1, m.dur / 2); await s.catch(() => {}); m.thumb = shrink(v, m.w, m.h); m.strip = await film(v, m).catch(() => null); }
  M.set(id, m); return m;
}
async function film(v, m) { const n = 12, h = 48, w = Math.round(h * m.w / m.h), c = document.createElement('canvas'); c.width = w * n; c.height = h; const x = c.getContext('2d'); for (let i = 0; i < n; i++) { const s = once(v, 'seeked', 1500); v.currentTime = (i + .5) / n * m.dur; await s; x.drawImage(v, i * w, 0, w, h); } return c.toDataURL('image/jpeg', .7); }
const vid = u => { const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = u; return v; };
function shrink(src, w = src.width, h = src.height) { const c = document.createElement('canvas'), k = 220 / Math.max(w, h); c.width = w * k; c.height = h * k; c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .8); }
async function importFiles(files, at) {
  let first = true;
  for (const f of files) try {
    say(`Import de ${f.name}…`, 30000); const m = await loadMedia({ name: f.name, blob: f }); tx('media', 'readwrite', s => s.put({ id: m.id, name: m.name, blob: f }, m.id));
    if (S.demo && first && m.kind !== 'audio') { S.clips = []; S.demo = false; t = 0; sel = null; pid = uid(); pname = m.name.replace(/\.[^.]+$/, "").slice(0, 40); $("#pname").value = pname; const r = m.w / m.h; [S.w, S.h] = r > 1.2 ? [1920,1080] : r < .7 ? [1080,1920] : r < .95 ? [1080,1350] : [1080,1080]; setSize(); }
    const was = first && S.clips.length === 0; first = false; addMedia(m, at); if (was) zoomAll(true); say(`${m.name} ajouté`);
  } catch (e) { console.error(e); say(`Impossible de lire ${f.name} : ${e.message}`, 6000); }
}
function addMedia(m, at = null) {
  if (m.kind === 'audio') return add({ type:'audio', media:m.id, name:m.name, dur:m.dur, in:0, speed:1, vol:1 }, at ?? 0);
  const main = S.clips.filter(c => c.lane === 5); add({ type:m.kind, media:m.id, name:m.name, dur:m.kind === 'image' ? 4 : m.dur, in:0, speed:1, vol:1, ...VIS(), lane:5 }, at ?? Math.max(0, ...main.map(c => c.start + c.dur)));
}
const VIS = () => ({ x:0, y:0, scale:1, rot:0, op:1, blend:'normal', adj:{}, move:'none', fi:0, fo:0, cut:'', clones:0, heals:[] });
const busy = (l, a, b, not) => S.clips.some(c => c.lane === l && c.id !== not && c.start < b - .001 && c.start + c.dur > a + .001);
function add(c, at = t) {
  c.id = uid(); c.start = Math.max(0, at); const ok = LANES.map((l, i) => i).filter(i => LANES[i][1] === kindOf(c)), pref = c.lane ?? (c.type === 'sprite' ? 3 : ok[0]);
  c.lane = [pref, ...ok].find(l => !busy(l, c.start, c.start + c.dur)) ?? pref; S.clips.push(c); sel = c.id; fresh = c.id; commit(); if (t < c.start || t > c.start + c.dur) t = c.start; ui(); return c;
}
const addFx = (id, at) => { const f = FX.find(f => f.id === id); return add({ type:'fx', fx:id, name:f.name, dur:f.dur, amt:1 }, at); };
const addSprite = (id, at) => add({ type:'sprite', sprite:id, name:SPR[id].name, dur:SPR[id].dur, ...VIS(), blend:SPR[id].blend || 'normal' }, at);
function addText(style, text = 'TON TITRE', at) { const c = { type:'text', text, style, anim: style === 'sous' ? 'none' : 'slam', color:'#ffffff', name:text, dur:2.5, ...VIS() }; if (style === 'sous') c.y = S.h * .38; const d = textCanvas(c, 1); c.scale = Math.min(1, S.w * .88 / (d.width * unit(c))); return add(c, at); }

/* ---------- texte 3D ---------- */
const is3d = s => ['chrome','lave','jaune','emeraude'].includes(s), lh = c => is3d(c.style) ? 205 : 180;
const unit = c => (c.style === 'sous' ? .075 : .24) * Math.min(S.w, S.h) / 158;
function textCanvas(c, u, sec = 9) {
  const r = rt(c), lines = (c.text || ' ').split('\n').map(l => is3d(c.style) ? l.toUpperCase() : l), cv = r.cv ||= document.createElement('canvas'), x = cv.getContext('2d'), K = 256 / G.scale;
  const F = c.style === 'sous' ? '600 130px Onest,sans-serif' : '158px "Dela Gothic One",Impact,sans-serif'; x.font = F;
  const adv = ch => is3d(c.style) ? (ch === ' ' ? 70 : (G.w[ch] ?? .3) * K + 9) : x.measureText(ch).width, W = lines.map(l => [...l].reduce((s, ch) => s + adv(ch), 0));
  const w = Math.ceil(Math.max(60, ...W)) + 80, h = lines.length * lh(c) + 70; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } else x.clearRect(0, 0, w, h);
  x.font = F; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; let n = 0; const len = [...c.text].length;
  lines.forEach((l, li) => { let px = (w - W[li]) / 2; for (const ch of l) { const a = adv(ch); let k = 1, dy = 0, al = 1;
    if (c.anim === 'lettres') { const q = clamp((sec - n * Math.min(.07, .9 / len)) / .22, 0, 1); k = q < 1 ? 1 + (1 - q) ** 2 * 1.4 : 1; al = q; dy = -60 * (1 - q) ** 2; }
    if (c.anim === 'flicker') al = sec < .9 && Math.sin(n * 91 + Math.floor(sec * 22) * 47) > sec * 2 - .6 ? .08 : 1;
    x.save(); x.globalAlpha = al; x.translate(px + a / 2, 35 + li * lh(c) + 100 + dy); x.scale(k, k);
    if (is3d(c.style)) { const i = G.chars.indexOf(ch); if (i >= 0) x.drawImage(G.img[c.style], i % 10 * 256, (i / 10 | 0) * 256, 256, 256, -128, -128, 256, 256); }
    else { const o = -a / 2, b = 62; if (c.style === 'sous') { x.strokeStyle = '#000'; x.lineWidth = 26; x.strokeText(ch, o, b); } if (c.style === 'contour') { x.strokeStyle = c.color; x.lineWidth = 9; x.strokeText(ch, o, b); } else { x.fillStyle = c.color; x.fillText(ch, o, b); } }
    x.restore(); px += a; n++; } }); return cv;
}

/* ---------- détourage du sujet ---------- */
async function loadSeg() {
  if (segState) return; segState = 1; say('Chargement du détourage (10 Mo, une seule fois)…', 60000);
  try { const B = new URL('../vision/', import.meta.url).href, { ImageSegmenter } = await import(B + 'vision_bundle.mjs'), model = new Uint8Array(await (await fetch(B + 'selfie.tflite')).arrayBuffer());
    seg = await ImageSegmenter.createFromOptions({ wasmLoaderPath: B + 'vision_wasm_internal.js', wasmBinaryPath: B + 'vision_wasm_internal.wasm' }, { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true });
    segState = 2; say('Détourage prêt'); } catch (e) { console.error(e); segState = 3; say('Le détourage ne se charge pas dans ce navigateur.', 6000); }
  draw();
}
const segCv = new OffscreenCanvas(384, 384);
function maskFor(c, src, key) {
  if (segState < 2) loadSeg(); if (!seg) return null; const r = rt(c); if (r.mkey === key) return r.mask;
  segCv.getContext('2d').drawImage(src, 0, 0, 384, 384); const out = seg.segment(segCv), m = out.confidenceMasks.at(-1), f = m.getAsFloat32Array(), b = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) b[i] = f[i] * 255;
  r.mask ||= eng.tex(); eng.uploadMask(r.mask, b, m.width, m.height); out.close?.(); r.mkey = key; return r.mask;
}

/* ---------- rendu ---------- */
const rt = c => { let r = RT.get(c.id); if (!r) RT.set(c.id, r = {}); return r; };
const on = (c, T) => T >= c.start - 1e-4 && T < c.start + c.dur - 1e-4;
const srcTime = (c, T) => { const x = clamp(T - c.start, 0, c.dur), u = x / c.dur, m = M.get(c.media); return clamp(c.in + c.speed * (x + (c.ramp ? c.dur * .85 * Math.sin(u * 6.2832) / 6.2832 : 0)), 0, (m?.dur ?? 1e9) - .02); };
const rate = (c, T) => clamp(c.speed * (1 + (c.ramp ? .85 * Math.cos((T - c.start) / c.dur * 6.2832) : 0)), .07, 8);
function videoOf(c) { const r = rt(c), m = M.get(c.media); if (!r.v && m) { r.v = m.kind === 'video' ? vid(m.url) : new Audio(m.url); if (m.kind === 'video') { r.v.addEventListener('seeked', draw); r.v.addEventListener('loadeddata', draw); } } return r.v; }
function healed(c, m) {
  if (!c.heals?.length) return m; const r = rt(c), j = JSON.stringify(c.heals); if (r.hj === j) return r.h; r.h ||= { tex: eng.tex(), cv: new OffscreenCanvas(m.w, m.h), w: m.w, h: m.h };
  const x = r.h.cv.getContext('2d', { willReadFrequently: true }); x.drawImage(m.cv, 0, 0); for (const h of c.heals) patch(x, h, m); eng.upload(r.h.tex, r.h.cv); r.hj = j; r.mkey = null; return r.h;
}
const ring = (x, cx, cy, r) => { const o = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832, d = x.getImageData(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1).data; o.push(d[0], d[1], d[2]); } return o; };
function findSource(x, cx, cy, r, m) { const base = ring(x, cx, cy, r * 1.15); let best = 1e18, o = [r * 2.4, 0]; for (const k of [2.3, 3.1, 4.2]) for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832, dx = Math.cos(a) * r * k, dy = Math.sin(a) * r * k, X = cx + dx, Y = cy + dy; if (X < r * 1.2 || Y < r * 1.2 || X > m.w - r * 1.2 || Y > m.h - r * 1.2) continue; let s = 0; ring(x, X, Y, r * 1.15).forEach((v, i) => s += (v - base[i]) ** 2); ring(x, X, Y, r * .5).forEach((v, i) => s += .5 * (v - base[i]) ** 2); if (s < best) { best = s; o = [dx, dy]; } } return o; }
function patch(x, h, m) { const r = Math.max(2, h.r * m.w), cx = h.x * m.w, cy = h.y * m.h, R = Math.ceil(r * 1.1), n = R * 2, X = Math.round(cx - R), Y = Math.round(cy - R), d = x.getImageData(X, Y, n, n), s = x.getImageData(Math.round(X + h.dx * m.w), Math.round(Y + h.dy * m.h), n, n); const a = ring(x, cx, cy, r * 1.1), b = ring(x, cx + h.dx * m.w, cy + h.dy * m.h, r * 1.1), df = [0,1,2].map(k => { let q = 0; for (let i = k; i < a.length; i += 3) q += a[i] - b[i]; return q / (a.length / 3); });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = Math.hypot(i - R, j - R) / r, w = clamp((1.05 - q) / .3, 0, 1), p = (j * n + i) * 4; for (let k = 0; k < 3; k++) d.data[p + k] = d.data[p + k] * (1 - w) + clamp(s.data[p + k] + df[k], 0, 255) * w; } x.putImageData(d, X, Y); }
function geom(c, T = t) {
  const x = T - c.start, u = clamp(x / c.dur, 0, 1); let bw, bh, k = c.scale, X = c.x, Y = c.y, rot = c.rot * Math.PI / 180, op = c.op;
  if (c.type === 'text') { const cv = textCanvas(c, 1, x); bw = cv.width * unit(c); bh = cv.height * unit(c); if (c.anim === 'slam') { const q = clamp(x / .16, 0, 1); k *= 1 + (1 - q) ** 2 * 3.2; op *= Math.min(1, q * 2); if (x > .16 && x < .42) { const z = (1 - (x - .16) / .26) * S.h * .012; X += Math.sin(x * 190) * z; Y += Math.cos(x * 230) * z; } k *= 1 + x * .012; } if (c.anim === 'pulse') k *= 1 + .06 * Math.max(0, Math.sin(x * 9)) ** 3; }
  else if (c.type === 'sprite') { bw = bh = S.h * SPR[c.sprite].size * Math.min(1, S.w / S.h * 1.2); }
  else { const m = M.get(c.media), f = Math.max(S.w / m.w, S.h / m.h); bw = m.w * f; bh = m.h * f; }
  if (c.move === 'in') k *= 1 + .18 * u; if (c.move === 'out') k *= 1.18 - .18 * u; if (c.move === 'left' || c.move === 'right') { k *= 1.12; X += (c.move === 'left' ? -1 : 1) * (u - .5) * S.w * .1; } if (c.move === 'float') { Y += Math.sin(x * 2.4) * S.h * .02; rot += Math.sin(x * 1.7) * .03; }
  if (c.fi) op *= clamp(x / c.fi, 0, 1); if (c.fo) op *= clamp((c.dur - x) / c.fo, 0, 1); return { cx:X, cy:Y, hw:bw * k / 2 * (c.flip ? -1 : 1), hh:bh * k / 2, rot, op };
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
function layer(c, T) {
  const d = { ...geom(c, T), blend: c.blend, adj: c.adj, seed: T % 7 }; let src, key;
  if (c.type === 'text') { const r = rt(c); d.tex = r.tex ||= eng.tex(); eng.upload(d.tex, r.cv, true); d.pre = true; }
  else if (c.type === 'sprite') { const s = SPR[c.sprite], x = T - c.start, i = s.loop ? Math.floor((x / s.loop % 1) * s.n) : Math.min(s.n - 1, Math.floor(x / c.dur * s.n)), rows = Math.ceil(s.n / s.cols); d.tex = s.tex; d.pre = true; d.uv = [i % s.cols / s.cols, (i / s.cols | 0) / rows, 1 / s.cols, 1 / rows]; }
  else { const m = M.get(c.media); if (!m) return null; if (m.kind === 'image') { const h = healed(c, m); d.tex = h.tex; src = h.cv; key = 'i' + (c.heals?.length || 0); } else { const v = videoOf(c), r = rt(c); r.tex ||= eng.tex(); if (v.readyState >= 2) { eng.upload(r.tex, v); r.has = 1; } if (!r.has) return null; d.tex = r.tex; src = v; key = v.currentTime; } d.px = [1 / m.w, 1 / m.h]; if (c.key) d.key = [...hex(c.key), c.keyTol ?? .3]; }
  d.src = src; d.mk = key; return d;
}
function render(T) {
  const act = S.clips.filter(c => on(c, T) && c.type !== 'audio' && !S.off?.includes(c.lane)).sort((a, b) => b.lane - a.lane || a.start - b.start); eng.begin([0,0,0]); let base = null, baseC = null; const dr = d => eng.draw(d, S.w, S.h), behind = act.some(c => c.behind);
  for (const c of act) {
    if (c.type === 'fx') { eng.effect(c.fx, clamp((T - c.start) / c.dur, 0, 1), T, c.amt); continue; }
    const d = layer(c, T); if (!d) continue;
    if (kindOf(c) === 'vis') { if (c.cut || c.clones || (behind && !c.cut)) d.mask = d.src.readyState === undefined || d.src.readyState >= 2 ? maskFor(c, d.src, d.mk) : rt(c).mask; base = d; baseC = c;
      if (!d.mask || !c.cut) dr(d); if (c.clones && d.mask) { for (let i = c.clones; i > 0; i--) for (const s of [-1, 1]) dr({ ...d, maskMode:1, cx:d.cx + s * i * S.w * .15, cy:d.cy + i * S.h * .015, hw:d.hw * (1 - i * .06), hh:d.hh * (1 - i * .06), op:d.op * (1 - i * .12), tint: c.cloneTint ? [1, .24, .08] : null }); dr({ ...d, maskMode:1 }); } else if (c.cut && d.mask) dr({ ...d, maskMode: c.cut === 'sujet' ? 1 : 2 }); }
    else { dr(d); if (c.behind && base?.mask) dr({ ...base, maskMode:1 }); }
  }
  eng.end();
}
let raf = 0; function draw() { dirty = true; if (!raf && !playing && !exporting) raf = requestAnimationFrame(() => { raf = 0; if (!playing && !exporting) { syncMedia(); render(t); box(); } }); }
function syncMedia() {
  for (const c of S.clips) { if (c.type !== 'video' && c.type !== 'audio') continue; const v = videoOf(c); if (!v) continue; const want = srcTime(c, t);
    if (playing && on(c, t)) { v.muted = !!c.ramp || !!S.off?.includes(c.lane); v.volume = clamp(c.vol ?? 1, 0, 1); v.playbackRate = rate(c, t); if (Math.abs(v.currentTime - want) > .18 && !v.seeking) v.currentTime = want; if (v.paused) v.play().catch(() => {}); }
    else { if (!v.paused) v.pause(); if (c.type === 'video' && on(c, t) && Math.abs(v.currentTime - want) > .016 && !v.seeking) v.currentTime = want; else if (c.type === 'video' && !on(c, t) && c.start > t && c.start - t < 1.5 && Math.abs(v.currentTime - c.in) > .05 && !v.seeking) v.currentTime = c.in; } }
}
let last = 0; function tick(now) { if (!playing) return; t += (now - last) / 1000; last = now; if (t >= total()) { t = 0; } syncMedia(); render(t); box(); clock(); requestAnimationFrame(tick); }
function toggle(p = !playing) { playing = p; $('#play').innerHTML = playing ? I.pause : I.play; $('#play').ariaLabel = playing ? 'Pause' : 'Lecture'; if (p) { if (t >= total() - .03) t = 0; last = performance.now(); requestAnimationFrame(tick); } else { syncMedia(); draw(); } }
function setSize(full) { const k = full || Math.min(1, 1280 / Math.max(S.w, S.h)); eng.size(Math.round(S.w * k / 2) * 2, Math.round(S.h * k / 2) * 2); fit(); draw(); const v = `${S.w}x${S.h}`; $('#format').value = [...$('#format').options].some(o => o.value === v) ? v : 'media'; }
function fit() { const b = $('#stage'), k = Math.min((b.clientWidth - 24) / S.w, (b.clientHeight - 24) / S.h); fit.k = k; $('#fit').style.cssText = `width:${S.w * k}px;height:${S.h * k}px`; box(); }
function box() { const c = cur(), b = $('#box'); if (!c || c.type === 'fx' || c.type === 'audio' || !on(c, t) || playing || tool) { b.hidden = true; return; } const g = geom(c), k = fit.k; b.hidden = false; const w = Math.abs(g.hw) * 2 * k, h = g.hh * 2 * k; b.style.cssText = `width:${w}px;height:${h}px;transform:translate(${g.cx * k - w / 2}px,${g.cy * k - h / 2}px) rotate(${g.rot}rad)`; }

/* ---------- scène : déplacer, redimensionner, retoucher ---------- */
const pt = e => { const r = $('#cv').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * S.w - S.w / 2, (e.clientY - r.top) / r.height * S.h - S.h / 2]; };
const local = (c, [x, y]) => { const g = geom(c), dx = x - g.cx, dy = y - g.cy, co = Math.cos(-g.rot), si = Math.sin(-g.rot); return [(dx * co - dy * si) / g.hw, (dx * si + dy * co) / g.hh]; };
$('#stage').addEventListener('pointerdown', e => {
  const h = e.target.dataset.h; if (!h && e.target.id !== 'cv') { if (e.target.id === 'stage') { sel = null; ui(); } return; } toggle(false); let p = pt(e), c = cur();
  if (tool && c) { const [u, v] = local(c, p).map(q => q / 2 + .5), m = M.get(c.media); if (tool === 'key') { const q = new OffscreenCanvas(1, 1).getContext('2d'), s = m.kind === 'image' ? m.cv : videoOf(c); q.drawImage(s, u * m.w, v * m.h, 1, 1, 0, 0, 1, 1); c.key = '#' + [...q.getImageData(0, 0, 1, 1).data].slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join(''); c.keyTol ??= .3; setTool(null); commit(); ui(); }
    else if (u > 0 && u < 1 && v > 0 && v < 1) { const x = healed(c, m).cv.getContext('2d', { willReadFrequently: true }), r = healSize * m.w, [dx, dy] = findSource(x, u * m.w, v * m.h, r, m); c.heals = [...(c.heals || []), { x:u, y:v, r:healSize, dx:dx / m.w, dy:dy / m.h }]; commit(); draw(); inspector(); } return; }
  if (!h) { const hit = S.clips.filter(c => on(c, t) && c.type !== 'fx' && c.type !== 'audio').sort((a, b) => a.lane - b.lane).find(c => local(c, p).every(q => Math.abs(q) <= 1)); if (hit?.id !== sel) { sel = hit?.id ?? null; ui(); } c = cur(); } if (!c || c.type === 'fx' || c.type === 'audio') return;
  const o = { x:c.x, y:c.y, s:c.scale, r:c.rot }, d0 = Math.hypot(p[0] - c.x, p[1] - c.y), st = $('#stage'); st.setPointerCapture(e.pointerId);
  const mv = e => { const q = pt(e); if (h === 's') c.scale = clamp(o.s * Math.hypot(q[0] - c.x, q[1] - c.y) / d0, .03, 12); else if (h === 'r') { let a = Math.atan2(q[1] - c.y, q[0] - c.x) * 57.2958 + 90; if (a > 180) a -= 360; c.rot = Math.abs(a % 45) < 3 ? Math.round(a / 45) * 45 : Math.round(a); } else { c.x = o.x + q[0] - p[0]; c.y = o.y + q[1] - p[1]; if (Math.abs(c.x) < S.w * .012) c.x = 0; if (Math.abs(c.y) < S.w * .012) c.y = 0; } draw(); };
  const up = () => { st.removeEventListener('pointermove', mv); commit(); inspector(); }; st.addEventListener('pointermove', mv); st.addEventListener('pointerup', up, { once: true });
});
$('#stage').addEventListener('wheel', e => { const c = cur(); if (!c || c.scale === undefined) return; e.preventDefault(); c.scale = clamp(c.scale * Math.exp(-e.deltaY * .0012), .03, 12); draw(); clearTimeout(saveT); clearTimeout(fit.w); fit.w = setTimeout(() => { commit(); inspector(); }, 250); }, { passive: false });
let healSize = .02; function setTool(x) { tool = x; $('#stage').classList.toggle('pick', !!x); box(); }

/* ---------- timeline ---------- */
const LX = () => innerWidth < 1000 ? 96 : 108, ft = x => `${x / 60 | 0}:${(x % 60).toFixed(1).padStart(4, '0')}`;
const clock = () => { $('#clock').textContent = ft(t); $('#tot').textContent = ft(total()); $('#head').style.transform = `translateX(${t * pps}px)`; if (playing) { const s = $('#scroll'), x = t * pps; if (x > s.scrollLeft + s.clientWidth - LX() - 40 || x < s.scrollLeft) s.scrollLeft = x - 60; } };
const COL = ['fx','fx','text','cube','media','media','son','son'];
function timeline() {
  const W = Math.max($('#scroll').clientWidth, (total() + 2) * pps + LX()); $('#tl').style.width = W + 'px';
  $('#lanes').innerHTML = LANES.map((l, i) => `<div class="lane${S.off?.includes(i) ? ' off' : ''}" data-l="${i}"><div class="lh" style="--k:var(--${COL[i]})">${l[0]}<button data-off="${i}" aria-pressed="${!!S.off?.includes(i)}" aria-label="Masquer ou couper la piste ${l[0]}" title="Masquer ou couper la piste">${I.eye}</button></div></div>`).join('');
  for (const c of S.clips) { const d = document.createElement('div'), m = M.get(c.media); d.className = `clip ${c.type}${c.id === sel ? ' on' : ''}${c.id === fresh ? ' new' : ''}`; d.dataset.id = c.id; d.tabIndex = 0; d.style.cssText = `left:${c.start * pps + LX()}px;width:${Math.max(6, c.dur * pps)}px`; d.title = c.type === 'text' ? c.text : c.name;
    if (m?.strip || (m?.kind === 'image' && m.thumb)) { d.classList.add('strip'); const u = document.createElement('u'); u.style.cssText = m.strip ? `background-image:url(${m.strip});background-size:${m.dur / c.speed * pps}px 100%;background-position:${-c.in / c.speed * pps}px 0` : `background:url(${m.thumb}) repeat-x 0 50%/auto 100%`; d.append(u); }
    const e = document.createElement('em'); e.textContent = d.title; d.append(e);
    if (m?.peaks) { const n = m.peaks.length, a = c.in / m.dur * n, b = (c.in + c.dur * c.speed) / m.dur * n; let s = ''; for (let i = Math.floor(a); i < b; i++) s += `M${i} ${1 - (m.peaks[i] || 0)}V1`; d.insertAdjacentHTML('beforeend', `<svg viewBox="${a} 0 ${Math.max(1, b - a)} 1" preserveAspectRatio="none"><path d="${s}" stroke="#04110c" stroke-width=".7"/></svg>`); }
    d.insertAdjacentHTML('beforeend', '<b data-e="l"></b><b data-e="r"></b>'); $(`.lane[data-l="${c.lane}"]`).append(d); } fresh = null;
  const r = $('#ruler'), dp = devicePixelRatio || 1, vw = $('#scroll').clientWidth; r.width = vw * dp; r.height = 26 * dp; r.style.width = vw + 'px'; r.style.height = '26px'; ruler(); clock();
}
function ruler() { const r = $('#ruler'), x = r.getContext('2d'), dp = devicePixelRatio || 1, o = $('#scroll').scrollLeft, vw = r.width / dp, st = [.5,1,2,5,10,30].find(s => s * pps > 54) || 60; x.setTransform(dp, 0, 0, dp, 0, 0); x.clearRect(0, 0, vw, 26); x.save(); x.beginPath(); x.rect(LX(), 0, vw, 26); x.clip(); x.translate(LX(), 0); x.fillStyle = '#7f979d'; x.font = '13px Onest,sans-serif'; for (let s = Math.floor(o / pps / st) * st; s * pps < o + vw; s += st) { x.fillRect(s * pps - o, 18, 1, 8); x.fillText(`${+s.toFixed(1)}s`, s * pps - o + 4, 15); } x.fillStyle = '#27d4f7'; for (const b of beatTimes()) x.fillRect(b * pps - o - 1, 20, 3, 6); x.restore(); }
const beatTimes = () => S.clips.filter(c => c.type === 'audio').flatMap(c => (M.get(c.media)?.beats || []).filter(b => b >= c.in && b < c.in + c.dur * c.speed).map(b => c.start + (b - c.in) / c.speed));
$('#scroll').addEventListener('scroll', ruler);
$('#ruler').addEventListener('pointerdown', e => { toggle(false); const r = $('#ruler'); r.setPointerCapture(e.pointerId); const mv = e => { t = clamp((e.clientX - r.getBoundingClientRect().left + $('#scroll').scrollLeft - LX()) / pps, 0, total() - 1 / FPS); clock(); draw(); }; mv(e); r.onpointermove = mv; r.onpointerup = () => r.onpointermove = null; });
$('#lanes').addEventListener('pointerdown', e => {
  if (e.target.closest('[data-off]')) return; const el = e.target.closest('.clip'); if (!el) { if (sel) { sel = null; ui(); } return; } const c = get(el.dataset.id), edge = e.target.dataset.e, o = { ...c }, x0 = e.clientX, m = M.get(c.media); sel = c.id; setTool(null); document.querySelectorAll('.clip.on').forEach(x => x.classList.remove('on')); el.classList.add('on'); inspector(); if (!on(c, t) && !playing) { t = c.start + Math.min(.02, c.dur / 2); clock(); } draw(); el.setPointerCapture(e.pointerId);
  const pts = [0, t, ...beatTimes(), ...S.clips.filter(k => k !== c).flatMap(k => [k.start, k.start + k.dur])], sn = v => { const b = pts.reduce((a, p) => Math.abs(p - v) < Math.abs(a - v) ? p : a, 1e9); const k = Math.abs(b - v) * pps < 7; $('#guide').hidden = !k; if (k) $('#guide').style.transform = `translateX(${b * pps}px)`; return k ? b : v; }; let moved = false;
  const mv = e => { const d = (e.clientX - x0) / pps; if (Math.abs(e.clientX - x0) > 3 || Math.abs(e.clientY - el.y0) > 14) { moved = true; el.classList.add('drag'); } if (!moved) return;
    if (edge === 'l') { let s = clamp(sn(o.start + d), 0, o.start + o.dur - .06); if (m?.dur) s = Math.max(s, o.start - o.in / o.speed); c.start = s; c.dur = o.dur + o.start - s; if (m?.dur) c.in = o.in + (s - o.start) * o.speed; }
    else if (edge === 'r') { let q = sn(o.start + o.dur + d) - o.start; if (m?.dur) q = Math.min(q, (m.dur - o.in) / o.speed); c.dur = Math.max(.06, q); }
    else { let s = sn(o.start + d); if (s === o.start + d) s = sn(o.start + d + o.dur) - o.dur; c.start = Math.max(0, s); const ln = document.elementsFromPoint(e.clientX, e.clientY).find(q => q.classList?.contains('lane')); if (ln && fits(c, ln.dataset.l)) { c.lane = +ln.dataset.l; if (el.parentNode !== ln) el.style.transform = `translateY(${(c.lane - o.lane) * el.parentNode.offsetHeight}px)`; } }
    el.style.left = c.start * pps + LX() + 'px'; el.style.width = Math.max(6, c.dur * pps) + 'px'; draw(); };
  el.y0 = e.clientY; el.addEventListener('pointermove', mv); const up = () => { el.removeEventListener('pointermove', mv); $('#guide').hidden = true; el.classList.remove('drag'); if (moved) { commit(); ui(); } }; el.addEventListener('pointerup', up, { once: true }); el.addEventListener('pointercancel', up, { once: true });
});
$('#lanes').addEventListener('click', e => { const b = e.target.closest('[data-off]'); if (!b) return; const i = +b.dataset.off, o = S.off || []; S.off = o.includes(i) ? o.filter(x => x !== i) : [...o, i]; commit(); ui(); });
let zraf = 0; function zoomTo(z, now) { z = clamp(z, 8, 600); cancelAnimationFrame(zraf); const s = $('#scroll'), go = () => { const x = t * pps - s.scrollLeft; pps = now || Math.abs(z - pps) < .5 ? z : pps + (z - pps) * .28; timeline(); s.scrollLeft = t * pps - x; $('#zoom').value = Math.log(pps / 8) / Math.log(75) * 100; paint($('#zoom')); if (pps !== z) zraf = requestAnimationFrame(go); }; go(); }
const zoomAll = now => { $('#scroll').scrollLeft = 0; const s = $('#scroll'), z = (s.clientWidth - LX() - 30) / total(); zoomTo(z, now); if (now) s.scrollLeft = 0; };
const CT = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl ';
$('#scroll').addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomTo(pps * Math.exp(-e.deltaY * .01), true); }, { passive: false });
function split() { const c = cur() && on(cur(), t) ? cur() : S.clips.filter(c => on(c, t) && kindOf(c) === 'vis').sort((a, b) => a.lane - b.lane)[0]; const x = c && t - c.start; if (!c || x < .05 || c.dur - x < .05) return say('Place la tête de lecture au milieu d’un clip.'); const n = structuredClone(c); n.id = uid(); n.start = t; n.dur = c.dur - x; if (n.in !== undefined) n.in = c.in + x * c.speed; n.fi = 0; c.dur = x; c.fo = 0; S.clips.push(n); sel = n.id; commit(); ui(); }
const del = () => { if (!sel) return; S.clips = S.clips.filter(c => c.id !== sel); sel = null; setTool(null); t = Math.min(t, total()); commit(); ui(); };
const dup = () => { const c = cur(); if (c) add(structuredClone(c), c.start + c.dur); };

/* ---------- bibliothèque ---------- */
const TABS = [['media','Médias'],['fx','Effets'],['text','Titres'],['cube','Blender'],['look','Styles'],['son','Sons'],['ai','Higgsfield'],['tools','Outils'],['adj','Réglages']];
const drawRail = () => { $('#rail').querySelectorAll('button').forEach(b => b.remove()); $('#rail').insertAdjacentHTML('beforeend', TABS.filter(([k]) => k !== 'tools' || TOOLS).map(([k, n]) => `<button data-t="${k}" class="${k === 'adj' ? 'only' : ''}">${I[k === 'son' ? 'son' : k]}${n}</button>`).join('')); };
let TOOLS = null;
const go = k => { tab = k; library(); };
$('#rail').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.t); };
let cn = 0; const card = (a, v, name, img, cls = '') => `<button class="card ${cls}" draggable="true" style="--n:${cn++}" data-${a}="${v}">${img ? `<img src="${img}" alt="" draggable="false">` : `<div class="ph">${I[a === 'snd' || a === 'med' ? 'son' : 'fx']}</div>`}<span>${esc(name)}</span></button>`;
const PACKS = [
 { name:'Street Drill', d:'Secousses, glitchs et contraste dur', c:'var(--fx)', look:2, beat:[['shake',1,.8],['glitch',3,.8],['punch',2,.9]], full:[], ramp:true },
 { name:'Volcan', d:'Lave, braises et ondes de choc', c:'var(--cube)', look:1, beat:[['wave',4,1],['shake',2,.6]], full:[['embers',1]] },
 { name:'Main Stage', d:'Flashs, lueur et néons de festival', c:'var(--text)', look:7, beat:[['flash',2,.8],['punch',1,.6],['neon',8,.9]], full:[['glow',.6]] },
 { name:'Food Viral', d:'Couleurs chaudes, balayages rapides', c:'var(--media)', look:5, beat:[['whip',4,1],['punch',2,.6]], full:[], ramp:true }];
const HF = { sujet:'', cam:'crash zoom in', fx:'explosion behind the subject', dur:5 };
const CAMS = [['crash zoom in','Crash zoom'],['360 orbit around the subject','Orbite 360'],['FPV drone flight','Drone FPV'],['bullet time freeze','Bullet time'],['low angle dolly in','Travelling bas'],['handheld camera shake','Caméra épaule']], HFX = [['explosion behind the subject','Explosion'],['lava cracks spreading on the ground','Lave au sol'],['the environment catches fire','Feu'],['lightning strikes around the subject','Éclairs'],['the subject turns into liquid chrome','Chrome liquide'],['no added effect','Aucun']];
const hfText = () => `${HF.sujet.trim() || 'The subject of the start image'}. Camera: ${HF.cam}. VFX: ${HF.fx}. High contrast rap music video look, hard light, fast energy, realistic motion. ${HF.dur} seconds, ${S.w > S.h ? '16:9' : S.w === S.h ? '1:1' : S.w / S.h > .7 ? '4:5' : '9:16'}.`;
let lastTab = '';
function library() {
  stopPrev(); document.body.classList.toggle('adj', tab === 'adj'); document.body.dataset.tab = tab; const L = $('#lib'); cn = 0;
  document.querySelectorAll('#rail button').forEach(b => { const o = b.dataset.t === tab; b.setAttribute('aria-pressed', o); if (o) { const p = $('#pill').style; p.width = b.offsetWidth + 'px'; p.height = b.offsetHeight + 'px'; p.transform = `translate(${b.offsetLeft}px,${b.offsetTop}px)`; } });
  if (tab === 'adj') { lastTab = tab; return; } const y = L.scrollTop; L.classList.toggle('still', lastTab === tab);
  L.innerHTML = { media: () => `<h2>Médias</h2><button class="wide" id="imp">${I.plus}Importer</button><p class="mut">Photos, vidéos et musiques, ou glisse-les dans la fenêtre. Tout reste sur ton appareil.</p><div class="grid">${[...M.values()].map(m => card('med', m.id, m.name, m.thumb)).join('')}</div>`,
    fx: () => `<h2>Effets</h2><p class="mut">Survole pour voir l’effet bouger. Clique ou glisse-le dans le montage.</p><div class="grid">${FX.map(f => card('fx', f.id, f.name, thumbs[f.id])).join('')}</div>`,
    text: () => `<h2>Titres</h2><p class="mut">Les quatre premiers styles sont de vraies lettres 3D rendues dans Blender.</p><div class="grid">${STYLES.map(([k, n]) => card('txt', k, n, thumbs['t_' + k], 'fitc')).join('')}</div>`,
    cube: () => `<h2>Blender</h2><p class="mut">Éléments 3D animés, sur fond transparent.</p><div class="grid">${Object.entries(SPR).map(([k, s]) => card('spr', k, s.name, thumbs['s_' + k], 'fitc')).join('')}</div>`,
    look: () => `<h2>Styles</h2><p class="mut">Un clic monte toute la vidéo : couleurs et effets calés sur la musique.</p>${PACKS.map((p, i) => `<button class="pack" style="--c:${p.c}" data-pack="${i}"><b>${p.name}</b><span>${p.d}</span></button>`).join('')}<h3>Couleurs seules</h3><div class="grid">${LOOKS.map(([n], i) => card('look', i, n, thumbs['l_' + i])).join('')}</div>`,
    son: () => `<h2>Sons</h2><button class="wide" id="imp">${I.plus}Importer une musique</button><div class="grid">${SOUNDS.map(([k, n]) => card('snd', k, n)).join('')}</div><h3>Calage sur le beat</h3><p class="mut">Les temps forts de ta musique sont détectés et les clips s’y aimantent.</p><button class="tog" id="bshake">Secousse sur chaque beat</button><button class="tog" id="bflash">Flash un beat sur deux</button>`,
    tools: () => `<h2>Outils Craft</h2><p class="mut">Tes applications installées, ouvertes sans quitter CRAFTOS.</p>${Object.values(TOOLS).map((a, i) => `<button class="pack" style="--c:var(--${['media','fx','cube','text','son','look','ai','tools'][i % 8]})" data-app="${esc(a.id)}"><b>${esc(a.name)}</b><span>${a.kind === 'macos' ? 'Application Mac' : 'S’ouvre ici'}</span></button>`).join('')}`,
    ai: () => `<h2>Higgsfield</h2><p>Prépare ton plan ici, génère-le sur Higgsfield, puis importe la vidéo dans le montage.</p><h3>Ce qu’on voit</h3><textarea id="hf-s" rows="3" placeholder="Ex. un rappeur en doudoune sur un parking">${esc(HF.sujet)}</textarea><h3>Caméra</h3><div class="chips" data-g="cam">${CAMS.map(([v, n]) => `<button data-v="${v}" aria-pressed="${HF.cam === v}">${n}</button>`).join('')}</div><h3>Effet</h3><div class="chips" data-g="fx">${HFX.map(([v, n]) => `<button data-v="${v}" aria-pressed="${HF.fx === v}">${n}</button>`).join('')}</div><h3>Prompt</h3><p id="hf-o" style="user-select:text;-webkit-user-select:text">${esc(hfText())}</p><button class="wide" id="hf-c">Copier le prompt</button><button class="wide alt" id="hf-i">Enregistrer l’image de départ</button><p class="mut">La génération directe depuis CRAFTOS n’est pas encore branchée. <a href="https://higgsfield.ai" target="_blank" rel="noopener">Ouvrir Higgsfield</a></p>` }[tab]();
  L.scrollTop = lastTab === tab ? y : 0; lastTab = tab;
}
/* aperçu animé au survol */
let prev = null, prevOn = null; const still0 = matchMedia('(prefers-reduced-motion:reduce)');
function stopPrev() { prevOn?.cv.remove(); prevOn = null; }
function startPrev(b) {
  if (prevOn?.b === b || still0.matches || playing) return; stopPrev(); const d = b.dataset; let step, cv;
  if (d.fx && demoFrame) { if (!prev) { const c = document.createElement('canvas'); c.width = 256; c.height = 160; try { prev = new Engine(c); } catch { return; } prev.src = prev.tex(); prev.upload(prev.src, demoFrame); } cv = prev.cv; const f = FX.find(f => f.id === d.fx); step = s => { const T = Math.max(f.dur, .5) + .35, x = s % T; prev.begin([0,0,0]); prev.draw({ tex:prev.src, cx:Math.sin(s * 1.3) * 10, cy:0, hw:152, hh:86 }, 256, 160); if (x < Math.max(f.dur, .5)) prev.effect(f.id, x / Math.max(f.dur, .5), s, 1); prev.end(); }; }
  else if (d.spr) { cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; const x = cv.getContext('2d'), p = SPR[d.spr], z = p.img.width / p.cols; step = s => { const i = Math.floor((p.loop ? s / p.loop % 1 : Math.min(.999, s % (p.dur + .3) / p.dur)) * p.n); x.fillStyle = '#05090b'; x.fillRect(0, 0, 256, 160); x.drawImage(p.img, i % p.cols * z, (i / p.cols | 0) * z, z, z, 48, 0, 160, 160); }; } else return;
  b.prepend(cv); const me = prevOn = { b, cv }, t0 = performance.now(); const run = n => { if (prevOn !== me) return; step((n - t0) / 1000); requestAnimationFrame(run); }; step(0); requestAnimationFrame(run);
}
$('#lib').addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const b = e.target.closest('.card'); b ? startPrev(b) : stopPrev(); }); $('#lib').addEventListener('pointerleave', stopPrev); $('#lib').addEventListener('focusin', e => { const b = e.target.closest('.card'); if (b && b.matches(':focus-visible')) startPrev(b); });
/* poser un élément : clic, glisser ou recherche */
async function place(d, at = t) {
  if (d.fx) addFx(d.fx, at); else if (d.txt) addText(d.txt, undefined, at); else if (d.spr) addSprite(d.spr, at); else if (d.med) { const m = M.get(d.med); addMedia(m, d.drop || m.kind === 'audio' ? at : null); }
  else if (d.look) { const c = cur() && kindOf(cur()) === 'vis' ? cur() : S.clips.find(c => on(c, at) && kindOf(c) === 'vis'); if (!c) return say('Place la tête de lecture sur une photo ou une vidéo.'); c.adj = { ...LOOKS[d.look][1] }; sel = c.id; commit(); ui(); say(`${LOOKS[d.look][0]} appliqué`); }
  else if (d.snd) { const f = await synth(d.snd), n = SOUNDS.find(s => s[0] === d.snd)[1], id = 'snd_' + d.snd, m = M.get(id) || await loadMedia({ id, name:n, blob:f }); tx('media', 'readwrite', s => s.put({ id, name:n, blob:f }, id)); addMedia(m, at); }
}
function applyPack(p) {
  const v = S.clips.filter(c => kindOf(c) === 'vis'); if (!v.length) return say('Importe d’abord une vidéo ou une photo.'); S.clips = S.clips.filter(c => !c.pack); v.forEach(c => { c.adj = { ...LOOKS[p.look][1] }; if (c.type === 'video' && c.dur > 1.5) c.ramp = !!p.ramp; });
  const D = Math.max(...v.map(c => c.start + c.dur)), bt = beatTimes().filter(b => b < D - .1), k = bt.length > 2 ? bt : Array.from({ length:Math.floor(D / .5) }, (_, i) => (i + 1) * .5).filter(b => b < D - .1), put = (id, start, dur, amt, lane) => S.clips.push({ id:uid(), type:'fx', fx:id, name:FX.find(f => f.id === id).name, start, dur, amt, lane, pack:1 });
  k.forEach((b, i) => { const r = p.beat.filter(([, n]) => i % n === 0).at(-1) ; if (!r) return; const f = FX.find(f => f.id === r[0]); put(r[0], b, Math.min(f.dur, (k[i + 1] ?? D) - b), r[2], 0); }); p.full.forEach(([id, a]) => put(id, 0, D, a, 1)); sel = null; t = 0; commit(); ui(); toggle(true); say(bt.length > 2 ? `${p.name} calé sur ta musique` : `${p.name} posé toutes les demi-secondes. Ajoute une musique pour le caler sur le beat.`, 4500);
}
$('#lib').addEventListener('input', e => { if (e.target.id === 'hf-s') { HF.sujet = e.target.value; $('#hf-o').textContent = hfText(); } });
$('#lib').onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.id === 'imp') $('#file').click(); else if (d.pack) applyPack(PACKS[d.pack]); else if (d.app) openTool(TOOLS[d.app]); else if (b.classList.contains('card')) { toggle(false); place(d); }
  else if (b.id === 'bshake' || b.id === 'bflash') { const k = beatTimes(); if (!k.length) return say('Ajoute d’abord une musique : aucun beat détecté.'); const fl = b.id === 'bflash', f = FX.find(f => f.id === (fl ? 'flash' : 'shake')); k.filter((_, i) => !fl || i % 2 === 0).forEach((s, i, a) => S.clips.push({ id:uid(), type:'fx', fx:f.id, name:f.name, amt:.7, start:s, dur:Math.min(f.dur, (a[i + 1] ?? 1e9) - s), lane: fl ? 1 : 0 })); commit(); ui(); say(`${f.name} calé sur la musique`); }
  else if (d.v) { HF[b.parentNode.dataset.g] = d.v; library(); } else if (b.id === 'hf-c') navigator.clipboard.writeText(hfText()).then(() => say('Prompt copié'), () => say('Copie refusée : sélectionne le texte à la main.')); else if (b.id === 'hf-i') stillShot(); };
let dragged = null; $('#lib').addEventListener('dragstart', e => { const b = e.target.closest('.card'); if (!b) return; dragged = { ...b.dataset, drop:1 }; e.dataTransfer.setData('text/plain', b.innerText); e.dataTransfer.effectAllowed = 'copy'; }); addEventListener('dragend', () => { dragged = null; $('#guide').hidden = true; });
const dropT = e => Math.max(0, (e.clientX - $('#tl').getBoundingClientRect().left - LX()) / pps);
$('#scroll').addEventListener('dragover', e => { e.preventDefault(); $('#guide').hidden = false; $('#guide').style.transform = `translateX(${dropT(e) * pps}px)`; }); $('#scroll').addEventListener('dragleave', () => $('#guide').hidden = true);
$('#scroll').addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); $('#guide').hidden = true; const at = dropT(e); if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files], at); else if (dragged) place(dragged, at); dragged = null; });

/* ---------- outils Craft (version installée) ---------- */
async function openTool(a) { if (a.kind === 'macos') { say(`Ouverture de ${a.name}…`); try { const r = await (await fetch('/api/craft/launch?app=' + encodeURIComponent(a.id))).json(); if (!r.ok) throw 0; } catch { say(`${a.name} ne s’est pas ouvert. Relance « npm run setup:tools ».`, 5000); } return; }
  toggle(false); const E = $('#craft'); let f = [...E.querySelectorAll('iframe')].find(f => f.dataset.id === a.id); if (!E.firstElementChild) { E.innerHTML = `<header><button class="txt" id="cb">Retour au montage</button><b></b></header>`; $('#cb').onclick = () => E.hidden = true; } E.querySelector('b').textContent = a.name; E.querySelectorAll('iframe').forEach(x => x.hidden = true); E.hidden = false; if (!f) { f = document.createElement('iframe'); f.dataset.id = a.id; f.title = a.name; f.src = a.entry; E.append(f); } f.hidden = false; }

/* ---------- réglages ---------- */
const paint = r => r.style.setProperty('--v', (r.value - r.min) / (r.max - r.min) * 100 + '%');
const sl = (k, n, v, a, b, st = .01, f = x => Math.round(x * 100)) => `<div class="row"><label for="r-${k}">${n}</label><input type="range" id="r-${k}" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${v}" style="--v:${(v - a) / (b - a) * 100}%"><output>${f(v)}</output></div>`;
const chips = (k, list, v) => `<div class="chips" data-set="${k}">${list.map(([a, n]) => `<button data-v="${a}" aria-pressed="${String(v) === String(a)}">${n}</button>`).join('')}</div>`;
const tog = (k, n, v) => `<button class="tog" data-tog="${k}" aria-pressed="${!!v}">${n}</button>`;
const opened = { Style:1, Animation:1, Image:1, Placement:1 }, sec = (n, h) => `<details data-s="${n}"${opened[n] ? ' open' : ''}><summary>${n}</summary><div>${h}</div></details>`;
const one = x => (+x).toFixed(1), FM = { scale:x => Math.round(x * 100), rot:x => x + '°', dur:one, speed:x => '×' + (+x).toFixed(2), fi:one, fo:one }; let insId = null;
function inspector() {
  const c = cur(), E = $('#insp'), id = c?.id ?? 'none'; $('#del').disabled = $('#dup').disabled = !c; E.classList.toggle('still', id === insId); insId = id; E.style.setProperty('--k', `var(--${c ? { fx:'fx', text:'text', sprite:'cube', audio:'son' }[c.type] || 'media' : 'mut'})`);
  if (!c) { E.innerHTML = `<h2>Réglages</h2><p>Clique un clip dans le montage ou sur l’image pour le régler.</p><h3>Raccourcis</h3>${[['Espace','Lecture'],['S','Couper'],['Suppr','Effacer'],[CT + 'D','Dupliquer'],[CT + 'Z','Annuler'],[CT + 'K','Chercher'],['← →','Image par image']].map(([k, n]) => `<div class="row two"><kbd>${k}</kbd><span>${n}</span></div>`).join('')}`; return; }
  const v = kindOf(c) === 'vis', m = M.get(c.media); let h = `<h2>${esc(c.type === 'text' ? 'Titre' : c.name)}</h2>`;
  if (c.type === 'text') h += `<textarea id="tx" rows="2" aria-label="Texte">${esc(c.text)}</textarea><h3>Style</h3>${chips('style', STYLES, c.style)}${is3d(c.style) ? '' : `<div class="row two"><label for="col">Couleur</label><input type="color" id="col" value="${c.color}"></div>`}<h3>Animation</h3>${chips('anim', ANIMS, c.anim)}`;
  if (kindOf(c) === 'top') h += tog('behind', 'Passer derrière la personne', c.behind);
  if (c.type === 'fx') h += sl('amt', 'Intensité', c.amt, 0, 2);
  h += sl('dur', 'Durée (s)', c.dur, .1, Math.max(12, Math.ceil(c.dur)), .1, one);
  if (m?.dur) h += sl('speed', 'Vitesse', c.speed, .1, 4, .05, FM.speed) + sl('vol', 'Volume', c.vol, 0, 1) + (c.type === 'video' ? tog('ramp', 'Vitesse rampée (rapide, ralenti, rapide)', c.ramp) : '');
  if (v) h += sec('Image', ADJ.map(([k, n, z]) => sl('adj.' + k, n, c.adj[k] || 0, z === 0 ? 0 : -1, 1)).join('') + tog('_reset', 'Remettre l’image à zéro', 0));
  if (c.type === 'image') h += sec('Retouche', `${tog('_heal', tool === 'heal' ? 'Clique les défauts à effacer' : 'Correcteur : effacer un défaut', tool === 'heal')}${tool === 'heal' ? sl('_hs', 'Taille', healSize, .004, .08, .002, x => Math.round(x * 1000)) : ''}${c.heals?.length ? `<p class="mut">${c.heals.length} retouche${c.heals.length > 1 ? 's' : ''}. Ctrl+Z annule la dernière.</p>` : ''}`);
  if (v) h += sec('Détourage', `${chips('cut', [['','Aucun'],['sujet','Garder la personne'],['fond','Garder le fond']], c.cut)}${sl('clones', 'Clones', c.clones, 0, 3, 1, x => x)}${c.clones ? tog('cloneTint', 'Clones teintés lave', c.cloneTint) : ''}${tog('_key', tool === 'key' ? 'Clique la couleur sur l’image' : c.key ? 'Changer la couleur à enlever' : 'Enlever un fond vert', tool === 'key')}${c.key ? sl('keyTol', 'Tolérance', c.keyTol, .05, .9) + tog('_nokey', 'Remettre le fond', 0) : ''}`);
  if (c.scale !== undefined) h += sec('Placement', `${sl('scale', 'Taille', c.scale, .05, 4, .01, FM.scale)}${sl('rot', 'Rotation', c.rot, -180, 180, 1, FM.rot)}${sl('op', 'Opacité', c.op, 0, 1)}<div class="chips"><button data-act="fill">Remplir</button><button data-act="contain">Tout voir</button><button data-act="flip">Retourner</button></div>`) + sec('Mouvement', `${chips('move', [['none','Fixe'],['in','Zoom avant'],['out','Zoom arrière'],['left','Vers la gauche'],['right','Vers la droite'],['float','Flotter']], c.move)}${sl('fi', 'Fondu entrée', c.fi, 0, 2, .1, one)}${sl('fo', 'Fondu sortie', c.fo, 0, 2, .1, one)}`) + sec('Mélange', chips('blend', [['normal','Normal'],['add','Ajout'],['screen','Écran'],['multiply','Produit']], c.blend));
  E.innerHTML = h;
}
$('#insp').addEventListener('toggle', e => { if (e.target.dataset.s) opened[e.target.dataset.s] = e.target.open; }, true);
$('#insp').addEventListener('input', e => { const c = cur(), k = e.target.dataset.k; if (!c) return; if (e.target.id === 'tx') { c.text = c.name = e.target.value; draw(); return; } if (e.target.id === 'col') { c.color = e.target.value; draw(); return; } if (!k) return; const v = +e.target.value; paint(e.target); if (k === '_hs') healSize = v; else if (k.startsWith('adj.')) c.adj[k.slice(4)] = v; else if (k === 'speed') { const src = c.dur * c.speed; c.speed = v; c.dur = src / v; } else if (k === 'dur') { c.dur = v; const m = M.get(c.media); if (m?.dur) c.dur = Math.min(v, (m.dur - c.in) / c.speed); } else c[k] = v; e.target.nextElementSibling.textContent = k === '_hs' ? Math.round(v * 1000) : k === 'clones' ? v : (FM[k] || (x => Math.round(x * 100)))(k === 'dur' ? c.dur : v); draw(); });
$('#insp').addEventListener('change', e => { if (e.target.dataset.k === '_hs') return; commit(); timeline(); if (e.target.dataset.k === 'clones') inspector(); });
$('#insp').addEventListener('dblclick', e => { const r = e.target.closest('input[type=range]'), c = cur(), d = r && (r.dataset.k.startsWith('adj.') ? 0 : { scale:1, rot:0, op:1, amt:1, speed:1, vol:1, fi:0, fo:0 }[r.dataset.k]); if (d === undefined || d === null || !c) return; r.value = d; r.dispatchEvent(new Event('input', { bubbles:true })); r.dispatchEvent(new Event('change', { bubbles:true })); });
$('#insp').onclick = e => { const b = e.target.closest('button'), c = cur(); if (!b || !c) return; const { tog: g, v, act } = b.dataset;
  if (g === '_key') setTool(tool === 'key' ? null : 'key'); else if (g === '_heal') setTool(tool === 'heal' ? null : 'heal'); else if (g === '_nokey') { c.key = null; } else if (g === '_reset') c.adj = {}; else if (g) c[g] = !c[g]; else if (v !== undefined) c[b.parentNode.dataset.set] = v;
  else if (act === 'flip') c.flip = !c.flip; else if (act) { c.x = c.y = c.rot = 0; c.scale = 1; const gm = geom({ ...c, move:'none', anim:'none' }, c.start + c.dur / 2), f = [S.w / 2 / Math.abs(gm.hw), S.h / 2 / gm.hh]; c.scale = act === 'fill' ? Math.max(...f) : Math.min(...f); }
  const y = $('#insp').scrollTop; commit(); ui(); $('#insp').scrollTop = y; };
function ui() { timeline(); inspector(); if (tab === 'media') library(); draw(); }

/* ---------- recherche rapide ---------- */
const ACTS = [['Importer un média','Action','media',() => $('#file').click()],['Exporter la vidéo','Action','media',() => exportDlg()],['Enregistrer l’image','Action','media',() => stillShot()],['Couper le clip','Action','media',split],['Nouveau projet','Action','media',() => home(true)],['Préparer un plan Higgsfield','Action','ai',() => go('ai')]];
let cmd = [], ci = 0; const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function cmdList() { const q = norm($('#cq').value.trim()), all = [...ACTS, ...FX.map(f => [f.name, 'Effet', 'fx', () => place({ fx:f.id })]), ...STYLES.map(([k, n]) => [`Titre ${n}`, 'Titre', 'text', () => place({ txt:k })]), ...Object.entries(SPR).map(([k, s]) => [s.name, 'Blender', 'cube', () => place({ spr:k })]), ...PACKS.map(p => [p.name, 'Style complet', 'look', () => applyPack(p)]), ...LOOKS.map(([n], i) => [n, 'Couleurs', 'look', () => place({ look:String(i) })]), ...SOUNDS.map(([k, n]) => [n, 'Son', 'son', () => place({ snd:k })]), ...Object.values(TOOLS || {}).map(a => [a.name, 'Outil Craft', 'tools', () => openTool(a)])]; cmd = all.filter(a => q.split(/\s+/).every(w => norm(a[0] + ' ' + a[1]).includes(w))); ci = 0; $('#cl').innerHTML = cmd.map((a, i) => `<button role="option" style="--k:var(--${a[2]})" data-i2="${i}" aria-selected="${!i}">${esc(a[0])}<span>${a[1]}</span></button>`).join('') || '<p class="mut" style="padding:8px 12px">Rien à ce nom. Essaie « flash », « lave » ou « exporter ».</p>'; }
const cmdOpen = () => { toggle(false); $('#cq').value = ''; cmdList(); $('#cmd').showModal(); $('#cq').focus(); }, cmdGo = i => { const a = cmd[i]; if (!a) return; $('#cmd').close(); a[3](); };
$('#cq').oninput = cmdList; $('#cl').onclick = e => { const b = e.target.closest('button'); if (b) cmdGo(+b.dataset.i2); }; $('#find').onclick = cmdOpen; $('#cmd').addEventListener('click', e => { if (e.target.id === 'cmd') e.target.close(); });
$('#cq').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); cmdGo(ci); } if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); ci = (ci + (e.key === 'ArrowDown' ? 1 : -1) + cmd.length) % (cmd.length || 1); $('#cl').querySelectorAll('button').forEach((b, i) => { b.setAttribute('aria-selected', i === ci); if (i === ci) b.scrollIntoView({ block:'nearest' }); }); } };

/* ---------- projets ---------- */
const FMT = [['Paysage','YouTube, clip',1920,1080,'media'],['Vertical','TikTok, Reels',1080,1920,'son'],['Carré','Post',1080,1080,'text'],['Portrait','Instagram',1080,1350,'look']];
const allProj = async () => { const d = await idb; if (!d) return []; return new Promise(r => { const q = d.transaction('proj').objectStore('proj').getAll(IDBKeyRange.bound('p:', 'p:\uffff')); q.onsuccess = () => r(q.result.sort((a, b) => b.at - a.at)); q.onerror = () => r([]); }); };
async function home() { toggle(false); clearTimeout(saveT); saveProj(); await new Promise(r => setTimeout(r, 60)); const L = await allProj(), E = $('#proj'); E.innerHTML = `<div class="in"><div class="hd"><img src="assets/logo.webp" alt="CRAFTOS"><button class="txt" id="pb">Retour au montage</button></div><h2>Nouveau projet</h2><div class="fmts">${FMT.map(([n, d, w, h, k], i) => `<button style="--k:var(--${k})" data-new="${i}"><i style="width:${w / Math.max(w, h) * 58}px;height:${h / Math.max(w, h) * 58}px"></i><span>${n}<br><small>${d}</small></span></button>`).join('')}</div><h2>Mes projets</h2><div class="pj">${L.map((p, i) => `<article style="--n:${i}" data-p="${p.id}"><button class="open" data-do="open">${p.thumb?.startsWith('data:image/') ? `<img src="${p.thumb}" alt="">` : '<div class="no"></div>'}<span>${esc(p.name)}</span></button><footer><time>${new Date(p.at).toLocaleDateString('fr-FR', { day:'numeric', month:'short' })}</time><button class="ic" data-do="copy" aria-label="Dupliquer" title="Dupliquer">${I.dup}</button><button class="ic" data-do="rm" aria-label="Supprimer" title="Supprimer">${I.del}</button></footer></article>`).join('') || '<p class="mut">Tes projets s’enregistrent tout seuls et apparaissent ici.</p>'}</div></div>`; E.hidden = false; $('#pb').focus(); }
$('#proj').onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'pb') { $('#proj').hidden = true; return; } if (b.dataset.new) { const f = FMT[b.dataset.new]; pid = uid(); pname = 'Sans titre'; S = { w:f[2], h:f[3], clips:[], demo:false, off:[] }; start0(); $('#proj').hidden = true; go('media'); say('Projet prêt. Importe tes images.'); return; }
  const id = b.closest('[data-p]')?.dataset.p; if (!id) return; if (b.dataset.do === 'open') { if (id !== pid) await openProj(id); $('#proj').hidden = true; } if (b.dataset.do === 'copy') { const p = await tx('proj', 'readonly', s => s.get('p:' + id)); const n = uid(); await tx('proj', 'readwrite', s => s.put({ ...p, id:n, name:(p.name + ' copie').slice(0, 40), at:Date.now() }, 'p:' + n)); home(); }
  if (b.dataset.do === 'rm') { if (!b.dataset.sure) { b.dataset.sure = 1; b.classList.add('go'); b.style.cssText = 'width:auto;background:var(--fx)'; b.textContent = 'Effacer ?'; setTimeout(() => { if (b.isConnected) { b.outerHTML = `<button class="ic" data-do="rm" aria-label="Supprimer" title="Supprimer">${I.del}</button>`; } }, 3000); return; } await tx('proj', 'readwrite', s => s.delete('p:' + id)); if (id === pid) { pid = uid(); pname = 'Sans titre'; S = { w:1920, h:1080, clips:[], demo:false, off:[] }; start0(false); } const a = b.closest('article'); a.remove(); } };
function start0(save = true) { sel = null; t = 0; hist = []; hi = -1; for (const r of RT.values()) r.v?.pause(); RT.clear(); $('#pname').value = pname; if (save) commit(); else { hist = [JSON.stringify(S)]; hi = 0; } setSize(); ui(); zoomAll(true); }
async function openProj(id) { const p = await tx('proj', 'readonly', s => s.get('p:' + id)); if (!p) return false; const s = JSON.parse(p.json); for (const m of new Set(s.clips.map(c => c.media).filter(Boolean))) if (!M.has(m)) { const r = await tx('media', 'readonly', s => s.get(m)); if (r) await loadMedia(r).catch(console.error); } s.clips = s.clips.filter(c => !c.media || M.has(c.media)); S = s; pid = p.id; pname = p.name; start0(); return true; }

/* ---------- export ---------- */
async function save(blob, name) { const d = window.claude?.use ? await window.claude.use('downloads') : null; if (d) { await d.save({ filename:name, data:blob }); return; } if (window.claude?.use) throw new Error('Le téléchargement n’est pas disponible ici. Ouvre CRAFTOS sur claude.ai.'); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); }
const fname = x => (norm(pname).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'craftos') + x;
async function exact(T) { const w = []; for (const c of S.clips) if (c.type === 'video' && on(c, T)) { const v = videoOf(c); if (!v.paused) v.pause(); if (v.readyState < 2) w.push(once(v, 'loadeddata')); const q = srcTime(c, T); if (Math.abs(v.currentTime - q) > .004) { w.push(once(v, 'seeked')); v.currentTime = q; } } await Promise.all(w.map(p => p.catch(() => {}))); render(T); }
async function stillShot() { toggle(false); exporting = true; try { eng.size(S.w, S.h); await exact(t); const b = await new Promise(r => $('#cv').toBlob(r, 'image/png')); await save(b, fname('.png')); say('Image enregistrée'); } catch (e) { say(e.message || 'Enregistrement annulé'); } finally { exporting = false; setSize(); } }
async function mix(rate) { const cl = S.clips.filter(c => (c.type === 'audio' || c.type === 'video') && !c.ramp && c.vol > 0 && !S.off?.includes(c.lane)); if (!cl.length) return null; const o = new OfflineAudioContext(2, Math.ceil(total() * rate), rate); let n = 0; for (const c of cl) { const m = M.get(c.media); if (m.blob && m.buf === undefined) m.buf = await decode(m.blob, rate).catch(() => null); if (!m.buf) continue; const s = o.createBufferSource(), g = o.createGain(); s.buffer = m.buf; s.playbackRate.value = c.speed; g.gain.value = c.vol; s.connect(g).connect(o.destination); s.start(c.start, c.in, c.dur * c.speed); n++; } return n ? o.startRendering() : null; }
function exportDlg() { toggle(false); const D = $('#dlg'), k = [1080, 720]; D.innerHTML = `<h2>Exporter la vidéo</h2><p>${total().toFixed(1)} s en MP4, ${FPS} images par seconde, son compris.</p><h3>Qualité</h3><div class="chips" id="q">${k.map((n, i) => `<button data-q="${n}" aria-pressed="${!i}">${n}p</button>`).join('')}</div><div class="acts"><button class="txt" id="x">Fermer</button><button class="go" id="ok">Lancer</button></div>`; D.showModal(); let q = 1080, stop = false;
  D.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.q) { q = +b.dataset.q; D.querySelectorAll('[data-q]').forEach(x => x.setAttribute('aria-pressed', x === b)); } if (b.id === 'x') { stop = true; D.close(); }
    if (b.id === 'ok') { b.disabled = true; $('#q').outerHTML = '<progress id="pg" max="1" value="0" aria-label="Avancement"></progress><p id="ps">Rendu image par image…</p>'; exporting = true; const T0 = t;
      try { const f = Math.min(1, q / Math.min(S.w, S.h)), w = Math.round(S.w * f / 2) * 2, h = Math.round(S.h * f / 2) * 2; eng.size(w, h); const r = await exportVideo({ w, h, fps:FPS, dur:total(), canvas:$('#cv'), frame:exact, mix, mbps:q === 1080 ? 14 : 8, cancelled:() => stop, onProgress:p => { $('#pg').value = p; } }); if (r) { window.__last = r; $('#ps').textContent = `Vidéo prête, ${(r.blob.size / 1e6).toFixed(1)} Mo.`; b.disabled = false; b.textContent = 'Enregistrer'; b.id = 'sv'; $('#sv').onclick = async e => { e.stopPropagation(); try { await save(r.blob, fname('.mp4')); } catch (e) { $('#ps').textContent = e.message || 'Enregistrement annulé.'; } }; } }
      catch (e) { console.error(e); if ($('#ps')) $('#ps').textContent = `L’export a échoué : ${e.message}`; } finally { exporting = false; t = T0; setSize(); } } }; D.oncancel = () => stop = true; }

/* ---------- démarrage ---------- */
async function img(u) { const i = new Image(); i.src = u; await i.decode(); return i; }
async function makeThumbs() {
  const keep = S, kt = t, base = { w:960, h:540, clips:[{ id:'_b', type:'image', media:'_th', start:0, dur:9, ...VIS(), lane:5 }] }; const v = videoOf({ id:'_v', media:'demo' }), c = new OffscreenCanvas(960, 540); if (v.readyState < 2) await once(v, 'loadeddata'); const s = once(v, 'seeked'); v.currentTime = 1.5; await s; c.getContext('2d').drawImage(v, 0, 0, 960, 540); M.set('_th', { id:'_th', kind:'image', cv:c, w:960, h:540, tex:eng.tex() }); eng.upload(M.get('_th').tex, c); demoFrame = c; exporting = true; S = base; eng.size(320, 180); const cv = $('#cv'), snap = () => cv.toDataURL('image/jpeg', .82);
  for (const f of FX) { S.clips.length = 1; if (f.prev) for (let i = 0; i < 6; i++) { S.clips[0].x = -90 + i * 18; render(0); } S.clips[1] = { id:'_f', type:'fx', fx:f.id, start:0, dur:1, lane:0, amt:1 }; render({ twist:.5, pixel:.4, whip:.45, black:.45, wave:.22, bolt:.36, strobe:.1, glitch:.12 }[f.id] ?? .14); S.clips[0].x = 0; thumbs[f.id] = snap(); }
  LOOKS.forEach(([, a], i) => { S.clips.length = 1; S.clips[0].adj = a; render(0); thumbs['l_' + i] = snap(); }); for (const [k] of STYLES) thumbs['t_' + k] = textCanvas({ id:'_t', style:k, text:k === 'sous' ? 'Sous-titre' : 'ABC', color:'#ffffff', anim:'none' }).toDataURL();
  for (const [k, s] of Object.entries(SPR)) { const z = s.img.width / s.cols, i = k === 'boom' ? 7 : k === 'debris' ? 9 : 2, q = document.createElement('canvas'); q.width = q.height = 200; const e = k === 'boom' || k === 'debris' ? 55 : 0; q.getContext('2d').drawImage(s.img, i % s.cols * z, (i / s.cols | 0) * z, z, z, -e, -e, 200 + 2 * e, 200 + 2 * e); thumbs['s_' + k] = q.toDataURL(); }
  M.delete('_th'); RT.clear(); S = keep; t = kt; exporting = false; setSize();
}
function demo() {
  pname = 'Démo volcan'; S = { w:1920, h:1080, demo:true, clips:[], off:[] }; const k = (type, name, lane, start, dur, o = {}) => S.clips.push({ id:uid(), type, name, lane, start, dur, ...o }), fx = (id, lane, start, dur, amt = 1) => k('fx', FX.find(f => f.id === id).name, lane, start, dur, { fx:id, amt });
  k('video', 'Volcan', 5, 0, 4, { ...VIS(), media:'demo', in:0, speed:.75, vol:0, adj:{ contraste:.12, saturation:.12, vignette:.3 } });
  k('sprite', 'Explosion', 4, 1, 1.6, { ...VIS(), sprite:'boom', y:-230, scale:1.05 }); k('sprite', 'Débris de lave', 3, 1.05, 1.5, { ...VIS(), sprite:'debris', y:-200 });
  k('text', 'CRAFTOS', 2, 1.35, 2.65, { ...VIS(), text:'CRAFTOS', style:'chrome', anim:'slam', color:'#ffffff', y:210, scale:1.05 });
  fx('embers', 1, 0, 1, .8); fx('wave', 0, 1, .8); fx('flash', 1, 1, .3, .8); fx('shake', 1, 1.48, .5); fx('embers', 1, 2, 2); sel = null; t = 1.75; commit();
}
/* ---------- lumière d'ambiance : le fond prend les couleurs de l'image ---------- */
const amb = $('#amb').getContext('2d'); setInterval(() => { if (exporting || document.hidden) return; amb.globalAlpha = .3; amb.drawImage($('#cv'), 0, 0, 24, 14); }, 120);
async function boot() {
  for (const [k, i] of Object.entries({ undo:'undo', redo:'redo', play:'play', split:'cut', dup:'dup', del:'del' })) $('#' + k).innerHTML = I[i]; document.querySelectorAll('[data-i]').forEach(e => e.innerHTML = I[e.dataset.i]);
  const t0 = performance.now(); try { eng = new Engine($('#cv')); } catch (e) { $('#intro').classList.add('bye'); return say('CRAFTOS a besoin de WebGL2. Active l’accélération graphique ou change de navigateur.', 1e9); }
  drawRail(); fetch('/craft-apps/manifest.json').then(r => r.ok ? r.json() : null).then(j => { if (j && typeof j === 'object') { TOOLS = j; drawRail(); library(); } }).catch(() => {});
  G = await (await fetch('assets/glyphs.json')).json(); G.img = {}; await Promise.all([...['chrome','lave','jaune','emeraude'].map(async k => G.img[k] = await img(`assets/${k}.webp`)), ...Object.entries(SPR).map(async ([k, s]) => { s.img = await img(`assets/${k}.webp`); s.tex = eng.tex(); eng.upload(s.tex, s.img, true); }), document.fonts.load('40px "Dela Gothic One"').catch(() => {}), document.fonts.load('600 40px Onest').catch(() => {})]);
  const db = await (await fetch('assets/volcan.mp4')).blob(); await loadMedia({ id:'demo', name:'Volcan (démo)', blob:new Blob([db], { type:'video/mp4' }) });
  await makeThumbs().catch(e => { console.error(e); exporting = false; });
  const id = await tx('proj', 'readonly', s => s.get('last')); let ok = false; if (id) ok = await openProj(id).catch(e => (console.error(e), false)); if (!ok) { demo(); $('#pname').value = pname; }
  library(); setSize(); ui(); zoomAll(true); await new Promise(r => setTimeout(r, Math.max(0, 1500 - (performance.now() - t0)))); $('#intro').classList.add('bye'); setTimeout(() => $('#intro').remove(), 700); document.body.dataset.ready = 1;
}
$('#undo').onclick = () => travel(-1); $('#redo').onclick = () => travel(1); $('#play').onclick = () => toggle(); $('#split').onclick = split; $('#dup').onclick = dup; $('#del').onclick = del; $('#snap').onclick = stillShot; $('#export').onclick = exportDlg; $('#home').onclick = home; $('#zall').onclick = () => zoomAll();
$('#pname').onchange = e => { pname = e.target.value.trim() || 'Sans titre'; e.target.value = pname; after(); }; $('#pname').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('#format').onchange = e => { if (e.target.value === 'media') { const m = M.get((cur() || S.clips.find(c => c.lane === 5))?.media); if (!m?.w) { setSize(); return say('Sélectionne d’abord une photo ou une vidéo.'); } const k = Math.min(1, 4096 / Math.max(m.w, m.h)); S.w = Math.round(m.w * k / 2) * 2; S.h = Math.round(m.h * k / 2) * 2; } else [S.w, S.h] = e.target.value.split('x').map(Number); commit(); setSize(); };
$('#zoom').oninput = e => zoomTo(8 * Math.exp(e.target.value / 100 * Math.log(75)), true); $('#file').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files]); }); addEventListener('paste', e => { if (e.clipboardData.files.length) importFiles([...e.clipboardData.files]); });
addEventListener('keydown', e => { const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (c && k === 'k') { e.preventDefault(); if (!$('#cmd').open && !$('#dlg').open) cmdOpen(); return; } if (e.target.matches('textarea,input[type=text],select') || $('#dlg').open || $('#cmd').open || !$('#proj').hidden || !$('#craft').hidden) return; let u = true; if (k === ' ') toggle(); else if (c && k === 'z') travel(e.shiftKey ? 1 : -1); else if (c && k === 'y') travel(1); else if (c && k === 'd') dup(); else if (k === 's' && !c) split(); else if (k === 'delete' || k === 'backspace') del(); else if (k === 'escape') { setTool(null); inspector(); } else if ((k === 'arrowleft' || k === 'arrowright') && !e.target.matches('input')) { toggle(false); t = clamp(t + (k === 'arrowleft' ? -1 : 1) / FPS, 0, total() - 1 / FPS); clock(); draw(); } else u = false; if (u) { e.preventDefault(); if (k === ' ') e.target.blur?.(); } });
addEventListener('keyup', e => { if (e.key === ' ' && e.target.matches('button')) e.preventDefault(); });
const ro = new ResizeObserver(() => { fit(); timeline(); library(); }); boot().then(() => { ro.observe($('#stage')); });
window.__craftos = { get S() { return S; }, set t(v) { t = v; clock(); draw(); }, get seg() { return segState; }, get sel() { return cur(); } };
