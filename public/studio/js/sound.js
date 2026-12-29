// Sons synthétisés, détection de beat et utilitaires audio.
export const SOUNDS = [['boom','Boom',1.6],['whoosh','Whoosh',.7],['riser','Montée',2],['hit','Impact',.5],['glitch','Glitch',.4]];
export async function synth(id) {
  const dur = SOUNDS.find(s => s[0] === id)[2], sr = 44100, n = sr * dur | 0, d = new Float32Array(n); let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, u = i / n, w = Math.random() * 2 - 1; let v = 0;
    if (id === 'boom') { ph += (130 * Math.exp(-t * 7) + 34) / sr; lp += (w - lp) * .05; v = Math.sin(ph * 6.283) * Math.exp(-t * 2.6) + lp * 2.2 * Math.exp(-t * 4); }
    if (id === 'hit') { ph += (210 * Math.exp(-t * 26) + 48) / sr; v = Math.sin(ph * 6.283) * Math.exp(-t * 9) + w * Math.exp(-t * 60) * .7; }
    if (id === 'whoosh') { const e = Math.sin(Math.PI * u) ** 2; lp += (w - lp) * (.02 + .3 * e); v = lp * e * 1.6; }
    if (id === 'riser') { ph += (110 + 900 * u * u) / sr; lp += (w - lp) * (.02 + .5 * u); v = ((ph % 1) * 2 - 1) * .3 * u + lp * u * u; }
    if (id === 'glitch') { const k = Math.floor(t * 34); v = (Math.sin(k * 91.7) > 0 ? Math.sign(Math.sin(t * 6.283 * (200 + 1900 * Math.abs(Math.sin(k * 12.9))))) : w) * .4 * (1 - u); }
    d[i] = Math.tanh(v * 1.2) * .9 * Math.min(1, (n - i) / 400); }
  const b = new DataView(new ArrayBuffer(44 + n * 2)), s = (o, x) => [...x].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0,'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8,'WAVEfmt '); b.setUint32(16,16,true); b.setUint16(20,1,true); b.setUint16(22,1,true); b.setUint32(24,sr,true); b.setUint32(28,sr*2,true); b.setUint16(32,2,true); b.setUint16(34,16,true); s(36,'data'); b.setUint32(40,n*2,true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, d[i] * 32767, true); return new Blob([b], { type: 'audio/wav' });
}
export async function decode(blob, rate = 48000) { return new OfflineAudioContext(2, 1, rate).decodeAudioData(await blob.arrayBuffer()); }
export function beats(buf) {
  const x = buf.getChannelData(0), sr = buf.sampleRate, H = 512, E = []; let lp = 0;
  for (let i = 0; i + H <= x.length; i += H) { let e = 0; for (let j = 0; j < H; j++) { lp += (x[i + j] - lp) * .025; e += lp * lp; } E.push(e / H); }
  const fl = E.map((e, i) => Math.max(0, Math.sqrt(e) - Math.sqrt(E[i - 2] ?? 0))), out = [], W = 43;
  for (let i = 0; i < fl.length; i++) { let m = 0, c = 0; for (let j = Math.max(0, i - W); j < Math.min(fl.length, i + W); j++) { m += fl[j]; c++; } if (fl[i] > m / c * 2.2 && fl[i] > .008 && fl[i] >= (fl[i-1] ?? 0) && fl[i] >= (fl[i+1] ?? 0)) { const t = i * H / sr; if (!out.length || t - out.at(-1) > .24) out.push(+t.toFixed(3)); } }
  return out;
}
export function peaks(buf, n = 400) { const x = buf.getChannelData(0), k = Math.max(1, x.length / n | 0), o = []; for (let i = 0; i < n; i++) { let m = 0; for (let j = i * k; j < (i + 1) * k; j += 8) m = Math.max(m, Math.abs(x[j] || 0)); o.push(+m.toFixed(2)); } return o; }
