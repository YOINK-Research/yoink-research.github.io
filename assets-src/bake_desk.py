"""Path-traced light for the desk, baked to three one-channel atlases."""
import bpy, sys, os, math, time
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]; SPP = int(sys.argv[3]); K = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
bpy.ops.wm.open_mainfile(filepath=SRC); sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SPP; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 4; sc.cycles.glossy_bounces = 3; sc.cycles.sample_clamp_indirect = 3.0
shell = ('room.wall', 'room.floor')
G = {'near': [], 'mid': [], 'shell': [], 'sheet': []}
for o in bpy.data.objects:
    if o.type != 'MESH' or o.name.startswith('proxy'): continue
    k = 'shell' if o.name in shell else 'near' if o.name.startswith('near.') else 'mid' if o.name.startswith('room.') else 'sheet' if o.name.startswith('sheet') else None
    if k: G[k].append(o)
SIZE = {'near': int(3072 * K), 'mid': int(1024 * K), 'shell': int(512 * K), 'sheet': int(512 * K)}
for k, objs in G.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = k; o.data.name = k
    for u in list(o.data.uv_layers): o.data.uv_layers.remove(u)
    o.data.uv_layers.new(name='bake')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if k == 'near':  # nobody sees under the desk
        bpy.ops.object.mode_set(mode='OBJECT')
        import bmesh
        bm = bmesh.new(); bm.from_mesh(o.data)
        kill = [f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < 0.02 and True]
        bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(o.data); bm.free()
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=1.6 / SIZE[k])
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new('bake_' + k, SIZE[k], SIZE[k], alpha=False, float_buffer=True)
    for m in o.data.materials:
        nt = m.node_tree; n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; nt.nodes.active = n; n.select = True
    t = time.time()
    sc.render.bake.margin = 6; sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
    bpy.ops.object.bake(type='COMBINED')
    px = np.empty(SIZE[k] ** 2 * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(SIZE[k], SIZE[k], 4)[::-1, :, :3].mean(-1)
    np.save(os.path.join(OUT, f'bake_{k}.npy'), px); print('baked', k, SIZE[k], 'faces', len(o.data.polygons), round(time.time() - t, 1), 's', 'pct', np.percentile(px, [5, 50, 95, 99.5]).round(4), flush=True)
    for m in o.data.materials:
        nt = m.node_tree; nt.nodes.remove(nt.nodes.active)
keep = {'near', 'mid', 'shell', 'sheet'}
for o in list(bpy.data.objects):
    if o.type == 'MESH' and (o.name.startswith('proxy')): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'desk_baked.blend'))
