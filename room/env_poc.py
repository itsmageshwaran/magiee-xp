# Non-destructive low-resolution Blender Cycles proof-of-concept generator for Magiee XP.
# Does NOT modify build_room.py, gen3.py, props3.py, tail3.py, or site/room/*.
# Outputs strictly to room/build_poc/ (git-ignored or separate staging dir).
#
# Run:
#   blender --background --factory-startup --python room/env_poc.py -- [res] [spp]
# Example:
#   blender --background --factory-startup --python room/env_poc.py -- 640 24

import os
import sys
import json
import time
import math
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
POC_OUT = os.path.join(HERE, 'build_poc')
os.makedirs(POC_OUT, exist_ok=True)

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
RES = int(args[0]) if len(args) >= 1 else 512
SPP = int(args[1]) if len(args) >= 2 else 24
CURTAIN_ONLY = (len(args) >= 3 and args[2] == 'curtain')

# Step 1: Build build_room3.py source in memory by executing gen3.py logic without touching files on disk.
cwd0 = os.getcwd()
os.chdir(HERE)
s = open('build_room.py', 'r', encoding='utf-8').read()
i_real = s.index("# ---------------------------------------------------------------- realism pass")
i_light = s.index("# ---------------------------------------------------------------- lights")
head, pbr = s[:i_real], s[i_real:i_light]

def rep(txt, a, b, n=1):
    assert txt.count(a) == n, (a[:70], txt.count(a))
    return txt.replace(a, b)

