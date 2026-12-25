"""The studio, seen whole: one desk, one lamp, one sheet of black paper. 1 unit = 100 mm.
Authored in the page's axes (x right, y up, z toward the viewer), converted on the way in. Lighting is baked, neutral, one channel."""
import bpy, bmesh, math, random, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix, Vector, Euler
from kit import *
from kit import _new
CARD, OUT, LAYOUT = [a for a in sys.argv[1:] if not a.startswith('--')][:3]  # card.blend, desk.blend, desk.json
FAST = '--fast' in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
random.seed(4)
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # page axes -> blender axes
D = -0.06  # desk surface

class P3(Part):
    """Part addressed in page axes"""
    M = Matrix.Identity(4)
    def b(s, mat, x, y, z, w, h, d, bev=0.0, seg=1, rot=None):
        """box by centre; rot = euler (page axes) about its centre"""
        t = Part('t'); t.box(mat, -w / 2, w / 2, -h / 2, h / 2, -d / 2, d / 2, bev=min(bev, w / 2.2, h / 2.2, d / 2.2), seg=seg)
        m = C @ s.M @ Matrix.Translation((x, y, z)) @ (Euler(rot).to_matrix().to_4x4() if rot else Matrix.Identity(4))
        s.take(t, mat, m)
    def c(s, mat, x, y, z, r, h, r2=None, seg=28, bev=0.0, axis='y', rot=None):
        t = Part('t'); t.cyl(mat, 0, 0, -h / 2, h / 2, r, seg=seg, bev=bev, r2=r2)
        a = {'y': Matrix.Rotation(-math.pi / 2, 4, 'X'), 'z': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y')}[axis]
        m = C @ s.M @ Matrix.Translation((x, y, z)) @ (Euler(rot).to_matrix().to_4x4() if rot else Matrix.Identity(4)) @ a
        s.take(t, mat, m)
    def p(s, mat, outline, holes, thick, m, bev=0.0):
        t = Part('t'); t.plate(mat, outline, holes, 0, thick, bev=bev); s.take(t, mat, C @ s.M @ m)
    def take(s, t, mat, m):
        bm = t.bms[mat]; bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        if m.determinant() < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        me = bpy.data.meshes.new('t'); bm.to_mesh(me); s.bm(mat).from_mesh(me); bpy.data.meshes.remove(me); bm.free()
    def tube(s, mat, pts, r, seg=8, sub=8):
        q = [Vector(p) for p in pts]; path = []
        for i in range(len(q) - 1):
            a, b_, c, d = q[max(i - 1, 0)], q[i], q[i + 1], q[min(i + 2, len(q) - 1)]
            for k in range(sub):
                t = k / sub; path.append(0.5 * ((2 * b_) + (-a + c) * t + (2 * a - 5 * b_ + 4 * c - d) * t * t + (-a + 3 * b_ - 3 * c + d) * t ** 3))
        path.append(q[-1]); b = _new(); rings = []; up = Vector((0, 1, 0.01))
        for i, p in enumerate(path):
            t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized(); n = t.cross(up); n = n.normalized() if n.length > 1e-4 else Vector((1, 0, 0)); u = n.cross(t).normalized(); up = u
            rings.append([b.verts.new(p + (n * math.cos(2 * math.pi * j / seg) + u * math.sin(2 * math.pi * j / seg)) * r) for j in range(seg)])
        for i in range(len(rings) - 1):
            for j in range(seg): b.faces.new((rings[i][j], rings[i][(j + 1) % seg], rings[i + 1][(j + 1) % seg], rings[i + 1][j]))
        bmesh.ops.transform(b, matrix=C @ s.M, verts=b.verts); bmesh.ops.recalc_face_normals(b, faces=b.faces); s.add(mat, b, (), 0)
def T(x, y, z, ry=0, rx=0, rz=0): return Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')

near = P3('near'); room = P3('room')
# ------------------------------------------------------------------ desk
near.b('wood', 0.2, D - 0.13, -0.75, 17.4, 0.25, 8.0, bev=0.02, seg=2)
for x in (-8.0, 8.4): room.b('black', x, -3.8, -0.8, 0.5, 7.2, 6.6, bev=0.03)
room.b('black', 0.2, -1.0, -4.2, 16, 1.2, 0.12)
# ------------------------------------------------------------------ black paper sweep: this was the studio
sheet = P3('sheet')
b = _new(); prof = []
for i in range(15): prof.append((2.55 - i * 0.32, D + 0.006))
R = 1.15; z0, y0 = 2.55 - 14 * 0.32, D + 0.006
for i in range(1, 13):
    a = math.radians(82) * i / 12; prof.append((z0 - R * math.sin(a), y0 + R * (1 - math.cos(a))))
z1, y1 = prof[-1]
for i in range(1, 8): prof.append((z1 - 0.036 * i, y1 + 0.27 * i))
rows = []
for k, (z, y) in enumerate(prof):
    r = []
    for j in range(33):
        x = -3.7 + 7.4 * j / 32; e = abs(j - 16) / 16
        lift = 0.10 * max(0, e - 0.86) / 0.14 * max(0, 1 - k / 7) ** 2 * (1.0 if j > 16 else 0.5)
        r.append(b.verts.new((x, y + lift + 0.004 * math.sin(x * 2.1 + z), z + 0.02 * math.sin(x * 1.3) * (k > 18))))
    rows.append(r)
for i in range(len(rows) - 1):
    for j in range(32): b.faces.new((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]))
