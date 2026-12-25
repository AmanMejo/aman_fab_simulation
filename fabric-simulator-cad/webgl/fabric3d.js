/* ============================================================================
 * Textile CAD Studio — Standalone 3D Woven, Knitted & Draped Cloth Builder
 * File: webgl/fabric3d.js
 * Global: window.TextileFabric3D
 * Zero external dependencies. Reuses window.TextileWebGL2 math when available,
 * with self-contained fallbacks for standalone Node VM tests.
 * ============================================================================ */
(function (root) {
  'use strict';

  // --------------------------------------------------------------------------
  // 1. Constants & Buffer Layout Contract
  // --------------------------------------------------------------------------
  const BUFFER_LAYOUT = Object.freeze({
    pos:   { components: 3, type: 'Float32Array', desc: 'Vertex position (x, y, z) in mm' },
    norm:  { components: 3, type: 'Float32Array', desc: 'Unit vertex normal (nx, ny, nz)' },
    tan:   { components: 3, type: 'Float32Array', desc: 'Unit fiber tangent (tx, ty, tz)' },
    col:   { components: 3, type: 'Float32Array', desc: 'Vertex RGB color [0..1]' },
    fiber: { components: 4, type: 'Float32Array', desc: 'Optical params (specGain, specPow, velvet, fiberKind)' },
    ao:    { components: 1, type: 'Float32Array', desc: 'Ambient occlusion [0..1]' },
    uv:    { components: 2, type: 'Float32Array', desc: 'Surface / micro-relief UV (mm or 0..1)' }
  });

  const DEFAULT_FIBER_OPTICS = {
    cotton:    { name: 'Cotton',    rho: 1.54, curl: 0.72, specPow: 7,  specGain: 0.05,  velvet: 0.24, rough: 0.048, stiff: 0.98, kind: 0.0 },
    polyester: { name: 'Polyester', rho: 1.38, curl: 0.20, specPow: 24, specGain: 0.38,  velvet: 0.10, rough: 0.018, stiff: 1.00, kind: 1.0 },
    wool:      { name: 'Wool',      rho: 1.31, curl: 0.95, specPow: 5,  specGain: 0.025, velvet: 0.42, rough: 0.068, stiff: 0.74, kind: 2.0 },
    linen:     { name: 'Linen',     rho: 1.50, curl: 0.14, specPow: 14, specGain: 0.14,  velvet: 0.14, rough: 0.054, stiff: 1.46, kind: 3.0 },
    silk:      { name: 'Silk',      rho: 1.34, curl: 0.32, specPow: 34, specGain: 0.56,  velvet: 0.07, rough: 0.008, stiff: 0.46, kind: 4.0 },
    viscose:   { name: 'Viscose',   rho: 1.52, curl: 0.28, specPow: 20, specGain: 0.34,  velvet: 0.11, rough: 0.015, stiff: 0.58, kind: 5.0 },
    nylon:     { name: 'Nylon',     rho: 1.14, curl: 0.22, specPow: 22, specGain: 0.30,  velvet: 0.10, rough: 0.015, stiff: 0.84, kind: 6.0 }
  };

  const DEFAULT_SPIN_PROFILES = {
    ring_carded:  { phi: 0.58, hair: 6.5, wrapper: false, b1: 10.4, b2: 2.25, f2: 0.080, loopShare: 0.62 },
    ring_combed:  { phi: 0.64, hair: 4.5, wrapper: false, b1: 12.4, b2: 2.55, f2: 0.045, loopShare: 0.68 },
    compact_ring: { phi: 0.72, hair: 2.2, wrapper: false, b1: 15.8, b2: 3.15, f2: 0.014, loopShare: 0.80 },
    rotor:        { phi: 0.54, hair: 3.6, wrapper: true,  b1: 13.8, b2: 2.85, f2: 0.024, loopShare: 0.78 },
    air_jet:      { phi: 0.62, hair: 2.8, wrapper: true,  b1: 16.4, b2: 3.25, f2: 0.012, loopShare: 0.84 },
    filament:     { phi: 0.82, hair: 0.0, wrapper: false, b1: 22.0, b2: 4.50, f2: 0.002, loopShare: 0.88 }
  };

  const WOVEN_STRUCTURES = {
    plain: {
      name: 'Plain Weave (1/1)',
      matrix: [[1, 0], [0, 1]]
    },
    twill22: {
      name: 'Twill 2/2 Z',
      matrix: [
        [1, 1, 0, 0],
        [0, 1, 1, 0],
        [0, 0, 1, 1],
        [1, 0, 0, 1]
      ]
    },
    twill_2_2_z: {
      name: 'Twill 2/2 Z',
      matrix: [
        [1, 1, 0, 0],
        [0, 1, 1, 0],
        [0, 0, 1, 1],
        [1, 0, 0, 1]
      ]
    },
    twill_2_2_s: {
      name: 'Twill 2/2 S',
      matrix: [
        [1, 1, 0, 0],
        [1, 0, 0, 1],
        [0, 0, 1, 1],
        [0, 1, 1, 0]
      ]
    },
    twill_2_1_z: {
      name: 'Twill 2/1 Z',
      matrix: [
        [1, 1, 0],
        [0, 1, 1],
        [1, 0, 1]
      ]
    },
    twill_2_1_s: {
      name: 'Twill 2/1 S',
      matrix: [
        [1, 1, 0],
        [1, 0, 1],
        [0, 1, 1]
      ]
    },
    denim31: {
      name: 'Denim 3/1 Z',
      matrix: [
        [1, 1, 1, 0],
        [0, 1, 1, 1],
        [1, 0, 1, 1],
        [1, 1, 0, 1]
      ]
    },
    twill_3_1_z: {
      name: 'Denim 3/1 Z',
      matrix: [
        [1, 1, 1, 0],
        [0, 1, 1, 1],
        [1, 0, 1, 1],
        [1, 1, 0, 1]
      ]
    },
    twill_3_1_s: {
      name: 'Twill 3/1 S',
      matrix: [
        [1, 1, 1, 0],
        [1, 1, 0, 1],
        [1, 0, 1, 1],
        [0, 1, 1, 1]
      ]
    },
    twill_1_3_z: {
      name: 'Twill 1/3 Z',
      matrix: [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0, 0, 1]
      ]
    },
    twill_1_3_s: {
      name: 'Twill 1/3 S',
      matrix: [
        [1, 0, 0, 0],
        [0, 0, 0, 1],
        [0, 0, 1, 0],
        [0, 1, 0, 0]
      ]
    },
    satin5: {
      name: '5-End Satin',
      matrix: [
        [1, 0, 1, 1, 1],
        [1, 1, 0, 1, 1],
        [1, 1, 1, 1, 0],
        [0, 1, 1, 1, 1],
        [1, 1, 1, 0, 1]
      ]
    },
    satin_5: {
      name: '5-End Satin',
      matrix: [
        [0, 1, 1, 1, 1],
        [1, 1, 0, 1, 1],
        [1, 1, 1, 1, 0],
        [1, 0, 1, 1, 1],
        [1, 1, 1, 0, 1]
      ]
    },
    sateen_5: {
      name: '5-End Sateen',
      matrix: [
        [1, 0, 0, 0, 0],
        [0, 0, 1, 0, 0],
        [0, 0, 0, 0, 1],
        [0, 1, 0, 0, 0],
        [0, 0, 0, 1, 0]
      ]
    },
    satin_8: {
      name: '8-End Satin',
      matrix: Array.from({ length: 8 }, (_, r) => {
        const tuck = (r * 3) % 8;
        return Array.from({ length: 8 }, (_, c) => (c === tuck ? 0 : 1));
      })
    },
    herringbone: {
      name: 'Herringbone 8',
      matrix: [
        [1, 1, 0, 0, 0, 0, 1, 1],
        [0, 1, 1, 0, 0, 1, 1, 0],
        [0, 0, 1, 1, 1, 1, 0, 0],
        [1, 0, 0, 1, 1, 0, 0, 1]
      ]
    },
    herringbone_8: {
      name: 'Herringbone 8',
      matrix: [
        [1, 1, 0, 0, 0, 0, 1, 1],
        [0, 1, 1, 0, 0, 1, 1, 0],
        [0, 0, 1, 1, 1, 1, 0, 0],
        [1, 0, 0, 1, 1, 0, 0, 1]
      ]
    },
    crowfoot_4: {
      name: 'Crowfoot 4',
      matrix: [0, 1, 3, 2].map(t => [0, 1, 2, 3].map(c => (c === t ? 0 : 1)))
    },
    hopsack: {
      name: 'Hopsack 2/2',
      matrix: [
        [1, 1, 0, 0],
        [1, 1, 0, 0],
        [0, 0, 1, 1],
        [0, 0, 1, 1]
      ]
    },
    basket_2_2: {
      name: 'Hopsack 2/2',
      matrix: [
        [1, 1, 0, 0],
        [1, 1, 0, 0],
        [0, 0, 1, 1],
        [0, 0, 1, 1]
      ]
    },
    oxford_2_1: {
      name: 'Oxford 2/1',
      matrix: [[1, 1, 0, 0], [0, 0, 1, 1]]
    },
    warp_rib: {
      name: 'Warp Rib 2/2',
      matrix: [[1, 0], [1, 0], [0, 1], [0, 1]]
    }
  };

  const KNIT_STRUCTURES = {
    jersey: {
      name: 'Single Jersey',
      isDoubleBed: false, isInterlock: false, ribContract: 0.0,
      matrix: [['K', 'K'], ['K', 'K']]
    },
    rib11: {
      name: '1×1 Rib',
      isDoubleBed: true, isInterlock: false, ribContract: 0.28,
      matrix: [['K', 'P'], ['K', 'P']]
    },
    rib_1x1: {
      name: '1×1 Rib',
      isDoubleBed: true, isInterlock: false, ribContract: 0.28,
      matrix: [['K', 'P'], ['K', 'P']]
    },
    rib22: {
      name: '2×2 Rib',
      isDoubleBed: true, isInterlock: false, ribContract: 0.36,
      matrix: [['K', 'K', 'P', 'P'], ['K', 'K', 'P', 'P']]
    },
    rib_2x2: {
      name: '2×2 Rib',
      isDoubleBed: true, isInterlock: false, ribContract: 0.36,
      matrix: [['K', 'K', 'P', 'P'], ['K', 'K', 'P', 'P']]
    },
    interlock: {
      name: 'Interlock',
      isDoubleBed: true, isInterlock: true, ribContract: 0.14,
      matrix: [['K', 'K'], ['K', 'K']]
    },
    purl: {
      name: 'Purl / Garter 1×1',
      isDoubleBed: true, isInterlock: false, ribContract: 0.06,
      matrix: [['K', 'K'], ['P', 'P']]
    },
    purl_1x1: {
      name: 'Purl / Garter 1×1',
      isDoubleBed: true, isInterlock: false, ribContract: 0.06,
      matrix: [['K', 'K'], ['P', 'P']]
    },
    pique: {
      name: 'Lacoste Piqué',
      isDoubleBed: false, isInterlock: false, ribContract: 0.08,
      matrix: [['K', 'T', 'K', 'T'], ['K', 'K', 'K', 'K'], ['T', 'K', 'T', 'K'], ['K', 'K', 'K', 'K']]
    },
    french_terry: {
      name: 'French Terry',
      isDoubleBed: false, isInterlock: false, ribContract: 0.05,
      matrix: [['K', 'I', 'K', 'I'], ['K', 'K', 'K', 'K'], ['I', 'K', 'I', 'K'], ['K', 'K', 'K', 'K']]
    },
    seed_moss: {
      name: 'Seed / Moss Stitch',
      isDoubleBed: true, isInterlock: false, ribContract: 0.08,
      matrix: [['K', 'P', 'K', 'P'], ['P', 'K', 'P', 'K'], ['K', 'P', 'K', 'P'], ['P', 'K', 'P', 'K']]
    }
  };

  // --------------------------------------------------------------------------
  // 2. Numeric, Color & Shared Engine Math Helpers
  // --------------------------------------------------------------------------
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function fin(v, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  }
  function wrapMod(n, m) {
    const k = Math.max(1, m | 0);
    return ((n % k) + k) % k;
  }
  function hash2D(a, b) {
    let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
    h = (h ^ (h >>> 13)) | 0;
    h = Math.imul(h, 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function smoothFade(u, a, b) {
    if (u <= a) return 1;
    if (u >= b) return 0;
    const t = (u - a) / (b - a);
    return 1 - t * t * (3 - 2 * t);
  }

  function hexToRgb01(hex, fallback) {
    const fb = fallback || [0.45, 0.56, 0.72];
    if (Array.isArray(hex) && hex.length >= 3) {
      const s = (hex[0] > 1.001 || hex[1] > 1.001 || hex[2] > 1.001) ? 1 / 255 : 1;
      return [clamp(fin(hex[0], fb[0]) * s, 0, 1), clamp(fin(hex[1], fb[1]) * s, 0, 1), clamp(fin(hex[2], fb[2]) * s, 0, 1)];
    }
    let str = String(hex || '').trim();
    if (!str) return fb.slice();
    if (str[0] === '#') str = str.slice(1);
    if (str.length === 3) str = str[0] + str[0] + str[1] + str[1] + str[2] + str[2];
    if (!/^[0-9a-fA-F]{6}$/.test(str)) return fb.slice();
    const n = parseInt(str, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function thirdMarledColor01(c1, c2) {
    const s2l = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const l2s = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
    const out = [
      clamp(l2s(0.5 * (s2l(c1[0]) + s2l(c2[0]))), 0, 1),
      clamp(l2s(0.5 * (s2l(c1[1]) + s2l(c2[1]))), 0, 1),
      clamp(l2s(0.5 * (s2l(c1[2]) + s2l(c2[2]))), 0, 1)
    ];
    const diff = Math.abs(c1[0] - c2[0]) + Math.abs(c1[1] - c2[1]) + Math.abs(c1[2] - c2[2]);
    if (diff < 0.35) {
      out[0] = clamp(out[0] * 1.18 + 0.04, 0, 1);
      out[1] = clamp(out[1] * 1.18 + 0.04, 0, 1);
      out[2] = clamp(out[2] * 1.18 + 0.04, 0, 1);
    }
    return out;
  }

  function getFiberOptic(key) {
    const ext = root && root.TextileWebGL2 && root.TextileWebGL2.FIBER_OPTICS;
    const raw = (ext && ext[key]) || DEFAULT_FIBER_OPTICS[key] || DEFAULT_FIBER_OPTICS.cotton;
    const base = DEFAULT_FIBER_OPTICS[key] || DEFAULT_FIBER_OPTICS.cotton;
    return {
      name: raw.name || base.name,
      rho: Math.max(0.85, fin(raw.rho, base.rho)),
      curl: clamp(fin(raw.curl, base.curl), 0, 1.5),
      specPow: clamp(fin(raw.specPow, base.specPow), 2, 120),
      specGain: clamp(fin(raw.specGain, base.specGain), 0, 1.5),
      velvet: clamp(fin(raw.velvet, base.velvet), 0, 1.0),
      rough: clamp(fin(raw.rough, base.rough), 0, 0.2),
      stiff: clamp(fin(raw.stiff, base.stiff), 0.2, 3.0),
      kind: fin(raw.kind, base.kind)
    };
  }

  function getSpinProfile(key) {
    const ext = root && root.TextileWebGL2 && root.TextileWebGL2.SPIN_PROFILES;
    const base = DEFAULT_SPIN_PROFILES[key] || DEFAULT_SPIN_PROFILES.ring_combed;
    const raw = (ext && ext[key]) || base;
    return {
      phi: clamp(fin(raw.phi, base.phi), 0.35, 0.85),
      hair: clamp(fin(raw.hair, base.hair), 0, 12),
      wrapper: raw.wrapper !== undefined ? !!raw.wrapper : base.wrapper,
      b1: Math.max(2, fin(raw.b1, base.b1)),
      b2: Math.max(0.8, fin(raw.b2, base.b2)),
      f2: clamp(fin(raw.f2, base.f2), 0.001, 0.30),
      loopShare: clamp(fin(raw.loopShare, base.loopShare), 0.2, 0.95)
    };
  }

  function localUnevenDiameterFactor(zMm, cvm, slubCfg, seed) {
    const cvmSafe = clamp(fin(cvm, 11.0), 0, 35);
    const amp = (cvmSafe / 100) * 1.125;
    const pBase = (seed | 0) * 0.37;
    const n = 0.52 * Math.sin(zMm * 3.1 + 0.4 + pBase)
      + 0.31 * Math.sin(zMm * 7.9 + 1.7 + pBase * 1.7)
      + 0.17 * Math.sin(zMm * 17.3 + 2.9 + pBase * 2.3);
    let factor = 1 + amp * n;

    const slubOn = typeof slubCfg === 'object' && slubCfg !== null ? !!slubCfg.slub : !!slubCfg;
    if (slubOn && slubCfg) {
      const slubDia = clamp(fin(slubCfg.slubDia, 1.8), 1.2, 4.0);
      const slubLen = clamp(fin(slubCfg.slubLen, 1.6), 0.4, 40.0);
      const slubPause = clamp(fin(slubCfg.slubPause, Math.max(1.0, slubLen * 1.2 + 1.0)), 0.6, 60.0);
      const slubRamp = clamp(fin(slubCfg.slubRamp, 0.45), 0.15, 1.0);
      const slubJitter = clamp(fin(slubCfg.slubJitter, 35), 0, 80);
      const slubNeck = clamp(fin(slubCfg.slubNeck, 6), 0, 25);
      const slubOnSlub = !!slubCfg.slubOnSlub;
      const sosMult = clamp(fin(slubCfg.sosMult, 1.35), 0.40, 2.20);
      const sosCount = clamp(Math.round(fin(slubCfg.sosCount, 1)), 1, 4);
      const sosWidth = clamp(fin(slubCfg.sosWidth, 36), 15, 75);
      const sosShift = clamp(fin(slubCfg.sosShift, 0), -50, 50);
      const basePeriod = Math.max(1.0, slubLen + slubPause);
      const pShape = clamp(1.6 / slubRamp, 1.6, 9.0);
      const uCut = 1.0 + 1.45 * slubRamp;
      const jit = slubJitter / 100;
      const seedHash = (seed | 0) * 31;
      const local = ((zMm % basePeriod) + basePeriod) % basePeriod;
      const idx = Math.floor(zMm / basePeriod);

      for (let pass = -1; pass <= 1; pass++) {
        const cIdx = idx + pass;
        const cellOrigin = pass * basePeriod;
        const availShift = Math.max(0, basePeriod - slubLen * 0.85) * 0.44;
        const center = cellOrigin + basePeriod * 0.5 + (hash2D(cIdx + seedHash, 91) - 0.5) * 2 * jit * availShift;
        const halfW = Math.max(0.12, slubLen * 0.5 * (1 + (hash2D(cIdx + seedHash, 137) - 0.5) * 0.50 * jit));
        const ampMult = 1 + (hash2D(cIdx + seedHash, 149) - 0.5) * 0.34 * jit;
        const uSigned = (local - center) / halfW;
        const u = Math.abs(uSigned);
        if (u < uCut) {
          const env = Math.exp(-0.693147 * Math.pow(u, pShape)) * smoothFade(u, 0.95, uCut);
          const carrierAmp = Math.max(0.1, (slubDia - 1) * ampMult);
          factor += carrierAmp * env;
          if (slubOnSlub && Math.abs(sosMult - 1.0) > 1e-3) {
            const sosJit = 1 + (hash2D(cIdx + seedHash, 193) - 0.5) * 0.26 * jit;
            const effSosMult = sosMult >= 1.0
              ? (1 + (sosMult - 1) * sosJit)
              : clamp(1 - (1 - sosMult) * sosJit, 0.35, 0.995);
            const localCarrier = 1 + carrierAmp * env;
            const sosDelta = localCarrier * (effSosMult - 1);
            const carrierGate = clamp(env * 1.25, 0, 1);
            const subHalfW = Math.max(0.06, (halfW * (sosWidth / 100)) / Math.max(1, sosCount * 0.72));
            const shiftMm = (sosShift / 100) * halfW * 0.85;
            const pSub = Math.max(2.1, pShape * 0.85);
            let sumSubEnv = 0;
            for (let q = 0; q < sosCount; q++) {
              const baseOff = sosCount > 1 ? (-0.58 + (1.16 * q) / (sosCount - 1)) * halfW : 0;
              const qJit = (hash2D(cIdx * 13 + q + seedHash, 173) - 0.5) * 0.22 * jit * halfW;
              const uSub = Math.abs(local - (center + baseOff + shiftMm + qJit)) / subHalfW;
              if (uSub < 2.3) {
                sumSubEnv += Math.exp(-0.693147 * Math.pow(uSub, pSub)) * smoothFade(uSub, 1.05, 2.3);
              }
            }
            if (sumSubEnv > 0) {
              const subMask = sosMult >= 1.0 ? Math.min(1.15, sumSubEnv) : Math.min(1.0, sumSubEnv);
              factor += sosDelta * carrierGate * subMask;
            }
          }
        }
        if (slubNeck > 0 && uSigned > 0.4 && uSigned < uCut + 1.6) {
          const uNeckCenter = 1.05 + 0.65 * slubRamp;
          const uNeck = (uSigned - uNeckCenter) / 0.52;
          if (Math.abs(uNeck) < 2.5) factor -= (slubNeck / 100) * Math.exp(-uNeck * uNeck);
        }
      }
    }
    const out = factor > 5.4 ? (5.4 + 0.9 * Math.tanh((factor - 5.4) / 0.9)) : factor;
    return Math.max(0.40, out);
  }

  function evalUneven(zMm, cvm, cfg, seed) {
    const ext = root && root.TextileWebGL2 && root.TextileWebGL2.unevenDiameterFactor;
    if (typeof ext === 'function') {
      const v = ext(zMm, cvm, cfg, seed);
      if (Number.isFinite(v) && v > 0) return v;
    }
    return localUnevenDiameterFactor(zMm, cvm, cfg, seed);
  }

  function localComputeOzkayaHddp(params) {
    const spin = params.spin || 'ring_combed';
    const sp = getSpinProfile(spin);
    const f1 = getFiberOptic(params.fiber1 || 'cotton');
    const f2 = getFiberOptic(params.fiber2 || 'polyester');
    const w1 = clamp(fin(params.blendPct, 100), 0, 100) / 100;
    const rhoF = 1 / ((w1 / f1.rho) + ((1 - w1) / f2.rho));
    const ply = clamp(Math.round(fin(params.ply, 1)), 1, 3);
    const plyTpm = clamp(fin(params.plyTpm, 0), 0, 4000);
    const trapFactor = ply > 1 ? clamp(1 - 0.18 * clamp(plyTpm / 1200, 0.4, 1.25), 0.76, 0.90) : 1.0;
    const hRaw = clamp(fin(params.hair, sp.hair), 0, 12);
    const hEff = hRaw * trapFactor;
    const dtex = clamp(fin(params.dtex, 1.5), 0.6, 8.0);
    const dFibMm = Math.sqrt((4 * dtex) / (10000 * Math.PI * Math.max(0.85, rhoF)));
    if (hEff <= 0.02 || spin === 'filament') {
      return { A1: 0, b1: 18, A2: 0, b2: 3.5, thw: 0, pOuter: 0, hairReachMm: 0, dFibMm, loopShare: sp.loopShare };
    }
    const texSingle = Math.max(0.5, fin(params.tex, 25) / ply);
    const neS = 590.54 / texSingle;
    const alphaE = (clamp(fin(params.singleTpm, 780), 0, 4000) / 39.3700787) / Math.sqrt(Math.max(0.05, neS));
    const stp = clamp(fin(params.staple, 30), 15, 80);
    const b1 = sp.b1 * clamp(0.84 + 0.055 * alphaE, 0.80, 1.24) * clamp(Math.pow(30 / stp, 0.16), 0.84, 1.16);
    const b2 = sp.b2 * clamp(0.88 + 0.035 * alphaE, 0.84, 1.18) * clamp(Math.pow(30 / stp, 0.25), 0.78, 1.20);
    const uniAreaMm = 0.5 * hEff * dFibMm;
    const A1 = clamp((1 - sp.f2) * uniAreaMm * b1, 0, 0.85);
    const A2 = clamp(sp.f2 * uniAreaMm * b2, 0, 0.16);
    const thw = (2 / 0.014) * ((A1 / b1) + (A2 / b2));
    const denomN = (1 - sp.f2) * b1 + sp.f2 * b2;
    const pOuter = denomN > 0 ? (sp.f2 * b2) / denomN : 0;
    const eps = 0.0042;
    const hairReachMm = clamp(Math.max(A1 > eps ? Math.log(A1 / eps) / b1 : 0, A2 > eps ? Math.log(A2 / eps) / b2 : 0), 0.025, 0.48);
    return { A1, b1, A2, b2, thw, pOuter, hairReachMm, dFibMm, loopShare: sp.loopShare };
  }

  function evalHddp(params) {
    const ext = root && root.TextileWebGL2 && root.TextileWebGL2.computeOzkayaHddp;
    if (typeof ext === 'function') {
      const h = ext(params);
      if (h && Number.isFinite(h.b1) && Number.isFinite(h.b2)) {
        const sp = getSpinProfile(params.spin || 'ring_combed');
        const b1 = Math.max(2, fin(h.b1, fin(h.hddpB1, sp.b1)));
        const b2 = Math.max(0.8, fin(h.b2, fin(h.hddpB2, sp.b2)));
        const f2Val = clamp(fin(h.f2, sp.f2), 0, 0.5);
        const denomN = (1 - f2Val) * b1 + f2Val * b2;
        const pOuterFallback = denomN > 0 ? (f2Val * b2) / denomN : 0;
        const rawReach = h.hairReachMm !== undefined ? h.hairReachMm : h.reachMm;
        const localFb = localComputeOzkayaHddp(params);
        return {
          A1: Math.max(0, fin(h.A1, fin(h.hddpA1, 0))),
          b1,
          A2: Math.max(0, fin(h.A2, fin(h.hddpA2, 0))),
          b2,
          thw: Math.max(0, fin(h.thw, fin(h.hddpThw, 0))),
          pOuter: clamp(fin(h.pOuter, pOuterFallback), 0, 0.5),
          hairReachMm: Math.max(0, fin(rawReach, localFb.hairReachMm)),
          dFibMm: Math.max(0.005, fin(h.dFibMm, localFb.dFibMm)),
          loopShare: clamp(fin(h.loopShare, sp.loopShare), 0.2, 0.95)
        };
      }
    }
    return localComputeOzkayaHddp(params);
  }

  function normalizeYarnSpec(raw, defaults) {
    const def = defaults || {};
    const fiber1 = String(raw.fiber1 || def.fiber1 || 'cotton');
    const fiber2 = String(raw.fiber2 || def.fiber2 || 'polyester');
    const spin = String(raw.spin || def.spin || 'ring_combed');
    const sp = getSpinProfile(spin);
    const f1 = getFiberOptic(fiber1);
    const f2 = getFiberOptic(fiber2);
    const blendPct = clamp(fin(raw.blendPct, fin(def.blendPct, 100)), 0, 100);
    const w1 = blendPct / 100;
    const rhoF = 1 / ((w1 / f1.rho) + ((1 - w1) / f2.rho));
    const phi = clamp(fin(raw.phi, fin(def.phi, sp.phi)), 0.35, 0.85);
    const tex = clamp(fin(raw.tex, fin(def.tex, 32)), 2, 400);
    const ply = clamp(Math.round(fin(raw.ply, fin(def.ply, 1))), 1, 3);
    const texSingle = tex / ply;
    const dSingle = Math.sqrt((4 * texSingle) / (Math.PI * 1000 * rhoF * phi));
    const rSingle = dSingle * 0.5;
    const orbitR = ply === 1 ? 0 : (ply === 2 ? rSingle : rSingle / (Math.sqrt(3) * 0.5));
    const d = Math.max(dSingle, (orbitR + rSingle) * 2);
    const singleTpm = clamp(fin(raw.singleTpm, fin(def.singleTpm, spin === 'filament' ? 120 : 760)), 0, 4000);
    const singleDir = (raw.singleDir || def.singleDir) === 'S' ? 'S' : 'Z';
    const plyTpm = clamp(fin(raw.plyTpm, fin(def.plyTpm, ply > 1 ? Math.round(singleTpm * 0.68) : 0)), 0, 4000);
    const plyDir = (raw.plyDir || def.plyDir) === 'Z' ? 'Z' : 'S';
    const hair = spin === 'filament' ? 0 : clamp(fin(raw.hair, fin(def.hair, sp.hair)), 0, 12);
    const cvm = clamp(fin(raw.cvm, fin(def.cvm, spin === 'filament' ? 1.5 : 11.5)), 0, 35);
    const color1 = hexToRgb01(raw.color1 !== undefined ? raw.color1 : def.color1, [0.16, 0.28, 0.46]);
    const color2 = hexToRgb01(raw.color2 !== undefined ? raw.color2 : def.color2, [0.85, 0.82, 0.75]);
    const color3 = thirdMarledColor01(color1, color2);
    const colorMode = (raw.colorMode || def.colorMode || 'solid');
    const melangePct = clamp(fin(raw.melangePct, fin(def.melangePct, 25)), 0, 100);
    const dtex = clamp(fin(raw.dtex, fin(def.dtex, 1.5)), 0.8, 6.0);
    const staple = clamp(fin(raw.staple, fin(def.staple, fiber1 === 'wool' ? 42 : 30)), 15, 80);

    const spec = {
      fiber1, fiber2, blendPct, spin, sp, f1, f2,
      rhoF, phi, tex, texSingle, ply, dSingle, rSingle, orbitR, d,
      singleTpm, singleDir, singleDirSign: singleDir === 'S' ? -1 : 1,
      plyTpm, plyDir, plyDirSign: plyDir === 'S' ? -1 : 1,
      hair, cvm, dtex, staple,
      color1, color2, color3, colorMode, melangePct,
      slub: !!(raw.slub !== undefined ? raw.slub : def.slub),
      slubDia: clamp(fin(raw.slubDia, fin(def.slubDia, 1.8)), 1.2, 4.0),
      slubLen: clamp(fin(raw.slubLen, fin(def.slubLen, 1.6)), 0.4, 40.0),
      slubPause: clamp(fin(raw.slubPause, fin(def.slubPause, 2.8)), 0.6, 60.0),
      slubRamp: clamp(fin(raw.slubRamp, fin(def.slubRamp, 0.45)), 0.15, 1.0),
      slubJitter: clamp(fin(raw.slubJitter, fin(def.slubJitter, 35)), 0, 80),
      slubNeck: clamp(fin(raw.slubNeck, fin(def.slubNeck, 6)), 0, 25),
      slubOnSlub: !!(raw.slubOnSlub !== undefined ? raw.slubOnSlub : def.slubOnSlub),
      sosMult: clamp(fin(raw.sosMult, fin(def.sosMult, 1.35)), 0.40, 2.20),
      sosCount: clamp(Math.round(fin(raw.sosCount, fin(def.sosCount, 1))), 1, 4),
      sosWidth: clamp(fin(raw.sosWidth, fin(def.sosWidth, 36)), 15, 75),
      sosShift: clamp(fin(raw.sosShift, fin(def.sosShift, 0)), -50, 50)
    };
    spec.hddp = evalHddp(spec);
    return spec;
  }

  // --------------------------------------------------------------------------
  // 3. Lightweight Dynamic Mesh Builder & mergeMeshChunks
  // --------------------------------------------------------------------------
  function createMeshWriter(estTris) {
    let cap = Math.max(256, (estTris | 0) || 1024);
    let pos = new Float32Array(cap * 9);
    let norm = new Float32Array(cap * 9);
    let tan = new Float32Array(cap * 9);
    let col = new Float32Array(cap * 9);
    let fiber = new Float32Array(cap * 12);
    let ao = new Float32Array(cap * 3);
    let uv = new Float32Array(cap * 6);
    let triCount = 0;

    function grow() {
      const next = Math.max(cap * 2, cap + 1024);
      const growArr = (arr, stride) => {
        const n = new Float32Array(next * stride);
        n.set(arr);
        return n;
      };
      pos = growArr(pos, 9);
      norm = growArr(norm, 9);
      tan = growArr(tan, 9);
      col = growArr(col, 9);
      fiber = growArr(fiber, 12);
      ao = growArr(ao, 3);
      uv = growArr(uv, 6);
      cap = next;
    }

    function pushVert(idx, x, y, z, nx, ny, nz, tx, ty, tz, r, g, b, f0, f1, f2, f3, a, u, v) {
      const i3 = idx * 3;
      const i4 = idx * 4;
      const i2 = idx * 2;
      pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen > 1e-6) {
        norm[i3] = nx / nLen; norm[i3 + 1] = ny / nLen; norm[i3 + 2] = nz / nLen;
      } else {
        norm[i3] = 0; norm[i3 + 1] = 0; norm[i3 + 2] = 1;
      }
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-6) {
        tan[i3] = tx / tLen; tan[i3 + 1] = ty / tLen; tan[i3 + 2] = tz / tLen;
      } else {
        tan[i3] = 1; tan[i3 + 1] = 0; tan[i3 + 2] = 0;
      }
      col[i3] = r; col[i3 + 1] = g; col[i3 + 2] = b;
      fiber[i4] = f0; fiber[i4 + 1] = f1; fiber[i4 + 2] = f2; fiber[i4 + 3] = f3;
      ao[idx] = a;
      uv[i2] = u; uv[i2 + 1] = v;
    }

    function pushTri(
      x0, y0, z0, nx0, ny0, nz0, tx0, ty0, tz0, r0, g0, b0, fp0, ao0, u0, v0,
      x1, y1, z1, nx1, ny1, nz1, tx1, ty1, tz1, r1, g1, b1, fp1, ao1, u1, v1,
      x2, y2, z2, nx2, ny2, nz2, tx2, ty2, tz2, r2, g2, b2, fp2, ao2, u2, v2
    ) {
      if (triCount >= cap) grow();
      const base = triCount * 3;
      pushVert(base,     x0, y0, z0, nx0, ny0, nz0, tx0, ty0, tz0, r0, g0, b0, fp0[0], fp0[1], fp0[2], fp0[3], ao0, u0, v0);
      pushVert(base + 1, x1, y1, z1, nx1, ny1, nz1, tx1, ty1, tz1, r1, g1, b1, fp1[0], fp1[1], fp1[2], fp1[3], ao1, u1, v1);
      pushVert(base + 2, x2, y2, z2, nx2, ny2, nz2, tx2, ty2, tz2, r2, g2, b2, fp2[0], fp2[1], fp2[2], fp2[3], ao2, u2, v2);
      triCount++;
    }

    function pushQuad(v0, v1, v2, v3) {
      // v = [x, y, z, nx, ny, nz, tx, ty, tz, r, g, b, fp, ao, u, v]
      pushTri(
        v0[0], v0[1], v0[2], v0[3], v0[4], v0[5], v0[6], v0[7], v0[8], v0[9], v0[10], v0[11], v0[12], v0[13], v0[14], v0[15],
        v1[0], v1[1], v1[2], v1[3], v1[4], v1[5], v1[6], v1[7], v1[8], v1[9], v1[10], v1[11], v1[12], v1[13], v1[14], v1[15],
        v2[0], v2[1], v2[2], v2[3], v2[4], v2[5], v2[6], v2[7], v2[8], v2[9], v2[10], v2[11], v2[12], v2[13], v2[14], v2[15]
      );
      pushTri(
        v0[0], v0[1], v0[2], v0[3], v0[4], v0[5], v0[6], v0[7], v0[8], v0[9], v0[10], v0[11], v0[12], v0[13], v0[14], v0[15],
        v2[0], v2[1], v2[2], v2[3], v2[4], v2[5], v2[6], v2[7], v2[8], v2[9], v2[10], v2[11], v2[12], v2[13], v2[14], v2[15],
        v3[0], v3[1], v3[2], v3[3], v3[4], v3[5], v3[6], v3[7], v3[8], v3[9], v3[10], v3[11], v3[12], v3[13], v3[14], v3[15]
      );
    }

    function finalize(strandCount, hairCount) {
      const pOut = pos.subarray(0, triCount * 9).slice();
      const nOut = norm.subarray(0, triCount * 9).slice();
      const tOut = tan.subarray(0, triCount * 9).slice();
      const cOut = col.subarray(0, triCount * 9).slice();
      const fOut = fiber.subarray(0, triCount * 12).slice();
      const aOut = ao.subarray(0, triCount * 3).slice();
      const uOut = uv.subarray(0, triCount * 6).slice();
      return {
        pos: pOut, norm: nOut, tan: tOut, col: cOut, fiber: fOut, ao: aOut, uv: uOut,
        triCount, strandCount: strandCount | 0, hairCount: hairCount | 0,
        bounds: computeBounds(pOut)
      };
    }

    return { pushTri, pushQuad, finalize, get triCount() { return triCount; } };
  }

  function computeBounds(posArr) {
    if (!posArr || posArr.length < 3) {
      return { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], radius: 1 };
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < posArr.length; i += 3) {
      const x = posArr[i], y = posArr[i + 1], z = posArr[i + 2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    if (!Number.isFinite(minX)) {
      return { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], radius: 1 };
    }
    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);
    const radius = Math.max(0.1, 0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ));
    return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ], center: [cx, cy, cz], radius };
  }

  function mergeMeshChunks(chunks) {
    const valid = (Array.isArray(chunks) ? chunks : []).filter(c => c && c.triCount > 0 && c.pos);
    if (valid.length === 0) {
      return {
        pos: new Float32Array(0), norm: new Float32Array(0), tan: new Float32Array(0),
        col: new Float32Array(0), fiber: new Float32Array(0), ao: new Float32Array(0), uv: new Float32Array(0),
        triCount: 0, strandCount: 0, hairCount: 0,
        bounds: { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], radius: 1 }
      };
    }
    let totalTris = 0, totalStrands = 0, totalHairs = 0;
    for (let i = 0; i < valid.length; i++) {
      totalTris += valid[i].triCount | 0;
      totalStrands += valid[i].strandCount | 0;
      totalHairs += valid[i].hairCount | 0;
    }
    const pos = new Float32Array(totalTris * 9);
    const norm = new Float32Array(totalTris * 9);
    const tan = new Float32Array(totalTris * 9);
    const col = new Float32Array(totalTris * 9);
    const fiber = new Float32Array(totalTris * 12);
    const ao = new Float32Array(totalTris * 3);
    const uv = new Float32Array(totalTris * 6);

    let offT = 0;
    for (let i = 0; i < valid.length; i++) {
      const c = valid[i];
      const n3 = c.triCount * 9;
      const n4 = c.triCount * 12;
      const n1 = c.triCount * 3;
      const n2 = c.triCount * 6;
      const copySafe = (dst, src, off, len, fb) => {
        if (!src) {
          for (let k = 0; k < len; k++) dst[off + k] = fb;
          return;
        }
        const m = Math.min(len, src.length);
        for (let k = 0; k < m; k++) {
          const v = src[k];
          dst[off + k] = Number.isFinite(v) ? v : fb;
        }
        for (let k = m; k < len; k++) dst[off + k] = fb;
      };
      copySafe(pos, c.pos, offT * 9, n3, 0);
      copySafe(norm, c.norm, offT * 9, n3, 0);
      copySafe(tan, c.tan, offT * 9, n3, 0);
      copySafe(col, c.col, offT * 9, n3, 0.5);
      copySafe(fiber, c.fiber, offT * 12, n4, 0.1);
      copySafe(ao, c.ao, offT * 3, n1, 1.0);
      copySafe(uv, c.uv, offT * 6, n2, 0);
      offT += c.triCount;
    }
    return {
      pos, norm, tan, col, fiber, ao, uv,
      triCount: totalTris,
      strandCount: totalStrands,
      hairCount: totalHairs,
      bounds: computeBounds(pos)
    };
  }

  // --------------------------------------------------------------------------
  // 4. Shared 3D Fiber-Bundle Ribbon & Ozkaya Hair Ribbon Helpers
  // --------------------------------------------------------------------------
  function assignBundleFiberAndColor(spec, plyIdx, laneIdx, threadSeed) {
    const isSecFiber = spec.blendPct < 100 && hash2D(threadSeed * 31 + laneIdx, plyIdx * 17 + 7) >= (spec.blendPct / 100);
    const fo = isSecFiber ? spec.f2 : spec.f1;
    const isFil = spec.spin === 'filament';
    const fp = [
      isFil ? Math.max(0.28, fo.specGain) : fo.specGain,
      isFil ? Math.max(20, fo.specPow) : fo.specPow,
      isFil ? Math.min(0.10, fo.velvet) : fo.velvet,
      fo.kind
    ];
    let baseRgb = spec.color1;
    if (spec.colorMode === 'marled' && spec.ply > 1) {
      baseRgb = [spec.color1, spec.color2, spec.color3][wrapMod(plyIdx, 3)];
    } else if (spec.colorMode === 'melange') {
      const mPct = spec.melangePct / 100;
      if (hash2D(threadSeed * 23 + laneIdx * 3, plyIdx * 41 + 11) < mPct) {
        baseRgb = spec.color2;
      }
    }
    const toneJitter = (hash2D(threadSeed * 19 + laneIdx, plyIdx * 29 + 53) - 0.5) * (isFil ? 0.04 : (fo.kind === 3.0 ? 0.16 : 0.09));
    return {
      fp,
      r: clamp(baseRgb[0] * (1 + toneJitter), 0, 1),
      g: clamp(baseRgb[1] * (1 + toneJitter), 0, 1),
      b: clamp(baseRgb[2] * (1 + toneJitter), 0, 1)
    };
  }

  function buildOrthonormalFrame(tx, ty, tz, refX, refY, refZ) {
    const tLen = Math.hypot(tx, ty, tz) || 1;
    const utx = tx / tLen, uty = ty / tLen, utz = tz / tLen;
    let bx = refX, by = refY, bz = refZ;
    const d = bx * utx + by * uty + bz * utz;
    bx -= d * utx; by -= d * uty; bz -= d * utz;
    let bLen = Math.hypot(bx, by, bz);
    if (bLen < 1e-4) {
      if (Math.abs(utx) < 0.85) { bx = 0; by = utz; bz = -uty; }
      else { bx = -utz; by = 0; bz = utx; }
      bLen = Math.hypot(bx, by, bz) || 1;
    }
    bx /= bLen; by /= bLen; bz /= bLen;
    const nx = uty * bz - utz * by;
    const ny = utz * bx - utx * bz;
    const nz = utx * by - uty * bx;
    return [utx, uty, utz, bx, by, bz, nx, ny, nz];
  }

  // Emit one tapered 3D Ozkaya (2007) hair ribbon anchored on a yarn frame
  // Uses vUv.x in [0..1] (root->tip) and vUv.y in [-1..+1] (left->right edge) matching engine.js
  function emitOzkayaHairRibbon(writer, originX, originY, originZ, radX, radY, radZ, tanX, tanY, tanZ, sideX, sideY, sideZ, outLenMm, axDriftMm, ribbonW, rgb, fp, curl, seedA, seedB, isLoop, segs) {
    const nSegs = Math.max(4, segs | 0);
    let prevL = null, prevR = null;
    const archPhase = (seedA - 0.5) * 2.2;
    for (let s = 0; s <= nSegs; s++) {
      const t = s / nSegs;
      let reach, drift;
      if (isLoop) {
        reach = outLenMm * Math.sin(Math.PI * t);
        drift = axDriftMm * (t - 0.5);
      } else {
        reach = outLenMm * Math.pow(t, 0.85);
        drift = axDriftMm * Math.pow(t, 1.25);
      }
      const sCurve = curl * 0.10 * outLenMm * Math.sin(t * 5.8 + archPhase);
      const px = originX + radX * reach + tanX * drift + sideX * sCurve;
      const py = originY + radY * reach + tanY * drift + sideY * sCurve;
      const pz = originZ + radZ * reach + tanZ * drift + sideZ * sCurve;
      const hw = ribbonW * (isLoop ? (0.68 + 0.32 * Math.sin(Math.PI * t)) : Math.max(0.14, 1 - 0.84 * t));

      const dtX = tanX * (axDriftMm / nSegs) + radX * (isLoop ? Math.PI * outLenMm * Math.cos(Math.PI * t) / nSegs : outLenMm / nSegs);
      const dtY = tanY * (axDriftMm / nSegs) + radY * (isLoop ? Math.PI * outLenMm * Math.cos(Math.PI * t) / nSegs : outLenMm / nSegs);
      const dtZ = tanZ * (axDriftMm / nSegs) + radZ * (isLoop ? Math.PI * outLenMm * Math.cos(Math.PI * t) / nSegs : outLenMm / nSegs);
      const hLen = Math.hypot(dtX, dtY, dtZ) || 1;
      const htx = dtX / hLen, hty = dtY / hLen, htz = dtZ / hLen;
      const rimAO = 0.72 + 0.28 * (isLoop ? Math.sin(Math.PI * t) : t);
      const bright = 0.92 + 0.14 * (isLoop ? Math.sin(Math.PI * t) : t) + (seedB - 0.5) * 0.06;
      const rC = clamp(rgb[0] * bright, 0, 1);
      const gC = clamp(rgb[1] * bright, 0, 1);
      const bC = clamp(rgb[2] * bright, 0, 1);

      // Cross-width UV MUST span [-1, +1] for engine.js ribbon normal/edge-fade shader
      const curL = [
        px - sideX * hw, py - sideY * hw, pz - sideZ * hw,
        radX, radY, radZ, htx, hty, htz, rC, gC, bC, fp, rimAO, t, -1.0
      ];
      const curR = [
        px + sideX * hw, py + sideY * hw, pz + sideZ * hw,
        radX, radY, radZ, htx, hty, htz, rC, gC, bC, fp, rimAO, t, 1.0
      ];
      if (prevL) writer.pushQuad(prevL, prevR, curR, curL);
      prevL = curL;
      prevR = curR;
    }
  }

  // Emit one helical multi-fiber yarn along a sampled 3D centerline
  // centers: array of { x, y, z, tx, ty, tz, rx, ry, rz, sMm, ao, halfW, halfH }
  function emitMultiStrandYarn(writer, centers, spec, bundlesPerPly, threadSeed, hairBudget, isClosedRing, coreSidesOverride) {
    const nPts = centers.length;
    if (nPts < 2) return 0;
    const plyCount = spec.ply;
    const hddp = spec.hddp;
    const isFil = spec.spin === 'filament';
    const isRotor = spec.spin === 'rotor';
    const isAirJet = spec.spin === 'air_jet';
    const strandTwistPerMm = isAirJet ? 0 : (spec.singleTpm / 1000);
    const plyTwistPerMm = spec.plyTpm / 1000;
    const totalBundles = plyCount * bundlesPerPly;
    const bAngleBase = (2 * Math.PI) / Math.max(1, bundlesPerPly);
    // True Bishop / Parallel-Transport frames eliminate ring pinches & flips on vertical warps & tight knit bends
    const frames = new Array(nPts);
    {
      const c0 = centers[0];
      frames[0] = buildOrthonormalFrame(c0.tx, c0.ty, c0.tz, c0.rx, c0.ry, c0.rz);
      for (let i = 1; i < nPts; i++) {
        const c = centers[i];
        const tLen = Math.hypot(c.tx, c.ty, c.tz) || 1;
        const utx = c.tx / tLen, uty = c.ty / tLen, utz = c.tz / tLen;
        const prev = frames[i - 1];
        let bx = prev[3], by = prev[4], bz = prev[5];
        const dotBT = bx * utx + by * uty + bz * utz;
        bx -= dotBT * utx; by -= dotBT * uty; bz -= dotBT * utz;
        let bLen = Math.hypot(bx, by, bz);
        if (bLen < 1e-4) {
          frames[i] = buildOrthonormalFrame(utx, uty, utz, c.rx, c.ry, c.rz);
        } else {
          bx /= bLen; by /= bLen; bz /= bLen;
          const nx = uty * bz - utz * by;
          const ny = utz * bx - utx * bz;
          const nz = utx * by - uty * bx;
          frames[i] = [utx, uty, utz, bx, by, bz, nx, ny, nz];
        }
      }
    }

    // Precompute slub diameter factor AND properly integrated helical/ply phase (NEVER multiply localTw * large sMm seed!)
    const slubArr = new Float32Array(nPts);
    const strandPhaseArr = new Float32Array(nPts);
    const plyPhaseArr = new Float32Array(nPts);
    const strandSeedPhase = (threadSeed * 1.97) % (Math.PI * 2);
    const plySeedPhase = (threadSeed * 1.13) % (Math.PI * 2);
    let accStrandP = strandSeedPhase;
    let accPlyP = plySeedPhase;
    for (let i = 0; i < nPts; i++) {
      const mLocal = spec.cvm > 0.05 || spec.slub
        ? evalUneven(centers[i].sMm, spec.cvm, spec, threadSeed)
        : 1.0;
      slubArr[i] = mLocal;
      if (i > 0) {
        const ds = Math.max(0, centers[i].sMm - centers[i - 1].sMm);
        const mAvg = Math.max(0.42, 0.5 * (slubArr[i - 1] + mLocal));
        const locTw = isAirJet ? 0 : (strandTwistPerMm / Math.pow(mAvg, 0.72));
        accStrandP += spec.singleDirSign * 2 * Math.PI * locTw * ds;
        accPlyP += spec.plyDirSign * 2 * Math.PI * plyTwistPerMm * ds;
      }
      strandPhaseArr[i] = accStrandP;
      plyPhaseArr[i] = accPlyP;
    }

    // Compute max per-segment helical twist step so inner core stays strictly inside outer ribbon chords (zero ring-slicing!)
    let maxDSmm = 0;
    for (let i = 1; i < nPts; i++) {
      const ds = Math.abs(centers[i].sMm - centers[i - 1].sMm);
      if (ds > maxDSmm) maxDSmm = ds;
    }
    const maxStepAng = 2 * Math.PI * (strandTwistPerMm + plyTwistPerMm) * maxDSmm;
    const chordSag = Math.max(0.50, Math.cos(Math.min(Math.PI * 0.48, maxStepAng * 0.55)));
    const safeCoreRatio = clamp(Math.min(0.72, chordSag * 0.80), 0.42, 0.72);

    // Deep-shadowed solid inner core tube inside every ply so yarns never look hollow or show smooth grey bands
    const coreSides = coreSidesOverride ? Math.max(6, coreSidesOverride | 0) : (plyCount > 1 ? 10 : 14);
    const coreColBase = spec.colorMode === 'melange'
      ? [
          0.5 * (spec.color1[0] + spec.color2[0]) * 0.78,
          0.5 * (spec.color1[1] + spec.color2[1]) * 0.78,
          0.5 * (spec.color1[2] + spec.color2[2]) * 0.78
        ]
      : [spec.color1[0] * 0.78, spec.color1[1] * 0.78, spec.color1[2] * 0.78];
    const coreFp = [spec.f1.specGain * 0.25, Math.max(4, spec.f1.specPow * 0.7), spec.f1.velvet * 0.5, spec.f1.kind];
    for (let p = 0; p < plyCount; p++) {
      const plyPhase0 = (2 * Math.PI * p) / plyCount + threadSeed * 1.13;
      const plyOrbitFrac = plyCount === 1 ? 0 : (spec.orbitR / Math.max(1e-4, spec.d * 0.5));
      const plyRadFrac = plyCount === 1 ? 1.0 : (spec.rSingle / Math.max(1e-4, spec.d * 0.5));
      const coreRScale = plyRadFrac * safeCoreRatio;
      const pCol = (spec.colorMode === 'marled' && plyCount > 1)
        ? [spec.color1, spec.color2, spec.color3][wrapMod(p, 3)].map(v => v * 0.60)
        : coreColBase;
      const ringVerts = new Array(nPts);
      const ringCenters = new Array(nPts);
      for (let i = 0; i < nPts; i++) {
        const c = centers[i];
        const fr = frames[i];
        const mLocal = Math.max(0.45, slubArr[i]);
        const effHW = c.halfW * mLocal;
        const effHH = c.halfH * mLocal;
        const plyAng = plyPhase0 + (plyPhaseArr[i] - plySeedPhase);
        const pCy = Math.cos(plyAng) * plyOrbitFrac * effHW;
        const pCz = Math.sin(plyAng) * plyOrbitFrac * effHH;
        const cx = c.x + fr[3] * pCy + fr[6] * pCz;
        const cy = c.y + fr[4] * pCy + fr[7] * pCz;
        const cz = c.z + fr[5] * pCy + fr[8] * pCz;
        ringCenters[i] = [cx, cy, cz];
        const aoCoreBase = clamp(c.ao * 0.72, 0.34, 0.78);
        const verts = new Array(coreSides + 1);
        for (let k = 0; k <= coreSides; k++) {
          const ang = (k / coreSides) * Math.PI * 2;
          const groove = 0.84 + 0.16 * Math.sin(ang * 3 + c.sMm * 14 * (spec.singleDirSign || 1));
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const ox = fr[3] * ca * effHW * coreRScale + fr[6] * sa * effHH * coreRScale;
          const oy = fr[4] * ca * effHW * coreRScale + fr[7] * sa * effHH * coreRScale;
          const oz = fr[5] * ca * effHW * coreRScale + fr[8] * sa * effHH * coreRScale;
          const nLen = Math.hypot(ox, oy, oz) || 1;
          verts[k] = [
            cx + ox, cy + oy, cz + oz,
            ox / nLen, oy / nLen, oz / nLen,
            fr[0], fr[1], fr[2],
            pCol[0], pCol[1], pCol[2],
            coreFp, aoCoreBase * groove, c.sMm, 0.0
          ];
        }
        ringVerts[i] = verts;
      }
      for (let i = 0; i < nPts - 1; i++) {
        const r0 = ringVerts[i], r1 = ringVerts[i + 1];
        for (let k = 0; k < coreSides; k++) {
          writer.pushQuad(r0[k], r0[k + 1], r1[k + 1], r1[k]);
        }
      }
      // Flat end-caps on cut ends (prevents hollow pipe look on woven/open yarns)
      if (!isClosedRing && nPts >= 2) {
        const f0 = frames[0], fN = frames[nPts - 1];
        const c0 = ringCenters[0], cN = ringCenters[nPts - 1];
        const r0 = ringVerts[0], rN = ringVerts[nPts - 1];
        for (let k = 0; k < coreSides; k++) {
          writer.pushTri(
            c0[0], c0[1], c0[2], -f0[0], -f0[1], -f0[2], f0[3], f0[4], f0[5], pCol[0] * 0.88, pCol[1] * 0.88, pCol[2] * 0.88, coreFp, 0.62, 0, 0,
            r0[k + 1][0], r0[k + 1][1], r0[k + 1][2], -f0[0], -f0[1], -f0[2], f0[3], f0[4], f0[5], pCol[0] * 0.88, pCol[1] * 0.88, pCol[2] * 0.88, coreFp, 0.62, 0, 0,
            r0[k][0], r0[k][1], r0[k][2], -f0[0], -f0[1], -f0[2], f0[3], f0[4], f0[5], pCol[0] * 0.88, pCol[1] * 0.88, pCol[2] * 0.88, coreFp, 0.62, 0, 0
          );
          writer.pushTri(
            cN[0], cN[1], cN[2], fN[0], fN[1], fN[2], fN[3], fN[4], fN[5], pCol[0] * 0.88, pCol[1] * 0.88, pCol[2] * 0.88, coreFp, 0.62, 0, 0,
            rN[k][0], rN[k][1], rN[k][2], fN[0], fN[1], fN[2], fN[3], fN[4], fN[5], pCol[0] * 0.88, pCol[1] * 0.88, pCol[2] * 0.88, coreFp, 0.62, 0, 0,
            rN[k + 1][0], rN[k + 1][1], rN[k + 1][2], fN[0], fN[1], fN[2], fN[3], fN[4], fN[5], pCol[0] * 0.88, pCol[1] * 0.88, pCol[2] * 0.88, coreFp, 0.62, 0, 0
          );
        }
      }
    }

    // Outer helical overlapping fiber ribbons hugging the elliptical ply contour smoothly (zero tangent blades!)
    const halfAng = clamp(bAngleBase * 0.80, 0.16, 0.68);
    for (let p = 0; p < plyCount; p++) {
      const plyPhase0 = (2 * Math.PI * p) / plyCount + threadSeed * 1.13;
      const plyOrbitFrac = plyCount === 1 ? 0 : (spec.orbitR / Math.max(1e-4, spec.d * 0.5));
      const plyRadFrac = plyCount === 1 ? 1.0 : (spec.rSingle / Math.max(1e-4, spec.d * 0.5));

      for (let b = 0; b < bundlesPerPly; b++) {
        const meta = assignBundleFiberAndColor(spec, p, b, threadSeed);
        const phaseOff = b * bAngleBase + (hash2D(threadSeed * 43 + b, p * 71 + 3) - 0.5) * 0.30;
        const migFreq = isFil ? 0 : (0.55 + hash2D(b + threadSeed * 7, p + 19) * 0.8);
        const migPhase = hash2D(b * 13 + threadSeed, p * 23 + 5) * 6.283;
        const creaseShade = 0.84 + 0.16 * hash2D(b * 5 + 3, p + threadSeed * 11);

        let prevL = null, prevR = null;
        for (let i = 0; i < nPts; i++) {
          const c = centers[i];
          const fr = frames[i];
          const utx = fr[0], uty = fr[1], utz = fr[2];
          const bx = fr[3], by = fr[4], bz = fr[5];
          const nx = fr[6], ny = fr[7], nz = fr[8];

          const mLocal = Math.max(0.45, slubArr[i]);
          const effHW = c.halfW * mLocal;
          const effHH = c.halfH * mLocal;

          const plyAng = plyPhase0 + (plyPhaseArr[i] - plySeedPhase);
          const pCy = Math.cos(plyAng) * plyOrbitFrac;
          const pCz = Math.sin(plyAng) * plyOrbitFrac;

          // Subtle radial migration hugging the inner core tube (integrated twist phase — zero ringing!)
          const localTw = isAirJet ? 0 : (strandTwistPerMm / Math.max(0.42, Math.pow(mLocal, 0.72)));
          const sAng = phaseOff + strandPhaseArr[i];
          const mig = isFil ? 0.97 : (0.94 + 0.05 * (0.5 + 0.5 * Math.sin(c.sMm * migFreq + migPhase)));
          const locR = plyRadFrac * mig;

          // Curved elliptical edge placement — gentle overlap guarantees zero dark seam cracks
          const angL = sAng - halfAng;
          const angR = sAng + halfAng;
          const cL = Math.cos(angL), sL = Math.sin(angL);
          const cR = Math.cos(angR), sR = Math.sin(angR);
          const locRL = locR * 0.992;
          const offYL = (pCy + cL * locRL) * effHW;
          const offZL = (pCz + sL * locRL) * effHH;
          const offYR = (pCy + cR * locR) * effHW;
          const offZR = (pCz + sR * locR) * effHH;

          const pxL = c.x + bx * offYL + nx * offZL;
          const pyL = c.y + by * offYL + ny * offZL;
          const pzL = c.z + bz * offYL + nz * offZL;
          const pxR = c.x + bx * offYR + nx * offZR;
          const pyR = c.y + by * offYR + ny * offZR;
          const pzR = c.z + bz * offYR + nz * offZR;

          // Smooth outward elliptical normals at angL and angR (no flat plank breaks!)
          const invHW = 1 / Math.max(1e-4, effHW);
          const invHH = 1 / Math.max(1e-4, effHH);
          const rOyL = cL * invHW, rOzL = sL * invHH;
          let nLx = bx * rOyL + nx * rOzL, nLy = by * rOyL + ny * rOzL, nLz = bz * rOyL + nz * rOzL;
          const nLl = Math.hypot(nLx, nLy, nLz) || 1;
          nLx /= nLl; nLy /= nLl; nLz /= nLl;

          const rOyR = cR * invHW, rOzR = sR * invHH;
          let nRx = bx * rOyR + nx * rOzR, nRy = by * rOyR + ny * rOzR, nRz = bz * rOyR + nz * rOzR;
          const nRl = Math.hypot(nRx, nRy, nRz) || 1;
          nRx /= nRl; nRy /= nRl; nRz /= nRl;

          // Tangent width direction for helical fiber orientation
          const wOy = -Math.sin(sAng) * effHW * plyRadFrac;
          const wOz =  Math.cos(sAng) * effHH * plyRadFrac;
          const wMag = Math.hypot(wOy, wOz) || 1;
          const wx = (bx * wOy + nx * wOz) / wMag;
          const wy = (by * wOy + ny * wOz) / wMag;
          const wz = (bz * wOy + nz * wOz) / wMag;

          // Helical fiber tangent
          const helSlope = spec.singleDirSign * Math.atan(2 * Math.PI * spec.rSingle * mLocal * localTw);
          const cosH = Math.cos(helSlope), sinH = Math.sin(helSlope);
          const txF = utx * cosH + wx * sinH;
          const tyF = uty * cosH + wy * sinH;
          const tzF = utz * cosH + wz * sinH;

          // Micro-staple break gap darkening (non-filament)
          let stapleGap = 1.0;
          if (!isFil) {
            const stp = Math.sin(c.sMm * 1.45 + b * 2.7 + threadSeed * 0.9);
            if (stp < -0.92) stapleGap = 0.78;
          }
          const valleyAO = (0.80 + 0.20 * mig) * creaseShade * stapleGap;
          const aoVal = clamp(c.ao * valleyAO, 0.28, 1.0);
          const uCord = c.sMm;

          // Ribbon cross-width UV spans [-1, +1] matching engine.js shader!
          const curL = [
            pxL, pyL, pzL,
            nLx, nLy, nLz, txF, tyF, tzF,
            meta.r, meta.g, meta.b, meta.fp, aoVal * 0.90, uCord, -1.0
          ];
          const curR = [
            pxR, pyR, pzR,
            nRx, nRy, nRz, txF, tyF, tzF,
            meta.r, meta.g, meta.b, meta.fp, aoVal * 0.99, uCord, 1.0
          ];
          if (prevL) writer.pushQuad(prevL, prevR, curR, curL);
          prevL = curL;
          prevR = curR;
        }
      }
    }

    // Subtle Rotor (OE) belly-bands or Air-Jet (MVS) fascia wraps
    if ((isRotor || isAirJet) && nPts >= 4) {
      const wrapStep = isAirJet ? 2 : 3;
      const wCol = [spec.color1[0] * 0.88, spec.color1[1] * 0.88, spec.color1[2] * 0.88];
      const wFp = [spec.f1.specGain, spec.f1.specPow, spec.f1.velvet, spec.f1.kind];
      for (let i = 1; i < nPts - 1; i += wrapStep) {
        if (hash2D(i + threadSeed * 17, isAirJet ? 901 : 809) > (isAirJet ? 0.65 : 0.42)) continue;
        const c = centers[i];
        const fr = frames[i];
        const mLocal = slubArr[i];
        const effHW = c.halfW * mLocal * 1.04;
        const effHH = c.halfH * mLocal * 1.04;
        const bandW = Math.max(0.012, spec.d * (isAirJet ? 0.14 : 0.10));
        const turns = isAirJet ? 1.0 : 0.75;
        const segs = 12;
        let prevL = null, prevR = null;
        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          const ang = t * Math.PI * 2 * turns + hash2D(i, threadSeed) * 6.283;
          const cx = Math.cos(ang), sy = Math.sin(ang);
          const ox = fr[3] * cx * effHW + fr[6] * sy * effHH;
          const oy = fr[4] * cx * effHW + fr[7] * sy * effHH;
          const oz = fr[5] * cx * effHW + fr[8] * sy * effHH;
          const axShift = (t - 0.5) * bandW * (isAirJet ? 3.5 : 1.6);
          const px = c.x + ox + fr[0] * axShift;
          const py = c.y + oy + fr[1] * axShift;
          const pz = c.z + oz + fr[2] * axShift;
          const rnL = Math.hypot(ox, oy, oz) || 1;
          const rnX = ox / rnL, rnY = oy / rnL, rnZ = oz / rnL;
          const hW = bandW * 0.42;
          const curL = [px - fr[0] * hW, py - fr[1] * hW, pz - fr[2] * hW, rnX, rnY, rnZ, -sy * fr[3] + cx * fr[6], -sy * fr[4] + cx * fr[7], -sy * fr[5] + cx * fr[8], wCol[0], wCol[1], wCol[2], wFp, c.ao * 0.88, t, -1.0];
          const curR = [px + fr[0] * hW, py + fr[1] * hW, pz + fr[2] * hW, rnX, rnY, rnZ, -sy * fr[3] + cx * fr[6], -sy * fr[4] + cx * fr[7], -sy * fr[5] + cx * fr[8], wCol[0], wCol[1], wCol[2], wFp, c.ao * 0.88, t, 1.0];
          if (prevL) writer.pushQuad(prevL, prevR, curR, curL);
          prevL = curL;
          prevR = curR;
        }
      }
    }

    // 3D Ozkaya, Acar & Jackson (2007) Bi-Exponential HDDP Hair Ribbons
    let emittedHairs = 0;
    if (hairBudget > 0 && hddp.hairReachMm > 0.01 && hddp.A1 + hddp.A2 > 1e-4 && !isFil) {
      const ribbonW = clamp(hddp.dFibMm * 0.42, 0.0045, 0.0075);
      const hRgb = [
        spec.colorMode === 'melange' ? 0.5 * (spec.color1[0] + spec.color2[0]) : spec.color1[0],
        spec.colorMode === 'melange' ? 0.5 * (spec.color1[1] + spec.color2[1]) : spec.color1[1],
        spec.colorMode === 'melange' ? 0.5 * (spec.color1[2] + spec.color2[2]) : spec.color1[2]
      ];
      const hFp = [spec.f1.specGain * 0.72, spec.f1.specPow, Math.min(0.80, spec.f1.velvet * 1.35 + 0.08), spec.f1.kind + 0.5];
      for (let h = 0; h < hairBudget; h++) {
        const uIdx = hash2D(threadSeed * 53 + h, 701);
        const i = clamp(Math.floor(uIdx * (nPts - 1)), 0, nPts - 2);
        const c = centers[i];
        const fr = frames[i];
        const az = hash2D(threadSeed * 89 + h, 719) * Math.PI * 2;
        const ca = Math.cos(az), sa = Math.sin(az);
        const mLocal = Math.max(0.45, slubArr[i]);
        const ox = fr[3] * ca * c.halfW * mLocal * 0.94 + fr[6] * sa * c.halfH * mLocal * 0.94;
        const oy = fr[4] * ca * c.halfW * mLocal * 0.94 + fr[7] * sa * c.halfH * mLocal * 0.94;
        const oz = fr[5] * ca * c.halfW * mLocal * 0.94 + fr[8] * sa * c.halfH * mLocal * 0.94;
        const rLen = Math.hypot(ox, oy, oz) || 1;
        const rx = ox / rLen, ry = oy / rLen, rz = oz / rLen;

        // Side vector perpendicular to radial & tangent
        let sx = fr[1] * rz - fr[2] * ry;
        let sy = fr[2] * rx - fr[0] * rz;
        let sz = fr[0] * ry - fr[1] * rx;
        const sLen = Math.hypot(sx, sy, sz) || 1;
        sx /= sLen; sy /= sLen; sz /= sLen;

        const uZone = hash2D(threadSeed * 97 + h, 733);
        const uRad = hash2D(threadSeed * 101 + h, 743);
        const uSpan = hash2D(threadSeed * 103 + h, 751);
        const uLoop = hash2D(threadSeed * 107 + h, 761);
        const dirSign = spec.ply > 1 ? spec.plyDirSign : spec.singleDirSign;
        const slubLoft = mLocal >= 1.0 ? (1 + clamp(mLocal - 1, 0, 2.5) * 0.18) : clamp(0.84 + 0.16 * mLocal, 0.80, 1.0);

        if (uZone >= hddp.pOuter) {
          const outLenMm = clamp((-Math.log(1 - uRad * 0.985) / hddp.b1) * slubLoft, 0.025, 0.28);
          const isLoop = uLoop < hddp.loopShare;
          const axDriftMm = dirSign * outLenMm * (isLoop ? (2.1 + 2.0 * uSpan) : (1.1 + 1.3 * uSpan));
          emitOzkayaHairRibbon(writer, c.x + ox, c.y + oy, c.z + oz, rx, ry, rz, fr[0], fr[1], fr[2], sx, sy, sz, outLenMm, axDriftMm, ribbonW, hRgb, hFp, spec.f1.curl, uSpan, uRad, isLoop, 6);
        } else {
          const outLenMm = clamp((0.10 - Math.log(1 - uRad * 0.90) / hddp.b2) * slubLoft, 0.14, 0.56);
          const axDriftMm = dirSign * outLenMm * (0.58 + 0.45 * uSpan);
          emitOzkayaHairRibbon(writer, c.x + ox, c.y + oy, c.z + oz, rx, ry, rz, fr[0], fr[1], fr[2], sx, sy, sz, outLenMm, axDriftMm, ribbonW * 0.82, hRgb, hFp, spec.f1.curl, uSpan, uRad, false, 6);
        }
        emittedHairs++;
      }
    }
    return emittedHairs;
  }

  function withThreadColor(spec, rgb01) {
    if (!rgb01) return spec;
    return Object.assign({}, spec, {
      color1: rgb01,
      color2: rgb01,
      color3: rgb01,
      colorMode: 'solid'
    });
  }

  function sanitizeColorSeq(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const out = arr.slice(0, 64).map(c => hexToRgb01(c, null)).filter(Boolean);
    return out.length > 0 ? out : null;
  }

  function sanitizeColorGrid(grid) {
    if (!Array.isArray(grid) || grid.length === 0) return null;
    const out = [];
    for (let r = 0; r < Math.min(64, grid.length); r++) {
      const row = grid[r];
      if (!Array.isArray(row) || row.length === 0) continue;
      out.push(row.slice(0, 16).map(c => hexToRgb01(c, [0.5, 0.5, 0.6])));
    }
    return out.length > 0 ? out : null;
  }

  function sanitizeWovenMatrix(rawMat) {
    if (!Array.isArray(rawMat) || rawMat.length < 1 || rawMat.length > 32) return null;
    if (!Array.isArray(rawMat[0]) || rawMat[0].length < 1 || rawMat[0].length > 32) return null;
    const cols = rawMat[0].length;
    const out = [];
    for (let r = 0; r < rawMat.length; r++) {
      if (!Array.isArray(rawMat[r]) || rawMat[r].length < cols) return null;
      const row = new Array(cols);
      for (let c = 0; c < cols; c++) row[c] = rawMat[r][c] ? 1 : 0;
      out.push(row);
    }
    return out;
  }

  function sanitizeKnitMatrix(rawMat) {
    if (!Array.isArray(rawMat) || rawMat.length < 1 || rawMat.length > 32) return null;
    if (!Array.isArray(rawMat[0]) || rawMat[0].length < 1 || rawMat[0].length > 32) return null;
    const cols = rawMat[0].length;
    const allowed = new Set(['K', 'P', 'T', 'M', 'I']);
    const out = [];
    for (let r = 0; r < rawMat.length; r++) {
      if (!Array.isArray(rawMat[r]) || rawMat[r].length < cols) return null;
      const row = new Array(cols);
      for (let c = 0; c < cols; c++) {
        const ch = String(rawMat[r][c] || 'K').toUpperCase();
        row[c] = allowed.has(ch) ? ch : 'K';
      }
      out.push(row);
    }
    return out;
  }

  function boxAvgSeqRgb(seqRgb, posMm, footprintMm, pitchMm) {
    const n = seqRgb ? seqRgb.length : 0;
    if (n === 0) return null;
    if (n === 1) return seqRgb[0];
    const safePitch = Math.max(1e-4, pitchMm);
    const period = n * safePitch;
    const w = Math.max(1e-4, footprintMm);
    const x0 = posMm - 0.5 * w;
    const x1 = posMm + 0.5 * w;
    const fullCycles = Math.floor(w / period);
    let rSum = 0, gSum = 0, bSum = 0;
    if (fullCycles > 0) {
      let mr = 0, mg = 0, mb = 0;
      for (let i = 0; i < n; i++) { mr += seqRgb[i][0]; mg += seqRgb[i][1]; mb += seqRgb[i][2]; }
      const cW = fullCycles * safePitch;
      rSum += mr * cW;
      gSum += mg * cW;
      bSum += mb * cW;
    }
    const remStart = x0 + fullCycles * period;
    const remLen = x1 - remStart;
    if (remLen > 1e-6) {
      let cur = remStart;
      let left = remLen;
      let guard = 0;
      while (left > 1e-6 && guard++ <= n + 2) {
        const cellIdxF = Math.floor(cur / safePitch);
        const cellEnd = (cellIdxF + 1) * safePitch;
        const step = Math.min(left, cellEnd - cur);
        const c = seqRgb[wrapMod(cellIdxF, n)];
        rSum += c[0] * step;
        gSum += c[1] * step;
        bSum += c[2] * step;
        cur += step;
        left -= step;
      }
    }
    return [rSum / w, gSum / w, bSum / w];
  }

  // --------------------------------------------------------------------------
  // 5. buildWoven3DGeometry(params)
  // --------------------------------------------------------------------------
  function buildWoven3DGeometry(params) {
    const p = params || {};
    const customMat = sanitizeWovenMatrix(p.customMatrix);
    const structKey = WOVEN_STRUCTURES[p.structure] ? p.structure : (WOVEN_STRUCTURES[p.weave] ? p.weave : 'denim31');
    const mat = customMat || WOVEN_STRUCTURES[structKey].matrix;
    const Ry = mat.length;
    const Rx = mat[0].length;

    const baseDef = {
      fiber1: p.fiber1 || 'cotton',
      fiber2: p.fiber2 || 'polyester',
      blendPct: p.blendPct,
      spin: p.spin || (structKey === 'denim31' ? 'rotor' : 'ring_combed'),
      phi: p.phi, dtex: p.dtex, staple: p.staple,
      tex: p.tex !== undefined ? p.tex : (structKey === 'denim31' ? 68 : 28),
      ply: p.ply, singleTpm: p.singleTpm, singleDir: p.singleDir, plyTpm: p.plyTpm, plyDir: p.plyDir,
      hair: p.hair, cvm: p.cvm,
      colorMode: p.colorMode, melangePct: p.melangePct,
      color1: p.color1 || '#27466f', color2: p.color2 || '#e6dfd0',
      slub: p.slub, slubDia: p.slubDia, slubLen: p.slubLen, slubPause: p.slubPause,
      slubRamp: p.slubRamp, slubJitter: p.slubJitter, slubNeck: p.slubNeck,
      slubOnSlub: p.slubOnSlub, sosMult: p.sosMult, sosCount: p.sosCount, sosWidth: p.sosWidth, sosShift: p.sosShift
    };

    const warpSpec = normalizeYarnSpec(p.warp || {
      ...baseDef,
      fiber1: p.warpFiber || baseDef.fiber1,
      color1: p.warpColor || baseDef.color1
    }, baseDef);

    const weftDef = {
      ...baseDef,
      fiber1: p.weftFiber || (structKey === 'denim31' ? 'cotton' : baseDef.fiber1),
      color1: p.weftColor || (structKey === 'denim31' ? '#e5dfd0' : (p.color2 || '#d8d2c5')),
      tex: p.weftTex !== undefined ? p.weftTex : baseDef.tex * (structKey === 'denim31' ? 0.86 : 1.0)
    };
    const weftSpec = normalizeYarnSpec(p.weft || weftDef, weftDef);

    const warpColsRgb = sanitizeColorSeq(p.warpThreadColors);
    const weftColsRgb = sanitizeColorSeq(p.weftThreadColors);

    // Yarn spacing & Peirce/Kemp racetrack flattening
    const flat1 = clamp(fin(p.warpFlatten, 0.72), 0.45, 1.0);
    const flat2 = clamp(fin(p.weftFlatten, 0.72), 0.45, 1.0);
    const w1Free = warpSpec.d / Math.sqrt(flat1);
    const h1Free = warpSpec.d * Math.sqrt(flat1);
    const w2Free = weftSpec.d / Math.sqrt(flat2);
    const h2Free = weftSpec.d * Math.sqrt(flat2);

    const p1 = Math.max(w1Free * 1.03, 10 / clamp(fin(p.warpEpc, structKey === 'denim31' ? 28 : 34), 4, 90));
    const p2 = Math.max(w2Free * 1.03, 10 / clamp(fin(p.weftPpc, structKey === 'denim31' ? 21 : 29), 4, 90));
    const w1 = Math.min(w1Free, p1 * 0.99);
    const w2 = Math.min(w2Free, p2 * 0.99);
    const h1 = Math.min((warpSpec.d * warpSpec.d) / w1, warpSpec.d * 1.35);
    const h2 = Math.min((weftSpec.d * weftSpec.d) / w2, weftSpec.d * 1.35);

    const maxAuto = (warpSpec.ply + weftSpec.ply >= 5) ? 12 : 16;
    const repX = Math.max(Rx, warpColsRgb ? Math.min(16, warpColsRgb.length) : 1);
    const repY = Math.max(Ry, weftColsRgb ? Math.min(16, weftColsRgb.length) : 1);
    const defaultCols = repX > 5 ? clamp(Math.ceil(10 / repX) * repX, 10, maxAuto) : (repX === 5 ? Math.min(15, maxAuto) : 12);
    const defaultRows = repY > 5 ? clamp(Math.ceil(10 / repY) * repY, 10, maxAuto) : (repY === 5 ? Math.min(15, maxAuto) : 12);
    const cols = clamp(Math.round(fin(p.cols, defaultCols)), 4, 16);
    const rows = clamp(Math.round(fin(p.rows, defaultRows)), 4, 16);
    const spanX = cols * p1;
    const spanY = rows * p2;
    const endsPerDent = fin(p.endsPerDent, 1);

    // Crimp amplitude balance (prefer explicit 2D solver value when supplied)
    const st1 = warpSpec.f1.stiff * Math.pow(h1, 3) * w1;
    const st2 = weftSpec.f1.stiff * Math.pow(h2, 3) * w2;
    const crimpBal = (p.crimpBalance !== undefined && Number.isFinite(Number(p.crimpBalance)))
      ? clamp(Number(p.crimpBalance), 0.08, 0.92)
      : clamp(st2 / Math.max(1e-8, st1 + st2), 0.18, 0.82);
    const A1 = crimpBal * (h1 + h2) * 0.50;
    const A2 = (1 - crimpBal) * (h1 + h2) * 0.50;

    const cell = (c, r) => mat[wrapMod(r, Ry)][wrapMod(c, Rx)];

    const evalWarpZ = (cIdx, yMm) => {
      const fy = yMm / p2 - 0.5;
      const k = Math.floor(fy);
      const t = fy - k;
      const s0 = cell(cIdx, k) ? 1 : -1;
      const s1 = cell(cIdx, k + 1) ? 1 : -1;
      if (s0 === s1) {
        const bell = 0.5 * (1 - Math.cos(2 * Math.PI * t));
        return {
          z: s0 * A1 + 0.055 * s0 * A1 * bell,
          dz: (0.055 * s0 * A1 * Math.PI / p2) * Math.sin(2 * Math.PI * t),
          over: s0 > 0
        };
      }
      const sm = t * t * t * (t * (t * 6 - 15) + 10);
      return {
        z: A1 * (s0 + (s1 - s0) * sm),
        dz: A1 * (s1 - s0) * (30 * t * t * (1 - t) * (1 - t) / p2),
        over: t < 0.5 ? s0 > 0 : s1 > 0
      };
    };

    const evalWeftZ = (rIdx, xMm) => {
      const fx = xMm / p1 - 0.5;
      const k = Math.floor(fx);
      const t = fx - k;
      const s0 = cell(k, rIdx) ? -1 : 1;
      const s1 = cell(k + 1, rIdx) ? -1 : 1;
      if (s0 === s1) {
        const bell = 0.5 * (1 - Math.cos(2 * Math.PI * t));
        return {
          z: s0 * A2 + 0.055 * s0 * A2 * bell,
          dz: (0.055 * s0 * A2 * Math.PI / p1) * Math.sin(2 * Math.PI * t),
          over: s0 > 0
        };
      }
      const sm = t * t * t * (t * (t * 6 - 15) + 10);
      return {
        z: A2 * (s0 + (s1 - s0) * sm),
        dz: A2 * (s1 - s0) * (30 * t * t * (1 - t) * (1 - t) / p1),
        over: t < 0.5 ? s0 > 0 : s1 > 0
      };
    };

    // High-smoothness woven triangle budget (~155k tris, ~1.5 ms GPU draw)
    const totalYarns = cols + rows;
    const warpSegs = clamp(rows * 7, 56, 104);
    const weftSegs = clamp(cols * 7, 56, 104);
    const wCoreSides = warpSpec.ply > 1 ? 8 : 12;
    const fCoreSides = weftSpec.ply > 1 ? 8 : 12;
    const maxHairPerYarnW = Math.max(0, Math.floor(420 / Math.max(1, cols)));
    const maxHairPerYarnF = Math.max(0, Math.floor(420 / Math.max(1, rows)));
    const hairsPerWarp = warpSpec.hddp.hairReachMm > 0.01 ? clamp(Math.round(warpSpec.hair * 3.0), 4, Math.min(26, maxHairPerYarnW)) : 0;
    const hairsPerWeft = weftSpec.hddp.hairReachMm > 0.01 ? clamp(Math.round(weftSpec.hair * 3.0), 4, Math.min(26, maxHairPerYarnF)) : 0;
    const estCoreAndHairTris =
      cols * warpSpec.ply * (wCoreSides * warpSegs * 2 + wCoreSides * 2) +
      rows * weftSpec.ply * (fCoreSides * weftSegs * 2 + fCoreSides * 2) +
      (cols * hairsPerWarp + rows * hairsPerWeft) * 12;
    const bundleTriBudget = Math.max(16000, 152000 - estCoreAndHairTris);
    const avgSegs = 0.5 * (warpSegs + weftSegs);
    const rawBundles = clamp(Math.floor(bundleTriBudget / Math.max(1, totalYarns * avgSegs * 2)), 6, 16);
    const bundlesPerPlyW = Math.max(5, Math.floor(rawBundles / warpSpec.ply));
    const bundlesPerPlyF = Math.max(5, Math.floor(rawBundles / weftSpec.ply));
    const estTotalTris = estCoreAndHairTris + (cols * bundlesPerPlyW * warpSpec.ply * warpSegs + rows * bundlesPerPlyF * weftSpec.ply * weftSegs) * 2;

    const writer = createMeshWriter(Math.round(estTotalTris + 1024));
    let totalHairs = 0;

    // Warp yarns running along Y (centered around 0,0,0)
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      const reedShift = endsPerDent > 1.05
        ? Math.sin(((cIdx + 0.5) / endsPerDent) * Math.PI * 2) * p1 * clamp((endsPerDent - 1) * 0.12, 0, 0.18)
        : 0;
      const pitchJit = (hash2D(cIdx, 307) - 0.5) * 0.04 * p1;
      const xBase = (cIdx + 0.5) * p1 - spanX * 0.5 + pitchJit + reedShift;
      const centers = new Array(warpSegs + 1);
      for (let s = 0; s <= warpSegs; s++) {
        const yMm = (s / warpSegs) * spanY;
        const wz = evalWarpZ(cIdx, yMm);
        const crush = wz.over ? 1.0 : 0.90;
        const ao = wz.over ? 0.98 : clamp(0.38 + 0.48 * Math.abs(wz.dz), 0.38, 0.88);
        centers[s] = {
          x: xBase,
          y: yMm - spanY * 0.5,
          z: wz.z,
          tx: 0, ty: 1, tz: wz.dz,
          rx: 1, ry: 0, rz: 0,
          sMm: yMm + cIdx * 7.31,
          ao,
          halfW: 0.5 * w1 * (wz.over ? 1.02 : 0.95),
          halfH: 0.5 * h1 * crush
        };
      }
      const wThreadSpec = warpColsRgb ? withThreadColor(warpSpec, warpColsRgb[wrapMod(cIdx, warpColsRgb.length)]) : warpSpec;
      totalHairs += emitMultiStrandYarn(writer, centers, wThreadSpec, bundlesPerPlyW, cIdx + 11, hairsPerWarp, false, wCoreSides);
    }

    // Weft yarns running along X
    for (let rIdx = 0; rIdx < rows; rIdx++) {
      const pitchJit = (hash2D(rIdx, 401) - 0.5) * 0.04 * p2;
      const yBase = (rIdx + 0.5) * p2 - spanY * 0.5 + pitchJit;
      const centers = new Array(weftSegs + 1);
      for (let s = 0; s <= weftSegs; s++) {
        const xMm = (s / weftSegs) * spanX;
        const fz = evalWeftZ(rIdx, xMm);
        const crush = fz.over ? 1.0 : 0.90;
        const ao = fz.over ? 0.98 : clamp(0.38 + 0.48 * Math.abs(fz.dz), 0.38, 0.88);
        centers[s] = {
          x: xMm - spanX * 0.5,
          y: yBase,
          z: fz.z,
          tx: 1, ty: 0, tz: fz.dz,
          rx: 0, ry: 1, rz: 0,
          sMm: xMm + rIdx * 11.17,
          ao,
          halfW: 0.5 * w2 * (fz.over ? 1.02 : 0.95),
          halfH: 0.5 * h2 * crush
        };
      }
      const fThreadSpec = weftColsRgb ? withThreadColor(weftSpec, weftColsRgb[wrapMod(rIdx, weftColsRgb.length)]) : weftSpec;
      totalHairs += emitMultiStrandYarn(writer, centers, fThreadSpec, bundlesPerPlyF, rIdx + 101, hairsPerWeft, false, fCoreSides);
    }

    return writer.finalize(cols * bundlesPerPlyW * warpSpec.ply + rows * bundlesPerPlyF * weftSpec.ply, totalHairs);
  }

  // --------------------------------------------------------------------------
  // 6. buildKnit3DGeometry(params)
  // --------------------------------------------------------------------------
  function catmullRom3D(knots, segsPerSpan) {
    const out = [];
    const n = knots.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = knots[Math.max(0, i - 1)];
      const p1 = knots[i];
      const p2 = knots[i + 1];
      const p3 = knots[Math.min(n - 1, i + 2)];
      for (let s = 0; s < segsPerSpan; s++) {
        const t = s / segsPerSpan;
        const t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
          0.5 * (2 * p1[2] + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3)
        ]);
      }
    }
    out.push(knots[n - 1].slice());
    return out;
  }

  const LOOP_K_SPLINE = catmullRom3D([
    [0.00, -0.04, -0.62],
    [0.16,  0.02, -0.26],
    [0.31,  0.16,  0.60],
    [0.23,  0.48,  0.80],
    [0.15,  0.84,  0.66],
    [0.22,  1.06,  0.04],
    [0.36,  1.22, -0.58],
    [0.50,  1.26, -0.74],
    [0.64,  1.22, -0.58],
    [0.78,  1.06,  0.04],
    [0.85,  0.84,  0.66],
    [0.77,  0.48,  0.80],
    [0.69,  0.16,  0.60],
    [0.84,  0.02, -0.26],
    [1.00, -0.04, -0.62]
  ], 3);

  const LOOP_P_SPLINE = catmullRom3D([
    [0.00, -0.04,  0.52],
    [0.16,  0.02,  0.40],
    [0.29,  0.18, -0.28],
    [0.25,  0.50, -0.52],
    [0.18,  0.82, -0.44],
    [0.18,  1.02,  0.22],
    [0.34,  1.16,  0.54],
    [0.50,  1.20,  0.58],
    [0.66,  1.16,  0.54],
    [0.82,  1.02,  0.22],
    [0.82,  0.82, -0.44],
    [0.75,  0.50, -0.52],
    [0.71,  0.18, -0.28],
    [0.84,  0.02,  0.40],
    [1.00, -0.04,  0.52]
  ], 3);

  const LOOP_T_SPLINE = catmullRom3D([
    [0.00, -0.05, -0.60],
    [0.22,  0.04, -0.32],
    [0.31,  0.34,  0.16],
    [0.24,  0.70, -0.06],
    [0.20,  1.02, -0.24],
    [0.33,  1.46, -0.38],
    [0.50,  1.58, -0.42],
    [0.67,  1.46, -0.38],
    [0.80,  1.02, -0.24],
    [0.76,  0.70, -0.06],
    [0.69,  0.34,  0.16],
    [0.78,  0.04, -0.32],
    [1.00, -0.05, -0.60]
  ], 3);

  const LOOP_M_FACE_SPLINE = catmullRom3D([
    [0.00, 0.42, -0.50],
    [0.25, 0.44, -0.54],
    [0.50, 0.45, -0.56],
    [0.75, 0.44, -0.54],
    [1.00, 0.42, -0.50]
  ], 3);

  const LOOP_M_BACK_SPLINE = catmullRom3D([
    [0.00, 0.42, 0.56],
    [0.25, 0.45, 0.61],
    [0.50, 0.46, 0.64],
    [0.75, 0.45, 0.61],
    [1.00, 0.42, 0.56]
  ], 3);

  const LOOP_I_BACK_SPLINE = catmullRom3D([
    [0.00,  0.12, 0.28],
    [0.14,  0.04, 0.46],
    [0.24, -0.24, 0.64],
    [0.36, -0.44, 0.74],
    [0.50, -0.49, 0.76],
    [0.64, -0.44, 0.74],
    [0.76, -0.24, 0.64],
    [0.86,  0.04, 0.46],
    [1.00,  0.12, 0.28]
  ], 3);

  const LOOP_I_FACE_SPLINE = catmullRom3D([
    [0.00, 0.12, -0.52],
    [0.25, 0.16, -0.55],
    [0.50, 0.10, -0.58],
    [0.75, 0.16, -0.55],
    [1.00, 0.12, -0.52]
  ], 3);

  function buildKnit3DGeometry(params) {
    const p = params || {};
    const customMat = sanitizeKnitMatrix(p.customMatrix);
    const structKey = KNIT_STRUCTURES[p.structure] ? p.structure : 'jersey';
    const stBase = KNIT_STRUCTURES[structKey];
    const mat = customMat || stBase.matrix;
    const isDoubleBed = p.isDoubleBed !== undefined ? !!p.isDoubleBed : stBase.isDoubleBed;
    const isInterlock = p.isInterlock !== undefined ? !!p.isInterlock : stBase.isInterlock;
    const ribContract = p.ribContract !== undefined ? clamp(fin(p.ribContract, 0), 0, 0.52) : stBase.ribContract;
    const isBack = p.side === 'back';

    const spec = normalizeYarnSpec(p, {
      fiber1: 'cotton', spin: 'ring_combed', tex: 28,
      color1: '#4a779d', color2: '#d5dde6'
    });
    const inlaySpec = normalizeYarnSpec({
      fiber1: spec.fiber1, fiber2: spec.fiber2, blendPct: spec.blendPct,
      spin: spec.spin, tex: fin(p.inlayTex, 35), ply: 1,
      hair: isBack ? Math.max(4.2, spec.hair) : spec.hair * 0.7,
      cvm: spec.cvm, colorMode: 'solid',
      color1: p.inlayColor || spec.color2, color2: p.inlayColor || spec.color2
    }, spec);
    const colorGrid = sanitizeColorGrid(p.colorGrid) || (Array.isArray(p.courseColors) ? sanitizeColorSeq(p.courseColors)?.map(c => [c]) : null);

    const wpc = clamp(fin(p.wpc, 17), 4, 50);
    const cpc = clamp(fin(p.cpc, 22), 4, 60);
    const pitchW = 10 / wpc;
    const pitchC = 10 / cpc;
    const Rx = mat[0].length, Ry = mat.length;
    const defaultCols = Rx >= 4 ? clamp(Math.ceil(6 / Rx) * Rx, 6, 8) : 7;
    const defaultRows = (Ry >= 4 || (colorGrid && colorGrid.length >= 4)) ? clamp(Math.max(Ry, colorGrid ? Math.min(8, colorGrid.length) : 0), 6, 8) : 6;
    const cols = clamp(Math.round(fin(p.cols, defaultCols)), 3, 10);
    const rows = clamp(Math.round(fin(p.rows, defaultRows)), 3, 10);
    const zScale = Math.max(spec.d * 1.15, (pitchW + pitchC) * 0.24);
    const kFlat = clamp(fin(p.knitFlatten, 0.92), 0.55, 1.05);
    const halfY = Math.min(pitchW * 0.25, spec.d * 0.56 / Math.sqrt(kFlat));

    // Spirality skew on single jersey (unbalanced single-ply liveliness)
    const skewDeg = !isDoubleBed
      ? (p.spiralityDeg !== undefined ? fin(p.spiralityDeg, 0) : clamp((spec.singleDirSign * (spec.ply === 1 ? 4.2 : 0.4) * (spec.spin === 'filament' ? 0.35 : 1.0)), -12, 12))
      : 0;
    const skewTan = Math.tan((skewDeg * Math.PI) / 180);

    // Rib lateral contraction layout across full repeat matrix
    const colX = new Array(cols + 1).fill(0);
    const colW = new Array(cols).fill(pitchW);
    const colZ = new Array(cols).fill(0);
    if (ribContract > 0.12 && !isInterlock) {
      for (let c = 0; c < cols; c++) {
        const mc = wrapMod(c, Rx);
        let pCnt = 0, kCnt = 0;
        for (let r = 0; r < Ry; r++) {
          const ch = mat[r][mc];
          if (ch === 'P') pCnt++; else kCnt++;
        }
        const pRatio = pCnt / Ry;
        const w = pRatio > 0.55 ? 0.64 : (kCnt / Ry > 0.55 ? 0.94 : 0.85);
        colW[c] = w * pitchW;
        colZ[c] = pRatio > 0.55 ? -0.45 * zScale : (kCnt / Ry > 0.55 ? 0.22 * zScale : 0);
        colX[c + 1] = colX[c] + colW[c];
      }
    } else {
      for (let c = 0; c < cols; c++) colX[c + 1] = colX[c] + pitchW;
    }
    const spanX = colX[cols];
    const spanY = rows * pitchC;

    // Count actual inlay extras so triangle budget stays <= 46,000
    let extraInlayCells = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!isInterlock && mat[wrapMod(r, Ry)][wrapMod(c, Rx)] === 'I') extraInlayCells++;
      }
    }
    const totalLoops = cols * rows * (isInterlock ? 2 : 1);
    const totalUnits = totalLoops + extraInlayCells * 0.65;
    const segsPerLoop = Math.max(1, LOOP_K_SPLINE.length - 1);
    const kCoreSides = spec.ply > 1 ? 8 : 10;
    const coreTrisKnit = Math.round(totalUnits * spec.ply * (kCoreSides * segsPerLoop * 2 + kCoreSides * 2));
    const hairsPerLoop = spec.hddp.hairReachMm > 0.01 ? clamp(Math.round(spec.hair * 1.1), 2, Math.max(2, Math.floor(380 / Math.max(1, totalLoops)))) : 0;
    const hairTrisKnit = totalLoops * hairsPerLoop * 12;
    const knitBundleBudget = Math.max(16000, 145000 - coreTrisKnit - hairTrisKnit);
    const rawKnitBundles = clamp(Math.floor(knitBundleBudget / Math.max(1, totalUnits * segsPerLoop * 2)), 6, 14);
    const bundlesPerPly = Math.max(5, Math.floor(rawKnitBundles / spec.ply));

    const writer = createMeshWriter(Math.round(coreTrisKnit + hairTrisKnit + totalUnits * bundlesPerPly * spec.ply * segsPerLoop * 2 + 1024));
    let totalHairs = 0;

    function emitLoopSpline(spline, x0, wC, y0, zOff, isBackBed, loopSpec, seed, hrCount) {
      const pts = new Array(spline.length);
      let runS = seed * 1.7;
      for (let i = 0; i < spline.length; i++) {
        const sp = spline[i];
        const py = y0 + sp[1] * pitchC;
        const px = x0 + sp[0] * wC + py * skewTan;
        const pz = sp[2] * zScale * (isBackBed ? 0.72 : 1.0) + zOff;
        pts[i] = [px, py, pz];
      }
      const centers = new Array(pts.length);
      for (let i = 0; i < pts.length; i++) {
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(pts.length - 1, i + 1)];
        const pPrev2 = pts[Math.max(0, i - 2)];
        const pNext2 = pts[Math.min(pts.length - 1, i + 2)];
        if (i > 0) runS += Math.hypot(pts[i][0] - pPrev[0], pts[i][1] - pPrev[1], pts[i][2] - pPrev[2]);
        const zNorm = clamp((pts[i][2] + 0.75 * zScale) / Math.max(1e-4, 1.55 * zScale), 0, 1);
        centers[i] = {
          x: pts[i][0], y: pts[i][1], z: pts[i][2],
          tx: 0.75 * (pNext[0] - pPrev[0]) + 0.25 * (pNext2[0] - pPrev2[0]),
          ty: 0.75 * (pNext[1] - pPrev[1]) + 0.25 * (pNext2[1] - pPrev2[1]),
          tz: 0.75 * (pNext[2] - pPrev[2]) + 0.25 * (pNext2[2] - pPrev2[2]),
          rx: 0, ry: 0, rz: 1,
          sMm: runS,
          ao: isBackBed ? clamp(0.38 + 0.36 * zNorm, 0.38, 0.74) : clamp(0.38 + 0.60 * zNorm, 0.38, 0.98),
          halfW: halfY * (loopSpec.phi < 0.55 ? 1.08 : 1.0),
          halfH: halfY * 0.92
        };
      }
      return emitMultiStrandYarn(writer, centers, loopSpec, bundlesPerPly, seed, hrCount, false, kCoreSides);
    }

    function emitLoopCourseContinuous(courseCells, rIdx, y0, zBed, isBackBed, loopSpec, seedBase, hrPerLoop) {
      // Build ONE continuous C2 Catmull-Rom yarn spline across the entire course so there are zero
      // column seams, sharp elbows, or disconnected mid-air caps.
      const knots = [];
      const zSign = isBackBed ? -1 : 1;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const ch = courseCells[cIdx];
        const x0 = colX[cIdx] - spanX * 0.5;
        const wC = colW[cIdx];
        const zOff = colZ[cIdx] + zBed;
        let unit;
        if (ch === 'P') {
          // Purl: horizontal head bar in FRONT (+0.82), legs clearly BEHIND (-0.82)
          unit = [
            [0.00, -0.06,  0.62],
            [0.14,  0.00,  0.54],
            [0.24,  0.22, -0.68],
            [0.20,  0.56, -0.86],
            [0.17,  0.90, -0.66],
            [0.24,  1.14,  0.46],
            [0.37,  1.26,  0.82],
            [0.50,  1.29,  0.86],
            [0.63,  1.26,  0.82],
            [0.76,  1.14,  0.46],
            [0.83,  0.90, -0.66],
            [0.80,  0.56, -0.86],
            [0.76,  0.22, -0.68],
            [0.86,  0.00,  0.54],
            [1.00, -0.06,  0.62]
          ];
        } else if (ch === 'T') {
          // Tuck: wide held arch tucked cleanly behind next course
          unit = [
            [0.00, -0.06, -0.74],
            [0.18,  0.08, -0.44],
            [0.28,  0.42,  0.10],
            [0.24,  0.88, -0.22],
            [0.31,  1.32, -0.58],
            [0.50,  1.54, -0.72],
            [0.69,  1.32, -0.58],
            [0.76,  0.88, -0.22],
            [0.72,  0.42,  0.10],
            [0.82,  0.08, -0.44],
            [1.00, -0.06, -0.74]
          ];
        } else if (ch === 'M') {
          // Miss / float: smooth horizontal yarn behind face loops
          const mz = isBackBed ? 0.72 : -0.76;
          unit = [
            [0.00, 0.36, mz],
            [0.33, 0.38, mz * 1.04],
            [0.67, 0.38, mz * 1.04],
            [1.00, 0.36, mz]
          ];
        } else {
          // Knit (face): plump V-legs clearly in FRONT (+0.86), rounded head clearly BEHIND (-0.82)
          unit = [
            [0.00, -0.06, -0.78],
            [0.14,  0.00, -0.62],
            [0.27,  0.22,  0.68],
            [0.21,  0.56,  0.88],
            [0.16,  0.90,  0.70],
            [0.24,  1.14, -0.44],
            [0.37,  1.26, -0.80],
            [0.50,  1.29, -0.84],
            [0.63,  1.26, -0.80],
            [0.76,  1.14, -0.44],
            [0.84,  0.90,  0.70],
            [0.79,  0.56,  0.88],
            [0.73,  0.22,  0.68],
            [0.86,  0.00, -0.62],
            [1.00, -0.06, -0.78]
          ];
        }
        const startK = cIdx === 0 ? 0 : 1;
        for (let k = startK; k < unit.length; k++) {
          const sp = unit[k];
          const py = y0 + sp[1] * pitchC + (hash2D(cIdx * 7 + rIdx, 541) - 0.5) * 0.025 * pitchC;
          const px = x0 + sp[0] * wC + py * skewTan;
          const pz = sp[2] * zScale * (isBackBed ? 0.80 : 1.0) * (zSign < 0 ? 1 : 1) + zOff;
          knots.push([px, py, pz]);
        }
      }
      const pts = catmullRom3D(knots, 3);
      const centers = new Array(pts.length);
      let runS = seedBase * 1.7;
      for (let i = 0; i < pts.length; i++) {
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(pts.length - 1, i + 1)];
        const pPrev2 = pts[Math.max(0, i - 2)];
        const pNext2 = pts[Math.min(pts.length - 1, i + 2)];
        if (i > 0) runS += Math.hypot(pts[i][0] - pPrev[0], pts[i][1] - pPrev[1], pts[i][2] - pPrev[2]);
        // Strong unmistakable front-vs-back contact occlusion so UP/DOWN yarns read immediately
        const zRel = (pts[i][2] - zBed) / Math.max(1e-4, zScale);
        const zNorm = clamp((zRel + 0.85) / 1.70, 0, 1);
        const aoDepth = isBackBed
          ? clamp(0.28 + 0.38 * Math.pow(zNorm, 1.15), 0.28, 0.66)
          : clamp(0.26 + 0.74 * Math.pow(zNorm, 1.12), 0.26, 1.00);
        centers[i] = {
          x: pts[i][0], y: pts[i][1], z: pts[i][2],
          tx: 0.75 * (pNext[0] - pPrev[0]) + 0.25 * (pNext2[0] - pPrev2[0]),
          ty: 0.75 * (pNext[1] - pPrev[1]) + 0.25 * (pNext2[1] - pPrev2[1]),
          tz: 0.75 * (pNext[2] - pPrev[2]) + 0.25 * (pNext2[2] - pPrev2[2]),
          rx: 0, ry: 0, rz: 1,
          sMm: runS,
          ao: aoDepth,
          halfW: halfY * (loopSpec.phi < 0.55 ? 1.16 : 1.08),
          halfH: halfY * 0.98
        };
      }
      return emitMultiStrandYarn(writer, centers, loopSpec, bundlesPerPly, seedBase, hrPerLoop * cols, false, kCoreSides);
    }

    function emitContinuousInlayCourse(rIdx, y0, rawCells, seedBase) {
      // Real French Terry lay-in yarn runs continuously left-to-right behind the ground loops
      const knots = [];
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const ch = rawCells[cIdx];
        const x0 = colX[cIdx] - spanX * 0.5;
        const wC = colW[cIdx];
        const zOff = colZ[cIdx];
        const isHeld = ch === 'I';
        const unit = isBack
          ? (isHeld
              ? [[0.00, 0.08, 0.44], [0.22, -0.14, 0.72], [0.50, -0.36, 0.88], [0.78, -0.14, 0.72], [1.00, 0.08, 0.44]]
              : [[0.00, 0.08, 0.44], [0.50, 0.14, 0.52], [1.00, 0.08, 0.44]])
          : (isHeld
              ? [[0.00, 0.06, -0.66], [0.25, -0.16, -0.82], [0.50, -0.26, -0.86], [0.75, -0.16, -0.82], [1.00, 0.06, -0.66]]
              : [[0.00, 0.06, -0.66], [0.50, 0.10, -0.62], [1.00, 0.06, -0.66]]);
        const startK = cIdx === 0 ? 0 : 1;
        for (let k = startK; k < unit.length; k++) {
          const sp = unit[k];
          const py = y0 + sp[1] * pitchC;
          const px = x0 + sp[0] * wC + py * skewTan;
          const pz = sp[2] * zScale + zOff;
          knots.push([px, py, pz]);
        }
      }
      const pts = catmullRom3D(knots, 3);
      const centers = new Array(pts.length);
      let runS = seedBase * 2.1;
      for (let i = 0; i < pts.length; i++) {
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(pts.length - 1, i + 1)];
        if (i > 0) runS += Math.hypot(pts[i][0] - pPrev[0], pts[i][1] - pPrev[1], pts[i][2] - pPrev[2]);
        centers[i] = {
          x: pts[i][0], y: pts[i][1], z: pts[i][2],
          tx: pNext[0] - pPrev[0], ty: pNext[1] - pPrev[1], tz: pNext[2] - pPrev[2],
          rx: 0, ry: 0, rz: 1,
          sMm: runS,
          ao: isBack ? 0.94 : 0.42,
          halfW: halfY * 1.12,
          halfH: halfY * 0.96
        };
      }
      return emitMultiStrandYarn(writer, centers, inlaySpec, Math.max(4, Math.floor(bundlesPerPly * 0.75)), seedBase, Math.min(20, cols * 2), false, kCoreSides);
    }

    function buildLoopCourse(rIdx, isBackBed) {
      const y0 = rIdx * pitchC - spanY * 0.5 + (isBackBed ? -0.18 * pitchC : 0);
      const zBed = isBackBed ? -0.62 * zScale : 0;
      const rawCells = new Array(cols);
      const courseCells = new Array(cols);
      let hasInlay = false;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const rawCh = isBackBed ? 'P' : mat[wrapMod(rIdx, Ry)][wrapMod(cIdx, Rx)];
        rawCells[cIdx] = rawCh;
        const ch = isInterlock ? (isBackBed ? 'P' : 'K') : rawCh;
        if (ch === 'I') hasInlay = true;
        courseCells[cIdx] = ch === 'I' ? (isBack ? 'P' : 'K') : ch;
      }
      const rowColors = colorGrid ? colorGrid[wrapMod(rIdx, colorGrid.length)] : null;
      const singleCourseColor = rowColors ? rowColors[0] : null;
      const uniformCourse = !rowColors || rowColors.every(rgb => Math.abs(rgb[0] - singleCourseColor[0]) + Math.abs(rgb[1] - singleCourseColor[1]) + Math.abs(rgb[2] - singleCourseColor[2]) < 0.01);
      if (uniformCourse) {
        const cSpec = singleCourseColor ? withThreadColor(spec, singleCourseColor) : spec;
        totalHairs += emitLoopCourseContinuous(courseCells, rIdx, y0, zBed, isBackBed, cSpec, rIdx * 31 + (isBackBed ? 300 : 17), hairsPerLoop);
      } else {
        // Multi-color jacquard/intarsia course falls back to per-column color segments
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const groundCh = courseCells[cIdx];
          const x0 = colX[cIdx] - spanX * 0.5;
          const wC = colW[cIdx];
          const zOff = colZ[cIdx] + zBed;
          const cellSpec = withThreadColor(spec, rowColors[wrapMod(cIdx, rowColors.length)]);
          let spline = LOOP_K_SPLINE;
          if (groundCh === 'P') spline = LOOP_P_SPLINE;
          else if (groundCh === 'T') spline = LOOP_T_SPLINE;
          else if (groundCh === 'M') spline = isBack ? LOOP_M_BACK_SPLINE : LOOP_M_FACE_SPLINE;
          totalHairs += emitLoopSpline(spline, x0, wC, y0, zOff, isBackBed, cellSpec, rIdx * 31 + cIdx + (isBackBed ? 300 : 17), hairsPerLoop);
        }
      }
      if (hasInlay && !isBackBed) {
        totalHairs += emitContinuousInlayCourse(rIdx, y0, rawCells, rIdx * 37 + 617);
      }
    }

    for (let r = 0; r < rows; r++) {
      buildLoopCourse(r, false);
      if (isInterlock) buildLoopCourse(r, true);
    }

    return writer.finalize(Math.round(totalUnits * bundlesPerPly * spec.ply), totalHairs);
  }

  // --------------------------------------------------------------------------
  // 7. buildDrape3DGeometry(params) — Hanging & Cusick 30cm/18cm Pedestal
  // --------------------------------------------------------------------------
  function buildDrape3DGeometry(params) {
    const p = params || {};
    const drapeType = (p.drapeType || p.mode) === 'cusick' ? 'cusick' : 'hanging';
    const isKnit = p.construction === 'knit';
    const spec = normalizeYarnSpec(p, {
      fiber1: 'cotton', spin: 'ring_combed', tex: 36,
      color1: '#355c82', color2: '#d9d3c5'
    });
    const weftSpec = (!isKnit && p.weft) ? normalizeYarnSpec(p.weft, spec) : null;
    const isBack = p.side === 'back';
    // Resolve true built-in weave matrix when no custom 2D matrix was provided
    const wStructKey = String(p.weave || p.structure || 'plain').toLowerCase();
    const wFallbackMat = (!isKnit && WOVEN_STRUCTURES[wStructKey])
      ? WOVEN_STRUCTURES[wStructKey].matrix
      : ((!isKnit && wStructKey === 'cusick') ? WOVEN_STRUCTURES.plain.matrix : null);
    let wMat = !isKnit ? (sanitizeWovenMatrix(p.customMatrix) || wFallbackMat) : null;
    if (wMat && isBack) {
      const RxB = wMat[0].length;
      wMat = wMat.map(row => row.map((_, c) => (row[RxB - 1 - c] ? 0 : 1)));
    }
    // Resolve true built-in knit stitch matrix when no custom 2D matrix was provided
    const kStructKey = String(p.knit || p.structure || 'jersey').toLowerCase();
    const kFallbackDef = isKnit ? (KNIT_STRUCTURES[kStructKey] || KNIT_STRUCTURES.jersey) : null;
    let kMat = isKnit ? (Array.isArray(p.customMatrix) && p.customMatrix.length ? p.customMatrix : (kFallbackDef ? kFallbackDef.matrix : [['K']])) : null;
    if (kMat && isBack) {
      kMat = kMat.map(row => row.map(cell => {
        const ch = String(cell || 'K').toUpperCase();
        return ch === 'K' ? 'P' : (ch === 'P' ? 'K' : ch);
      }));
    }
    let warpFaceShare = 0.5;
    if (wMat) {
      let ones = 0, tot = 0;
      for (let r = 0; r < wMat.length; r++) {
        for (let c = 0; c < wMat[r].length; c++) { ones += wMat[r][c] ? 1 : 0; tot++; }
      }
      if (tot > 0) warpFaceShare = ones / tot;
    }

    const isFil = spec.spin === 'filament';
    const isSilkCloth = spec.f1.kind === 3 || (weftSpec && weftSpec.f1.kind === 3);
    const gsm = clamp(fin(p.gsm, spec.tex * 5.2), 35, 750);
    const stiffness = clamp(
      p.drapeStiffness !== undefined
        ? fin(p.drapeStiffness, 0.42)
        : (0.14 + 0.36 * spec.f1.stiff * Math.pow(clamp(gsm / 220, 0.2, 2.2), 0.68)),
      0.08, 0.95
    );
    const folds = clamp(Math.round(9.2 - 5.2 * (0.16 + 0.72 * stiffness)), 4, 8);
    const fp1 = [isFil ? Math.max(0.28, spec.f1.specGain) : spec.f1.specGain, isFil ? Math.max(20, spec.f1.specPow) : spec.f1.specPow, isFil ? Math.min(0.10, spec.f1.velvet) : spec.f1.velvet, spec.f1.kind];
    const fp2 = spec.blendPct < 100
      ? [spec.f2.specGain, spec.f2.specPow, spec.f2.velvet, spec.f2.kind]
      : fp1;
    const w1 = spec.blendPct / 100;
    const warpFp = [
      w1 * fp1[0] + (1 - w1) * fp2[0],
      w1 * fp1[1] + (1 - w1) * fp2[1],
      w1 * fp1[2] + (1 - w1) * fp2[2],
      -1.0
    ];
    let blendFp = warpFp;
    if (weftSpec) {
      const fFil = weftSpec.spin === 'filament';
      const wfp1 = [fFil ? Math.max(0.28, weftSpec.f1.specGain) : weftSpec.f1.specGain, fFil ? Math.max(20, weftSpec.f1.specPow) : weftSpec.f1.specPow, fFil ? Math.min(0.10, weftSpec.f1.velvet) : weftSpec.f1.velvet];
      blendFp = [
        warpFaceShare * warpFp[0] + (1 - warpFaceShare) * wfp1[0],
        warpFaceShare * warpFp[1] + (1 - warpFaceShare) * wfp1[1],
        warpFaceShare * warpFp[2] + (1 - warpFaceShare) * wfp1[2],
        -1.0
      ];
    }

    const s2l = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const l2s = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
    const mixLin = (a, b, t) => [
      clamp(l2s(s2l(a[0]) * (1 - t) + s2l(b[0]) * t), 0, 1),
      clamp(l2s(s2l(a[1]) * (1 - t) + s2l(b[1]) * t), 0, 1),
      clamp(l2s(s2l(a[2]) * (1 - t) + s2l(b[2]) * t), 0, 1)
    ];

    const baseRgb = spec.colorMode === 'melange'
      ? mixLin(spec.color1, spec.color2, spec.melangePct / 100)
      : (spec.colorMode === 'marled' ? mixLin(spec.color1, spec.color2, 0.32) : spec.color1);
    const weftBaseRgb = weftSpec
      ? (weftSpec.colorMode === 'melange'
        ? mixLin(weftSpec.color1, weftSpec.color2, weftSpec.melangePct / 100)
        : (weftSpec.colorMode === 'marled' ? mixLin(weftSpec.color1, weftSpec.color2, 0.32) : weftSpec.color1))
      : baseRgb;

    const wSeq = !isKnit ? sanitizeColorSeq(p.warpThreadColors) : null;
    const fSeq = !isKnit ? sanitizeColorSeq(p.weftThreadColors) : null;
    const kGrid = isKnit ? sanitizeColorGrid(p.colorGrid) : null;
    const kCourseSeq = kGrid ? kGrid.map(row => row[0]) : null;
    const p1Mm = 10 / clamp(fin(p.warpEpc, 30), 4, 90);
    const p2Mm = 10 / clamp(fin(p.weftPpc, 24), 4, 90);
    const pitchWMm = 10 / clamp(fin(p.wpc, 18), 4, 50);
    const pitchCMm = 10 / clamp(fin(p.cpc, 22), 4, 60);

    function gcdSmall(a, b) {
      let x = Math.max(1, a | 0), y = Math.max(1, b | 0);
      while (y) { const t = x % y; x = y; y = t; }
      return x;
    }
    function lcmSmall(a, b) {
      const x = Math.max(1, a | 0), y = Math.max(1, b | 0);
      return (x / gcdSmall(x, y)) * y;
    }

    const smoothstep = (e0, e1, x) => {
      const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    };

    function sampleFiberModeRgb(c1, c2, mode, melPct, along, across, seed) {
      if (mode === 'melange') {
        const pct = clamp(fin(melPct, 25) / 100, 0.05, 0.95);
        const n = hash2D(Math.floor(along * 7.0) + seed * 13, Math.floor(across * 10.0) + seed * 7);
        const t = n < pct ? (0.55 + 0.45 * hash2D(Math.floor(along * 3.0) + seed, Math.floor(across * 5.0))) : (n - pct) * 0.14;
        return mixLin(c1, c2, clamp(t, 0, 1));
      }
      if (mode === 'marled') {
        const stripe = 0.5 + 0.5 * Math.sin((along * 2.2 + across * 0.85) * Math.PI * 2);
        return mixLin(c1, c2, smoothstep(0.32, 0.68, stripe));
      }
      return c1;
    }

    function buildClothPatternTexture() {
      if (isKnit) {
        // True rounded knitted-loop rasterizer (interlocked V-legs, curved rear head arches,
        // dark inter-loop eyelets, purl bumps & tuck cells — zero blocky sawtooth triangles!)
        const kRy = kMat ? kMat.length : 2;
        const kRx = kMat ? kMat[0].length : 2;
        const gRy = kGrid ? kGrid.length : 1;
        const gRx = kGrid ? kGrid[0].length : 1;
        const hasMultiKnit = kGrid && (gRy > 2 || gRx > 2);
        const repCols = clamp(lcmSmall(kRx, gRx), 4, 32);
        const repRows = clamp(lcmSmall(kRy, gRy), 4, 32);
        const pxPerCell = clamp(Math.floor(512 / Math.max(repCols, repRows)), 16, 48);
        const width = repCols * pxPerCell;
        const height = repRows * pxPerCell;
        const data = new Uint8Array(width * height * 4);
        const isWool = spec.f1.kind === 1;
        const zBuf = new Float32Array(width * height);
        const rBuf = new Float32Array(width * height);
        const gBuf = new Float32Array(width * height);
        const bBuf = new Float32Array(width * height);
        const aoBuf = new Float32Array(width * height);
        zBuf.fill(-9.0);
        // Dark porous eyelet background between knitted loops (subtle shade of yarn color)
        for (let i = 0; i < width * height; i++) {
          const baseC = kGrid ? kGrid[wrapMod(Math.floor(i / width / pxPerCell), gRy)][wrapMod(Math.floor((i % width) / pxPerCell), gRx)] : spec.color1;
          rBuf[i] = baseC[0] * 0.24;
          gBuf[i] = baseC[1] * 0.24;
          bBuf[i] = baseC[2] * 0.24;
          aoBuf[i] = 0.28;
        }

        // Helper: paint a rounded cylindrical yarn stroke wrapped seamlessly on the tile
        const drawSeg = (x0, y0, z0, x1, y1, z1, rad, rgb, isFrontBias) => {
          const dx = x1 - x0, dy = y1 - y0;
          const lenSq = dx * dx + dy * dy || 1e-6;
          const minX = Math.floor(Math.min(x0, x1) - rad - 1);
          const maxX = Math.ceil(Math.max(x0, x1) + rad + 1);
          const minY = Math.floor(Math.min(y0, y1) - rad - 1);
          const maxY = Math.ceil(Math.max(y0, y1) + rad + 1);
          for (let py = minY; py <= maxY; py++) {
            const wy = wrapMod(py, height);
            for (let px = minX; px <= maxX; px++) {
              const wx = wrapMod(px, width);
              const t = clamp(((px + 0.5 - x0) * dx + (py + 0.5 - y0) * dy) / lenSq, 0, 1);
              const cx = x0 + t * dx, cy = y0 + t * dy;
              const dist = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
              if (dist >= rad) continue;
              const hCyl = Math.sqrt(Math.max(0, 1 - (dist / rad) * (dist / rad)));
              const cz = (z0 + t * (z1 - z0)) + hCyl * 0.34;
              const o = wy * width + wx;
              if (cz <= zBuf[o]) continue;
              zBuf[o] = cz;
              const crown = 0.68 + 0.34 * hCyl;
              const zShade = clamp(0.72 + 0.32 * cz, 0.44, 1.08);
              const fuzz = isWool ? ((hash2D(wx * 3 + 5, wy * 3 + 11) - 0.5) * 0.06) : 0;
              const s = clamp(crown * zShade * (isFrontBias ? 1.02 : 0.90) + fuzz, 0.36, 1.12);
              rBuf[o] = rgb[0] * s;
              gBuf[o] = rgb[1] * s;
              bBuf[o] = rgb[2] * s;
              aoBuf[o] = clamp(0.45 + 0.55 * hCyl * zShade, 0.25, 1.0);
            }
          }
        };

        const rad = pxPerCell * 0.21;
        const unitK = [[0.00,-0.04,-0.55],[0.26,0.22,0.72],[0.18,0.68,0.86],[0.28,1.12,-0.32],[0.50,1.26,-0.68],[0.72,1.12,-0.32],[0.82,0.68,0.86],[0.74,0.22,0.72],[1.00,-0.04,-0.55]];
        const unitP = [[0.00,-0.04,0.52],[0.26,0.20,-0.58],[0.22,0.70,-0.74],[0.28,1.12,0.46],[0.50,1.24,0.76],[0.72,1.12,0.46],[0.78,0.70,-0.74],[0.74,0.20,-0.58],[1.00,-0.04,0.52]];
        const unitT = [[0.00,-0.04,-0.52],[0.28,0.34,0.16],[0.26,0.92,-0.24],[0.50,1.42,-0.60],[0.74,0.92,-0.24],[0.72,0.34,0.16],[1.00,-0.04,-0.52]];

        for (let r = 0; r < repRows; r++) {
          for (let c = 0; c < repCols; c++) {
            const st = String((kMat && kMat[wrapMod(r, kRy)][wrapMod(c, kRx)]) || 'K').toUpperCase();
            const rgb = kGrid ? kGrid[wrapMod(r, gRy)][wrapMod(c, gRx)] : sampleFiberModeRgb(spec.color1, spec.color2, spec.colorMode, spec.melangePct, r + 0.5, c + 0.5, c * 17 + r * 31);
            const pts = st === 'P' ? unitP : (st === 'T' ? unitT : unitK);
            const ox = c * pxPerCell, oy = (repRows - 1 - r) * pxPerCell;
            for (let k = 0; k < pts.length - 1; k++) {
              const a = pts[k], b = pts[k + 1];
              drawSeg(
                ox + a[0] * pxPerCell, oy + (1 - a[1]) * pxPerCell, a[2],
                ox + b[0] * pxPerCell, oy + (1 - b[1]) * pxPerCell, b[2],
                rad, rgb, st !== 'T'
              );
            }
          }
        }
        for (let i = 0; i < width * height; i++) {
          const o = i * 4;
          data[o] = clamp(Math.round(rBuf[i] * 255), 0, 255);
          data[o + 1] = clamp(Math.round(gBuf[i] * 255), 0, 255);
          data[o + 2] = clamp(Math.round(bBuf[i] * 255), 0, 255);
          data[o + 3] = clamp(Math.round(aoBuf[i] * 255), 0, 255);
        }
        const clarScale = hasMultiKnit ? 1.0 : clamp(1.15 / Math.max(0.25, Math.max(pitchWMm, pitchCMm)), 1.0, 2.15);
        return { width, height, data, repeatMmX: repCols * pitchWMm * clarScale, repeatMmY: repRows * pitchCMm * clarScale };
      }

      const Rx = wMat ? wMat[0].length : 2;
      const Ry = wMat ? wMat.length : 2;
      const wLen = wSeq ? wSeq.length : 1;
      const fLen = fSeq ? fSeq.length : 1;
      const hasMultiSeq = (wLen > 2 || fLen > 2);
      const lcmX = lcmSmall(Rx, wLen);
      const lcmY = lcmSmall(Ry, fLen);
      const repCols = clamp(lcmX <= 64 ? lcmX : (wLen > 1 ? Math.min(64, wLen) : Math.min(64, Rx)), 4, 64);
      const repRows = clamp(lcmY <= 64 ? lcmY : (fLen > 1 ? Math.min(64, fLen) : Math.min(64, Ry)), 4, 64);
      const pxPerCell = clamp(Math.floor(256 / Math.max(repCols, repRows)), 6, 32);
      const width = repCols * pxPerCell;
      const height = repRows * pxPerCell;
      const data = new Uint8Array(width * height * 4);

      const isWool = spec.f1.kind === 1 || (weftSpec && weftSpec.f1.kind === 1);
      const isLinen = spec.f1.kind === 2 || (weftSpec && weftSpec.f1.kind === 2);
      const crownAmp = isSilkCloth ? 0.06 : (isWool ? 0.16 : 0.14);
      const grooveDepth = isSilkCloth ? 0.05 : (isWool ? 0.22 : 0.19);
      const warpMode = wSeq ? 'solid' : spec.colorMode;
      const weftMode = fSeq ? 'solid' : (weftSpec ? weftSpec.colorMode : spec.colorMode);
      const weftMel = weftSpec ? weftSpec.melangePct : spec.melangePct;

      for (let y = 0; y < height; y++) {
        const r = Math.floor(y / pxPerCell);
        const fv = (y % pxPerCell + 0.5) / pxPerCell;
        const cFBase = fSeq ? fSeq[wrapMod(r, fLen)] : (weftSpec ? weftSpec.color1 : spec.color1);
        const cF2 = fSeq ? cFBase : (weftSpec ? weftSpec.color2 : spec.color2);
        const edgeF = Math.min(fv, 1 - fv);
        const crownF = (1 - crownAmp * 0.55) + crownAmp * Math.sin(Math.PI * fv);

        for (let x = 0; x < width; x++) {
          const c = Math.floor(x / pxPerCell);
          const fu = (x % pxPerCell + 0.5) / pxPerCell;
          const cWBase = wSeq ? wSeq[wrapMod(c, wLen)] : spec.color1;
          const cW2 = wSeq ? cWBase : spec.color2;
          const edgeW = Math.min(fu, 1 - fu);
          const crownW = (1 - crownAmp * 0.55) + crownAmp * Math.sin(Math.PI * fu);

          const warpOver = wMat ? (wMat[wrapMod(r, Ry)][wrapMod(c, Rx)] === 1) : (((c + r) & 1) === 0);
          const leftOver = wMat ? (wMat[wrapMod(r, Ry)][wrapMod(c - 1, Rx)] === 1) : !warpOver;
          const rightOver = wMat ? (wMat[wrapMod(r, Ry)][wrapMod(c + 1, Rx)] === 1) : !warpOver;
          const upOver = wMat ? (wMat[wrapMod(r - 1, Ry)][wrapMod(c, Rx)] === 1) : !warpOver;
          const downOver = wMat ? (wMat[wrapMod(r + 1, Ry)][wrapMod(c, Rx)] === 1) : !warpOver;

          // Contact shadow only at REAL interlacing transitions so floats look continuous & silky (twill diagonals & herringbone pop!)
          let aoX = 1.0;
          let aoY = 1.0;
          if (warpOver) {
            if (!upOver && fv < 0.28) aoY *= 1.0 - grooveDepth * (1 - fv / 0.28);
            if (!downOver && fv > 0.72) aoY *= 1.0 - grooveDepth * ((fv - 0.72) / 0.28);
            aoX *= (1 - grooveDepth * 0.42) + grooveDepth * 0.42 * smoothstep(0.0, 0.22, edgeW);
          } else {
            if (leftOver && fu < 0.28) aoX *= 1.0 - grooveDepth * (1 - fu / 0.28);
            if (rightOver && fu > 0.72) aoX *= 1.0 - grooveDepth * ((fu - 0.72) / 0.28);
            aoY *= (1 - grooveDepth * 0.42) + grooveDepth * 0.42 * smoothstep(0.0, 0.22, edgeF);
          }

          // Subtle diagonal helical twist striation along each yarn
          const twistStr = isSilkCloth ? 0.015 : (isWool ? 0.05 : 0.038);
          const twist = warpOver
            ? (1.0 + twistStr * Math.sin(((r + fv) * 1.85 + fu * 0.75) * Math.PI * 2))
            : (1.0 + twistStr * Math.sin(((c + fu) * 1.85 + fv * 0.75) * Math.PI * 2));
          const slub = isLinen ? (1.0 + 0.06 * Math.sin((warpOver ? r : c) * 2.1 + (warpOver ? c : r) * 0.4)) : 1.0;
          const micro = (isWool || !isSilkCloth) ? ((hash2D(x * 3 + c, y * 3 + r) - 0.5) * (isWool ? 0.05 : 0.02)) : 0;

          // Smooth yarn coverage edge so warp & weft kiss naturally without jagged stairsteps
          const gapW = isSilkCloth ? 0.04 : 0.08;
          const wCov = warpOver ? smoothstep(0.0, gapW, edgeW) : (1.0 - smoothstep(0.0, gapW, edgeF));
          const cW = sampleFiberModeRgb(cWBase, cW2, warpMode, spec.melangePct, r + fv, c + fu, c * 13 + 7);
          const cF = sampleFiberModeRgb(cFBase, cF2, weftMode, weftMel, c + fu, r + fv, r * 19 + 3);
          const sW = crownW * aoX * aoY * twist * slub + micro;
          const sF = crownF * aoX * aoY * twist * slub + micro;

          const rVal = (cW[0] * sW) * wCov + (cF[0] * sF) * (1 - wCov);
          const gVal = (cW[1] * sW) * wCov + (cF[1] * sF) * (1 - wCov);
          const bVal = (cW[2] * sW) * wCov + (cF[2] * sF) * (1 - wCov);
          const relief = clamp(((warpOver ? crownW : crownF) * aoX * aoY - 0.70) / 0.40, 0, 1);

          const o = (y * width + x) * 4;
          data[o] = clamp(Math.round(rVal * 255), 0, 255);
          data[o + 1] = clamp(Math.round(gVal * 255), 0, 255);
          data[o + 2] = clamp(Math.round(bVal * 255), 0, 255);
          data[o + 3] = clamp(Math.round(relief * 255), 0, 255);
        }
      }

      // Perceptual macro clarity boost for fine weaves so twill diagonals/herringbone read clearly on the 190mm drape without Moire!
      const clarScale = hasMultiSeq ? 1.0 : clamp(1.05 / Math.max(0.25, Math.max(p1Mm, p2Mm)), 1.0, 2.5);
      return { width, height, data, repeatMmX: repCols * p1Mm * clarScale, repeatMmY: repRows * p2Mm * clarScale };
    }
    const patternTex = buildClothPatternTexture();

    function surfaceColorAt(uMm, vMm, duMm, dvMm) {
      if (isKnit) {
        if (kCourseSeq && kCourseSeq.length > 1) {
          return boxAvgSeqRgb(kCourseSeq, vMm, dvMm, pitchCMm) || baseRgb;
        }
        return baseRgb;
      }
      const cW = (wSeq && wSeq.length > 1) ? (boxAvgSeqRgb(wSeq, uMm, duMm, p1Mm) || baseRgb) : baseRgb;
      const cF = (fSeq && fSeq.length > 1) ? (boxAvgSeqRgb(fSeq, vMm, dvMm, p2Mm) || weftBaseRgb) : weftBaseRgb;
      if (weftSpec || (fSeq && fSeq.length > 1)) {
        return mixLin(cW, cF, 1 - warpFaceShare);
      }
      return cW;
    }

    function writeDoubleSidedGrid(writer, nx, ny, gridPos, gridU, gridV, gridAO, duMm, dvMm, planarWarpGrain) {
      const idx = (i, j) => j * nx + i;
      const gNorm = new Float32Array(nx * ny * 3);
      const gTan = new Float32Array(nx * ny * 3);
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const iL = Math.max(0, i - 1), iR = Math.min(nx - 1, i + 1);
          const jD = Math.max(0, j - 1), jU = Math.min(ny - 1, j + 1);
          const a = idx(iL, j) * 3, b = idx(iR, j) * 3;
          const c = idx(i, jD) * 3, d = idx(i, jU) * 3;
          const tux = gridPos[b] - gridPos[a], tuy = gridPos[b + 1] - gridPos[a + 1], tuz = gridPos[b + 2] - gridPos[a + 2];
          const tvx = gridPos[d] - gridPos[c], tvy = gridPos[d + 1] - gridPos[c + 1], tvz = gridPos[d + 2] - gridPos[c + 2];
          let nnx = tuy * tvz - tuz * tvy;
          let nny = tuz * tvx - tux * tvz;
          let nnz = tux * tvy - tuy * tvx;
          const nnLen = Math.hypot(nnx, nny, nnz) || 1;
          nnx /= nnLen; nny /= nnLen; nnz /= nnLen;
          const id = idx(i, j) * 3;
          gNorm[id] = nnx; gNorm[id + 1] = nny; gNorm[id + 2] = nnz;
          if (planarWarpGrain) {
            // Keep anisotropic yarn tangent aligned to real warp grain (1,0,0) on circular Cusick specimens
            let px = 1.0 - nnx * nnx, py = -nnx * nny, pz = -nnx * nnz;
            let pLen = Math.hypot(px, py, pz);
            if (pLen < 1e-4) { px = 0; py = 0; pz = 1; pLen = 1; }
            gTan[id] = px / pLen; gTan[id + 1] = py / pLen; gTan[id + 2] = pz / pLen;
          } else {
            const tLen = Math.hypot(tux, tuy, tuz) || 1;
            gTan[id] = tux / tLen; gTan[id + 1] = tuy / tLen; gTan[id + 2] = tuz / tLen;
          }
        }
      }

      const makeV = (k, flip) => {
        const k3 = k * 3;
        const c = surfaceColorAt(gridU[k], gridV[k], duMm, dvMm);
        const s = flip ? -1 : 1;
        return [
          gridPos[k3], gridPos[k3 + 1], gridPos[k3 + 2],
          gNorm[k3] * s, gNorm[k3 + 1] * s, gNorm[k3 + 2] * s,
          gTan[k3], gTan[k3 + 1], gTan[k3 + 2],
          c[0], c[1], c[2], blendFp, gridAO[k], gridU[k], gridV[k]
        ];
      };

      for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          const k00 = idx(i, j), k10 = idx(i + 1, j), k11 = idx(i + 1, j + 1), k01 = idx(i, j + 1);
          writer.pushQuad(makeV(k00, false), makeV(k10, false), makeV(k11, false), makeV(k01, false));
          writer.pushQuad(makeV(k00, true),  makeV(k01, true),  makeV(k11, true),  makeV(k10, true));
        }
      }
    }

    if (drapeType === 'cusick') {
      // Exact ISO 9073-9 geometry: 30cm specimen (R=150mm) draped over 18cm pedestal (R=90mm)
      const nAng = 192;
      const nRad = 56;
      const R_DISC = 90.0;
      const R_SPEC = 150.0;
      const gridPos = new Float32Array((nAng + 1) * (nRad + 1) * 3);
      const gridU = new Float32Array((nAng + 1) * (nRad + 1));
      const gridV = new Float32Array((nAng + 1) * (nRad + 1));
      const gridAO = new Float32Array((nAng + 1) * (nRad + 1));
      const drapeSoft = 1 - stiffness * 0.78;
      const dropMax = 58.0 * (0.48 + 0.56 * drapeSoft);
      const nPrimary = clamp(Math.round(8.8 - 4.2 * stiffness), 4, 8);

      for (let j = 0; j <= nRad; j++) {
        const vr = j / nRad;
        const rFlat = vr * R_SPEC;
        const over = Math.max(0, (rFlat - R_DISC) / (R_SPEC - R_DISC));
        // Smooth quintic bend-over profile hugs the pedestal lip naturally without a sharp crease kink
        const lipT = clamp(over / 0.28, 0, 1);
        const lipSmooth = lipT * lipT * lipT * (lipT * (lipT * 6 - 15) + 10);
        const overBend = over * lipSmooth;
        const dropCurve = Math.pow(over, 1.48) * (0.55 + 0.45 * lipSmooth);
        for (let i = 0; i <= nAng; i++) {
          const theta = (i / nAng) * Math.PI * 2;
          // Organic asymmetric multi-harmonic pleats (real fabrics never form identical robot petals)
          const p1 = Math.sin(theta * nPrimary + 0.38 * Math.sin(theta * 2.0 + 0.5) + 0.16 * over);
          const p2 = 0.32 * Math.cos(theta * (nPrimary + 1) - 0.9 + 0.14 * Math.sin(theta * 3.0));
          const p3 = 0.16 * Math.sin(theta * (nPrimary * 2 - 1) + 0.45);
          const lobe = (p1 + p2 + p3) / 1.38;
          const waveNorm = clamp(0.5 + 0.46 * lobe, 0, 1);
          const gravVar = 0.90 + 0.10 * Math.sin(theta * 3.0 + 1.1);
          const radialIn = overBend * (R_SPEC - R_DISC) * (0.28 + 0.46 * drapeSoft * (1 - waveNorm)) * gravVar;
          const rCur = rFlat - radialIn;
          const yDrop = -dropMax * dropCurve * (0.56 + 0.44 * (1 - waveNorm)) * gravVar;
          // Very subtle center tension ripple across the top clamping disc
          const topRip = over <= 0 ? (0.35 * drapeSoft * Math.sin(rFlat * 0.09) * Math.sin(theta * nPrimary) * Math.pow(rFlat / R_DISC, 2)) : 0;
          const k = j * (nAng + 1) + i;
          const k3 = k * 3;
          gridPos[k3] = rCur * Math.cos(theta);
          gridPos[k3 + 1] = yDrop + topRip + 28.0;
          gridPos[k3 + 2] = rCur * Math.sin(theta);
          gridU[k] = rFlat * Math.cos(theta) + R_SPEC;
          gridV[k] = rFlat * Math.sin(theta) + R_SPEC;
          const valleyAO = clamp(0.32 + 0.68 * waveNorm, 0.28, 1.0);
          gridAO[k] = over > 0 ? clamp(0.40 + 0.60 * valleyAO + 0.18 * (1 - over), 0.30, 1.0) : clamp(0.94 + 0.06 * (1 - rFlat / R_DISC), 0.88, 1.0);
        }
      }

      const cellMm = (R_SPEC * 2) / nRad * 0.55;
      const writer = createMeshWriter(nAng * nRad * 4 + nAng * 10);
      writeDoubleSidedGrid(writer, nAng + 1, nRad + 1, gridPos, gridU, gridV, gridAO, cellMm, cellMm, true);

      // Machined anodized studio pedestal + top bevel ring underneath ISO 9073-9 specimen
      const pedCol = [0.30, 0.34, 0.41];
      const pedRimCol = [0.42, 0.46, 0.54];
      const pedFp = [0.22, 32, 0.04, -2.0];
      const pedTop = 26.8;
      const pedBot = -46.0;
      for (let i = 0; i < nAng; i++) {
        const a0 = (i / nAng) * Math.PI * 2;
        const a1 = ((i + 1) / nAng) * Math.PI * 2;
        const x0 = R_DISC * Math.cos(a0), z0 = R_DISC * Math.sin(a0);
        const x1 = R_DISC * Math.cos(a1), z1 = R_DISC * Math.sin(a1);
        const nx0 = Math.cos(a0), nz0 = Math.sin(a0);
        const nx1 = Math.cos(a1), nz1 = Math.sin(a1);
        writer.pushQuad(
          [x0, pedTop, z0, nx0, 0, nz0, -nz0, 0, nx0, pedCol[0], pedCol[1], pedCol[2], pedFp, 0.72, a0, 0],
          [x1, pedTop, z1, nx1, 0, nz1, -nz1, 0, nx1, pedCol[0], pedCol[1], pedCol[2], pedFp, 0.72, a1, 0],
          [x1, pedBot, z1, nx1, 0, nz1, -nz1, 0, nx1, pedCol[0] * 0.62, pedCol[1] * 0.62, pedCol[2] * 0.62, pedFp, 0.46, a1, 1],
          [x0, pedBot, z0, nx0, 0, nz0, -nz0, 0, nx0, pedCol[0] * 0.62, pedCol[1] * 0.62, pedCol[2] * 0.62, pedFp, 0.46, a0, 1]
        );
        // Subtle bevel ring at pedestal lip
        const rOut = R_DISC + 1.2, rIn = R_DISC - 1.5;
        writer.pushQuad(
          [rOut * nx0, pedTop, rOut * nz0, nx0 * 0.6, 0.8, nz0 * 0.6, -nz0, 0, nx0, pedRimCol[0], pedRimCol[1], pedRimCol[2], pedFp, 0.86, a0, 0],
          [rOut * nx1, pedTop, rOut * nz1, nx1 * 0.6, 0.8, nz1 * 0.6, -nz1, 0, nx1, pedRimCol[0], pedRimCol[1], pedRimCol[2], pedFp, 0.86, a1, 0],
          [rIn * nx1, pedTop + 0.9, rIn * nz1, nx1 * 0.3, 0.95, nz1 * 0.3, -nz1, 0, nx1, pedRimCol[0], pedRimCol[1], pedRimCol[2], pedFp, 0.90, a1, 1],
          [rIn * nx0, pedTop + 0.9, rIn * nz0, nx0 * 0.3, 0.95, nz0 * 0.3, -nz0, 0, nx0, pedRimCol[0], pedRimCol[1], pedRimCol[2], pedFp, 0.90, a0, 1]
        );
      }
      const meshOut = writer.finalize(1, 0);
      meshOut.patternTex = patternTex;
      return meshOut;
    }

    // Hanging pleated studio drape (190 x 146 mm) — gravity-catenary top edge, organic asymmetric folds & hem flare
    const nx = 160;
    const ny = 120;
    const W = 190.0;
    const H = 146.0;
    const gridPos = new Float32Array(nx * ny * 3);
    const gridU = new Float32Array(nx * ny);
    const gridV = new Float32Array(nx * ny);
    const gridAO = new Float32Array(nx * ny);
    const soft = 1 - stiffness * 0.68;
    const foldAmp = soft * 24.0 + 6.0;
    const nWave = clamp(Math.round(6.6 - 2.8 * stiffness), 3, 6);

    for (let j = 0; j < ny; j++) {
      const v = j / (ny - 1); // 0 = top pinned, 1 = bottom hem
      const dropEnv = Math.pow(v, 0.78);
      const deepEnv = Math.pow(v, 1.18);
      // Natural inward gravity pull from upper shoulders, relaxing smoothly into gentle flared hem
      const gatherScale = 1 - (0.14 * dropEnv - 0.05 * deepEnv) * (0.45 + 0.65 * soft);
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1);
        const uc = u - 0.5;
        // Asymmetric gravity pleats (primary wave + diagonal shear + subtle secondary ripple)
        const skewPhase = 0.42 * v * Math.sin(u * 4.5 + 0.6) + 0.18 * v * v;
        const mainP = Math.sin(u * Math.PI * (nWave * 2 - 1) + skewPhase - 0.35);
        const subP = 0.28 * Math.cos(u * Math.PI * (nWave * 3.4 - 0.5) - 0.7 * v + 0.9);
        const microR = 0.08 * Math.sin(u * Math.PI * (nWave * 6.2) + 1.1 * v) * deepEnv * soft;
        const pleat = (mainP + subP + microR) / 1.28;

        // Catenary sag between the two outer pinned corners — kills the stiff "wooden board" top bar
        const catenary = Math.sin(u * Math.PI);
        const topPinEase = 1 - Math.exp(-v * 6.0);
        const topSag = -catenary * (11.5 * soft + 3.0) * (1 - 0.35 * v);
        // Gentle hem wave follows fold depth (troughs hang slightly lower than front ridges)
        const hemWave = (0.5 - 0.5 * pleat) * (11.0 * soft + 2.5) * deepEnv;
        // Slight cloth edge curl inward on the two free vertical edges
        const edgeDist = Math.min(u, 1 - u);
        const edgeCurl = Math.exp(-edgeDist * 14.0) * (isKnit ? 10.5 : 4.2) * soft * dropEnv;

        // Lateral pinch pulls cloth together inside fold troughs (arc-length conservation illusion!)
        const xPinch = Math.cos(u * Math.PI * (nWave * 2 - 1) + skewPhase - 0.35) * (3.8 * soft) * dropEnv * (1 - Math.abs(uc) * 1.4);
        const x = uc * W * gatherScale + xPinch;
        const y = (0.5 - v) * H + topSag - hemWave + (0.015 * H * (1 - catenary) * dropEnv);
        // Deep sculpted S-folds + subtle forward belly curve
        const zEnv = 0.14 + 0.86 * (0.35 * dropEnv + 0.65 * topPinEase * Math.pow(v, 0.55));
        const zBelly = Math.sin(v * Math.PI) * 5.2 * (0.4 + 0.6 * catenary);
        const z = pleat * foldAmp * zEnv + zBelly + edgeCurl;

        const k = j * nx + i;
        const k3 = k * 3;
        gridPos[k3] = x;
        gridPos[k3 + 1] = y;
        gridPos[k3 + 2] = z;
        gridU[k] = u * W;
        gridV[k] = v * H;
        // Rich deep ambient occlusion inside fold valleys, bright open studio light on ridges
        const valley = clamp(0.5 + 0.52 * pleat, 0, 1);
        gridAO[k] = clamp(0.32 + 0.68 * Math.pow(valley, 0.82) + 0.12 * (1 - v), 0.28, 1.0);
      }
    }

    const writer = createMeshWriter((nx - 1) * (ny - 1) * 4);
    writeDoubleSidedGrid(writer, nx, ny, gridPos, gridU, gridV, gridAO, W / (nx - 1), H / (ny - 1));
    const meshOut = writer.finalize(1, 0);
    meshOut.patternTex = patternTex;
    return meshOut;
  }

  root.TextileFabric3D = {
    BUFFER_LAYOUT,
    WOVEN_STRUCTURES: Object.keys(WOVEN_STRUCTURES),
    KNIT_STRUCTURES: Object.keys(KNIT_STRUCTURES),
    mergeMeshChunks,
    buildWoven3DGeometry,
    buildKnit3DGeometry,
    buildDrape3DGeometry
  };
})(typeof window !== 'undefined' ? window : globalThis);
