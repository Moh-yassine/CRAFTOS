# Assemble les rendus en planches WebP pour l'application. Usage : python pack.py rendu app/assets
import sys, glob, json; from PIL import Image
src, dst = sys.argv[1:3]
def sheet(files, cols, out, q):
    i0 = Image.open(files[0]); w, h = i0.size; S = Image.new('RGBA', (cols*w, -(-len(files)//cols)*h))
    for i, f in enumerate(files): S.paste(Image.open(f).convert('RGBA'), (i%cols*w, i//cols*h))
    S.save(out, quality=q, method=4)
for k in ('chrome','lave','jaune','emeraude'): sheet(sorted(glob.glob(f'{src}/glyphs/{k}_*.png')), 10, f'{dst}/{k}.webp', 84)
for k, c in (('boom',6),('debris',6),('star',5),('diamond',5),('ball',5)): sheet(sorted(glob.glob(f'{src}/{k}/*.png')), c, f'{dst}/{k}.webp', 84)
json.dump(json.load(open(f'{src}/glyphs/info_0.json')), open(f'{dst}/glyphs.json','w'), ensure_ascii=False)
