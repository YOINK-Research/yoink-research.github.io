"""Turns the desk bake into what the site loads.

python3 desk_export.py <bake dir> <desk.json> <site root>
  bake_{near,mid,shell,sheet}.npy  ->  public/tex/desk-*.webp   one channel, (radiance * scale) ^ (1/2.2)
  desk_baked.blend                 ->  <bake dir>/desk_raw.glb  (then pack.mjs)
  desk.json                        ->  src/stage/desk-layout.json
"""
import json, os, sys
import numpy as np
from PIL import Image
import pyoidn
BAKE, LAY, ROOT = sys.argv[1:4]
CLIP = {'near': 0.6, 'mid': 0.24, 'shell': 0.07, 'sheet': 0.42}

def denoise(a):
    rgb = np.repeat(np.maximum(a, 0)[..., None], 3, -1).astype(np.float32).copy(order='C')
    return pyoidn.denoise(rgb, hdr=True, filter_type='RTLightmap').mean(-1)

scale = {}
for k, clip in CLIP.items():
    a = np.load(os.path.join(BAKE, f'bake_{k}.npy'))
    hole = a <= 0
    a = denoise(np.minimum(a, 8))
    a[hole & (a < 1e-5)] = 0
    v = np.clip(a / clip, 0, 1) ** (1 / 2.2)
    im = Image.fromarray((v * 255 + 0.5).astype(np.uint8), 'L')
    dst = os.path.join(ROOT, 'public/tex')
    im.convert('RGB').save(os.path.join(dst, f'desk-{k}.webp'), quality=86 if k == 'near' else 88, method=6)
    if k == 'near': im.resize((im.width // 2, im.height // 2), Image.LANCZOS).convert('RGB').save(os.path.join(dst, 'desk-near-s.webp'), quality=86, method=6)
    scale[k] = round(1 / clip, 5)
    print(k, im.size, os.path.getsize(os.path.join(dst, f'desk-{k}.webp')) // 1024, 'KB')
json.dump({'scale': scale, 'cards': [[[round(x, 5) for x in r] for r in m] for m in json.load(open(LAY))['cards']]}, open(os.path.join(ROOT, 'src/stage/desk-layout.json'), 'w'))

import bpy
bpy.ops.wm.open_mainfile(filepath=os.path.join(BAKE, 'desk_baked.blend'))
for o in bpy.data.objects:
    if o.type == 'MESH':
        for m in o.data.materials: m.use_nodes = False
        o.name = o.name.replace('.', '')
bpy.ops.export_scene.gltf(filepath=os.path.join(BAKE, 'desk_raw.glb'), export_format='GLB', export_apply=True, export_yup=True, export_normals=False, export_texcoords=True, export_materials='NONE',
    export_extras=False, export_animations=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False)
print([(o.name, len(o.data.polygons)) for o in bpy.data.objects if o.type == 'MESH'])
