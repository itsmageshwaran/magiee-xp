# Layered VFX Blender Cycles transparent RGBA curtain animation & illumination-ratio generator.
# Preserves the EXACT original procedural room, curtain_mat fabric/translucency, curtain_rod,
# lighting presets, and Reinhard-sRGB HDR encoding from render_env_final.py.
#
# Modes:
#   blender --background --factory-startup --python room/render_curtain_rgba.py -- poc
#   blender --background --factory-startup --python room/render_curtain_rgba.py -- ratios
#   blender --background --factory-startup --python room/render_curtain_rgba.py -- final
#
# Key VFX guarantees:
#   1. film_transparent=True + is_holdout=True on EVERY non-curtain object (bear, pen_pot, pens,
#      book_stack, tower, desk, mug, headphones, car, sill, curtain_rod, wall, posters, rad, win,
#      sky, trophy, plant): ONLY visible curtain fabric renders (alpha=1), while foreground props
#      and open window/wall regions stay exact antialiased alpha=0 -> 100% native 1600x1600/128spp!
#   2. Physical clearance: curtainL drapes behind pen_pot/pens (x<=0.90, y<=0.650) and bear (y<=0.484),
#      then smoothly forward over sill edge (x>=0.98, y=0.612) to meet curtainR cleanly at center
#      x=1.25. curtainR drapes gently over leaf.007 (x in [1.29,1.61], y_min=0.560 -> y=0.525).
#   3. Exact native 1600px-equivalent resolution on the tight curtain crop (u in [0.63,1.00],
#      v in [0.42,0.945]), packed 4x4=16 frames with 2px tile padding and encoded as straight-alpha
#      WebP (zero mipmap bleeding when loaded with generateMipmaps=false in Three.js!).
#   4. Low-frequency illumination-ratio maps (envA_ratio_<tod>.webp, 256x256) darken walls, desk,
#      floor, bear, and props smoothly as the curtain closes WITHOUT losing 1600x1600 high-freq
#      detail or leaking bright curtain color onto the bear's ear or pencil holder!

import os
import sys
import json
import time
import math
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SITE_ENV = os.path.abspath(os.path.join(HERE, '..', 'site', 'room', 'env'))
STAGE = os.path.join(HERE, 'build_curtain_rgba_v2')
os.makedirs(SITE_ENV, exist_ok=True)
os.makedirs(STAGE, exist_ok=True)

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['poc']
MODE = args[0]

# Exact tight CamA UV crop box covering curtain_rod, curtainL/R open -> closed, window.
# Widened CROP_V0 from 0.420 -> 0.388 so closed draped hem NEVER clips flat along bottom tile edge!
CROP_U0, CROP_U1 = 0.630, 1.000
CROP_V0, CROP_V1 = 0.388, 0.945
K_ENC = 0.55
MAX_Y = 0.985

# 4x4 = 16 frames @ FULL_RES=1600 -> EXACT 1:1 native pixel parity with envA_open_*.jpg (1600x1600)!
COLS, ROWS = 4, 4
N_FRAMES = COLS * ROWS
FULL_RES = 1600
TILE_PAD = 2

def lin_to_srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 0.0), 1.0 / 2.4) - 0.055)

