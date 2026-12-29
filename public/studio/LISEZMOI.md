# CRAFTOS Studio, version fusionnée

Lance `npm run dev`, puis ouvre http://localhost:5173
L'interface d'origine reste sur http://localhost:5173/classique.html

- L'onglet « IA » (réalisateur, images, vidéos) s'allume avec `KIE_API_KEY` dans `.env.local`.
- Le détourage d'objet demande OpenCV : `python3 -m venv .venv && .venv/bin/pip install opencv-python-headless numpy`, et FFmpeg.
- L'onglet « Outils » apparaît tout seul si `public/craft-apps/manifest.json` existe.

- `js/engine.js` : rendu WebGL2 · `js/fx.js` : effets et couleurs · `js/media.js` : lecture rapide, suivi de mouvement, changements de plan · `js/local.js` : pont vers le serveur local (Kie.ai, OpenCV, FFmpeg) · `js/export.js` : export MP4 · `js/sound.js` : sons et beats · `js/app.js` : interface
- `assets/` : éléments 3D rendus dans Blender par `scripts/blender/kit.py`, puis assemblés par `scripts/blender/pack.py`
- `vision/` : détourage (MediaPipe, licence Apache 2.0) · `js/demux.mjs` : Mediabunny, licence MPL-2.0 · `js/mp4-muxer.mjs` : licence MIT · police Dela Gothic One : licence OFL

## Poly Haven

- `js/haven.js` : catalogue et recherche · `js/scene3d.js` : rendu des modèles et des décors · `server/polyhavenPlugin.ts` : téléchargement et cache
- Éléments en licence CC0. Catalogue fourni par https://polyhaven.com, qui demande à chaque logiciel de s'annoncer avec son nom : change-le avec `POLYHAVEN_APP`.
- `js/three.mjs` : three.js, licence MIT
