// Magiee XP: the room (built on the original authorized Kayzee XP room scene by Kshitiz Mittal).
// The look is a film-quality Blender (Cycles) render projected back onto the real 3D geometry from two viewpoints
// (the seat, and a close-up in front of the monitor), so the camera can drift, push in and park on the CRT.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRadio } from './radio.js';
import { createQualityEngine } from '../lib/quality.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const safeUrl = (u, allowRel = false) => {
  const s = String(u || '').trim();
  if (!s) return '';
  if (allowRel && s.startsWith('/') && !s.startsWith('//') && !/[\\\u0000-\u001f]/.test(s)) return s;
  try { const p = new URL(s); return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : ''; } catch { return ''; }
};
// The room is a 2800 px render: past roughly 1560 canvas pixels of height there is no more detail to show, only more
// work for the graphics card (a 4K or Retina screen would otherwise draw three to four times the pixels for nothing).
const pickDpr = () => (SHOT ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 2, Math.max(0.75, 1560 / innerHeight)));
let DPR = pickDpr();
const MAX_FOV = 67;                                   // the seat render covers 72°, so every screen shape stays inside it
const B = (a) => new THREE.Vector3(a[0], a[2], -a[1]); // Blender (x, y, z-up) -> three (x, y-up, z)
// a personal link (/hi/<slug>, made on the admin page) greets one recruiter by name and opens what they should see first
const SLUG = ((location.pathname.match(/^\/hi\/([a-z0-9-]{1,40})\/?$/i) || [])[1] || params.get('for') || '').toLowerCase();
const siteP = fetch('/api/site').then((r) => (r.ok ? r.json() : Promise.reject())).catch(() => fetch('/data/site.json').then((r) => r.json())).catch(() => ({ settings: {}, projects: [] }));
const linkP = SLUG ? fetch('/api/link?s=' + encodeURIComponent(SLUG)).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.ok ? j : null)).catch(() => null) : Promise.resolve(null);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT });
} catch {
  const fb = document.createElement('div');
  fb.style.cssText = 'position:fixed;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#2a1d14;color:#fff6e6;font:14px/1.5 Tahoma,sans-serif;text-align:center;padding:24px';
  const msg = document.createElement('p');
  msg.textContent = 'WebGL is unavailable in this browser. You can still browse the portfolio directly.';
  const lnk = document.createElement('a');
  lnk.href = '/?desktop=1'; lnk.className = 'btn'; lnk.style.position = 'static'; lnk.textContent = 'Open desktop portfolio ›';
  fb.append(msg, lnk); document.body.append(fb);
  throw new Error('webgl_unavailable');
}
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;           // the renders are already graded in Blender (AgX)
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  toast('Graphics context paused — waiting to restore…');
  running = false;
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  toast('Graphics context restored.');
  kick();
});
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x140c07);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.02, 60);

// ---------------------------------------------------------------- load
const bar = document.querySelector('#loadbar i');
const prog = { meta: 0, glb: 0, a: 0 };
const showP = () => { bar.style.width = Math.round(4 + 172 * (prog.meta * 0.05 + prog.glb * 0.45 + prog.a * 0.5)) + 'px'; };
const texLoader = new THREE.TextureLoader();
const _idleWarmQueue = [];
let _idleWarmTimer = 0;
function scheduleTexWarm(t) {
  if (!t || _idleWarmQueue.includes(t)) return;
  _idleWarmQueue.push(t);
  if (_idleWarmTimer) return;
  const pump = () => {
    _idleWarmTimer = 0;
    if (!_idleWarmQueue.length) return;
    if (document.hidden || (typeof zoom !== 'undefined' && zoom) || (typeof curtainState !== 'undefined' && curtainState !== 'idle')) {
      _idleWarmTimer = setTimeout(pump, 450);
      return;
    }
    const next = _idleWarmQueue.shift();
    try { renderer.initTexture(next); } catch (_) {}
    if (_idleWarmQueue.length) _idleWarmTimer = (typeof requestIdleCallback === 'function' ? requestIdleCallback(pump, { timeout: 600 }) : setTimeout(pump, 80));
  };
  _idleWarmTimer = (typeof requestIdleCallback === 'function' ? requestIdleCallback(pump, { timeout: 600 }) : setTimeout(pump, 120));
}
async function loadTex(url, opts = {}) {
  const cfg = (t) => {
    t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    if (opts.atlas) {
      // Zero mipmap bleeding across packed sprite/animation atlas tile borders + 33% less VRAM.
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 1;
    } else {
      t.anisotropy = 8;
      t.generateMipmaps = true;
    }
    return t;
  };
  if (typeof createImageBitmap === 'function' && !opts.noBitmap) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob, {
        imageOrientation: 'flipY',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      const t = new THREE.Texture(bmp);
      // Orientation already flipped off-main-thread by createImageBitmap; avoid WebGL warning/no-op.
      t.flipY = false;
      t.needsUpdate = true;
      cfg(t);
      if (opts.warm) scheduleTexWarm(t);
      return t;
    } catch (_) { /* fall through to TextureLoader */ }
  }
  return texLoader.loadAsync(url).then((t) => { cfg(t); if (opts.warm) scheduleTexWarm(t); return t; });
}
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/');
const gltfLoader = new GLTFLoader().setDRACOLoader(draco);
const [meta, gltf, bootHdr] = await Promise.all([
  fetch('/room/room.json').then((r) => r.json()).then((m) => { prog.meta = 1; showP(); return m; }),
  gltfLoader.loadAsync('/room/room.glb', (e) => { if (e.total) { prog.glb = e.loaded / e.total; showP(); } }).then((g) => { prog.glb = 1; showP(); return g; }),
  params.has('legacy') ? Promise.resolve(null) : fetch('/room/env/manifest.json?v=v2-44e325c').then((r) => (r.ok ? r.json() : null)).catch(() => null),
]);
const initTodName = (() => { try { const v = localStorage.getItem('kz.tod'); return v === 'day' ? 'afternoon' : (['morning', 'afternoon', 'sunset', 'night'].includes(v) ? v : 'sunset'); } catch (_) { return 'sunset'; } })();
const envQ = (bootHdr && bootHdr.assetRev) ? `?v=${encodeURIComponent(bootHdr.assetRev)}` : '';
let texA, bootHdrData = null;
if (bootHdr && bootHdr.passes && bootHdr.tods) {
  try {
    const ext = bootHdr.ext || 'jpg';
    const useRatio = !!(bootHdr.curtainRgba && bootHdr.curtainRgba.ratioMaps);
    const [aO, aC, la, fa, lac, fac] = await Promise.all([
      loadTex(`/room/env/envA_open_${initTodName}.${ext}${envQ}`),
      useRatio ? loadTex(`/room/env/envA_ratio_${initTodName}.webp${envQ}`, { linear: true }) : loadTex(`/room/env/envA_closed_${initTodName}.${ext}${envQ}`),
      loadTex(`/room/env/deltaA_lamp.${ext}${envQ}`),
      loadTex(`/room/env/deltaA_fairy.${ext}${envQ}`),
      loadTex(`/room/env/deltaA_lamp_closed.${ext}${envQ}`),
      loadTex(`/room/env/deltaA_fairy_closed.${ext}${envQ}`),
    ]);
    texA = aO;
    bootHdrData = { manifest: bootHdr, aO, aC, la, fa, lac, fac, useRatio, ext };
    prog.a = 1; showP();
  } catch {
    texA = await loadTex('/room/projA.jpg').then((t) => { prog.a = 1; showP(); return t; });
  }
} else {
  texA = await loadTex('/room/projA.jpg').then((t) => { prog.a = 1; showP(); return t; });
}