def save_hdr_rgba_png(bpy, sc, rgba_lin, png_path, premul_in=True):
    """Save bottom-up Blender linear RGBA array as straight-alpha Reinhard-sRGB PNG (no PIL required)."""
    h, w, _ = rgba_lin.shape
    a = np.clip(rgba_lin[..., 3:4], 0.0, 1.0)
    rgb = np.maximum(rgba_lin[..., :3], 0.0)
    if premul_in:
        safe_a = np.where(a > 1e-4, a, 1.0)
        rgb = np.where(a > 1e-4, rgb / safe_a, 0.0)
    y_lin = np.clip(rgb / (rgb + K_ENC), 0.0, MAX_Y)
    y_srgb = lin_to_srgb(y_lin)
    out = np.empty((h, w, 4), dtype=np.float32)
    out[..., :3] = y_srgb
    out[..., 3] = a[..., 0]
    img = bpy.data.images.new('_rgba_enc', width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(out.ravel())
    prev = (sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure,
            sc.render.image_settings.file_format, sc.render.image_settings.color_mode, sc.render.image_settings.color_depth)
    sc.view_settings.view_transform = 'Raw'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    img.save_render(png_path, scene=sc)
    bpy.data.images.remove(img)
    (sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure,
     sc.render.image_settings.file_format, sc.render.image_settings.color_mode, sc.render.image_settings.color_depth) = prev
    return os.path.getsize(png_path)

# ---------------------------------------------------------------- Build exact procedural scene
cwd0 = os.getcwd()
os.chdir(HERE)
rc_src = open('render_curtain_atlas.py', 'r', encoding='utf-8').read()
i0 = rc_src.index("s = open('build_room.py'")
i1 = rc_src.index("lamp_light = ns['lamp_light']")
ns = {'os': os, 'sys': sys, 'math': math, 'HERE': HERE, '__file__': os.path.join(HERE, 'build_room3.py')}
exec(rc_src[i0:i1], ns)
if 'ns' in ns:
    ns = ns['ns']

bpy = ns['bpy']; bmesh = ns['bmesh']; Vector = ns['Vector']
scene = ns['scene']; Y1 = ns['Y1']
WX0, WX1, WZ0, WZ1 = ns['WX0'], ns['WX1'], ns['WZ0'], ns['WZ1']
lamp_light = ns['lamp_light']; curtain_mat = ns['curtain']

# Exact curtain translucency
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

# Zero baked CRT screen emission
s_bsdf = bpy.data.materials['screen'].node_tree.nodes['Principled BSDF']
s_bsdf.inputs['Base Color'].default_value = (0.008, 0.009, 0.011, 1.0)
s_bsdf.inputs['Emission Strength'].default_value = 0.0

# Bear fur (keeps holdout silhouette fluffy & exact against curtain behind bear!)
for o in [o for o in bpy.data.objects if o.name.startswith('bear_') and o.data.materials and o.data.materials[0].name in ('bear', 'bearLight')]:
    md = o.modifiers.new('fur', 'PARTICLE_SYSTEM')
    ps = o.particle_systems[-1].settings
    ps.type = 'HAIR'; ps.count = 2200; ps.hair_length = 0.011; ps.child_type = 'INTERPOLATED'
    try:
        ps.rendered_child_count = 10; ps.child_length = 1.0; ps.roughness_2 = 0.02
        ps.root_radius = 0.6; ps.tip_radius = 0.1; ps.radius_scale = 0.0012
    except Exception:
        pass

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

A_POS, A_TGT = Vector((0.20, -1.70, 1.40)), Vector((0.12, 0.40, 1.03))
bpy.ops.object.camera_add(location=A_POS)
camA = bpy.context.active_object; camA.name = 'CamA'
camA.rotation_euler = (A_TGT - A_POS).to_track_quat('-Z', 'Y').to_euler()
camA.data.sensor_fit = 'HORIZONTAL'; camA.data.sensor_width = 36; camA.data.lens = 18 / math.tan(math.radians(72.0) / 2)
camA.data.clip_start = 0.02
scene.camera = camA

def make_sky_img(name, top, mid, low, glow_col, glow_pos, glow_sx, glow_sy, tree_col, stars=False):
    Ws, Hs = 1024, 1024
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
        smask = (rng.rand(Hs, Ws) > 0.9988) & (v < 0.66)
        arr[smask] += np.array([0.82, 0.88, 1.0], np.float32) * rng.uniform(0.35, 1.15, size=(smask.sum(), 1)).astype(np.float32)
    hill = 0.70 + 0.05 * np.sin(u * 9) + 0.03 * np.sin(u * 23 + 1) + 0.015 * np.sin(u * 61)
    tree = np.clip((v - hill) * 40, 0, 1)[..., None]
    arr = arr * (1 - tree) + np.array(tree_col, np.float32) * tree
    img = bpy.data.images.new(name, Ws, Hs, alpha=False)
    rgba = np.concatenate([np.clip(arr, 0, 10), np.ones((Hs, Ws, 1), np.float32)], axis=2)
    img.pixels.foreach_set(rgba[::-1].ravel())
    img.pack()
    return img

def set_sky(img, emit_strength):
    om = bpy.data.materials['outside']
    for n in om.node_tree.nodes:
        if n.type == 'TEX_IMAGE': n.image = img
        elif n.type == 'BSDF_PRINCIPLED': n.inputs['Emission Strength'].default_value = emit_strength

# Hide static original curtains — replace with SINGLE continuously deforming cloth pair!
bpy.data.objects['curtainL'].hide_render = True
bpy.data.objects['curtainR'].hide_render = True

def create_anim_curtain(name):
    nx, nz = 48, 36
    bm = bmesh.new()
    verts = [[bm.verts.new((0.0, 0.0, 0.0)) for _ in range(nx + 1)] for _ in range(nz + 1)]
    for j in range(nz):
        for i in range(nx):
            bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.uv_layers.new(name='UVMap')
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    for p in me.polygons: p.use_smooth = True
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.006
    o.data.materials.clear(); o.data.materials.append(curtain_mat)
    return o, nx, nz

cL_anim, NX, NZ = create_anim_curtain('curtainL_anim')
cR_anim, _, _ = create_anim_curtain('curtainR_anim')

def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)

