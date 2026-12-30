# Photorealistic early-2000s atmospheric outdoor window vista compositor (v2 — refined clouds,
# zero pyramid roofs, restrained pinpoint night stars, distinct morning sunrise vs afternoon cumulus)
# + smooth feathered luminance-based envA_ratio_*.webp darkening fields.
import os, math
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SITE_ENV = os.path.abspath(os.path.join(HERE, '..', 'site', 'room', 'env'))
MATTE_DIR = os.path.join(HERE, 'build_realism_v2')
OUT_PREV = os.path.abspath(os.path.join(HERE, '..', '..', 'audit', 'evidence', 'realism_v2'))
os.makedirs(OUT_PREV, exist_ok=True)

K_ENC, MAX_Y = 0.55, 0.985

def srgb_to_lin(x):
    return np.where(x <= 0.04045, x / 12.92, np.power(np.maximum((x + 0.055) / 1.055, 0.0), 2.4))

def lin_to_srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 0.0), 1.0 / 2.4) - 0.055)

def dec_hdr(arr_srgb):
    y = np.minimum(srgb_to_lin(arr_srgb), MAX_Y)
    return K_ENC * y / np.maximum(1.0 - y, 1.0 - MAX_Y)

def enc_hdr_u8(rgb_lin):
    y_lin = np.clip(np.maximum(rgb_lin, 0.0) / (np.maximum(rgb_lin, 0.0) + K_ENC), 0.0, MAX_Y)
    return np.clip(np.round(lin_to_srgb(y_lin) * 255.0), 0, 255).astype(np.uint8)

def agx_preview(c, exposure=0.5):
    c = np.maximum(c * (2.0 ** exposure), 0.0)
    mi = np.array([[0.84247906,0.07843360,0.07922375],[0.04232824,0.87846864,0.07916613],[0.04237565,0.07843360,0.87914297]], np.float32)
    mo = np.array([[1.19687900,-0.09802088,-0.09902974],[-0.05289685,1.15190313,-0.09896118],[-0.05297163,-0.09804345,1.15107368]], np.float32)
    c = np.einsum('ij,...j->...i', mi, c)
    c = np.clip((np.log2(np.maximum(c, 1e-6)) + 12.47393) / 16.5, 0.0, 1.0)
    c = np.clip(0.606 + (c - 0.606) * 1.12, 0.0, 1.0)
    x2 = c * c; x4 = x2 * x2
    c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232
    c = np.power(np.maximum(c, 0.0), 1.12)
    l = c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722
    c = np.maximum(l[..., None] + (c - l[..., None]) * 1.08, 0.0)
    c = np.clip(np.power(np.maximum(np.einsum('ij,...j->...i', mo, c), 0.0), 2.2), 0.0, 1.0)
    return (lin_to_srgb(c) * 255.0).astype(np.uint8)

def hash2(ix, iy, seed):
    n = (ix * 374761393 + iy * 668265263 + seed * 2147483647) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF).astype(np.float32) / float(0xFFFFFF)

def vnoise(x, y, seed):
    ix = np.floor(x).astype(np.int64); iy = np.floor(y).astype(np.int64)
    fx = x - ix; fy = y - iy
    ux = fx * fx * (3.0 - 2.0 * fx); uy = fy * fy * (3.0 - 2.0 * fy)
    a = hash2(ix, iy, seed); b = hash2(ix + 1, iy, seed)
    c = hash2(ix, iy + 1, seed); d = hash2(ix + 1, iy + 1, seed)
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy

def fbm(x, y, octaves=5, seed=1):
    val = np.zeros_like(x, np.float32)
    amp, freq, norm = 0.5, 1.0, 0.0
    for i in range(octaves):
        ang = 0.57 * i
        rx = x * math.cos(ang) - y * math.sin(ang)
        ry = x * math.sin(ang) + y * math.cos(ang)
        val += amp * vnoise(rx * freq, ry * freq, seed + i * 37)
        norm += amp; amp *= 0.5; freq *= 2.09
    return val / norm

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)