# Mirror gen3.py transformations exactly (read-only against repo sources).
ka = head.index("kb = S(box('keyboard'"); kb_end = head.index("# rainbow mouse pad: 3 strips")
head = head[:ka] + r'''keysDark = mat('keysDark', (0.56, 0.54, 0.50), 0.55)
TILT = math.radians(6); U = 0.019
kb = S(box('keyboard', (0.475, 0.175, 0.022), (KX, KY, DZ + 0.016), beige, bevel=0.007, rot=(TILT, 0, 0)))
S(box('keyboard_foot', (0.44, 0.02, 0.012), (KX, KY + 0.07, DZ + 0.006), beigeDark))
def keyrow(x0, yrow, widths, dark=()):
    x = x0
    for i, w in enumerate(widths):
        if w < 0: x += -w * U; continue
        ww = w * U
        z = DZ + 0.034 + (yrow - (KY - 0.07)) * math.tan(TILT)
        S(box('key', (ww - 0.002, U - 0.002, 0.009), (x + ww / 2, yrow, z), keysDark if (i in dark or w > 1.2 and w < 5) else keycap, bevel=0.0025, rot=(TILT, 0, 0)))
        x += ww
KL = KX - 0.2255; ky0 = KY - 0.058
keyrow(KL, ky0, [1.5, 1.25, 1.25, 6, 1.25, 1.25, 1.25, 1.25], dark=(0, 1, 2, 4, 5, 6, 7))
keyrow(KL, ky0 + U, [2.25] + [1] * 10 + [2.75])
keyrow(KL, ky0 + 2 * U, [1.75] + [1] * 11 + [2.25])
keyrow(KL, ky0 + 3 * U, [1.5] + [1] * 12 + [1.5])
keyrow(KL, ky0 + 4 * U, [1] * 13 + [2], dark=(0,))
keyrow(KL, ky0 + 5 * U + 0.008, [1, -1, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1], dark=(0, 7, 8, 9, 10))
NX = KL + 15 * U + 0.010
for r in range(3): keyrow(NX, ky0 + (2 + r) * U + (0.008 if r == 2 else 0) + (U if r == 2 else 0), [1, 1, 1], dark=(0, 1, 2))
keyrow(NX, ky0, [1, 1, 1], dark=(0, 1, 2)); keyrow(NX + U, ky0 + U, [1], dark=(0,))
PXn = NX + 3 * U + 0.010
for r in range(5): keyrow(PXn, ky0 + r * U, [1, 1, 1, 1] if r else [2, 1, 1], dark=(3,) if r else (2,))
for k in range(3): S(box('kb_led', (0.006, 0.003, 0.002), (PXn + 0.02 + k * 0.016, KY + 0.075, DZ + 0.047), led))
''' + head[kb_end:]
ma = head.index("# rainbow mouse pad: 3 strips"); mb = head.index("# ---------------------------------------------------------------- desk lamp")
head = head[:ma] + r'''# tie-dye mouse pad + two-button mouse
padM = bpy.data.materials.new('padRainbow'); padM.use_nodes = True
_nt = padM.node_tree; _b = _nt.nodes['Principled BSDF']; _b.inputs['Roughness'].default_value = 0.85; _b.inputs['Sheen Weight'].default_value = 0.5
_tc = _nt.nodes.new('ShaderNodeTexCoord'); _no = _nt.nodes.new('ShaderNodeTexNoise'); _no.inputs['Scale'].default_value = 5.0; _no.inputs['Detail'].default_value = 1.0
_nt.links.new(_tc.outputs['Object'], _no.inputs['Vector'])
_ramp = _nt.nodes.new('ShaderNodeValToRGB'); _nt.links.new(_no.outputs['Fac'], _ramp.inputs['Fac'])
_e = _ramp.color_ramp.elements; _e[0].position = 0.30; _e[0].color = (0.05, 0.25, 0.85, 1); _e[1].position = 0.70; _e[1].color = (0.9, 0.12, 0.15, 1)
for pos, c in ((0.42, (0.05, 0.7, 0.75, 1)), (0.52, (0.95, 0.85, 0.1, 1)), (0.61, (0.98, 0.5, 0.1, 1))):
    el = _ramp.color_ramp.elements.new(pos); el.color = c
_nt.links.new(_ramp.outputs['Color'], _b.inputs['Base Color'])
S(box('pad', (0.25, 0.21, 0.004), (0.50, 0.14, DZ + 0.002), padM, bevel=0.0015, rot=(0, 0, -0.08)))
S(sphere('mouse', 0.035, (0.50, 0.13, DZ + 0.02), beige, scale=(0.85, 1.45, 0.52)))
S(box('mouse_split', (0.002, 0.045, 0.004), (0.50, 0.155, DZ + 0.036), beigeDark))
S(box('mouse_seam', (0.055, 0.002, 0.004), (0.50, 0.135, DZ + 0.0375), beigeDark))

''' + head[mb:]
fa = head.index("# floppy disks + mug"); fb = head.index("S(cyl('mug', 0.035")
head = head[:fa] + r'''# floppy disks (proper: body, shutter, label with handwriting)
def G(name, parts, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    o = bpy.context.active_object; o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.location = loc; o.rotation_euler = rot
    return S(o)
def text_flat(name, body, size, loc, m, rz=0.0):
    bpy.ops.object.text_add(location=loc, rotation=(0, 0, rz))
    t = bpy.context.active_object; t.data.body = body; t.data.size = size; t.data.align_x = 'CENTER'
    bpy.ops.object.convert(target='MESH'); t.name = name
    t.data.materials.clear(); t.data.materials.append(m); return t
fl_cols = [mat('floppyBlack', (0.03, 0.03, 0.035), 0.45), mat('floppyBlue', (0.05, 0.12, 0.45), 0.45), mat('floppyRed', (0.5, 0.05, 0.05), 0.45), mat('floppyGrey', (0.45, 0.45, 0.47), 0.45)]
fl_label = mat('floppyLabel', (0.93, 0.92, 0.86), 0.8); fl_ink = mat('floppyInk', (0.05, 0.08, 0.35), 0.6)
def floppy(loc, rot, ci=0, text='CV.DOC'):
    parts = [box('f', (0.09, 0.094, 0.0033), (0, 0, 0), fl_cols[ci % 4], bevel=0.001),
             box('f', (0.045, 0.03, 0.0038), (0.008, 0.032, 0), metal),
             box('f', (0.012, 0.022, 0.0040), (0.016, 0.032, 0), fl_cols[ci % 4]),
             box('f', (0.07, 0.05, 0.0036), (0, -0.018, 0), fl_label),
             text_flat('f', text, 0.011, (0, -0.022, 0.0019), fl_ink)]
    return G('floppy', parts, loc, rot)
floppy((-0.26, 0.42, DZ + 0.002), (0, 0, 0.5), 1, 'GAMES')
floppy((0.30, 0.20, DZ + 0.002), (0, 0, -0.35), 0, 'CV.DOC')
floppy((0.315, 0.225, DZ + 0.0055), (0, 0, 0.25), 2, 'SU 26')
''' + head[fb:]
head = rep(head, "S(box('rug', (1.8, 1.3, 0.008), (0.1, -0.5, 0.004), rug))", "RUG_SLOT = True")
head = rep(head, "    z = 2.0 - 0.13 * math.sin(math.pi * ((u * 3) % 1))", "    z = 1.955 - 0.10 * math.sin(math.pi * ((u * 3) % 1))")
head = rep(head, "RX, RY, rs = -0.36, 0.30, 0.019", "RX, RY, rs = -0.33, 0.33, 0.019")
head = rep(head, "CX, CY = -0.47, 0.14", "CX, CY = -0.40, 0.19")
head = rep(head, "wood = mat('desk', (0.42, 0.24, 0.11), 0.42)", "wood = mat('desk', (0.58, 0.34, 0.16), 0.40)")
head = rep(head, "bear = mat('bear', (0.45, 0.25, 0.10), 0.95)", "bear = mat('bear', (0.66, 0.42, 0.20), 0.95)")
head = rep(head, "bearLight = mat('bearLight', (0.75, 0.55, 0.35), 0.95)", "bearLight = mat('bearLight', (0.88, 0.70, 0.46), 0.95)")
head = rep(head, "LAMP_DIR = Vector((0.30, -0.45, -1.0))", "LAMP_DIR = Vector((0.30, -0.75, -1.0))")
head = rep(head, "S(curtain_panel('curtainL', WX0 - 0.22, WX0 + 0.16, 9))", "S(curtain_panel('curtainL', WX0 - 0.26, WX0 + 0.05, 9))")
head = rep(head, "S(curtain_panel('curtainR', WX1 - 0.12, WX1 + 0.24, 9))", "S(curtain_panel('curtainR', WX1 - 0.04, WX1 + 0.26, 9))")
head = rep(head, "plane('sky', 4, 3, ((WX0 + WX1) / 2, Y1 + 1.6, 1.6)", "plane('sky', 7, 5, ((WX0 + WX1) / 2, Y1 + 1.6, 1.9)")
head = rep(head, '("hire me :)", sticky, 0.17, 0.33, -0.08), ("call mum", stickyP, -0.19, 0.06, 0.06)', '("hire me :)", sticky, 0.226, 0.30, -0.08), ("call mum", stickyP, -0.06, 0.038, 0.05)')
fa = head.index("# fairy lights draped across the back wall"); fb = head.index("# tape on the poster corners")
head = head[:fa] + r"""# fairy lights: pinned low across the wall
FP = [(-1.47, 1.41), (-0.84, 1.355), (-0.64, 1.335), (0.00, 1.285), (0.57, 1.30)]
SAG = [0.10, 0.012, 0.075, 0.06]
fl_pts = []
for (xa, za), (xb, zb), sag in zip(FP[:-1], FP[1:], SAG):
    n = max(2, int(round(abs(xb - xa) / 0.033)))
    for k in range(n):
        u = k / n
        fl_pts.append((xa + (xb - xa) * u, Y1 - 0.012, za + (zb - za) * u - sag * 4 * u * (1 - u)))
fl_pts.append((FP[-1][0], Y1 - 0.012, FP[-1][1]))
for k in range(1, 6): fl_pts.append((FP[-1][0] + 0.004 * math.sin(k * 1.7), Y1 - 0.012, FP[-1][1] - 0.033 * k))
S(bez('fairy_wire', fl_pts, 0.0016, wire))
for k, p in enumerate(fl_pts):
    if k % 2 == 1: S(sphere('fairy_bulb', 0.009, (p[0], p[1] - 0.006, p[2] - 0.012), bulbs))
fairyTape = mat('fairyTape', (0.92, 0.90, 0.80), 0.8)
for (x, z) in FP: S(box('fairy_tape', (0.032, 0.002, 0.013), (x, Y1 - 0.004, z + 0.002), fairyTape, rot=(0, 0.3, 0)))
""" + head[fb:]
head = rep(head, "for i, (txt, m, dx, dz, rz) in enumerate([", "NOTE_OBJS = []\nfor i, (txt, m, dx, dz, rz) in enumerate([")
head = rep(head, "    S(plane('sticky', 0.07, 0.07, (cx, cy, cz), (R90, rz, 0), m))\n    S(text_mesh('sticky_text', txt, 0.012, (cx, cy - 0.001, cz - 0.004), (R90, rz, 0), ink))",
           "    NOTE_OBJS.append((S(plane('sticky%d' % i, 0.07, 0.07, (cx, cy, cz), (R90, rz, 0), m)), txt))")
