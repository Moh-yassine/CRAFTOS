// Modèles et décors 3D rendus en direct, puis composés comme les autres clips.
let T, R, pm, room; const items = new Map(), envs = new Map(), RAD = Math.PI / 180;
let up; const boot = () => up ||= start(); async function start() {
  T = await import('./three.mjs');
  R = new T.WebGLRenderer({ alpha:true, antialias:true, preserveDrawingBuffer:true, powerPreference:'high-performance' }); R.setPixelRatio(1); R.setClearColor(0, 0);
  pm = new T.PMREMGenerator(R); room = pm.fromScene(new T.RoomEnvironment(), .04).texture;
}
const pic = async (blob, srgb) => { const t = new T.Texture(await createImageBitmap(blob, { imageOrientation:'flipY' })); t.flipY = false; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t; };
const stage = o => { const s = new T.Scene(), g = new T.Group(), cam = new T.PerspectiveCamera(28, 1, .01, 100), key = new T.DirectionalLight(0xfff1e0, 1.6); key.position.set(-2, 3, 4); g.add(o); s.add(g, key); const b = new T.Box3().setFromObject(o), c = b.getCenter(new T.Vector3()); let r = b.getSize(new T.Vector3()).length() / 2 || 1; o.position.sub(c); o.scale.multiplyScalar(1 / r); o.position.multiplyScalar(1 / r); cam.position.z = 1.03 / Math.sin(14 * RAD); return { s, g, cam, key }; };
async function build(m, shape) {
  if (m.kind === 'model') { const G = await new T.GLTFLoader().parseAsync(await m.blob.arrayBuffer(), ''); const o = G.scene; o.updateMatrixWorld(true); return stage(o); }
  if (m.kind === 'pano') { const t = await pic(m.blob, true); t.repeat.x = -1; const s = new T.Scene(), b = new T.Mesh(new T.SphereGeometry(10, 96, 48), new T.MeshBasicMaterial({ map:t, side:T.BackSide, toneMapped:false })); s.add(b); return { s, pano:1, cam:new T.PerspectiveCamera(70, 1, .1, 50) }; }
  const f = m.ph?.maps || {}, mat = new T.MeshStandardMaterial({ map:await pic(m.blob, true), roughness:f.grain ? 1 : .7, side:T.DoubleSide }); if (f.relief) mat.normalMap = await pic(f.relief); if (f.grain) mat.roughnessMap = await pic(f.grain);
  const geo = { cube:() => new T.BoxGeometry(1, 1, 1), sphere:() => new T.SphereGeometry(.7, 96, 64), cyl:() => new T.CylinderGeometry(.5, .5, 1.3, 96), mur:() => new T.PlaneGeometry(1.6, 1) }[shape]();
  if (shape === 'sphere') for (const k of ['map','normalMap','roughnessMap']) mat[k]?.repeat.set(2, 1);
  return stage(new T.Mesh(geo, mat));
}
const id = (m, c) => m.id + '|' + (c.shape || '');
/** Prépare un clip 3D ; le résultat est gardé tant que la page est ouverte. */
export function prep(m, c, done) {
  const k = id(m, c); let e = items.get(k); if (!e) { e = {}; e.p = (async () => { await boot(); Object.assign(e, await build(m, c.shape)); e.ok = 1; })(); items.set(k, e); if (done) e.p.then(done, x => { e.bad = 1; console.error(x); done(x); }); } return e;
}
/** Lumière d'un décor, pour éclairer les modèles posés devant. */
export function light(m, done) {
  let e = envs.get(m.id); if (!e) { e = {}; envs.set(m.id, e); e.p = (async () => { await boot(); let t; if (m.ph?.maps?.lumiere) { const d = new T.HDRLoader().parse(await m.ph.maps.lumiere.arrayBuffer()); t = new T.DataTexture(d.data, d.width, d.height, T.RGBAFormat, d.type); t.minFilter = t.magFilter = T.LinearFilter; t.flipY = true; } else { t = await pic(m.blob, true); } t.mapping = T.EquirectangularReflectionMapping; t.needsUpdate = true; e.tex = pm.fromEquirectangular(t).texture; t.dispose(); })().then(() => done?.(), x => { console.error(x); done?.(); }); } return e;
}
export const key = (c, x, w, h, env, m) => [id(m, c), c.ry, c.rx, c.fov, c.lum, c.spin ? x * c.spin : 0, w, h, env?.id || 0, env?.ry || 0].join();
/** Rend le clip dans le canevas 3D commun. x : temps dans le clip ; env : { tex, id, ry }. */
export function draw(m, c, x, w, h, env) {
  const e = items.get(id(m, c)); if (!e?.ok) return null; if (R.domElement.width !== w || R.domElement.height !== h) R.setSize(w, h, false);
  const ry = ((c.ry || 0) + (c.spin || 0) * x) * RAD, rx = (c.rx || 0) * RAD; e.cam.aspect = w / h;
  if (e.pano) { e.cam.fov = Math.min(110, c.fov || 70) * Math.min(1, 1.2 / Math.max(.5, w / h) * 1.2); e.cam.rotation.set(rx, -ry, 0, 'YXZ'); R.toneMapping = T.NoToneMapping; }
  else { e.g.rotation.set(rx, ry, 0, 'XYZ'); R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1; e.s.environment = env?.tex || room; e.s.environmentRotation.y = env?.tex ? (env.ry || 0) * RAD : 0; e.s.environmentIntensity = (c.lum ?? 1) * (env?.tex ? 1.1 : .9); e.key.intensity = (c.lum ?? 1) * (env?.tex ? .4 : 1.6); }
  e.cam.updateProjectionMatrix(); R.render(e.s, e.cam); return R.domElement;
}
