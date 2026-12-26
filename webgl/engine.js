/* ============================================================================
 * TextileWebGL2 — Zero-Dependency WebGL2 Marschner / Kajiya-Kay 3D Fiber Engine
 * Pure WebGL2 (#version 300 es) — Offline, Antigravity Preview & Vercel ready
 * Exposes global window.TextileWebGL2
 * ============================================================================ */
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const PI = Math.PI;
  const EPS = 1e-6;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / Math.max(EPS, e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function hash2D(a, b) {
    let x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function hexToRgb01(hex, fallback) {
    const fb = fallback || [0.65, 0.72, 0.80];
    if (Array.isArray(hex) && hex.length >= 3) {
      const m = (hex[0] > 1 || hex[1] > 1 || hex[2] > 1) ? 1 / 255 : 1;
      return [clamp(hex[0] * m, 0, 1), clamp(hex[1] * m, 0, 1), clamp(hex[2] * m, 0, 1)];
    }
    if (typeof hex !== 'string') return fb.slice();
    let s = hex.trim().replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return fb.slice();
    return [
      parseInt(s.slice(0, 2), 16) / 255,
      parseInt(s.slice(2, 4), 16) / 255,
      parseInt(s.slice(4, 6), 16) / 255
    ];
  }

  function srgbToLin(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function linToSrgb(c) {
    const x = clamp(c, 0, 1);
    return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  }

  // Approximate Kubelka-Munk 2-color marled third tone (offline fast linear-KM)
  function thirdMarledColor(c1, c2) {
    const out = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const r1 = clamp(srgbToLin(c1[i]), 0.008, 0.992);
      const r2 = clamp(srgbToLin(c2[i]), 0.008, 0.992);
      const ks1 = ((1 - r1) * (1 - r1)) / (2 * r1);
      const ks2 = ((1 - r2) * (1 - r2)) / (2 * r2);
      const ks = 0.5 * (ks1 + ks2);
      const r = 1 + ks - Math.sqrt(ks * ks + 2 * ks);
      out[i] = clamp(linToSrgb(r), 0, 1);
    }
    return out;
  }

  // =========================================================================
  // 1. Physically Distinct Optical & Geometric Presets (All 7 Fibers, 6 Spins)
  // =========================================================================
  // kindCode: 0=cotton, 1=wool, 2=linen, 3=silk, 4=polyester, 5=viscose, 6=nylon
  const FIBER_OPTICS = {
    cotton: {
      name: 'Cotton',
      kindCode: 0,
      rho: 1.54,
      specGain: 0.05,
      specPow: 11,
      trtGain: 0.03,
      trtPow: 7,
      shiftR: -0.05,
      shiftTRT: 0.07,
      velvet: 0.24,
      sss: 0.14,
      curl: 0.72,
      rough: 0.034,
      ribbonAspect: 1.55,
      toneVar: 0.14,
      hairBase: 4.6,
      staple: 28,
      packing: 0.62
    },
    wool: {
      name: 'Wool',
      kindCode: 1,
      rho: 1.32,
      specGain: 0.03,
      specPow: 8,
      trtGain: 0.04,
      trtPow: 6,
      shiftR: -0.08,
      shiftTRT: 0.10,
      velvet: 0.42,
      sss: 0.22,
      curl: 0.95,
      rough: 0.058,
      ribbonAspect: 1.12,
      toneVar: 0.18,
      hairBase: 6.4,
      staple: 62,
      packing: 0.50
    },
    linen: {
      name: 'Linen',
      kindCode: 2,
      rho: 1.50,
      specGain: 0.14,
      specPow: 20,
      trtGain: 0.08,
      trtPow: 11,
      shiftR: -0.03,
      shiftTRT: 0.06,
      velvet: 0.12,
      sss: 0.10,
      curl: 0.26,
      rough: 0.028,
      ribbonAspect: 1.35,
      toneVar: 0.24,
      hairBase: 2.3,
      staple: 42,
      packing: 0.68
    },
    silk: {
      name: 'Silk',
      kindCode: 3,
      rho: 1.34,
      specGain: 0.72,
      specPow: 24,
      trtGain: 0.62,
      trtPow: 11,
      shiftR: -0.09,
      shiftTRT: 0.14,
      velvet: 0.16,
      sss: 0.30,
      curl: 0.04,
      rough: 0.002,
      ribbonAspect: 1.18,
      toneVar: 0.03,
      hairBase: 0.0,
      staple: 120,
      packing: 0.80
    },
    polyester: {
      name: 'Polyester',
      kindCode: 4,
      rho: 1.38,
      specGain: 0.38,
      specPow: 52,
      trtGain: 0.16,
      trtPow: 26,
      shiftR: -0.04,
      shiftTRT: 0.08,
      velvet: 0.05,
      sss: 0.18,
      curl: 0.14,
      rough: 0.008,
      ribbonAspect: 1.04,
      toneVar: 0.04,
      hairBase: 0.8,
      staple: 38,
      packing: 0.75
    },
    viscose: {
      name: 'Viscose',
      kindCode: 5,
      rho: 1.52,
      specGain: 0.34,
      specPow: 32,
      trtGain: 0.22,
      trtPow: 16,
      shiftR: -0.06,
      shiftTRT: 0.09,
      velvet: 0.09,
      sss: 0.20,
      curl: 0.20,
      rough: 0.012,
      ribbonAspect: 1.42,
      toneVar: 0.07,
      hairBase: 1.4,
      staple: 38,
      packing: 0.72
    },
    nylon: {
      name: 'Nylon',
      kindCode: 6,
      rho: 1.14,
      specGain: 0.30,
      specPow: 38,
      trtGain: 0.15,
      trtPow: 20,
      shiftR: -0.04,
      shiftTRT: 0.08,
      velvet: 0.06,
      sss: 0.18,
      curl: 0.16,
      rough: 0.008,
      ribbonAspect: 1.06,
      toneVar: 0.05,
      hairBase: 0.7,
      staple: 40,
      packing: 0.74
    }
  };

  const SPIN_PROFILES = {
    ring_carded: {
      name: 'Ring Carded',
      packingMul: 0.94,
      hairMul: 1.18,
      twistMul: 1.00,
      alignJitter: 0.36,
      migrationAmp: 0.42,
      wrapper: false,
      fascia: false,
      stapleGaps: true,
      b1Base: 11.2,
      b2Base: 2.30,
      f2Base: 0.28,
      edgeRough: 1.25
    },
    ring_combed: {
      name: 'Ring Combed',
      packingMul: 1.02,
      hairMul: 0.80,
      twistMul: 0.98,
      alignJitter: 0.18,
      migrationAmp: 0.30,
      wrapper: false,
      fascia: false,
      stapleGaps: true,
      b1Base: 12.6,
      b2Base: 2.55,
      f2Base: 0.22,
      edgeRough: 0.92
    },
    compact_ring: {
      name: 'Compact Ring',
      packingMul: 1.08,
      hairMul: 0.48,
      twistMul: 0.95,
      alignJitter: 0.10,
      migrationAmp: 0.22,
      wrapper: false,
      fascia: false,
      stapleGaps: true,
      b1Base: 14.5,
      b2Base: 3.10,
      f2Base: 0.14,
      edgeRough: 0.60
    },
    rotor: {
      name: 'Rotor (OE)',
      packingMul: 0.92,
      hairMul: 0.74,
      twistMul: 1.12,
      alignJitter: 0.32,
      migrationAmp: 0.34,
      wrapper: true,
      fascia: false,
      stapleGaps: true,
      b1Base: 13.0,
      b2Base: 2.65,
      f2Base: 0.20,
      edgeRough: 1.08
    },
    air_jet: {
      name: 'Air-Jet (MVS)',
      packingMul: 1.00,
      hairMul: 0.56,
      twistMul: 0.22,
      alignJitter: 0.12,
      migrationAmp: 0.18,
      wrapper: false,
      fascia: true,
      stapleGaps: true,
      b1Base: 13.8,
      b2Base: 2.85,
      f2Base: 0.17,
      edgeRough: 0.72
    },
    filament: {
      name: 'Continuous Filament',
      packingMul: 1.12,
      hairMul: 0.0,
      twistMul: 0.28,
      alignJitter: 0.04,
      migrationAmp: 0.06,
      wrapper: false,
      fascia: false,
      stapleGaps: false,
      b1Base: 18.0,
      b2Base: 4.00,
      f2Base: 0.0,
      edgeRough: 0.20
    }
  };

  // Canonical fiber-to-spinning-system physical compatibility matrix
  const FIBER_ALLOWED_SPINS = {
    cotton:    ['ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet'],
    wool:      ['ring_combed', 'ring_carded', 'compact_ring'],
    linen:     ['ring_combed', 'ring_carded', 'compact_ring'],
    silk:      ['filament', 'ring_combed', 'compact_ring'],
    polyester: ['filament', 'ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet'],
    viscose:   ['filament', 'ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet'],
    nylon:     ['filament', 'ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet']
  };
  const ALL_SPIN_KEYS = ['ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet', 'filament'];

  function getAllowedSpins(fiber1, fiber2, blendPct) {
    const bp = clamp(Number.isFinite(Number(blendPct)) ? Number(blendPct) : 100, 0, 100);
    const a1 = FIBER_ALLOWED_SPINS[fiber1] || FIBER_ALLOWED_SPINS.cotton;
    if (bp >= 99.5 || !fiber2 || fiber2 === fiber1) return a1.slice();
    const a2 = FIBER_ALLOWED_SPINS[fiber2] || FIBER_ALLOWED_SPINS.polyester;
    if (bp <= 0.5) return a2.slice();
    const inter = a1.filter(s => a2.includes(s));
    return inter.length > 0 ? inter : ['ring_combed', 'compact_ring'];
  }

  function sanitizeFiberSpin(fiber1, fiber2, blendPct, spinKey) {
    const allowed = getAllowedSpins(fiber1, fiber2, blendPct);
    if (allowed.includes(spinKey)) return spinKey;
    return allowed[0];
  }

  function getFiberOptics(key) {
    return FIBER_OPTICS[key] || FIBER_OPTICS.cotton;
  }

  function getSpinProfile(key) {
    return SPIN_PROFILES[key] || SPIN_PROFILES.ring_combed;
  }

  // =========================================================================
  // 2. Shared Yarn Physics: Ozkaya (2007) HDDP Hairiness & Bidirectional Slub
  // =========================================================================
  function computeOzkayaHddp(params) {
    const p = params || {};
    const f1 = getFiberOptics(p.fiber1 || p.fiber || 'cotton');
    const sp = getSpinProfile(p.spin || 'ring_combed');
    const isFil = sp === SPIN_PROFILES.filament;
    const rawHair = p.hair !== undefined && Number.isFinite(Number(p.hair))
      ? Math.max(0, Number(p.hair))
      : f1.hairBase * sp.hairMul;
    const hair = isFil ? 0 : rawHair;
    if (hair <= 0.01) {
      return { hair: 0, b1: sp.b1Base, b2: sp.b2Base, f2: 0, A1: 0, A2: 0, thw: 0, reachMm: 0 };
    }
    const staple = clamp(Number(p.staple) || f1.staple || 28, 12, 120);
    const tpm = Math.max(0, Number(p.tpm || p.singleTpm) || 550);
    const twistLock = clamp(tpm / 800, 0.35, 1.85);
    const b1 = clamp(sp.b1Base * (0.84 + 0.20 * twistLock), 7.5, 22.0);
    const b2 = clamp(sp.b2Base * (30 / Math.max(18, staple)) * (0.82 + 0.22 * twistLock), 1.35, 5.5);
    const f2 = clamp(sp.f2Base * (0.75 + 0.35 * f1.curl), 0.08, 0.42);
    // Normalize bi-exponential area D(x) = A1*exp(-b1*x) + A2*exp(-b2*x) to hairiness index
    const uniAreaMm = 0.0145 * hair;
    const A1 = uniAreaMm * (1 - f2) * b1;
    const A2 = uniAreaMm * f2 * b2;
    const thw = +(uniAreaMm * 55.0).toFixed(2);
    const reachMm = clamp((Math.log(Math.max(1.05, A2 / 0.0025)) / b2) * 1.12, 0.14, 0.62);
    return { hair, b1, b2, f2, A1, A2, thw, reachMm };
  }

  // Exact match to bidirectional Slub-on-Slub unevenDiameterFactor (0.40x - 2.20x)
  function unevenDiameterFactor(zMm, cvm, cfg, seed) {
    const cvmVal = Number.isFinite(Number(cvm)) ? clamp(Number(cvm), 0, 35) : 11.5;
    const cvD = (cvmVal / 100) * 0.5;
    const sOff = (seed | 0) * 0.37;
    const noise =
      0.52 * Math.sin((zMm + sOff) * 2.1) +
      0.31 * Math.sin((zMm + sOff) * 5.7 + 1.4) +
      0.17 * Math.sin((zMm + sOff) * 13.3 + 2.9);
    let factor = 1 + cvD * 1.125 * noise;

    if (cfg && cfg.slub) {
      const slubDia = clamp(Number(cfg.slubDia) || 1.75, 1.05, 4.0);
      const slubLen = clamp(Number(cfg.slubLen) || 3.5, 0.5, 40.0);
      const slubPause = clamp(Number(cfg.slubPause) || 6.0, 0.5, 80.0);
      const slubRamp = clamp(Number(cfg.slubRamp) || 0.35, 0.08, 0.95);
      const slubJitter = clamp(Number(cfg.slubJitter) || 0.25, 0, 1);
      const slubNeck = clamp(Number(cfg.slubNeck) || 0.10, 0, 0.45);
      const slubOnSlub = Boolean(cfg.slubOnSlub);
      const sosMult = clamp(Number(cfg.sosMult) || 1.35, 0.40, 2.20);
      const sosCount = clamp(Math.round(Number(cfg.sosCount) || 2), 1, 5);
      const sosWidth = clamp(Number(cfg.sosWidth) || 0.32, 0.08, 0.90);
      const sosShift = clamp(Number(cfg.sosShift) || 0.0, -0.45, 0.45);

      const cellLen = slubLen + slubPause;
      const cellIdx = Math.floor(zMm / cellLen);
      const sSeed = (seed | 0) * 17;

      let envSum = 0;
      let neckSum = 0;
      let sosMulAcc = 1.0;

      for (let pass = -1; pass <= 1; pass++) {
        const ci = cellIdx + pass;
        const jCenter = (hash2D(ci + sSeed, 11) - 0.5) * slubPause * slubJitter;
        const jLen = 1 + (hash2D(ci + sSeed, 23) - 0.5) * 0.45 * slubJitter;
        const jAmp = 1 + (hash2D(ci + sSeed, 37) - 0.5) * 0.35 * slubJitter;
        const L = Math.max(0.35, slubLen * jLen);
        const center = (ci + 0.5) * cellLen + jCenter;
        const dZ = zMm - center;
        const halfL = L * 0.5;
        const u = Math.abs(dZ) / halfL;

        if (u < 2.2) {
          const core = 1 - slubRamp * 0.5;
          let env;
          if (u <= core) env = 1;
          else {
            const t = clamp((u - core) / Math.max(0.08, 1.0 - core), 0, 1);
            env = 1 - t * t * (3 - 2 * t);
          }
          if (u > 1.0) {
            const taper = 1 - smoothstep(1.0, 2.2, u);
            env *= taper;
          }
          env *= jAmp;
          if (env > envSum) envSum = env;

          if (slubOnSlub && u < 1.15) {
            const shiftedU = dZ / halfL - sosShift;
            const win = clamp(1 - smoothstep(0.68, 1.12, u), 0, 1);
            let subEnv = 0;
            for (let k = 0; k < sosCount; k++) {
              const frac = sosCount === 1 ? 0 : ((k / (sosCount - 1)) - 0.5) * 1.12;
              const du = Math.abs(shiftedU - frac) / Math.max(0.06, sosWidth);
              if (du < 2.0) {
                const g = Math.exp(-du * du * 2.1) * (1 - smoothstep(1.2, 2.0, du));
                if (g > subEnv) subEnv = g;
              }
            }
            const locMul = 1 + (sosMult - 1) * subEnv * win;
            sosMulAcc *= locMul;
          }

          if (slubNeck > 0.005 && u > 0.78 && u < 2.05) {
            const nu = (u - 1.18) / 0.34;
            neckSum += Math.exp(-nu * nu) * slubNeck;
          }
        }
      }

      const mainBoost = 1 + (slubDia - 1) * envSum;
      const slubFactor = (mainBoost * sosMulAcc) * Math.max(0.62, 1 - neckSum);
      factor *= slubFactor;
    }

    const out = factor > 3.8 ? (3.8 + 0.8 * Math.tanh((factor - 3.8) / 0.8)) : factor;
    return Math.max(0.55, out);
  }

  // =========================================================================
  // 3. Lightweight Matrix / Vector Math Helpers
  // =========================================================================
  function mat4Mul(a, b, out) {
    const o = out || new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      o[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return o;
  }

  function mat4Ortho(left, right, bottom, top, near, far, out) {
    const o = out || new Float32Array(16);
    o.fill(0);
    const lr = 1 / (left - right);
    const bt = 1 / (bottom - top);
    const nf = 1 / (near - far);
    o[0] = -2 * lr;
    o[5] = -2 * bt;
    o[10] = 2 * nf;
    o[12] = (left + right) * lr;
    o[13] = (top + bottom) * bt;
    o[14] = (far + near) * nf;
    o[15] = 1;
    return o;
  }

  function mat4Perspective(fovRad, aspect, near, far, out) {
    const o = out || new Float32Array(16);
    o.fill(0);
    const f = 1 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);
    o[0] = f / Math.max(0.05, aspect);
    o[5] = f;
    o[10] = (far + near) * nf;
    o[11] = -1;
    o[14] = 2 * far * near * nf;
    return o;
  }

  function mat4LookAt(eye, target, up, out) {
    const o = out || new Float32Array(16);
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    let xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
    o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
    o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
    o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    o[15] = 1;
    return o;
  }

  // =========================================================================
  // 4. Tangential Ply Layout (N=1..3 Plies)
  // =========================================================================
  function computePlyOffsets(plyCount, rSingle) {
    if (plyCount <= 1) return [{ x: 0, y: 0 }];
    if (plyCount === 2) return [{ x: -rSingle * 0.94, y: 0 }, { x: rSingle * 0.94, y: 0 }];
    const R = rSingle * 1.08;
    const out = [];
    for (let i = 0; i < plyCount; i++) {
      const a = (i / plyCount) * TAU;
      out.push({ x: Math.cos(a) * R, y: Math.sin(a) * R });
    }
    return out;
  }

  function yarnDiameterFromTex(tex, fiberKey, spinKey, phiOverride) {
    const f = getFiberOptics(fiberKey);
    const sp = getSpinProfile(spinKey);
    const phi = Number.isFinite(Number(phiOverride)) && Number(phiOverride) > 0
      ? clamp(Number(phiOverride), 0.35, 0.88)
      : clamp(f.packing * sp.packingMul, 0.35, 0.88);
    return 0.03568 * Math.sqrt(Math.max(1, tex) / Math.max(0.25, f.rho * phi));
  }

  // =========================================================================
  // 5. True 3D Multi-Fiber Yarn + Wrapper + Ozkaya HDDP Hair Geometry Builder
  //    Output matches BUFFER_LAYOUT shared with webgl/fabric3d.js
  // =========================================================================
  const BUFFER_LAYOUT = {
    pos: 3,    // vec3 aPos (world mm)
    norm: 3,   // vec3 aNormal
    tan: 3,    // vec3 aTangent (fiber direction for Marschner/Kajiya-Kay)
    col: 3,    // vec3 aColor (sRGB 0..1)
    fiber: 4,  // vec4 aFiberParams (x=specGain, y=specPow, z=velvet/rim, w=kindCode+hairFlag)
    ao: 1,     // float aAO (crevice occlusion 0..1)
    uv: 2      // vec2 aUv (u=along fiber mm or ribbon, v=across -1..1 for taper/AA)
  };

  function _createBuilder() {
    const pos = [], norm = [], tan = [], col = [], fiber = [], ao = [], uv = [];
    return {
      pos, norm, tan, col, fiber, ao, uv,
      pushVert(px, py, pz, nx, ny, nz, tx, ty, tz, cr, cg, cb, fg, fp, fv, fk, aVal, u, v) {
        pos.push(px, py, pz);
        norm.push(nx, ny, nz);
        tan.push(tx, ty, tz);
        col.push(cr, cg, cb);
        fiber.push(fg, fp, fv, fk);
        ao.push(aVal);
        uv.push(u, v);
      },
      pushQuad(a, b, c, d) {
        // Two CCW triangles (a,b,c) and (a,c,d)
        this.pushVert(...a); this.pushVert(...b); this.pushVert(...c);
        this.pushVert(...a); this.pushVert(...c); this.pushVert(...d);
      },
      finalize(strandCount, hairCount) {
        const pArr = new Float32Array(pos);
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < pArr.length; i += 3) {
          const x = pArr[i], y = pArr[i + 1], z = pArr[i + 2];
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        if (!Number.isFinite(minX)) {
          minX = minY = minZ = -0.5;
          maxX = maxY = maxZ = 0.5;
        }
        const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
        const radius = Math.max(0.25, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5);
        return {
          pos: pArr,
          norm: new Float32Array(norm),
          tan: new Float32Array(tan),
          col: new Float32Array(col),
          fiber: new Float32Array(fiber),
          ao: new Float32Array(ao),
          uv: new Float32Array(uv),
          triCount: Math.floor(pArr.length / 9),
          vertCount: Math.floor(pArr.length / 3),
          strandCount: strandCount | 0,
          hairCount: hairCount | 0,
          bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ], center: [cx, cy, cz], radius }
        };
      }
    };
  }

  function buildYarn3DGeometry(params) {
    const p = params || {};
    const ply = clamp(Math.round(Number(p.ply) || 1), 1, 3);
    const texTotal = Math.max(4, Number(p.tex) || 24);
    const singleTex = texTotal / ply;
    const fiber1Key = FIBER_OPTICS[p.fiber1 || p.fiber] ? (p.fiber1 || p.fiber) : 'cotton';
    const fiber2Key = FIBER_OPTICS[p.fiber2] ? p.fiber2 : fiber1Key;
    const f1 = getFiberOptics(fiber1Key);
    const f2 = getFiberOptics(fiber2Key);
    const blendPct = clamp(p.blendPct !== undefined ? Number(p.blendPct) : 100, 0, 100);
    const spinKeyRaw = SPIN_PROFILES[p.spin] ? p.spin : 'ring_combed';
    const spinKey = sanitizeFiberSpin(fiber1Key, fiber2Key, blendPct, spinKeyRaw);
    const sp = getSpinProfile(spinKey);
    const isFil = spinKey === 'filament';

    const slubOn = !isFil && !!p.slub;
    const slubLenSafe = clamp(Number(p.slubLen) || 2.2, 0.4, 40.0);
    const slubPauseSafe = clamp(Number(p.slubPause) || 2.8, 0.6, 60.0);
    const autoLen = slubOn
      ? clamp(Math.round((slubLenSafe + slubPauseSafe) * 2.6), 20.0, 44.0)
      : 16.0;
    const lengthMm = clamp(Number(p.lengthMm) || autoLen, 4.0, 48.0);
    const singleTpm = Math.max(0, Number(p.singleTpm || p.tpm) || (isFil ? 140 : 680));
    const plyTpm = Math.max(0, Number(p.plyTpm) || Math.round(singleTpm * 0.65));
    const singleDir = (p.singleDir === 'S' || p.singleDir === -1) ? -1 : 1;
    const plyDir = (p.plyDir === 'S' || p.plyDir === -1) ? -1 : 1;
    const cvm = Number.isFinite(Number(p.cvm)) ? clamp(Number(p.cvm), 0, 35) : (isFil ? 2.0 : 12.0);
    const effStaple = (spinKey === 'rotor' || spinKey === 'air_jet')
      ? Math.min(45, clamp(Number(p.staple) || f1.staple, 15, 80))
      : clamp(Number(p.staple) || f1.staple, 15, 80);

    const effParams = Object.assign({}, p, {
      spin: spinKey,
      slub: slubOn,
      slubOnSlub: slubOn && !!p.slubOnSlub,
      hair: isFil ? 0 : p.hair,
      staple: effStaple
    });

    const colorModeRaw = p.colorMode || 'solid';
    const colorMode = (ply <= 1 && colorModeRaw === 'marled') ? 'solid' : colorModeRaw;
    const melPct = clamp(Number(p.melangePct !== undefined ? p.melangePct : p.melPct) || 25, 0, 100);
    const rgb1 = hexToRgb01(p.color1 || '#3b6d9c');
    const rgb2 = hexToRgb01(p.color2 || '#e2e8f0');
    const rgb3 = thirdMarledColor(rgb1, rgb2);

    const rSingle = yarnDiameterFromTex(singleTex, fiber1Key, spinKey, p.phi) * 0.5;
    const plyOffsets = computePlyOffsets(ply, rSingle);
    const hddp = computeOzkayaHddp({
      fiber1: fiber1Key,
      spin: spinKey,
      hair: isFil ? 0 : p.hair,
      staple: effStaple,
      tpm: ply > 1 ? plyTpm : singleTpm
    });

    const b = _createBuilder();

    // Concentric multi-ring fiber counts per ply (no solid bright rod core!)
    const innerPerPly = ply === 1 ? 30 : (ply === 2 ? 16 : 12);
    const outerPerPly = ply === 1 ? 78 : (ply === 2 ? 44 : 32);
    const zSegs = clamp(Math.round(lengthMm * (slubOn ? 11 : 10)), 140, 260);
    const dz = lengthMm / zSegs;
    const halfLen = lengthMm * 0.5;
    const strandTwistPerMm = (singleTpm / 1000) * sp.twistMul;
    const plyTwistPerMm = plyTpm / 1000;

    let strandCount = 0;
    let hairCount = 0;

    const pickFiberColor = (plyIdx, fIdx, zMm, fOpt) => {
      let base;
      if (colorMode === 'marled' && ply > 1) {
        base = [rgb1, rgb2, rgb3][plyIdx % 3];
      } else if (colorMode === 'melange') {
        const isSec = hash2D(fIdx * 17.3 + plyIdx * 53.1, Math.floor(zMm / Math.max(1.2, effStaple * 0.14)) + 7) < (melPct / 100);
        base = isSec ? rgb2 : rgb1;
      } else {
        base = rgb1;
      }
      const dye = 1 + (hash2D(fIdx * 7.7 + plyIdx * 31, 91) - 0.5) * fOpt.toneVar;
      return [clamp(base[0] * dye, 0, 1), clamp(base[1] * dye, 0, 1), clamp(base[2] * dye, 0, 1)];
    };

    // Precompute ply centerline & diameter modulation (with slub twist lag)
    const plyCx = new Float32Array(ply * (zSegs + 1));
    const plyCy = new Float32Array(ply * (zSegs + 1));
    const plyMod = new Float32Array(ply * (zSegs + 1));
    for (let pi = 0; pi < ply; pi++) {
      const off = plyOffsets[pi];
      const baseOffR = Math.hypot(off.x, off.y);
      const baseAng = Math.atan2(off.y, off.x);
      for (let s = 0; s <= zSegs; s++) {
        const z = -halfLen + s * dz;
        const m = unevenDiameterFactor(z, cvm, effParams, pi + 1);
        const idx = pi * (zSegs + 1) + s;
        plyMod[idx] = m;
        const ang = baseAng + plyDir * TAU * plyTwistPerMm * z;
        const orbit = baseOffR * (0.72 + 0.28 * m);
        plyCx[idx] = Math.cos(ang) * orbit;
        plyCy[idx] = Math.sin(ang) * orbit;
      }
    }

    // Deeper shadow core radius (0.48 rSingle) trimmed from both ends keeps loose staple yarns solid inside without bright plastic rod look
    for (let pi = 0; pi < ply; pi++) {
      const coreSides = 10;
      const plyRgb = (colorMode === 'marled' && ply > 1) ? [rgb1, rgb2, rgb3][pi % 3] : rgb1;
      const coreBase = plyRgb.map(v => v * 0.32);
      const pOff = pi * (zSegs + 1);
      const insetSeg = Math.min(Math.floor(zSegs * 0.08), Math.max(1, Math.round(0.25 / dz)));
      const sStart = insetSeg;
      const sEnd = Math.max(sStart + 1, zSegs - insetSeg);
      for (let s = sStart; s < sEnd; s++) {
        const z0 = -halfLen + s * dz;
        const z1 = z0 + dz;
        const r0 = rSingle * 0.48 * plyMod[pOff + s];
        const r1 = rSingle * 0.48 * plyMod[pOff + s + 1];
        const cx0 = plyCx[pOff + s], cy0 = plyCy[pOff + s];
        const cx1 = plyCx[pOff + s + 1], cy1 = plyCy[pOff + s + 1];
        for (let k = 0; k < coreSides; k++) {
          const a0 = (k / coreSides) * TAU;
          const a1 = ((k + 1) / coreSides) * TAU;
          const ca0 = Math.cos(a0), sa0 = Math.sin(a0);
          const ca1 = Math.cos(a1), sa1 = Math.sin(a1);
          const v00 = [cx0 + ca0 * r0, cy0 + sa0 * r0, z0, ca0, sa0, 0, 0, 0, 1, coreBase[0], coreBase[1], coreBase[2], 0.0, 4, 0.02, f1.kindCode, 0.20, z0, 0];
          const v10 = [cx0 + ca1 * r0, cy0 + sa1 * r0, z0, ca1, sa1, 0, 0, 0, 1, coreBase[0], coreBase[1], coreBase[2], 0.0, 4, 0.02, f1.kindCode, 0.20, z0, 0];
          const v11 = [cx1 + ca1 * r1, cy1 + sa1 * r1, z1, ca1, sa1, 0, 0, 0, 1, coreBase[0], coreBase[1], coreBase[2], 0.0, 4, 0.02, f1.kindCode, 0.20, z1, 0];
          const v01 = [cx1 + ca0 * r1, cy1 + sa0 * r1, z1, ca0, sa0, 0, 0, 0, 1, coreBase[0], coreBase[1], coreBase[2], 0.0, 4, 0.02, f1.kindCode, 0.20, z1, 0];
          b.pushQuad(v00, v10, v11, v01);
        }
      }
    }

    // Helper: emit a 3-vertex-wide curved cylindrical ridge fiber (L, raised Center-Crown, R -> 2 quads/seg)
    // Gives true physical 3D relief between neighboring fibers with crisp specular crests & dark crevices.
    const emitRidgeFiber = (pi, fi, isInner, baseLayerFrac, zTrim0, zTrim1) => {
      const seedA = fi * 13.7 + pi * 97.3 + (isInner ? 413.1 : 0);
      const isF2 = hash2D(seedA, 3.1) >= (blendPct / 100);
      const fOpt = isF2 ? f2 : f1;
      const goldenAng = 2.399963229728653;
      const phase0 = isInner
        ? (fi * goldenAng + (hash2D(seedA, 5.9) - 0.5) * 0.25)
        : ((fi / outerPerPly) * TAU + (hash2D(seedA, 5.9) - 0.5) * 0.34);
      const migFreq = isFil ? 0.15 : (0.38 + hash2D(seedA, 14.3) * 0.85);
      const migPhase = hash2D(seedA, 19.1) * TAU;
      const jitterTwist = 1 + (hash2D(seedA, 27.9) - 0.5) * sp.alignJitter;
      const isCotton = fOpt.kindCode === 0;
      const isWool = fOpt.kindCode === 1;
      const isLinen = fOpt.kindCode === 2;
      const crimpFreq = isWool ? 8.5 : (isCotton ? 4.2 : (3.2 + fOpt.curl * 4.5));
      const crimpAmp = rSingle * fOpt.curl * (isWool ? 0.068 : (isCotton ? 0.028 : 0.020)) * sp.edgeRough;

      // Fiber-specific micro-gaps (none for continuous filament!)
      const gapPeriod = (!isFil && sp.stapleGaps) ? (2.2 + hash2D(seedA, 41.2) * 4.2) : 999;
      const gapOffset = hash2D(seedA, 43.7) * gapPeriod;
      const strandShade = isInner
        ? (0.58 + 0.20 * hash2D(seedA, 63.2))
        : (0.86 + 0.18 * hash2D(seedA, 63.2));
      const fColBase = pickFiberColor(pi, fi + (isInner ? 300 : 0), 0, fOpt);
      const fCol = [fColBase[0] * strandShade, fColBase[1] * strandShade, fColBase[2] * strandShade];
      const kindParam = fOpt.kindCode;

      const s0 = clamp(Math.round(zTrim0 / dz), 0, zSegs - 2);
      const s1 = clamp(zSegs - Math.round(zTrim1 / dz), s0 + 2, zSegs);
      const pOff = pi * (zSegs + 1);

      let prevL = null, prevC = null, prevR = null;
      let phiAcc = phase0;
      strandCount++;

      // Angular half-width tuned for crisp inter-fiber spacing so inner fibers peek through!
      const refCount = isInner ? innerPerPly : outerPerPly;
      const angSlot = isInner
        ? (TAU / Math.max(10, innerPerPly)) * 0.82
        : (TAU / outerPerPly) * (isFil ? 0.72 : 0.70);

      for (let s = s0; s <= s1; s++) {
        const z = -halfLen + s * dz;
        const m = plyMod[pOff + s];
        const localR = rSingle * m;
        // Torque-conserving twist lag: thick slubs untwist & loft; thin necks tighten & compact
        const invTwistMod = 1 / Math.pow(Math.max(0.45, m), 1.15);
        if (s > s0) phiAcc += singleDir * TAU * strandTwistPerMm * jitterTwist * invTwistMod * dz;

        const slubLoft = (!isInner && m > 1.0) ? (1 + clamp(m - 1, 0, 2.5) * 0.045) : 1.0;
        let rr;
        if (isInner) {
          const migIn = Math.sin(z * migFreq * 0.8 + migPhase) * 0.06;
          rr = localR * clamp(baseLayerFrac + migIn, 0.22, 0.82) + Math.sin(z * crimpFreq + phase0 * 2.1) * crimpAmp * 0.4;
        } else if (isFil) {
          const migF = Math.sin(z * 0.35 + migPhase) * 0.025;
          rr = localR * clamp(baseLayerFrac + migF, 0.89, 1.01);
        } else {
          // Compact Hearle radial migration hugging the inner fiber core (dense twisted bundle, zero loose wire cage)
          const migWave = 0.5 * (1 + Math.sin(z * migFreq + migPhase));
          const migDepth = clamp(sp.migrationAmp * 0.42, 0.09, 0.18);
          const radBase = lerp(0.99 - migDepth, 1.01, migWave) * slubLoft;
          rr = localR * clamp(radBase, 0.76, 1.04) + Math.sin(z * crimpFreq + phase0 * 3.1) * crimpAmp;
        }

        const convWave = isCotton ? Math.sin(z * 11.5 + seedA) * 0.03 : (isWool ? Math.sin(z * 6.5 + phase0) * 0.05 : 0);
        const ang = phiAcc + convWave;
        const nx = Math.cos(ang), ny = Math.sin(ang);

        // Helical tangent
        const dPhiDz = singleDir * TAU * strandTwistPerMm * jitterTwist * invTwistMod;
        let tx = -ny * dPhiDz * rr;
        let ty = nx * dPhiDz * rr;
        let tz = 1.0;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;

        // Fiber width modulation: linen bamboo nodes, cotton ribbon twist, staple break gaps
        let wMul = (0.85 + 0.25 * Math.min(m, 2.2));
        if (isLinen) wMul *= (0.84 + 0.34 * Math.pow(0.5 + 0.5 * Math.sin(z * 4.2 + seedA), 3.0));
        else if (isCotton) wMul *= (0.86 + 0.24 * Math.abs(Math.sin(z * 7.8 + seedA)));
        if (!isFil && sp.stapleGaps) {
          const gMod = ((z + halfLen + gapOffset) % gapPeriod + gapPeriod) % gapPeriod;
          if (gMod < 0.085) wMul *= 0.24;
        }
        // Taper cut ends slightly for natural tuft appearance
        const endDist = Math.min(s - s0, s1 - s);
        if (endDist < 3) wMul *= lerp(0.55, 1.0, endDist / 3);

        const dAng = clamp(angSlot * wMul, 0.016, 0.24);
        const fiberHalfW = Math.max(0.0022, rr * dAng);
        const ridgeLift = fiberHalfW * (isFil ? 0.30 : 0.42);
        const angL = ang - dAng, angR = ang + dAng;
        const nLx0 = Math.cos(angL), nLy0 = Math.sin(angL);
        const nRx0 = Math.cos(angR), nRy0 = Math.sin(angR);

        // Cross-fiber binormal tilted normals (-48° left, 0° crown, +48° right) for real cylindrical shading
        const tiltSin = 0.743, tiltCos = 0.669;
        const bx = -ny, by = nx;
        const nLx = nLx0 * tiltCos - bx * tiltSin;
        const nLy = nLy0 * tiltCos - by * tiltSin;
        const nRx = nRx0 * tiltCos + bx * tiltSin;
        const nRy = nRy0 * tiltCos + by * tiltSin;

        const rEdge = rr - ridgeLift * 0.28;
        const rCrown = rr + ridgeLift * 0.85;

        const radAO = clamp(0.42 + 0.58 * ((rr / Math.max(EPS, localR) - 0.25) / 0.78), 0.32, 1.0);
        let plyAO = radAO * (isInner ? 0.72 : 1.0);
        if (ply > 1) {
          const outX = plyCx[pOff + s], outY = plyCy[pOff + s];
          const outL = Math.hypot(outX, outY) || 1;
          const dotOut = (nx * outX + ny * outY) / outL;
          plyAO *= clamp(0.70 + 0.36 * dotOut, 0.46, 1.04);
        }

        const segColBase = colorMode === 'melange' ? pickFiberColor(pi, fi + (isInner ? 300 : 0), z, fOpt) : fColBase;
        const segCol = colorMode === 'melange'
          ? [segColBase[0] * strandShade, segColBase[1] * strandShade, segColBase[2] * strandShade]
          : fCol;
        const cxP = plyCx[pOff + s], cyP = plyCy[pOff + s];
        const curL = [
          cxP + nLx0 * rEdge, cyP + nLy0 * rEdge, z,
          nLx, nLy, 0, tx, ty, tz,
          segCol[0], segCol[1], segCol[2],
          fOpt.specGain, fOpt.specPow, fOpt.velvet, kindParam,
          plyAO * 0.72, z, -1
        ];
        const curC = [
          cxP + nx * rCrown, cyP + ny * rCrown, z,
          nx, ny, 0, tx, ty, tz,
          segCol[0], segCol[1], segCol[2],
          fOpt.specGain, fOpt.specPow, fOpt.velvet, kindParam,
          plyAO * 1.04, z, 0
        ];
        const curR = [
          cxP + nRx0 * rEdge, cyP + nRy0 * rEdge, z,
          nRx, nRy, 0, tx, ty, tz,
          segCol[0], segCol[1], segCol[2],
          fOpt.specGain, fOpt.specPow, fOpt.velvet, kindParam,
          plyAO * 0.72, z, 1
        ];
        if (prevL && prevC && prevR) {
          b.pushQuad(prevL, prevC, curC, curL);
          b.pushQuad(prevC, prevR, curR, curC);
        }
        prevL = curL; prevC = curC; prevR = curR;
      }
    };

    // Emit concentric inner core fibers (golden-angle packed) + migrating outer ridge fibers per ply
    for (let pi = 0; pi < ply; pi++) {
      // Inner core fibers packed across r in [0.18, 0.70] with staggered natural cut ends
      for (let fi = 0; fi < innerPerPly; fi++) {
        const rFrac = 0.18 + 0.52 * Math.sqrt((fi + 0.5) / innerPerPly);
        const trim0 = hash2D(fi * 17 + pi * 53, 211) * rSingle * 0.30;
        const trim1 = hash2D(fi * 19 + pi * 61, 223) * rSingle * 0.30;
        emitRidgeFiber(pi, fi, true, rFrac, trim0, trim1);
      }
      // Outer & mid-sheath migrating fibers with subtle organic end stagger
      for (let fi = 0; fi < outerPerPly; fi++) {
        const rFrac = isFil ? (0.90 + 0.09 * hash2D(fi * 13 + pi * 71, 9.7)) : (0.76 + 0.24 * hash2D(fi * 13 + pi * 71, 9.7));
        const trim0 = isFil ? 0 : hash2D(fi * 23 + pi * 43, 227) * rSingle * 0.22;
        const trim1 = isFil ? 0 : hash2D(fi * 29 + pi * 47, 229) * rSingle * 0.22;
        emitRidgeFiber(pi, fi, false, rFrac, trim0, trim1);
      }

      // Per-spin microstructure: Rotor (OE) belly-band wrappers & Air-Jet (MVS) helical fascia ribbons
      if (sp.wrapper || sp.fascia) {
        const pOff = pi * (zSegs + 1);
        const isAirJet = sp.fascia;
        const stepMm = isAirJet ? 0.50 : 0.90;
        const nBands = clamp(Math.floor(lengthMm / stepMm), 4, 48);
        const wSegs = 20;
        for (let bi = 0; bi < nBands; bi++) {
          const zCenter = -halfLen + (bi + 0.25 + hash2D(bi + pi * 29, 77) * 0.5) * (lengthMm / nBands);
          const si = clamp(Math.round((zCenter + halfLen) / dz), 0, zSegs);
          const m = plyMod[pOff + si];
          const rWrap = rSingle * m * (isAirJet ? 1.035 : 1.045);
          const wPitch = (isAirJet ? 0.16 : 0.24) * (0.8 + 0.4 * hash2D(bi, 55));
          const wHw = rSingle * (isAirJet ? 0.075 : 0.058);
          const wCol = pickFiberColor(pi, bi + 200, zCenter, f1);
          const cx = plyCx[pOff + si], cy = plyCy[pOff + si];
          const startAng = hash2D(bi + pi * 17, 103) * TAU;
          const spanAng = isAirJet ? PI * 1.65 : PI * 1.35;
          let prevL = null, prevR = null;
          for (let ws = 0; ws <= wSegs; ws++) {
            const t = ws / wSegs;
            const ang = startAng + singleDir * t * spanAng;
            const zz = zCenter + (t - 0.5) * wPitch;
            const nx = Math.cos(ang), ny = Math.sin(ang);
            const wx = cx + nx * rWrap, wy = cy + ny * rWrap;
            const tx = -ny, ty = nx, tz = (wPitch / Math.max(0.1, spanAng * rWrap));
            const tl = Math.hypot(tx, ty, tz) || 1;
            const curL = [wx, wy, zz - wHw, nx, ny, 0, tx / tl, ty / tl, tz / tl, wCol[0], wCol[1], wCol[2], f1.specGain * 0.9, f1.specPow, f1.velvet, f1.kindCode, 0.85, zz, -1];
            const curR = [wx, wy, zz + wHw, nx, ny, 0, tx / tl, ty / tl, tz / tl, wCol[0], wCol[1], wCol[2], f1.specGain * 0.9, f1.specPow, f1.velvet, f1.kindCode, 0.85, zz, 1];
            if (prevL && prevR) b.pushQuad(prevL, prevR, curR, curL);
            prevL = curL;
            prevR = curR;
          }
          strandCount++;
        }
      }
    }

    // True 3D Ozkaya, Acar & Jackson (2007) Bi-Exponential HDDP Hair Ribbons
    // Mix of ~55% clinging Zone-1 micro-loops + angled staple ends + sparse Zone-2 long fly hairs
    if (!isFil && hddp.hair > 0.01) {
      const targetHairs = clamp(Math.round(hddp.hair * lengthMm * 10), 40, 720);
      const hSegs = 7;
      for (let hi = 0; hi < targetHairs; hi++) {
        const pi = Math.floor(hash2D(hi * 11.3, 17) * ply);
        const pOff = pi * (zSegs + 1);
        const zRoot = -halfLen + hash2D(hi * 13.7, 29) * lengthMm;
        const si = clamp(Math.round((zRoot + halfLen) / dz), 0, zSegs);
        const m = plyMod[pOff + si];
        const rRoot = rSingle * m * (0.92 + 0.08 * hash2D(hi, 31));
        const az = hash2D(hi * 19.1, 41) * TAU;
        const nrX = Math.cos(az), nrY = Math.sin(az);

        const isZone2 = hash2D(hi, 61) < hddp.f2;
        const isLoop = !isZone2 && hash2D(hi * 7.1, 63) < 0.55;
        const uExp = Math.max(0.01, hash2D(hi * 23.3, 67));
        const bRate = isZone2 ? hddp.b2 : hddp.b1;
        const slubLoft = m >= 1.0 ? (1 + clamp(m - 1, 0, 2.5) * 0.16) : clamp(0.85 + 0.15 * m, 0.80, 1.0);
        const hLen = clamp((-Math.log(1 - uExp * 0.94) / bRate) * 1.15 * slubLoft, 0.032, hddp.reachMm * 1.35);

        const isF2 = hash2D(hi * 5.3, 73) >= (blendPct / 100);
        const hOpt = isF2 ? f2 : f1;
        const hCol = pickFiberColor(pi, hi + 500, zRoot, hOpt);
        const tipCol = [
          clamp(hCol[0] * 1.12 + 0.06, 0, 1),
          clamp(hCol[1] * 1.12 + 0.06, 0, 1),
          clamp(hCol[2] * 1.12 + 0.06, 0, 1)
        ];
        const hFlow = (hash2D(hi, 83) > 0.25 ? 1 : -1) * (ply > 1 ? plyDir : singleDir);
        const zRun = hFlow * hLen * (isLoop ? (1.8 + 1.5 * hash2D(hi, 89)) : (0.55 + 0.75 * hash2D(hi, 89)));
        const curlSign = (hash2D(hi, 97) - 0.5) * 2 * hOpt.curl;
        const tangX = -nrY, tangY = nrX;
        const hwBase = clamp(rSingle * (isZone2 ? 0.020 : 0.017), 0.0022, 0.0064);
        const hairKind = hOpt.kindCode + 0.5;

        let prevL = null, prevR = null;
        for (let hs = 0; hs <= hSegs; hs++) {
          const t = hs / hSegs;
          const radialOut = isLoop
            ? (rRoot + hLen * Math.sin(PI * t) * 0.78)
            : (rRoot + hLen * (0.68 * t + 0.32 * Math.sin(t * PI * 0.86)));
          const curlOff = isLoop
            ? (curlSign * hLen * 0.22 * Math.sin(PI * t))
            : (curlSign * hLen * 0.48 * t * t);
          const hx = plyCx[pOff + si] + nrX * radialOut + tangX * curlOff;
          const hy = plyCy[pOff + si] + nrY * radialOut + tangY * curlOff;
          const hz = isLoop
            ? (zRoot + zRun * (t - 0.5))
            : (zRoot + zRun * t * (0.65 + 0.35 * Math.sin(t * 2.4 + hi)));
          const hw = isLoop ? (hwBase * (0.72 + 0.28 * Math.sin(PI * t))) : (hwBase * (1 - 0.72 * t));
          const tx = nrX * (isLoop ? Math.cos(PI * t) * 0.8 : 0.65) + tangX * curlSign * 0.32;
          const ty = nrY * (isLoop ? Math.cos(PI * t) * 0.8 : 0.65) + tangY * curlSign * 0.32;
          const tz = zRun / Math.max(0.04, hLen);
          const tl = Math.hypot(tx, ty, tz) || 1;
          const shadeT = isLoop ? Math.sin(PI * t) : t;
          const cR = lerp(hCol[0], tipCol[0], shadeT);
          const cG = lerp(hCol[1], tipCol[1], shadeT);
          const cB = lerp(hCol[2], tipCol[2], shadeT);
          const bOffX = tangX * hw, bOffY = tangY * hw;
          const curL = [hx - bOffX, hy - bOffY, hz, nrX, nrY, 0.15, tx / tl, ty / tl, tz / tl, cR, cG, cB, hOpt.specGain * 1.15, hOpt.specPow, Math.max(0.28, hOpt.velvet), hairKind, lerp(0.80, 1.0, shadeT), isLoop ? t * 0.5 : t, -1];
          const curR = [hx + bOffX, hy + bOffY, hz, nrX, nrY, 0.15, tx / tl, ty / tl, tz / tl, cR, cG, cB, hOpt.specGain * 1.15, hOpt.specPow, Math.max(0.28, hOpt.velvet), hairKind, lerp(0.80, 1.0, shadeT), isLoop ? t * 0.5 : t, 1];
          if (prevL && prevR) b.pushQuad(prevL, prevR, curR, curL);
          prevL = curL;
          prevR = curR;
        }
        hairCount++;
      }
    }

    return b.finalize(strandCount, hairCount);
  }

  // =========================================================================
  // 6. WebGL2 Shaders (#version 300 es) — Marschner + Shadows + Floor + Accum
  // =========================================================================
  const SHADOW_SIZE = 2048;

  const SHADOW_VERT_SRC = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 4) in vec4 aFiberParams;
  layout(location = 6) in vec2 aUv;
  uniform mat4 uLightVP;
  out float vRawKind;
  out vec2 vUv;
  void main() {
    vRawKind = aFiberParams.w;
    vUv = aUv;
    gl_Position = uLightVP * vec4(aPos, 1.0);
  }`;

  const SHADOW_FRAG_SRC = `#version 300 es
  precision highp float;
  in float vRawKind;
  in vec2 vUv;
  void main() {
    bool isCloth = vRawKind < -0.5;
    if (!isCloth && fract(vRawKind) > 0.25) {
      float tipFade = 1.0 - smoothstep(0.60, 1.0, vUv.x);
      float sideFade = 1.0 - smoothstep(0.45, 1.0, abs(vUv.y));
      if (tipFade * sideFade < 0.25) discard;
    }
  }`;

  const FIBER_VERT_SRC = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in vec3 aTangent;
  layout(location = 3) in vec3 aColor;
  layout(location = 4) in vec4 aFiberParams;
  layout(location = 5) in float aAO;
  layout(location = 6) in vec2 aUv;

  uniform mat4 uViewProj;
  uniform mat4 uLightVP;
  uniform vec3 uCamPos;

  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec3 vTangent;
  out vec3 vColor;
  out vec4 vFiberParams;
  out float vAO;
  out vec2 vUv;
  out vec3 vViewDir;
  out vec4 vLightPos;

  void main() {
    vWorldPos = aPos;
    vNormal = aNormal;
    vTangent = aTangent;
    vColor = aColor;
    vFiberParams = aFiberParams;
    vAO = aAO;
    vUv = aUv;
    vViewDir = normalize(uCamPos - aPos);
    vLightPos = uLightVP * vec4(aPos, 1.0);
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }`;

  const FIBER_FRAG_SRC = `#version 300 es
  precision highp float;
  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec3 vTangent;
  in vec3 vColor;
  in vec4 vFiberParams;
  in float vAO;
  in vec2 vUv;
  in vec3 vViewDir;
  in vec4 vLightPos;

  uniform vec3 uLightDir;
  uniform vec3 uFillDir;
  uniform float uIsLight;
  uniform float uGrain;
  uniform float uSpecScale;
  uniform vec3 uLightTint;
  uniform sampler2D uShadowMap;
  uniform float uUseShadow;
  uniform sampler2D uPatternTex;
  uniform float uUsePatternTex;
  uniform sampler2D uNormalTex;
  uniform float uUseNormalTex;
  uniform float uUseAnisoMap;
  uniform float uColorRenderMode;
  uniform float uUseWeaveMask;
  uniform float uNeutralD65;
  uniform sampler2D uWeaveMaskTex;
  uniform sampler2D uWarpColorTex;
  uniform sampler2D uWeftColorTex;
  uniform vec2 uPatternRepeatMm;

  out vec4 fragColor;

  vec3 toLin(vec3 srgb) {
    vec3 c = clamp(srgb, vec3(0.0), vec3(1.0));
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(lo, hi, step(vec3(0.04045), c));
  }
  vec3 toSrgb(vec3 lin) {
    vec3 c = clamp(lin, vec3(0.0), vec3(1.0));
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }
  vec3 sampleYarnStripLinAA(sampler2D tex, float uvCoord, float uvDeriv) {
    int tw = textureSize(tex, 0).x;
    if (tw <= 0) return vec3(0.5);
    float u = clamp(uvCoord, 0.0, 1.0);
    float pos = u * float(tw);
    float fw = max(1e-5, uvDeriv) * float(tw);
    // Smooth Nyquist pre-filter: crisp individual yarns when zoomed in, zero curved moire on 1x1 at full motif
    float halfW = max(0.5 * fw, 0.55 * smoothstep(0.28, 0.72, fw) + 0.45 * smoothstep(0.55, 1.05, fw));
    float width = 2.0 * halfW;
    vec3 mipLin = toLin(clamp(texture(tex, vec2(u, 0.5)).rgb, 0.0, 1.0));
    if (width >= 15.0) return mipLin;
    float p0 = pos - halfW;
    float p1 = pos + halfW;
    int i0 = int(floor(p0));
    int i1 = int(floor(p1));
    vec3 sum = vec3(0.0);
    float wSum = 0.0;
    for (int k = 0; k < 16; k++) {
      int idx = i0 + k;
      if (idx > i1) break;
      float lo = max(p0, float(idx));
      float hi = min(p1, float(idx + 1));
      float w = max(0.0, hi - lo);
      if (w > 0.0) {
        int cIdx = clamp(idx, 0, tw - 1);
        vec3 s = clamp(texelFetch(tex, ivec2(cIdx, 0), 0).rgb, 0.0, 1.0);
        sum += toLin(s) * w;
        wSum += w;
      }
    }
    vec3 boxLin = wSum > 1e-5 ? (sum / wSum) : mipLin;
    return mix(boxLin, mipLin, smoothstep(10.0, 15.0, width));
  }
  vec3 acesTone(vec3 x) {
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float sampleShadow12(vec4 lp, float ndotl) {
    if (uUseShadow < 0.5) return 1.0;
    vec3 proj = lp.xyz / max(1e-5, lp.w);
    proj = proj * 0.5 + 0.5;
    if (proj.x <= 0.0 || proj.x >= 1.0 || proj.y <= 0.0 || proj.y >= 1.0 || proj.z <= 0.0 || proj.z >= 1.0) return 1.0;
    float bias = max(0.0055, 0.015 * (1.0 - max(0.0, ndotl)));
    float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    float ca = cos(ang), sa = sin(ang);
    float rad = 1.35 / 2048.0;
    float lit = 0.0;
    for (int i = 0; i < 12; i++) {
      float r = sqrt((float(i) + 0.5) / 12.0) * rad;
      float th = float(i) * 2.3999632;
      vec2 d = vec2(cos(th), sin(th));
      vec2 o = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca) * r;
      lit += (proj.z - bias <= texture(uShadowMap, proj.xy + o).r) ? 1.0 : 0.0;
    }
    return mix(0.46, 1.0, lit / 12.0);
  }

  void main() {
    float rawKind = vFiberParams.w;
    bool isProp = rawKind < -1.5;
    bool isCloth = !isProp && rawKind < -0.5;
    float isHair = (!isCloth && !isProp && fract(rawKind) > 0.25) ? 1.0 : 0.0;
    float kindCode = (isCloth || isProp) ? 0.0 : floor(rawKind + 0.01);

    // Smooth anti-aliased edge fade on tapered hairs & solid alpha on cloth/ribbons
    float edgeDist = abs(vUv.y);
    float alpha = 1.0;
    if (isHair > 0.5) {
      float tipFade = 1.0 - smoothstep(0.65, 1.0, vUv.x);
      float sideFade = 1.0 - smoothstep(0.45, 1.0, edgeDist);
      alpha = tipFade * sideFade;
      if (alpha < 0.08) discard;
    }

    vec3 N = normalize(vNormal);
    vec3 T = normalize(vTangent);
    vec3 V = normalize(vViewDir);
    if (!gl_FrontFacing || dot(N, V) < 0.0) N = -N;

    // Evaluate screen-space derivatives in uniform control flow for driver-safe mip/normal AA
    vec2 patUv = vec2(
      vUv.x / max(0.05, uPatternRepeatMm.x),
      vUv.y / max(0.05, uPatternRepeatMm.y)
    );
    float uvStep = max(fwidth(vUv.x), fwidth(vUv.y));
    float patDerivX = length(vec2(dFdx(patUv.x), dFdy(patUv.x)));
    float patDerivY = length(vec2(dFdx(patUv.y), dFdy(patUv.y)));
    float patFootprint = max(patDerivX, patDerivY);
    vec2 normSize = uUseNormalTex > 0.5 ? vec2(textureSize(uNormalTex, 0)) : vec2(1.0);
    float normTexFoot = max(patDerivX * normSize.x, patDerivY * normSize.y);
    bool useYarnDyedCloth = isCloth && uColorRenderMode > 0.5 && uUseWeaveMask > 0.5;
    vec4 wmSample = useYarnDyedCloth ? texture(uWeaveMaskTex, patUv) : vec4(0.0, 0.5, 1.0, 0.0);
    vec3 linWarp = useYarnDyedCloth ? sampleYarnStripLinAA(uWarpColorTex, patUv.x, patDerivX) : vec3(0.0);
    vec3 linWeft = useYarnDyedCloth ? sampleYarnStripLinAA(uWeftColorTex, patUv.y, patDerivY) : vec3(0.0);

    float fiberGroove = 1.0;
    float isSilk = (isCloth && vFiberParams.x > 0.40) ? 1.0 : ((kindCode > 2.5 && kindCode < 3.5) ? 1.0 : 0.0);
    float isWool = (isCloth && vFiberParams.z > 0.30) ? 1.0 : ((kindCode > 0.5 && kindCode < 1.5) ? 1.0 : 0.0);
    float isPoly = (isCloth && vFiberParams.x > 0.26 && vFiberParams.x <= 0.40) ? 1.0 : ((kindCode > 3.5 && kindCode < 4.5) ? 1.0 : 0.0);
    float isVisc = (isCloth && isSilk < 0.5 && vFiberParams.x > 0.22 && vFiberParams.y < 36.0) ? 1.0 : ((kindCode > 4.5 && kindCode < 5.5) ? 1.0 : 0.0);
    float isCotton = (isSilk < 0.5 && isWool < 0.5 && isPoly < 0.5 && isVisc < 0.5 && kindCode < 0.5) ? 1.0 : 0.0;

    if (isProp) {
      fiberGroove = 1.0;
    } else if (isCloth) {
      if (uUseNormalTex > 0.5) {
        vec4 ns = texture(uNormalTex, patUv);
        vec3 geomN = N;
        vec3 tRaw = T - geomN * dot(T, geomN);
        float tLen = length(tRaw);
        vec3 tNorm = tLen > 1e-4
          ? (tRaw / tLen)
          : normalize(cross(abs(geomN.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), geomN));
        vec3 bCross = cross(geomN, tNorm);
        float bLen = length(bCross);
        vec3 bNorm = bLen > 1e-4
          ? (bCross / bLen)
          : normalize(cross(abs(tNorm.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), tNorm));
        if (uUseAnisoMap > 0.5) {
          // Rotate Marschner fiber tangent by local Jacquard float orientation (0=warp/wale, 1=weft/head-sinker, 0.5=diagonal)
          float anisoOrient = useYarnDyedCloth ? wmSample.a : ns.a;
          vec3 rotT = mix(tNorm, bNorm, clamp(anisoOrient, 0.0, 1.0));
          float rotTLen = length(rotT);
          T = rotTLen > 1e-4 ? (rotT / rotTLen) : tNorm;
        }
        // Attenuate Jacquard micro-normal strength when sub-pixel to prevent curved specular moire rings
        float normalFade = (uUseAnisoMap > 0.5)
          ? ((1.0 - smoothstep(0.18, 0.65, patFootprint)) * mix(1.0, 0.22, smoothstep(0.35, 1.35, normTexFoot)))
          : (1.0 - smoothstep(0.035, 0.16, patFootprint));
        float normalBase = (uUseAnisoMap > 0.5)
          ? (isSilk > 0.5 ? 0.42 : (isWool > 0.5 ? 0.68 : 0.58))
          : (isSilk > 0.5 ? 0.32 : (isWool > 0.5 ? 0.62 : 0.50));
        float normalStrength = normalBase * normalFade;
        if (normalStrength > 0.004) {
          vec3 tsN = ns.xyz * 2.0 - 1.0;
          tsN.xy *= normalStrength;
          tsN.z = max(0.15, tsN.z);
          N = normalize(tNorm * tsN.x + bNorm * tsN.y + geomN * tsN.z);
        }
      } else {
        // Smooth anti-aliased cloth micro-relief fallback (fades completely at drape viewing distance)
        vec3 B = normalize(cross(N, T) + vec3(1e-5));
        float freq = isSilk > 0.5 ? 28.0 : 18.0;
        float amp = isSilk > 0.5 ? 0.016 : (isWool > 0.5 ? 0.08 : 0.045);
        float pxPerCycle = 6.2831853 / max(1e-5, freq * uvStep);
        float aaFade = (uUsePatternTex > 0.5) ? 0.0 : smoothstep(6.0, 15.0, pxPerCycle);
        if (aaFade > 0.005) {
          float wX = sin(vUv.x * freq);
          float wY = sin(vUv.y * freq);
          float cwX = cos(vUv.x * freq);
          float cwY = cos(vUv.y * freq);
          N = normalize(N + (T * (cwX * amp) + B * (cwY * amp)) * aaFade);
          float gDepth = isSilk > 0.5 ? 0.025 : 0.08;
          fiberGroove = mix(1.0, (1.0 - gDepth) + gDepth * max(abs(wX), abs(wY)), aaFade);
        }
      }
    } else {
      // Subtle micro-striation normal bump along fiber ribbon cross-axis (silk smooth triangular gloss!)
      vec3 B = normalize(cross(N, T) + vec3(1e-5));
      float striaAmp = isSilk > 0.5 ? 0.025 : (kindCode == 2.0 ? 0.18 : (kindCode == 5.0 ? 0.10 : 0.08));
      float striation = sin(vUv.y * 9.42478) * striaAmp;
      float ribCurve = vUv.y * (isHair > 0.5 ? 0.14 : (isSilk > 0.5 ? 0.48 : 0.46));
      N = normalize(N + B * (ribCurve + striation));
      fiberGroove = isHair > 0.5 ? 1.0 : (isSilk > 0.5 ? (0.85 + 0.15 * (1.0 - edgeDist * edgeDist)) : (0.70 + 0.30 * (1.0 - edgeDist * edgeDist)));
    }

    vec3 L = normalize(uLightDir);
    vec3 H = normalize(L + V);
    vec3 albedo;
    if (useYarnDyedCloth) {
      albedo = clamp(mix(linWeft, linWarp, clamp(wmSample.r, 0.0, 1.0)) * mix(0.76, 1.10, wmSample.g), 0.0, 1.0);
      fiberGroove = mix(0.74, 1.04, wmSample.b);
    } else {
      vec4 patSample = (isCloth && uUsePatternTex > 0.5)
        ? texture(uPatternTex, patUv)
        : vec4(vColor, 1.0);
      albedo = (isCloth && uUsePatternTex > 0.5) ? toLin(patSample.rgb) : toLin(vColor);
      if (isCloth && uUsePatternTex > 0.5) {
        fiberGroove = (uUseAnisoMap > 0.5)
          ? mix(0.78, 1.05, patSample.a)
          : mix(0.92, 1.03, patSample.a);
      }
    }

    // Smooth diffuse wrap matching 2D Studio Drape ((ndotl + 0.42) / 1.42 for cotton/wool/knit, tighter for silk)
    float ndotl = dot(N, L);
    float diffWrapAmt = isSilk > 0.5 ? 0.14 : (isPoly > 0.5 ? 0.28 : (isWool > 0.5 ? 0.48 : 0.42));
    float wrapDiff = clamp((ndotl + diffWrapAmt) / (1.0 + diffWrapAmt), 0.0, 1.0);
    float fillDiff = clamp((dot(N, normalize(uFillDir)) + 0.32) / 1.32, 0.0, 1.0);

    // Marschner dual-lobe (R crisp white softbox lobe + TRT broad colored pearlescent sheen)
    float shiftR = mix(-0.04, -0.10, isSilk + isVisc * 0.5 + isWool * 0.3);
    float shiftTRT = mix(0.07, 0.15, isSilk + isVisc * 0.5);
    vec3 tR = normalize(T + N * shiftR);
    vec3 tTRT = normalize(T + N * shiftTRT);

    float tDotH_R = clamp(dot(tR, H), -1.0, 1.0);
    float tDotH_TRT = clamp(dot(tTRT, H), -1.0, 1.0);
    float sinR = sqrt(max(0.0, 1.0 - tDotH_R * tDotH_R));
    float sinTRT = sqrt(max(0.0, 1.0 - tDotH_TRT * tDotH_TRT));

    // Procedural 3-softbox studio environment reflection (IBL) for unmistakable liquid silk vs matte cotton
    vec3 Rvec = reflect(-V, N);
    float anisoAlign = sqrt(max(0.0, 1.0 - pow(dot(T, Rvec), 2.0)));
    float boxTop = smoothstep(0.15, 0.88, Rvec.y) * smoothstep(-0.35, 0.65, Rvec.z);
    float boxLeft = smoothstep(0.20, 0.85, -Rvec.x) * smoothstep(-0.2, 0.7, Rvec.y + 0.35);
    float boxRim = pow(clamp(1.0 - abs(Rvec.z), 0.0, 1.0), 3.0) * (0.45 + 0.55 * clamp(Rvec.y + 0.4, 0.0, 1.0));
    vec3 studioEnv = vec3(1.0, 0.985, 0.96) * boxTop * 0.95
                   + vec3(0.72, 0.84, 1.0) * boxLeft * 0.55
                   + vec3(0.95, 0.97, 1.0) * boxRim * 0.48;
    bool isJacqSurf = isCloth && uUseAnisoMap > 0.5;
    float envStrength = isSilk > 0.5
                      ? (0.35 + 0.65 * anisoAlign) * (isJacqSurf ? 0.018 : 0.85)
                      : (isVisc > 0.5 ? (0.35 + 0.65 * anisoAlign) * (isJacqSurf ? 0.012 : 0.52)
                      : (isPoly > 0.5 ? (0.30 + 0.70 * anisoAlign) * (isJacqSurf ? 0.012 : 0.38)
                      : (isCotton > 0.5 || isWool > 0.5 ? (isJacqSurf ? (0.30 + 0.70 * anisoAlign) * 0.006 : 0.02) : (isJacqSurf ? 0.012 : 0.14))));

    // Screen-space Geometric Specular AA prevents sub-pixel highlight shimmer during motion
    float nVar = clamp(length(fwidth(N)) + 0.5 * length(fwidth(T)), 0.0, 0.75);
    float specPowRaw = max(4.0, vFiberParams.y);
    float specPow = max(4.0, specPowRaw / (1.0 + nVar * specPowRaw * 0.26));
    float specEnergy = sqrt(specPow / specPowRaw);
    float specPowEff = isJacqSurf ? max(specPow * 1.8, isSilk > 0.5 ? 36.0 : 24.0) : specPow;
    float trtPowEff = isJacqSurf ? max(18.0, specPowEff * 0.62) : max(4.0, specPow * 0.38);
    float anisoGainMul = isJacqSurf ? (isSilk > 0.5 ? 0.14 : (isCotton > 0.5 ? 0.08 : 0.10)) : (isHair < 0.5 ? 0.78 : 1.0);
    float specGain = vFiberParams.x * uSpecScale * specEnergy * anisoGainMul;
    float velvet = vFiberParams.z;

    float lobeR = pow(sinR, specPowEff) * specGain * (0.30 + 0.70 * max(0.0, ndotl));
    float trtWeight = isSilk > 0.5
      ? (isJacqSurf ? 0.10 : 1.15)
      : (isVisc > 0.5 ? (isJacqSurf ? 0.08 : 0.78)
      : (isCotton > 0.5 ? (isJacqSurf ? 0.05 : 0.18) : (isJacqSurf ? 0.08 : 0.42)));
    float lobeTRT = pow(sinTRT, trtPowEff) * specGain * trtWeight;

    // Grazing Fresnel sheen + crisp cylindrical limb darkening on 3D yarn tubes so crossing yarns never fuse into Y/T joints
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, isSilk > 0.5 ? 2.1 : (isCloth ? 2.8 : 2.5));
    float backTrans = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0) * (isCotton > 0.5 ? 0.14 : (isWool > 0.5 ? 0.22 : 0.26));
    float yarnLimb = (!isCloth && !isProp && isHair < 0.5 && isSilk < 0.5) ? (0.56 + 0.44 * pow(ndotv, 0.52)) : 1.0;

    float ao = clamp(vAO, 0.20, 1.08) * fiberGroove * yarnLimb;

    // Calibrated studio balance matching 2D Studio Drape & Mini-Map color saturation
    float shadow = sampleShadow12(vLightPos, ndotl);
    float diffScale = isJacqSurf ? 0.90 : (isSilk > 0.5 ? 0.64 : (isCloth ? (isWool > 0.5 ? 0.74 : 0.72) : (isWool > 0.5 ? 0.78 : 0.74)));
    vec3 amb = isJacqSurf
      ? mix(vec3(0.055), vec3(0.090), uIsLight)
      : (isCloth
          ? mix(vec3(0.130), vec3(0.170), uIsLight)
          : mix(vec3(0.065, 0.072, 0.088), vec3(0.11, 0.118, 0.132), uIsLight));
    if (isSilk > 0.5 && !isJacqSurf) amb *= 0.65;
    float fillScale = isJacqSurf ? 0.65 : (isSilk > 0.5 ? 0.55 : 1.0);
    vec3 diffCol = albedo * (amb + uLightTint * (diffScale * wrapDiff * shadow) + vec3(0.13) * fillDiff * fillScale);
    vec3 specRCol = mix(vec3(1.0), uLightTint, 0.45) * lobeR * (isJacqSurf ? (isSilk > 0.5 ? 0.12 : 0.06) : (isSilk > 0.5 ? 1.32 : (isCotton > 0.5 ? 0.35 : 0.62)));
    vec3 trtTint = isJacqSurf
      ? mix(albedo * 1.10, vec3(1.0, 0.97, 0.94), isSilk > 0.5 ? 0.14 : 0.08)
      : (isSilk > 0.5 ? mix(albedo * 1.55 + vec3(0.28, 0.24, 0.22), vec3(1.0, 0.96, 0.92), 0.38) : mix(albedo * 1.25 + vec3(0.04), uLightTint, 0.20));
    vec3 specTRTCol = trtTint * lobeTRT * (isJacqSurf ? (isSilk > 0.5 ? 0.10 : 0.05) : (isSilk > 0.5 ? 1.22 : (isCotton > 0.5 ? 0.30 : 0.56)));
    vec3 iblCol = (isJacqSurf ? mix(albedo, vec3(1.0), isSilk > 0.5 ? 0.18 : 0.12) : mix(albedo * 0.9 + vec3(0.18), vec3(1.0), isSilk > 0.5 ? 0.42 : 0.55)) * studioEnv * envStrength * (0.28 + 0.72 * fresnel) * mix(0.60, 1.0, shadow);
    vec3 rimCol = (isSilk > 0.5 ? (isJacqSurf ? mix(albedo, vec3(0.98, 0.96, 0.92), 0.20) : mix(albedo + vec3(0.10), vec3(0.98, 0.95, 0.92), 0.55)) : albedo * 1.15) * fresnel * (isJacqSurf ? (isSilk > 0.5 ? 0.03 : 0.015) : (isSilk > 0.5 ? 0.46 : velvet * 0.75)) * (0.35 + 0.65 * ao);
    vec3 sssCol = albedo * uLightTint * backTrans * (0.35 + 0.65 * isHair);

    vec3 color;
    if (uNeutralD65 > 0.5) {
      // Exact un-tinted flat D65 linear albedo output for ΔE color-fidelity verification (spec=0, amb=0, rim=0, no ACES)
      vec3 baseLin = albedo;
      if (useYarnDyedCloth) {
        baseLin = clamp(mix(linWeft, linWarp, clamp(wmSample.r, 0.0, 1.0)), 0.0, 1.0);
      }
      color = toSrgb(baseLin);
    } else {
      color = (diffCol + rimCol + sssCol) * ao + (specRCol + specTRTCol) * shadow * clamp(vAO, 0.35, 1.05) + iblCol * clamp(vAO, 0.35, 1.05);
      if (isJacqSurf) {
        color = clamp(mix(acesTone(color * 1.02), color, 0.55), 0.0, 1.0);
      } else if (isCloth && isSilk < 0.5 && !isProp) {
        color = mix(acesTone(color * 0.94), clamp(color * 0.92, 0.0, 1.0), 0.45);
      } else {
        color = acesTone(color * (isSilk > 0.5 ? 0.96 : 0.90));
      }
      color = toSrgb(color);
    }

    // Optional subtle photographic film grain
    if (uGrain > 0.001) {
      color += (hash12(gl_FragCoord.xy) - 0.5) * uGrain;
    }

    fragColor = vec4(clamp(color, 0.0, 1.0), alpha);
  }`;

  const FLOOR_VERT_SRC = `#version 300 es
  precision highp float;
  uniform mat4 uViewProj;
  uniform mat4 uLightVP;
  uniform vec3 uFloorCenter;
  uniform float uFloorRadius;
  out vec2 vLocal;
  out vec4 vLightPos;
  void main() {
    const vec2 corners[6] = vec2[6](
      vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
      vec2(-1.0, -1.0), vec2(1.0,  1.0), vec2(-1.0, 1.0)
    );
    vec2 c = corners[gl_VertexID];
    vLocal = c;
    vec3 wp = uFloorCenter + vec3(c.x * uFloorRadius, 0.0, c.y * uFloorRadius);
    vLightPos = uLightVP * vec4(wp, 1.0);
    gl_Position = uViewProj * vec4(wp, 1.0);
  }`;

  const FLOOR_FRAG_SRC = `#version 300 es
  precision highp float;
  in vec2 vLocal;
  in vec4 vLightPos;
  uniform sampler2D uShadowMap;
  uniform float uUseShadow;
  uniform float uIsLight;
  out vec4 fragColor;
  void main() {
    float r = length(vLocal);
    float radial = 1.0 - smoothstep(0.16, 0.94, r);
    if (radial <= 0.002) discard;
    float lit = 1.0;
    if (uUseShadow > 0.5) {
      vec3 proj = vLightPos.xyz / max(1e-5, vLightPos.w);
      proj = proj * 0.5 + 0.5;
      if (proj.x > 0.0 && proj.x < 1.0 && proj.y > 0.0 && proj.y < 1.0 && proj.z > 0.0 && proj.z < 1.0) {
        float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
        float ca = cos(ang), sa = sin(ang);
        float rad = 2.4 / 2048.0;
        float bias = 0.0020;
        float sum = 0.0;
        for (int i = 0; i < 12; i++) {
          float rr = sqrt((float(i) + 0.5) / 12.0) * rad;
          float th = float(i) * 2.3999632;
          vec2 d = vec2(cos(th), sin(th));
          vec2 o = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca) * rr;
          sum += (proj.z - bias <= texture(uShadowMap, proj.xy + o).r) ? 1.0 : 0.0;
        }
        lit = sum / 12.0;
      }
    }
    float shOcc = 1.0 - lit;
    float baseGlow = (1.0 - smoothstep(0.0, 0.58, r));
    vec3 surfCol = mix(
      mix(vec3(0.055, 0.072, 0.105), vec3(0.008, 0.011, 0.018), clamp(shOcc * 1.15, 0.0, 1.0)),
      mix(vec3(0.86, 0.89, 0.93), vec3(0.26, 0.31, 0.39), clamp(shOcc * 1.05, 0.0, 1.0)),
      uIsLight
    );
    float alpha = radial * (baseGlow * (uIsLight > 0.5 ? 0.12 : 0.14) + shOcc * (uIsLight > 0.5 ? 0.38 : 0.58));
    fragColor = vec4(surfCol, clamp(alpha, 0.0, 0.72));
  }`;

  const ACCUM_FRAG_SRC = `#version 300 es
  precision highp float;
  uniform sampler2D uTex;
  uniform float uDiv;
  out vec4 fragColor;
  void main() {
    vec3 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb;
    fragColor = vec4(c / max(1.0, uDiv), 1.0);
  }`;

  const BG_VERT_SRC = `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
  }`;

  const BG_FRAG_SRC = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform float uIsLight;
  out vec4 fragColor;
  void main() {
    vec2 d = vUv - vec2(0.5, 0.56);
    float r = length(d * vec2(1.0, 1.15));
    vec3 darkCenter = vec3(0.085, 0.112, 0.158);
    vec3 darkEdge = vec3(0.028, 0.036, 0.056);
    vec3 lightCenter = vec3(0.965, 0.974, 0.986);
    vec3 lightEdge = vec3(0.845, 0.875, 0.918);
    vec3 darkBg = mix(darkCenter, darkEdge, smoothstep(0.05, 0.82, r));
    vec3 lightBg = mix(lightCenter, lightEdge, smoothstep(0.05, 0.85, r));
    vec3 col = mix(darkBg, lightBg, uIsLight);
    // Subtle horizon shelf glow
    float floorFade = smoothstep(0.32, 0.0, vUv.y);
    col = mix(col, mix(vec3(0.015, 0.020, 0.032), vec3(0.76, 0.80, 0.86), uIsLight), floorFade * 0.45);
    fragColor = vec4(col, 1.0);
  }`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'unknown compile error';
      gl.deleteShader(sh);
      return { error: log };
    }
    return { shader: sh };
  }

  function linkProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    if (vs.error) return { error: 'VS: ' + vs.error };
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (fs.error) { gl.deleteShader(vs.shader); return { error: 'FS: ' + fs.error }; }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs.shader);
    gl.attachShader(prog, fs.shader);
    gl.linkProgram(prog);
    gl.deleteShader(vs.shader);
    gl.deleteShader(fs.shader);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'unknown link error';
      gl.deleteProgram(prog);
      return { error: 'LINK: ' + log };
    }
    return { program: prog };
  }

  // =========================================================================
  // 7. Smooth Inertial Damped Orbit / Pan / Zoom / Pinch Controller
  // =========================================================================
  function attachOrbitControls(canvas, onChange, initial, opts) {
    const options = (initial && typeof initial.onSettle === 'function' && !opts) ? initial : (opts || {});
    const initPatch = (initial && typeof initial.onSettle === 'function' && !opts) ? {} : (initial || {});
    const baseCfg = {
      yaw: 0.48,
      pitch: 0.22,
      distance: 4.8,
      target: [0, 0, 0],
      minDist: 0.8,
      maxDist: 280
    };
    const orbit = Object.assign({}, baseCfg, initPatch);
    orbit.target = Array.isArray(orbit.target) ? orbit.target.slice() : [0, 0, 0];
    const goal = Object.assign({}, orbit);
    goal.target = orbit.target.slice();

    let dragging = false, panMode = false, lastX = 0, lastY = 0;
    let dampingRaf = 0, lastTickTs = 0;
    const activePtrs = new Map();
    let pinchStartDist = 0, pinchStartGoalDist = orbit.distance;
    let pinchStartMid = null;
    const FOV_TAN = Math.tan(20 * PI / 180);

    const getCamBasis = (yaw, pitch) => {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const sy = Math.sin(yaw), cy = Math.cos(yaw);
      // forward from eye -> target
      const fx = -cp * sy, fy = -sp, fz = -cp * cy;
      // right = normalize(cross(forward, worldUp(0,1,0))) = (cy, 0, -sy)
      const rx = cy, ry = 0, rz = -sy;
      // up = cross(right, forward)
      const ux = ry * fz - rz * fy;
      const uy = rz * fx - rx * fz;
      const uz = rx * fy - ry * fx;
      const ul = Math.hypot(ux, uy, uz) || 1;
      return { fx, fy, fz, rx, ry, rz, ux: ux / ul, uy: uy / ul, uz: uz / ul };
    };

    const panByPixels = (dx, dy, refDist) => {
      const h = Math.max(1, (canvas.getBoundingClientRect ? canvas.getBoundingClientRect().height : canvas.height) || 400);
      const worldPerPx = (2 * Math.max(0.05, refDist) * FOV_TAN) / h;
      const b = getCamBasis(goal.yaw, goal.pitch);
      goal.target[0] += (-b.rx * dx + b.ux * dy) * worldPerPx;
      goal.target[1] += (-b.ry * dx + b.uy * dy) * worldPerPx;
      goal.target[2] += (-b.rz * dx + b.uz * dy) * worldPerPx;
    };

    const raf = typeof root.requestAnimationFrame === 'function' ? root.requestAnimationFrame.bind(root) : (fn => setTimeout(() => fn(Date.now()), 16));
    const caf = typeof root.cancelAnimationFrame === 'function' ? root.cancelAnimationFrame.bind(root) : clearTimeout;

    const cancelDamping = () => {
      if (dampingRaf) { caf(dampingRaf); dampingRaf = 0; }
      lastTickTs = 0;
    };

    const stepDamping = (ts) => {
      dampingRaf = 0;
      const now = ts || Date.now();
      const dtSec = lastTickTs > 0 ? clamp((now - lastTickTs) / 1000, 0.004, 0.06) : (1 / 60);
      lastTickTs = now;
      const alpha = clamp(1 - Math.exp(-dtSec * 20), 0.12, 0.65);

      const dYaw = goal.yaw - orbit.yaw;
      const dPitch = goal.pitch - orbit.pitch;
      const dDist = goal.distance - orbit.distance;
      const dTx = goal.target[0] - orbit.target[0];
      const dTy = goal.target[1] - orbit.target[1];
      const dTz = goal.target[2] - orbit.target[2];
      const maxDelta = Math.max(
        Math.abs(dYaw), Math.abs(dPitch), Math.abs(dDist) / Math.max(1, orbit.distance),
        Math.abs(dTx) / Math.max(1, orbit.distance), Math.abs(dTy) / Math.max(1, orbit.distance), Math.abs(dTz) / Math.max(1, orbit.distance)
      );

      if (maxDelta < 1e-4 && !dragging) {
        orbit.yaw = goal.yaw;
        orbit.pitch = goal.pitch;
        orbit.distance = goal.distance;
        orbit.target[0] = goal.target[0];
        orbit.target[1] = goal.target[1];
        orbit.target[2] = goal.target[2];
        lastTickTs = 0;
        if (onChange) onChange(orbit);
        if (typeof options.onSettle === 'function') options.onSettle(orbit);
        return;
      }

      orbit.yaw += dYaw * alpha;
      orbit.pitch += dPitch * alpha;
      orbit.distance += dDist * alpha;
      orbit.target[0] += dTx * alpha;
      orbit.target[1] += dTy * alpha;
      orbit.target[2] += dTz * alpha;
      if (onChange) onChange(orbit);
      dampingRaf = raf(stepDamping);
    };

    const kickDamping = () => {
      if (!dampingRaf) dampingRaf = raf(stepDamping);
    };

    const onDown = (e) => {
      activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePtrs.size === 2) {
        const pts = Array.from(activePtrs.values());
        pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pinchStartGoalDist = goal.distance;
        pinchStartMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        dragging = false;
        return;
      }
      dragging = true;
      panMode = e.button === 1 || e.button === 2 || e.shiftKey;
      lastX = e.clientX; lastY = e.clientY;
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
    };
    const onMove = (e) => {
      if (activePtrs.has(e.pointerId)) activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePtrs.size === 2 && pinchStartDist > 4) {
        const pts = Array.from(activePtrs.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        if (dist > 4) {
          goal.distance = clamp(pinchStartGoalDist * (pinchStartDist / dist), orbit.minDist, orbit.maxDist);
        }
        if (pinchStartMid) {
          panByPixels(mid.x - pinchStartMid.x, mid.y - pinchStartMid.y, goal.distance);
        }
        pinchStartMid = mid;
        kickDamping();
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (panMode) {
        panByPixels(dx, dy, goal.distance);
      } else {
        goal.yaw -= dx * 0.0075;
        goal.pitch = clamp(goal.pitch + dy * 0.0075, -1.52, 1.52);
      }
      kickDamping();
    };
    const onUp = (e) => {
      if (e && e.pointerId !== undefined) activePtrs.delete(e.pointerId);
      if (activePtrs.size < 2) { pinchStartDist = 0; pinchStartMid = null; }
      if (activePtrs.size === 0) dragging = false;
      else if (activePtrs.size === 1) {
        const rem = activePtrs.values().next().value;
        lastX = rem.x; lastY = rem.y;
        dragging = true;
      }
    };
    const onWheel = (e) => {
      e.preventDefault();
      const prevDist = goal.distance;
      const factor = Math.exp(clamp(e.deltaY, -120, 120) * 0.0016);
      const nextDist = clamp(prevDist * factor, orbit.minDist, orbit.maxDist);
      const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      if (rect && rect.width > 4 && rect.height > 4 && Math.abs(nextDist - prevDist) > 1e-5) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = 1 - ((e.clientY - rect.top) / rect.height) * 2;
        const aspect = rect.width / rect.height;
        const b = getCamBasis(goal.yaw, goal.pitch);
        const shift = prevDist - nextDist;
        const ox = nx * aspect * FOV_TAN;
        const oy = ny * FOV_TAN;
        goal.target[0] += (b.rx * ox + b.ux * oy) * shift;
        goal.target[1] += (b.ry * ox + b.uy * oy) * shift;
        goal.target[2] += (b.rz * ox + b.uz * oy) * shift;
      }
      goal.distance = nextDist;
      kickDamping();
    };
    const onDblClick = (e) => {
      if (typeof options.onPickPivot === 'function') {
        const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
        if (!rect || rect.width < 2 || rect.height < 2) return;
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = 1 - ((e.clientY - rect.top) / rect.height) * 2;
        const pt = options.onPickPivot(nx, ny, rect.width / rect.height);
        if (Array.isArray(pt) && pt.length === 3 && pt.every(Number.isFinite)) {
          goal.target[0] = pt[0]; goal.target[1] = pt[1]; goal.target[2] = pt[2];
          kickDamping();
        }
      }
    };
    const onCtx = (e) => e.preventDefault();

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('lostpointercapture', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('contextmenu', onCtx);

    return {
      orbit,
      goal,
      set(patch, immediate = true) {
        if (immediate !== false) cancelDamping();
        const t = patch && Array.isArray(patch.target) ? patch.target.slice() : null;
        Object.assign(goal, patch);
        if (t) goal.target = t.slice();
        if (immediate !== false) {
          Object.assign(orbit, patch);
          if (t) orbit.target = t.slice();
          if (onChange) onChange(orbit);
        } else {
          kickDamping();
        }
      },
      dispose() {
        cancelDamping();
        activePtrs.clear();
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
        canvas.removeEventListener('lostpointercapture', onUp);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('dblclick', onDblClick);
        canvas.removeEventListener('contextmenu', onCtx);
      }
    };
  }

  // =========================================================================
  // 8. Reusable WebGL2 Engine Instance
  // =========================================================================
  function createEngine(canvas, opts) {
    const options = opts || {};
    let gl = null;
    try {
      gl = canvas && canvas.getContext ? canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        preserveDrawingBuffer: true
      }) : null;
    } catch (err) {
      return { supported: false, reason: String(err) };
    }
    if (!gl) return { supported: false, reason: 'WebGL2 unavailable in this browser/context.' };

    const fiberLink = linkProgram(gl, FIBER_VERT_SRC, FIBER_FRAG_SRC);
    if (fiberLink.error) {
      console.error('[TextileWebGL2] Fiber shader error:', fiberLink.error);
      return { supported: false, reason: fiberLink.error };
    }
    const bgLink = linkProgram(gl, BG_VERT_SRC, BG_FRAG_SRC);
    if (bgLink.error) {
      gl.deleteProgram(fiberLink.program);
      console.error('[TextileWebGL2] Backdrop shader error:', bgLink.error);
      return { supported: false, reason: bgLink.error };
    }
    const shadowLink = linkProgram(gl, SHADOW_VERT_SRC, SHADOW_FRAG_SRC);
    const floorLink = linkProgram(gl, FLOOR_VERT_SRC, FLOOR_FRAG_SRC);
    const accumLink = linkProgram(gl, BG_VERT_SRC, ACCUM_FRAG_SRC);
    if (shadowLink.error) console.warn('[TextileWebGL2] Shadow shader disabled:', shadowLink.error);
    if (floorLink.error) console.warn('[TextileWebGL2] Floor shader disabled:', floorLink.error);
    if (accumLink.error) console.warn('[TextileWebGL2] Accum shader disabled:', accumLink.error);

    const fiberProg = fiberLink.program;
    const bgProg = bgLink.program;
    const shadowProg = shadowLink.error ? null : shadowLink.program;
    const floorProg = floorLink.error ? null : floorLink.program;
    const accumProg = accumLink.error ? null : accumLink.program;

    const uFiber = {
      viewProj: gl.getUniformLocation(fiberProg, 'uViewProj'),
      lightVP: gl.getUniformLocation(fiberProg, 'uLightVP'),
      camPos: gl.getUniformLocation(fiberProg, 'uCamPos'),
      lightDir: gl.getUniformLocation(fiberProg, 'uLightDir'),
      fillDir: gl.getUniformLocation(fiberProg, 'uFillDir'),
      isLight: gl.getUniformLocation(fiberProg, 'uIsLight'),
      grain: gl.getUniformLocation(fiberProg, 'uGrain'),
      specScale: gl.getUniformLocation(fiberProg, 'uSpecScale'),
      lightTint: gl.getUniformLocation(fiberProg, 'uLightTint'),
      shadowMap: gl.getUniformLocation(fiberProg, 'uShadowMap'),
      useShadow: gl.getUniformLocation(fiberProg, 'uUseShadow'),
      patternTex: gl.getUniformLocation(fiberProg, 'uPatternTex'),
      usePatternTex: gl.getUniformLocation(fiberProg, 'uUsePatternTex'),
      normalTex: gl.getUniformLocation(fiberProg, 'uNormalTex'),
      useNormalTex: gl.getUniformLocation(fiberProg, 'uUseNormalTex'),
      useAnisoMap: gl.getUniformLocation(fiberProg, 'uUseAnisoMap'),
      colorRenderMode: gl.getUniformLocation(fiberProg, 'uColorRenderMode'),
      useWeaveMask: gl.getUniformLocation(fiberProg, 'uUseWeaveMask'),
      neutralD65: gl.getUniformLocation(fiberProg, 'uNeutralD65'),
      weaveMaskTex: gl.getUniformLocation(fiberProg, 'uWeaveMaskTex'),
      warpColorTex: gl.getUniformLocation(fiberProg, 'uWarpColorTex'),
      weftColorTex: gl.getUniformLocation(fiberProg, 'uWeftColorTex'),
      patternRepeatMm: gl.getUniformLocation(fiberProg, 'uPatternRepeatMm')
    };
    const uBg = {
      isLight: gl.getUniformLocation(bgProg, 'uIsLight')
    };
    const uShadow = shadowProg ? {
      lightVP: gl.getUniformLocation(shadowProg, 'uLightVP')
    } : null;
    const uFloor = floorProg ? {
      viewProj: gl.getUniformLocation(floorProg, 'uViewProj'),
      lightVP: gl.getUniformLocation(floorProg, 'uLightVP'),
      floorCenter: gl.getUniformLocation(floorProg, 'uFloorCenter'),
      floorRadius: gl.getUniformLocation(floorProg, 'uFloorRadius'),
      shadowMap: gl.getUniformLocation(floorProg, 'uShadowMap'),
      useShadow: gl.getUniformLocation(floorProg, 'uUseShadow'),
      isLight: gl.getUniformLocation(floorProg, 'uIsLight')
    } : null;
    const uAccum = accumProg ? {
      tex: gl.getUniformLocation(accumProg, 'uTex'),
      div: gl.getUniformLocation(accumProg, 'uDiv')
    } : null;

    const bgVao = gl.createVertexArray();
    const vao = gl.createVertexArray();
    const buffers = {};
    const attrNames = ['pos', 'norm', 'tan', 'col', 'fiber', 'ao', 'uv'];
    attrNames.forEach((name, loc) => {
      buffers[name] = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, BUFFER_LAYOUT[name], gl.FLOAT, false, 0, 0);
    });
    gl.bindVertexArray(null);

    // 2048x2048 directional shadow map FBO
    let shadowFbo = null;
    let shadowTex = null;
    let shadowOk = false;
    if (shadowProg) {
      shadowFbo = gl.createFramebuffer();
      shadowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      shadowOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (!shadowOk) console.warn('[TextileWebGL2] Shadow FBO incomplete; shadows disabled.');
    }

    // Hardware-mipmapped + anisotropic cloth pattern & tangent-space normal textures
    const extAniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    const maxAniso = extAniso ? Math.min(8, gl.getParameter(extAniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;
    let patternGlTex = null;
    let hasPatternTex = false;
    let normalGlTex = null;
    let hasNormalTex = false;
    let hasAnisoMap = false;
    let weaveMaskGlTex = null;
    let hasWeaveMask = false;
    let warpColorGlTex = null;
    let warpColorTexW = 0;
    let weftColorGlTex = null;
    let weftColorTexW = 0;
    let colorRenderMode = 0.0; // 0.0=printed, 1.0=yarn_dyed
    let neutralD65 = 0.0;      // 0.0=studio, 1.0=neutral_d65
    let cachedPos = null;
    let patternRepeatMm = [10, 10];

    // Progressive Print-Still FBOs (created lazily on demand)
    const extColorFloat = gl.getExtension('EXT_color_buffer_float');
    let sceneFbo = null, sceneColorTex = null, sceneDepthRb = null;
    let accumFbo = null, accumTex = null, accumIsFloat = false;
    let accumW = 0, accumH = 0, accumCount = 0;
    let hasConvergedStill = false;
    let printToken = 0;
    let printRafId = 0;
    let printResolver = null;
    let disposed = false;

    function disposeAccumFbos() {
      if (sceneFbo) { gl.deleteFramebuffer(sceneFbo); sceneFbo = null; }
      if (sceneColorTex) { gl.deleteTexture(sceneColorTex); sceneColorTex = null; }
      if (sceneDepthRb) { gl.deleteRenderbuffer(sceneDepthRb); sceneDepthRb = null; }
      if (accumFbo) { gl.deleteFramebuffer(accumFbo); accumFbo = null; }
      if (accumTex) { gl.deleteTexture(accumTex); accumTex = null; }
      accumW = 0; accumH = 0; accumCount = 0;
      hasConvergedStill = false;
    }

    function ensureAccumFbos(w, h) {
      if (!accumProg) return false;
      if (sceneFbo && accumFbo && accumW === w && accumH === h) return true;
      disposeAccumFbos();

      sceneFbo = gl.createFramebuffer();
      sceneColorTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, sceneColorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      sceneDepthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneColorTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepthRb, 0);
      const sceneOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;

      accumFbo = gl.createFramebuffer();
      accumTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, accumTex);
      accumIsFloat = false;
      if (extColorFloat) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, accumFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, accumTex, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          accumIsFloat = true;
        }
      }
      if (!accumIsFloat) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, accumFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, accumTex, 0);
      }
      const accumOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      if (!sceneOk || !accumOk) {
        disposeAccumFbos();
        return false;
      }
      accumW = w;
      accumH = h;
      return true;
    }

    let vertCount = 0, triCount = 0, strandCount = 0, hairCount = 0;
    let currentBounds = { min: [-1, -1, -1], max: [1, 1, 1], center: [0, 0, 0], radius: 2.0 };
    let isDrapeMesh = false;
    let floorEnabled = options.floor !== undefined ? Boolean(options.floor) : true;
    let currentDof = options.dof !== undefined ? clamp(Number(options.dof) || 0, 0, 1) : 0.38;
    let isLight = Boolean(options.isLight);
    let grain = options.grain !== undefined ? Number(options.grain) : 0.0;
    let specScale = options.specScale !== undefined ? Number(options.specScale) : 1.0;
    let lightTint = [1.0, 0.99, 0.97];
    let lightDir = [-0.45, 0.62, 0.64];
    let orbit = { yaw: 0.48, pitch: 0.22, distance: 4.8, target: [0, 0, 0] };
    const matProj = new Float32Array(16);
    const matView = new Float32Array(16);
    const matVP = new Float32Array(16);
    const matLightProj = new Float32Array(16);
    const matLightView = new Float32Array(16);
    const matLightVP = new Float32Array(16);
    let lastRenderMs = 0;

    function halton(index, base) {
      let f = 1, r = 0, i = index;
      while (i > 0) {
        f /= base;
        r += f * (i % base);
        i = Math.floor(i / base);
      }
      return r;
    }

    function cancelPrintStill() {
      printToken++;
      hasConvergedStill = false;
      if (printRafId) {
        if (typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(printRafId);
        else clearTimeout(printRafId);
        printRafId = 0;
      }
      if (printResolver) {
        const res = printResolver;
        printResolver = null;
        res({ cancelled: true });
      }
    }

    function computeBoundsFromPos(posArr) {
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < posArr.length; i += 3) {
        const x = posArr[i], y = posArr[i + 1], z = posArr[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      if (!Number.isFinite(minX)) {
        return { min: [-1, -1, -1], max: [1, 1, 1], center: [0, 0, 0], radius: 2.0 };
      }
      return {
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
        center: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5],
        radius: Math.max(0.25, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5)
      };
    }

    function resize() {
      const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: canvas.width || 640, height: canvas.height || 360 };
      const dpr = Math.min(2, Math.max(1, (root.devicePixelRatio || 1)));
      const w = Math.max(2, Math.round((rect.width || 640) * dpr));
      const h = Math.max(2, Math.round((rect.height || 360) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        cancelPrintStill();
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      return { w, h, dpr };
    }

    function setSceneData(mesh) {
      cancelPrintStill();
      if (!mesh || !mesh.pos || !mesh.pos.length) {
        vertCount = triCount = strandCount = hairCount = 0;
        isDrapeMesh = false;
        currentBounds = { min: [-1, -1, -1], max: [1, 1, 1], center: [0, 0, 0], radius: 2.0 };
        return;
      }
      attrNames.forEach((name) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
        gl.bufferData(gl.ARRAY_BUFFER, mesh[name], gl.STATIC_DRAW);
      });
      vertCount = mesh.vertCount || Math.floor(mesh.pos.length / 3);
      cachedPos = mesh.pos;
      triCount = mesh.triCount || Math.floor(vertCount / 3);
      strandCount = mesh.strandCount || 0;
      hairCount = mesh.hairCount || 0;
      currentBounds = (mesh.bounds && mesh.bounds.radius > 0 && Array.isArray(mesh.bounds.min) && Array.isArray(mesh.bounds.center))
        ? {
            min: mesh.bounds.min.slice(),
            max: mesh.bounds.max.slice(),
            center: mesh.bounds.center.slice(),
            radius: Math.max(0.25, Number(mesh.bounds.radius) || 1.0)
          }
        : computeBoundsFromPos(mesh.pos);
      isDrapeMesh = currentBounds.radius > 30;
      if (!isDrapeMesh && mesh.fiber && mesh.fiber.length >= 4) {
        for (let i = 3; i < mesh.fiber.length; i += 4) {
          if (mesh.fiber[i] < -0.5) { isDrapeMesh = true; break; }
        }
      }
      hasPatternTex = false;
      hasNormalTex = false;
      hasAnisoMap = Boolean(mesh.normalTex && mesh.normalTex.hasAniso);
      const texWrapMode = (hasAnisoMap || (mesh.patternTex && mesh.patternTex.clamp)) ? gl.CLAMP_TO_EDGE : gl.REPEAT;
      if (mesh.patternTex && mesh.patternTex.data && mesh.patternTex.width > 0 && mesh.patternTex.height > 0) {
        const pt = mesh.patternTex;
        if (!patternGlTex) patternGlTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, patternGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, pt.width, pt.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pt.data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, texWrapMode);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, texWrapMode);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (extAniso && maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, extAniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        hasPatternTex = true;
        if (hasAnisoMap) {
          const rxMm = Number(pt.repeatMmX), ryMm = Number(pt.repeatMmY);
          patternRepeatMm = [
            (Number.isFinite(rxMm) && rxMm > 0) ? rxMm : 1.0,
            (Number.isFinite(ryMm) && ryMm > 0) ? ryMm : 1.0
          ];
        } else {
          patternRepeatMm = [Math.max(0.05, Number(pt.repeatMmX) || 10), Math.max(0.05, Number(pt.repeatMmY) || 10)];
        }
      }
      if (mesh.normalTex && mesh.normalTex.data && mesh.normalTex.width > 0 && mesh.normalTex.height > 0) {
        const nt = mesh.normalTex;
        if (!normalGlTex) normalGlTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, normalGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, nt.width, nt.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, nt.data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, texWrapMode);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, texWrapMode);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (extAniso && maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, extAniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        hasNormalTex = true;
        if (!hasPatternTex) {
          if (hasAnisoMap) {
            const rxMm = Number(nt.repeatMmX), ryMm = Number(nt.repeatMmY);
            patternRepeatMm = [
              (Number.isFinite(rxMm) && rxMm > 0) ? rxMm : 1.0,
              (Number.isFinite(ryMm) && ryMm > 0) ? ryMm : 1.0
            ];
          } else {
            patternRepeatMm = [Math.max(0.05, Number(nt.repeatMmX) || 10), Math.max(0.05, Number(nt.repeatMmY) || 10)];
          }
        }
      } else {
        hasAnisoMap = false;
      }

      hasWeaveMask = false;
      if (mesh.weaveMaskTex && mesh.weaveMaskTex.data && mesh.weaveMaskTex.width > 0 && mesh.weaveMaskTex.height > 0) {
        const wt = mesh.weaveMaskTex;
        if (!weaveMaskGlTex) weaveMaskGlTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, weaveMaskGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wt.width, wt.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, wt.data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (extAniso && maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, extAniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        hasWeaveMask = true;
      }
      if (mesh.warpColorTex && mesh.warpColorTex.data && mesh.warpColorTex.width > 0) {
        const ct = mesh.warpColorTex;
        if (!warpColorGlTex) warpColorGlTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, warpColorGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ct.width, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, ct.data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (extAniso && maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, extAniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        warpColorTexW = ct.width;
      } else {
        warpColorTexW = 0;
      }
      if (mesh.weftColorTex && mesh.weftColorTex.data && mesh.weftColorTex.width > 0) {
        const ct = mesh.weftColorTex;
        if (!weftColorGlTex) weftColorGlTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, weftColorGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ct.width, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, ct.data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (extAniso && maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, extAniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        weftColorTexW = ct.width;
      } else {
        weftColorTexW = 0;
      }
    }

    function _buildColorStripU8(colors, width) {
      const w = Math.max(1, width | 0);
      const out = new Uint8Array(w * 4);
      const arr = Array.isArray(colors) && colors.length ? colors : ['#cbd5e1'];
      const pal = arr.map(c => {
        const rgb = hexToRgb01(c);
        return [
          Math.round(clamp(rgb[0], 0, 1) * 255),
          Math.round(clamp(rgb[1], 0, 1) * 255),
          Math.round(clamp(rgb[2], 0, 1) * 255)
        ];
      });
      for (let i = 0; i < w; i++) {
        const p = pal[i % pal.length];
        const o = i * 4;
        out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2]; out[o + 3] = 255;
      }
      return out;
    }

    function setColorRenderMode(mode) {
      const next = mode === 'yarn_dyed' ? 1.0 : 0.0;
      if (next !== colorRenderMode) {
        colorRenderMode = next;
        cancelPrintStill();
      }
    }

    function setFidelityMode(mode) {
      const next = mode === 'neutral_d65' ? 1.0 : 0.0;
      if (next !== neutralD65) {
        neutralD65 = next;
        cancelPrintStill();
      }
    }

    function pickSurfacePoint(ndcX, ndcY, aspect) {
      const c = currentBounds.center;
      if (!cachedPos || cachedPos.length < 9) return c.slice();
      const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
      const sy = Math.sin(orbit.yaw), cy = Math.cos(orbit.yaw);
      const eyeX = orbit.target[0] + orbit.distance * cp * sy;
      const eyeY = orbit.target[1] + orbit.distance * sp;
      const eyeZ = orbit.target[2] + orbit.distance * cp * cy;
      const fx = -cp * sy, fy = -sp, fz = -cp * cy;
      const rx = cy, ry = 0, rz = -sy;
      let ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      const ft = Math.tan(20 * PI / 180);
      let dx = fx + rx * ndcX * aspect * ft + ux * ndcY * ft;
      let dy = fy + ry * ndcX * aspect * ft + uy * ndcY * ft;
      let dz = fz + rz * ndcX * aspect * ft + uz * ndcY * ft;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;

      // Fast strided ray-triangle hit test (Moller-Trumbore) with fallback to center-plane ray intersection
      const nTris = Math.floor(cachedPos.length / 9);
      const step = nTris > 24000 ? Math.max(1, Math.floor(nTris / 16000)) : 1;
      let bestT = Infinity;
      for (let t = 0; t < nTris; t += step) {
        const o = t * 9;
        const ax = cachedPos[o], ay = cachedPos[o + 1], az = cachedPos[o + 2];
        const e1x = cachedPos[o + 3] - ax, e1y = cachedPos[o + 4] - ay, e1z = cachedPos[o + 5] - az;
        const e2x = cachedPos[o + 6] - ax, e2y = cachedPos[o + 7] - ay, e2z = cachedPos[o + 8] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-7) continue;
        const inv = 1 / det;
        const tx = eyeX - ax, ty = eyeY - ay, tz = eyeZ - az;
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < -0.02 || u > 1.02) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -0.02 || u + v > 1.04) continue;
        const hitT = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (hitT > 0.01 && hitT < bestT) bestT = hitT;
      }
      if (Number.isFinite(bestT)) {
        return [eyeX + dx * bestT, eyeY + dy * bestT, eyeZ + dz * bestT];
      }
      // Fallback: intersect plane through current orbit target facing camera
      const denom = dx * fx + dy * fy + dz * fz;
      if (Math.abs(denom) > 1e-5) {
        const pt = ((orbit.target[0] - eyeX) * fx + (orbit.target[1] - eyeY) * fy + (orbit.target[2] - eyeZ) * fz) / denom;
        if (pt > 0.05) return [eyeX + dx * pt, eyeY + dy * pt, eyeZ + dz * pt];
      }
      return c.slice();
    }

    function getCameraView(name, boundsOverride) {
      const b = boundsOverride || currentBounds;
      const tgt = (b && Array.isArray(b.center)) ? b.center.slice() : [0, 0, 0];
      const rad = Math.max(0.25, (b && Number(b.radius)) || 2.0);
      const fitDist = clamp(rad * 1.95, 0.5, Math.max(250, rad * 12));
      const v = String(name || 'fit').toLowerCase();
      if (v === 'front') return { yaw: 0.0, pitch: 0.0, distance: fitDist, target: tgt };
      if (v === 'back')  return { yaw: PI, pitch: 0.0, distance: fitDist, target: tgt };
      if (v === 'top')   return { yaw: 0.0, pitch: 1.50, distance: fitDist, target: tgt };
      if (v === 'side')  return { yaw: PI * 0.5, pitch: 0.08, distance: fitDist, target: tgt };
      if (v === 'reset') return { yaw: 0.24, pitch: 0.30, distance: fitDist, target: tgt };
      return { yaw: orbit.yaw, pitch: orbit.pitch, distance: fitDist, target: tgt };
    }

    function setCameraView(name) {
      const patch = getCameraView(name, currentBounds);
      setCamera(Object.assign({}, patch, {
        minDist: Math.max(0.08, currentBounds.radius * 0.015),
        maxDist: Math.max(250, currentBounds.radius * 18)
      }));
      return patch;
    }

    function updateYarnColors(opts) {
      const o = opts || {};
      let updated = false;
      if (Array.isArray(o.warpColors) && o.warpColors.length > 0 && warpColorGlTex && warpColorTexW > 0) {
        const strip = (o.warpColors instanceof Uint8Array && o.warpColors.length === warpColorTexW * 4)
          ? o.warpColors
          : _buildColorStripU8(o.warpColors, warpColorTexW);
        gl.bindTexture(gl.TEXTURE_2D, warpColorGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, warpColorTexW, 1, gl.RGBA, gl.UNSIGNED_BYTE, strip);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        updated = true;
      } else if (o.warpColors instanceof Uint8Array && warpColorGlTex && warpColorTexW > 0 && o.warpColors.length === warpColorTexW * 4) {
        gl.bindTexture(gl.TEXTURE_2D, warpColorGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, warpColorTexW, 1, gl.RGBA, gl.UNSIGNED_BYTE, o.warpColors);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        updated = true;
      }
      if (Array.isArray(o.weftColors) && o.weftColors.length > 0 && weftColorGlTex && weftColorTexW > 0) {
        const strip = _buildColorStripU8(o.weftColors, weftColorTexW);
        gl.bindTexture(gl.TEXTURE_2D, weftColorGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, weftColorTexW, 1, gl.RGBA, gl.UNSIGNED_BYTE, strip);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        updated = true;
      } else if (o.weftColors instanceof Uint8Array && weftColorGlTex && weftColorTexW > 0 && o.weftColors.length === weftColorTexW * 4) {
        gl.bindTexture(gl.TEXTURE_2D, weftColorGlTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, weftColorTexW, 1, gl.RGBA, gl.UNSIGNED_BYTE, o.weftColors);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        updated = true;
      }
      if (o.colArray && o.colArray.length > 0 && buffers.col) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.col);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, o.colArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        updated = true;
      }
      if (updated) cancelPrintStill();
      return updated;
    }

    function setCamera(o) {
      if (!o) return;
      cancelPrintStill();
      orbit = Object.assign({}, orbit, o);
    }

    function setLighting(azDeg, elDeg, tintRgb) {
      cancelPrintStill();
      const az = (Number(azDeg) || 315) * PI / 180;
      const el = (Number(elDeg) || 52) * PI / 180;
      lightDir = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
      if (Array.isArray(tintRgb) && tintRgb.length === 3) lightTint = tintRgb.slice();
    }

    function setTheme(light) {
      cancelPrintStill();
      isLight = Boolean(light);
    }

    function setFiberParams(fp) {
      if (!fp) return;
      cancelPrintStill();
      if (fp.grain !== undefined) grain = clamp(Number(fp.grain) || 0, 0, 0.08);
      if (fp.specScale !== undefined) specScale = clamp(Number(fp.specScale) || 1, 0.2, 2.2);
      if (fp.floor !== undefined) floorEnabled = Boolean(fp.floor);
      if (fp.dof !== undefined) currentDof = clamp(Number(fp.dof) || 0, 0, 1);
    }

    function setFloor(enabled) {
      const next = Boolean(enabled);
      if (next !== floorEnabled) {
        floorEnabled = next;
        cancelPrintStill();
      }
    }

    function setDof(amount01) {
      const next = clamp(Number(amount01) || 0, 0, 1);
      if (Math.abs(next - currentDof) > 1e-4) {
        currentDof = next;
        cancelPrintStill();
      }
    }

    function renderShadowPass(lDir) {
      if (!shadowOk || !shadowFbo || !shadowProg || vertCount <= 0) return false;
      const ll = Math.hypot(lDir[0], lDir[1], lDir[2]) || 1;
      const lx = lDir[0] / ll, ly = lDir[1] / ll, lz = lDir[2] / ll;
      const c = currentBounds.center;
      const ext = Math.max(0.5, currentBounds.radius * 1.35);
      const lEye = [c[0] + lx * ext * 2.4, c[1] + ly * ext * 2.4, c[2] + lz * ext * 2.4];
      const up = Math.abs(ly) > 0.92 ? [0, 0, 1] : [0, 1, 0];
      mat4LookAt(lEye, c, up, matLightView);
      mat4Ortho(-ext, ext, -ext, ext, ext * 0.15, ext * 4.9, matLightProj);
      mat4Mul(matLightProj, matLightView, matLightVP);

      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.colorMask(false, false, false, false);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2.5, 4.0);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      gl.useProgram(shadowProg);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uShadow.lightVP, false, matLightVP);
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);

      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    }

    function renderSceneToTarget(targetFbo, w, h, eyePos, tgtPos, lDir, jitX, jitY, grainAmt) {
      const hasShadow = renderShadowPass(lDir);

      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
      gl.viewport(0, 0, w, h);
      gl.clearColor(isLight ? 0.92 : 0.04, isLight ? 0.94 : 0.055, isLight ? 0.96 : 0.085, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 1. Studio cyclorama gradient backdrop
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(bgProg);
      gl.bindVertexArray(bgVao);
      gl.uniform1f(uBg.isLight, isLight ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (vertCount > 0) {
        const nearP = clamp(orbit.distance * 0.004, 0.002, 0.5);
        const farP = Math.max(250, orbit.distance * 12, currentBounds.radius * 24);
        mat4Perspective(40 * PI / 180, w / Math.max(1, h), nearP, farP, matProj);
        if (jitX || jitY) {
          matProj[8] += (2 * jitX) / Math.max(1, w);
          matProj[9] += (2 * jitY) / Math.max(1, h);
        }
        mat4LookAt(eyePos, tgtPos, [0, 1, 0], matView);
        mat4Mul(matProj, matView, matVP);

        if (hasShadow) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, shadowTex);
        }

        // 2. Shadow-catcher studio floor quad
        if (floorEnabled && floorProg) {
          const flY = currentBounds.min[1] - currentBounds.radius * (isDrapeMesh ? 0.04 : 0.18);
          const flR = Math.max(1.0, currentBounds.radius * 3.8);
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LEQUAL);
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.disable(gl.CULL_FACE);
          gl.useProgram(floorProg);
          gl.bindVertexArray(bgVao);
          gl.uniformMatrix4fv(uFloor.viewProj, false, matVP);
          gl.uniformMatrix4fv(uFloor.lightVP, false, matLightVP);
          gl.uniform3f(uFloor.floorCenter, currentBounds.center[0], flY, currentBounds.center[2]);
          gl.uniform1f(uFloor.floorRadius, flR);
          gl.uniform1i(uFloor.shadowMap, 0);
          gl.uniform1f(uFloor.useShadow, hasShadow ? 1.0 : 0.0);
          gl.uniform1f(uFloor.isLight, isLight ? 1.0 : 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          gl.depthMask(true);
        }

        // 3. Marschner / Kajiya-Kay 3D Fiber Pass
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.CULL_FACE);

        gl.useProgram(fiberProg);
        gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(uFiber.viewProj, false, matVP);
        gl.uniformMatrix4fv(uFiber.lightVP, false, matLightVP);
        gl.uniform3f(uFiber.camPos, eyePos[0], eyePos[1], eyePos[2]);
        gl.uniform3f(uFiber.lightDir, lDir[0], lDir[1], lDir[2]);
        gl.uniform3f(uFiber.fillDir, -lDir[0] * 0.65, 0.45, -lDir[2] * 0.55);
        gl.uniform1f(uFiber.isLight, isLight ? 1.0 : 0.0);
        gl.uniform1f(uFiber.grain, grainAmt);
        gl.uniform1f(uFiber.specScale, specScale);
        gl.uniform3f(uFiber.lightTint, lightTint[0], lightTint[1], lightTint[2]);
        gl.uniform1i(uFiber.shadowMap, 0);
        gl.uniform1f(uFiber.useShadow, hasShadow ? 1.0 : 0.0);
        if (hasPatternTex && patternGlTex) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, patternGlTex);
        }
        gl.uniform1i(uFiber.patternTex, 1);
        gl.uniform1f(uFiber.usePatternTex, (hasPatternTex && patternGlTex) ? 1.0 : 0.0);
        if (hasNormalTex && normalGlTex) {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, normalGlTex);
        }
        gl.uniform1i(uFiber.normalTex, 2);
        gl.uniform1f(uFiber.useNormalTex, (hasNormalTex && normalGlTex) ? 1.0 : 0.0);
        gl.uniform1f(uFiber.useAnisoMap, (hasNormalTex && normalGlTex && hasAnisoMap) ? 1.0 : 0.0);
        const wmReady = hasWeaveMask && weaveMaskGlTex && warpColorGlTex && weftColorGlTex && warpColorTexW > 0 && weftColorTexW > 0;
        if (wmReady) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, weaveMaskGlTex);
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D, warpColorGlTex);
          gl.activeTexture(gl.TEXTURE5);
          gl.bindTexture(gl.TEXTURE_2D, weftColorGlTex);
        }
        gl.uniform1i(uFiber.weaveMaskTex, 3);
        gl.uniform1i(uFiber.warpColorTex, 4);
        gl.uniform1i(uFiber.weftColorTex, 5);
        gl.uniform1f(uFiber.useWeaveMask, wmReady ? 1.0 : 0.0);
        gl.uniform1f(uFiber.colorRenderMode, colorRenderMode);
        gl.uniform1f(uFiber.neutralD65, neutralD65);
        gl.uniform2f(uFiber.patternRepeatMm, patternRepeatMm[0], patternRepeatMm[1]);
        gl.drawArrays(gl.TRIANGLES, 0, vertCount);
      }

      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
    }

    function blitAccumToScreen(w, h) {
      if (!accumProg || !accumTex) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(accumProg);
      gl.bindVertexArray(bgVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, accumTex);
      gl.uniform1i(uAccum.tex, 0);
      gl.uniform1f(uAccum.div, accumIsFloat ? Math.max(1, accumCount) : 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    }

    function render() {
      const t0 = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
      const { w, h } = resize();
      if (hasConvergedStill && accumCount > 0 && accumW === w && accumH === h) {
        blitAccumToScreen(w, h);
        const t1 = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
        lastRenderMs = +(t1 - t0).toFixed(2);
        return;
      }
      const tgt = orbit.target || [0, 0, 0];
      const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
      const eye = [
        tgt[0] + orbit.distance * cp * Math.sin(orbit.yaw),
        tgt[1] + orbit.distance * sp,
        tgt[2] + orbit.distance * cp * Math.cos(orbit.yaw)
      ];
      renderSceneToTarget(null, w, h, eye, tgt, lightDir, 0, 0, grain);
      const t1 = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
      lastRenderMs = +(t1 - t0).toFixed(2);
    }

    function renderPrintStill(opts) {
      cancelPrintStill();
      const o = opts || {};
      const samples = clamp(Math.round(Number(o.samples) || 48), 1, 128);
      const dof = o.dof !== undefined ? clamp(Number(o.dof) || 0, 0, 1) : currentDof;
      const areaSoftness = o.areaSoftness !== undefined ? clamp(Number(o.areaSoftness) || 0, 0, 0.65) : 0.22;
      const onProgress = typeof o.onProgress === 'function' ? o.onProgress : null;
      const myToken = printToken;
      const tStart = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
      const { w, h } = resize();

      if (disposed || !ensureAccumFbos(w, h)) {
        render();
        if (onProgress) onProgress(1, 1);
        return Promise.resolve({ samples: 1, width: w, height: h, ms: lastRenderMs, cancelled: false });
      }

      // Clear accumulation buffer
      gl.bindFramebuffer(gl.FRAMEBUFFER, accumFbo);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      accumCount = 0;

      // Camera orthonormal basis for thin-lens macro bokeh DoF
      const tgt = (orbit.target || [0, 0, 0]).slice();
      const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
      const baseEye = [
        tgt[0] + orbit.distance * cp * Math.sin(orbit.yaw),
        tgt[1] + orbit.distance * sp,
        tgt[2] + orbit.distance * cp * Math.cos(orbit.yaw)
      ];
      let fx = tgt[0] - baseEye[0], fy = tgt[1] - baseEye[1], fz = tgt[2] - baseEye[2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      const wUpY = Math.abs(fy) > 0.96 ? 0 : 1, wUpZ = Math.abs(fy) > 0.96 ? 1 : 0;
      let rx = fy * wUpZ - fz * wUpY, ry = fz * 0 - fx * wUpZ, rz = fx * wUpY - fy * 0;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;

      // Light tangent basis for softbox area-light penumbra jitter
      const bl = Math.hypot(lightDir[0], lightDir[1], lightDir[2]) || 1;
      const blx = lightDir[0] / bl, bly = lightDir[1] / bl, blz = lightDir[2] / bl;
      const lUpY = Math.abs(bly) > 0.94 ? 0 : 1, lUpZ = Math.abs(bly) > 0.94 ? 1 : 0;
      let ltx = bly * lUpZ - blz * lUpY, lty = -blx * lUpZ, ltz = blx * lUpY;
      const ltl = Math.hypot(ltx, lty, ltz) || 1;
      ltx /= ltl; lty /= ltl; ltz /= ltl;
      const lbx = lty * blz - ltz * bly, lby = ltz * blx - ltx * blz, lbz = ltx * bly - lty * blx;

      const lensRadius = dof * currentBounds.radius * 0.055;
      const golden = 2.399963229728653;
      const chunkSize = 4;
      const sched = typeof root.requestAnimationFrame === 'function'
        ? (fn) => root.requestAnimationFrame(fn)
        : (fn) => setTimeout(fn, 0);

      return new Promise((resolve) => {
        printResolver = (info) => resolve({
          samples: accumCount,
          width: w,
          height: h,
          ms: +(((root.performance && root.performance.now) ? root.performance.now() : Date.now()) - tStart).toFixed(2),
          cancelled: Boolean(info && info.cancelled)
        });

        let s = 0;
        const stepChunk = () => {
          printRafId = 0;
          if (disposed || myToken !== printToken) {
            if (printResolver) {
              const r = printResolver;
              printResolver = null;
              r({ cancelled: true });
            }
            return;
          }

          const end = Math.min(samples, s + chunkSize);
          for (; s < end; s++) {
            const jx = halton(s + 1, 2) - 0.5;
            const jy = halton(s + 1, 3) - 0.5;
            const vr = Math.sqrt((s + 0.5) / samples);
            const vth = s * golden;
            const dx = vr * Math.cos(vth);
            const dy = vr * Math.sin(vth);
            const eyeJit = [
              baseEye[0] + (rx * dx + ux * dy) * lensRadius,
              baseEye[1] + (ry * dx + uy * dy) * lensRadius,
              baseEye[2] + (rz * dx + uz * dy) * lensRadius
            ];

            const lth = (s + 7) * golden;
            const ldx = vr * Math.cos(lth) * areaSoftness;
            const ldy = vr * Math.sin(lth) * areaSoftness;
            const ljx = blx + ltx * ldx + lbx * ldy;
            const ljy = bly + lty * ldx + lby * ldy;
            const ljz = blz + ltz * ldx + lbz * ldy;
            const ljl = Math.hypot(ljx, ljy, ljz) || 1;
            const lDirJit = [ljx / ljl, ljy / ljl, ljz / ljl];

            renderSceneToTarget(sceneFbo, w, h, eyeJit, tgt, lDirJit, jx, jy, 0.0);

            // Accumulate into accumFbo
            gl.bindFramebuffer(gl.FRAMEBUFFER, accumFbo);
            gl.viewport(0, 0, w, h);
            gl.disable(gl.DEPTH_TEST);
            gl.enable(gl.BLEND);
            gl.blendEquation(gl.FUNC_ADD);
            if (accumIsFloat) {
              gl.blendFunc(gl.ONE, gl.ONE);
            } else {
              gl.blendColor(0, 0, 0, 1 / (s + 1));
              gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
            }
            gl.useProgram(accumProg);
            gl.bindVertexArray(bgVao);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, sceneColorTex);
            gl.uniform1i(uAccum.tex, 0);
            gl.uniform1f(uAccum.div, 1.0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.bindVertexArray(null);
            accumCount = s + 1;
          }

          blitAccumToScreen(w, h);
          if (onProgress) onProgress(s, samples);

          if (s < samples) {
            printRafId = sched(stepChunk);
          } else {
            hasConvergedStill = true;
            const elapsed = +(((root.performance && root.performance.now) ? root.performance.now() : Date.now()) - tStart).toFixed(2);
            lastRenderMs = elapsed;
            printResolver = null;
            resolve({ samples: accumCount, width: w, height: h, ms: elapsed, cancelled: false });
          }
        };

        printRafId = sched(stepChunk);
      });
    }

    function dispose() {
      disposed = true;
      cancelPrintStill();
      disposeAccumFbos();
      if (shadowFbo) { gl.deleteFramebuffer(shadowFbo); shadowFbo = null; }
      if (shadowTex) { gl.deleteTexture(shadowTex); shadowTex = null; }
      if (patternGlTex) { gl.deleteTexture(patternGlTex); patternGlTex = null; }
      hasPatternTex = false;
      if (normalGlTex) { gl.deleteTexture(normalGlTex); normalGlTex = null; }
      hasNormalTex = false;
      hasAnisoMap = false;
      if (weaveMaskGlTex) { gl.deleteTexture(weaveMaskGlTex); weaveMaskGlTex = null; }
      if (warpColorGlTex) { gl.deleteTexture(warpColorGlTex); warpColorGlTex = null; }
      if (weftColorGlTex) { gl.deleteTexture(weftColorGlTex); weftColorGlTex = null; }
      hasWeaveMask = false;
      warpColorTexW = weftColorTexW = 0;
      attrNames.forEach((n) => {
        if (buffers[n]) gl.deleteBuffer(buffers[n]);
      });
      gl.deleteVertexArray(vao);
      gl.deleteVertexArray(bgVao);
      gl.deleteProgram(fiberProg);
      gl.deleteProgram(bgProg);
      if (shadowProg) gl.deleteProgram(shadowProg);
      if (floorProg) gl.deleteProgram(floorProg);
      if (accumProg) gl.deleteProgram(accumProg);
      vertCount = triCount = strandCount = hairCount = 0;
    }

    function getStats() {
      return {
        vertCount,
        triCount,
        strandCount,
        hairCount,
        lastRenderMs,
        supported: true,
        shadows: shadowOk,
        floor: floorEnabled,
        dof: currentDof,
        accumIsFloat,
        accumCount,
        hasConvergedStill
      };
    }

    resize();
    return {
      supported: true,
      setSceneData,
      setCamera,
      setLighting,
      setTheme,
      setFiberParams,
      setFloor,
      setDof,
      setColorRenderMode,
      setFidelityMode,
      getCameraView,
      setCameraView,
      pickSurfacePoint,
      updateYarnColors,
      render,
      renderPrintStill,
      cancelPrintStill,
      resize,
      dispose,
      getStats
    };
  }

  // =========================================================================
  // 5. Offline Print-Grade Export: Wavefront OBJ + MTL + Blender Cycles Script
  // =========================================================================
  function getCyclesMaterialSpec(fiberKey, isHair, isCloth, colorHex) {
    const rgb = hexToRgb01(colorHex || '#cbd5e1');
    const presets = {
      cotton:    { rough: 0.88, spec: 0.14, sheen: 0.72, aniso: 0.12, coat: 0.00 },
      wool:      { rough: 0.94, spec: 0.10, sheen: 1.00, aniso: 0.08, coat: 0.00 },
      linen:     { rough: 0.72, spec: 0.24, sheen: 0.36, aniso: 0.32, coat: 0.00 },
      silk:      { rough: 0.17, spec: 0.78, sheen: 0.45, aniso: 0.86, coat: 0.35 },
      polyester: { rough: 0.26, spec: 0.62, sheen: 0.16, aniso: 0.68, coat: 0.18 },
      viscose:   { rough: 0.22, spec: 0.66, sheen: 0.32, aniso: 0.76, coat: 0.24 },
      nylon:     { rough: 0.28, spec: 0.58, sheen: 0.18, aniso: 0.60, coat: 0.15 }
    };
    const p = presets[fiberKey] || presets.cotton;
    if (isHair) {
      return { rgb, rough: Math.min(0.65, p.rough * 0.78), spec: Math.max(0.25, p.spec), sheen: Math.min(1.0, p.sheen + 0.25), aniso: Math.max(0.45, p.aniso), coat: p.coat };
    }
    if (isCloth) {
      return { rgb, rough: p.rough, spec: p.spec, sheen: p.sheen, aniso: fiberKey === 'silk' ? 0.78 : p.aniso * 0.75, coat: p.coat };
    }
    return { rgb, ...p };
  }

  function exportObjMtl(mesh, params, baseName) {
    if (!mesh || !mesh.pos || !mesh.triCount) {
      throw new Error('No 3D mesh available to export.');
    }
    const p = params || {};
    const stem = String(baseName || `textile-${p.view || 'yarn'}-${p.fiber1 || 'cotton'}`).replace(/[^a-zA-Z0-9._-]+/g, '_');
    const objFile = `${stem}.obj`;
    const mtlFile = `${stem}.mtl`;
    const pos = mesh.pos;
    const norm = mesh.norm;
    const uv = mesh.uv;
    const col = mesh.col;
    const fiber = mesh.fiber;
    const nTris = mesh.triCount;

    // Group triangles into distinct Cycles materials: Fibers (primary/secondary), Ozkaya Hairs, Cloth Sheet
    const groups = {
      Fiber_Primary: [],
      Fiber_Secondary: [],
      Ozkaya_Hairs: [],
      Cloth_Sheet: []
    };
    const avgCol = {
      Fiber_Primary: [0, 0, 0, 0],
      Fiber_Secondary: [0, 0, 0, 0],
      Ozkaya_Hairs: [0, 0, 0, 0],
      Cloth_Sheet: [0, 0, 0, 0]
    };

    const hasCol = col && col.length >= nTris * 9;
    const hasFib = fiber && fiber.length >= nTris * 12;
    const c1 = hexToRgb01(p.color1 || '#cbd5e1');
    const c2 = hexToRgb01(p.color2 || p.color1 || '#cbd5e1');

    for (let t = 0; t < nTris; t++) {
      let gName = 'Fiber_Primary';
      if (hasFib) {
        const fw = fiber[t * 12 + 3];
        if (fw < -0.5) gName = 'Cloth_Sheet';
        else if ((fw - Math.floor(fw)) > 0.25) gName = 'Ozkaya_Hairs';
        else if (hasCol) {
          const r = col[t * 9], g = col[t * 9 + 1], b = col[t * 9 + 2];
          const d1 = Math.abs(r - c1[0]) + Math.abs(g - c1[1]) + Math.abs(b - c1[2]);
          const d2 = Math.abs(r - c2[0]) + Math.abs(g - c2[1]) + Math.abs(b - c2[2]);
          if ((p.colorMode === 'marled' || p.colorMode === 'melange' || p.contrastWeft) && d2 + 0.08 < d1) {
            gName = 'Fiber_Secondary';
          }
        }
      }
      groups[gName].push(t);
      if (hasCol) {
        const a = avgCol[gName];
        a[0] += col[t * 9]; a[1] += col[t * 9 + 1]; a[2] += col[t * 9 + 2]; a[3]++;
      }
    }

    const fmt = (v) => (Number.isFinite(v) ? v.toFixed(5) : '0');
    const objLines = [
      '# Textile CAD Studio — Wavefront OBJ Export (Units: mm)',
      `# Fiber: ${p.fiber1 || 'cotton'} | Spin: ${p.spin || 'ring_combed'} | View: ${p.view || 'yarn'} | Tris: ${nTris}`,
      `mtllib ${mtlFile}`,
      ''
    ];
    const hasNorm = norm && norm.length >= nTris * 9;
    const hasUv = uv && uv.length >= nTris * 6;
    let vIdx = 1;

    const usedGroups = Object.keys(groups).filter((g) => groups[g].length > 0);
    for (const gName of usedGroups) {
      const tris = groups[gName];
      objLines.push(`o ${gName}`);
      objLines.push(`usemtl ${gName}`);
      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        const pOff = t * 9;
        const uOff = t * 6;
        for (let k = 0; k < 3; k++) {
          objLines.push(`v ${fmt(pos[pOff + k * 3])} ${fmt(pos[pOff + k * 3 + 1])} ${fmt(pos[pOff + k * 3 + 2])}`);
        }
        if (hasUv) {
          for (let k = 0; k < 3; k++) {
            objLines.push(`vt ${fmt(uv[uOff + k * 2])} ${fmt(uv[uOff + k * 2 + 1])}`);
          }
        }
        if (hasNorm) {
          for (let k = 0; k < 3; k++) {
            objLines.push(`vn ${fmt(norm[pOff + k * 3])} ${fmt(norm[pOff + k * 3 + 1])} ${fmt(norm[pOff + k * 3 + 2])}`);
          }
        }
        const a = vIdx, b = vIdx + 1, c = vIdx + 2;
        if (hasUv && hasNorm) objLines.push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`);
        else if (hasNorm) objLines.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
        else if (hasUv) objLines.push(`f ${a}/${a} ${b}/${b} ${c}/${c}`);
        else objLines.push(`f ${a} ${b} ${c}`);
        vIdx += 3;
      }
      objLines.push('');
    }

    const mtlLines = [
      '# Textile CAD Studio — Physical Fiber Material Library',
      `# Fiber: ${p.fiber1 || 'cotton'} | Secondary: ${p.fiber2 || 'polyester'}`,
      ''
    ];
    for (const gName of usedGroups) {
      const a = avgCol[gName];
      const fKey = gName === 'Fiber_Secondary' ? (p.fiber2 || p.fiber1 || 'cotton') : (p.fiber1 || 'cotton');
      const fallbackHex = gName === 'Fiber_Secondary' ? (p.color2 || p.color1 || '#d9d3c5') : (p.color1 || '#cbd5e1');
      const mat = getCyclesMaterialSpec(fKey, gName === 'Ozkaya_Hairs', gName === 'Cloth_Sheet', fallbackHex);
      const kd = a[3] > 0 ? [clamp(a[0] / a[3], 0, 1), clamp(a[1] / a[3], 0, 1), clamp(a[2] / a[3], 0, 1)] : mat.rgb;
      const ks = clamp(mat.spec * 0.85, 0.04, 0.95);
      const ns = Math.round(clamp(Math.pow(1 - mat.rough, 2) * 420 + 8, 8, 420));
      mtlLines.push(`newmtl ${gName}`);
      mtlLines.push(`Kd ${kd[0].toFixed(4)} ${kd[1].toFixed(4)} ${kd[2].toFixed(4)}`);
      mtlLines.push(`Ks ${ks.toFixed(4)} ${ks.toFixed(4)} ${ks.toFixed(4)}`);
      mtlLines.push(`Ns ${ns}`);
      mtlLines.push(`Pr ${mat.rough.toFixed(3)}`);
      mtlLines.push(`Ps ${mat.sheen.toFixed(3)}`);
      mtlLines.push('d 1.0');
      mtlLines.push('illum 2');
      mtlLines.push('');
    }

    return {
      objFile,
      mtlFile,
      objText: objLines.join('\n'),
      mtlText: mtlLines.join('\n'),
      groups: usedGroups,
      triCount: nTris,
      vertCount: nTris * 3
    };
  }

  function _utf8Encode(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function _classifyMeshGroups(mesh, p) {
    const col = mesh.col;
    const fiber = mesh.fiber;
    const nTris = mesh.triCount;
    const groups = {
      Fiber_Primary: [],
      Fiber_Secondary: [],
      Ozkaya_Hairs: [],
      Cloth_Sheet: []
    };
    const avgCol = {
      Fiber_Primary: [0, 0, 0, 0],
      Fiber_Secondary: [0, 0, 0, 0],
      Ozkaya_Hairs: [0, 0, 0, 0],
      Cloth_Sheet: [0, 0, 0, 0]
    };
    const hasCol = col && col.length >= nTris * 9;
    const hasFib = fiber && fiber.length >= nTris * 12;
    const c1 = hexToRgb01(p.color1 || '#cbd5e1');
    const c2 = hexToRgb01(p.color2 || p.color1 || '#cbd5e1');

    for (let t = 0; t < nTris; t++) {
      let gName = 'Fiber_Primary';
      if (hasFib) {
        const fw = fiber[t * 12 + 3];
        if (fw < -0.5) gName = 'Cloth_Sheet';
        else if ((fw - Math.floor(fw)) > 0.25) gName = 'Ozkaya_Hairs';
        else if (hasCol) {
          const r = col[t * 9], g = col[t * 9 + 1], b = col[t * 9 + 2];
          const d1 = Math.abs(r - c1[0]) + Math.abs(g - c1[1]) + Math.abs(b - c1[2]);
          const d2 = Math.abs(r - c2[0]) + Math.abs(g - c2[1]) + Math.abs(b - c2[2]);
          if ((p.colorMode === 'marled' || p.colorMode === 'melange' || p.contrastWeft) && d2 + 0.08 < d1) {
            gName = 'Fiber_Secondary';
          }
        }
      }
      groups[gName].push(t);
      if (hasCol) {
        const a = avgCol[gName];
        a[0] += col[t * 9]; a[1] += col[t * 9 + 1]; a[2] += col[t * 9 + 2]; a[3]++;
      }
    }
    return { groups, avgCol, usedGroups: Object.keys(groups).filter((g) => groups[g].length > 0) };
  }

  function exportGlb(mesh, params, baseName) {
    if (!mesh || !mesh.pos || !mesh.triCount) {
      throw new Error('No 3D mesh available to export.');
    }
    const p = params || {};
    const stem = String(baseName || `textile-${p.view || 'yarn'}-${p.fiber1 || 'cotton'}`).replace(/[^a-zA-Z0-9._-]+/g, '_');
    const glbFile = `${stem}.glb`;
    const pos = mesh.pos;
    const norm = mesh.norm;
    const uv = mesh.uv;
    const col = mesh.col;
    const aoArr = mesh.ao;
    const nTris = mesh.triCount;
    const hasNorm = norm && norm.length >= nTris * 9;
    const hasUv = uv && uv.length >= nTris * 6;
    const hasCol = col && col.length >= nTris * 9;
    const hasAo = aoArr && aoArr.length >= nTris * 3;
    const scaleM = 0.001; // glTF 2.0 metric units (mm -> m)

    const { groups, avgCol, usedGroups } = _classifyMeshGroups(mesh, p);
    const binChunks = [];
    const bufferViews = [];
    const accessors = [];
    const materials = [];
    const primitives = [];
    let byteOffset = 0;

    function pushFloatArray(arr, numComponents, target, extraAccessor) {
      const aligned = (byteOffset + 3) & ~3;
      if (aligned > byteOffset) {
        binChunks.push(new Uint8Array(aligned - byteOffset));
        byteOffset = aligned;
      }
      const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      const viewIdx = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset,
        byteLength: bytes.byteLength,
        target
      });
      binChunks.push(bytes);
      byteOffset += bytes.byteLength;
      const accIdx = accessors.length;
      const acc = Object.assign({
        bufferView: viewIdx,
        componentType: 5126, // gl.FLOAT
        count: Math.floor(arr.length / numComponents),
        type: numComponents === 3 ? 'VEC3' : (numComponents === 2 ? 'VEC2' : 'SCALAR')
      }, extraAccessor || {});
      accessors.push(acc);
      return accIdx;
    }

    for (let gi = 0; gi < usedGroups.length; gi++) {
      const gName = usedGroups[gi];
      const tris = groups[gName];
      const vCount = tris.length * 3;
      const pBuf = new Float32Array(vCount * 3);
      const nBuf = new Float32Array(vCount * 3);
      const uBuf = new Float32Array(vCount * 2);
      const cBuf = new Float32Array(vCount * 3);

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      const fKey = gName === 'Fiber_Secondary' ? (p.fiber2 || p.fiber1 || 'cotton') : (p.fiber1 || 'cotton');
      const fallbackHex = gName === 'Fiber_Secondary' ? (p.color2 || p.color1 || '#d9d3c5') : (p.color1 || '#cbd5e1');
      const matSpec = getCyclesMaterialSpec(fKey, gName === 'Ozkaya_Hairs', gName === 'Cloth_Sheet', fallbackHex);
      const aCol = avgCol[gName];
      const kdSrgb = aCol[3] > 0
        ? [clamp(aCol[0] / aCol[3], 0, 1), clamp(aCol[1] / aCol[3], 0, 1), clamp(aCol[2] / aCol[3], 0, 1)]
        : matSpec.rgb;
      const kdLin = [srgbToLin(kdSrgb[0]), srgbToLin(kdSrgb[1]), srgbToLin(kdSrgb[2])];

      let outV = 0;
      for (let ti = 0; ti < tris.length; ti++) {
        const t = tris[ti];
        const pOff = t * 9;
        const uOff = t * 6;
        const aOff = t * 3;
        for (let k = 0; k < 3; k++) {
          const i3 = pOff + k * 3;
          const o3 = outV * 3;
          const o2 = outV * 2;
          const vx = (Number.isFinite(pos[i3]) ? pos[i3] : 0) * scaleM;
          const vy = (Number.isFinite(pos[i3 + 1]) ? pos[i3 + 1] : 0) * scaleM;
          const vz = (Number.isFinite(pos[i3 + 2]) ? pos[i3 + 2] : 0) * scaleM;
          pBuf[o3] = vx; pBuf[o3 + 1] = vy; pBuf[o3 + 2] = vz;
          if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
          if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;

          if (hasNorm) {
            const nx = norm[i3], ny = norm[i3 + 1], nz = norm[i3 + 2];
            const nl = Math.hypot(nx, ny, nz);
            if (Number.isFinite(nl) && nl > 1e-6) {
              nBuf[o3] = nx / nl; nBuf[o3 + 1] = ny / nl; nBuf[o3 + 2] = nz / nl;
            } else {
              nBuf[o3] = 0; nBuf[o3 + 1] = 1; nBuf[o3 + 2] = 0;
            }
          } else {
            nBuf[o3] = 0; nBuf[o3 + 1] = 1; nBuf[o3 + 2] = 0;
          }

          if (hasUv) {
            const u0 = uv[uOff + k * 2], u1 = uv[uOff + k * 2 + 1];
            uBuf[o2] = Number.isFinite(u0) ? u0 : 0;
            uBuf[o2 + 1] = Number.isFinite(u1) ? u1 : 0;
          }

          const aoV = hasAo && Number.isFinite(aoArr[aOff + k]) ? clamp(aoArr[aOff + k], 0.35, 1.0) : 1.0;
          const cr = hasCol && Number.isFinite(col[i3]) ? clamp(col[i3], 0, 1) : kdSrgb[0];
          const cg = hasCol && Number.isFinite(col[i3 + 1]) ? clamp(col[i3 + 1], 0, 1) : kdSrgb[1];
          const cb = hasCol && Number.isFinite(col[i3 + 2]) ? clamp(col[i3 + 2], 0, 1) : kdSrgb[2];
          cBuf[o3] = srgbToLin(cr) * aoV;
          cBuf[o3 + 1] = srgbToLin(cg) * aoV;
          cBuf[o3 + 2] = srgbToLin(cb) * aoV;
          outV++;
        }
      }

      const posAcc = pushFloatArray(pBuf, 3, 34962, {
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ]
      });
      const normAcc = pushFloatArray(nBuf, 3, 34962);
      const uvAcc = pushFloatArray(uBuf, 2, 34962);
      const colAcc = pushFloatArray(cBuf, 3, 34962);

      const sheenMix = gName === 'Ozkaya_Hairs' ? 0.55 : (fKey === 'silk' ? 0.45 : 0.25);
      const sheenColorFactor = [
        +lerp(kdLin[0], 1.0, sheenMix).toFixed(4),
        +lerp(kdLin[1], 1.0, sheenMix).toFixed(4),
        +lerp(kdLin[2], 1.0, sheenMix).toFixed(4)
      ];
      const sheenRough = fKey === 'silk' ? 0.24 : (fKey === 'wool' ? 0.62 : 0.45);
      materials.push({
        name: gName,
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.0,
          roughnessFactor: +clamp(matSpec.rough, 0.04, 1.0).toFixed(4)
        },
        extensions: {
          KHR_materials_sheen: {
            sheenColorFactor,
            sheenRoughnessFactor: +sheenRough.toFixed(3)
          }
        }
      });

      primitives.push({
        mode: 4, // TRIANGLES
        attributes: {
          POSITION: posAcc,
          NORMAL: normAcc,
          TEXCOORD_0: uvAcc,
          COLOR_0: colAcc
        },
        material: gi
      });
    }

    // Pad BIN chunk to 4-byte boundary
    const binPaddedLen = (byteOffset + 3) & ~3;
    if (binPaddedLen > byteOffset) {
      binChunks.push(new Uint8Array(binPaddedLen - byteOffset));
      byteOffset = binPaddedLen;
    }

    const gltf = {
      asset: {
        version: '2.0',
        generator: 'Textile CAD Studio WebGL2 GLB Exporter'
      },
      extensionsUsed: ['KHR_materials_sheen'],
      scene: 0,
      scenes: [{ name: stem, nodes: [0] }],
      nodes: [{ name: stem, mesh: 0 }],
      meshes: [{ name: stem, primitives }],
      materials,
      accessors,
      bufferViews,
      buffers: [{ byteLength: binPaddedLen }]
    };

    const jsonRaw = _utf8Encode(JSON.stringify(gltf));
    const jsonPaddedLen = (jsonRaw.byteLength + 3) & ~3;
    const totalByteLength = 12 + 8 + jsonPaddedLen + 8 + binPaddedLen;
    const glbBytes = new Uint8Array(totalByteLength);
    const dv = new DataView(glbBytes.buffer);

    // GLB Header (12 bytes)
    dv.setUint32(0, 0x46546C67, true); // 'glTF'
    dv.setUint32(4, 2, true);          // version 2
    dv.setUint32(8, totalByteLength, true);

    // JSON Chunk (padded with 0x20 spaces)
    dv.setUint32(12, jsonPaddedLen, true);
    dv.setUint32(16, 0x4E4F534A, true); // 'JSON'
    glbBytes.set(jsonRaw, 20);
    for (let i = 20 + jsonRaw.byteLength; i < 20 + jsonPaddedLen; i++) glbBytes[i] = 0x20;

    // BIN Chunk (padded with 0x00 bytes)
    const binHeaderOff = 20 + jsonPaddedLen;
    dv.setUint32(binHeaderOff, binPaddedLen, true);
    dv.setUint32(binHeaderOff + 4, 0x004E4942, true); // 'BIN\0'
    let writeOff = binHeaderOff + 8;
    for (let i = 0; i < binChunks.length; i++) {
      glbBytes.set(binChunks[i], writeOff);
      writeOff += binChunks[i].byteLength;
    }

    return {
      glbFile,
      glbBytes,
      groups: usedGroups,
      triCount: nTris,
      vertCount: nTris * 3
    };
  }

  function buildBlenderCyclesScript(params, stemName) {
    const p = params || {};
    const stem = String(stemName || `textile-${p.view || 'yarn'}-${p.fiber1 || 'cotton'}`).replace(/[^a-zA-Z0-9._-]+/g, '_');
    const f1 = p.fiber1 || 'cotton';
    const f2 = p.fiber2 || f1;
    const isLight = !!p.isLight;
    const m1 = getCyclesMaterialSpec(f1, false, p.view === 'drape', p.color1 || '#cbd5e1');
    const m2 = getCyclesMaterialSpec(f2, false, false, p.color2 || p.color1 || '#cbd5e1');
    const mH = getCyclesMaterialSpec(f1, true, false, p.color1 || '#cbd5e1');
    const pyMat = (name, m) =>
      `    ${JSON.stringify(name)}: dict(rough=${m.rough.toFixed(3)}, spec=${m.spec.toFixed(3)}, sheen=${m.sheen.toFixed(3)}, aniso=${m.aniso.toFixed(3)}, coat=${m.coat.toFixed(3)}),`;

    return [
      '# ==========================================================================',
      '# Textile CAD Studio — Print-Grade Blender Cycles Render Script',
      `# Asset: ${stem}.glb (preferred) or ${stem}.obj + ${stem}.mtl`,
      `# Fiber: ${f1} | Spin: ${p.spin || 'ring_combed'} | View: ${p.view || 'yarn'}`,
      '#',
      '# Usage (place .glb or .obj/.mtl and this .py file in the same folder):',
      `#   blender --background --python render_${stem}.py`,
      '# Works in Blender 3.6 LTS and Blender 4.x (AgX / Principled BSDF).',
      '# ==========================================================================',
      'import os, math, bpy',
      'from mathutils import Vector',
      '',
      'HERE = os.path.dirname(os.path.abspath(__file__))',
      `GLB_PATH = os.path.join(HERE, ${JSON.stringify(stem + '.glb')})`,
      `OBJ_PATH = os.path.join(HERE, ${JSON.stringify(stem + '.obj')})`,
      `OUT_PNG  = os.path.join(HERE, ${JSON.stringify(stem + '_cycles.png')})`,
      `OUT_BLEND = os.path.join(HERE, ${JSON.stringify(stem + '.blend')})`,
      '',
      'MAT_PRESETS = {',
      pyMat('Fiber_Primary', m1),
      pyMat('Fiber_Secondary', m2),
      pyMat('Ozkaya_Hairs', mH),
      pyMat('Cloth_Sheet', m1),
      '}',
      '',
      'bpy.ops.wm.read_factory_settings(use_empty=True)',
      'scene = bpy.context.scene',
      'scene.render.engine = "CYCLES"',
      'scene.cycles.device = "GPU"',
      'scene.cycles.samples = 192',
      'scene.cycles.use_denoising = True',
      'scene.cycles.max_bounces = 8',
      'scene.cycles.diffuse_bounces = 4',
      'scene.cycles.glossy_bounces = 4',
      'scene.cycles.transmission_bounces = 6',
      'scene.render.resolution_x = 2048',
      'scene.render.resolution_y = 1440',
      'scene.render.image_settings.file_format = "PNG"',
      'scene.render.filepath = OUT_PNG',
      '',
      'try:',
      '    scene.view_settings.view_transform = "AgX"',
      '    scene.view_settings.look = "AgX - Medium High Contrast"',
      'except Exception:',
      '    scene.view_settings.view_transform = "Filmic"',
      '',
      '# Enable CUDA/OPTIX/METAL/HIP if available, else fall back to CPU',
      'prefs = bpy.context.preferences.addons["cycles"].preferences',
      'for backend in ("OPTIX", "CUDA", "HIP", "METAL"):',
      '    try:',
      '        prefs.compute_device_type = backend',
      '        prefs.get_devices()',
      '        if any(d.type != "CPU" for d in prefs.devices):',
      '            for d in prefs.devices: d.use = True',
      '            break',
      '    except Exception:',
      '        pass',
      'else:',
      '    scene.cycles.device = "CPU"',
      '',
      '# Import GLB first (preserves vertex colors + KHR_materials_sheen), else OBJ fallback',
      'if os.path.exists(GLB_PATH):',
      '    bpy.ops.import_scene.gltf(filepath=GLB_PATH)',
      'elif os.path.exists(OBJ_PATH):',
      '    if hasattr(bpy.ops.wm, "obj_import"):',
      '        bpy.ops.wm.obj_import(filepath=OBJ_PATH, forward_axis="NEGATIVE_Z", up_axis="Y")',
      '    else:',
      '        bpy.ops.import_scene.obj(filepath=OBJ_PATH, axis_forward="-Z", axis_up="Y")',
      'else:',
      '    raise FileNotFoundError(f"Neither {GLB_PATH} nor {OBJ_PATH} found.")',
      '',
      '# Compute combined bounding sphere for automatic studio camera & softbox rig',
      'objs = [o for o in scene.objects if o.type == "MESH"]',
      'pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]',
      'vmin = Vector((min(v.x for v in pts), min(v.y for v in pts), min(v.z for v in pts)))',
      'vmax = Vector((max(v.x for v in pts), max(v.y for v in pts), max(v.z for v in pts)))',
      'center = (vmin + vmax) * 0.5',
      'radius = max(1e-4, (vmax - vmin).length * 0.5)',
      '',
      '# Upgrade imported materials to physical Cycles Principled BSDF & wire COLOR_0 vertex colors',
      'def set_inp(bsdf, names, val):',
      '    for n in names:',
      '        if n in bsdf.inputs:',
      '            bsdf.inputs[n].default_value = val',
      '            return',
      '',
      'def wire_vertex_colors(mat, bsdf, preferred_names):',
      '    nt = mat.node_tree',
      '    base_inp = bsdf.inputs.get("Base Color")',
      '    if not base_inp or base_inp.is_linked:',
      '        return',
      '    for attr_name in preferred_names:',
      '        if attr_name:',
      '            node = nt.nodes.new("ShaderNodeAttribute")',
      '            node.attribute_name = attr_name',
      '            nt.links.new(node.outputs["Color"], base_inp)',
      '            return',
      '',
      'color_attrs = []',
      'for o in objs:',
      '    if hasattr(o.data, "color_attributes"):',
      '        for ca in o.data.color_attributes:',
      '            if ca.name not in color_attrs: color_attrs.append(ca.name)',
      '    elif hasattr(o.data, "vertex_colors"):',
      '        for vc in o.data.vertex_colors:',
      '            if vc.name not in color_attrs: color_attrs.append(vc.name)',
      '',
      'for mat in bpy.data.materials:',
      '    mat.use_nodes = True',
      '    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)',
      '    if not bsdf: continue',
      '    p = MAT_PRESETS.get(mat.name, MAT_PRESETS["Fiber_Primary"])',
      '    if color_attrs:',
      '        wire_vertex_colors(mat, bsdf, color_attrs + ["COLOR_0", "Color", "Col"])',
      '    set_inp(bsdf, ["Roughness"], p["rough"])',
      '    set_inp(bsdf, ["Specular IOR Level", "Specular"], p["spec"])',
      '    set_inp(bsdf, ["Sheen Weight", "Sheen"], p["sheen"])',
      '    set_inp(bsdf, ["Sheen Roughness"], 0.42)',
      '    set_inp(bsdf, ["Anisotropic"], p["aniso"])',
      '    set_inp(bsdf, ["Coat Weight", "Clearcoat"], p["coat"])',
      '    set_inp(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.22)',
      '    if "Subsurface Weight" in bsdf.inputs:',
      '        bsdf.inputs["Subsurface Weight"].default_value = 0.14 if mat.name == "Ozkaya_Hairs" else 0.04',
      '',
      'for o in objs:',
      '    bpy.context.view_layer.objects.active = o',
      '    bpy.ops.object.shade_smooth()',
      '',
      '# Smooth curved studio shadow-catcher cyclorama floor plane',
      'cyc_mesh = bpy.data.meshes.new("StudioCyclorama")',
      'cyc_obj = bpy.data.objects.new("StudioCyclorama", cyc_mesh)',
      'scene.collection.objects.link(cyc_obj)',
      'floor_z = vmin.z - radius * 0.12',
      'half_w = radius * 7.5',
      'cyc_verts = []',
      'cyc_faces = []',
      'prof = [(-half_w * 0.7, 0.0), (0.0, 0.0), (half_w * 0.35, 0.0)]',
      'for k in range(1, 9):',
      '    ang = (k / 8.0) * (math.pi * 0.5)',
      '    prof.append((half_w * 0.35 + math.sin(ang) * radius * 2.2, (1.0 - math.cos(ang)) * radius * 2.2))',
      'prof.append((half_w * 0.35 + radius * 2.2, radius * 5.2))',
      'for pi, (py, pz) in enumerate(prof):',
      '    cyc_verts.append((center.x - half_w, center.y + py, floor_z + pz))',
      '    cyc_verts.append((center.x + half_w, center.y + py, floor_z + pz))',
      '    if pi > 0:',
      '        i0 = (pi - 1) * 2',
      '        cyc_faces.append((i0, i0 + 1, i0 + 3, i0 + 2))',
      'cyc_mesh.from_pydata(cyc_verts, [], cyc_faces)',
      'cyc_mesh.update()',
      'cyc_mat = bpy.data.materials.new("CycloramaMat")',
      'cyc_mat.use_nodes = True',
      'cyc_bsdf = cyc_mat.node_tree.nodes.get("Principled BSDF")',
      `cyc_c = (0.86, 0.89, 0.93, 1.0) if ${isLight ? 'True' : 'False'} else (0.032, 0.042, 0.062, 1.0)`,
      'if cyc_bsdf:',
      '    cyc_bsdf.inputs["Base Color"].default_value = cyc_c',
      '    set_inp(cyc_bsdf, ["Roughness"], 0.88)',
      'cyc_obj.data.materials.append(cyc_mat)',
      'bpy.context.view_layer.objects.active = cyc_obj',
      'bpy.ops.object.shade_smooth()',
      '',
      '# Studio world & 3-point softbox lighting rig',
      'world = bpy.data.worlds.new("StudioWorld")',
      'scene.world = world',
      'world.use_nodes = True',
      'bg = world.node_tree.nodes.get("Background")',
      `bg_val = 0.55 if ${isLight ? 'True' : 'False'} else 0.035`,
      'bg.inputs[0].default_value = (bg_val, bg_val * 1.04, bg_val * 1.12, 1.0)',
      'bg.inputs[1].default_value = 1.0',
      '',
      'def add_area(name, loc, energy, size, tint=(1,1,1)):',
      '    ld = bpy.data.lights.new(name, type="AREA")',
      '    ld.energy = energy',
      '    ld.size = size',
      '    ld.color = tint',
      '    lo = bpy.data.objects.new(name, ld)',
      '    lo.location = loc',
      '    d = center - lo.location',
      '    lo.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()',
      '    scene.collection.objects.link(lo)',
      '',
      'add_area("KeySoftbox",  center + Vector((-radius*1.8, -radius*1.6, radius*1.8)), radius*radius*42, radius*1.4, (1.0, 0.98, 0.95))',
      'add_area("FillSoftbox", center + Vector(( radius*2.1, -radius*1.2, radius*0.7)), radius*radius*14, radius*2.0, (0.82, 0.90, 1.0))',
      'add_area("RimSoftbox",  center + Vector(( radius*0.3,  radius*2.0, radius*1.1)), radius*radius*28, radius*1.2, (1.0, 0.99, 0.97))',
      '',
      '# Macro camera with shallow DSLR depth-of-field (f/4.0)',
      'cam_d = bpy.data.cameras.new("MacroCam")',
      'cam_d.lens = 85',
      'cam_d.clip_start = radius * 0.01',
      'cam_d.clip_end = radius * 80.0',
      'cam_d.dof.use_dof = True',
      'cam_d.dof.focus_distance = radius * 3.1',
      'cam_d.dof.aperture_fstop = 4.0',
      'cam = bpy.data.objects.new("MacroCam", cam_d)',
      'cam.location = center + Vector((radius*0.65, -radius*2.95, radius*0.65))',
      'cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()',
      'scene.collection.objects.link(cam)',
      'scene.camera = cam',
      '',
      'bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)',
      'bpy.ops.render.render(write_still=True)',
      'print("Rendered print-grade still to:", OUT_PNG)',
      ''
    ].join('\n');
  }

  root.TextileWebGL2 = {
    FIBER_OPTICS,
    SPIN_PROFILES,
    FIBER_ALLOWED_SPINS,
    getAllowedSpins,
    sanitizeFiberSpin,
    BUFFER_LAYOUT,
    createEngine,
    attachOrbitControls,
    buildYarn3DGeometry,
    exportObjMtl,
    exportGlb,
    buildBlenderCyclesScript,
    computeOzkayaHddp,
    unevenDiameterFactor,
    yarnDiameterFromTex,
    thirdMarledColor,
    hexToRgb01,
    mat4Ortho,
    mat4Perspective,
    mat4LookAt,
    mat4Mul
  };
})(typeof window !== 'undefined' ? window : globalThis);
