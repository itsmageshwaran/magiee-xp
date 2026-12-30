# System Python (Pillow WebP) packer & composite verifier for Magiee XP RGBA curtain atlases.
import os, sys, json, math
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SITE_ENV = os.path.abspath(os.path.join(HERE, '..', 'site', 'room', 'env'))
STAGE = os.path.join(HERE, 'build_curtain_rgba_v2')
OUT_VFX = os.path.abspath(os.path.join(HERE, '..', '..', 'audit', 'evidence', 'vfx_fix'))
os.makedirs(OUT_VFX, exist_ok=True)

CROP_U0, CROP_V0, CROP_U1, CROP_V1 = 0.630, 0.388, 1.000, 0.945
COLS, ROWS, N_FRAMES, TILE_PAD = 4, 4, 16, 2
K_ENC, MAX_Y = 0.55, 0.985

def srgb_to_lin(x):
    return np.where(x <= 0.04045, x / 12.92, np.power(np.maximum((x + 0.055) / 1.055, 0.0), 2.4))

def lin_to_srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 0.0), 1.0 / 2.4) - 0.055)

def dec_hdr(arr_srgb):
    y = np.minimum(srgb_to_lin(arr_srgb), MAX_Y)
    return K_ENC * y / np.maximum(1.0 - y, 1.0 - MAX_Y)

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

def dilate_rgb_into_transparent(arr_u8, iters=3):
    """Fill transparent RGB with nearest opaque edge color so bilinear filtering NEVER shows dark halos on cutout edges."""
    rgb = arr_u8[..., :3].copy()
    mask = arr_u8[..., 3] > 8
    for _ in range(iters):
        empty = ~mask
        if not empty.any():
            break
        acc = np.zeros_like(rgb, dtype=np.float32)
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)):
            s_m = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            s_r = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            acc += s_r * s_m[..., None]
            cnt += s_m
        fill = empty & (cnt > 0)
        rgb[fill] = np.clip(np.round(acc[fill] / cnt[fill, None]), 0, 255).astype(np.uint8)
        mask = mask | fill
    out = arr_u8.copy()
    out[..., :3] = rgb
    return out

def pad_tile(arr_u8, pad=TILE_PAD):
    return np.pad(arr_u8, ((pad, pad), (pad, pad), (0, 0)), mode='edge')

def smoothstep_np(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)

def build_ratios():
    out_meta = {}
    for tod in ('morning', 'afternoon', 'sunset', 'night'):
        o_im = Image.open(os.path.join(SITE_ENV, f'envA_open_{tod}.jpg')).resize((320, 320), Image.BILINEAR)
        c_im = Image.open(os.path.join(SITE_ENV, f'envA_closed_{tod}.jpg')).resize((320, 320), Image.BILINEAR)
        Lo = dec_hdr(np.asarray(o_im, np.float32) / 255.0)
        Lc = dec_hdr(np.asarray(c_im, np.float32) / 255.0)
        yo = Lo[..., 0] * 0.2126 + Lo[..., 1] * 0.7152 + Lo[..., 2] * 0.0722
        yc = Lc[..., 0] * 0.2126 + Lc[..., 1] * 0.7152 + Lc[..., 2] * 0.0722
        ratio_y = np.clip(yc / np.maximum(yo, 0.012), 0.14, 1.00)
        yy, xx = np.mgrid[0:320, 0:320].astype(np.float32) / 319.0
        win_w = smoothstep_np(0.68, 0.76, xx) * smoothstep_np(0.02, 0.10, yy) * (1.0 - smoothstep_np(0.50, 0.62, yy))
        int_mask = (xx > 0.42) & (xx < 0.65) & (yy > 0.18) & (yy < 0.58)
        fill_y = float(np.median(ratio_y[int_mask])) if int_mask.any() else 0.48
        clean_y = ratio_y * (1.0 - win_w) + np.minimum(fill_y * 1.15, 0.78) * win_w
        r_rgb = np.stack([clean_y, clean_y * 0.99, clean_y * 0.98], axis=-1)
        if tod == 'night':
            r_rgb = np.clip(0.55 + r_rgb * 0.45, 0.48, 1.0)
        r_u8 = np.clip(np.round((r_rgb / 1.05) * 255.0), 0, 255).astype(np.uint8)
        r_blur = Image.fromarray(r_u8, 'RGB').filter(ImageFilter.GaussianBlur(7.5))
        out_p = os.path.join(SITE_ENV, f'envA_ratio_{tod}.webp')
        r_blur.save(out_p, format='WEBP', quality=86, method=6)
        out_meta[tod] = os.path.getsize(out_p)
        print('RATIO', tod, out_meta[tod], 'B')
    return out_meta