function projector(c) {
  const cam = new THREE.PerspectiveCamera(c.fov, 1, PN, PF);
  cam.position.copy(B(c.pos)); cam.up.copy(B(c.up)); cam.lookAt(B(c.pos).add(B(c.fwd)));
  cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  return { cam, vp: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse) };
}
const PN = 0.1, PF = 14;
const projA = projector(meta.camA), projB = projector(meta.camB);
const roomMat = new THREE.ShaderMaterial({
  uniforms: { tA: { value: texA }, tB: { value: texA }, tAClosed: { value: texA },
              tALamp: { value: texA }, tAFairy: { value: texA }, tALampClosed: { value: texA }, tAFairyClosed: { value: texA },
              tBLamp: { value: texA }, tBFairy: { value: texA },
              tCEnv: { value: texA }, tCEnvTo: { value: texA }, tCLamp: { value: texA }, tCFairy: { value: texA },
              uHasAtlas: { value: 0 }, uCurtainRgba: { value: 0 }, uHasRatio: { value: 0 }, uRatioScale: { value: 1.05 },
              uCFrame: { value: -1 }, uCSwap: { value: 0 },
              uCCrop: { value: new THREE.Vector4(0.63, 0.388, 1.00, 0.945) },
              uCGrid: { value: new THREE.Vector3(4, 4, 16) },
              uCPad: { value: new THREE.Vector4(592, 892, 2, 0) },
              uCEdge: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0.5, 0, 0.5, 0)) },
              uHasCEdge: { value: 0 },
              uVPa: { value: projA.vp }, uVPb: { value: projB.vp }, tDa: { value: null }, tDb: { value: null },
              uCa: { value: projA.cam.position.clone() }, uCb: { value: projB.cam.position.clone() },
              uMixB: { value: 0 }, uHasB: { value: 0 }, uLamp: { value: 1 }, uHasOff: { value: 0 },
              uFairy: { value: 1 }, uClosed: { value: 0 }, uHdr: { value: 0 }, uExposure: { value: 0.5 },
              uKenc: { value: 0.55 }, uMaxY: { value: 0.985 },
              uLip: { value: 0 }, uScrC: { value: new THREE.Vector3() }, uScrH: { value: new THREE.Vector2(1, 1) },
              uB0: { value: Number(params.get('b0') || 0.004) }, uBs: { value: Number(params.get('bs') || 1.1) } },
  vertexShader: `
    uniform mat4 uVPa, uVPb; varying vec4 vPa, vPb; varying vec3 vW;
    void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vPa = uVPa * w; vPb = uVPb * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `
    // Strictly 15 sampler2D uniforms (<= WebGL 16-unit hardware guarantee on all GPUs).
    // Legacy mode reuses tALamp as tAoff; switching (uClosed == 1, uMixB == 0) reuses tB as envA_open_<target>
    // (or tA as envA_closed_<target> in legacy closed mode) for razor-sharp 1600x1600 crossfades.
    uniform sampler2D tA, tB, tAClosed, tALamp, tAFairy, tALampClosed, tAFairyClosed, tBLamp, tBFairy, tCEnv, tCEnvTo, tCLamp, tCFairy, tDa, tDb;
    uniform float uMixB, uHasB, uLamp, uHasOff, uFairy, uClosed, uHdr, uExposure, uKenc, uMaxY, uLip, uB0, uBs, uHasAtlas, uCurtainRgba, uHasRatio, uRatioScale, uCFrame, uCSwap, uHasCEdge;
    uniform vec4 uCCrop, uCPad, uCEdge[16]; uniform vec3 uCGrid;
    uniform vec3 uCa, uCb, uScrC; uniform vec2 uScrH; varying vec4 vPa, vPb; varying vec3 vW;
    float lin(float d){ return (2.0 * ${PN.toFixed(2)} * ${PF.toFixed(1)}) / (${(PF + PN).toFixed(2)} - (d * 2.0 - 1.0) * ${(PF - PN).toFixed(2)}); }
    vec3 decHdr(vec3 y){ y = clamp(y, vec3(0.0), vec3(uMaxY)); return uKenc * y / max(vec3(1.0) - y, vec3(1.0 - uMaxY)); }
    vec3 agxDefaultContrast(vec3 x){
      vec3 x2 = x * x, x4 = x2 * x2;
      return + 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
    }
    vec3 applyAgx(vec3 c){
      c = max(c * exp2(uExposure), vec3(0.0));
      const mat3 agxMat = mat3(
        0.84247906, 0.04232824, 0.04237565,
        0.07843360, 0.87846864, 0.07843360,
        0.07922375, 0.07916613, 0.87914297);
      const mat3 agxInv = mat3(
        1.19687900, -0.05289685, -0.05297163,
       -0.09802088,  1.15190313, -0.09804345,
       -0.09902974, -0.09896118,  1.15107368);
      c = clamp((log2(max(agxMat * c, vec3(1e-6))) + 12.47393) / 16.5, 0.0, 1.0);
      c = clamp(0.606 + (c - 0.606) * 1.12, 0.0, 1.0);
      c = agxDefaultContrast(c);
      c = pow(max(c, vec3(0.0)), vec3(1.12));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(vec3(l) + (c - vec3(l)) * 1.08, vec3(0.0));
      c = agxInv * c;
      return clamp(pow(max(c, vec3(0.0)), vec3(2.2)), 0.0, 1.0);
    }
    vec4 getCEdge(float idx){
      if (idx < 0.5) return uCEdge[0]; if (idx < 1.5) return uCEdge[1];
      if (idx < 2.5) return uCEdge[2]; if (idx < 3.5) return uCEdge[3];
      if (idx < 4.5) return uCEdge[4]; if (idx < 5.5) return uCEdge[5];
      if (idx < 6.5) return uCEdge[6]; if (idx < 7.5) return uCEdge[7];
      if (idx < 8.5) return uCEdge[8]; if (idx < 9.5) return uCEdge[9];
      if (idx < 10.5) return uCEdge[10]; if (idx < 11.5) return uCEdge[11];
      if (idx < 12.5) return uCEdge[12]; if (idx < 13.5) return uCEdge[13];
      if (idx < 14.5) return uCEdge[14]; return uCEdge[15];
    }
    vec2 curtainTileUvQ(vec2 q, float fi){
      float cols = uCGrid.x, rows = uCGrid.y;
      float cx = mod(fi, cols);
      float ry = floor(fi / cols);
      vec2 qc = clamp(q, vec2(0.0), vec2(1.0));
      if (uCurtainRgba > 0.5) {
        float fw = uCPad.x, fh = uCPad.y, pad = uCPad.z;
        float pw = fw + 2.0 * pad, ph = fh + 2.0 * pad;
        float AW = cols * pw, AH = rows * ph;
        return vec2((cx * pw + pad + 0.5 + qc.x * (fw - 1.0)) / AW,
                    1.0 - (ry * ph + pad + 0.5 + (1.0 - qc.y) * (fh - 1.0)) / AH);
      }
      qc = clamp(q, vec2(0.004), vec2(0.996));
      return vec2((cx + qc.x) / cols, 1.0 - (ry + 1.0 - qc.y) / rows);
    }
    vec2 curtainTileUv(vec2 ua, float fi){
      return curtainTileUvQ((ua - uCCrop.xy) / (uCCrop.zw - uCCrop.xy), fi);
    }
    vec3 evalA(vec2 uv){
      vec2 c = clamp(uv, 0.001, 0.999);
      if (uHdr > 0.5) {
        vec3 baseA;
        if (uHasRatio > 0.5) {
          // Layer A + C: Full native 1600x1600 static room & foreground props NEVER replaced by low-res frames!
          baseA = decHdr(texture2D(tA, c).rgb);
          if (uClosed > 0.001) {
            vec3 r = texture2D(tAClosed, c).rgb * uRatioScale;
            baseA *= mix(vec3(1.0), r, uClosed);
            if (uCSwap > 0.001) {
              vec3 baseTo = decHdr(texture2D(tB, c).rgb) * r;
              baseA = mix(baseA, baseTo, uCSwap);
            }
          }
        } else {
          baseA = uClosed < 0.999 ? decHdr(texture2D(tA, c).rgb) : vec3(0.0);
          if (uClosed > 0.001) {
            vec3 baseC = decHdr(texture2D(tAClosed, c).rgb);
            if (uCSwap > 0.001) baseC = mix(baseC, decHdr(texture2D(tA, c).rgb), uCSwap);
            baseA = uClosed >= 0.999 ? baseC : mix(baseA, baseC, uClosed);
          }
        }
        vec3 tot = baseA;
        if (uLamp > 0.001) {
          vec3 lampA = uClosed < 0.999 ? decHdr(texture2D(tALamp, c).rgb) : vec3(0.0);
          if (uClosed > 0.001) {
            vec3 lampC = decHdr(texture2D(tALampClosed, c).rgb);
            lampA = uClosed >= 0.999 ? lampC : mix(lampA, lampC, uClosed);
          }
          // Soft tungsten highlight shoulder recovers keyboard keycaps, camera body, Rubik's cube & notebook detail.
          float lLumA = dot(lampA, vec3(0.2126, 0.7152, 0.0722));
          lampA *= 0.66 / (1.0 + lLumA * 0.16);
          tot += uLamp * lampA;
        }
        if (uFairy > 0.001) {
          vec3 fairyA = uClosed < 0.999 ? decHdr(texture2D(tAFairy, c).rgb) : vec3(0.0);
          if (uClosed > 0.001) {
            vec3 fairyC = decHdr(texture2D(tAFairyClosed, c).rgb);
            fairyA = uClosed >= 0.999 ? fairyC : mix(fairyA, fairyC, uClosed);
          }
          tot += uFairy * fairyA;
        }
        // Layer B: True Blender Cycles holdout cloth overlay inside CamA crop box.
        if (uHasAtlas > 0.5 && uCFrame >= 0.0) {
          if (uCurtainRgba > 0.5) {
            if (c.x >= uCCrop.x && c.x <= uCCrop.z && c.y >= uCCrop.y && c.y <= uCCrop.w) {
              float maxF = uCGrid.z - 1.0;
              float cf = clamp(uCFrame, 0.0, maxF);
              // Analytical rail-constrained bidirectional motion-warped interpolation:
              // aligns leading edges of f0 and f1 before premultiplied blend (81.7% less fringe, zero extra textures/VRAM).
              float f0 = floor(cf);
              float f1 = min(f0 + 1.0, maxF);
              float ft = cf - f0;
              vec2 qBase = clamp((c - uCCrop.xy) / (uCCrop.zw - uCCrop.xy), vec2(0.0), vec2(1.0));
              vec2 q0 = qBase, q1 = qBase;
              if (uHasCEdge > 0.5 && ft > 0.02 && ft < 0.98 && f0 < 12.5) {
                float vy = 1.0 - qBase.y;
                vec4 ea = getCEdge(f0), eb = getCEdge(f1);
                float La = ea.x + ea.y * vy, Ra = ea.z + ea.w * vy;
                float Lb = eb.x + eb.y * vy, Rb = eb.z + eb.w * vy;
                float Lt = mix(La, Lb, ft), Rt = mix(Ra, Rb, ft);
                if (Lt > Rt) { float sm = 0.5 * (Lt + Rt); Lt = sm; Rt = sm; }
                float mid = 0.5 * (Lt + Rt);
                if (qBase.x < mid) {
                  q0.x = qBase.x * (La / max(Lt, 0.02));
                  q1.x = qBase.x * (Lb / max(Lt, 0.02));
                } else {
                  q0.x = 1.0 - (1.0 - qBase.x) * ((1.0 - Ra) / max(1.0 - Rt, 0.02));
                  q1.x = 1.0 - (1.0 - qBase.x) * ((1.0 - Rb) / max(1.0 - Rt, 0.02));
                }
              } else if (f0 >= 12.5) {
                // Near-closed seam (gap <= 20px): use crisp single pose so no sliver forms across meeting edges.
                f0 = floor(cf + 0.5); f1 = f0; ft = 0.0;
              }
              if (ft <= 0.02) { f1 = f0; ft = 0.0; }
              else if (ft >= 0.98) { f0 = f1; q0 = q1; ft = 0.0; }
              vec2 tuv0 = curtainTileUvQ(q0, f0);
              vec2 tuv1 = curtainTileUvQ(q1, f1);
              vec4 s0 = texture2D(tCEnv, tuv0);
              vec3 c0 = decHdr(s0.rgb); float a0 = s0.a;
              vec3 ct = c0; float ca = a0;
              if (ft > 0.001) {
                vec4 s1 = texture2D(tCEnv, tuv1);
                vec3 c1 = decHdr(s1.rgb); float a1 = s1.a;
                ca = mix(a0, a1, ft);
                ct = ca > 0.002 ? mix(c0 * a0, c1 * a1, ft) / ca : vec3(0.0);
              }
              if (uCSwap > 0.001) {
                vec4 s0b = texture2D(tCEnvTo, tuv0);
                vec3 c0b = decHdr(s0b.rgb); float a0b = s0b.a;
                vec3 ctb = c0b; float cab = a0b;
                if (ft > 0.001) {
                  vec4 s1b = texture2D(tCEnvTo, tuv1);
                  cab = mix(a0b, s1b.a, ft);
                  ctb = cab > 0.002 ? mix(c0b * a0b, decHdr(s1b.rgb) * s1b.a, ft) / cab : vec3(0.0);
                }
                ct = mix(ct, ctb, uCSwap);
                ca = mix(ca, cab, uCSwap);
              }
              if (ca > 0.002) {
                // Single-tap soft lamp/fairy bounce saves 2 large atlas fetches per curtain pixel with zero visible difference.
                if (uLamp > 0.001) {
                  vec3 cl = decHdr(texture2D(tCLamp, tuv0).rgb);
                  float lLumC = dot(cl, vec3(0.2126, 0.7152, 0.0722));
                  cl *= 0.66 / (1.0 + lLumC * 0.16);
                  ct += uLamp * cl;
                }
                if (uFairy > 0.001) {
                  ct += uFairy * decHdr(texture2D(tCFairy, tuv0).rgb);
                }
                tot = mix(tot, ct, ca);
              }
            }
          } else {
            float cmask = smoothstep(uCCrop.x, uCCrop.x + 0.025, c.x)
                        * smoothstep(uCCrop.y, uCCrop.y + 0.045, c.y)
                        * (1.0 - smoothstep(uCCrop.w - 0.025, uCCrop.w, c.y));
            if (cmask > 0.001) {
              float maxF = uCGrid.z - 1.0;
              float cf = clamp(uCFrame, 0.0, maxF);
              float f0 = floor(cf + 0.5);
              float f1 = f0;
              float ft = 0.0;
              vec2 tuv0 = curtainTileUv(c, f0);
              vec2 tuv1 = curtainTileUv(c, f1);
              vec3 ct = decHdr(texture2D(tCEnv, tuv0).rgb);
              if (ft > 0.001) ct = mix(ct, decHdr(texture2D(tCEnv, tuv1).rgb), ft);
              if (uCSwap > 0.001) {
                vec3 ct2 = decHdr(texture2D(tCEnvTo, tuv0).rgb);
                if (ft > 0.001) ct2 = mix(ct2, decHdr(texture2D(tCEnvTo, tuv1).rgb), ft);
                ct = mix(ct, ct2, uCSwap);
              }
              if (uLamp > 0.001) {
                vec3 cl = decHdr(texture2D(tCLamp, tuv0).rgb);
                if (ft > 0.001) cl = mix(cl, decHdr(texture2D(tCLamp, tuv1).rgb), ft);
                ct += uLamp * cl;
              }
              if (uFairy > 0.001) {
                vec3 cfy = decHdr(texture2D(tCFairy, tuv0).rgb);
                if (ft > 0.001) cfy = mix(cfy, decHdr(texture2D(tCFairy, tuv1).rgb), ft);
                ct += uFairy * cfy;
              }
              tot = mix(tot, ct, cmask);
            }
          }
        }
        return applyAgx(tot);
      }
      vec3 ca = texture2D(tA, c).rgb;
      if (uHasOff > 0.5 && uLamp < 0.999) ca = mix(texture2D(tALamp, c).rgb, ca, uLamp);
      return ca;
    }
    vec3 evalB(vec2 uv){
      vec2 c = clamp(uv, 0.001, 0.999);
      if (uHdr > 0.5) {
        vec3 tot = decHdr(texture2D(tB, c).rgb);
        if (uLamp > 0.001) {
          vec3 lampB = decHdr(texture2D(tBLamp, c).rgb);
          float lLumB = dot(lampB, vec3(0.2126, 0.7152, 0.0722));
          lampB *= 0.66 / (1.0 + lLumB * 0.16);
          tot += uLamp * lampB;
        }
        if (uFairy > 0.001) tot += uFairy * decHdr(texture2D(tBFairy, c).rgb);
        return applyAgx(tot);
      }
      return texture2D(tB, c).rgb;
    }
    float slack(vec3 n, vec3 c, float dist, float per){ float k = max(abs(dot(n, normalize(c - vW))), 0.05); return clamp(uB0 + dist * per * uBs * sqrt(1.0 - k * k) / k, uB0, 0.02); }
    float seen(sampler2D dm, vec2 uv, float fd, float b){
      vec2 c = clamp(uv, 0.003, 0.997); const float T = 1.0 / 2048.0;
      float far = max(max(texture2D(dm, c).r, texture2D(dm, c + vec2(T, 0.0)).r), max(texture2D(dm, c - vec2(T, 0.0)).r, max(texture2D(dm, c + vec2(0.0, T)).r, texture2D(dm, c - vec2(0.0, T)).r)));
      float near = min(min(texture2D(dm, c + vec2(2.0 * T, 0.0)).r, texture2D(dm, c - vec2(2.0 * T, 0.0)).r), min(texture2D(dm, c + vec2(0.0, 2.0 * T)).r, texture2D(dm, c - vec2(0.0, 2.0 * T)).r));
      float df = lin(far), dn = lin(near);
      // Keep foreground grazing silhouettes (teddy bear, trophy, PC tower) solidly inside projection A
      // instead of carving a 2px rim hole onto curved slopes.
      return step(fd, df + b) * ((df - dn > 0.14) ? step(fd, dn + 0.055 + b * 2.0) : 1.0);
    }
    float inside(vec2 uv, float w){ vec2 e = smoothstep(vec2(0.0), vec2(0.02), uv) * smoothstep(vec2(0.0), vec2(0.02), 1.0 - uv); return e.x * e.y * step(0.0, w); }
    bool isBgClean(sampler2D dm, vec2 q, float fd, float dir){
      // Verify q and a ~12px outward margin stay strictly on the background surface (same depth band),
      // so Cycles DOF/fur/AA silhouettes (teddy bear, trophy, lamp, mouse) never stamp onto walls/sky behind.
      float d0 = lin(texture2D(dm, q).r);
      if (d0 < fd - 0.01 || d0 > fd + 0.65) return false;
      vec2 m = clamp(q + vec2(dir * 0.0085, 0.0), 0.002, 0.998);
      vec2 m2 = clamp(q - vec2(dir * 0.0055, 0.0), 0.002, 0.998);
      float dm1 = lin(texture2D(dm, m).r), dm2 = lin(texture2D(dm, m2).r);
      return dm1 >= fd - 0.015 && dm1 <= fd + 0.7 && dm2 >= fd - 0.015 && dm2 <= fd + 0.7;
    }
    vec3 fillScan(sampler2D dm, vec2 uv, float fd, vec3 fallback, bool isB){
      // Horizontal scanline disocclusion inpaint (GLSL ES 1.00 safe): pulls exact same-row wall/curtain/sky/sill/desk
      // from left & right clean background pixels (12 taps max, 2-tap soft average on winning side to kill seam bands).
      vec3 cL = vec3(0.0), cR = vec3(0.0);
      float dL = 0.0, dR = 0.0, ddL = 9.0, ddR = 9.0;
      for (int i = 0; i < 6; i++){
        float fi = float(i);
        float s = 0.014 + fi * (0.012 + 0.003 * fi);
        if (dL == 0.0) {
          vec2 q = vec2(uv.x - s, uv.y);
          if (q.x > 0.002 && isBgClean(dm, q, fd, -1.0)) {
            vec2 q2 = vec2(max(0.002, q.x - 0.008), q.y);
            cL = isB ? 0.5 * (evalB(q) + evalB(q2)) : 0.5 * (evalA(q) + evalA(q2));
            dL = s; ddL = abs(lin(texture2D(dm, q).r) - fd);
          }
        }
        if (dR == 0.0) {
          vec2 q = vec2(uv.x + s, uv.y);
          if (q.x < 0.998 && isBgClean(dm, q, fd, 1.0)) {
            vec2 q2 = vec2(min(0.998, q.x + 0.008), q.y);
            cR = isB ? 0.5 * (evalB(q) + evalB(q2)) : 0.5 * (evalA(q) + evalA(q2));
            dR = s; ddR = abs(lin(texture2D(dm, q).r) - fd);
          }
        }
        if (dL > 0.0 && dR > 0.0) break;
      }
      if (dL > 0.0 && dR > 0.0) {
        float tD = smoothstep(-0.06, 0.06, ddR - ddL);
        float wL = (1.0 / dL) * tD, wR = (1.0 / dR) * (1.0 - tD);
        return (wL + wR > 0.001) ? (cL * wL + cR * wR) / (wL + wR) : (ddL < ddR ? cL : cR);
      }
      if (dL > 0.0) return cL;
      if (dR > 0.0) return cR;
      for (int i = 0; i < 4; i++){
        float s = 0.016 + float(i) * 0.020;
        vec2 qu = vec2(uv.x, uv.y + s), qd = vec2(uv.x, uv.y - s);
        if (qu.y < 0.998 && lin(texture2D(dm, qu).r) >= fd - 0.015) return isB ? evalB(qu) : evalA(qu);
        if (qd.y > 0.002 && lin(texture2D(dm, qd).r) >= fd - 0.015) return isB ? evalB(qd) : evalA(qd);
      }
      return fallback * 0.5;
    }
    vec3 fillA(sampler2D dm, vec2 uv, float fd, vec3 fallback){ return fillScan(dm, uv, fd, fallback, false); }
    vec3 fillB(sampler2D dm, vec2 uv, float fd, vec3 fallback){ return fillScan(dm, uv, fd, fallback, true); }
    void main(){
      vec2 ua = vPa.xy / vPa.w * 0.5 + 0.5, ub = vPb.xy / vPb.w * 0.5 + 0.5;
      vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
      float ina = inside(ua, vPa.w), inb = inside(ub, vPb.w) * uHasB;
      // On resting chair view (uMixB == 0), skip 9 tDb depth-map lookups unless CamA misses the surface.
      float ib = (inb > 0.001 && uMixB > 0.001) ? inb * seen(tDb, ub, vPb.w, slack(n, uCb, vPb.w, ${(2 * Math.tan(meta.camB.fov * Math.PI / 360) / 2048).toFixed(6)})) : 0.0;
      float ia = (ina > 0.001 && (uMixB < 0.999 || ib < 0.999)) ? ina * seen(tDa, ua, vPa.w, slack(n, uCa, vPa.w, ${(2 * Math.tan(meta.camA.fov * Math.PI / 360) / 2048).toFixed(6)})) : 0.0;
      if (uMixB <= 0.001 && inb > 0.001 && ia < 0.999) ib = inb * seen(tDb, ub, vPb.w, slack(n, uCb, vPb.w, ${(2 * Math.tan(meta.camB.fov * Math.PI / 360) / 2048).toFixed(6)}));
      vec3 ca = vec3(0.0), cb = vec3(0.0);
      bool needA = (ia > 0.001) || (ina > 0.001 && ib < 0.02);
      bool needB = (ib > 0.001) && (uMixB > 0.001 || ia < 0.999);
      if (needA) ca = evalA(ua);
      if (needB) cb = evalB(ub);
      vec3 col;
      if (ia + ib < 0.02) {
        if (ina > 0.02) col = fillA(tDa, ua, vPa.w, ca);
        else if (inb > 0.5) col = fillB(tDb, ub, vPb.w, cb);
        else col = needA ? ca : evalA(ua);
      } else {
        float wb = ib * max(uMixB, 1.0 - ia);
        col = wb < 0.001 ? ca : (wb > 0.999 ? cb : mix(ca, cb, wb));
      }
      if (ina > 0.001) {
        float wa = ina * (1.0 - smoothstep(0.04, 0.09, distance(cameraPosition, uCa)));
        if (wa > 0.001) col = mix(col, needA ? ca : evalA(ua), wa);
      }
      if (inb > 0.001 && uMixB > 0.001) {
        float wb2 = inb * uMixB * (1.0 - smoothstep(0.003, 0.02, distance(cameraPosition, uCb)));
        if (wb2 > 0.001) col = mix(col, needB ? cb : evalB(ub), wb2);
      }
      ${params.get('only') === 'a' ? 'col = ia > 0.5 ? ca : vec3(1.0, 0.0, 1.0);' : params.get('only') === 'b' ? 'col = ib > 0.5 ? cb : vec3(1.0, 0.0, 1.0);' : ''}
      ${params.has('dbg') ? 'if (ia + ib < 0.02) col = vec3(1.0, 0.0, 1.0); else if (ia < 0.5) col *= vec3(0.6, 1.0, 0.6); else if (ib < 0.5) col *= vec3(1.0, 0.7, 0.7);' : ''}
      vec2 dd = abs(vW.xy - uScrC.xy) - uScrH;
      float o = max(dd.x, dd.y);
      float zBand = 1.0 - smoothstep(0.015, 0.055, abs(vW.z - uScrC.z));
      float outerMax = dd.y > dd.x ? 0.0145 : 0.0108;
      float innerLip = (1.0 - smoothstep(0.0030, outerMax, o)) * zBand * step(vW.z, uScrC.z + 0.002);
      float blueBias = smoothstep(0.012, 0.10, col.b - max(col.r, col.g * 0.92));
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(luma * 0.12), innerLip * (uHdr > 0.5 ? 0.45 : max(0.88, blueBias)));
      if (uLip > 0.001) {
        float liveLip = (1.0 - smoothstep(0.007, 0.019, o)) * (1.0 - smoothstep(0.03, 0.07, abs(vW.z - uScrC.z)));
        col *= 1.0 - uLip * (uHdr > 0.5 ? 0.42 : 0.80) * liveLip;
      }
      gl_FragColor = vec4(col, 1.0);
    }`,
  side: THREE.DoubleSide,
});

// ---------------------------------------------------------------- CRT screen (desktop canvas + themed GPU crossfade + zero-upload screensaver)
const scr = document.createElement('canvas'); scr.width = 1024; scr.height = 768;
const g = scr.getContext('2d');
const scrTex = new THREE.CanvasTexture(scr); scrTex.colorSpace = THREE.SRGBColorSpace;
scrTex.generateMipmaps = false; scrTex.minFilter = scrTex.magFilter = THREE.LinearFilter;
const deskBlankTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
deskBlankTex.needsUpdate = true;
const deskTexCache = new Map(), deskInflight = new Map();
let deskFromTod = initTodName, deskToTod = initTodName, deskMix = 0, deskAnim = null, deskFallbackOn = false;
const desk = new Image();
desk.onload = () => { if (deskFallbackOn) { scrDirty = true; kick(); } };
function ensureDeskTod(name) {
  const norm = normTod(name);
  if (!norm) return Promise.resolve(null);
  if (deskTexCache.has(norm)) return Promise.resolve(deskTexCache.get(norm));
  if (deskInflight.has(norm)) return deskInflight.get(norm);
  const p = loadTex(`/room/desktop_${norm}.webp`).then((t) => {
    t.anisotropy = 4;
    deskTexCache.set(norm, t);
    deskInflight.delete(norm);
    if (norm === deskToTod && deskTexCache.size === 1) {
      deskFromTod = norm; deskMix = 0; deskAnim = null;
      crtMat.uniforms.uDeskA.value = t; crtMat.uniforms.uDeskB.value = t;
      crtMat.uniforms.uDeskMix.value = 0; kick();
    }
    return t;
  }).catch(() => {
    deskInflight.delete(norm);
    if (!deskTexCache.size) { deskFallbackOn = true; if (!desk.src) desk.src = '/room/desktop.webp'; }
    return null;
  });
  deskInflight.set(norm, p);
  return p;
}
function startDeskFade(name, durMs = 1200) {
  const norm = normTod(name);
  if (!norm) return;
  const apply = (tex) => {
    if (!tex || deskToTod !== norm) return;
    if (durMs <= 0 || REDUCED || SHOT || !deskTexCache.has(deskFromTod)) {
      deskFromTod = norm; deskMix = 0; deskAnim = null;
      crtMat.uniforms.uDeskA.value = tex; crtMat.uniforms.uDeskB.value = tex;
      crtMat.uniforms.uDeskMix.value = 0; kick();
      return;
    }
    const baseTex = deskTexCache.get(deskFromTod);
    if (baseTex === tex) {
      deskMix = 0; deskAnim = null;
      crtMat.uniforms.uDeskA.value = tex; crtMat.uniforms.uDeskB.value = tex;
      crtMat.uniforms.uDeskMix.value = 0; return;
    }
    crtMat.uniforms.uDeskA.value = baseTex;
    crtMat.uniforms.uDeskB.value = tex;
    crtMat.uniforms.uDeskMix.value = 0;
    deskMix = 0;
    deskAnim = { t0: performance.now(), dur: durMs };
    kick();
  };
  if (norm === deskToTod && (deskAnim || deskFromTod === norm)) {
    if (deskTexCache.has(norm) && !deskAnim && crtMat.uniforms.uDeskA.value === deskBlankTex) apply(deskTexCache.get(norm));
    return;
  }
  // Commit dominant visible theme if interrupted mid-fade so there is never a flash or jump.
  if (deskAnim) deskFromTod = deskMix >= 0.5 ? deskToTod : deskFromTod;
  deskToTod = norm;
  const cached = deskTexCache.get(norm);
  if (cached) apply(cached);
  else ensureDeskTod(norm).then(apply);
}
function updateDeskFade(nowMs) {
  if (!deskAnim) return;
  const k = Math.min(1, (nowMs - deskAnim.t0) / deskAnim.dur);
  deskMix = k * k * (3 - 2 * k);
  crtMat.uniforms.uDeskMix.value = deskMix;
  if (k >= 1) {
    const tex = deskTexCache.get(deskToTod);
    if (tex) { crtMat.uniforms.uDeskA.value = tex; crtMat.uniforms.uDeskB.value = tex; }
    deskFromTod = deskToTod; deskMix = 0; deskAnim = null;
    crtMat.uniforms.uDeskMix.value = 0;
  }
}
let power = 0, bootT = -1;
function roundRect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.closePath(); }
const SAVER_COLORS = ['#ff9f43', '#4ee4ff', '#6dff8f', '#b59cff', '#ff739e', '#ffe066'];
const _saverCol = new THREE.Color(SAVER_COLORS[0]);
// Pre-render the Magiee xp logo sprite ONCE (zero shadowBlur or texSubImage2D per frame!).
const svCanvas = document.createElement('canvas'); svCanvas.width = 512; svCanvas.height = 176;
let svSplit = 0.80;
{
  const sx = svCanvas.getContext('2d');
  sx.textAlign = 'left'; sx.textBaseline = 'alphabetic';
  sx.font = 'bold 104px Tahoma, Verdana, sans-serif';
  const wM = Math.ceil(sx.measureText('Magiee').width);
  sx.font = 'bold 52px Tahoma, Verdana, sans-serif';
  const wXp = Math.ceil(sx.measureText('xp').width);
  const wTot = wM + 10 + wXp;
  const x0 = Math.round((512 - wTot) / 2);
  const y0 = 132;
  svSplit = (x0 + wM + 5) / 512;
  sx.shadowColor = 'rgba(255,255,255,0.85)'; sx.shadowBlur = 18;
  sx.fillStyle = '#ffffff'; sx.font = 'bold 104px Tahoma, Verdana, sans-serif';
  sx.fillText('Magiee', x0, y0);
  sx.shadowBlur = 12; sx.font = 'bold 52px Tahoma, Verdana, sans-serif';
  sx.fillText('xp', x0 + wM + 10, y0 - 50);
}
const saverTex = new THREE.CanvasTexture(svCanvas);
saverTex.colorSpace = THREE.SRGBColorSpace;
saverTex.generateMipmaps = false; saverTex.minFilter = saverTex.magFilter = THREE.LinearFilter;
let saver = false, saverMode = 'auto', saverShownAt = -1, scrDirty = true, lastBootDraw = -1, deskLoaded = false;
const sv = { x: 0.25, y: 0.36, w: 0.42, h: 0.19, vx: 0.135, vy: 0.122, ci: 0 };
function stepSaver(dt, t) {
  const padX = 0.045, padY = 0.055;
  const maxX = 1.0 - padX - sv.w, maxY = 1.0 - padY - sv.h;
  if (REDUCED) {
    sv.x = (1.0 - sv.w) * 0.5;
    sv.y = (1.0 - sv.h) * 0.5;
  } else {
    sv.x += sv.vx * dt; sv.y += sv.vy * dt;
    let bounced = false;
    if (sv.x <= padX || sv.x >= maxX) { sv.vx *= -1; sv.x = Math.max(padX, Math.min(maxX, sv.x)); bounced = true; }
    if (sv.y <= padY || sv.y >= maxY) { sv.vy *= -1; sv.y = Math.max(padY, Math.min(maxY, sv.y)); bounced = true; }
    if (bounced) { sv.ci = (sv.ci + 1) % SAVER_COLORS.length; _saverCol.set(SAVER_COLORS[sv.ci]); }
  }
  crtMat.uniforms.uSaverRect.value.set(sv.x, sv.y, sv.w, sv.h);
  crtMat.uniforms.uSaverCol.value.copy(_saverCol);
  crtMat.uniforms.uSaverAlpha.value = REDUCED ? (0.86 + 0.14 * Math.sin(t * 1.4)) : 1.0;
}
function drawScreen(dt = 0.016, t = 0) {
  if (saver && bootT >= 0 && !zoom && !zoomed) {
    crtMat.uniforms.uSaverOn.value = 1;
    stepSaver(dt, t);
    return;
  }
  crtMat.uniforms.uSaverOn.value = 0;
  const useGpuDesk = !deskFallbackOn && (deskTexCache.has(deskFromTod) || deskTexCache.has(deskToTod));
  if (bootT >= 3.4 && useGpuDesk) {
    crtMat.uniforms.uDeskOn.value = Math.min(1, (bootT - 3.4) / 0.6);
    if (lastBootDraw < 3.4 || scrDirty) {
      g.fillStyle = '#020305'; g.fillRect(0, 0, 1024, 768);
      scrDirty = true;
    }
    lastBootDraw = bootT;
    deskLoaded = true;
    return;
  }
  crtMat.uniforms.uDeskOn.value = 0;
  // When exiting screensaver into desktop, allow one clean upload even if bootT >= 4.05.
  const doneFade = bootT >= 4.05 && desk.complete && desk.naturalWidth && deskLoaded;
  if (doneFade && !scrDirty && lastBootDraw >= 4.05) return;
  g.fillStyle = '#020305'; g.fillRect(0, 0, 1024, 768);
  if (bootT < 0) { scrDirty = false; lastBootDraw = bootT; return; }
  if (bootT < 3.4) {
    if (lastBootDraw >= 0 && lastBootDraw < 3.4 && Math.abs(bootT - lastBootDraw) < 0.065 && !scrDirty) return;
    g.fillStyle = '#fff'; g.font = 'bold 120px Tahoma, Verdana, sans-serif'; g.textAlign = 'center'; g.fillText('Magiee', 488, 400);
    const bw = g.measureText('Magiee').width;
    g.fillStyle = '#ff7a1a'; g.font = 'bold 60px Tahoma, Verdana, sans-serif'; g.textAlign = 'left'; g.fillText('xp', 488 + bw / 2 + 8, 330);
    g.fillStyle = '#fff'; g.font = 'bold 26px Tahoma, Verdana, sans-serif'; g.textAlign = 'left'; g.fillText('Mageshwaran T', 292, 290);
    g.strokeStyle = '#b8b8b8'; g.lineWidth = 3; roundRect(392, 500, 240, 26, 8); g.stroke();
    const p = ((bootT * 0.62) % 1) * 300 - 50;
    for (let i = 0; i < 3; i++) {
      const x = 392 + p + i * 22; if (x < 396 || x > 610) continue;
      const gr = g.createLinearGradient(0, 504, 0, 522); gr.addColorStop(0, '#9fb6ff'); gr.addColorStop(0.5, '#2a52e8'); gr.addColorStop(1, '#5b7dff');
      g.fillStyle = gr; g.fillRect(x, 504, 16, 18);
    }
    scrDirty = true;
  } else if (desk.complete && desk.naturalWidth) {
    if (bootT < 4.05 && lastBootDraw >= 3.4 && lastBootDraw < 4.05 && Math.abs(bootT - lastBootDraw) < 0.065) return;
    g.globalAlpha = Math.min(1, (bootT - 3.4) / 0.6); g.drawImage(desk, 0, 0, 1024, 768); g.globalAlpha = 1;
    deskLoaded = true;
    scrDirty = true;
  }
  lastBootDraw = bootT;
}
const crtMat = new THREE.ShaderMaterial({
  uniforms: {
    uTex: { value: scrTex }, uSaverTex: { value: saverTex },
    uDeskA: { value: deskBlankTex }, uDeskB: { value: deskBlankTex }, uDeskMix: { value: 0 }, uDeskOn: { value: 0 },
    uSaverOn: { value: 0 }, uSaverAlpha: { value: 1 }, uSaverSplit: { value: svSplit },
    uSaverRect: { value: new THREE.Vector4(sv.x, sv.y, sv.w, sv.h) },
    uSaverCol: { value: _saverCol.clone() },
    uTime: { value: 0 }, uPower: { value: 0 }, uBlank: { value: 0 },
    uFlipY: { value: params.has('flip') ? 0 : 1 }, uReduced: { value: REDUCED ? 1 : 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D uTex, uSaverTex, uDeskA, uDeskB; uniform float uDeskMix, uDeskOn, uSaverOn, uSaverAlpha, uSaverSplit, uTime, uPower, uFlipY, uBlank, uReduced;
    uniform vec4 uSaverRect; uniform vec3 uSaverCol; varying vec2 vUv;
    float sdRoundBox(vec2 p, vec2 b, float r){
      vec2 q = abs(p) - b + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }
    void main(){
      vec2 uv = vUv; if (uFlipY > 0.5) uv.y = 1.0 - uv.y;
      vec2 c = uv - 0.5; float r2 = dot(c, c);
      const float K = 0.022;
      vec2 d = 0.5 + c * (1.0 + K * r2) / (1.0 + K * 0.25);
      float sd = sdRoundBox(c, vec2(0.496, 0.495), 0.036);
      float mask = smoothstep(0.004, -0.003, sd);
      float bezelShade = 1.0 - 0.55 * smoothstep(-0.026, 0.002, sd);
      vec3 col;
      if (uSaverOn > 0.5) {
        // Pure GPU bouncing screensaver: zero per-frame canvas redraw or texSubImage2D upload!
        col = mix(vec3(0.006, 0.011, 0.020), vec3(0.0006, 0.001, 0.0015), smoothstep(0.0, 0.62, length(c)));
        vec2 sdUv = vec2(d.x, 1.0 - d.y);
        vec2 lp = (sdUv - uSaverRect.xy) / uSaverRect.zw;
        if (lp.x >= 0.0 && lp.x <= 1.0 && lp.y >= 0.0 && lp.y <= 1.0) {
          vec4 svs = texture2D(uSaverTex, vec2(lp.x, 1.0 - lp.y));
          vec3 tint = lp.x < uSaverSplit ? uSaverCol : vec3(0.95, 0.98, 1.0);
          col = mix(col, tint * 1.18, clamp(svs.a * uSaverAlpha, 0.0, 1.0));
        }
      } else {
        vec2 duv = clamp(d, 0.0, 1.0);
        col = uDeskOn < 0.999 ? texture2D(uTex, duv).rgb : vec3(0.0);
        if (uDeskOn > 0.001) {
          vec3 da = uDeskMix < 0.999 ? texture2D(uDeskA, duv).rgb : vec3(0.0);
          vec3 dc = uDeskMix <= 0.001 ? da : (uDeskMix >= 0.999 ? texture2D(uDeskB, duv).rgb : mix(da, texture2D(uDeskB, duv).rgb, uDeskMix));
          col = uDeskOn >= 0.999 ? dc : mix(col, dc, uDeskOn);
        }
      }
      col *= 0.90 + 0.10 * sin(d.y * 768.0 * 3.14159);
      col *= 1.0 - 0.42 * r2 * 2.0;
      col *= bezelShade;
      col += vec3(0.0012, 0.0015, 0.0017);
      float open = smoothstep(0.0, 1.0, uPower);
      float band = 1.0 - smoothstep(open * 0.5, open * 0.5 + 0.004, abs(uv.y - 0.5));
      float flash = (1.0 - smoothstep(0.0, 0.35, uPower)) * smoothstep(0.0, 0.05, uPower);
      col = mix(vec3(0.002, 0.0022, 0.0024), col * band + vec3(flash) * band, step(0.001, uPower));
      if (uReduced < 0.5) col *= 0.982 + 0.018 * sin(uTime * 60.0);
      vec3 outCol = mix(vec3(0.0025, 0.0025, 0.0028), col * 1.12, mask);
      gl_FragColor = vec4(outCol * (1.0 - uBlank), 1.0);
    }`,
});

