# CRAFTOS Studio, nouvelle interface

Lance `npm run dev`, puis ouvre http://localhost:5173/studio/index.html
L'interface d'origine reste sur http://localhost:5173

L'onglet « Outils » apparaît tout seul si `public/craft-apps/manifest.json` existe.

- `js/engine.js` : rendu WebGL2 · `js/fx.js` : effets et couleurs · `js/export.js` : export MP4 · `js/sound.js` : sons et beats · `js/app.js` : interface
- `assets/` : éléments 3D rendus dans Blender par `scripts/blender/kit.py`, puis assemblés par `scripts/blender/pack.py`
- `vision/` : détourage (MediaPipe, licence Apache 2.0) · `js/mp4-muxer.mjs` : licence MIT · police Dela Gothic One : licence OFL
