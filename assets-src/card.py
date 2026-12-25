"""YOINK Y1 reference model: a conceptual passive accelerator.
Envelope (267 x 98.5 x 38.2 mm, dual slot, x8 edge, lidless 2.5D package, two memory stacks, EPS power) follows public
teardown and Hot Chips data. Internal layout is invented. No third-party marks are modelled."""
import bpy, bmesh, math, random, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix, Vector
from kit import *
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.world = bpy.data.worlds.new('w')
random.seed(200)
parts = {}

# ---------------------------------------------------------------- heatsink
hs = Part('heatsink')
FX0, FX1, FZ0, FZ1 = -1.235, 1.205, 0.118, 0.348
N, PITCH, TH = 30, 0.0305, 0.0112
ISL = (-0.34, 0.40, -0.262, 0.262)
hs.box('alu', FX0, FX1, -0.462, 0.462, 0.074, 0.118, bev=0.004, div=(24, 10, 1))
hs.box('alu', -0.36, 0.36, -0.30, 0.30, 0.054, 0.075, bev=0.003)  # pedestal
cuts = [(0.792, 0.808)]
for i in range(N):
    y = (i - (N - 1) / 2) * PITCH
    segs = [(FX0, cuts[0][0]), (cuts[0][1], FX1)]
    if ISL[2] - 0.004 < y < ISL[3] + 0.004: segs = [(FX0, ISL[0] - 0.0), (ISL[1] + 0.0, cuts[0][0]), (cuts[0][1], FX1)]
    for a, b in segs:
        n = max(2, int((b - a) / 0.12)); lean = 0
        hs.box('alu', a, b, y - TH / 2, y + TH / 2, FZ0 - 0.004, FZ1, bev=0.0021, seg=2, div=(n, 1, 5), top_only=False, drop_bottom=True)
# milled plateau with a stepped rebate
hs.box('alu', ISL[0], ISL[1], ISL[2], ISL[3], FZ0, FZ1 - 0.006, bev=0.003)
hs.box('alu', ISL[0] + 0.016, ISL[1] - 0.016, ISL[2] + 0.016, ISL[3] - 0.016, FZ1 - 0.012, FZ1 + 0.002, bev=0.0042, seg=3)
for sx in (ISL[0] + 0.055, ISL[1] - 0.055):
    for sy in (ISL[2] + 0.055, ISL[3] - 0.055):
        hs.cyl('screw', sx, sy, FZ1 + 0.0015, FZ1 + 0.0085, 0.0215, seg=28, bev=0.0022)
        hs.cyl('void', sx, sy, FZ1 + 0.0083, FZ1 + 0.0088, 0.0100, seg=6)
# a few bent fins: this one has been racked and pulled more than once
def bend(o):
    me = o.data
    for v in me.vertices:
        for (cx, cy, r, d) in ((1.12, 0.196, 0.055, 0.017), (1.17, 0.228, 0.05, 0.012), (-0.93, -0.35, 0.04, -0.010), (0.62, -0.412, 0.05, 0.012)):
            q = math.hypot(v.co.x - cx, (v.co.y - cy) * 1.1)
            if q < r * 1.6 and v.co.z > FZ0 + 0.05 and abs(v.co.y - cy) < 0.034:
                k = max(0, 1 - q / (r * 1.6)) ** 1.5 * ((v.co.z - FZ0) / (FZ1 - FZ0)) ** 2
                v.co.y += d * k; v.co.z -= abs(d) * k * 0.5
parts['heatsink'] = hs.build()
bend(parts['heatsink'][0])