let screenMesh = null;
const pickables = [], roomMeshes = [];
gltf.scene.traverse((o) => {
  if (!o.isMesh) return;
  if (/screen/i.test(o.name) || /screen/i.test(o.parent?.name || '')) { o.material = crtMat; screenMesh = o; }
  else { o.material = roomMat; roomMeshes.push(o); }
  pickables.push(o);
});
scene.add(gltf.scene);
scene.updateMatrixWorld(true);
// depth as seen from each projector, so a render is only used on surfaces that projector could really see
function depthFrom(cam) {
  const rt = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType) });
  rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
  scene.overrideMaterial = null;
  return rt.depthTexture;
}
roomMat.uniforms.tDa.value = depthFrom(projA.cam); roomMat.uniforms.tDb.value = depthFrom(projB.cam);
const screenCenter = B(meta.screen.center), screenNormal = new THREE.Vector3(0, 0, 1), screenH = meta.screen.h;
roomMat.uniforms.uScrC.value.copy(screenCenter); roomMat.uniforms.uScrH.value.set(meta.screen.w / 2, meta.screen.h / 2);

// ---------------------------------------------------------------- live atmosphere: sun shaft, dust in the beam, fairy-light glow
const SUN = B(meta.sunDir).normalize();
const W = meta.window;
const WIN = B([(W.x0 + W.x1) / 2, W.y - 0.04, (W.z0 + W.z1) / 2 + 0.1]);
const BEAM_LEN = 2.6;
const beamGroup = new THREE.Group();
const beamMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uStrength: { value: Number(params.get('beam') || 0.05) }, uColor: { value: new THREE.Color(1.0, 0.72, 0.42) } },
  vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform float uTime, uStrength; uniform vec3 uColor; varying vec3 vP;
    void main(){
      float along = vP.z / ${BEAM_LEN.toFixed(2)};
      float ex = 1.0 - smoothstep(0.10, 0.27, abs(vP.x));
      float ey = 1.0 - smoothstep(0.25, 0.48, abs(vP.y));
      float bars = 0.75 + 0.25 * smoothstep(0.02, 0.06, abs(vP.x)) * smoothstep(0.02, 0.06, abs(vP.y - 0.12));   // window cross
      float fall = smoothstep(0.0, 0.08, along) * (1.0 - smoothstep(0.35, 1.0, along));
      float shimmer = 0.85 + 0.15 * sin(vP.x * 9.0 + uTime * 0.6) * sin(vP.y * 7.0 - uTime * 0.4);
      float a = ex * ey * bars * fall * shimmer * uStrength;
      gl_FragColor = vec4(uColor * a, a);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
{
  const geo = new THREE.BoxGeometry(0.56, 0.98, BEAM_LEN, 1, 1, 1); geo.translate(0, 0, BEAM_LEN / 2);
  const beam = new THREE.Mesh(geo, beamMat); beam.renderOrder = 5; beamGroup.add(beam);
  beamGroup.position.copy(WIN); beamGroup.lookAt(WIN.clone().add(SUN)); scene.add(beamGroup);
}
// dust: only motes that sit inside the sunbeam (traced back to the window opening)
const dustMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uDpr: { value: DPR }, uOpacity: { value: 1 }, uColor: { value: new THREE.Color(1.0, 0.80, 0.52) } },
  vertexShader: `
    attribute float seed; uniform float uTime, uDpr; varying float vA;
    void main(){
      vec3 p = position;
      p.x += sin(uTime * 0.13 + seed) * 0.04; p.y += sin(uTime * 0.09 + seed * 1.7) * 0.05; p.z += cos(uTime * 0.11 + seed * 0.7) * 0.04;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vA = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.5 + fract(seed) * 1.3) + seed * 5.0));
      gl_PointSize = (1.4 + fract(seed * 3.1) * 2.2) * uDpr * (1.3 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `uniform float uOpacity; uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA * 0.5 * uOpacity; gl_FragColor = vec4(uColor * a, a); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
{
  const s = meta.sunDir, pos = [], seed = [];
  let tries = 0;
  while (pos.length < 520 * 3 && tries++ < 60000) {
    const p = [-0.7 + Math.random() * 2.3, -1.3 + Math.random() * 2.05, 0.25 + Math.random() * 1.9];
    const t = (p[1] - W.y) / s[1]; if (t < 0) continue;
    const hx = p[0] - s[0] * t, hz = p[2] - s[2] * t;
    if (hx < W.x0 + 0.1 || hx > W.x1 - 0.08 || hz < W.z0 + 0.12 || hz > W.z1) continue;
    const v = B(p); pos.push(v.x, v.y, v.z); seed.push(Math.random() * 100);
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); dg.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
  const dust = new THREE.Points(dg, dustMat); dust.renderOrder = 6; dust.frustumCulled = false; scene.add(dust);
}
// fairy lights: real unlit physical glass bulbs live inside the Cycles HDR renders (zero floating white WebGL dots).
// This lightweight point layer adds ONLY the subtle warm tungsten glow & staggered electrical flicker when ON.
const bulbPosArr = (meta.bulbs || []).map((b) => B(b));
const bulbCount = bulbPosArr.length;
const bulbState = new Float32Array(bulbCount).fill(1);
const bulbSeed = new Float32Array(bulbCount);
const bulbDelay = new Float32Array(bulbCount);
const bulbPosBuf = new Float32Array(bulbCount * 3);
for (let i = 0; i < bulbCount; i++) {
  const v = bulbPosArr[i];
  bulbPosBuf[i * 3] = v.x; bulbPosBuf[i * 3 + 1] = v.y; bulbPosBuf[i * 3 + 2] = v.z + 0.012;
  bulbSeed[i] = (i * 37.3 + 11.7) % 100;
  bulbDelay[i] = Math.abs(Math.sin(i * 12.9898 + 4.1414)) * 0.34;
}
const bulbStateAttr = new THREE.BufferAttribute(bulbState, 1);
const glowGeo = new THREE.BufferGeometry();
glowGeo.setAttribute('position', new THREE.BufferAttribute(bulbPosBuf, 3));
glowGeo.setAttribute('seed', new THREE.BufferAttribute(bulbSeed, 1));
glowGeo.setAttribute('aLevel', bulbStateAttr);
const glowMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uDpr: { value: DPR }, uParty: { value: 0 } },
  vertexShader: `
    attribute float seed, aLevel; uniform float uTime, uDpr, uParty; varying float vA, vS, vL;
    void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vS = seed; vL = aLevel;
      float speed = mix(0.7 + fract(seed) * 1.4, 0.9 + fract(seed) * 0.6, uParty);
      vA = mix(0.72 + 0.28 * sin(uTime * speed + seed * 9.0), 0.88 + 0.12 * sin(uTime * speed + seed * 9.0), uParty);
      gl_PointSize = (12.0 + 5.0 * vL + 8.5 * uParty) * uDpr * (1.6 / -mv.z); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uParty, uTime; varying float vA, vS, vL; void main(){
      float lvl = max(vL, uParty * 0.95);
      if (lvl <= 0.002) discard;
      float d = length(gl_PointCoord - 0.5) * 2.0;
      if (d > 1.0) discard;
      float core = pow(max(0.0, 1.0 - d), 3.8) * (0.36 + 0.72 * uParty);
      float halo = pow(max(0.0, 1.0 - d), 2.0) * (0.22 + 0.44 * uParty);
      float a = (core + halo) * vA * lvl * (1.0 + uParty * 1.35);
      vec3 warm = mix(vec3(1.0, 0.38, 0.10), vec3(1.0, 0.66, 0.28), smoothstep(0.08, 0.85, lvl));
      vec3 pRaw = 0.5 + 0.5 * cos(6.2832 * (vS * 0.37 + uTime * 0.42 + vec3(0.0, 0.33, 0.67)));
      vec3 pVivid = pow(max(pRaw, vec3(0.0)), vec3(0.80));
      vec3 c = mix(warm, pVivid, uParty);
      // Slight bright filament center inside vivid party bulbs without blowing out posters.
      c = mix(c, vec3(1.0, 0.96, 0.92), uParty * pow(max(0.0, 1.0 - d), 6.0) * 0.50);
      gl_FragColor = vec4(c * a, a); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
const glowPts = new THREE.Points(glowGeo, glowMat); glowPts.renderOrder = 7; glowPts.frustumCulled = false; scene.add(glowPts);

// Subtle colored wall bounce visible ONLY during party mode (zero draw calls / zero effect in normal or OFF states).
const partyWallPos = new Float32Array(bulbCount * 3);
for (let i = 0; i < bulbCount; i++) {
  partyWallPos[i * 3] = bulbPosBuf[i * 3];
  partyWallPos[i * 3 + 1] = bulbPosBuf[i * 3 + 1];
  partyWallPos[i * 3 + 2] = bulbPosBuf[i * 3 + 2] - 0.020;
}
const partyWallGeo = new THREE.BufferGeometry();
partyWallGeo.setAttribute('position', new THREE.BufferAttribute(partyWallPos, 3));
partyWallGeo.setAttribute('seed', new THREE.BufferAttribute(bulbSeed, 1));
const partyWallMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uDpr: { value: DPR }, uParty: { value: 0 } },
  vertexShader: `
    attribute float seed; uniform float uDpr; varying float vS;
    void main(){ vS = seed; vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = 112.0 * uDpr * (1.6 / -mv.z); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uParty, uTime; varying float vS; void main(){
      if (uParty <= 0.002) discard;
      float d = length(gl_PointCoord - 0.5) * 2.0;
      if (d > 1.0) discard;
      float fall = pow(max(0.0, 1.0 - d), 2.8) * 0.24 * uParty;
      vec3 pRaw = 0.5 + 0.5 * cos(6.2832 * (vS * 0.37 + uTime * 0.42 + vec3(0.0, 0.33, 0.67)));
      vec3 pVivid = pow(max(pRaw, vec3(0.0)), vec3(0.80));
      gl_FragColor = vec4(pVivid * fall, fall); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
const partyWallPts = new THREE.Points(partyWallGeo, partyWallMat);
partyWallPts.renderOrder = 6; partyWallPts.frustumCulled = false; partyWallPts.visible = false; scene.add(partyWallPts);

// ---------------------------------------------------------------- shared 4-state Time-of-Day + animated cloth curtains
const TOD_ORDER = ['morning', 'afternoon', 'sunset', 'night'];
const TOD_META = {
  morning:   { label: 'Morning',   sunCol: [1.0, 0.88, 0.70], dustCol: [1.0, 0.92, 0.76], beam: 0.052, exposure: 0.5 },
  afternoon: { label: 'Afternoon', sunCol: [1.0, 0.95, 0.84], dustCol: [1.0, 0.96, 0.86], beam: 0.060, exposure: 0.5 },
  sunset:    { label: 'Sunset',    sunCol: [1.0, 0.72, 0.42], dustCol: [1.0, 0.80, 0.52], beam: 0.050, exposure: 0.5 },
  night:     { label: 'Night',     sunCol: [0.58, 0.72, 1.0], dustCol: [0.70, 0.80, 1.0], beam: 0.018, exposure: 0.5 },
};
const normTod = (v) => (v === 'day' ? 'afternoon' : (TOD_META[v] ? v : ''));
let curTod = initTodName;

// Invisible ray-hit boxes covering the window & curtain panels so clicks trigger the Blender-rendered cloth animation.
const curtainRayBox = new THREE.Box3(
  new THREE.Vector3(W.x0 - 0.04, W.z0 - 0.25, -(W.y + 0.06)),
  new THREE.Vector3(W.x1 + 0.28, W.z1 + 0.22, -(W.y - 0.24)),
);
const curtainBoxL = new THREE.Box3(
  new THREE.Vector3(W.x0 - 0.27, W.z0 - 0.25, -(W.y + 0.06)),
  new THREE.Vector3(W.x0 + 0.08, W.z1 + 0.22, -(W.y - 0.18)),
);

// ---------------------------------------------------------------- the push-in as a short pre-rendered film
// Moving between the two renders by re-projection always leaves thin seams where one thing passes in front of another.
// So the move itself is 48 real Blender frames along the same camera path, played as a film behind the live extras
// (screen, notes, fairy-light glow, dust), which stay in register because the page moves its camera along that path too.
const PATH = { frames: 48, fps: 24, t0: Math.tan(36 * Math.PI / 180), t1: Math.tan(meta.camB.fov * Math.PI / 360) };
const filmMat = new THREE.ShaderMaterial({
  uniforms: { tV: { value: null }, uScale: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `uniform vec2 uScale; varying vec2 vUv; void main(){ vUv = 0.5 + position.xy * uScale * 0.5; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
  fragmentShader: `uniform sampler2D tV; varying vec2 vUv;
    // video pixels arrive display-encoded; the rest of the scene is worked in linear light, so decode them here
    void main(){ vec3 c = texture2D(tV, clamp(vUv, 0.0, 1.0)).rgb; c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); gl_FragColor = vec4(c, 1.0); }`,
  depthTest: false, depthWrite: false,
});
const film = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), filmMat); film.frustumCulled = false; film.renderOrder = -10; film.visible = false; scene.add(film);
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });   // the room still hides what is behind it
const films = {};
function loadFilm() {
  if (films.in || params.has('nofilm')) return;
  for (const dir of ['in', 'out']) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto'; v.crossOrigin = 'anonymous';
    v.src = `/room/push-${dir}.mp4`; v.load();
    const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter;
    films[dir] = { v, tex, mt: 0, seen: false, lastMt: -1, lastProgressAt: 0 };
  }
}
function startFilm(dir, rate) {
  const f = films[dir];
  if (!f || f.v.readyState < 3 || f.v.error) return null;
  f.mt = 0; f.seen = false; f.lastMt = -1; f.lastProgressAt = performance.now();
  try { f.v.currentTime = 0; f.v.playbackRate = rate; } catch (_) { return null; }
  if (f.v.requestVideoFrameCallback) {
    const cb = (_, md) => { f.mt = md.mediaTime; f.seen = true; if (zoom && zoom.film === f) f.v.requestVideoFrameCallback(cb); };
    f.v.requestVideoFrameCallback(cb);
  }
  const p = f.v.play(); if (p && p.catch) p.catch(() => { f.failed = true; });
  return f;
}
function filmFrame(f) {   // which rendered frame is on screen right now
  if (!f.v.requestVideoFrameCallback) { f.mt = f.v.currentTime; f.seen = f.v.currentTime > 0; }
  return Math.max(0, Math.min(PATH.frames - 1, Math.round(f.mt * PATH.fps)));
}
function showFilm(f) {
  const on = !!f;
  if (film.visible === on) return;
  film.visible = on; if (on) filmMat.uniforms.tV.value = f.tex;
  for (const m of roomMeshes) m.material = on ? depthOnly : roomMat;
}

// ---------------------------------------------------------------- camera framing
const camPos0 = B(meta.camA.pos), camUp = B(meta.camA.up), fwdA = B(meta.camA.fwd).normalize();
const lookTarget = camPos0.clone().addScaledVector(fwdA, camPos0.distanceTo(screenCenter));
camera.up.copy(camUp);
function roomFov() {
  const aspect = innerWidth / innerHeight;
  return aspect >= 1 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(MAX_FOV) / 2) / aspect)) : MAX_FOV;
}
function fitFov() { camera.aspect = innerWidth / innerHeight; camera.fov = roomFov(); camera.updateProjectionMatrix(); }
fitFov(); camera.position.copy(camPos0); camera.lookAt(lookTarget);

// ---------------------------------------------------------------- post: restrained early-2000s bloom, soft vignette, fine film grain
const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR); composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.09, 0.50, 0.96);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finish = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 q = vUv - 0.5; c *= 1.0 - 0.46 * dot(q, q);
      c += (h(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.012;
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(finish);

// ---------------------------------------------------------------- handwriting on the sticky notes (blank in the render, so a note can greet a recruiter)
const noteTex = [];
function drawNote(i, text) {
  const n = noteTex[i]; if (!n) return;
  const c = n.canvas, x = c.getContext('2d'); x.clearRect(0, 0, 256, 256);
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  let size = 78, lines = [];
  for (; size >= 30; size -= 4) {
    x.font = `600 ${size}px Caveat, "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive`;
    lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > 216 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    if (lines.length * size * 0.92 <= 214 && lines.every((l) => x.measureText(l).width <= 224)) break;
  }
  x.fillStyle = 'rgba(38, 30, 26, 0.9)'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const lh = size * 0.92, y0 = 132 - (lines.length - 1) * lh / 2;
  lines.forEach((l, k) => x.fillText(l, 128, y0 + k * lh));
  n.tex.needsUpdate = true; kick();
}
for (const n of meta.notes || []) {
  const c = n.corners.map(B);                                   // TL, TR, BR, BL
  const nrm = new THREE.Vector3().subVectors(c[1], c[0]).cross(new THREE.Vector3().subVectors(c[3], c[0])).normalize();
  if (nrm.dot(B(meta.camA.pos).sub(c[0])) < 0) nrm.negate();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(c.flatMap((v) => { const p = v.clone().addScaledVector(nrm, 0.0016); return [p.x, p.y, p.z]; }), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); geo.setIndex([0, 3, 2, 0, 2, 1]);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  mesh.renderOrder = 3; scene.add(mesh);
  noteTex.push({ canvas, tex, text: n.text });
}
const writeNotes = () => noteTex.forEach((n, i) => drawNote(i, n.text));

// ---------------------------------------------------------------- things in the room you can click
const hint = document.getElementById('hint'), crt = document.getElementById('crt'), poster = document.getElementById('poster');
const tip = document.getElementById('tip'), toastEl = document.getElementById('toast');
const COARSE = matchMedia('(pointer: coarse)').matches;
if (COARSE) hint.textContent = 'Tap the computer to power on';
const PHONE = Math.min(innerWidth, innerHeight) < 620 || (COARSE && innerWidth < 900);
if (PHONE) document.body.classList.add('phone');
try { if (sessionStorage.getItem('kz.note') === '0') document.body.classList.add('note-off'); } catch (_) {}
document.getElementById('note-x').addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.add('note-off'); try { sessionStorage.setItem('kz.note', '0'); } catch (_) {} });