NEW = open('props3.py', 'r', encoding='utf-8').read()
NEW = rep(NEW, "top = np.array([0.45, 0.62, 0.95], np.float32); mid = np.array([1.0, 0.72, 0.42], np.float32); low = np.array([1.0, 0.50, 0.22], np.float32)",
          "top = np.array([0.16, 0.22, 0.52], np.float32); mid = np.array([0.98, 0.52, 0.34], np.float32); low = np.array([1.0, 0.40, 0.14], np.float32)")
NEW = rep(NEW, "glow = np.exp(-(((u - 0.72) * 2.2) ** 2 + ((v - 0.62) * 3.0) ** 2))[..., None]; skyA = skyA + glow * np.array([1.2, 0.9, 0.5], np.float32)",
          "glow = np.exp(-(((u - 0.72) * 4.0) ** 2 + ((v - 0.66) * 6.0) ** 2))[..., None]; skyA = skyA + glow * np.array([0.9, 0.5, 0.18], np.float32)")
NEW = rep(NEW, "('draw-3-shake-it-out.png', 0.42, 1.36, 0.16, 0.05), ('draw-5-look-around.png', -0.74, 1.24, 0.17, -0.08), ('draw-8-do-it-together.png', 0.15, 1.34, 0.15, 0.04)",
          "('draw-3-shake-it-out.png', 0.43, 1.405, 0.16, 0.05), ('draw-5-look-around.png', -0.74, 1.212, 0.17, -0.08), ('draw-8-do-it-together.png', 0.19, 1.405, 0.15, 0.04)")
