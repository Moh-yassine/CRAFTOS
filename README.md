# CRAFTOS

Logiciel de montage vidéo et photo avec effets temps réel, éléments 3D, IA et liaison directe avec Blender. Il tourne sur ton ordinateur, dans le navigateur.

## Installation

Il faut [Node.js](https://nodejs.org) 22 ou plus récent, et Git.

```bash
git clone -b nouvelle-interface https://github.com/Moh-yassine/CRAFTOS.git
cd CRAFTOS
npm install
npm run dev
```

Ouvre ensuite http://localhost:5173

## Lancer CRAFTOS les fois suivantes

```bash
cd CRAFTOS
npm run dev
```

Pour l'arrêter : `Ctrl + C` dans le Terminal.

| Adresse | Contenu |
| --- | --- |
| http://localhost:5173 | la nouvelle interface |
| http://localhost:5173/classique.html | l'ancienne interface |

| Commande | Rôle |
| --- | --- |
| `npm run dev` | lance CRAFTOS |
| `npm run setup:tools` | installe les outils ArtCraft de l'onglet Outils (FilmCraft, EffectCraft, AniCraft, SoundCraft) |
| `npm run build` | vérifie le code et fabrique la version finale dans `dist/` |

## Options

**IA (réalisateur, images, vidéos).** Copie le fichier d'exemple, puis mets ta clé [Kie.ai](https://kie.ai) dans `.env.local` et relance CRAFTOS. Ce fichier reste sur ton ordinateur, Git l'ignore.

```bash
cp .env.example .env.local
```

**Outils ArtCraft.** Il faut Python 3.

```bash
npm run setup:tools
```

**Détourage d'objet et export ProRes.** Il faut FFmpeg, et OpenCV pour le détourage d'objet. Sur Mac, avec [Homebrew](https://brew.sh) :

```bash
brew install ffmpeg
python3 -m venv .venv
.venv/bin/pip install opencv-python-headless numpy
```

**Blender avec Claude.** Installe [Blender](https://www.blender.org/download/) dans le dossier Applications, et [Claude Code](https://code.claude.com/docs/en/setup), connecté à ton compte avec la commande `claude`. Dans CRAFTOS : onglet **Blender**, puis **Ouvrir Blender avec Claude**. Sans Claude Code, la page utilise ta clé Kie.ai.

## Ce que fait CRAFTOS

- **Montage** : pistes, images clés, vitesse, découpe automatique des plans, suivi de mouvement, grand aperçu (touche `F`), recherche avec `⌘K`
- **Effets** : 30 effets temps réel, titres, styles de couleur, sons et détection des beats
- **Blender en direct** : la vue 3D dans CRAFTOS, Claude qui construit la scène, et l'envoi dans le montage sur fond transparent
- **IA** : réalisateur, images et vidéos avec Kie.ai
- **Export** : MP4 en 720p, 1080p ou 4K, à 30 ou 60 images par seconde, et ProRes si FFmpeg est installé

## Enregistrer et envoyer tes changements

Récupère d'abord la dernière version :

```bash
git pull origin nouvelle-interface
```

Puis enregistre et envoie :

```bash
git status
git add -A
git commit -m "Décris ton changement en une phrase"
git push origin nouvelle-interface
```

La branche `main` garde l'ancienne version. Vérifie avec `git branch` que tu es bien sur `nouvelle-interface` avant d'envoyer.

## Où se trouve le code

- `public/studio/` : la nouvelle interface ([détails](public/studio/LISEZMOI.md))
- `server/` : le serveur local (vidéo, IA, Blender)
- `src/` : l'ancienne interface
- `scripts/` : installation des outils et rendus Blender