bmesh.ops.transform(b, matrix=C, verts=b.verts); b.normal_update()
if sum(f.normal.z for f in b.faces) < 0: bmesh.ops.reverse_faces(b, faces=b.faces)
sheet.add('paper_black', b)
zt, yt = prof[-1]
# what holds it up: a shipping box, two bulldog clips, tape at the front
near.b('card', 0.1, D + 1.28, zt - 0.86, 5.6, 2.56, 1.5, bev=0.02)
near.b('card2', 0.1, D + 2.575, zt - 0.86, 5.62, 0.02, 0.52, bev=0.0)
for x in (-2.55, 2.7):
    near.b('steel', x, yt - 0.10, zt - 0.05, 0.42, 0.34, 0.20, bev=0.03); near.tube('steel', [(x - 0.12, yt + 0.02, zt - 0.05), (x - 0.10, yt + 0.42, zt - 0.10), (x + 0.10, yt + 0.42, zt - 0.10), (x + 0.12, yt + 0.02, zt - 0.05)], 0.014, 6, 6)
for x, a in ((-3.45, 0.2), (3.5, -0.12)): near.b('tape', x, D + 0.016, 2.5, 0.62, 0.006, 0.26, rot=(0, a, 0))
# ------------------------------------------------------------------ the softbox: a desk lamp
LX, LY, LZ = 0.5, 2.62, -2.0
near.c('black', -3.95, D + 0.09, -3.35, 0.86, 0.18, seg=40, bev=0.03)
def rod(m, a, b_, r):
    a, b_ = Vector(a), Vector(b_); d = b_ - a; q = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4(); t = Part('t'); t.cyl(m, 0, 0, 0, d.length, r, seg=14); near.take(t, m, C @ Matrix.Translation(a) @ q)