const ART = [
  { hot: 'poster_destress', src: 'poster-destress', t: 'It’s That Time of the Year', d: 'Original room artwork by Kshitiz Mittal · DkIT Students’ Union' },
  { hot: 'poster_ball', src: 'poster-ball', t: 'Enchanted Ball', d: 'Original room artwork by Kshitiz Mittal · ESN DkIT' },
  { hot: 'poster_reset', src: 'poster-reset', t: 'Reset in 60 seconds', d: 'Original room artwork by Kshitiz Mittal · DkIT Students’ Union' },
  { hot: 'drawing0', src: 'draw-2-breathe-in-a-box', t: 'Breathe in a box', d: 'Original room artwork by Kshitiz Mittal' },
  { hot: 'drawing1', src: 'draw-6-go-look-at-the-sky', t: 'Go look at the sky', d: 'Original room artwork by Kshitiz Mittal' },
  { hot: 'drawing2', src: 'draw-3-shake-it-out', t: 'Shake it out', d: 'Original room artwork by Kshitiz Mittal' },
  { hot: 'drawing3', src: 'draw-5-look-around', t: 'Look around', d: 'Original room artwork by Kshitiz Mittal' },
  { hot: 'drawing4', src: 'draw-8-do-it-together', t: 'Do it together', d: 'Original room artwork by Kshitiz Mittal' },
  { hot: 'mags', src: 'mag-2-everything-due', t: 'Everything due', d: 'Original room artwork by Kshitiz Mittal' },
  { src: 'mag-5-start-small', t: 'Start small', d: 'Original room artwork by Kshitiz Mittal' },
  { src: 'mag-6-not-alone', t: 'Not alone', d: 'Original room artwork by Kshitiz Mittal' },
];
// the radio plays in the room (it does not send you to the computer): clips of the playlist, out of the left speaker
const radio = createRadio({ say: (m) => toast(m) });
const ACT = {
  computer: { tip: COARSE ? 'Tap to power on' : 'Power on the computer', run: () => enter(false) },
  boombox: { tip: () => (radio.on ? 'Turn the radio off' : 'Turn the radio on'), run: () => { if (!radio.toggle()) toast('Radio off.'); setHover(null); } },
  lanyard: { tip: 'Student Council ID: see my résumé', run: () => enter(false, { id: 'resume' }) },
  note0: { tip: 'Get in touch', run: () => enter(false, { id: 'contact' }) },
  note1: { tip: 'call mum', run: () => toast('Done. She says hi.') },
  camera: { tip: 'See my projects', run: () => enter(false, { id: 'projects' }) },
  cube: { tip: 'Play a game', run: () => enter(false, { id: 'games' }) },
  lamp: { tip: 'Switch the lamp', run: () => toggleLamp() },
  fairy: { tip: () => (fairyOn ? 'Turn fairy lights off' : 'Turn fairy lights on'), run: () => toggleFairy() },
  curtain: { tip: () => { const nxt = TOD_ORDER[(TOD_ORDER.indexOf(curTod) + 1) % TOD_ORDER.length]; return `Close curtain · Switch to ${TOD_META[nxt].label}`; }, run: () => cycleTod() },
};
ART.forEach((a, i) => { if (a.hot) ACT[a.hot] = { tip: a.t, run: () => openArt(i) }; });
// easter eggs: small things around the room that answer back
function getCv() {
  const a = document.createElement('a'); a.href = '/data/Mageshwaran_T_Resume.pdf'; a.download = 'Mageshwaran_T_Resume.pdf'; a.target = '_blank'; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove(); seen('cv-download'); toast('Mageshwaran_T_Resume.pdf saved to your downloads.');
}
let bearPokes = 0;
Object.assign(ACT, {
  bear: { tip: 'Hello', run: () => toast(++bearPokes >= 5 ? 'Okay, okay. He likes you.' : 'He has sat through every debug session.') },
  trophy: { tip: 'Trophy', run: () => toast('Awarded for most browser tabs open at once.') },
  globe: { tip: 'Globe', run: () => toast('Ranipet, Tamil Nadu · SRM University AP.') },
  robot: { tip: 'Robot', run: () => { beep(); toast('BEEP. Portfolio compiled. Zero errors.'); } },
  alarm: { tip: 'What time is it?', run: () => toast(`It is ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Good moment to send an interview invite.`) },
  mug: { tip: 'Mug', run: () => toast('Empty. A deadline must be close.') },
  headphones: { tip: 'Put the headphones on', run: () => enter(false, { id: 'music', args: { shuffle: true } }) },
  plant: { tip: 'Plant', run: () => toast('Still alive. I tend repos the same way.') },
  succulent: { tip: 'Succulent', run: () => toast('Low maintenance. High output.') },
  switch: { tip: 'Light switch', run: () => party('Party mode. Eight seconds only, this is a workplace.') },
  toybox: { tip: 'Toy box', run: () => toast('Old toys, new tricks.') },
  backpack: { tip: 'Backpack', run: () => toast('Packed: laptop, charger, notebook, earbuds. Always the charger.') },
});
for (let i = 0; i < 4; i++) ACT['car' + i] = { tip: 'Toy car', run: () => { beep(140, 0.25, 'sawtooth'); toast('Vroom.'); } };
for (const [k, b] of Object.entries(meta.hot || {})) {
  if (!/^floppy\d/.test(k)) continue;
  ACT[k] = (b[0][0] + b[1][0]) / 2 < 0 ? { tip: 'GAMES disk', run: () => enter(false, { id: 'games' }) } : { tip: 'CV.DOC: take a copy', run: getCv };
}
const hotBoxes = [];
for (const [k, b] of Object.entries(meta.hot || {})) {
  if (!ACT[k]) continue;
  const box = new THREE.Box3(new THREE.Vector3(b[0][0], b[0][2], -b[1][1]), new THREE.Vector3(b[1][0], b[1][2], -b[0][1])).expandByScalar(0.012);
  const sz = box.getSize(new THREE.Vector3());
  hotBoxes.push({ k, box, vol: sz.x * sz.y * sz.z });
}
hotBoxes.sort((p, q) => p.vol - q.vol);
const mouse = new THREE.Vector2(0, 0), mouseS = new THREE.Vector2(0, 0), _pickNdc = new THREE.Vector2(), _swHit = new THREE.Vector3(), _curtHit = new THREE.Vector3(), _bulbTmp = new THREE.Vector3(), ray = new THREE.Raycaster();
const switchBox = hotBoxes.find((b) => b.k === 'switch');
function pickFairyBulb(maxDist) {
  let best = Infinity;
  for (let i = 0; i < bulbCount; i++) {
    _bulbTmp.set(bulbPosBuf[i * 3], bulbPosBuf[i * 3 + 1], bulbPosBuf[i * 3 + 2]);
    if (_bulbTmp.distanceTo(camera.position) > maxDist + 0.08) continue;
    const d = ray.ray.distanceToPoint(_bulbTmp);
    if (d < best) best = d;
  }
  return best < 0.036;
}
function pick(cx, cy) {
  _pickNdc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight * 2 - 1));
  ray.setFromCamera(_pickNdc, camera);
  const hit = ray.intersectObjects(pickables, false)[0];
  const maxD = hit ? hit.distance : Infinity;
  if (hit && hit.object === screenMesh) return 'computer';
  if (pickFairyBulb(maxD)) return 'fairy';
  if (hit) {
    const h = hotBoxes.find((b) => b.box.containsPoint(hit.point));
    if (h) return h.k;
  }
  // Check curtain & window opening even if ray passed through window glass / empty sky.
  if (switchBox && ray.ray.intersectBox(switchBox.box, _swHit) && _swHit.distanceTo(camera.position) >= maxD - 0.05) return 'switch';
  if ((ray.ray.intersectBox(curtainRayBox, _curtHit) || ray.ray.intersectBox(curtainBoxL, _curtHit)) && (!hit || _curtHit.distanceTo(camera.position) <= maxD + 0.14)) return 'curtain';
  return null;
}
// hovering something you can click changes the pointer and shows a label; the room itself is left alone (lighting the
// object up put a bright box around it that no real lamp would cast)
let hover = null, pendingMove = null, lastPickAt = 0;
const tipOf = (k) => { const t = ACT[k].tip; return typeof t === 'function' ? t() : t; };
function setHover(k, x, y) {
  if (k !== hover) {
    hover = k;
    document.body.style.cursor = k ? 'pointer' : 'default';
    tip.textContent = k ? tipOf(k) : ''; tip.classList.toggle('on', !!k && !COARSE);
  }
  if (k) {
    const w = tip.offsetWidth || 160;
    tip.style.left = Math.max(12, Math.min(innerWidth - w - 12, x + 16)) + 'px';
    tip.style.top = Math.max(12, Math.min(innerHeight - 36, y + 18)) + 'px';
  }
}
let toastT = 0;
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2600); }

