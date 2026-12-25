"""Small modelling kit on top of bmesh. 1 unit = 100 mm."""
import bpy, bmesh, math, random
from mathutils import Vector, Matrix

def _new():
    """Layers first: adding one later invalidates every face handle taken before it."""
    b = bmesh.new(); b.faces.layers.int.new('edge'); b.faces.layers.int.new('id'); return b

class Part:
    """Collects geometry per material. Bevel faces are remembered so the shader can wear the edges."""
    def __init__(s, name):
        s.name = name; s.bms = {}
    def bm(s, mat):
        if mat not in s.bms:
            b = bmesh.new(); b.faces.layers.int.new('edge'); b.faces.layers.int.new('id'); s.bms[mat] = b
        return s.bms[mat]
    def add(s, mat, tmp, edge_faces=(), rid=0):
        """append a temp bmesh"""
        me = bpy.data.meshes.new('t')
        for n in ('edge', 'id'):
            if tmp.faces.layers.int.get(n) is None: tmp.faces.layers.int.new(n)
        lay = tmp.faces.layers.int.get('edge'); idl = tmp.faces.layers.int.get('id')  # creating a layer invalidates older handles
        for f in edge_faces:
            if f.is_valid: f[lay] = 1
        for f in tmp.faces: f[idl] = rid
        tmp.to_mesh(me); s.bm(mat).from_mesh(me); bpy.data.meshes.remove(me); tmp.free()
    def box(s, mat, x0, x1, y0, y1, z0, z1, bev=0.0, seg=1, div=(1, 1, 1), top_only=False, rot=None, drop_bottom=False):
        b = _new()
        nx, ny, nz = div
        # grid box
        vs = {}
        def V(i, j, k):
            key = (i, j, k)
            if key not in vs: vs[key] = b.verts.new((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, z0 + (z1 - z0) * k / nz))
            return vs[key]
        for i in range(nx):
            for j in range(ny):
                b.faces.new((V(i, j, nz), V(i + 1, j, nz), V(i + 1, j + 1, nz), V(i, j + 1, nz)))
                if not drop_bottom: b.faces.new((V(i, j, 0), V(i, j + 1, 0), V(i + 1, j + 1, 0), V(i + 1, j, 0)))
        for i in range(nx):
            for k in range(nz):
                b.faces.new((V(i, 0, k), V(i + 1, 0, k), V(i + 1, 0, k + 1), V(i, 0, k + 1)))
                b.faces.new((V(i, ny, k), V(i, ny, k + 1), V(i + 1, ny, k + 1), V(i + 1, ny, k)))
        for j in range(ny):
            for k in range(nz):
                b.faces.new((V(0, j, k), V(0, j, k + 1), V(0, j + 1, k + 1), V(0, j + 1, k)))
                b.faces.new((V(nx, j, k), V(nx, j + 1, k), V(nx, j + 1, k + 1), V(nx, j, k + 1)))
        ef = []
        b.normal_update()
        if bev > 0:
            es = [e for e in b.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6 and (not top_only or (e.verts[0].co.z > z1 - 1e-6 and e.verts[1].co.z > z1 - 1e-6))]
            r = bmesh.ops.bevel(b, geom=es, offset=bev, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
            ef = r['faces']
        if rot is not None: bmesh.ops.transform(b, matrix=rot, verts=b.verts)
        s.add(mat, b, ef, random.randint(0, 255))
    def cyl(s, mat, x, y, z0, z1, r, seg=24, bev=0.0, axis='z', r2=None, cap=True):
        b = _new()
        bmesh.ops.create_cone(b, cap_ends=cap, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=z1 - z0)
        ef = []
        b.normal_update()
        if bev > 0:
            es = [e for e in b.edges if e.calc_face_angle(0) > 0.8]
            ef = bmesh.ops.bevel(b, geom=es, offset=bev, segments=2, profile=0.5, affect='EDGES')['faces']
        M = Matrix.Translation((0, 0, (z0 + z1) / 2))
        if axis == 'x': M = Matrix.Rotation(math.pi / 2, 4, 'Y') @ M
        if axis == 'y': M = Matrix.Rotation(-math.pi / 2, 4, 'X') @ M
        bmesh.ops.transform(b, matrix=Matrix.Translation((x, y, 0)) @ M if axis == 'z' else Matrix.Translation((x, y, 0)) @ M, verts=b.verts)
        s.add(mat, b, ef, random.randint(0, 255))
    def xf(s, mat, tmp, M, ef=()):
        bmesh.ops.transform(tmp, matrix=M, verts=tmp.verts); s.add(mat, tmp, ef, random.randint(0, 255))
    def plate(s, mat, outline, holes, z0, z1, bev=0.0, seg=1, M=None, grid=0.0):
        """extruded 2D outline with holes; outline/holes = lists of (x, y)"""
        b = _new()
        def loop(pts): 
            v = [b.verts.new((x, y, z1)) for x, y in pts]; return [b.edges.new((v[i], v[(i + 1) % len(v)])) for i in range(len(v))]
        es = loop(outline)
        for h in holes: es += loop(h)
        r = bmesh.ops.triangle_fill(b, use_beauty=True, use_dissolve=False, edges=es, normal=(0, 0, 1))
        top = [g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)]
        for f in top:
            if f.normal.z < 0: f.normal_flip()
        ext = bmesh.ops.extrude_face_region(b, geom=top)
        nv = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)]
        bmesh.ops.translate(b, vec=(0, 0, z0 - z1), verts=nv)
        bmesh.ops.recalc_face_normals(b, faces=b.faces); b.normal_update()
        ef = []
        if bev > 0:
            es = [e for e in b.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 1.2]
            ef = bmesh.ops.bevel(b, geom=es, offset=bev, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)['faces']
        if M is not None: bmesh.ops.transform(b, matrix=M, verts=b.verts)
        s.add(mat, b, ef, random.randint(0, 255))
    def build(s, coll=None):
        out = []
        for mat, b in s.bms.items():
            me = bpy.data.meshes.new(f'{s.name}.{mat}'); b.normal_update(); b.to_mesh(me); b.free()
            o = bpy.data.objects.new(f'{s.name}.{mat}', me); (coll or bpy.context.scene.collection).objects.link(o)
            m = bpy.data.materials.get(mat) or bpy.data.materials.new(mat); me.materials.append(m)
            out.append(o)
        s.bms = {}
        return out