mode = sys.argv[1] if len(sys.argv) > 1 else 'poc'
if mode == 'poc':
    ratios = build_ratios()
    o_im = Image.open(os.path.join(SITE_ENV, 'envA_open_sunset.jpg'))
    W0, H0 = o_im.size
    Lo = dec_hdr(np.asarray(o_im, np.float32) / 255.0)
    la = dec_hdr(np.asarray(Image.open(os.path.join(SITE_ENV, 'deltaA_lamp.jpg')).resize((W0, H0), Image.BICUBIC), np.float32) / 255.0)
    fa = dec_hdr(np.asarray(Image.open(os.path.join(SITE_ENV, 'deltaA_fairy.jpg')).resize((W0, H0), Image.BICUBIC), np.float32) / 255.0)
    lac = dec_hdr(np.asarray(Image.open(os.path.join(SITE_ENV, 'deltaA_lamp_closed.jpg')).resize((W0, H0), Image.BICUBIC), np.float32) / 255.0)
    fac = dec_hdr(np.asarray(Image.open(os.path.join(SITE_ENV, 'deltaA_fairy_closed.jpg')).resize((W0, H0), Image.BICUBIC), np.float32) / 255.0)
    ratio = (np.asarray(Image.open(os.path.join(SITE_ENV, 'envA_ratio_sunset.webp')).resize((W0, H0), Image.BICUBIC), np.float32) / 255.0) * 1.2
    x0, x1 = int(round(CROP_U0 * W0)), int(round(CROP_U1 * W0))
    y0, y1 = int(round((1.0 - CROP_V1) * H0)), int(round((1.0 - CROP_V0) * H0))

    p_l = np.asarray(Image.open(os.path.join(STAGE, 'poc_lamp_k050.png')).convert('RGBA'), np.float32) / 255.0
    p_f = np.asarray(Image.open(os.path.join(STAGE, 'poc_fairy_k050.png')).convert('RGBA'), np.float32) / 255.0
    cl_lin = dec_hdr(p_l[..., :3]); cf_lin = dec_hdr(p_f[..., :3])

    crops, fulls = [], []
    cbox = (int(W0 * 0.62), int(H0 * 0.36), int(W0 * 0.87), int(H0 * 0.62))
    crops.append(Image.fromarray(agx_preview(Lo + la + fa)).crop(cbox))
    for k in (0.0, 0.5, 1.0):
        raw_u8 = np.asarray(Image.open(os.path.join(STAGE, f'poc_sunset_k{int(k*100):03d}.png')).convert('RGBA'))
        dil = dilate_rgb_into_transparent(raw_u8, 3)
        wp = os.path.join(STAGE, f'poc_sunset_k{int(k*100):03d}.webp')
        Image.fromarray(dil, 'RGBA').save(wp, format='WEBP', quality=86, alpha_quality=96, method=4)
        dec_u8 = np.asarray(Image.open(wp).convert('RGBA'), np.float32) / 255.0
        print(f'POC k={k:.1f} shape={raw_u8.shape[1]}x{raw_u8.shape[0]} webp={os.path.getsize(wp)}B alpha>0.5={(dec_u8[...,3]>0.5).mean():.3f}')
        ct_lin = dec_hdr(dec_u8[..., :3])
        if k == 0.5:
            ct_lin = ct_lin + cl_lin + cf_lin
        ct_a = dec_u8[..., 3:4]
        e = k * k * (3.0 - 2.0 * k)
        lc = 1.0 - math.pow(max(0.0, 1.0 - e), 1.35)
        L_room = Lo * (1.0 - lc + lc * ratio) + (la * (1.0 - lc) + lac * lc) + (fa * (1.0 - lc) + fac * lc)
        if (ct_lin.shape[1], ct_lin.shape[0]) != (x1 - x0, y1 - y0):
            r_im = Image.fromarray(np.clip(dec_u8*255,0,255).astype(np.uint8),'RGBA').resize((x1-x0, y1-y0), Image.BILINEAR)
            d2 = np.asarray(r_im, np.float32) / 255.0
            ct_lin = dec_hdr(d2[..., :3]); ct_a = d2[..., 3:4]
        L_room[y0:y1, x0:x1] = L_room[y0:y1, x0:x1] * (1.0 - ct_a) + ct_lin * ct_a
        comp = Image.fromarray(agx_preview(L_room))
        fulls.append(comp.resize((540, 540), Image.BICUBIC))
        crops.append(comp.crop(cbox))
    sf = Image.new('RGB', (540 * 3, 540))
    for i, p in enumerate(fulls): sf.paste(p, (i * 540, 0))
    sf.save(os.path.join(OUT_VFX, 'POC_rgba_full_strip.png'))
    cw, ch = crops[0].size
    sc = Image.new('RGB', (cw * len(crops), ch))
    for i, c in enumerate(crops): sc.paste(c, (i * cw, 0))
    sc.save(os.path.join(OUT_VFX, 'POC_rgba_bear_pencils_crop.png'))
    print('POC_PACK_DONE')