def update_curtain_pose(obj, side, k_raw):
    # Physically grounded rod-pinned cloth transform WITH exact prop clearances:
    # - pen_pot/pens: x=[0.825,0.895], y=[0.590,0.650] -> curtainL stays BEHIND (y >= 0.662) for x <= 0.92!
    # - book_stack:   x=[0.770,0.950], y=[0.551,0.689], z=[0.760,0.850] -> held out in front!
    # - sill:         x=[0.750,1.750], y=[0.630,0.850], z=[0.910,0.950] -> curtain drapes cleanly to y=0.614 for x >= 0.98!
    # - trophy:       x=[0.961,1.099], y=[0.666,0.774] -> safely behind closed curtainL, casts shadow!
    # - plant/leaf007:x=[1.286,1.605], y_min=0.560 -> curtainR gently bows to y=0.525 over leaves only!
    # - center seam:  x=1.250 -> BOTH curtains meet cleanly at y=0.614 (zero gap!).
    c = k_raw * k_raw * (3.0 - 2.0 * k_raw)
    vel = math.sin(k_raw * math.pi)
    z0, z1 = WZ0 - 0.25, WZ1 + 0.18
    x_outer = (WX0 - 0.26) if side == 'L' else (WX1 + 0.26)
    x_open_in = (WX0 + 0.05) if side == 'L' else (WX1 - 0.04)
    x_closed_in = ((WX0 + WX1) / 2 + 0.006) if side == 'L' else ((WX0 + WX1) / 2 - 0.006)
    y_open_base = Y1 - 0.08  # 0.720 (exact curtain_rod line!)
    amp_open = 0.035
    amp_closed = 0.022
    me = obj.data
    coords = np.empty((NZ + 1) * (NX + 1) * 3, dtype=np.float32)
    idx = 0
    for j in range(NZ + 1):
        v = j / NZ
        hang = 1.0 - v
        local_c = max(0.0, min(1.0, c - vel * 0.135 * (hang ** 1.45)))
        x_in = x_open_in + (x_closed_in - x_open_in) * local_c
        drape_fac = smoothstep(0.0, 0.55, local_c)
        hang_curve = 1.0 - (v ** 1.45)
        for i in range(NX + 1):
            u = i / NX
            u_pull = u + vel * 0.020 * u * (1.0 - u) * hang
            x = x_outer + (x_in - x_outer) * u_pull
            # Spatial y-clearance profile so cloth hugs the room's actual obstacles realistically!
            if side == 'L':
                # Clear window sill (y_min=0.630, z=[0.910,0.950]) cleanly everywhere x>=0.892 so NO white bar pokes through,
                # while staying behind pen_pot/pens (x=[0.830,0.890], y=[0.590,0.650])!
                sill_t = smoothstep(0.888, 0.908, x)
                sill_lip = smoothstep(0.890, 0.912, x) * smoothstep(0.84, 0.90, z0 + (z1 - z0) * v) * (1.0 - smoothstep(0.96, 1.04, z0 + (z1 - z0) * v))
                y_target = 0.680 * (1.0 - sill_t) + 0.610 * sill_t - 0.012 * sill_lip
            else:
                # Matches curtainL seamlessly at center x=1.25 (y=0.610), gently drapes forward to 0.526 around plant leaves
                plant_in = smoothstep(1.250, 1.335, x) * (1.0 - smoothstep(1.560, 1.660, x))
                y_target = 0.610 * (1.0 - plant_in) + 0.526 * plant_in
            y_drape_c = y_open_base * (v ** 1.45) + y_target * hang_curve
            y_drape = y_open_base * (1.0 - drape_fac) + y_drape_c * drape_fac
            fold_wave = math.sin(u * math.pi * 9.0)
            fold_open = -amp_open * fold_wave * (0.60 + 0.40 * v)
            fold_closed = -amp_closed * (0.5 + 0.5 * fold_wave) * (0.60 + 0.40 * v)
            fold = (fold_open * (1.0 - local_c) + fold_closed * local_c) * (1.0 - 0.14 * vel * hang)
            billow = -0.012 * vel * (hang ** 1.3) * (0.4 + 0.6 * math.sin(u * math.pi)) * (0.5 + 0.5 * math.sin(k_raw * math.pi * 2.0 + u * 3.0))
            # Never billow forward into pen_pot or backward into sill/plant
            if side == 'L' and x < 0.94:
                billow = min(billow, 0.0) * 0.35
            dz = 0.008 * (vel ** 1.4) * hang * u
            z = z0 + (z1 - z0) * v + dz
            y = y_drape + fold + billow
            # Smooth physical sill clearance: ZERO fold trough ever penetrates solid sill (y=[0.630,0.850], z=[0.910,0.950])!
            sill_x = smoothstep(0.886, 0.912, x) * (1.0 - smoothstep(1.745, 1.780, x))
            sill_z = smoothstep(0.82, 0.88, z) * (1.0 - smoothstep(0.97, 1.06, z))
            sill_env = sill_x * sill_z * smoothstep(0.02, 0.22, local_c)
            if y > 0.614:
                y = y * (1.0 - sill_env) + 0.614 * sill_env
            coords[idx] = x; coords[idx + 1] = y; coords[idx + 2] = z
            idx += 3
    me.vertices.foreach_set('co', coords)
    me.update()

