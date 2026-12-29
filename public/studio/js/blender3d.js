// Page Blender : la vue en direct de l'application, Claude à côté, et l'envoi du rendu dans le montage.
import { exportVideo } from './export.js'; import { L, think } from './local.js';
const api = async (r, body) => { const x = await fetch('/api/blender/' + r, body ? { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) } : undefined), j = await x.json().catch(() => ({ ok:false, error:`réponse illisible (${x.status})` })); if (!j.ok) throw new Error(j.error || `erreur ${x.status}`); return j; };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const MAT = `import bpy
def craftos_mat(name, color, metal=0.0, rough=0.4, glow=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if glow:
        e = b.inputs.get('Emission Color') or b.inputs.get('Emission')
        e.default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = glow
    return m
def craftos_studio(back=(.02, .025, .04), power=1.0):
    s = bpy.context.scene
    w = s.world or bpy.data.worlds.new('Studio')
    s.world = w
    w.use_nodes = True
    t = w.node_tree
    t.nodes.clear()
    N = {k: t.nodes.new('ShaderNode' + k) for k in ('OutputWorld', 'MixShader', 'LightPath', 'TexCoord', 'Mapping', 'TexWave', 'ValToRGB', 'Background')}
    b = t.nodes.new('ShaderNodeBackground')
    b.inputs[0].default_value = (*back, 1)
    N['Mapping'].inputs['Rotation'].default_value = (.5, .9, .2)
    N['TexWave'].inputs['Scale'].default_value = .55
    N['TexWave'].inputs['Distortion'].default_value = 2.5
    e = N['ValToRGB'].color_ramp.elements
    e[0].position, e[0].color = .35, (.03, .04, .07, 1)
    e[1].position, e[1].color = .8, (1, .97, .92, 1)
    N['Background'].inputs[1].default_value = power
    for a, i, c, j in ((N['TexCoord'], 'Generated', N['Mapping'], 'Vector'), (N['Mapping'], 'Vector', N['TexWave'], 'Vector'), (N['TexWave'], 'Fac', N['ValToRGB'], 'Fac'), (N['ValToRGB'], 'Color', N['Background'], 'Color')):
        t.links.new(a.outputs[i], c.inputs[j])
    t.links.new(N['LightPath'].outputs['Is Camera Ray'], N['MixShader'].inputs[0])
    t.links.new(N['Background'].outputs[0], N['MixShader'].inputs[1])
    t.links.new(b.outputs[0], N['MixShader'].inputs[2])
    t.links.new(N['MixShader'].outputs[0], N['OutputWorld'].inputs['Surface'])
`;
const LIGHT = `import bpy, math
from mathutils import Vector
s = bpy.context.scene
for o in [o for o in s.objects if o.type == 'LIGHT']:
    bpy.data.objects.remove(o)
pts = [o.matrix_world @ Vector(c) for o in s.objects if o.type in {'MESH', 'FONT', 'CURVE'} for c in o.bound_box] or [Vector((-1, -1, 0)), Vector((1, 1, 2))]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
c, r = (lo + hi) / 2, max(1.0, min(20.0, (hi - lo).length / 2))
for name, d, power, col, size in [('Principale', (-1.4, -1.8, 1.8), 130, (1, .93, .84), 1.6), ('Contour bleu', (1.8, 1.2, 1.2), 190, (.35, .6, 1), 1.0), ('Contour chaud', (-1.8, 1.4, .5), 120, (1, .42, .2), 1.0)]:
    l = bpy.data.lights.new(name, 'AREA')
    l.energy, l.color, l.size = power * r * r, col, size * r
    o = bpy.data.objects.new(name, l)
    s.collection.objects.link(o)
    o.location = c + Vector(d) * r
    o.rotation_euler = (c - o.location).to_track_quat('-Z', 'Y').to_euler()
craftos_studio()
`;
const IDEAS = ['Un logo « CRAFTOS » en lettres chromées qui tournent lentement', 'Un diamant géant qui flotte et tourne en boucle', 'Une chaîne en or qui tombe et se balance', 'Des cubes néon qui explosent depuis le centre'];
const system = v => `Tu es Claude, installé dans CRAFTOS, un logiciel de montage de clips. Tu construis des scènes dans Blender ${v} en écrivant du Python bpy. Réponds en français : une ou deux phrases simples pour dire ce que tu fais, puis UN SEUL bloc \`\`\`python. Si la personne pose juste une question, réponds sans code.
Règles du code : seuls import bpy, bmesh, math, mathutils, random, numpy, colorsys, itertools sont permis. Pas de fichiers, de réseau, d'attributs commençant par _, de getattr, de bpy.app, de bpy.utils, de drivers, ni de bpy rangé dans une variable. Travaille avec bpy.data quand c'est possible, donne des noms français clairs aux objets.
Le code s'exécute sur la scène actuelle : modifie ce qui existe quand on te le demande, ne vide la scène que si on repart de zéro (le cube de départ « Cube » peut être supprimé). Objet principal près de l'origine, taille 2 à 4 unités. La face avant regarde vers -Y (un texte se met debout avec rotation X = 90°). Mets toujours au moins trois lumières de zone. Appelle craftos_studio((r,g,b) du fond sombre, puissance 0.6 à 1.5) pour le monde : elle existe déjà et donne des reflets, sans elle le chrome et l'or sont noirs. Style : clip de rap, contrastes forts, chrome, lave, néon, or, belles matières Principled BSDF, biseaux, ombrage lisse. Budget : moins de 400 000 faces.
La fonction craftos_mat(name, (r,g,b), metal, rough, glow) existe déjà et marche avec toutes les versions : utilise-la pour les matières (glow entre 1 et 4, au-delà la couleur devient blanche). Vérifie les noms d'entrées avant d'en utiliser d'autres. Animations : clés sur frame_start à frame_end, 48 à 96 images, en boucle si possible. Dans Blender 5, les courbes d'une action ne sont plus dans action.fcurves : pour l'interpolation, règle plutôt bpy.context.preferences.edit.keyframe_new_interpolation_type avant de poser les clés.`;
let E, X, st = null, chat = [], busy = '', on = false, cam = false, seq = 0, drag = null, pend = null, shot = '', mode = 'video', alpha = true, eng = '', stop = false;
const q = s => E.querySelector(s);
export async function openBlender(ctx) {
  X = ctx; E = ctx.el; E.hidden = false; on = true; if (!E.firstElementChild) build(); await refresh(); loop();
}
function build() {
  E.innerHTML = `<header><button class="txt" id="bb">Retour au montage</button><b><i class="dot"></i>Blender</b><span id="bfile"></span><span class="gap"></span><button class="txt" id="bundo" title="Annuler dans Blender">Annuler</button><button class="txt" id="blight">Éclairage studio</button><button class="go" id="bsend">Envoyer dans le montage</button></header>
  <main id="bview" class="pan"><img id="bimg" alt="Vue de la scène Blender" draggable="false"><div id="bempty"></div><div id="btools"><button class="txt" data-b="fit">Cadrer</button><button class="txt" data-b="cam" aria-pressed="false">Caméra</button><input type="range" id="bt" min="0" max="1" step=".001" value="0" aria-label="Avancer dans l’animation"><output id="bf"></output></div></main>
  <aside class="pan" id="bchat"><h2>Claude</h2><div class="chat" id="blog" aria-live="polite"></div><div id="bask"><textarea id="bq" rows="3" placeholder="Dis ce que tu veux voir dans Blender" aria-label="Demande à Claude"></textarea><button class="wide" id="bgo">Construire</button></div></aside>`;
  q('#bb').onclick = () => { on = false; E.hidden = true; }; q('#bgo').onclick = () => busy ? 0 : ask(q('#bq').value); q('#bq').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy) ask(q('#bq').value); } };
  q('#bundo').onclick = () => job('Annulation', async () => { st.scene = (await api('undo', {})).scene; }); q('#blight').onclick = () => job('Éclairage', async () => { st.scene = (await api('run', { code:MAT + LIGHT })).scene; }); q('#bsend').onclick = send;
  q('#btools').onclick = e => { const b = e.target.closest('[data-b]'); if (!b) return; if (b.dataset.b === 'fit') look({ fit:true }); else look({ camera:!cam }); };
  q('#bt').oninput = e => { e.target.style.setProperty('--v', e.target.value * 100 + '%'); look({ at:+e.target.value }); };
  const v = q('#bview'); v.onpointerdown = e => { if (e.target.closest('#btools,#bempty') || !st?.connected) return; drag = { x:e.clientX, y:e.clientY, pan:e.shiftKey || e.button > 0 }; v.setPointerCapture(e.pointerId); }; v.onpointermove = e => { if (!drag) return; const d = [e.clientX - drag.x, e.clientY - drag.y]; drag.x = e.clientX; drag.y = e.clientY; look(drag.pan ? { pan:d } : { orbit:d }); }; v.onpointerup = v.onpointercancel = () => drag = null; v.oncontextmenu = e => e.preventDefault(); v.addEventListener('wheel', e => { if (!st?.connected) return; e.preventDefault(); look({ zoom:e.deltaY }); }, { passive:false });
  q('#blog').onclick = e => { const b = e.target.closest('[data-idea]'); if (b) ask(IDEAS[b.dataset.idea]); }; q('#bempty').onclick = e => { if (e.target.closest('#bopen')) connect(); };
}
async function refresh() { try { st = await api('status'); } catch { st = { off:true }; } eng = st.claude ? 'claude' : L.ia ? 'kie' : ''; paint(); }
function paint() {
  const c = st?.connected, s = st?.scene; E.classList.toggle('live', !!c); q('#bfile').textContent = c ? `${s.file} · ${s.total} objet${s.total > 1 ? 's' : ''}` : ''; for (const i of ['#bsend','#blight','#bundo']) q(i).disabled = !c || !!busy;
  q('#bempty').hidden = !!c; if (!c) q('#bempty').innerHTML = busy ? `<h2>${esc(busy)}…</h2><p>La fenêtre de Blender s’ouvre à côté. Laisse-la ouverte.</p>` : st?.off ? '<h2>Blender se branche sur ton Mac</h2><p>Lance CRAFTOS avec « npm run dev » pour ouvrir ton Blender ici.</p>' : st?.installed ? '<h2>Ouvre ton Blender ici</h2><p>CRAFTOS lance l’application et s’y relie tout seul.</p><button class="wide" id="bopen">Ouvrir Blender</button>' : '<h2>Blender n’est pas trouvé</h2><p>Installe-le dans le dossier Applications, puis reviens ici. <a href="https://www.blender.org/download/" target="_blank" rel="noopener">Télécharger Blender</a></p>';
  q('#blog').innerHTML = (chat.length ? chat.map(m => `<div class="${m.me ? 'me' : m.err ? 'err' : ''}">${esc(m.text)}${m.code ? `<details><summary>Voir le code</summary><pre>${esc(m.code)}</pre></details>` : ''}</div>`).join('') : `<p>${eng ? 'Décris une scène et je la construis dans Blender sous tes yeux.' : 'Il me faut Claude Code sur ce Mac, ou ta clé Kie.ai dans .env.local.'}</p>${eng && c ? IDEAS.map((t, i) => `<button class="tog" data-idea="${i}">${t}</button>`).join('') : ''}`) + (busy && c ? `<p class="wait">${esc(busy)}…</p>` : ''); q('#blog').scrollTop = 1e6; q('#bchat h2').textContent = eng === 'kie' ? 'IA (Kie.ai)' : 'Claude';
  q('#bgo').disabled = !c || !eng || !!busy; q('#bgo').textContent = busy && c ? 'Au travail…' : 'Construire'; if (c) q('#bf').textContent = `${st.scene.frame} / ${st.scene.frames[1]}`;
}
async function job(name, f) { if (busy) return; busy = name; paint(); try { await f(); } catch (e) { chat.push({ err:1, text:`Ça n’a pas marché : ${e.message}` }); } busy = ''; paint(); look({}); }
async function connect() { busy = 'Ouverture de Blender'; paint(); try { const r = await api('open', {}); st = { ...st, connected:true, scene:r.scene }; busy = ''; paint(); look({ fit:true }); } catch (e) { busy = ''; paint(); q('#bempty').insertAdjacentHTML('beforeend', `<p class="err">${esc(e.message)}</p>`); } }
/* une seule demande d'image à la fois : les gestes en attente se cumulent */
function look(o) { pend ||= {}; for (const k in o) pend[k] = Array.isArray(o[k]) && pend[k] ? [pend[k][0] + o[k][0], pend[k][1] + o[k][1]] : k === 'zoom' && pend.zoom ? pend.zoom + o[k] : o[k]; pull(); }
let flying = false, fails = 0; async function pull() {
  if (flying || !st?.connected || !on) return; flying = true; const o = pend || {}; pend = null; const r = q('#bview').getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 1.5, 1400 / r.width) * (drag ? .6 : 1);
  try { const j = await api('view', { ...o, w:Math.round(r.width * k), h:Math.round(r.height * k) }); fails = 0; shot = j.jpg; cam = j.camera; q('#bimg').src = 'data:image/jpeg;base64,' + j.jpg; q('[data-b=cam]').setAttribute('aria-pressed', cam); const [a, z] = st.scene.frames; q('#bf').textContent = `${j.frame} / ${z}`; if (document.activeElement !== q('#bt') || !pend) { const v = z > a ? Math.max(0, Math.min(1, (j.frame - a) / (z - a))) : 0; q('#bt').value = v; q('#bt').style.setProperty('--v', v * 100 + '%'); } }
  catch (e) { if (/fermé|coupé/.test(e.message) || ++fails > 5) { st.connected = false; paint(); } } flying = false; if (pend) pull();
}
async function loop() { const me = ++seq; while (on && me === seq) { if (st?.connected && !document.hidden && !drag && !busy.startsWith('Rendu')) { await pull(); } else if (st && !st.connected && !st.off && !busy) { const s = await api('status').catch(() => null); if (s?.connected) { st = s; paint(); look({ fit:true }); } } await new Promise(r => setTimeout(r, st?.connected ? 500 : 2500)); } }
/* ---------- Claude ---------- */
const split = t => { const m = t.match(/```(?:python|py)?\s*\n([\s\S]*?)```/); return { text:t.replace(/```[\s\S]*?(```|$)/g, '').trim(), code:m?.[1].trim() }; };
async function ask(txt) {
  txt = txt.trim(); if (!txt || !st?.connected || !eng) return; q('#bq').value = ''; const past = chat.filter(m => !m.err).slice(-6).map(m => `${m.me ? 'La personne' : 'Toi'} : ${m.text}${m.code ? `\n[code exécuté]\n${m.code.slice(0, 5000)}` : ''}`).join('\n\n'); chat.push({ me:1, text:txt }); busy = 'Claude réfléchit'; if (eng === 'kie') busy = 'L’IA réfléchit'; paint();
  try { let scene = (await api('status')).scene, extra = ''; for (let i = 0; i < 3; i++) {
      const prompt = `Scène actuelle : ${JSON.stringify(scene).slice(0, 9000)}\n\n${past ? `Échanges précédents :\n${past}\n\n` : ''}Demande : ${txt}${extra}`, sys = system(scene.version), out = eng === 'claude' ? (await api('claude', { system:sys, prompt, jpg:shot })).text : await think(sys, prompt), r = split(out);
      if (!r.code) { chat.push({ text:r.text || 'Rien à changer.' }); break; } busy = 'Construction dans Blender'; paint();
      try { const d = await api('run', { code:MAT + r.code }); st.scene = d.scene; chat.push({ text:r.text || 'C’est construit.', code:r.code }); break; } catch (e) { if (i === 2) throw e; busy = 'Correction du code'; paint(); st.scene = scene = (await api('status')).scene; extra = `\n\nTon code précédent a échoué. Une partie a pu s'exécuter.\nErreur : ${e.message} (le numéro de ligne compte ${MAT.split('\n').length - 1} lignes ajoutées avant ton code)\nCode :\n${r.code}\nDonne le code complet corrigé.`; } } }
  catch (e) { chat.push({ err:1, text:/authenti|signed in|log ?in|invalid api key/i.test(e.message) ? 'Claude Code n’est pas connecté à ton compte. Ouvre le Terminal, tape « claude », connecte-toi, puis réessaie.' : `Ça n’a pas marché : ${e.message}` }); } busy = ''; paint(); look({});
}
/* ---------- rendu vers le montage ---------- */
function send() {
  const D = X.dlg, [a, b] = st.scene.frames, n = Math.min(600, b - a + 1); const draw = () => { D.innerHTML = `<h2>Envoyer dans le montage</h2><h3>Quoi</h3><div class="chips"><button data-m="video" aria-pressed="${mode === 'video'}">L’animation (${(n / st.scene.fps).toFixed(1)} s)</button><button data-m="image" aria-pressed="${mode === 'image'}">Une image</button></div><h3>Fond</h3><div class="chips"><button data-a="1" aria-pressed="${alpha}">Transparent</button><button data-a="" aria-pressed="${!alpha}">Celui de Blender</button></div><p class="mut" id="bp">Le rendu garde l’angle que tu vois.</p><div class="acts"><button class="txt" data-x="1">Fermer</button><button class="go" data-go="1">Lancer le rendu</button></div>`; }; draw(); D.oncancel = () => stop = true; stop = false; D.showModal();
  D.onclick = async e => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.m) { mode = t.dataset.m; draw(); } if (t.dataset.a !== undefined) { alpha = !!t.dataset.a; draw(); } if (t.dataset.x) { stop = true; D.close(); } if (!t.dataset.go) return; t.disabled = true; busy = 'Rendu en cours'; paint();
    try { await render(m => { const p = D.querySelector('#bp'); if (p) p.textContent = m; }); D.close(); on = false; E.hidden = true; } catch (e) { const p = D.querySelector('#bp'); if (p) p.textContent = stop ? 'Rendu arrêté.' : `Le rendu a échoué : ${e.message}`; t.disabled = false; } busy = ''; paint(); };
}
const pic = async (id, i) => { const r = await fetch(`/api/blender/frame?id=${id}&i=${i}`); if (!r.ok) throw new Error('image manquante'); return r.blob(); };
async function render(say) {
  const W = X.size(), video = mode === 'video', k = Math.min(1, 1920 / Math.max(...W)), w = Math.round(W[0] * k / 2) * 2, h = Math.round(W[1] * k / 2) * 2, r = await api('render', { w, h, video, alpha }), t0 = Date.now(); let p;
  for (;;) { await new Promise(r => setTimeout(r, 400)); if (stop) { await api('render_stop', {}).catch(() => {}); throw new Error('arrêté'); } p = await api('progress'); if (p.state === 'error') throw new Error(p.error); say(`Rendu ${p.done} / ${p.total}${p.done > 2 ? `, encore ${Math.ceil((Date.now() - t0) / p.done * (p.total - p.done) / 1000)} s environ` : ''}`); if (p.state === 'done') break; }
  const name = 'Blender ' + new Date().toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
  try { if (!video) { await X.addImage(name + '.png', await pic(r.id, 0)); return; }
    say('Préparation de la vidéo'); const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently:alpha }); c.width = w; c.height = h; const enc = a => exportVideo({ w, h, fps:p.fps, dur:p.total / p.fps, canvas:c, mbps:a ? 10 : 18, cancelled:() => stop, onProgress:v => say(`Préparation de la vidéo ${Math.round(((a ? .5 : 0) + v / (alpha ? 2 : 1)) * 100)} %`), frame:async T => { const b = await createImageBitmap(await pic(r.id, Math.min(p.total - 1, Math.round(T * p.fps)))); x.globalCompositeOperation = 'source-over'; x.fillStyle = a ? '#fff' : '#000'; if (a) { x.clearRect(0, 0, w, h); x.drawImage(b, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#000'; x.fillRect(0, 0, w, h); } else { x.fillRect(0, 0, w, h); x.drawImage(b, 0, 0); } b.close(); } });
    const col = await enc(false), al = alpha ? await enc(true) : null; if (!col || (alpha && !al)) throw new Error('arrêté'); await X.addVideo(name + '.mp4', col.blob, al?.blob); } finally { api('clean', { id:r.id }).catch(() => {}); }
}