elif mode == 'pack':
    ratios = build_ratios()
    jobs = [
        ('curtain_rgba_sunset',    85, 95),
        ('curtain_rgba_morning',   85, 95),
        ('curtain_rgba_afternoon', 85, 95),
        ('curtain_rgba_night',     84, 95),
        ('curtain_rgba_lamp',      82, 90),
        ('curtain_rgba_fairy',     82, 90),
    ]
    results = {}
    fw = fh = 0
    # Reference alpha from sunset frames guarantees lamp/fairy deltas strictly match the cloth silhouette!
    ref_dir = os.path.join(STAGE, 'curtain_rgba_sunset')
    for key, q, aq in jobs:
        fdir = os.path.join(STAGE, key)
        if not os.path.isdir(fdir):
            print('MISSING', fdir); continue
        f0 = np.asarray(Image.open(os.path.join(fdir, 'f00.png')).convert('RGBA'))
        fh, fw = f0.shape[0], f0.shape[1]
        pw, ph = fw + 2 * TILE_PAD, fh + 2 * TILE_PAD
        atlas = np.zeros((ROWS * ph, COLS * pw, 4), dtype=np.uint8)
        for fi in range(N_FRAMES):
            fp = os.path.join(fdir, f'f{fi:02d}.png')
            u8 = np.asarray(Image.open(fp).convert('RGBA')).copy()
            if key in ('curtain_rgba_lamp', 'curtain_rgba_fairy') and os.path.isdir(ref_dir):
                ref_u8 = np.asarray(Image.open(os.path.join(ref_dir, f'f{fi:02d}.png')).convert('RGBA'))
                u8[..., 3] = ref_u8[..., 3]
            u8 = dilate_rgb_into_transparent(u8, 4)
            r, c = divmod(fi, COLS)
            atlas[r * ph:(r + 1) * ph, c * pw:(c + 1) * pw] = pad_tile(u8, TILE_PAD)
        out_p = os.path.join(SITE_ENV, f'{key}.webp')
        Image.fromarray(atlas, 'RGBA').save(out_p, format='WEBP', quality=q, alpha_quality=aq, method=4)
        sz = os.path.getsize(out_p)
        results[key] = {'key': key, 'file': f'{key}.webp', 'w': fw, 'h': fh, 'pad': TILE_PAD, 'cols': COLS, 'rows': ROWS, 'frames': N_FRAMES, 'bytes': sz}
        print(f'PACKED {key}.webp {atlas.shape[1]}x{atlas.shape[0]} {sz//1024} KB')
    def _robust_line(pts):
        vs = np.array([p[0] for p in pts], np.float64)
        xs = np.array([p[1] for p in pts], np.float64)
        m, b = np.polyfit(vs, xs, 1)
        for _ in range(4):
            res = xs - (b + m * vs)
            mad = np.median(np.abs(res - np.median(res))) + 1e-4
            keep = np.abs(res) < 2.2 * mad + 0.004
            if keep.sum() < 6:
                break
            m, b = np.polyfit(vs[keep], xs[keep], 1)
        return float(b), float(m)

    edges = []
    if os.path.isdir(ref_dir):
        last_l = last_r = None
        for fi in range(N_FRAMES):
            im = np.asarray(Image.open(os.path.join(ref_dir, f'f{fi:02d}.png')).convert('RGBA'))
            a = im[..., 3] > 128
            bl, br = [], []
            for y in range(120, min(720, fh - 40), 8):
                xs = np.where(a[y, :])[0]
                gs = np.where(np.diff(xs) > 6)[0]
                cand = [g for g in gs if xs[g] > 120 and xs[g + 1] < 560 and (xs[g + 1] - xs[g]) >= 8]
                if cand:
                    g = max(cand, key=lambda idx: xs[idx + 1] - xs[idx])
                    bl.append((y / (fh - 1), xs[g] / (fw - 1)))
                    br.append((y / (fh - 1), xs[g + 1] / (fw - 1)))
            if len(bl) >= 12 and fi <= 13:
                L0, Ls = _robust_line(bl)
                R0, Rs = _robust_line(br)
                if abs(Ls) > 0.35 and last_l:
                    L0, Ls = float(np.median([p[1] for p in bl]) - last_l[1] * np.median([p[0] for p in bl])), last_l[1]
                if abs(Rs) > 0.35 and last_r:
                    R0, Rs = float(np.median([p[1] for p in br]) - last_r[1] * np.median([p[0] for p in br])), last_r[1]
                last_l, last_r = (L0, Ls), (R0, Rs)
            else:
                sv = 0.45
                sx = 0.5 * ((last_l[0] + last_l[1] * sv) + (last_r[0] + last_r[1] * sv)) if (last_l and last_r) else 0.598
                Ls = last_l[1] if last_l else -0.105
                Rs = last_r[1] if last_r else -0.005
                L0, R0 = sx - Ls * sv, sx - Rs * sv
            edges.append([round(L0, 5), round(Ls, 5), round(R0, 5), round(Rs, 5)])

    mpath = os.path.join(SITE_ENV, 'manifest.json')
    manifest = json.load(open(mpath, 'r', encoding='utf-8'))
    manifest['curtainRgba'] = {
        'crop': [CROP_U0, CROP_V0, CROP_U1, CROP_V1],
        'cols': COLS, 'rows': ROWS, 'frames': N_FRAMES,
        'frameW': fw, 'frameH': fh, 'pad': TILE_PAD,
        'format': 'webp',
        'ratioScale': 1.05,
        'ratioMaps': ratios,
        'atlases': results,
        'totalBytes': sum(r['bytes'] for r in results.values()),
    }
    if len(edges) == N_FRAMES:
        manifest['curtainRgba']['edges'] = edges
    with open(mpath, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2)
    print('MANIFEST_UPDATED totalBytes=', manifest['curtainRgba']['totalBytes'])
