# CRAFTOS

Application web/desktop de montage vidéo, VFX temps réel et studio créatif multi-pages intégrant **ArtCraft Launcher** (`storytold/craft-launcher`) et les **22 outils de la Craft App Suite** pré-installés.

## Installation complète (identique en 3 commandes)

```bash
git clone https://github.com/Moh-yassine/CRAFTOS.git
cd CRAFTOS
npm install
npm run setup:tools   # Télécharge & pré-installe localement les 22 outils ArtCraft (WebAssembly + macOS)
npm run dev
```

Puis ouvrez http://localhost:5173.

## Fonctionnalités clés

- **Design unifié ArtCraft** : Interface sombre studio (`#0D0E11` / `#14161B` / `#5468FF`) avec votre identité **CRAFTOS**.
- **Travail multi-pages & continuité** : Sauvegarde automatique dans **IndexedDB** (y compris les vidéos importées), renommage des pages, et panneau **Avancées** permettant d'enregistrer une étape ou un export sur une page et de le reprendre sur une autre page.
- **Accès direct aux 22 outils** : Lanceur rapide `⌘K`, onglet **Applications** (ArtCraft Launcher WebAssembly) et raccourcis latéraux pour ouvrir instantanément `PhotoCraft`, `FilmCraft`, `EffectCraft`, `AniCraft`, `VectorCraft`, `FigCraft`, etc.
- **Assistant IA & VFX temps réel** : Co-pilote de montage **ChatGPT 6**, générateur **Nano Bana 3**, détection automatique des beats Web Audio API et export **16:9 / 9:16**.