// how many of the room's secrets this visitor has found (kept on their device only)
const eggsEl = document.getElementById('eggs');
let eggs = new Set();
try { eggs = new Set(JSON.parse(localStorage.getItem('kz.eggs') || '[]')); } catch (_) {}
const EGG_KEYS = () => [...new Set(hotBoxes.map((b) => b.k.replace(/\d+$/, '')).filter((k) => k !== 'computer')), 'konami', 'hire', 'screensaver'];
function showEggs() {
  const all = EGG_KEYS(), n = all.filter((k) => eggs.has(k)).length;
  if (n) {
    eggsEl.textContent = n === totalEggs(all) ? `★ Secrets found: ${n} / ${all.length}` : `Secrets found: ${n} / ${all.length}`;
    eggsEl.classList.add('on');
  }
  return [n, all.length];
}
const totalEggs = (all) => all.length;
function roomAudioVol() {
  try {
    const s = JSON.parse(localStorage.getItem('kz.volume') || 'null');
    if (s && typeof s.v === 'number') return s.m ? 0 : Math.min(1, Math.max(0, s.v));
  } catch (_) {}
  return 0.7;
}
function beep(freq = 880, dur = 0.12, type = 'square') {
  const vol = roomAudioVol();
  if (vol <= 0) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; click.ctx = click.ctx || new AC();
    const c = click.ctx, o = c.createOscillator(), gn = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, c.currentTime); o.frequency.exponentialRampToValueAtTime(freq * 1.5, c.currentTime + dur);
    gn.gain.setValueAtTime(0.04 * vol, c.currentTime); gn.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(gn).connect(c.destination); o.start(); o.stop(c.currentTime + dur + 0.02);
  } catch (_) {}
}
let partyT = 0, partyTarget = 0, partyCur = 0;
function party(msg, durMs = 8000) {
  partyTarget = 1;
  clearTimeout(partyT);
  if (durMs > 0) partyT = setTimeout(() => { partyTarget = 0; kick(); }, durMs);
  if (msg) toast(msg);
  kick();
}

// ---------------------------------------------------------------- interactive fairy lights (nonuniform flicker, preserved glass bulbs)
let fairyOn = true, fairyTarget = 1, fairyStartT = -10, fairyAnim = 'idle', fairyLevel = 1;
try { const saved = localStorage.getItem('kz.fairy'); if (saved === '0') { fairyOn = false; fairyTarget = 0; fairyLevel = 0; roomMat.uniforms.uFairy.value = 0; bulbState.fill(0); bulbStateAttr.needsUpdate = true; } } catch (_) {}
function toggleFairy(force) {
  const next = typeof force === 'boolean' ? force : !fairyOn;
  if (next === fairyOn && fairyAnim === 'idle') return;
  fairyOn = next;
  fairyTarget = next ? 1 : 0;
  fairyAnim = next ? 'on' : 'off';
  fairyStartT = performance.now() / 1000;
  try { localStorage.setItem('kz.fairy', next ? '1' : '0'); } catch (_) {}
  click();
  setHover(null);
  toast(next ? 'Fairy lights on.' : 'Fairy lights off.');
  kick();
}
function updateFairy(nowSec, dt) {
  if (fairyAnim === 'idle') {
    const tgt = fairyOn ? 1 : 0;
    if (Math.abs(fairyLevel - tgt) > 0.002) { fairyLevel += (tgt - fairyLevel) * Math.min(1, dt * 8); roomMat.uniforms.uFairy.value = fairyLevel; }
    return;
  }
  const elapsed = Math.max(0, nowSec - fairyStartT);
  const dur = REDUCED ? 0.45 : (fairyAnim === 'on' ? 1.15 : 0.62);
  let sum = 0, dirty = false;
  for (let i = 0; i < bulbCount; i++) {
    let v;
    if (REDUCED) {
      const k = Math.min(1, elapsed / dur), e = k * k * (3 - 2 * k);
      v = fairyAnim === 'on' ? e : (1 - e);
    } else if (fairyAnim === 'on') {
      const le = elapsed - bulbDelay[i];
      if (le <= 0) v = 0;
      else if (le < 0.78) {
        const u = le / 0.78;
        const dip1 = 1 - 0.52 * Math.exp(-Math.pow((u - 0.22) * 11, 2));
        const dip2 = 1 - 0.28 * Math.exp(-Math.pow((u - 0.52) * 10, 2));
        v = Math.min(1, Math.pow(u, 0.75) * dip1 * dip2);
      } else v = 1;
    } else {
      const le = elapsed - bulbDelay[i] * 0.45;
      if (le <= 0) v = 1;
      else if (le < 0.44) {
        const u = le / 0.44;
        const bump = 0.16 * Math.exp(-Math.pow((u - 0.22) * 11, 2));
        v = Math.max(0, Math.min(1, Math.pow(1 - u, 1.8) + bump));
      } else v = 0;
    }
    if (Math.abs(bulbState[i] - v) > 0.004) { bulbState[i] = v; dirty = true; }
    sum += v;
  }
  if (dirty) bulbStateAttr.needsUpdate = true;
  fairyLevel = bulbCount ? sum / bulbCount : fairyTarget;
  roomMat.uniforms.uFairy.value = fairyLevel;
  if (elapsed >= dur + 0.05) {
    const fin = fairyOn ? 1 : 0;
    bulbState.fill(fin); bulbStateAttr.needsUpdate = true;
    fairyLevel = fin; roomMat.uniforms.uFairy.value = fin;
    fairyAnim = 'idle';
  }
}

