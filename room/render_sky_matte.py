# Renders exact 1600x1600 pixel-aligned window sky holdout mattes for CamA (and checks CamB).
# Only the 'sky' mesh emits alpha=1; all room geometry (window mullions, glass frame, plant leaves,
# trophy, curtains, wall) acts as Cycles holdout (alpha=0).
import os, sys, math, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, 'build_realism_v2')
os.makedirs(OUT_DIR, exist_ok=True)

cwd0 = os.getcwd()
os.chdir(HERE)
rc_src = open('render_curtain_atlas.py', 'r', encoding='utf-8').read()
i0 = rc_src.index("s = open('build_room.py'")
i1 = rc_src.index("lamp_light = ns['lamp_light']")
ns = {'os': os, 'sys': sys, 'math': math, 'HERE': HERE, '__file__': os.path.join(HERE, 'build_room3.py')}
exec(rc_src[i0:i1], ns)
if 'ns' in ns:
    ns = ns['ns']

bpy = ns['bpy']; Vector = ns['Vector']; scene = ns['scene']
MX, MY, MZ, CW, CH, CD = ns['MX'], ns['MY'], ns['MZ'], ns['CW'], ns['CH'], ns['CD']

# Hide anim curtains doesn't exist; keep original curtainL/curtainR as holdouts!
# Make sky plane emissive white (alpha=1); make glass transparent so sky shines straight through glass!
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    if o.name == 'sky':
        o.is_holdout = False
        o.hide_render = False
        mat = o.data.materials[0] if o.data.materials else None
        if mat and mat.use_nodes:
            nt = mat.node_tree
            out_n = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
            em = nt.nodes.new('ShaderNodeEmission')
            em.inputs['Color'].default_value = (1.0, 1.0, 1.0, 1.0)
            em.inputs['Strength'].default_value = 1.0
            nt.links.new(em.outputs['Emission'], out_n.inputs['Surface'])
    elif 'glass' in o.name.lower() and 'crt' not in o.name.lower():
        # Window glass must let the sky matte through cleanly!
        o.hide_render = True
    else:
        o.is_holdout = True

# Cameras matching envA (1600x1600) and envB (1200x1200)
A_POS, A_TGT = Vector((0.20, -1.70, 1.40)), Vector((0.12, 0.40, 1.03))
bpy.ops.object.camera_add(location=A_POS)
camA = bpy.context.active_object; camA.name = 'CamA'
camA.rotation_euler = (A_TGT - A_POS).to_track_quat('-Z', 'Y').to_euler()
camA.data.sensor_fit = 'HORIZONTAL'; camA.data.sensor_width = 36; camA.data.lens = 18 / math.tan(math.radians(72.0) / 2)
camA.data.clip_start = 0.02

SC = Vector((MX, MY - 0.02 - CD / 2 - 0.009, MZ + CH / 2 + 0.015))
B_POS = Vector((SC.x, SC.y - 0.40, SC.z))
bpy.ops.object.camera_add(location=B_POS)
camB = bpy.context.active_object; camB.name = 'CamB'
camB.rotation_euler = (SC - B_POS).to_track_quat('-Z', 'Y').to_euler()
camB.data.sensor_fit = 'HORIZONTAL'; camB.data.sensor_width = 36; camB.data.lens = 18 / math.tan(math.radians(96.0) / 2)
camB.data.clip_start = 0.02

scene.cycles.device = 'CPU'
scene.render.film_transparent = True
scene.cycles.use_denoising = False
scene.cycles.samples = 4
scene.cycles.max_bounces = 0
scene.cycles.diffuse_bounces = 0
scene.cycles.glossy_bounces = 0
scene.cycles.transmission_bounces = 0
scene.view_settings.view_transform = 'Raw'
scene.view_settings.look = 'None'
scene.view_settings.exposure = 0.0
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'

# Border-cropped CamA render (25x faster!) pasted into full 1600x1600 matte canvas
t0 = time.time()
scene.camera = camA
scene.render.resolution_x = 1600
scene.render.resolution_y = 1600
scene.render.resolution_percentage = 100
scene.render.use_border = True
scene.render.use_crop_to_border = False
scene.render.border_min_x = 0.68
scene.render.border_max_x = 1.0
scene.render.border_min_y = 0.50
scene.render.border_max_y = 1.0
scene.render.filepath = os.path.join(OUT_DIR, 'sky_matte_A.png')
bpy.ops.render.render(write_still=True)
imA = bpy.data.images.load(scene.render.filepath, check_existing=False)
aA = np.empty(1600 * 1600 * 4, dtype=np.float32); imA.pixels.foreach_get(aA); bpy.data.images.remove(imA)
alphaA = aA.reshape((1600, 1600, 4))[..., 3]
ys, xs = np.where(alphaA > 0.05)
print(f'SKY_MATTE_A done in {time.time()-t0:.2f}s cov={(alphaA>0.5).mean():.4f} x=[{xs.min()},{xs.max()}] y_bl=[{ys.min()},{ys.max()}]', flush=True)

# Check CamB too (fast 400px probe first)
scene.camera = camB
scene.render.resolution_x = 400
scene.render.resolution_y = 400
scene.render.filepath = os.path.join(OUT_DIR, '_sky_probe_B.png')
bpy.ops.render.render(write_still=True)
imB = bpy.data.images.load(scene.render.filepath, check_existing=False)
aB = np.empty(400 * 400 * 4, dtype=np.float32); imB.pixels.foreach_get(aB); bpy.data.images.remove(imB)
covB = float((aB.reshape((400, 400, 4))[..., 3] > 0.05).mean())
print(f'SKY_MATTE_B probe cov={covB:.5f}', flush=True)

# Print exact sill & pen_pot bounding boxes so we fix curtainL clip cleanly
for name in ('sill', 'pen_pot', 'curtainL', 'curtainR', 'plant_pot', 'trophy_cup'):
    o = bpy.data.objects.get(name)
    if o:
        cs = [o.matrix_world @ Vector(b) for b in o.bound_box]
        print(f'BBOX {name}: x=[{min(v.x for v in cs):.3f},{max(v.x for v in cs):.3f}] y=[{min(v.y for v in cs):.3f},{max(v.y for v in cs):.3f}] z=[{min(v.z for v in cs):.3f},{max(v.z for v in cs):.3f}]', flush=True)

os.chdir(cwd0)