def rrect(x0, x1, y0, y1, r, n=5):
    p = []
    for cx, cy, a in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
        for i in range(n + 1):
            t = math.radians(a + 90 * i / n); p.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return p
def circle(x, y, r, n=20): return [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]

def finish(objs, angle=0.7):
    """weighted normals: broad faces stay flat, bevels carry the highlight"""
    for o in objs:
        for p in o.data.polygons: p.use_smooth = True
        m = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 80
        e = o.data.edges
        import numpy as np
        bm = bmesh.new(); bm.from_mesh(o.data)
        for ed in bm.edges: ed.smooth = not (len(ed.link_faces) != 2 or ed.calc_face_angle(3.0) > angle)
        bm.to_mesh(o.data); bm.free()

def bake_ao(objs, samples=48, dist=0.35):
    """AO into a colour attribute, each call only sees its own objects"""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    if not sc.world: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = dist
    hidden = [o for o in bpy.data.objects if o.type == 'MESH' and o not in objs]
    for o in hidden: o.hide_render = True
    for o in objs:
        a = o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER'); o.data.color_attributes.active_color = a
        if not o.data.materials[0].use_nodes: o.data.materials[0].use_nodes = True
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    for o in hidden: o.hide_render = False

def pack(objs):
    """Col = (AO, edge wear, random id)"""
    import numpy as np
    for o in objs:
        me = o.data; n = len(me.loops)
        ao = np.ones(n * 4, np.float32); 
        if 'AO' in me.color_attributes: me.color_attributes['AO'].data.foreach_get('color', ao)
        ao = ao.reshape(-1, 4)[:, 0]
        if o.name.split('.')[-1] in ('mlcc', 'tin'):  # too small for vertex occlusion: lit tops, dim flanks
            nz = np.zeros(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', nz); l0 = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', l0)
            ao = np.repeat(np.where(np.abs(nz.reshape(-1, 3)[:, 2]) > .5, 1.0, .42), l0).astype(np.float32)
        ed = np.zeros(len(me.polygons), np.int32); idd = np.zeros(len(me.polygons), np.int32)
        me.attributes['edge'].data.foreach_get('value', ed); me.attributes['id'].data.foreach_get('value', idd)
        lt = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
        c = np.stack([ao, np.repeat(ed, lt).astype(np.float32), np.repeat(idd, lt) / 255.0, np.ones(n)], 1).astype(np.float32)
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); a.data.foreach_set('color', c.ravel()); me.color_attributes.active_color = a
        try: me.color_attributes.render_color_index = 0
        except Exception: pass