// ---------------------------------------------------------------- HDR linear light-group loader (lazy per-TOD + LRU cache)
let hdrActive = false, hdrManifest = null, hdrExt = 'jpg', hdrUseRatio = false, hdrRgbaAtlas = false;
let hdrSharedReady = false, hdrAtlasMeta = null, hdrAtlasSharedReady = false;
const hdrPassCache = new Map();
const todLru = [];
const MAX_CACHED_TODS = 3;
const atlasKey = (name) => (hdrRgbaAtlas ? `curtain_rgba_${name}` : `curtain_atlas_${name}`);
const closedKey = (name) => (hdrUseRatio ? `envA_ratio_${name}` : `envA_closed_${name}`);
function loadHdrPass(key) {
  if (hdrPassCache.has(key)) return Promise.resolve(hdrPassCache.get(key));
  const isAtlas = key.startsWith('curtain_rgba_') || key.startsWith('curtain_atlas_');
  const isRatio = key.startsWith('envA_ratio_');
  const ext = (key.startsWith('curtain_rgba_') || isRatio) ? 'webp' : (key.startsWith('curtain_atlas_') ? 'jpg' : hdrExt);
  return loadTex(`/room/env/${key}.${ext}${envQ}`, { atlas: isAtlas, linear: isRatio, warm: true }).then((t) => { hdrPassCache.set(key, t); return t; });
}
function touchTodLru(name) {
  const i = todLru.indexOf(name);
  if (i >= 0) todLru.splice(i, 1);
  todLru.push(name);
  while (todLru.length > MAX_CACHED_TODS) {
    const idx = todLru.findIndex((t) => t !== curTod && t !== queuedTod);
    if (idx < 0) break;
    const [evict] = todLru.splice(idx, 1);
    for (const prefix of ['envA_open_', hdrUseRatio ? 'envA_ratio_' : 'envA_closed_', 'envB_open_', hdrRgbaAtlas ? 'curtain_rgba_' : 'curtain_atlas_']) {
      const k = prefix + evict;
      const t = hdrPassCache.get(k);
      if (t) { t.dispose(); hdrPassCache.delete(k); }
    }
  }
}
function ensureHdrTod(name, includeB = true) {
  if (!hdrManifest) return Promise.resolve(false);
  const jobs = [loadHdrPass(`envA_open_${name}`), loadHdrPass(closedKey(name))];
  if (includeB) jobs.push(loadHdrPass(`envB_open_${name}`));
  if (hdrAtlasMeta) jobs.push(loadHdrPass(atlasKey(name)).catch(() => null));
  return Promise.all(jobs).then(([aO, aC, bO]) => { touchTodLru(name); return { aO, aC, bO }; });
}
function hasAtlasFor(name) {
  return !!(hdrAtlasMeta && hdrAtlasSharedReady && hdrPassCache.has(atlasKey(name)));
}
function bindHdrTod(name) {
  const aO = hdrPassCache.get(`envA_open_${name}`), aC = hdrPassCache.get(closedKey(name)), bO = hdrPassCache.get(`envB_open_${name}`);
  if (!aO || !aC || !hdrPassCache.has('deltaA_lamp')) return false;
  roomMat.uniforms.tA.value = aO; roomMat.uniforms.tAClosed.value = aC;
  const cat = hdrPassCache.get(atlasKey(name));
  if (cat && hdrAtlasSharedReady) {
    roomMat.uniforms.tCEnv.value = cat;
    roomMat.uniforms.uHasAtlas.value = 1;
  } else {
    roomMat.uniforms.uHasAtlas.value = 0;
  }
  if (bO && hdrSharedReady) { roomMat.uniforms.tB.value = bO; roomMat.uniforms.uHasB.value = 1; }
  roomMat.uniforms.uHdr.value = 1; hdrActive = true; touchTodLru(name);
  return true;
}
function preloadNextTod() {
  if (!hdrActive) return;
  const nxt = TOD_ORDER[(TOD_ORDER.indexOf(curTod) + 1) % TOD_ORDER.length];
  ensureHdrTod(nxt, true).catch(() => {});
  ensureDeskTod(nxt).catch(() => {});
}
function ensureCurtainShared() {
  if (!hdrAtlasMeta || hdrAtlasSharedReady) return Promise.resolve(hdrAtlasSharedReady);
  return Promise.all([
    loadHdrPass(atlasKey('lamp')),
    loadHdrPass(atlasKey('fairy')),
    loadHdrPass(atlasKey(curTod)),
  ]).then(([cl, cf, ce]) => {
    roomMat.uniforms.tCLamp.value = cl; roomMat.uniforms.tCFairy.value = cf;
    roomMat.uniforms.uCCrop.value.set(...hdrAtlasMeta.crop);
    roomMat.uniforms.uCGrid.value.set(hdrAtlasMeta.cols, hdrAtlasMeta.rows, hdrAtlasMeta.frames);
    if (hdrRgbaAtlas) {
      roomMat.uniforms.uCPad.value.set(hdrAtlasMeta.frameW, hdrAtlasMeta.frameH, hdrAtlasMeta.pad || 0, 0);
      roomMat.uniforms.uCurtainRgba.value = 1;
      if (Array.isArray(hdrAtlasMeta.edges) && hdrAtlasMeta.edges.length === hdrAtlasMeta.frames) {
        const arr = roomMat.uniforms.uCEdge.value;
        for (let i = 0; i < Math.min(16, hdrAtlasMeta.edges.length); i++) arr[i].set(...hdrAtlasMeta.edges[i]);
        roomMat.uniforms.uHasCEdge.value = 1;
      } else {
        roomMat.uniforms.uHasCEdge.value = 0;
      }
    } else {
      roomMat.uniforms.uCurtainRgba.value = 0;
      roomMat.uniforms.uHasCEdge.value = 0;
    }
    hdrAtlasSharedReady = true;
    const cNow = hdrPassCache.get(atlasKey(curTod)) || ce;
    if (cNow) { roomMat.uniforms.tCEnv.value = cNow; roomMat.uniforms.uHasAtlas.value = 1; }
    kick();
    return true;
  }).catch(() => false);
}
function startLegacyFallbacks() {
  loadTex('/room/projB.jpg').then((t) => { if (!hdrActive) { roomMat.uniforms.tB.value = t; roomMat.uniforms.uHasB.value = 1; kick(); } }).catch(() => {});
  setTimeout(() => { if (!hdrActive) loadOff(); }, 4000);
  setTimeout(() => { if (!hdrActive) loadFilm(); }, 1800);
}
function initHdrPipeline() {
  if (!bootHdrData) { startLegacyFallbacks(); return; }
  const { manifest, aO, aC, la, fa, lac, fac, useRatio, ext } = bootHdrData;
  hdrManifest = manifest;
  hdrExt = ext || 'jpg';
  hdrUseRatio = !!useRatio;
  hdrRgbaAtlas = !!(manifest.curtainRgba && manifest.curtainRgba.atlases);
  hdrAtlasMeta = hdrRgbaAtlas ? manifest.curtainRgba : (manifest.curtain && manifest.curtain.atlases ? manifest.curtain : null);
  hdrPassCache.set(`envA_open_${curTod}`, aO);
  hdrPassCache.set(closedKey(curTod), aC);
  hdrPassCache.set('deltaA_lamp', la);
  hdrPassCache.set('deltaA_fairy', fa);
  hdrPassCache.set('deltaA_lamp_closed', lac);
  hdrPassCache.set('deltaA_fairy_closed', fac);
  roomMat.uniforms.tA.value = aO; roomMat.uniforms.tAClosed.value = aC;
  roomMat.uniforms.tALamp.value = la; roomMat.uniforms.tAFairy.value = fa;
  roomMat.uniforms.tALampClosed.value = lac; roomMat.uniforms.tAFairyClosed.value = fac;
  roomMat.uniforms.uHasRatio.value = hdrUseRatio ? 1 : 0;
  roomMat.uniforms.uRatioScale.value = (manifest.curtainRgba && manifest.curtainRgba.ratioScale) || 1.05;
  roomMat.uniforms.uCurtainRgba.value = hdrRgbaAtlas ? 1 : 0;
  roomMat.uniforms.uKenc.value = manifest.kEnc || 0.55;
  roomMat.uniforms.uMaxY.value = manifest.maxY || 0.985;
  roomMat.uniforms.uExposure.value = manifest.exposure ?? 0.5;
  roomMat.uniforms.uHdr.value = 1; hdrActive = true; touchTodLru(curTod);
  // Load CamB close-up passes right after boot so zero legacy projB/MP4 bytes are ever fetched.
  Promise.all([loadHdrPass('deltaB_lamp'), loadHdrPass('deltaB_fairy'), loadHdrPass(`envB_open_${curTod}`)])
    .then(([lb, fb, bO]) => {
      roomMat.uniforms.tBLamp.value = lb; roomMat.uniforms.tBFairy.value = fb;
      hdrSharedReady = true;
      const bCur = hdrPassCache.get(`envB_open_${curTod}`) || (curTod === initTodName ? bO : null);
      if (bCur) { roomMat.uniforms.tB.value = bCur; roomMat.uniforms.uHasB.value = 1; }
      else ensureHdrTod(curTod, true).then(() => { if (hdrActive) { bindHdrTod(curTod); kick(); } }).catch(() => {});
      kick();
      if (hdrAtlasMeta) setTimeout(() => { ensureCurtainShared().then(() => setTimeout(preloadNextTod, 1600)); }, 500);
      else setTimeout(preloadNextTod, 2500);
    }).catch(() => {});
}

// ---------------------------------------------------------------- curtain & Time-of-Day cycle state machine (true Cycles cloth atlas)
let curtainState = 'idle', curtainT0 = 0, curtainClose = 0, curtainSwap = 0, curtainFrame = -1, queuedTod = null, curtainPinnedClosed = false;
function applyTodVisuals(name, { syncDesktop = true, remember = true, instantDesk = false } = {}) {
  const norm = normTod(name);
  if (!norm) return;
  curTod = norm;
  const m = TOD_META[norm];
  beamMat.uniforms.uColor.value.setRGB(...m.sunCol);
  dustMat.uniforms.uColor.value.setRGB(...m.dustCol);
  roomMat.uniforms.uExposure.value = hdrManifest ? (hdrManifest.exposure ?? 0.5) : m.exposure;
  if (hdrActive) {
    if (!bindHdrTod(norm)) ensureHdrTod(norm, true).then(() => { if (curTod === norm) { bindHdrTod(norm); kick(); } }).catch(() => {});
  }
  startDeskFade(norm, (instantDesk || SHOT || REDUCED) ? 0 : 1050);
  if (remember) { try { localStorage.setItem('kz.tod', norm); } catch (_) {} }
  if (syncDesktop) tellParentRoom({ kz: 'tod', tod: norm, instant: false });
}
applyTodVisuals(curTod, { syncDesktop: false, remember: false, instantDesk: true });
ensureDeskTod(curTod).catch(() => {});

const curNorm = normTod;
// Ensure setTodWithCurtain / cycleTod also resume cleanly from 'pinned' test state.
function setTodWithCurtain(targetTod) {
  const norm = curNorm(targetTod);
  if (!norm) return;
  ensureDeskTod(norm).catch(() => {});
  if (hdrActive) { ensureCurtainShared().catch(() => {}); ensureHdrTod(norm, true).catch(() => {}); }
  if (curtainState === 'idle' || curtainState === 'pinned') {
    if (norm === curTod) return;
    curtainPinnedClosed = false;
    queuedTod = norm; curtainState = 'closing'; curtainT0 = performance.now();
    click(); kick();
  } else {
    queuedTod = norm;
  }
}
function cycleTod() {
  const base = queuedTod || curTod;
  setTodWithCurtain(TOD_ORDER[(TOD_ORDER.indexOf(base) + 1) % TOD_ORDER.length]);
}
function updateCurtain(nowMs) {
  const m = TOD_META[curTod], baseBeam = m.beam;
  const maxFi = hdrAtlasMeta ? (hdrAtlasMeta.frames - 1) : 15;
  if (curtainState === 'pinned') return;
  if (curtainState === 'idle') {
    const pinned = curtainPinnedClosed ? 1 : 0;
    curtainClose = pinned; curtainSwap = 0;
    curtainFrame = pinned && hasAtlasFor(curTod) ? maxFi : -1;
    roomMat.uniforms.uCFrame.value = curtainFrame;
    roomMat.uniforms.uCSwap.value = 0;
    beamMat.uniforms.uStrength.value = pinned ? 0 : Number(params.get('beam') || baseBeam);
    dustMat.uniforms.uOpacity.value = pinned ? 0.15 : 1;
    roomMat.uniforms.uClosed.value = pinned;
    return;
  }
  const el = (nowMs - curtainT0) / 1000;
  const closeDur = REDUCED ? 0.35 : 1.32, swapDur = REDUCED ? 0.18 : 0.34, openDur = REDUCED ? 0.35 : 1.32, settleDur = REDUCED ? 0 : 0.28;
  if (curtainState === 'closing') {
    const k = Math.min(1, el / closeDur);
    // Continuous Blender Cycles cloth travel with baked leading-edge lead & lower-hem inertia.
    const e = k * k * (3 - 2 * k);
    curtainClose = e; curtainSwap = 0;
    curtainFrame = hasAtlasFor(curTod) ? k * maxFi : -1;
    roomMat.uniforms.uCFrame.value = curtainFrame;
    roomMat.uniforms.uCSwap.value = 0;
    const lightClosed = 1 - Math.pow(Math.max(0, 1 - e), 1.35);
    roomMat.uniforms.uClosed.value = lightClosed;
    beamMat.uniforms.uStrength.value = baseBeam * (1 - lightClosed);
    dustMat.uniforms.uOpacity.value = 1 - lightClosed * 0.85;
    if (k >= 1) { curtainState = 'switching'; curtainT0 = nowMs; }
  } else if (curtainState === 'switching') {
    const target = queuedTod || TOD_ORDER[(TOD_ORDER.indexOf(curTod) + 1) % TOD_ORDER.length];
    const ready = !hdrActive || (hdrPassCache.has(`envA_open_${target}`) && hdrPassCache.has(closedKey(target)) && (!hdrAtlasMeta || hasAtlasFor(target)));
    curtainClose = 1;
    const settleC = REDUCED ? 0 : Math.abs(Math.exp(-el * 7.5) * Math.sin(el * 15.0)) * 0.45;
    curtainFrame = hasAtlasFor(curTod) ? (maxFi - settleC) : -1;
    roomMat.uniforms.uCFrame.value = curtainFrame;
    roomMat.uniforms.uClosed.value = 1;
    beamMat.uniforms.uStrength.value = 0; dustMat.uniforms.uOpacity.value = 0.15;
    if (ready) {
      if (deskToTod !== target) startDeskFade(target, REDUCED ? 0 : 1350);
      if (hdrActive) {
        if (hdrUseRatio) roomMat.uniforms.tB.value = hdrPassCache.get(`envA_open_${target}`);
        else roomMat.uniforms.tA.value = hdrPassCache.get(`envA_closed_${target}`);
        if (hasAtlasFor(target)) roomMat.uniforms.tCEnvTo.value = hdrPassCache.get(atlasKey(target));
      }
      const sk = Math.min(1, el / swapDur);
      curtainSwap = sk * sk * (3 - 2 * sk);
      roomMat.uniforms.uCSwap.value = curtainSwap;
      if (sk >= 1) {
        queuedTod = null; curtainSwap = 0; roomMat.uniforms.uCSwap.value = 0;
        applyTodVisuals(target); toast(`${TOD_META[target].label}`);
        curtainState = 'opening'; curtainT0 = nowMs;
        setTimeout(preloadNextTod, 1600);
      }
    } else if (el >= 3.5) {
      queuedTod = null; curtainSwap = 0; roomMat.uniforms.uCSwap.value = 0;
      applyTodVisuals(target); toast(`${TOD_META[target].label}`);
      curtainState = 'opening'; curtainT0 = nowMs;
    }
  } else if (curtainState === 'opening') {
    const k = Math.min(1, el / openDur);
    const e = k * k * (3 - 2 * k);
    curtainClose = 1 - e; curtainSwap = 0;
    curtainFrame = hasAtlasFor(curTod) ? (1 - k) * maxFi : -1;
    roomMat.uniforms.uCFrame.value = curtainFrame;
    roomMat.uniforms.uCSwap.value = 0;
    const lightClosed = 1 - Math.pow(Math.max(0, e), 1.35);
    roomMat.uniforms.uClosed.value = lightClosed;
    beamMat.uniforms.uStrength.value = baseBeam * (1 - lightClosed);
    dustMat.uniforms.uOpacity.value = 0.15 + 0.85 * (1 - lightClosed);
    if (k >= 1) {
      if (queuedTod && queuedTod !== curTod) { curtainState = 'closing'; curtainT0 = nowMs; }
      else if (settleDur > 0 && hasAtlasFor(curTod)) { curtainState = 'settling'; curtainT0 = nowMs; }
      else { queuedTod = null; curtainState = 'idle'; curtainFrame = -1; roomMat.uniforms.uCFrame.value = -1; }
    }
  } else if (curtainState === 'settling') {
    const sk = Math.min(1, el / settleDur);
    const damp = Math.abs(Math.exp(-el * 7.5) * Math.sin(el * 15.0)) * 0.55;
    curtainClose = 0; curtainSwap = 0;
    curtainFrame = hasAtlasFor(curTod) ? damp : -1;
    roomMat.uniforms.uCFrame.value = curtainFrame;
    roomMat.uniforms.uCSwap.value = 0;
    roomMat.uniforms.uClosed.value = 0;
    beamMat.uniforms.uStrength.value = baseBeam; dustMat.uniforms.uOpacity.value = 1;
    if (sk >= 1) { queuedTod = null; curtainState = 'idle'; curtainFrame = -1; roomMat.uniforms.uCFrame.value = -1; }
  }
}

// lamp switch: the same seat render with the lamp off, loaded on first use
let lampTarget = 1, lampCur = 1, offReq = null;
function loadOff() { return offReq || (offReq = loadTex('/room/projA_off.jpg').then((t) => { roomMat.uniforms.tALamp.value = t; roomMat.uniforms.uHasOff.value = 1; }).catch(() => { offReq = null; })); }
function found(k) {
  k = k.replace(/\d+$/, '');
  if (k === 'computer' || k === 'fairy' || k === 'curtain' || eggs.has(k)) return;
  eggs.add(k); try { localStorage.setItem('kz.eggs', JSON.stringify([...eggs])); } catch (_) {}
  const [n, total] = showEggs();
  if (n === total) setTimeout(() => toast('Every secret found. You have an eye for detail. So do I.'), 2800);
}
function click() {
  const vol = roomAudioVol();
  if (vol <= 0) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; click.ctx = click.ctx || new AC();
    const c = click.ctx, o = c.createOscillator(), gn = c.createGain();
    o.type = 'square'; o.frequency.value = 1900; gn.gain.setValueAtTime(0.05 * vol, c.currentTime); gn.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.035);
    o.connect(gn).connect(c.destination); o.start(); o.stop(c.currentTime + 0.04);
  } catch (_) {}
}
function toggleLamp() {
  click();
  if (hdrActive) { lampTarget = lampTarget > 0.5 ? 0 : 1; toast(lampTarget > 0.5 ? 'Desk lamp on.' : 'Desk lamp off.'); kick(); return; }
  loadOff().then(() => { if (roomMat.uniforms.uHasOff.value) { lampTarget = lampTarget > 0.5 ? 0 : 1; kick(); } });
}

// ---------------------------------------------------------------- modal focus trap helper
function trapModalFocus(modal, e) {
  if (e.key !== 'Tab') return;
  const focusables = [...modal.querySelectorAll('a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter((n) => n.offsetParent !== null);
  if (!focusables.length) return;
  const i = focusables.indexOf(document.activeElement);
  if (e.shiftKey && (i <= 0)) { e.preventDefault(); focusables[focusables.length - 1].focus(); }
  else if (!e.shiftKey && (i === focusables.length - 1 || i < 0)) { e.preventDefault(); focusables[0].focus(); }
}

// ---------------------------------------------------------------- lightbox: the work on the wall, up close
const lb = document.getElementById('lb'), lbImg = document.getElementById('lb-img'), lbT = document.getElementById('lb-t'), lbD = document.getElementById('lb-d');
let artIdx = -1, lbPrevFocus = null;
function openArt(i) {
  if (!lb.classList.contains('on')) lbPrevFocus = document.activeElement;
  artIdx = (i + ART.length) % ART.length; const a = ART[artIdx];
  lbImg.src = `/room/art/${a.src}.webp`; lbImg.alt = a.t; lbT.textContent = a.t; lbD.textContent = a.d;
  lb.classList.add('on'); setHover(null); seen('lightbox');
  requestAnimationFrame(() => document.getElementById('lb-x').focus({ preventScroll: true }));
}
function closeArt() { lb.classList.remove('on'); artIdx = -1; try { lbPrevFocus && lbPrevFocus.focus && lbPrevFocus.focus({ preventScroll: true }); } catch (_) {} lbPrevFocus = null; }
document.getElementById('lb-prev').addEventListener('click', (e) => { e.stopPropagation(); openArt(artIdx - 1); });
document.getElementById('lb-next').addEventListener('click', (e) => { e.stopPropagation(); openArt(artIdx + 1); });
document.getElementById('lb-x').addEventListener('click', (e) => { e.stopPropagation(); closeArt(); });
document.getElementById('lb-more').addEventListener('click', (e) => { e.stopPropagation(); closeArt(); enter(false, { id: 'projects' }); });
lb.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === lb) closeArt(); });
lb.addEventListener('keydown', (e) => trapModalFocus(lb, e));