# ---------------------------------------------------------------- shroud: two rails and an end frame, black anodised
fr = Part('shroud')
for s in (-1, 1):
    y0, y1 = (0.472, 0.4925) if s > 0 else (-0.4925, -0.472)
    slots = []
    for k in range(9):
        cx = -0.98 + k * 0.245
        slots.append([(cx + q[0], q[1]) for q in rrect(-0.082, 0.082, 0.165, 0.192, 0.0134, 5)])
    M = Matrix.Translation((0, y1, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    fr.plate('anod', rrect(-1.318, 1.318, 0.004, 0.358, 0.012, 3), slots, 0, 0.0205, bev=0.0032, seg=2, M=M)
    # inward flange along the top
    fy0, fy1 = (0.4575, 0.476) if s > 0 else (-0.476, -0.4575)
    fr.box('anod', -1.31, 1.31, fy0, fy1, 0.349, 0.358, bev=0.002)
    for k in range(6):
        x = -1.2 + k * 0.48
        yy = 0.4925 if s > 0 else -0.4925
        fr.cyl('screw', x, 0, 0, 0.0052, 0.0165, seg=24, bev=0.0016)
        b = fr.bms['screw']; vs = b.verts[-0:] if False else None
    b = fr.bms['screw']; b.verts.ensure_lookup_table()
# reposition rail screws (built at y=0, axis z) onto the rail faces
b = fr.bms['screw']; b.verts.ensure_lookup_table(); per = len(b.verts) // 12
for idx in range(12):
    s = -1 if idx < 6 else 1
    vs = b.verts[idx * per:(idx + 1) * per]
    x = -1.2 + (idx % 6) * 0.48
    R = Matrix.Rotation(-s * math.pi / 2, 4, 'X')
    for v in vs:
        q = v.co - Vector((x, 0, 0)); q = R @ q; v.co = q + Vector((x, s * 0.4920, 0.052))
b.normal_update()
fr.box('anod', 1.292, 1.318, -0.474, 0.474, 0.318, 0.358, bev=0.0034, seg=2)
fr.box('anod', 1.292, 1.318, -0.474, 0.474, 0.004, 0.030, bev=0.003, seg=2)
for y in (-0.16, 0.16): fr.box('anod', 1.296, 1.314, y - 0.010, y + 0.010, 0.028, 0.320, bev=0.002)
fr.box('anod', -1.318, -1.290, -0.474, 0.474, 0.318, 0.358, bev=0.0034, seg=2)
parts['shroud'] = fr.build()

# ---------------------------------------------------------------- bracket
br = Part('bracket')
holes = []
for i in range(11):
    for j in range(3):
        cx = -0.392 + i * 0.0785; cy = 0.075 + j * 0.092
        holes.append(rrect(cx - 0.029, cx + 0.029, cy - 0.034, cy + 0.034, 0.011, 4))
M = Matrix.Translation((-1.334, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X')
out = [(-0.60, -0.045), (-0.575, -0.075), (-0.535, -0.075), (-0.51, -0.045), (0.60, -0.045), (0.60, 0.352), (-0.60, 0.352)]
br.plate('steel', out, holes, -0.0045, 0.0045, bev=0.0016, seg=1, M=M)
br.box('steel', -1.45, -1.332, 0.592, 0.601, -0.045, 0.352, bev=0.0016)
parts['bracket'] = br.build()

# ---------------------------------------------------------------- PCB and everything soldered to it
pc = Part('pcb')
def notch(): pass
ol = rrect(-1.318, 1.300, -0.4925, 0.4925, 0.018, 3)
pc.plate('board', ol, [circle(x, y, 0.016, 16) for x in (-1.25, 1.24) for y in (-0.44, 0.44)], -0.016, 0.0, bev=0.0)
rnd = random.Random(7)
def mlcc(x, y, z, L=0.016, W=0.008, H=0.008, a=0):
    if a: 
        pc.box('mlcc', x - W / 2, x + W / 2, y - L * 0.27, y + L * 0.27, z, z + H)
        for s in (-1, 1): pc.box('tin', x - W / 2 - .0004, x + W / 2 + .0004, y + s * L * 0.38 - L * 0.12, y + s * L * 0.38 + L * 0.12, z, z + H + 0.0004)
    else:
        pc.box('mlcc', x - L * 0.27, x + L * 0.27, y - W / 2, y + W / 2, z, z + H)
        for s in (-1, 1): pc.box('tin', x + s * L * 0.38 - L * 0.12, x + s * L * 0.38 + L * 0.12, y - W / 2 - .0004, y + W / 2 + .0004, z, z + H + 0.0004)
occupied = []
def clear(x0, x1, y0, y1): occupied.append((x0, x1, y0, y1))
def free(x, y, m=0.012): return all(not (a - m < x < b + m and c - m < y < d + m) for a, b, c, d in occupied)
# package substrate and stiffener live on the board; dies are separate parts
pc.box('substrate', -0.30, 0.30, -0.30, 0.30, 0.0, 0.020, bev=0.002, div=(16, 16, 1)); clear(-0.31, 0.31, -0.31, 0.31)
ring = rrect(-0.292, 0.292, -0.292, 0.292, 0.012, 3)
pc.plate('stiff', ring, [rrect(-0.236, 0.236, -0.236, 0.236, 0.01, 3)], 0.020, 0.033, bev=0.0016)
pc.box('interposer', -0.190, 0.190, -0.158, 0.158, 0.020, 0.0262, bev=0.0006)
for i in range(44):  # substrate decoupling around the interposer
    t = i / 44 * 4; s_ = int(t); u = (t - s_) * 2 - 1
    if s_ == 0: mlcc(u * 0.20, 0.196, 0.020, 0.012, 0.006, 0.006, 1)
    if s_ == 1: mlcc(0.214, u * 0.17, 0.020, 0.012, 0.006, 0.006, 0)
    if s_ == 2: mlcc(u * 0.20, -0.196, 0.020, 0.012, 0.006, 0.006, 1)
    if s_ == 3: mlcc(-0.214, u * 0.17, 0.020, 0.012, 0.006, 0.006, 0)
# main rail: eight plus one phases to the right of the package
for k in range(9):
    y = -0.40 + k * 0.10
    pc.box('choke', 0.505, 0.590, y - 0.0405, y + 0.0405, 0.0015, 0.045, bev=0.0045, seg=2)
    pc.box('tin', 0.497, 0.505, y - 0.030, y + 0.030, 0, 0.012); pc.box('tin', 0.590, 0.598, y - 0.030, y + 0.030, 0, 0.012)
    pc.box('chip', 0.632, 0.692, y - 0.028, y + 0.028, 0.0, 0.0095, bev=0.0012)
    for q in range(3): mlcc(0.725, y - 0.024 + q * 0.024, 0, 0.020, 0.0125, 0.012)
clear(0.48, 0.75, -0.46, 0.46)
for k in range(11):  # polymer capacitors
    y = -0.41 + k * 0.082
    if k in (5,): continue
    pc.box('spcap', 0.385, 0.458, y - 0.0215, y + 0.0215, 0.0, 0.019, bev=0.002); pc.box('tin', 0.379, 0.385, y - 0.012, y + 0.012, 0, 0.008); pc.box('tin', 0.458, 0.464, y - 0.012, y + 0.012, 0, 0.008)
clear(0.37, 0.47, -0.45, 0.45)
for k in range(5):  # bulk input cans
    y = -0.34 + k * 0.13
    pc.box('plastic', 0.80, 0.866, y - 0.033, y + 0.033, 0, 0.007, bev=0.004); pc.cyl('can', 0.833, y, 0.006, 0.062, 0.0315, seg=28, bev=0.004)
clear(0.79, 0.88, -0.39, 0.23)
pc.box('chip', 0.915, 0.985, -0.20, -0.13, 0, 0.0095, bev=0.0012); clear(0.905, 0.995, -0.21, -0.12)   # controller
pc.box('chip', -0.80, -0.62, 0.10, 0.22, 0, 0.0105, bev=0.0012); clear(-0.82, -0.60, 0.08, 0.24)       # flash
for i in range(14):
    for s in (-1, 1): pc.box('tin', -0.812 if s < 0 else -0.62, -0.80 if s < 0 else -0.608, 0.107 + i * 0.0077, 0.1115 + i * 0.0077, 0, 0.004)
pc.box('chip', -0.79, -0.69, -0.16, -0.06, 0, 0.011, bev=0.0016); clear(-0.80, -0.68, -0.17, -0.05)     # management controller
for (x, y) in ((-0.52, 0.20), (-0.52, 0.10), (-0.52, -0.20)): pc.box('can', x - 0.016, x + 0.016, y - 0.0125, y + 0.0125, 0, 0.008, bev=0.002); clear(x - .025, x + .025, y - .02, y + .02)
for (x, y, w, h) in ((-1.05, 0.28, .05, .05), (-1.05, 0.12, .04, .03), (-0.98, -0.12, .036, .036), (-0.60, -0.30, .05, .05), (0.93, 0.32, .05, .04), (1.05, 0.05, .04, .04), (-0.45, 0.38, .04, .03), (0.93, 0.10, .03, .03)):
    pc.box('chip', x - w / 2, x + w / 2, y - h / 2, y + h / 2, 0, 0.0085, bev=0.001); clear(x - w / 2 - .01, x + w / 2 + .01, y - h / 2 - .01, y + h / 2 + .01)
# EPS 8-pin at the far end
for k, y in ((0, 0.10), ):
    pc.box('plastic', 1.12, 1.292, y - 0.088, y + 0.088, 0.0, 0.112, bev=0.003, seg=2)
    for i in range(4):
        for j in range(2): pc.box('void', 1.2905, 1.2930, y - 0.074 + i * 0.0385, y - 0.0445 + i * 0.0385, 0.016 + j * 0.046, 0.048 + j * 0.046)
    clear(1.10, 1.31, y - 0.1, y + 0.1)
clear(-1.34, -1.22, -0.6, 0.6); clear(1.22, 1.4, -.5, -.38); clear(1.22, 1.4, .38, .5); clear(-0.95, -0.22, -0.6, -0.42)
# passives: rows and clumps rather than noise
for g in range(95):
    x = rnd.uniform(-1.18, 1.2); y = rnd.uniform(-0.45, 0.45); a = rnd.random() < 0.5; n = rnd.choice((2, 3, 4, 5, 6)); big = rnd.random() < 0.2
    L, W, H = (0.032, 0.016, 0.013) if big else (0.016, 0.008, 0.0075); st = W * 1.9
    for i in range(n):
        px, py = (x + i * st, y) if a else (x, y + i * st)
        if free(px, py, 0.016) and abs(px) < 1.25 and abs(py) < 0.46: mlcc(px, py, 0, L, W, H, a); 
    if a: clear(x - .01, x + n * st, y - L / 2, y + L / 2)
    else: clear(x - L / 2, x + L / 2, y - .01, y + n * st)
# underside passives, visible through the backplate window
for i in range(13):
    for j in range(9):
        if (i + j) % 3 != 2: mlcc(-0.156 + i * 0.026, -0.112 + j * 0.028, -0.016 - 0.0085, 0.016, 0.0085, 0.0085, (i // 2) % 2)
for k in range(5): pc.box('spcap', -0.215 + k * 0.09, -0.142 + k * 0.09, 0.150, 0.193, -0.030, -0.016, bev=0.002)
parts['pcb'] = pc.build()

# ---------------------------------------------------------------- edge connector, x8
cn = Part('connector')
X0, W8 = -0.872, 0.565
def tongue(z0, z1):
    k = X0 + 0.1165
    pts = [(X0, -0.4925), (X0, -0.556), (X0 + 0.010, -0.566), (k - 0.0095, -0.566), (k - 0.0095, -0.500), (k + 0.0095, -0.500), (k + 0.0095, -0.566), (X0 + W8 - 0.010, -0.566), (X0 + W8, -0.556), (X0 + W8, -0.4925)]
    return pts[::-1]
cn.plate('board', tongue(0, 0), [], -0.016, 0.0, bev=0.0)
n = 0; x = X0 + 0.0085
for i in range(49):
    if i == 11: x += 0.0195
    for z in ((0.0, 0.0011), (-0.0171, -0.016)):
        L = 0.041 if i not in (0, 48) else 0.032
        cn.box('gold', x, x + 0.0070, -0.557 + (0.041 - L), -0.516 + 0.0, z[0], z[1])
    x += 0.010
    if x > X0 + W8 - 0.012: break
parts['connector'] = cn.build()

# ---------------------------------------------------------------- silicon
xp = Part('xpu'); xp.box('die', -0.115, 0.115, -0.115, 0.115, 0.0262, 0.0400, bev=0.0007); parts['xpu'] = xp.build()
hb = Part('hbm')
for s in (-1, 1):
    c = s * 0.1525
    for q in range(5):
        z = 0.0262 + q * 0.0027
        hb.box('hbm', c - 0.0318, c + 0.0318, -0.056, 0.056, z, z + 0.0023, bev=0.0)
parts['hbm'] = hb.build()
tm = Part('tim')
tm.plate('tim', rrect(-0.205, 0.205, -0.150, 0.150, 0.03, 6), [], 0.0402, 0.0450, bev=0.0016, seg=2)
tm.box('pad', 0.622, 0.702, -0.44, 0.44, 0.010, 0.022, bev=0.003, seg=2)
parts['tim'] = tm.build()

# ---------------------------------------------------------------- backplate
bp = Part('backplate')
hl = [rrect(-0.235, 0.235, -0.175, 0.215, 0.022, 5)] + [circle(x, y, 0.013, 16) for x in (-0.31, 0.31) for y in (-0.31, 0.31)]
for k in range(12): hl.append(rrect(-0.90 + k * 0.038 - 0.0085, -0.90 + k * 0.038 + 0.0085, 0.24, 0.40, 0.0084, 4))
bp.plate('plate', rrect(-1.300, 1.285, -0.480, 0.480, 0.024, 5), hl, -0.0520, -0.0370, bev=0.0028, seg=2)
for x in (-1.24, -0.62, 0.0, 0.62, 1.225):
    for y in (-0.44, 0.44):
        bp.cyl('screw', x, y, -0.0572, -0.0515, 0.0175, seg=26, bev=0.0018); bp.cyl('void', x, y, -0.0576, -0.0571, 0.0082, seg=6)
for x in (-1.24, 1.225):
    for y in (-0.44, 0.44): bp.cyl('screw', x, y, -0.037, -0.016, 0.014, seg=14)
parts['backplate'] = bp.build()

allo = []
for k, objs in parts.items():
    finish(objs)
    for o in objs: o['part'] = k
    allo += objs
tris = 0
for o in allo:
    o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
print('TRIS', tris, {k: sum(len(o.data.loop_triangles) for o in v) for k, v in parts.items()})

if '--noao' not in sys.argv:
    for k, objs in parts.items():
        near = objs
        if k == 'connector': near = objs
        bake_ao(objs, 40, 0.30 if k != 'pcb' else 0.10)
    pack(allo)
bpy.ops.wm.save_as_mainfile(filepath=next(a for a in sys.argv[1:] if a.endswith('.blend')))