J0, J1, J2 = (-3.95, D + 0.18, -3.35), (-4.35, 3.6, -3.55), (-1.35, 5.15, -2.75)
for o in (-0.07, 0.07): rod('alu', (J0[0], J0[1] + 0.2, J0[2] + o), (J1[0], J1[1], J1[2] + o), 0.032); rod('alu', (J1[0], J1[1], J1[2] + o), (J2[0], J2[1], J2[2] + o), 0.032)
rod('black', J0, (J0[0], J0[1] + 0.45, J0[2]), 0.11)
for j in (J1, J2): near.c('black', *j, 0.15, 0.30, axis='z', seg=22, bev=0.02)
rod('alu', J2, (LX, LY + 0.16, LZ), 0.045)
near.b('alu', LX, LY + 0.10, LZ, 3.7, 0.13, 0.66, bev=0.04, seg=2, rot=(0.0, 0, 0))
lamp = P3('lamp'); lamp.b('emit', LX, LY + 0.02, LZ, 3.4, 0.03, 0.52)
near.tube('black', [(J0[0] - 0.5, D + 0.05, J0[2] - 0.6), (-5.0, D + 0.05, -4.2), (-5.6, D - 0.2, -4.75), (-5.8, -2.6, -4.8)], 0.03)
# ------------------------------------------------------------------ the rim light: a phone, leaning on a mug
near.M = T(-3.55, D, 0.35, ry=1.25)
near.b('black', 0, 0.82, 0.0, 0.76, 1.62, 0.08, bev=0.03, seg=2, rot=(-0.16, 0, 0))
phone = P3('phone'); phone.M = near.M; phone.b('emit2', 0, 0.82, 0.043, 0.70, 1.55, 0.004, rot=(-0.16, 0, 0))
near.M = Matrix.Identity(4)
near.c('white', -4.02, D + 0.48, 0.18, 0.41, 0.96, seg=36, bev=0.025); near.c('void', -4.02, D + 0.955, 0.18, 0.355, 0.02, seg=30)
near.tube('white', [(-4.36, D + 0.74, 0.40), (-4.62, D + 0.72, 0.56), (-4.66, D + 0.42, 0.58), (-4.36, D + 0.26, 0.40)], 0.055, 8, 6)
# ------------------------------------------------------------------ monitor, right of the sweep
near.M = T(5.55, D, -2.55, ry=-0.38)
near.b('black', 0, 0.06, 0.1, 2.6, 0.10, 1.9, bev=0.03); near.b('black', 0, 1.2, -0.35, 0.5, 2.3, 0.18, bev=0.03)
near.b('black', 0, 2.95, 0, 6.15, 3.62, 0.22, bev=0.05, seg=2)
screen = P3('screen'); screen.M = near.M; screen.b('scr', 0, 2.98, 0.113, 5.96, 3.36, 0.004)
near.M = Matrix.Identity(4)
near.tube('black', [(5.7, D + 2.2, -2.9), (6.0, D + 0.5, -3.6), (6.3, D + 0.04, -4.3), (6.4, D - 0.3, -4.75), (6.4, -3.0, -4.85)], 0.035)
# keyboard, mouse
near.M = T(5.15, D, 1.1, ry=-0.10)
near.b('grey', 0, 0.10, 0, 3.05, 0.16, 1.16, bev=0.03, seg=2)
for r in range(5):
    x = -1.43; row = [1.0] * 14 + [0] if r == 0 else {1: [1.5] + [1.0] * 12 + [1.5], 2: [1.75] + [1.0] * 11 + [2.25], 3: [2.25] + [1.0] * 10 + [2.75], 4: [1.25] * 3 + [6.25] + [1.25] * 4}[r]
    for w in row:
        if not w: continue
        ww = w * 0.191; near.b('key' if (r + int(x * 7)) % 9 else 'white', x + ww / 2, 0.215, -0.42 + r * 0.205, ww - 0.022, 0.09, 0.182, bev=0.018); x += ww
near.M = Matrix.Identity(4)
near.b('grey', 7.35, D + 0.14, 1.25, 0.60, 0.28, 1.02, bev=0.12, seg=3, rot=(0, -0.14, 0))
near.tube('black', [(7.32, D + 0.08, 0.76), (7.2, D + 0.03, 0.0), (7.6, D + 0.03, -1.4), (7.5, D + 0.03, -3.0), (7.4, D - 0.2, -4.75)], 0.018, 6)
near.tube('black', [(4.6, D + 0.06, 0.54), (4.4, D + 0.03, -0.2), (4.9, D + 0.03, -1.0), (5.6, D + 0.03, -1.4)], 0.022, 6)
# ------------------------------------------------------------------ workstation: open frame, three cards fitted, one place empty
WX, WZ = -6.15, -1.75
near.M = T(WX, D, WZ, ry=-0.80)
W_, H_, D_ = 3.9, 3.95, 3.05; e = 0.2; DECK = 1.98
for x in (-W_ / 2, W_ / 2):
    for z in (-D_ / 2, D_ / 2): near.b('alu', x, H_ / 2, z, e, H_, e, bev=0.012)
for y in (0.12, DECK, H_ - 0.1):
    for z in (-D_ / 2, D_ / 2):
        if not (y > 3 and z > 0): near.b('alu', 0, y, z, W_ - e, e, e, bev=0.012)
    for x in (-W_ / 2, W_ / 2): near.b('alu', x, y, 0, e, e, D_ - e, bev=0.012)
