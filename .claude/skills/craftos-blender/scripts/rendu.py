# Rendu en arrière-plan pour CRAFTOS. Voir ../SKILL.md. Une image déjà faite n'est pas refaite.
import argparse
import os
import sys
import time

import bpy

p = argparse.ArgumentParser()
p.add_argument("--sortie", required=True)
p.add_argument("--image", type=int)
p.add_argument("--taille", default="1920x1080")
p.add_argument("--transparent", action="store_true")
p.add_argument("--realiste", type=int, default=0)
a = p.parse_args(sys.argv[sys.argv.index("--") + 1:])

s = bpy.context.scene
r = s.render
if not s.camera:
    sys.exit("La scène n'a pas de caméra.")
r.resolution_x, r.resolution_y = map(int, a.taille.split("x"))
r.resolution_percentage = 100
r.film_transparent = a.transparent
r.use_persistent_data = True
f = r.image_settings
if hasattr(f, "media_type"):  # Blender 5
    f.media_type = "IMAGE"
f.file_format, f.color_mode = "PNG", "RGBA" if a.transparent else "RGB"

if a.realiste:
    r.engine = "CYCLES"
    s.cycles.samples = a.realiste
    s.cycles.use_adaptive_sampling = True
    s.cycles.use_denoising = True
    pref = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA"):
        try:
            pref.compute_device_type = kind
        except TypeError:
            continue
        pref.get_devices()
        gpu = [d for d in pref.devices if d.type == kind]
        if gpu:
            for d in pref.devices:
                d.use = d.type == kind
            s.cycles.device = "GPU"
            break
else:
    for name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):  # le nom change selon la version
        try:
            r.engine = name
            break
        except TypeError:
            continue

out = os.path.abspath(a.sortie)
os.makedirs(out, exist_ok=True)
frames = [a.image] if a.image is not None else range(s.frame_start, s.frame_end + 1)
t0, n = time.time(), 0
for i in frames:
    path = os.path.join(out, f"{i:04d}.png")
    if a.image is None and os.path.exists(path) and os.path.getsize(path):
        continue
    s.frame_set(i)
    r.filepath = path + ".part.png"
    try:
        bpy.ops.render.render(write_still=True)
    except RuntimeError as e:
        if "Denois" not in str(e):
            raise
        s.cycles.use_denoising = False  # ce Blender n'a pas le débruiteur
        r.use_persistent_data = False  # sinon l'image refaite sort vide
        bpy.ops.render.render(write_still=True)
    os.replace(r.filepath, path)
    n += 1
    print(f"CRAFTOS image {i}, {(time.time() - t0) / n:.1f} s par image", flush=True)
print(f"CRAFTOS fini : {n} image(s) dans {out}")