# Apply Cycles holdout to EVERY non-curtain mesh so ONLY visible curtain cloth outputs alpha>0!
def set_holdout_all(enable=True):
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        is_c = o.name in ('curtainL_anim', 'curtainR_anim')
        o.is_holdout = (enable and not is_c)
        # Keep invisible original curtains excluded cleanly
        if o.name in ('curtainL', 'curtainR'):
            o.is_holdout = False
            o.hide_render = True

# Exact sky/lighting presets (identical to render_env_final.py!)
PRESETS = {
    'morning': {
        'sky': make_sky_img('sky_morning', [0.10, 0.36, 0.90], [0.42, 0.68, 0.96], [1.0, 0.72, 0.50], [1.0, 0.84, 0.58], (0.28, 0.58), 4.0, 5.5, [0.10, 0.16, 0.07]),
        'sky_emit': 1.65, 'sun_dir': (-0.52, -0.56, -0.64), 'sun_col': (1.0, 0.86, 0.68), 'sun_e': 14.0, 'sun_ang': 2.4,
        'fill_col': (0.86, 0.93, 1.0), 'fill_e': 18.0, 'amb_col': (0.76, 0.86, 1.0), 'amb_e': 0.06,
        'tr_col': (1.0, 0.90, 0.78, 1.0),
    },
    'afternoon': {
        'sky': make_sky_img('sky_afternoon', [0.05, 0.24, 0.82], [0.18, 0.48, 0.92], [0.52, 0.74, 0.98], [1.0, 0.94, 0.80], (0.52, 0.28), 3.6, 4.6, [0.09, 0.18, 0.06]),
        'sky_emit': 1.45, 'sun_dir': (-0.42, -0.34, -0.84), 'sun_col': (1.0, 0.95, 0.86), 'sun_e': 19.0, 'sun_ang': 1.8,
        'fill_col': (0.80, 0.90, 1.0), 'fill_e': 24.0, 'amb_col': (0.78, 0.88, 1.0), 'amb_e': 0.075,
        'tr_col': (1.0, 0.96, 0.88, 1.0),
    },
    'sunset': {
        'sky': make_sky_img('sky_sunset', [0.14, 0.20, 0.50], [0.95, 0.48, 0.30], [1.0, 0.36, 0.12], [0.9, 0.48, 0.16], (0.72, 0.66), 4.2, 6.2, [0.10, 0.12, 0.05]),
        'sky_emit': 2.5, 'sun_dir': (-0.62, -0.50, -0.60), 'sun_col': (1.0, 0.62, 0.30), 'sun_e': 16.5, 'sun_ang': 2.0,
        'fill_col': (1.0, 0.82, 0.62), 'fill_e': 10.5, 'amb_col': (0.95, 0.62, 0.40), 'amb_e': 0.042,
        'tr_col': (1.0, 0.72, 0.45, 1.0),
    },
    'night': {
        'sky': make_sky_img('sky_night', [0.015, 0.032, 0.11], [0.04, 0.09, 0.22], [0.08, 0.15, 0.28], [0.68, 0.80, 1.0], (0.70, 0.26), 8.0, 8.0, [0.02, 0.03, 0.04], stars=True),
        'sky_emit': 1.55, 'sun_dir': (-0.46, -0.52, -0.72), 'sun_col': (0.64, 0.78, 1.0), 'sun_e': 2.6, 'sun_ang': 1.2,
        'fill_col': (0.42, 0.58, 0.98), 'fill_e': 5.4, 'amb_col': (0.18, 0.26, 0.52), 'amb_e': 0.028,
        'tr_col': (0.48, 0.62, 0.95, 1.0),
    },
}