# lower tier: board, tower cooler, memory, supply
near.b('alu', -0.55, 0.30, 0.0, 2.5, 0.04, 2.5); near.b('board', -0.55, 0.37, 0.0, 2.44, 0.03, 2.44)
near.b('black', -1.3, 0.55, -1.0, 0.9, 0.34, 0.26, bev=0.02)
for i in range(4): near.b('grey', 0.18 + i * 0.09, 0.62, -0.1, 0.03, 0.50, 1.30)
for i in range(3): near.b('black', -0.8, 0.43, 0.5 + i * 0.32, 1.1, 0.10, 0.09)
for i in range(15): near.b('alu', -0.62, 0.62 + i * 0.066, -0.12, 1.12, 0.012, 0.82)
near.b('black', -0.62, 1.10, 0.38, 1.16, 1.16, 0.22, bev=0.03); near.c('void', -0.62, 1.10, 0.495, 0.51, 0.012, seg=32, axis='z')
for q in range(7):
    a = q / 7 * 2 * math.pi; near.b('grey', -0.62 + 0.29 * math.cos(a), 1.10 + 0.29 * math.sin(a), 0.51, 0.40, 0.15, 0.012, rot=(0.4, 0, a))
near.c('black', -0.62, 1.10, 0.52, 0.14, 0.05, seg=20, axis='z')
near.b('black', 1.28, 0.72, 0.1, 0.92, 0.86, 1.7, bev=0.03)
for i in range(11): near.b('void', 1.28, 0.40 + i * 0.062, 0.955, 0.7, 0.03, 0.006)
# upper tier: four risers, three cards, a desk fan because they were built for somebody else's airflow
near.b('wood', 0, DECK + 0.12, 0, W_ - e, 0.05, D_ - e)
rnd = random.Random(3); SLOT = [-1.36 + i * 0.91 for i in range(4)]
for i, x in enumerate(SLOT):
    near.b('black', x, DECK + 0.20, 0.32, 0.12, 0.13, 1.1, bev=0.01); near.b('board', x, DECK + 0.155, 0.32, 0.34, 0.02, 1.3)
    for j in range(2):
        o = (j - 0.5) * 0.10
        end = (x + 0.05 + o, DECK + 1.02, 1.36) if i < 3 else (x + 0.30 + o, DECK + 0.30 - j * 0.05, 1.62)
        near.tube('black', [(1.2 + o, 1.0, 1.0), (1.35 + o - i * 0.1, 1.5, 1.78), (x + o + 0.15, DECK + 0.45, 1.95), end], 0.036, 6)
    near.b('black', x + 0.05 if i < 3 else x + 0.30, DECK + 1.02 if i < 3 else DECK + 0.27, 1.34 if i < 3 else 1.60, 0.26, 0.20, 0.20, bev=0.02)
    near.tube('grey', [(-0.2 + i * 0.12, 0.5, 1.1), (0.4 + i * 0.1, 1.2, 1.7), (x - 0.12, DECK + 0.05, 1.72), (x, DECK + 0.17, 0.95)], 0.05, 6)
WM = near.M.copy()
# fan
near.M = near.M @ T(0.1, DECK + 0.14, -2.35)
near.c('white', 0, -DECK - 0.02, 0, 0.85, 0.14, seg=36, bev=0.03); near.c('white', 0, -0.55, 0, 0.09, 2.7, seg=16)
near.c('white', 0, 0.95, -0.20, 0.36, 0.52, r2=0.26, seg=26, axis='z', bev=0.04)
for r_ in (0.25, 0.5, 0.75, 1.0, 1.22):
    near.tube('steel', [(r_ * math.cos(t / 12 * 2 * math.pi), 0.95 + r_ * math.sin(t / 12 * 2 * math.pi), 0.34 - 0.10 * r_) for t in range(13)], 0.014 if r_ < 1.2 else 0.035, 5, 4)
for q in range(20):
    a = q / 20 * 2 * math.pi; near.tube('steel', [(0.2 * math.cos(a), 0.95 + 0.2 * math.sin(a), 0.36), (0.8 * math.cos(a), 0.95 + 0.8 * math.sin(a), 0.30), (1.22 * math.cos(a), 0.95 + 1.22 * math.sin(a), 0.20), (0.7 * math.cos(a), 0.95 + 0.7 * math.sin(a), -0.05)], 0.010, 4, 4)