pbr = rep(pbr, "for m in list(bpy.data.materials):\n    k = RECIPES.get(m.name)", "RECIPES.update(RECIPES3)\nfor m in list(bpy.data.materials):\n    k = RECIPES.get(m.name)")
pbr = rep(pbr, "bump(fine.outputs['Fac'], 0.08)", "bump(fine.outputs['Fac'], 0.02)")
pbr = rep(pbr, "big = noise(2.5, 4); fine = noise(120.0, 10, 0.7)", "big = noise(2.5, 4); fine = noise(40.0, 6, 0.6)")

# Windows ONEAPI Intel Arc GPU setup (fallback CPU)
head = rep(head, "prefs.compute_device_type = 'METAL'; prefs.get_devices()", "prefs.compute_device_type = 'ONEAPI'; prefs.get_devices()")
head = rep(head, "for d in prefs.devices: d.use = True", "for d in prefs.devices: d.use = (d.type == 'ONEAPI')")
# Point HERE properly for textures
head = head.replace("HERE = os.path.dirname(os.path.abspath(__file__))", f"HERE = r'{HERE}'")

# Execute build without tail3 auto-render
ns = {'__file__': os.path.join(HERE, 'build_room3.py')}
exec("import time; T0 = time.time()\n" + head + NEW + pbr, ns)

bpy = ns['bpy']
bmesh = ns['bmesh']
math = ns['math']
Vector = ns['Vector']
scene = ns['scene']
Y1 = ns['Y1']
WX0, WX1, WZ0, WZ1 = ns['WX0'], ns['WX1'], ns['WZ0'], ns['WZ1']
MX, MY, MZ, CW, CH, CD = ns['MX'], ns['MY'], ns['MZ'], ns['CW'], ns['CH'], ns['CD']
lamp_light = ns['lamp_light']
curtain_mat = ns['curtain']