def make_realistic_outdoor(tod, W, H):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / max(1, W - 1)
    v = yy / max(1, H - 1)
    rng = np.random.RandomState({'morning': 107, 'afternoon': 211, 'sunset': 307, 'night': 409}[tod])

    if tod == 'morning':
        # Soft pastel sunrise haze — distinct warm apricot horizon rising into pale cool morning blue!
        zen = np.array([0.28, 0.45, 0.72], np.float32)
        mid = np.array([0.74, 0.72, 0.78], np.float32)
        hor = np.array([1.65, 1.02, 0.62], np.float32)
        c_lit = np.array([1.82, 1.24, 0.86], np.float32)
        c_shd = np.array([0.52, 0.54, 0.68], np.float32)
        far_hill = np.array([0.28, 0.30, 0.36], np.float32)
        mid_tree = np.array([0.11, 0.145, 0.11], np.float32)
        near_tree = np.array([0.045, 0.078, 0.052], np.float32)
        rim_col = np.array([0.85, 0.55, 0.28], np.float32)
        sun_uv = (0.34, 0.73)
        sun_col = np.array([1.55, 0.96, 0.52], np.float32)
        haze_col = np.array([1.12, 0.80, 0.60], np.float32)
        c_scale = (2.1, 6.2); c_thresh = 0.47; c_op = 0.72; sun_gain = 0.72
    elif tod == 'afternoon':
        # Authentic crisp daylight blue with gentle puffy cumulus clouds (zero neon cyan!)
        zen = np.array([0.14, 0.36, 0.78], np.float32)
        mid = np.array([0.34, 0.58, 0.86], np.float32)
        hor = np.array([0.76, 0.87, 0.98], np.float32)
        c_lit = np.array([1.48, 1.44, 1.38], np.float32)
        c_shd = np.array([0.46, 0.56, 0.72], np.float32)
        far_hill = np.array([0.20, 0.30, 0.34], np.float32)
        mid_tree = np.array([0.075, 0.145, 0.072], np.float32)
        near_tree = np.array([0.036, 0.088, 0.032], np.float32)
        rim_col = np.array([0.32, 0.40, 0.22], np.float32)
        sun_uv = (0.58, 0.14)
        sun_col = np.array([0.92, 0.90, 0.82], np.float32)
        haze_col = np.array([0.62, 0.76, 0.88], np.float32)
        c_scale = (2.8, 4.4); c_thresh = 0.48; c_op = 0.86; sun_gain = 0.28
    elif tod == 'sunset':
        # Stratified golden-hour sky & glowing altostratus ribbons
        zen = np.array([0.10, 0.15, 0.38], np.float32)
        mid = np.array([0.62, 0.34, 0.36], np.float32)
        hor = np.array([1.68, 0.72, 0.28], np.float32)
        c_lit = np.array([2.20, 1.05, 0.42], np.float32)
        c_shd = np.array([0.22, 0.16, 0.28], np.float32)
        far_hill = np.array([0.18, 0.11, 0.14], np.float32)
        mid_tree = np.array([0.062, 0.042, 0.038], np.float32)
        near_tree = np.array([0.022, 0.018, 0.015], np.float32)
        rim_col = np.array([0.95, 0.42, 0.14], np.float32)
        sun_uv = (0.64, 0.75)
        sun_col = np.array([1.90, 0.82, 0.24], np.float32)
        haze_col = np.array([1.15, 0.52, 0.24], np.float32)
        c_scale = (2.0, 6.8); c_thresh = 0.47; c_op = 0.84; sun_gain = 0.88
    else: # night
        # Deep quiet indigo night with subtle cloud wisps & pinpoint stars
        zen = np.array([0.006, 0.012, 0.040], np.float32)
        mid = np.array([0.014, 0.028, 0.080], np.float32)
        hor = np.array([0.032, 0.056, 0.115], np.float32)
        c_lit = np.array([0.064, 0.092, 0.158], np.float32)
        c_shd = np.array([0.007, 0.011, 0.026], np.float32)
        far_hill = np.array([0.012, 0.020, 0.038], np.float32)
        mid_tree = np.array([0.006, 0.011, 0.019], np.float32)
        near_tree = np.array([0.003, 0.005, 0.009], np.float32)
        rim_col = np.array([0.035, 0.055, 0.105], np.float32)
        sun_uv = (0.76, 0.24)
        sun_col = np.array([0.24, 0.32, 0.52], np.float32)
        haze_col = np.array([0.022, 0.040, 0.082], np.float32)
        c_scale = (1.8, 5.5); c_thresh = 0.52; c_op = 0.52; sun_gain = 0.48

    # 1. Atmospheric gradient
    t1 = smoothstep(0.0, 0.60, v)[..., None]
    t2 = smoothstep(0.45, 0.88, v)[..., None]
    sky = zen * (1 - t1) + mid * t1
    sky = sky * (1 - t2) + hor * t2

    # 2. Directional solar/lunar scattering
    dx = (u - sun_uv[0]) * 1.4
    dy = (v - sun_uv[1]) * 1.7
    d2 = dx * dx + dy * dy
    glow = (0.55 * np.exp(-d2 * 4.5) + 0.45 * np.exp(-d2 * 18.0))[..., None]
    sky += glow * sun_col * sun_gain

    if tod == 'night':
        # Subtle crisp crescent moon (aspect-corrected for window crop 361x532!)
        asp = W / max(1, H)
        md = np.sqrt(((u - sun_uv[0]) * asp) ** 2 + (v - sun_uv[1]) ** 2)
        moon = smoothstep(0.028, 0.022, md)[..., None]
        ms = smoothstep(0.019, 0.026, np.sqrt(((u - (sun_uv[0] - 0.013)) * asp) ** 2 + (v - (sun_uv[1] - 0.008)) ** 2))[..., None]
        sky += moon * ms * np.array([0.92, 0.95, 1.0], np.float32) * 0.92
        # Restrained pinpoint stars (aspect-corrected tiny Gaussians!)
        for _ in range(75):
            sx = rng.uniform(0.03, 0.97); sy = rng.uniform(0.03, 0.66)
            mag = (rng.rand() ** 3.6) * 1.25 + 0.16
            rad = rng.uniform(0.0016, 0.0031)
            st = np.exp(-((((u - sx) * asp) ** 2 + (v - sy) ** 2) / (rad * rad)))
            tint = np.array([rng.uniform(0.86, 1.0), rng.uniform(0.90, 1.0), 1.0], np.float32)
            sky += st[..., None] * tint * mag * (1.0 - smoothstep(0.50, 0.70, sy))

    # 3. Horizontally stratified organic multi-octave clouds (perspective-flattened toward horizon!)
    seed = {'morning': 13, 'afternoon': 29, 'sunset': 41, 'night': 59}[tod]
    wx = fbm(u * 2.4 + 1.1, v * 5.0 + 0.7, 3, seed=7) * 0.16
    wy = fbm(u * 2.4 + 3.9, v * 5.0 + 2.3, 3, seed=19) * 0.055
    persp = 1.0 / (0.28 + np.maximum(0.0, 0.84 - v) * 1.65)
    cu = (u + wx) * c_scale[0]
    cv = (v + wy) * c_scale[1] * (0.45 + 0.55 * persp / 2.2)
    cd = fbm(cu + (0.4 if tod == 'sunset' else 0.0), cv, 5, seed=seed)
    horizon_fade = 1.0 - smoothstep(0.64, 0.82, v)
    top_fade = smoothstep(0.0, 0.10, v) if tod != 'afternoon' else 1.0
    dens = smoothstep(c_thresh, c_thresh + 0.24, cd) * horizon_fade * top_fade * c_op
    du_s = (sun_uv[0] - u) * 0.032
    dv_s = (sun_uv[1] - v) * 0.020
    cd_s = fbm((u + du_s + wx) * c_scale[0], (v + dv_s + wy) * c_scale[1] * (0.45 + 0.55 * persp / 2.2), 4, seed=seed)
    lit = np.clip(0.50 + (cd - cd_s) * 5.0 + smoothstep(0.52, 0.76, v) * (0.42 if tod in ('morning', 'sunset') else 0.05), 0.0, 1.0)[..., None]
    silver = np.exp(-d2 * 5.5)[..., None] * (1.0 - dens[..., None] * 0.45)
    c_col = c_shd * (1.0 - lit) + c_lit * lit + silver * sun_col * (0.50 if tod in ('morning', 'sunset') else 0.12)
    sky = sky * (1.0 - dens[..., None]) + c_col * dens[..., None]

    # 4. Distant misty forested ridge (natural aerial perspective — zero sine waves, zero pyramids!)
    hill_prof = 0.765 + (fbm(u * 2.5 + 0.8, np.zeros_like(u) + 1.3, 4, seed=71) - 0.5) * 0.085
    h_mask = smoothstep(hill_prof - 0.008, hill_prof + 0.012, v)[..., None]
    h_fog = np.clip((v - 0.72) * 1.5, 0.0, 1.0)[..., None]
    h_col = far_hill * (0.55 + 0.45 * (1 - h_fog)) + haze_col * (0.48 * h_fog)
    sky = sky * (1 - h_mask) + h_col * h_mask

    # 5. Midground organic deciduous treeline with atmospheric separation
    mid_base = 0.835 + (fbm(u * 4.8 + 2.1, np.zeros_like(u) + 3.5, 4, seed=83) - 0.5) * 0.068
    crown_n = fbm(u * 28.0, v * 28.0, 4, seed=97)
    mid_edge = mid_base - (crown_n - 0.5) * 0.072
    mid_canopy = smoothstep(mid_edge - 0.007, mid_edge + 0.010, v)
    mid_lit = np.clip((crown_n - 0.36) * 1.65, 0.0, 1.0)[..., None] * (1.0 - smoothstep(0.78, 0.94, v)[..., None])
    mc = mid_tree * (0.65 + 0.35 * (1 - smoothstep(0.78, 0.98, v)[..., None])) + rim_col * mid_lit * 0.25 + haze_col * (0.24 if tod != 'night' else 0.08)
    sky = sky * (1.0 - mid_canopy[..., None]) + mc * mid_canopy[..., None]

    # 6. Nearer backyard leafy bushes framing bottom naturally
    near_base = 0.905 + (fbm(u * 4.2 + 5.1, np.zeros_like(u) + 0.9, 4, seed=131) - 0.5) * 0.075
    near_base -= 0.038 * np.exp(-((u - 0.08) / 0.16) ** 2) + 0.042 * np.exp(-((u - 0.92) / 0.18) ** 2)
    leaf_n = fbm(u * 36.0 + 1.1, v * 34.0 + 2.4, 4, seed=149)
    near_edge = near_base - (leaf_n - 0.5) * 0.078
    near_mask = smoothstep(near_edge - 0.006, near_edge + 0.008, v)
    near_lit = np.clip((leaf_n - 0.44) * 1.9, 0.0, 1.0)[..., None] * (1.0 - smoothstep(0.84, 0.98, v)[..., None])
    nc = near_tree * (0.70 + 0.30 * leaf_n[..., None]) + rim_col * near_lit * 0.32
    sky = sky * (1.0 - near_mask[..., None]) + nc * near_mask[..., None]

    # Subtle solitary distant porch/window warm glints tucked quietly among trees at night (not symmetrical eyes!)
    if tod == 'night':
        asp = W / max(1, H)
        for lx, ly, lb in ((0.18, 0.892, 0.55), (0.58, 0.878, 0.38)):
            lg = np.exp(-((((u - lx) * asp) ** 2 + (v - ly) ** 2) / (0.0048 ** 2)))
            sky += lg[..., None] * np.array([1.0, 0.68, 0.30], np.float32) * lb

    # Gentle shallow-DOF bokeh on daylight/sunset skies; crisp delicate blur on night stars
    u8 = np.clip(np.round(np.clip(sky / (sky + 1.0), 0.0, 1.0) * 255.0), 0, 255).astype(np.uint8)
    blur_r = 1.0 if tod != 'night' else 0.55
    im_b = Image.fromarray(u8, 'RGB').filter(ImageFilter.GaussianBlur(blur_r))
    yb = np.minimum(np.asarray(im_b, np.float32) / 255.0, 0.97)
    lin = yb / np.maximum(1.0 - yb, 0.03)
    return lin * {'morning': 0.90, 'afternoon': 0.94, 'sunset': 0.96, 'night': 0.98}[tod]