for q in range(3):
    a = q / 3 * 2 * math.pi + 0.4; near.b('grey', 0.52 * math.cos(a), 0.95 + 0.52 * math.sin(a), 0.12, 0.86, 0.62, 0.02, rot=(0.45, 0, a), bev=0.0)
near.c('white', 0, 0.95, 0.20, 0.17, 0.16, seg=20, axis='z', bev=0.02)
near.M = Matrix.Identity(4)
# ------------------------------------------------------------------ bench clutter
near.c('white', 2.85 + 1.35, D + 0.045, 2.35, 0.62, 0.09, seg=36, bev=0.015)                 # parts tray
near.c('void', 4.2, D + 0.092, 2.35, 0.56, 0.006, seg=32)
for i in range(17):
    a = rnd.random() * 6.28; r = rnd.random() ** .5 * 0.46; near.c('steel', 4.2 + r * math.cos(a), D + 0.12, 2.35 + r * math.sin(a), 0.045, 0.05, seg=8, rot=(rnd.random() * 1.5, 0, rnd.random() * 1.5))
near.M = T(-2.35, D, 2.95, ry=0.32); near.c('black', -0.55, 0.13, 0, 0.13, 1.05, seg=18, axis='x', bev=0.03); near.c('steel', 0.62, 0.13, 0, 0.032, 1.35, seg=10, axis='x'); near.M = Matrix.Identity(4)
near.M = T(-6.6, D, 2.3, ry=0.30); near.b('paper', 0, 0.09, 0, 1.75, 0.16, 2.35, bev=0.01); near.b('black', 0, 0.176, 0, 1.78, 0.02, 2.38, bev=0.008); near.b('paper', 0.05, 0.20, 0.03, 1.48, 0.004, 2.1, rot=(0, 0.05, 0)); near.c('black', 0.2, 0.235, 0.1, 0.035, 1.4, seg=10, axis='x', rot=(0, 0.6, 0)); near.M = Matrix.Identity(4)
near.c('tape', 1.7, D + 0.13, 3.02, 0.46, 0.24, seg=36); near.c('void', 1.7, D + 0.252, 3.02, 0.33, 0.004, seg=30)
near.b('bag', 7.3, D + 0.03, 2.75, 1.9, 0.04, 1.35, bev=0.015, rot=(0, 0.35, 0)); near.b('bag', 7.45, D + 0.07, 2.65, 1.9, 0.03, 1.35, bev=0.012, rot=(0.01, 0.08, 0.02)); near.b('bag', 7.2, D + 0.105, 2.72, 1.9, 0.03, 1.35, bev=0.012, rot=(0.0, 0.62, -0.02))
# ------------------------------------------------------------------ room
room.b('wall', 0, 3.6, -5.15, 34, 24, 0.3)
room.b('wall', -13.4, 3.6, 3, 0.3, 24, 18); room.b('floor', 0, -7.5, 4, 34, 0.2, 20)
room.b('wood2', 1.9, 8.25, -4.45, 11.5, 0.22, 1.7, bev=0.02)
x = -3.2
for i in range(26):
    w = rnd.uniform(0.18, 0.52); h = rnd.uniform(1.6, 2.35); lean = 0 if i % 9 else 0.10
    if 9 < i < 13: x += w; continue
    room.b(rnd.choice(('grey', 'black', 'paper', 'card', 'white', 'grey')), x + w / 2, 8.36 + h / 2, -4.45, w - 0.015, h, rnd.uniform(1.15, 1.5), bev=0.012, rot=(0, 0, lean)); x += w + (0.12 if lean else 0)
    if x > 5.6: break