# Apply curtain translucency (same as tail3.py)
nt = curtain_mat.node_tree
out_n = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
b_n = nt.nodes['Principled BSDF']
tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
tr.inputs['Color'].default_value = (1.0, 0.78, 0.56, 1)
mx = nt.nodes.new('ShaderNodeMixShader')
mx.inputs['Fac'].default_value = 0.5
nt.links.new(b_n.outputs['BSDF'], mx.inputs[1])
nt.links.new(tr.outputs['BSDF'], mx.inputs[2])
nt.links.new(mx.outputs['Shader'], out_n.inputs['Surface'])

# Physical fix for CRT blue edge leakage: ZERO screen emission during env passes!
sm = bpy.data.materials['screen']
s_bsdf = sm.node_tree.nodes['Principled BSDF']
s_bsdf.inputs['Base Color'].default_value = (0.008, 0.009, 0.011, 1.0)
s_bsdf.inputs['Emission Strength'].default_value = 0.0

# Neutralize bear fur during POC if desired? Keep ON for realistic timing benchmark.
for o in [o for o in bpy.data.objects if o.name.startswith('bear_') and o.data.materials and o.data.materials[0].name in ('bear', 'bearLight')]:
    md = o.modifiers.new('fur', 'PARTICLE_SYSTEM')
    ps = o.particle_systems[-1].settings
    ps.type = 'HAIR'; ps.count = 2200; ps.hair_length = 0.011; ps.child_type = 'INTERPOLATED'
    try:
        ps.rendered_child_count = 10; ps.child_length = 1.0; ps.roughness_2 = 0.02
        ps.root_radius = 0.6; ps.tip_radius = 0.1; ps.radius_scale = 0.0012
    except Exception:
        pass

# Lights + Cameras
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
bg_node = world.node_tree.nodes['Background']
bpy.ops.object.light_add(type='SUN', location=(2.5, 2.5, 3.0))
sun = bpy.context.active_object; sun.name = 'Sun'
bpy.ops.object.light_add(type='AREA', location=((WX0 + WX1) / 2, Y1 - 0.02, (WZ0 + WZ1) / 2))
fill = bpy.context.active_object; fill.name = 'WindowFill'
fill.data.shape = 'RECTANGLE'; fill.data.size = WX1 - WX0; fill.data.size_y = WZ1 - WZ0
fill.rotation_euler = (math.radians(-90), 0, 0)
for _o in bpy.data.objects:
    if _o.name.startswith('lamp_bulb'): _o.visible_shadow = False

SC = Vector((MX, MY - 0.02 - CD / 2 - 0.009, MZ + CH / 2 + 0.015))
def add_cam(name, loc, target, fov_deg):
    bpy.ops.object.camera_add(location=loc)
    c = bpy.context.active_object; c.name = name
    c.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    c.data.sensor_fit = 'HORIZONTAL'; c.data.sensor_width = 36; c.data.lens = 18 / math.tan(math.radians(fov_deg) / 2)
    c.data.clip_start = 0.02
    return c

A_POS, A_TGT = Vector((0.20, -1.70, 1.40)), Vector((0.12, 0.40, 1.03))
camA = add_cam('CamA', A_POS, A_TGT, 72.0)

# Configure Cycles for fast low-res POC
scene.cycles.use_denoising = True
scene.cycles.use_auto_tile = True
scene.cycles.tile_size = 512
scene.render.use_persistent_data = True
scene.render.resolution_x = RES
scene.render.resolution_y = RES
scene.render.resolution_percentage = 100
scene.cycles.samples = SPP
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
scene.view_settings.exposure = 0.5
scene.camera = camA

