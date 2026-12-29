// Export MP4 image par image avec WebCodecs, son compris.
import { Muxer, ArrayBufferTarget } from './mp4-muxer.mjs';
async function pick(list, api) { for (const c of list) { try { if ((await api.isConfigSupported(c.cfg)).supported) return c; } catch {} } }
export async function exportVideo({ w, h, fps, dur, frame, canvas, mix, mbps = 12, onProgress, cancelled }) {
  if (!('VideoEncoder' in self)) throw new Error("Ce navigateur ne sait pas encoder de vidéo. Ouvre CRAFTOS dans Chrome, Edge ou Safari récent.");
  const base = { width: w, height: h, bitrate: mbps * 1e6, framerate: fps };
  const V = await pick([...['avc1.640033','avc1.640028','avc1.4d0028','avc1.42e01f'].map(c => ({ mux: 'avc', cfg: { ...base, codec: c, avc: { format: 'avc' } } })), { mux: 'vp9', cfg: { ...base, codec: 'vp09.00.40.08' } }], VideoEncoder);
  if (!V) throw new Error("Aucun encodeur vidéo disponible à cette taille. Essaie en 720p.");
  const rate = 48000, au = mix ? await mix(rate) : null;
  const A = au && 'AudioEncoder' in self ? await pick([['aac','mp4a.40.2'],['opus','opus']].map(([mux, codec]) => ({ mux, cfg: { codec, sampleRate: rate, numberOfChannels: 2, bitrate: 192000 } })), AudioEncoder) : null;
  const target = new ArrayBufferTarget(); let err;
  const mux = new Muxer({ target, fastStart: 'in-memory', video: { codec: V.mux, width: w, height: h, frameRate: fps }, ...(A && { audio: { codec: A.mux, sampleRate: rate, numberOfChannels: 2 } }) });
  const ve = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => err = e }); ve.configure(V.cfg);
  const n = Math.max(1, Math.round(dur * fps));
  try {
    for (let i = 0; i < n; i++) {
      if (err) throw err; if (cancelled()) return null;
      await frame(i / fps);
      const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); ve.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close();
      while (ve.encodeQueueSize > 4 && !err) await new Promise(r => setTimeout(r, 4));
      onProgress((i + 1) / n);
    }
    await ve.flush(); if (err) throw err;
    if (A) {
      const ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: e => err = e }); ae.configure(A.cfg);
      const L = au.getChannelData(0), Rr = au.getChannelData(1), step = 4800;
      for (let i = 0; i < L.length; i += step) { const k = Math.min(step, L.length - i), d = new Float32Array(k * 2); d.set(L.subarray(i, i + k)); d.set(Rr.subarray(i, i + k), k); const a = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / rate), data: d }); ae.encode(a); a.close(); }
      await ae.flush(); ae.close(); if (err) throw err;
    }
    mux.finalize(); return { blob: new Blob([target.buffer], { type: 'video/mp4' }), codec: V.mux, audio: A?.mux };
  } finally { if (ve.state !== 'closed') ve.close(); }
}
