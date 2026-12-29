# CRAFTOS Studio, version fusionnée

Lance `npm run dev`, puis ouvre http://localhost:5173
L'interface d'origine reste sur http://localhost:5173/classique.html

- L'onglet « IA » (réalisateur, images, vidéos) s'allume avec `KIE_API_KEY` dans `.env.local`.
- Le détourage d'objet demande OpenCV : `python3 -m venv .venv && .venv/bin/pip install opencv-python-headless numpy`, et FFmpeg.
- L'onglet « Outils » apparaît tout seul si `public/craft-apps/manifest.json` existe.

- `js/engine.js` : rendu WebGL2 · `js/fx.js` : effets et couleurs · `js/media.js` : lecture rapide, suivi de mouvement, changements de plan · `js/local.js` : pont vers le serveur local (Kie.ai, OpenCV, FFmpeg) · `js/export.js` : export MP4 · `js/sound.js` : sons et beats · `js/app.js` : interface
- `assets/` : éléments 3D rendus dans Blender par `scripts/blender/kit.py`, puis assemblés par `scripts/blender/pack.py`
- `vision/` : détourage (MediaPipe, licence Apache 2.0) · `js/demux.mjs` : Mediabunny, licence MPL-2.0 · `js/mp4-muxer.mjs` : licence MIT · police Dela Gothic One : licence OFL

## Page Blender

Onglet Blender, bouton « Ouvrir Blender avec Claude » (uniquement avec `npm run dev`, sur ce Mac).

- `js/blender3d.js` : la page (vue en direct, discussion, envoi dans le montage)
- `server/blenderPlugin.ts` : routes `/api/blender/*`, refusées à tout autre appareil que ce Mac
- `server/blender/craftos_bridge.py` : tourne dans Blender, filtre le code de l'IA et fabrique la vue et le rendu

Claude passe par Claude Code installé sur le Mac (commande `claude`, connectée à ton compte). Sans Claude Code, la page utilise l'IA de Kie.ai si `KIE_API_KEY` est dans `.env.local`.
Chemins personnalisés possibles : `BLENDER_PATH`, `CLAUDE_PATH`.