# Helper: build procedural sky array for each TOD preset
def make_sky_img(name, top, mid, low, glow_col, glow_pos, glow_sx, glow_sy, tree_col, stars=False):
    Ws, Hs = 512, 512
    yy, xx = np.mgrid[0:Hs, 0:Ws].astype(np.float32)
    u = xx / Ws; v = yy / Hs
    t = np.clip(v * 1.5, 0, 1)[..., None]
    arr = np.array(top, np.float32) * (1 - t) + np.array(mid, np.float32) * t
    t2 = np.clip((v - 0.55) * 4, 0, 1)[..., None]
    arr = arr * (1 - t2) + np.array(low, np.float32) * t2
    gx, gy = glow_pos
    glow = np.exp(-(((u - gx) * glow_sx) ** 2 + ((v - gy) * glow_sy) ** 2))[..., None]
    arr = arr + glow * np.array(glow_col, np.float32)
    if stars:
        rng = np.random.RandomState(42)
        smask = (rng.rand(Hs, Ws) > 0.9965) & (v < 0.66)
        arr[smask] += np.array([0.85, 0.90, 1.0], np.float32) * rng.uniform(0.5, 1.5, size=(smask.sum(), 1)).astype(np.float32)
    hill = 0.70 + 0.05 * np.sin(u * 9) + 0.03 * np.sin(u * 23 + 1) + 0.015 * np.sin(u * 61)
    tree = np.clip((v - hill) * 40, 0, 1)[..., None]
    arr = arr * (1 - tree) + np.array(tree_col, np.float32) * tree
    img = bpy.data.images.new(name, Ws, Hs, alpha=False)
    rgba = np.concatenate([np.clip(arr, 0, 10), np.ones((Hs, Ws, 1), np.float32)], axis=2)
    img.pixels = rgba[::-1].ravel().tolist()
    img.pack()
    return img

def set_sky(img, emit_strength):
    om = bpy.data.materials['outside']
    ont = om.node_tree
    for n in ont.nodes:
        if n.type == 'TEX_IMAGE':
            n.image = img
        elif n.type == 'BSDF_PRINCIPLED':
            n.inputs['Emission Strength'].default_value = emit_strength

# Build closed curtains (draped gently forward past sill edge y=0.63 so plant/trophy never clip)
def make_curtain(name, x0, x1, gather, y_base):
    bm = bmesh.new()
    nx, nz = 40, 30
    z0, z1 = WZ0 - 0.25, WZ1 + 0.18
    verts = []
    for j in range(nz + 1):
        row = []
        v = j / nz
        # Top stays anchored near rod (Y1-0.08=0.72), lower cloth drapes forward past sill (y=0.60)
        y_drape = (Y1 - 0.08) * v + y_base * (1.0 - v)
        for i in range(nx + 1):
            u = i / nx
            z = z0 + (z1 - z0) * v
            x = x0 + (x1 - x0) * u
            y = y_drape - 0.028 * math.sin(u * math.pi * gather) * (0.55 + 0.45 * v)
            row.append(bm.verts.new((x, y, z)))
        verts.append(row)
    for j in range(nz):
        for i in range(nx):
            bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    me.uv_layers.new(name='UVMap')
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.006
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.modifier_apply(modifier='sol')
    for p in me.polygons: p.use_smooth = True
    o.data.materials.clear(); o.data.materials.append(curtain_mat)
    return o

cL_open = bpy.data.objects['curtainL']
cR_open = bpy.data.objects['curtainR']
cL_closed = make_curtain('curtainL_closed', WX0 - 0.26, (WX0 + WX1) / 2 + 0.005, 11, Y1 - 0.28)
cR_closed = make_curtain('curtainR_closed', (WX0 + WX1) / 2 - 0.005, WX1 + 0.26, 11, Y1 - 0.28)

def set_curtain_closed(closed):
    cL_open.hide_render = closed; cR_open.hide_render = closed
    cL_closed.hide_render = not closed; cR_closed.hide_render = not closed

# Preserve original bulb/wire geometry; modulate emission cleanly
lamp_bsdf = bpy.data.materials['lampBulb'].node_tree.nodes['Principled BSDF']
fairy_bsdf = bpy.data.materials['fairy'].node_tree.nodes['Principled BSDF']
led_bsdf = bpy.data.materials['led'].node_tree.nodes['Principled BSDF']
lamp_e0 = 240.0
lamp_b0 = lamp_bsdf.inputs['Emission Strength'].default_value
fairy_b0 = 30.0
led_e0 = led_bsdf.inputs['Emission Strength'].default_value