// ---------------------------------------------------------------- fast lane: résumé, prioritized work, skills and contact without booting anything
const lane = document.getElementById('lane');
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const PRIORITY_IDS = ['routeiq', 'dsa-ai-coach', 'atlas', 'healthcare-rag', 'antarctic'];
const SKILL_CHIPS = ['Python', 'TypeScript', 'React', 'Next.js', 'FastAPI', 'PostgreSQL', 'PostGIS', 'Redis', 'Celery', 'PyTorch', 'RAG', 'FAISS', 'Qdrant', 'OR-Tools', 'Docker'];
let laneBuilt = false, lanePrevFocus = null;
async function openLane() {
  usedFast = true; seen('fastlane');
  if (!lane.classList.contains('on')) lanePrevFocus = document.activeElement;
  lane.classList.add('on'); setHover(null);
  requestAnimationFrame(() => document.getElementById('lane-x').focus({ preventScroll: true }));
  if (laneBuilt) return; laneBuilt = true;
  const site = await siteP, st = site.settings || {}, body = document.getElementById('lane-body');
  body.textContent = '';
  body.append(el('h1', null, st.displayName || 'Mageshwaran T'), el('p', 'role', st.role || ''), el('p', 'about', st.about || ''));
  const row = el('div', 'row');
  const cvHref = safeUrl(st.resumePdfUrl, true) || '/data/Mageshwaran_T_Resume.pdf';
  const cv = el('a', 'go primary', 'Download CV (PDF)'); cv.href = cvHref; cv.download = 'Mageshwaran_T_Resume.pdf'; cv.target = '_blank'; cv.rel = 'noopener';
  cv.addEventListener('click', () => seen('cv-download'));
  row.append(cv);
  if (st.contactEmail) { const m = el('a', 'go', 'Email me'); m.href = 'mailto:' + st.contactEmail; row.append(m); }
  const liHref = safeUrl(st.linkedin);
  if (liHref) { const l = el('a', 'go', 'LinkedIn'); l.href = liHref; l.target = '_blank'; l.rel = 'noopener'; row.append(l); }
  const ghHref = safeUrl(st.github);
  if (ghHref) { const gh = el('a', 'go', 'GitHub'); gh.href = ghHref; gh.target = '_blank'; gh.rel = 'noopener'; row.append(gh); }
  const lcHref = safeUrl(st.leetcode);
  if (lcHref) { const lc = el('a', 'go', 'LeetCode'); lc.href = lcHref; lc.target = '_blank'; lc.rel = 'noopener'; row.append(lc); }
  const skills = el('div', 'skills');
  for (const s of SKILL_CHIPS) skills.append(el('span', 'chip', s));
  body.append(row, el('h2', null, 'Technical skills'), skills, el('h2', null, 'Top engineering projects'));
  const list = el('div', 'cards');
  const visible = (site.projects || []).filter((p) => p.visible !== false);
  const rank = (p) => { const idx = PRIORITY_IDS.indexOf(p.id); return idx < 0 ? 99 : idx; };
  const top = visible.slice().sort((a, b) => rank(a) - rank(b)).slice(0, 5);
  for (const p of top) {
    const c = el('button', 'card'); c.type = 'button';
    const cov = safeUrl(p.cover, true);
    if (cov) { const im = el('img', 'pic'); im.src = cov; im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; im.addEventListener('error', () => im.remove(), { once: true }); c.append(im); }
    c.append(el('span', 'cat', [p.category, p.year].filter(Boolean).join(' · ')), el('strong', null, p.title), el('span', 'desc', p.description || ''), el('span', 'open', 'Open dossier ›'));
    c.addEventListener('click', (e) => { e.stopPropagation(); closeLane(); enter(true, { id: 'project:' + p.id }); });
    list.append(c);
  }
  body.append(list);
  const all = el('button', 'go wide', 'See all 9 projects & interactive desktop ›'); all.type = 'button';
  all.addEventListener('click', (e) => { e.stopPropagation(); closeLane(); enter(true); });
  body.append(all);
}
function closeLane() { lane.classList.remove('on'); try { lanePrevFocus && lanePrevFocus.focus && lanePrevFocus.focus({ preventScroll: true }); } catch (_) {} lanePrevFocus = null; }
document.getElementById('fast').addEventListener('click', (e) => { e.stopPropagation(); if (zoomed) leave(); openLane(); });
document.getElementById('lane-x').addEventListener('click', (e) => { e.stopPropagation(); closeLane(); });
lane.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === lane) closeLane(); });
lane.addEventListener('keydown', (e) => trapModalFocus(lane, e));