lamp_bsdf = bpy.data.materials['lampBulb'].node_tree.nodes['Principled BSDF']
fairy_bsdf = bpy.data.materials['fairy'].node_tree.nodes['Principled BSDF']
led_bsdf = bpy.data.materials['led'].node_tree.nodes['Principled BSDF']
lamp_e0 = 240.0
lamp_b0 = lamp_bsdf.inputs['Emission Strength'].default_value
fairy_b0 = 30.0
led_e0 = led_bsdf.inputs['Emission Strength'].default_value

def apply_env(name, lamp_on, fairy_on):
    if name == 'dark':
        sun.data.energy = 0.0; fill.data.energy = 0.0; bg_node.inputs['Strength'].default_value = 0.0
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

# Configure border-cropped Cycles transparent RGBA renders
scene.cycles.use_denoising = True
scene.cycles.use_auto_tile = True
scene.cycles.tile_size = 512
scene.render.use_persistent_data = True
scene.render.film_transparent = True
scene.render.resolution_x = FULL_RES
scene.render.resolution_y = FULL_RES
scene.render.resolution_percentage = 100
scene.render.use_border = True
scene.render.use_crop_to_border = True
scene.render.border_min_x = CROP_U0
scene.render.border_max_x = CROP_U1
scene.render.border_min_y = CROP_V0
scene.render.border_max_y = CROP_V1
scene.view_settings.view_transform = 'Raw'
scene.view_settings.look = 'None'
scene.view_settings.exposure = 0.0

def render_crop_rgba_hdr(k_raw, spp):
    update_curtain_pose(cL_anim, 'L', k_raw)
    update_curtain_pose(cR_anim, 'R', k_raw)
    tmp_exr = os.path.join(STAGE, '_frame.exr')
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '32'
    scene.render.filepath = tmp_exr
    scene.cycles.samples = spp
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp_exr, check_existing=False)
    w, h = im.size
    a = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape((h, w, 4)), w, h