room.b('card', 6.6, 8.36 + 0.62, -4.4, 1.7, 1.25, 1.4, bev=0.02)
for (x, y, w, h, a) in ((-1.9, 6.15, 1.5, 2.1, 0.02), (0.05, 6.35, 1.5, 2.1, -0.03), (-3.9, 6.55, 2.1, 1.5, 0.012)): room.b('paper', x, y, -4.985, w, h, 0.01, rot=(0, 0, a))
# window with blinds
room.b('white', -9.6, 5.6, -4.98, 4.6, 7.2, 0.14); win = P3('window'); win.b('emit3', -9.6, 5.6, -4.90, 4.2, 6.8, 0.01)
for i in range(30): room.b('white', -9.6, 2.35 + i * 0.226, -4.74, 4.3, 0.012, 0.24, rot=(0.62, 0, 0))
room.b('white', 9.2, -1.2, -4.97, 1.5, 0.7, 0.10, bev=0.02)
for i in range(4): room.b('black', 8.7 + i * 0.34, -1.2, -4.90, 0.24, 0.3, 0.1, bev=0.02)
# chair, pushed back
room.M = T(-0.6, 0, 7.6, ry=0.5); room.b('black', 0, -2.6, 0, 4.6, 0.6, 4.4, bev=0.2, seg=3); room.c('black', 0, -5, 0, 0.25, 4.4, seg=16); room.M = Matrix.Identity(4)

groups = {'near': near.build(), 'sheet': sheet.build(), 'room': room.build(), 'lamp': lamp.build(), 'phone': phone.build(), 'screen': screen.build(), 'window': win.build()}
MAT = {'wood': (.42, 0, .42), 'wood2': (.35, 0, .5), 'black': (.022, 0, .42), 'card': (.30, 0, .8), 'card2': (.42, 0, .5), 'steel': (.55, 1, .32), 'tape': (.50, 0, .5), 'alu': (.55, 1, .42), 'white': (.72, 0, .35), 'void': (.004, 0, .9), 'grey': (.16, 0, .5), 'key': (.09, 0, .5), 'board': (.02, 0, .4), 'paper': (.72, 0, .8), 'bag': (.13, .5, .3), 'wall': (.44, 0, .9), 'floor': (.10, 0, .6), 'paper_black': (.017, 0, .85)}
EMIT = {'emit': 30.0, 'emit2': 8.0, 'emit3': 0.24, 'scr': 0.22}
for m in bpy.data.materials:
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial')
    if m.name in EMIT:
        n = nt.nodes.new('ShaderNodeEmission'); n.inputs[0].default_value = (1, 1, 1, 1); n.inputs[1].default_value = EMIT[m.name]
    else:
        c, me, ro = MAT[m.name]; n = nt.nodes.new('ShaderNodeBsdfPrincipled'); n.inputs['Base Color'].default_value = (c, c, c, 1); n.inputs['Metallic'].default_value = me; n.inputs['Roughness'].default_value = ro
    nt.links.new(n.outputs[0], o.inputs[0])
for g in groups.values(): finish(g)
# stand-ins for the four cards: they cast, they are not baked
bpy.ops.wm.save_as_mainfile(filepath=OUT)
import json
cards = []
M0 = Matrix.Rotation(0.3, 4, 'Y'); cards.append([list(r) for r in M0])
for i in range(3):
    # connector edge down, cooler toward the lens, bracket at the near end
    m = WM @ T(SLOT[i] - 0.10, DECK + 0.24 + 0.56, -0.05) @ Matrix(((0, 1, 0, 0), (0, 0, -1, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))
    cards.append([list(r) for r in m])
json.dump({'cards': cards}, open(LAYOUT, 'w'))
with bpy.data.libraries.load(CARD) as (src, dst): dst.meshes = [n for n in src.meshes if n.split('.')[0] in ('heatsink', 'shroud', 'bracket', 'backplate', 'pcb', 'connector')]
pm = {'alu': 'alu', 'anod': 'black', 'steel': 'steel', 'screw': 'steel', 'plate': 'alu'}
for k, m in enumerate(cards):
    mw = C @ Matrix(m) @ C.inverted()
    for me in dst.meshes:
        o = bpy.data.objects.new(f'proxy{k}.{me.name}', me); sc.collection.objects.link(o); o.matrix_world = mw
        me.materials.clear(); me.materials.append(bpy.data.materials[pm.get(me.name.split('.')[1], 'board')])
if not sc.world: sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes.get('Background') or sc.world.node_tree.nodes.new('ShaderNodeBackground')
bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0.03
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('faces', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('proxy')))