PRESETS = {
    'morning': {
        'sky': make_sky_img('sky_morning', [0.28, 0.56, 0.94], [0.76, 0.87, 0.98], [1.0, 0.84, 0.68], [1.0, 0.90, 0.72], (0.28, 0.56), 3.6, 5.0, [0.10, 0.16, 0.07]),
        'sky_emit': 3.3, 'sun_dir': (-0.52, -0.56, -0.64), 'sun_col': (1.0, 0.86, 0.68), 'sun_e': 13.0, 'sun_ang': 2.5,
        'fill_col': (0.86, 0.93, 1.0), 'fill_e': 18.0, 'amb_col': (0.76, 0.86, 1.0), 'amb_e': 0.06,
        'tr_col': (1.0, 0.90, 0.78, 1.0),
    },
    'afternoon': {
        'sky': make_sky_img('sky_afternoon', [0.16, 0.44, 0.90], [0.52, 0.76, 0.97], [0.85, 0.93, 1.0], [1.0, 0.97, 0.88], (0.52, 0.28), 3.0, 4.0, [0.09, 0.18, 0.06]),
        'sky_emit': 3.6, 'sun_dir': (-0.42, -0.34, -0.84), 'sun_col': (1.0, 0.95, 0.86), 'sun_e': 18.0, 'sun_ang': 1.8,
        'fill_col': (0.80, 0.90, 1.0), 'fill_e': 24.0, 'amb_col': (0.78, 0.88, 1.0), 'amb_e': 0.075,
        'tr_col': (1.0, 0.96, 0.88, 1.0),
    },
    'sunset': {
        'sky': make_sky_img('sky_sunset', [0.16, 0.22, 0.52], [0.98, 0.52, 0.34], [1.0, 0.40, 0.14], [0.9, 0.5, 0.18], (0.72, 0.66), 4.0, 6.0, [0.10, 0.12, 0.05]),
        'sky_emit': 3.2, 'sun_dir': (-0.62, -0.50, -0.60), 'sun_col': (1.0, 0.62, 0.30), 'sun_e': 16.0, 'sun_ang': 2.0,
        'fill_col': (1.0, 0.82, 0.62), 'fill_e': 10.0, 'amb_col': (0.95, 0.62, 0.40), 'amb_e': 0.04,
        'tr_col': (1.0, 0.72, 0.45, 1.0),
    },
    'night': {
        'sky': make_sky_img('sky_night', [0.02, 0.04, 0.12], [0.05, 0.10, 0.24], [0.09, 0.16, 0.30], [0.68, 0.78, 1.0], (0.70, 0.26), 7.5, 7.5, [0.02, 0.03, 0.04], stars=True),
        'sky_emit': 1.45, 'sun_dir': (-0.46, -0.52, -0.72), 'sun_col': (0.64, 0.78, 1.0), 'sun_e': 2.0, 'sun_ang': 1.2,
        'fill_col': (0.36, 0.52, 0.95), 'fill_e': 3.4, 'amb_col': (0.14, 0.22, 0.48), 'amb_e': 0.018,
        'tr_col': (0.48, 0.62, 0.95, 1.0),
    },
}