def main():
    matte_p = os.path.join(MATTE_DIR, 'sky_matte_A.png')
    m_im = Image.open(matte_p).convert('RGBA')
    W0, H0 = m_im.size
    m_alpha = np.asarray(m_im, np.float32)[..., 3] / 255.0
    ys, xs = np.where(m_alpha > 0.02)
    x0, x1 = max(0, int(xs.min()) - 4), min(W0, int(xs.max()) + 5)
    y0, y1 = max(0, int(ys.min()) - 4), min(H0, int(ys.max()) + 5)

    for tod in ('morning', 'afternoon', 'sunset', 'night'):
        src_p = os.path.join(SITE_ENV, f'envA_open_{tod}.jpg')
        L_room = dec_hdr(np.asarray(Image.open(src_p).convert('RGB'), np.float32) / 255.0)
        sky_plate = make_realistic_outdoor(tod, x1 - x0, y1 - y0)
        yy_p, xx_p = np.mgrid[0:(y1 - y0), 0:(x1 - x0)].astype(np.float32)
        refl_band = 0.024 * np.exp(-(((xx_p / max(1, x1 - x0) - 0.34) + (yy_p / max(1, y1 - y0) - 0.24)) * 2.5) ** 2)
        refl_col = {'morning': [0.42, 0.34, 0.28], 'afternoon': [0.42, 0.40, 0.36], 'sunset': [0.40, 0.26, 0.18], 'night': [0.05, 0.04, 0.035]}[tod]
        sky_plate = sky_plate * 0.96 + refl_band[..., None] * np.array(refl_col, np.float32)

        a_crop = m_alpha[y0:y1, x0:x1, None]
        L_room[y0:y1, x0:x1] = L_room[y0:y1, x0:x1] * (1.0 - a_crop) + sky_plate * a_crop

        out_webp = os.path.join(SITE_ENV, f'envA_open_{tod}.webp')
        Image.fromarray(enc_hdr_u8(L_room), 'RGB').save(out_webp, format='WEBP', quality=86, method=6)
        print(f'OUTDOOR_V2 {tod}: {os.path.getsize(out_webp)//1024} KB')
        Image.fromarray(agx_preview(L_room)).crop((int(W0 * 0.68), 0, W0, int(H0 * 0.56))).save(os.path.join(OUT_PREV, f'new_window_v2_{tod}.png'))

if __name__ == '__main__':
    main()
