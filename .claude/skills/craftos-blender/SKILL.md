---
name: craftos-blender
description: Créer un plan ou un élément 3D dans Blender pour un montage CRAFTOS, sur Mac, avec un rendu rapide. À utiliser quand la personne demande une scène, un logo, un objet ou un clip Blender pour CRAFTOS, ou avant d'utiliser blender-film, blender-forest ou blender-car-film dans ce projet.
---

# Blender pour CRAFTOS

Réponds en français, avec des phrases simples. Ce guide passe avant les trois autres skills Blender du dossier, qui ont été écrits pour Windows, une carte NVIDIA et des rendus d'une nuit.

## Choisir la méthode

- Logo, objet, effet, plan de moins de 5 secondes : suis seulement ce guide.
- Ville de nuit, drone, son calé sur le mouvement : lis aussi `blender-film`.
- Forêt, nature, voiture dans un décor : lis aussi `blender-forest`.
- Petit film à plusieurs plans, neige, nuit : lis aussi `blender-car-film`.

Prends dans ces skills les règles de lumière, de caméra et de réalisme. N'exécute pas leurs scripts tels quels : ils cherchent des objets de leurs propres scènes.

## Règles

1. Travaille en arrière-plan, sans ouvrir la fenêtre de Blender : elle ralentit le Mac.
2. Un dossier par projet dans `rendus/<nom>/`. Git ignore ce dossier.
3. Fais d'abord une seule image d'essai, regarde-la, corrige, puis montre-la à la personne.
4. Mesure le temps de cette image et annonce la durée totale avant de lancer l'animation. Au-delà de 10 minutes, demande son accord.
5. Par défaut : EEVEE, 1920x1080, 24 images par seconde, 3 à 5 secondes. Cycles seulement si la personne veut plus de réalisme et accepte l'attente.
6. Modèles et textures : Poly Haven (CC0) en 1k ou 2k. CRAFTOS garde déjà des modèles prêts dans `.craft-cache/polyhaven/*.glb`.
7. N'ouvre un `.blend` téléchargé qu'avec `--disable-autoexec`, et ne lance aucun script que tu n'as pas lu.

## Commandes sur Mac

`B=/Applications/Blender.app/Contents/MacOS/Blender`, et `python3` au lieu de `python`. Les fichiers `.ps1` et `.cmd` des autres skills sont pour Windows : ignore-les. Pour garder le Mac éveillé pendant un rendu, mets `caffeinate -i` devant la commande. Le GPU du Mac s'appelle `METAL`, pas `OPTIX`.

```bash
# construire la scène, puis l'enregistrer dans rendus/<nom>/scene.blend
"$B" -b --python rendus/<nom>/scene.py
# image d'essai
"$B" -b --disable-autoexec rendus/<nom>/scene.blend --python .claude/skills/craftos-blender/scripts/rendu.py -- --sortie rendus/<nom>/essai --image 1
# animation, qui reprend où elle s'est arrêtée
caffeinate -i "$B" -b --disable-autoexec rendus/<nom>/scene.blend --python .claude/skills/craftos-blender/scripts/rendu.py -- --sortie rendus/<nom>/images
# vidéo
ffmpeg -y -framerate 24 -pattern_type glob -i 'rendus/<nom>/images/*.png' -c:v libx264 -crf 16 -pix_fmt yuv420p rendus/<nom>/<nom>.mp4
```

Options de `rendu.py` : `--transparent` (fond transparent), `--realiste 64` (Cycles avec 64 échantillons), `--taille 1080x1920` (vertical).

## Mettre le résultat dans CRAFTOS

Donne le chemin du fichier et dis de le glisser dans la fenêtre de CRAFTOS. Une image PNG garde son fond transparent. Une vidéo MP4 n'a pas de transparence : pour détacher un objet animé, rends-le sur un fond vert uni, puis dans CRAFTOS utilise « Enlever un fond vert ».