def apply_env(name, lamp_on, fairy_on, closed):
    set_curtain_closed(closed)
    if name == 'dark':
        sun.data.energy = 0.0
        fill.data.energy = 0.0
        bg_node.inputs['Strength'].default_value = 0.0
        set_sky(PRESETS['night']['sky'], 0.0)
        led_bsdf.inputs['Emission Strength'].default_value = 0.0
    else:
        p = PRESETS[name]
        set_sky(p['sky'], p['sky_emit'])
        sun.data.energy = p['sun_e']; sun.data.color = p['sun_col']; sun.data.angle = math.radians(p['sun_ang'])
        sun.rotation_euler = Vector(p['sun_dir']).normalized().to_track_quat('-Z', 'Y').to_euler()
        fill.data.energy = p['fill_e']; fill.data.color = p['fill_col']
        bg_node.inputs['Color'].default_value = p['amb_col'] + (1.0,)
        bg_node.inputs['Strength'].default_value = p['amb_e']
        tr.inputs['Color'].default_value = p['tr_col']
        led_bsdf.inputs['Emission Strength'].default_value = led_e0
    lamp_light.data.energy = lamp_e0 if lamp_on else 0.0
    lamp_bsdf.inputs['Emission Strength'].default_value = lamp_b0 if lamp_on else 0.0
    fairy_bsdf.inputs['Emission Strength'].default_value = fairy_b0 if fairy_on else 0.0

def render_pair(stem, save_hdr=True, save_png=True):
    timings = {}
    if save_hdr:
        scene.render.image_settings.file_format = 'HDR'
        hdr_path = os.path.join(POC_OUT, stem + '.hdr')
        scene.render.filepath = hdr_path
        t = time.time(); bpy.ops.render.render(write_still=True); timings['render_s'] = round(time.time() - t, 2)
        if save_png:
            img = bpy.data.images.load(hdr_path)
            scene.render.image_settings.file_format = 'PNG'
            scene.render.image_settings.color_mode = 'RGB'
            img.save_render(os.path.join(POC_OUT, stem + '.png'), scene=scene)
            bpy.data.images.remove(img)
    elif save_png:
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_mode = 'RGB'
        scene.render.filepath = os.path.join(POC_OUT, stem + '.png')
        t = time.time(); bpy.ops.render.render(write_still=True); timings['render_s'] = round(time.time() - t, 2)
    return timings

log = {'res': RES, 'spp': SPP, 'device': scene.cycles.device, 'renders': {}}

def record(key, name, lamp_on, fairy_on, closed, save_hdr=True, save_png=True):
    apply_env(name, lamp_on, fairy_on, closed)
    # Render PNG only for quick visual POC review (and HDR once on sunset/lamp/fairy to measure exact HDR sizes)
    tm = render_pair(key, save_hdr=save_hdr, save_png=save_png)
    sz = {}
    for ext in ('png', 'hdr'):
        fp = os.path.join(POC_OUT, f'{key}.{ext}')
        if os.path.exists(fp): sz[ext + '_bytes'] = os.path.getsize(fp)
    log['renders'][key] = {**tm, **sz}
    print('POC_DONE', key, log['renders'][key], flush=True)

if CURTAIN_ONLY:
    record('poc_sunset_closed', 'sunset', True, True, True, save_hdr=False, save_png=True)
else:
    # 4 TOD env-only open (no lamp, no fairy, no blue screen emission)
    for tod in ('morning', 'afternoon', 'sunset', 'night'):
        record(f'poc_env_{tod}_open', tod, False, False, False, save_hdr=(tod == 'sunset'), save_png=True)
    # 1 closed sunset POC + 1 closed morning POC to verify fabric drapes & blocking
    record('poc_env_sunset_closed', 'sunset', False, False, True, save_hdr=False, save_png=True)
    record('poc_env_morning_closed', 'morning', False, False, True, save_hdr=False, save_png=True)
    # 2 shared linear light-contribution delta passes (lamp-only, fairy-only)
    record('poc_delta_lamp', 'dark', True, False, False, save_hdr=True, save_png=True)
    record('poc_delta_fairy', 'dark', False, True, False, save_hdr=True, save_png=True)
    # 1 combined sunset+lamp+fairy sanity preview (matches classic room look without blue screen bleed!)
    record('poc_check_sunset_all_on', 'sunset', True, True, False, save_hdr=False, save_png=True)
    # 1 night+lamp+fairy cozy preview
    record('poc_check_night_all_on', 'night', True, True, False, save_hdr=False, save_png=True)

with open(os.path.join(POC_OUT, 'poc_stats.json'), 'w', encoding='utf-8') as f:
    json.dump(log, f, indent=2)
print('POC_COMPLETE', json.dumps(log), flush=True)
os.chdir(cwd0)