// ---------------------------------------------------------------- the computer: push in, park on the glass, live site takes over
let zoom = null, zoomed = false, iframe = null, siteReady = false, queued = null, revealAt = 0;
const SITE_URL = params.get('site') || '/';
const UP = new THREE.Vector3(0, 1, 0);
const D2R = Math.PI / 180;
function parkPose() {   // stand exactly where the close-up was rendered (so the picture is that render, untouched) and zoom the lens until the glass fills ~84% of the height
  const pos = B(meta.camB.pos), d = pos.distanceTo(screenCenter), sw = meta.screen.w;
  const small = Math.min(innerWidth, innerHeight) < 620;      // phones: let the glass fill as much of the display as it can
  const th = Math.max((screenH / (small ? 0.94 : 0.84)) / 2 / d, (sw / (small ? 0.985 : 0.92)) / 2 / (d * camera.aspect));
  return { pos, look: screenCenter.clone(), fov: 2 * Math.atan(th) / D2R };
}
function setFov(f) { camera.fov = f; camera.updateProjectionMatrix(); }
function placeCrt() {
  const hw = meta.screen.w / 2, hh = meta.screen.h / 2, c = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.push(new THREE.Vector3(screenCenter.x + sx * hw, screenCenter.y + sy * hh, screenCenter.z).project(camera));
  const xs = c.map((v) => (v.x + 1) / 2 * innerWidth), ys = c.map((v) => (1 - v.y) / 2 * innerHeight);
  const l = Math.floor(Math.min(...xs)), t = Math.floor(Math.min(...ys));
  const w = Math.ceil(Math.max(...xs)) - l, h = Math.ceil(Math.max(...ys)) - t;
  const rx = Math.max(4, Math.round(w * 0.036)), ry = Math.max(4, Math.round(h * 0.036));
  Object.assign(crt.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px', borderRadius: `${rx}px / ${ry}px` });
  fitIframe(w, h);
}
// small glass (phones): run the site at a real desktop size and scale the picture down onto the tube, like a real CRT
const VIRTUAL_W = Number(params.get('vw') || 1024);
function fitIframe(w, h) {
  if (!iframe) return;
  if (w < 620) {
    const k = w / VIRTUAL_W;
    Object.assign(iframe.style, { width: VIRTUAL_W + 'px', height: Math.round(h / k) + 'px', transform: `scale(${k})`, transformOrigin: '0 0' });
  } else Object.assign(iframe.style, { width: '100%', height: '100%', transform: 'none' });
}
// the site starts on the desktop (the room already played the boot), so what the tube showed from the chair is what you land on
function siteUrl(target) {
  const u = new URL(SITE_URL, location.origin);
  if (target) { u.searchParams.set('open', target.id); if (target.args && target.args.shuffle) u.searchParams.set('shuffle', '1'); }
  else u.searchParams.set('desktop', '1');
  u.searchParams.set('room', '1');
  return u.pathname + u.search;
}
function tellSite(target) {
  const m = /^project:(.+)$/.exec(target.id);
  try { iframe.contentWindow.postMessage(m ? { kz: 'open', id: 'browser', args: { projectId: m[1] } } : { kz: 'open', id: target.id, args: target.args || null }, location.origin); } catch (_) {}
}
function ensureIframe(target) {
  if (iframe) { if (target) { if (siteReady) tellSite(target); else queued = target; } return; }
  try { localStorage.setItem('kz.seen', '1'); } catch (_) {}
  iframe = document.createElement('iframe');
  fitIframe(parseFloat(crt.style.width), parseFloat(crt.style.height));
  iframe.src = siteUrl(target); iframe.title = 'Magiee XP portfolio'; iframe.allow = 'autoplay; encrypted-media; fullscreen; clipboard-write';
  crt.prepend(iframe);
  setTimeout(() => { if (!siteReady) { siteReady = true; reveal(); } }, 9000);      // never leave the glass waiting for a slow load
}
function reveal() {     // the live site goes on the glass only once it has drawn its desktop, so there is no blank frame in between
  if (!zoomed || !siteReady || crt.classList.contains('on')) return;
  if (queued) { tellSite(queued); queued = null; }
  crt.classList.add('on'); try { iframe.focus(); } catch (_) {}
  revealAt = performance.now(); kick();
}
addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
  if (e.data.kz === 'ready') { siteReady = true; tellParentRoom({ kz: 'tod', tod: curTod, instant: true }); reveal(); }
  else if (e.data.kz === 'tod' && typeof e.data.tod === 'string') {
    const norm = normTod(e.data.tod);
    if (norm && norm !== curTod) { applyTodVisuals(norm, { syncDesktop: false, remember: true }); kick(); }
  }
  else if (e.data.kz === 'app' && typeof e.data.id === 'string') {
    seen(e.data.id.slice(0, 60));
    if (e.data.id === 'music' || e.data.id === 'media') radio.stop();      // the computer is about to play something itself
  }
});
addEventListener('storage', (e) => {
  if (e.key === 'kz.tod' && e.newValue) {
    const norm = normTod(e.newValue);
    if (norm && norm !== curTod) { applyTodVisuals(norm, { syncDesktop: false, remember: false }); kick(); }
  }
});
function tellParentRoom(msg) {
  if (iframe && iframe.contentWindow) { try { iframe.contentWindow.postMessage(msg, location.origin); } catch (_) {} }
}
function enter(fast, target) {
  target = target || (linkTarget && !usedLinkTarget ? linkTarget : null);
  if (target === linkTarget) usedLinkTarget = true;
  if (zoom) {
    // Allow smoothly reversing an outbound zoom back toward the monitor.
    if (zoom.dir === 'out') {
      if (zoom.film) { try { zoom.film.v.pause(); } catch (_) {} }
      const p = parkPose();
      zoom = { t0: performance.now(), dur: REDUCED ? 1 : 900, from: camera.position.clone(), fromLook: look.clone(), to: p.pos, toLook: p.look, upFrom: camera.up.clone(), upTo: UP, fovFrom: camera.fov, fovTo: p.fov, dir: 'in', film: null };
      showFilm(null); kick();
    }
    if (target) ensureIframe(target);
    return;
  }
  if (zoomed) { ensureIframe(target); return; }
  // Ensure tB is restored to CamB close-up before zooming if user clicked monitor mid-curtain-switch.
  if (curtainState === 'switching') {
    const swTarget = queuedTod || curTod;
    queuedTod = null; curtainSwap = 0; roomMat.uniforms.uCSwap.value = 0;
    curtainState = 'idle'; curtainFrame = -1; roomMat.uniforms.uCFrame.value = -1;
    applyTodVisuals(swTarget, { instantDesk: true });
  }
  closeLane(); closeArt(); setHover(null);
  saver = false; saverMode = 'off'; scrDirty = true;
  if (fast) { bootT = Math.max(bootT, 3.45); power = 1; }
  else { bootT = 2.0; power = 1; }
  hint.classList.remove('on'); radio.duck(0.35);
  const p = parkPose();
  const sp = camera.position.clone(), sq = camera.quaternion.clone(), su = camera.up.clone(), sf = camera.fov;
  camera.up.copy(UP); setFov(p.fov); camera.position.copy(p.pos); camera.lookAt(p.look); camera.updateMatrixWorld(); placeCrt();
  camera.up.copy(su); setFov(sf); camera.position.copy(sp); camera.quaternion.copy(sq); camera.updateMatrixWorld();
  tellParentRoom({ kz: 'room-enter' });
  // Defer spawning the heavy live desktop iframe until camera zoom parks so the push-in stays silky smooth!
  const useBakedFilm = !hdrActive && curTod === 'sunset' && lampTarget > 0.5 && fairyOn;
  const f = (ZF || REDUCED || !useBakedFilm) ? null : startFilm('in', fast ? 2.4 : 1);
  zoom = { t0: performance.now(), dur: REDUCED ? 1 : (fast ? 680 : 1450), from: f ? camPos0.clone() : camera.position.clone(), fromLook: lookTarget.clone(), to: p.pos, toLook: p.look, upFrom: camUp.clone(), upTo: UP, fovFrom: roomFov(), fovTo: p.fov, dir: 'in', film: f, target };
  everZoomed = true; hit('update');
  kick();
}
function leave() {
  if (zoom) {
    // Allow smoothly reversing an inbound push-in mid-flight without getting stuck.
    if (zoom.dir === 'in') {
      if (zoom.film) { try { zoom.film.v.pause(); } catch (_) {} }
      showFilm(null); crt.classList.remove('on'); crtMat.uniforms.uBlank.value = 0; radio.duck(1);
      tellParentRoom({ kz: 'room-leave' });
      zoom = { t0: performance.now(), dur: REDUCED ? 1 : 900, from: camera.position.clone(), fromLook: look.clone(), to: camPos0.clone(), toLook: lookTarget.clone(), upFrom: camera.up.clone(), upTo: camUp.clone(), fovFrom: camera.fov, fovTo: roomFov(), dir: 'out', film: null };
      kick();
    }
    return;
  }
  if (!zoomed) return;
  zoomed = false; document.body.classList.remove('zoomed'); crt.classList.remove('on'); crtMat.uniforms.uBlank.value = 0; radio.duck(1);
  tellParentRoom({ kz: 'room-leave' });
  const useBakedFilm = !hdrActive && curTod === 'sunset' && lampTarget > 0.5 && fairyOn;
  const f = (ZF || REDUCED || !useBakedFilm) ? null : startFilm('out', 1.3);
  zoom = { t0: performance.now(), dur: REDUCED ? 1 : 1450, from: camera.position.clone(), fromLook: screenCenter.clone(), to: camPos0.clone(), toLook: lookTarget.clone(), upFrom: UP, upTo: camUp.clone(), fovFrom: camera.fov, fovTo: roomFov(), dir: 'out', film: f };
  kick();
}
addEventListener('pointermove', (e) => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1));
  if (e.pointerType === 'touch') return;
  pendingMove = (zoom || zoomed || e.target !== renderer.domElement) ? null : [e.clientX, e.clientY];
  if (!pendingMove && hover) setHover(null);
  kick();
});
addEventListener('click', (e) => {
  if (zoomed || zoom || e.target !== renderer.domElement) return;
  const k = pick(e.clientX, e.clientY);
  if (k && ACT[k]) { found(k); ACT[k].run(); }
});
document.getElementById('skip').addEventListener('click', (e) => { e.stopPropagation(); enter(true); });
document.getElementById('back').addEventListener('click', (e) => { e.stopPropagation(); leave(); });
document.getElementById('full').addEventListener('click', (e) => { e.stopPropagation(); location.href = siteUrl(null).replace(/[?&]room=1/, ''); });
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let keyBuf = [], typed = '', lastInput = performance.now();
const awake = () => { lastInput = performance.now(); };
addEventListener('pointermove', awake); addEventListener('pointerdown', awake);
addEventListener('keydown', (e) => {
  awake();
  if (!zoomed && !e.metaKey && !e.ctrlKey) {
    keyBuf.push(e.key.length === 1 ? e.key.toLowerCase() : e.key); keyBuf = keyBuf.slice(-10);
    if (KONAMI.every((k, i) => keyBuf[i] === k)) { keyBuf = []; found('konami'); party('Cheat enabled: unlimited coffee.'); }
    if (e.key.length === 1) {
      typed = (typed + e.key.toLowerCase()).slice(-5);
      if (typed.endsWith('hire')) { typed = ''; found('hire'); toast('Good instinct.'); setTimeout(() => enter(false, { id: 'contact' }), 900); }
      else if (typed === 'party') { typed = ''; found('switch'); party('Party mode. Eight seconds only, this is a workplace.'); }
    }
  }
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (lb.classList.contains('on')) closeArt(); else if (lane.classList.contains('on')) closeLane(); else if (zoomed || (zoom && zoom.dir === 'in')) leave(); }
  else if (lb.classList.contains('on')) { if (e.key === 'ArrowLeft') openArt(artIdx - 1); else if (e.key === 'ArrowRight') openArt(artIdx + 1); }
  else if (!zoomed && !lane.classList.contains('on') && (e.key === 'Enter' || e.key === ' ')) enter(false);
});
let lastVw = innerWidth, lastVh = innerHeight;
function syncSize() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  lastVw = w; lastVh = h;
  const tierScale = (typeof roomQuality !== 'undefined' && roomQuality) ? roomQuality.tier.dprScale : 1;
  const d = SHOT ? pickDpr() : +(Math.max(0.7, pickDpr() * tierScale).toFixed(2));
  if (d !== DPR) { DPR = d; renderer.setPixelRatio(d); composer.setPixelRatio(d); dustMat.uniforms.uDpr.value = d; glowMat.uniforms.uDpr.value = d; partyWallMat.uniforms.uDpr.value = d; }
  // updateStyle = false keeps CSS width/height: 100% authoritative (fixes bottom/right cut-off in fullscreen!).
  renderer.setSize(w, h, false); composer.setSize(w, h);
  bloom.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
  finish.uniforms.uRes.value.set(w, h); fitFov();
  if (zoomed) { const p = parkPose(); camera.up.copy(UP); setFov(p.fov); camera.position.copy(p.pos); camera.lookAt(p.look); camera.updateMatrixWorld(); placeCrt(); crtMat.uniforms.uBlank.value = 0; revealAt = performance.now() - 500; }
  else if (zoom) { zoom.fovTo = zoom.dir === 'in' ? parkPose().fov : roomFov(); }
  kick();
}
addEventListener('resize', syncSize);
document.addEventListener('fullscreenchange', () => { syncSize(); setTimeout(syncSize, 120); setTimeout(syncSize, 320); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', syncSize);
// Only trigger precompilation after a short idle delay so initial paint stays instant.
initHdrPipeline();
setTimeout(() => radio.warm(), 6000);      // fetch the station list ahead of the first click on the radio
const roomQuality = createQualityEngine({
  isBusy: () => !!zoom || zoomed || curtainState !== 'idle' || !!deskAnim || fairyAnim !== 'idle' || document.hidden,
  onChange: (tier) => {
    if (SHOT) return;
    bloom.enabled = tier.bloom;
    syncSize();
  },
});
window.__kzRoom = {
  get radio() { return radio.state; },
  get dpr() { return DPR; },
  get film() { return film.visible; },
  get tod() { return curTod; },
  get hdrActive() { return hdrActive; },
  get cachedTods() { return [...todLru]; },
  get lampOn() { return lampTarget > 0.5; },
  get lampLevel() { return lampCur; },
  get fairyOn() { return fairyOn; },
  get fairyLevel() { return fairyLevel; },
  get party() { return partyCur; },
  setParty(on, ms = 0) { clearTimeout(partyT); partyTarget = on ? 1 : 0; if (on && ms > 0) partyT = setTimeout(() => { partyTarget = 0; kick(); }, ms); kick(); },
  get curtain() { return { state: curtainState, close: curtainClose, frame: curtainFrame, swap: curtainSwap, atlasReady: hasAtlasFor(curTod) }; },
  get desk() { return { from: deskFromTod, to: deskToTod, mix: deskMix, on: crtMat.uniforms.uDeskOn.value, ready: deskTexCache.has(deskToTod), cached: [...deskTexCache.keys()] }; },
  get saver() { return { active: saver, mode: saverMode, x: sv.x, y: sv.y, color: SAVER_COLORS[sv.ci] }; },
  setSaver(mode) { saverMode = mode; scrDirty = true; kick(); },
  toggleFairy(force) { toggleFairy(force); },
  toggleLamp(force) { if (typeof force === 'boolean') { if ((lampTarget > 0.5) !== force) toggleLamp(); } else toggleLamp(); },
  setTodInstant(name) { const n = normTod(name); if (n) { queuedTod = null; curtainState = 'idle'; applyTodVisuals(n); kick(); } },
  setClosed(v) {
    const c = v ? 1 : 0; curtainPinnedClosed = !!v; curtainState = 'idle'; curtainClose = c; roomMat.uniforms.uClosed.value = c;
    if (v) { ensureCurtainShared().then(() => { if (curtainPinnedClosed) kick(); }).catch(() => {}); ensureHdrTod(curTod, false).then(() => { if (curtainPinnedClosed) { bindHdrTod(curTod); kick(); } }).catch(() => {}); }
    kick();
  },
  setCurtainProgress(k) {
    // Test helper: deterministically park curtain at progress k in [0,1] (or -1 to return idle open).
    if (k < 0) { curtainPinnedClosed = false; curtainState = 'idle'; curtainFrame = -1; curtainClose = 0; roomMat.uniforms.uCFrame.value = -1; roomMat.uniforms.uClosed.value = 0; kick(); return; }
    const kc = Math.max(0, Math.min(1, k));
    const applyK = () => {
      if (curtainState !== 'pinned') return;
      const e = kc * kc * (3 - 2 * kc);
      const lc = 1 - Math.pow(Math.max(0, 1 - e), 1.35);
      const maxFi = hdrAtlasMeta ? (hdrAtlasMeta.frames - 1) : 15;
      curtainPinnedClosed = kc >= 0.999; curtainClose = e;
      curtainFrame = hasAtlasFor(curTod) ? kc * maxFi : -1;
      roomMat.uniforms.uCFrame.value = curtainFrame;
      roomMat.uniforms.uCSwap.value = 0;
      roomMat.uniforms.uClosed.value = lc;
      beamMat.uniforms.uStrength.value = TOD_META[curTod].beam * (1 - lc);
      dustMat.uniforms.uOpacity.value = 1 - lc * 0.85;
      kick();
    };
    curtainState = 'pinned';
    applyK();
    if (!hasAtlasFor(curTod)) {
      Promise.all([ensureCurtainShared(), ensureHdrTod(curTod, false)]).then(() => { bindHdrTod(curTod); applyK(); }).catch(() => {});
    }
  },
  cycleTod() { cycleTod(); },
  setTod(name) { setTodWithCurtain(name); },
  get eggs() { return { found: EGG_KEYS().filter((k) => eggs.has(k)).length, total: EGG_KEYS().length, keys: [...eggs] }; },
  get quality() { return { mode: roomQuality.mode, tier: roomQuality.tier.id, stats: roomQuality.stats }; },
  projectPoint(bl) { const v = B(bl).project(camera); return { x: Math.round((v.x + 1) / 2 * innerWidth), y: Math.round((1 - v.y) / 2 * innerHeight) }; },
  pickAt(x, y) { return pick(x, y); },
  setQualityMode(m) { roomQuality.setMode(m); },
  get ready() { return Object.fromEntries(Object.entries(films).map(([k, f]) => [k, f.v.readyState])); },
};   // for tests

// ---------------------------------------------------------------- who came by (no cookies, no IP kept): shown on the admin page
const sid = (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
const seenApps = new Set(), tStart = performance.now();
let everZoomed = false, usedFast = false, hits = 0, lastEnd = 0;
const TRACK = !SHOT && !params.has('notrack') && !navigator.webdriver;
function seen(id) { seenApps.add(id); }
function hit(ev) {
  if (!TRACK || (ev !== 'open' && !hits) || hits > 7) return;
  if (ev === 'update' && hit.zoomSent) return;
  if (ev === 'update') hit.zoomSent = true;
  if (ev === 'end') { if (performance.now() - lastEnd < 15000) return; lastEnd = performance.now(); }
  hits++;
  const body = JSON.stringify({ sid, ev, link: SLUG || undefined, dev: PHONE ? 'phone' : 'desktop', w: innerWidth, h: innerHeight, ref: document.referrer || undefined,
                                zoomed: everZoomed, fast: usedFast, secs: Math.round((performance.now() - tStart) / 1000), apps: [...seenApps].slice(0, 20) });
  try {
    if (ev === 'end' && navigator.sendBeacon) navigator.sendBeacon('/api/hit', body);
    else fetch('/api/hit', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
  } catch (_) {}
}
addEventListener('pagehide', () => hit('end'));
let roomRaf = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hit('end'); if (roomRaf) { cancelAnimationFrame(roomRaf); roomRaf = 0; } running = false; }
  else if (!zoomed || zoom) kick();
});

// a personal link: the note on the monitor greets them, and the computer opens what they should see first
let linkTarget = null, usedLinkTarget = false;
linkP.then((l) => {
  if (!l) return;
  if (l.note && noteTex[0]) { noteTex[0].text = l.note; drawNote(0, l.note); }
  if (l.open) linkTarget = { id: l.open };
  if (l.company) hint.textContent = `Hi ${l.company}. ${COARSE ? 'Tap' : 'Click'} the computer to power on`;
});

// ---------------------------------------------------------------- loop (stops while the live site is on the glass)
const ZF = Number(params.get('zf') || 0);   // debugging: hold the zoom part-way
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const t0 = performance.now();
let last = t0, running = false, firstFrame = true, halfTick = false, lipCur = 0;
const look = new THREE.Vector3(), par = new THREE.Vector3();
setTimeout(() => { if (bootT < 0) { bootT = 0; power = 0.001; } }, SHOT ? 0 : 900);
setTimeout(() => { if (!zoom && !zoomed) hint.classList.add('on'); }, 2400);
function kick() { if (!running && !document.hidden) { running = true; last = performance.now(); roomRaf = requestAnimationFrame(frame); } }
function frame(now) {
  roomRaf = 0;
  if (document.hidden) { running = false; return; }
  if (innerWidth !== lastVw || innerHeight !== lastVh) syncSize();
  // while the room just sits there (no pointer movement, no camera move) the slow drift, dust and twinkle are drawn at
  // half rate: it looks the same and halves the load
  const parallaxSettled = Math.abs(mouse.x - mouseS.x) < 0.002 && Math.abs(mouse.y - mouseS.y) < 0.002;
  const isIdleHalf = !SHOT && !firstFrame && !zoom && !zoomed && parallaxSettled && curtainState === 'idle' && !deskAnim && fairyAnim === 'idle' && Math.abs(lampTarget - lampCur) < 0.002 && now - lastInput > 2200;
  if (isIdleHalf && (halfTick = !halfTick)) { roomRaf = requestAnimationFrame(frame); return; }
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // Never feed intentional idle half-rate frame deltas into the adaptive quality engine (prevents false downgrades).
  if (!SHOT && !firstFrame && !isIdleHalf) roomQuality.record(now, dt * 1000);
  const t = (now - t0) / 1000;
  if (bootT >= 0) { bootT += SHOT ? 6 : dt; power = Math.min(1, power + dt * 1.6); if (SHOT) power = 1; }
  const idleSaverOk = !zoom && !zoomed && bootT >= 0 && power > 0.35 && !lane.classList.contains('on') && !lb.classList.contains('on');
  const nextSaver = saverMode === 'on' ? !zoom && !zoomed : (saverMode === 'off' ? false : idleSaverOk);
  if (nextSaver && !saver) { saver = true; saverShownAt = now; }
  else if (!nextSaver && saver) { saver = false; scrDirty = true; }
  if (saver && now - saverShownAt > 18000 && !eggs.has('screensaver')) found('screensaver');
  updateDeskFade(now);
  drawScreen(dt, t);
  if (scrDirty) { scrTex.needsUpdate = true; scrDirty = false; }
  const animT = REDUCED ? 0 : t;
  crtMat.uniforms.uTime.value = animT; crtMat.uniforms.uPower.value = power;
  beamMat.uniforms.uTime.value = animT; dustMat.uniforms.uTime.value = animT; glowMat.uniforms.uTime.value = animT; partyWallMat.uniforms.uTime.value = animT; finish.uniforms.uTime.value = animT;
  partyCur += (partyTarget - partyCur) * Math.min(1, dt * (REDUCED ? 10 : 3.8));
  if (Math.abs(partyTarget - partyCur) < 0.002) partyCur = partyTarget;
  glowMat.uniforms.uParty.value = partyCur;
  partyWallMat.uniforms.uParty.value = partyCur;
  partyWallPts.visible = partyCur > 0.002;
  if (pendingMove && now - lastPickAt >= 90) { lastPickAt = now; setHover(pick(pendingMove[0], pendingMove[1]), pendingMove[0], pendingMove[1]); pendingMove = null; }
  lampCur += (lampTarget - lampCur) * Math.min(1, dt * 14); if (Math.abs(lampTarget - lampCur) < 0.002) lampCur = lampTarget;
  roomMat.uniforms.uLamp.value = lampCur;
  updateFairy(now / 1000, dt);
  // Suppress warm-white Cycles fairy emission during party mode so vivid multicolored bulbs + wall bounce shine cleanly.
  roomMat.uniforms.uFairy.value = fairyLevel * (1 - partyCur * 0.96);
  updateCurtain(now);
  if (zoom) {
    let k = Math.min(ZF || 1, (now - zoom.t0) / zoom.dur), e = ease(k);
    if (zoom.film) {
      const f = zoom.film, fi = filmFrame(f);
      if (f.mt !== f.lastMt) { f.lastMt = f.mt; f.lastProgressAt = now; }
      const stalled = f.seen && !f.v.ended && fi < PATH.frames - 1 && (now - f.lastProgressAt > 1500);
      if (f.failed || (!f.seen && now - zoom.t0 > 900) || stalled) { zoom.film = null; zoom.t0 = now; k = 0; e = 0; try { f.v.pause(); } catch (_) {} }   // no film or stalled mid-way: move live instead
      else {
        const p = ease((zoom.dir === 'in' ? fi : PATH.frames - 1 - fi) / (PATH.frames - 1));   // where along the chair-to-monitor path this frame was rendered
        e = zoom.dir === 'in' ? p : 1 - p;
        k = f.seen && (f.v.ended || fi >= PATH.frames - 1) ? 1 : 0;
        if (f.seen) {
          showFilm(f);
          const tf = PATH.t0 + (PATH.t1 - PATH.t0) * p;   // the lens that frame was rendered with (square)
          const th = THREE.MathUtils.lerp(Math.tan(zoom.fovFrom * D2R / 2), Math.tan(zoom.fovTo * D2R / 2), e);   // what the window shows of it
          filmMat.uniforms.uScale.value.set(th * camera.aspect / tf, th / tf);
        }
      }
    }
    camera.position.lerpVectors(zoom.from, zoom.to, e);
    camera.up.lerpVectors(zoom.upFrom, zoom.upTo, e).normalize();      // level out on the way in, so the glass ends up a true rectangle
    setFov(2 * Math.atan(THREE.MathUtils.lerp(Math.tan(zoom.fovFrom * D2R / 2), Math.tan(zoom.fovTo * D2R / 2), e)) / D2R);
    look.lerpVectors(zoom.fromLook, zoom.toLook, e); camera.lookAt(look);
    const m = THREE.MathUtils.smoothstep(e, 0.2, 0.85);
    roomMat.uniforms.uMixB.value = zoom.dir === 'in' ? m : 1 - m;
    if (k >= 1) {
      const dir = zoom.dir, zoom_to = zoom.to, zoom_fov = zoom.fovTo, zoomTarget = zoom.target || null;
      if (zoom.film) { try { zoom.film.v.pause(); } catch (_) {} }
      zoom = null; showFilm(null);
      roomMat.uniforms.uMixB.value = dir === 'in' ? 1 : 0;
      if (dir === 'in') {
        zoomed = true; document.body.classList.add('zoomed'); document.body.style.cursor = 'default';
        camera.up.copy(UP); setFov(zoom_fov); camera.position.copy(zoom_to); camera.lookAt(screenCenter); camera.updateMatrixWorld(); placeCrt();
        document.body.classList.toggle('small', Math.min(innerWidth, innerHeight) < 620);
        ensureIframe(zoomTarget);
        reveal();
      } else { camera.up.copy(camUp); setFov(roomFov()); }
    }
  } else if (!zoomed) {
    if (REDUCED) { par.set(0, 0, 0); mouseS.copy(mouse); }
    else {
      const kPar = 1 - Math.exp(-dt * 7.5);
      mouseS.x += (mouse.x - mouseS.x) * kPar;
      mouseS.y += (mouse.y - mouseS.y) * kPar;
      par.set(Math.sin(t * 0.21) * 0.010 + mouseS.x * 0.028, Math.sin(t * 0.17 + 1.3) * 0.007 + mouseS.y * 0.016, 0);
    }
    camera.position.copy(camPos0).add(par); camera.lookAt(lookTarget);
  }
  const live = zoomed && !zoom && crt.classList.contains('on');
  crtMat.uniforms.uBlank.value = live && now - revealAt > 560 ? 1 : 0;      // once the live site has faded in, the tube behind it goes dark
  lipCur += ((live ? 1 : 0) - lipCur) * Math.min(1, dt * 7);                // and so does the lit rim around the glass
  if (live && now - revealAt > 560) lipCur = 1; else if (!live && lipCur < 0.004) lipCur = 0;
  roomMat.uniforms.uLip.value = lipCur;
  composer.render();
  if (firstFrame) { firstFrame = false; poster.classList.add('gone'); document.getElementById('loadbar').classList.add('gone'); window.__ready = true; hit('open'); }
  if (live && now - revealAt > 700) { running = false; return; }
  roomRaf = requestAnimationFrame(frame);
}
kick();
writeNotes();
if (document.fonts && document.fonts.load) document.fonts.load('600 60px Caveat').then(writeNotes).catch(() => {});
showEggs();