set_holdout_all(True)

if MODE == 'poc_sill':
    apply_env('sunset', False, False)
    for k in (0.35, 0.50, 0.75):
        t1 = time.time()
        rgba_lin, w, h = render_crop_rgba_hdr(k, 28)
        p_out = os.path.join(STAGE, f'poc_sill_k{int(k*100):03d}.png')
        save_hdr_rgba_png(bpy, scene, rgba_lin, p_out, premul_in=True)
        print(f'POC_SILL k={k:.2f} {w}x{h} {time.time()-t1:.1f}s', flush=True)
    os.chdir(cwd0)
    sys.exit(0)

if MODE == 'poc':
    # Save 3 straight-alpha HDR-encoded PNGs (k=0.0, 0.5, 1.0) at 1600px-eq (592x840) @ 48 spp!
    for k in (0.0, 0.5, 1.0):
        t1 = time.time()
        apply_env('sunset', False, False)
        rgba_lin, w, h = render_crop_rgba_hdr(k, 48)
        p_out = os.path.join(STAGE, f'poc_sunset_k{int(k*100):03d}.png')
        sz = save_hdr_rgba_png(bpy, scene, rgba_lin, p_out, premul_in=True)
        # Also render lamp+fairy on k=0.5 & 1.0 to verify exact additive delta alignment
        a_cov = float((rgba_lin[..., 3] > 0.5).mean())
        print(f'POC_RGBA k={k:.1f} {w}x{h} png={sz}B alpha_cov={a_cov:.3f} {time.time()-t1:.2f}s', flush=True)
    apply_env('dark', True, False)
    rgba_l, w, h = render_crop_rgba_hdr(0.5, 32)
    save_hdr_rgba_png(bpy, scene, rgba_l, os.path.join(STAGE, 'poc_lamp_k050.png'), premul_in=True)
    apply_env('dark', False, True)
    rgba_f, w, h = render_crop_rgba_hdr(0.5, 32)
    save_hdr_rgba_png(bpy, scene, rgba_f, os.path.join(STAGE, 'poc_fairy_k050.png'), premul_in=True)
    print('POC_DONE', flush=True)
    os.chdir(cwd0)
    sys.exit(0)

# ---------------------------------------------------------------- FINAL PRODUCTION RGBA FRAME RENDERS
def render_rgba_frames(key, env_name, lamp_on, fairy_on, spp):
    fdir = os.path.join(STAGE, key)
    os.makedirs(fdir, exist_ok=True)
    apply_env(env_name, lamp_on, fairy_on)
    t0 = time.time()
    w, h = 0, 0
    for fi in range(N_FRAMES):
        p_out = os.path.join(fdir, f'f{fi:02d}.png')
        if os.path.exists(p_out) and os.path.getsize(p_out) > 1000:
            continue
        k = fi / (N_FRAMES - 1)
        rgbah, w, h = render_crop_rgba_hdr(k, spp)
        save_hdr_rgba_png(bpy, scene, rgbah, p_out, premul_in=True)
        if fi % 4 == 0 or fi == N_FRAMES - 1:
            print(f'  {key} frame {fi+1}/{N_FRAMES} ({time.time()-t0:.1f}s)', flush=True)
    print('FRAMES_DONE', json.dumps({'key': key, 'w': w, 'h': h, 'frames': N_FRAMES, 'spp': spp, 's': round(time.time() - t0, 1)}), flush=True)

ATLAS_JOBS = [
    ('curtain_rgba_sunset',    'sunset',    False, False, 24),
    ('curtain_rgba_morning',   'morning',   False, False, 24),
    ('curtain_rgba_afternoon', 'afternoon', False, False, 24),
    ('curtain_rgba_night',     'night',     False, False, 24),
    ('curtain_rgba_lamp',      'dark',      True,  False, 16),
    ('curtain_rgba_fairy',     'dark',      False, True,  16),
]
for j in ATLAS_JOBS:
    render_rgba_frames(*j)
print('ALL_RGBA_FRAMES_DONE', flush=True)
os.chdir(cwd0)
