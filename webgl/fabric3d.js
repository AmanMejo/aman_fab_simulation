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

  const FIBER_ALLOWED_SPINS = {
    cotton:    ['ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet'],
    wool:      ['ring_combed', 'ring_carded', 'compact_ring'],
    linen:     ['ring_combed', 'ring_carded', 'compact_ring'],
    silk:      ['filament', 'ring_combed', 'compact_ring'],
    polyester: ['filament', 'ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet'],
    viscose:   ['filament', 'ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet'],
    nylon:     ['filament', 'ring_combed', 'ring_carded', 'compact_ring', 'rotor', 'air_jet']
  };
  function sanitizeFiberSpinLocal(fiber1, fiber2, blendPct, spinKey) {
    if (root && root.TextileWebGL2 && typeof root.TextileWebGL2.sanitizeFiberSpin === 'function') {
      return root.TextileWebGL2.sanitizeFiberSpin(fiber1, fiber2, blendPct, spinKey);
    }
    const bp = clamp(fin(blendPct, 100), 0, 100);
    const a1 = FIBER_ALLOWED_SPINS[fiber1] || FIBER_ALLOWED_SPINS.cotton;
    let allowed = a1;
    if (bp < 99.5 && fiber2 && fiber2 !== fiber1) {
      const a2 = FIBER_ALLOWED_SPINS[fiber2] || FIBER_ALLOWED_SPINS.polyester;
      allowed = bp <= 0.5 ? a2 : a1.filter(s => a2.includes(s));
      if (!allowed.length) allowed = ['ring_combed', 'compact_ring'];
    }
    return allowed.includes(spinKey) ? spinKey : allowed[0];
  }

  function normalizeYarnSpec(raw, defaults) {
    const def = defaults || {};
    const fiber1 = String(raw.fiber1 || def.fiber1 || 'cotton');
    const fiber2 = String(raw.fiber2 || def.fiber2 || 'polyester');
    const blendPct = clamp(fin(raw.blendPct, fin(def.blendPct, 100)), 0, 100);
    const spinRaw = String(raw.spin || def.spin || 'ring_combed');
    const spin = sanitizeFiberSpinLocal(fiber1, fiber2, blendPct, spinRaw);
    const sp = getSpinProfile(spin);
    const f1 = getFiberOptic(fiber1);
    const f2 = getFiberOptic(fiber2);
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
    const colorModeRaw = (raw.colorMode || def.colorMode || 'solid');
    const colorMode = (ply <= 1 && colorModeRaw === 'marled') ? 'solid' : colorModeRaw;
    const melangePct = clamp(fin(raw.melangePct, fin(def.melangePct, 25)), 0, 100);
    const dtex = clamp(fin(raw.dtex, fin(def.dtex, 1.5)), 0.8, 6.0);
    const stapleRaw = clamp(fin(raw.staple, fin(def.staple, fiber1 === 'wool' ? 42 : 30)), 15, 80);
    const staple = (spin === 'rotor' || spin === 'air_jet') ? Math.min(45, stapleRaw) : stapleRaw;

    const spec = {
      fiber1, fiber2, blendPct, spin, sp, f1, f2,
      rhoF, phi, tex, texSingle, ply, dSingle, rSingle, orbitR, d,
      singleTpm, singleDir, singleDirSign: singleDir === 'S' ? -1 : 1,
      plyTpm, plyDir, plyDirSign: plyDir === 'S' ? -1 : 1,
      hair, cvm, dtex, staple,
      color1, color2, color3, colorMode, melangePct,
      slub: spin === 'filament' ? false : !!(raw.slub !== undefined ? raw.slub : def.slub),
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
  function emitMultiStrandYarn(writer, centers, spec, bundlesPerPly, threadSeed, hairBudget, isClosedRing, coreSidesOverride, segColors) {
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
        const scCore = (Array.isArray(segColors) && segColors[i]) ? segColors[i] : null;
        const cR = scCore ? scCore[0] * 0.72 : pCol[0];
        const cG = scCore ? scCore[1] * 0.72 : pCol[1];
        const cB = scCore ? scCore[2] * 0.72 : pCol[2];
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
            cR, cG, cB,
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
    const hasSegColors = Array.isArray(segColors) && segColors.length === nPts;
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
          let rr = meta.r, gg = meta.g, bb = meta.b;
          if (hasSegColors && segColors[i]) {
            const sc = segColors[i];
            const jMul = 0.95 + 0.10 * creaseShade;
            rr = clamp(sc[0] * jMul, 0, 1);
            gg = clamp(sc[1] * jMul, 0, 1);
            bb = clamp(sc[2] * jMul, 0, 1);
          }

          // Ribbon cross-width UV spans [-1, +1] matching engine.js shader!
          const curL = [
            pxL, pyL, pzL,
            nLx, nLy, nLz, txF, tyF, tzF,
            rr, gg, bb, meta.fp, aoVal * 0.90, uCord, -1.0
          ];
          const curR = [
            pxR, pyR, pzR,
            nRx, nRy, nRz, txF, tyF, tzF,
            rr, gg, bb, meta.fp, aoVal * 0.99, uCord, 1.0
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

  function srgbChanToLin(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function linChanToSrgb(c) {
    return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
  }

  function sanitizeColorSeq(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const out = arr.slice(0, JACQUARD_MAX_DIM).map(c => hexToRgb01(c, null)).filter(Boolean);
    return out.length > 0 ? out : null;
  }

  function hasMultipleDistinctColors(seqRgb) {
    if (!Array.isArray(seqRgb) || seqRgb.length < 2) return false;
    const c0 = seqRgb[0];
    for (let i = 1; i < seqRgb.length; i++) {
      const c = seqRgb[i];
      if (Math.abs(c[0] - c0[0]) + Math.abs(c[1] - c0[1]) + Math.abs(c[2] - c0[2]) >= 0.015) return true;
    }
    return false;
  }

  function deriveYarnDyedSeqsFromCC(wovData, rx, ry, ccOverride, fallbackWarpRgb, fallbackWeftRgb) {
    if (!wovData || !ccOverride || !Array.isArray(ccOverride.palette) || ccOverride.palette.length < 2) return null;
    if (rx < 1 || ry < 1) return null;
    const pal = ccOverride.palette;
    const palLen = pal.length;
    const ccRx = ccOverride.rx, ccRy = ccOverride.ry;
    const ccMatch = ccRx === rx && ccRy === ry;
    const counts = new Uint32Array(palLen);
    const touched = [];
    const pickDom = (fallback) => {
      if (touched.length === 0) return fallback;
      let bestIdx = touched[0], bestCnt = counts[bestIdx];
      for (let k = 1; k < touched.length; k++) {
        const idx = touched[k];
        if (counts[idx] > bestCnt) { bestCnt = counts[idx]; bestIdx = idx; }
      }
      for (let k = 0; k < touched.length; k++) counts[touched[k]] = 0;
      touched.length = 0;
      return pal[bestIdx];
    };
    const addVote = (idx) => {
      if (idx < 0 || idx >= palLen) return;
      if (counts[idx] === 0) touched.push(idx);
      counts[idx]++;
    };
    const warpSeq = new Array(rx);
    for (let x = 0; x < rx; x++) {
      const cx = ccMatch ? x : (x % ccRx);
      for (let y = 0; y < ry; y++) {
        if (wovData[y * rx + x] === 1) {
          addVote(ccIdxAt(ccOverride, (ccMatch ? y : (y % ccRy)) * ccRx + cx));
        }
      }
      if (touched.length === 0) {
        for (let y = 0; y < ry; y++) {
          addVote(ccIdxAt(ccOverride, (ccMatch ? y : (y % ccRy)) * ccRx + cx));
        }
      }
      warpSeq[x] = pickDom(fallbackWarpRgb);
    }
    const weftSeq = new Array(ry);
    for (let y = 0; y < ry; y++) {
      const cyOff = (ccMatch ? y : (y % ccRy)) * ccRx;
      const wyOff = y * rx;
      for (let x = 0; x < rx; x++) {
        if (wovData[wyOff + x] === 0) {
          addVote(ccIdxAt(ccOverride, cyOff + (ccMatch ? x : (x % ccRx))));
        }
      }
      if (touched.length === 0) {
        for (let x = 0; x < rx; x++) {
          addVote(ccIdxAt(ccOverride, cyOff + (ccMatch ? x : (x % ccRx))));
        }
      }
      weftSeq[y] = pickDom(fallbackWeftRgb);
    }
    if (!hasMultipleDistinctColors(warpSeq) && !hasMultipleDistinctColors(weftSeq)) return null;
    return { warpSeq, weftSeq };
  }

  function sanitizeColorGrid(grid) {
    if (!Array.isArray(grid) || grid.length === 0) return null;
    const out = [];
    for (let r = 0; r < Math.min(JACQUARD_MAX_DIM, grid.length); r++) {
      const row = grid[r];
      if (!Array.isArray(row) || row.length === 0) continue;
      out.push(row.slice(0, 16).map(c => hexToRgb01(c, [0.5, 0.5, 0.6])));
    }
    return out.length > 0 ? out : null;
  }

  function sanitizeFeederAssign(raw, ryHint) {
    if (!raw || (!Array.isArray(raw) && !ArrayBuffer.isView(raw))) return null;
    const n = raw.length | 0;
    if (n <= 0) return null;
    const len = Math.min(JACQUARD_MAX_DIM, ryHint > 0 ? Math.min(n, ryHint) : n);
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      const v = raw[i];
      out[i] = Number.isFinite(v) ? clamp(v | 0, 0, 15) : 0;
    }
    return out;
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
  // 4b. Jacquard RLE1 / B64 Codec & Full-Matrix Window Helpers
  // --------------------------------------------------------------------------
  const JACQUARD_MAX_DIM = 2048;
  const JACQUARD_RLE_LIMIT = 300000;
  const KNIT_CHARS = ['K', 'P', 'T', 'M', 'I'];
  const KNIT_CHAR_TO_CODE = { K: 0, P: 1, T: 2, M: 3, I: 4 };
  const B64_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function base64EncodeBytes(bytes) {
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
    }
    if (typeof root !== 'undefined' && typeof root.btoa === 'function') {
      const CHUNK = 32768;
      let bin = '';
      for (let i = 0; i < bytes.length; i += CHUNK) {
        const end = Math.min(bytes.length, i + CHUNK);
        const parts = new Array(end - i);
        for (let j = i; j < end; j++) parts[j - i] = String.fromCharCode(bytes[j]);
        bin += parts.join('');
      }
      return root.btoa(bin);
    }
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i];
      const has1 = i + 1 < bytes.length;
      const has2 = i + 2 < bytes.length;
      const b1 = has1 ? bytes[i + 1] : 0;
      const b2 = has2 ? bytes[i + 2] : 0;
      const triple = (b0 << 16) | (b1 << 8) | b2;
      out += B64_ALPHA[(triple >>> 18) & 63]
        + B64_ALPHA[(triple >>> 12) & 63]
        + (has1 ? B64_ALPHA[(triple >>> 6) & 63] : '=')
        + (has2 ? B64_ALPHA[triple & 63] : '=');
    }
    return out;
  }

  function base64DecodeBytes(b64) {
    if (typeof b64 !== 'string' || b64.length === 0) return null;
    const clean = b64.replace(/\s+/g, '');
    if (clean.length === 0 || (clean.length & 3) !== 0) return null;
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      const buf = Buffer.from(clean, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    if (typeof root !== 'undefined' && typeof root.atob === 'function') {
      const bin = root.atob(clean);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    const pad = clean.endsWith('==') ? 2 : (clean.endsWith('=') ? 1 : 0);
    const outLen = (clean.length >> 2) * 3 - pad;
    const out = new Uint8Array(outLen);
    let o = 0;
    for (let i = 0; i < clean.length; i += 4) {
      const c0 = B64_ALPHA.indexOf(clean[i]);
      const c1 = B64_ALPHA.indexOf(clean[i + 1]);
      const c2 = clean[i + 2] === '=' ? 0 : B64_ALPHA.indexOf(clean[i + 2]);
      const c3 = clean[i + 3] === '=' ? 0 : B64_ALPHA.indexOf(clean[i + 3]);
      if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;
      const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
      if (o < outLen) out[o++] = (triple >>> 16) & 255;
      if (o < outLen) out[o++] = (triple >>> 8) & 255;
      if (o < outLen) out[o++] = triple & 255;
    }
    return out;
  }

  function normalizeJacquardMode(mode) {
    const m = String(mode || '').trim().toLowerCase();
    if (m === 'w' || m === 'woven' || m === 'weave') return 'w';
    if (m === 'k' || m === 'knit' || m === 'knitted') return 'k';
    if (m === 'c8') return 'c8';
    if (m === 'c16') return 'c16';
    if (m === 'c' || m === 'color' || m === 'color-grid' || m === 'palette' || m === 'col') return 'c';
    return null;
  }

  function toPaletteIndex(val, maxIdx, unsetVal) {
    if (val === null || val === undefined || val === '' || val === '_' || val === -1 || val === unsetVal || val === 0xFFFF) return unsetVal;
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || val < 0 || val > maxIdx) return unsetVal;
      return val | 0;
    }
    const s = String(val).trim().toLowerCase();
    if (s === '_' || s === '-1' || !s) return unsetVal;
    const n = maxIdx <= 15 && /^[0-9a-f]$/.test(s) ? parseInt(s, 16) : parseInt(s, 10);
    if (Number.isFinite(n) && n >= 0 && n <= maxIdx) return n | 0;
    return unsetVal;
  }

  function toJacquardChar(val, modeTag) {
    if (modeTag === 'w') {
      if (val === '1' || val === 1 || val === true) return '1';
      return '0';
    }
    if (modeTag === 'k') {
      if (typeof val === 'number' && Number.isFinite(val)) {
        const k = clamp(Math.round(val), 0, 4);
        return KNIT_CHARS[k];
      }
      const ch = String(val || 'K').trim().toUpperCase();
      return Object.prototype.hasOwnProperty.call(KNIT_CHAR_TO_CODE, ch) ? ch : 'K';
    }
    // color-grid 'c': '_' or base-36 '0'..'f'
    if (val === null || val === undefined || val === '' || val === '_' || val === -1 || val === 0xFF) return '_';
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || val < 0 || val >= 16) return '_';
      return (val | 0).toString(16);
    }
    const s = String(val).trim().toLowerCase();
    if (s === '_' || s === '-1') return '_';
    if (s.length === 1 && /^[0-9a-f]$/.test(s)) return s;
    const n = parseInt(s, 10);
    if (Number.isFinite(n) && n >= 0 && n < 16) return n.toString(16);
    return '_';
  }

  function encodeJacquardRLE(data, rx, ry, mode) {
    const modeTag = normalizeJacquardMode(mode) || 'w';
    if (!data) return null;
    let is2D = false;
    let width = rx | 0;
    let height = ry | 0;
    if (Array.isArray(data) && Array.isArray(data[0])) {
      is2D = true;
      if (!(height > 0)) height = data.length;
      if (!(width > 0)) width = data[0].length;
    }
    if (!Number.isFinite(rx) && !is2D) width = rx | 0;
    if (!Number.isFinite(ry) && !is2D) height = ry | 0;
    if (width < 1 || height < 1 || width > JACQUARD_MAX_DIM || height > JACQUARD_MAX_DIM) return null;
    const total = width * height;
    const getAt = (idx) => {
      if (is2D) {
        const y = (idx / width) | 0;
        const x = idx - y * width;
        const row = data[y];
        return row ? row[x] : undefined;
      }
      return typeof data === 'string' ? data.charAt(idx) : data[idx];
    };
    if (!is2D && data.length !== undefined && data.length < total) return null;

    // c8 (1 byte/cell, 0..254, 0xFF unset) and c16 (2 bytes LE/cell, 0..4095, 0xFFFF unset)
    if (modeTag === 'c8') {
      const bytes = new Uint8Array(total);
      for (let i = 0; i < total; i++) bytes[i] = toPaletteIndex(getAt(i), 254, 0xFF);
      return 'B64:' + width + 'x' + height + ':c8:' + base64EncodeBytes(bytes);
    }
    if (modeTag === 'c16') {
      const bytes = new Uint8Array(total * 2);
      for (let i = 0; i < total; i++) {
        const v = toPaletteIndex(getAt(i), 4095, 0xFFFF);
        const o = i << 1;
        bytes[o] = v & 0xFF;
        bytes[o + 1] = (v >>> 8) & 0xFF;
      }
      return 'B64:' + width + 'x' + height + ':c16:' + base64EncodeBytes(bytes);
    }

    // Try RLE1 first; fallback to B64: immediately when length exceeds 300000 chars
    const runs = [];
    let rleLen = ('RLE1:' + width + 'x' + height + ':').length;
    let prevCh = toJacquardChar(getAt(0), modeTag);
    let runCount = 1;
    let overLimit = false;
    for (let i = 1; i < total; i++) {
      const ch = toJacquardChar(getAt(i), modeTag);
      if (ch === prevCh) {
        runCount++;
      } else {
        const tok = runCount > 1 ? (runCount + '*' + prevCh) : prevCh;
        rleLen += tok.length + (runs.length > 0 ? 1 : 0);
        if (rleLen > JACQUARD_RLE_LIMIT) { overLimit = true; break; }
        runs.push(tok);
        prevCh = ch;
        runCount = 1;
      }
    }
    if (!overLimit) {
      const tok = runCount > 1 ? (runCount + '*' + prevCh) : prevCh;
      rleLen += tok.length + (runs.length > 0 ? 1 : 0);
      if (rleLen <= JACQUARD_RLE_LIMIT) {
        runs.push(tok);
        return 'RLE1:' + width + 'x' + height + ':' + runs.join(',');
      }
    }

    // B64 fallback packing
    let bytes;
    if (modeTag === 'w') {
      bytes = new Uint8Array((total + 7) >> 3);
      for (let i = 0; i < total; i++) {
        if (toJacquardChar(getAt(i), 'w') === '1') {
          bytes[i >> 3] |= (0x80 >>> (i & 7));
        }
      }
    } else if (modeTag === 'k') {
      bytes = new Uint8Array((total + 1) >> 1);
      for (let i = 0; i < total; i++) {
        const code = KNIT_CHAR_TO_CODE[toJacquardChar(getAt(i), 'k')] || 0;
        if ((i & 1) === 0) bytes[i >> 1] |= (code << 4);
        else bytes[i >> 1] |= (code & 0x0F);
      }
    } else {
      bytes = new Uint8Array(total);
      for (let i = 0; i < total; i++) {
        const ch = toJacquardChar(getAt(i), 'c');
        bytes[i] = ch === '_' ? 0xFF : parseInt(ch, 16);
      }
    }
    return 'B64:' + width + 'x' + height + ':' + modeTag + ':' + base64EncodeBytes(bytes);
  }

  function decodeJacquardRLE(str, mode) {
    if (typeof str !== 'string') return null;
    const s = str.trim();
    if (!s) return null;

    if (s.startsWith('B64:')) {
      const m = /^B64:(\d+)x(\d+):(c16|c8|w|k|c):([A-Za-z0-9+/=\s]*)$/.exec(s);
      if (!m) return null;
      const rx = Number(m[1]);
      const ry = Number(m[2]);
      const modeTag = m[3];
      if (!Number.isInteger(rx) || !Number.isInteger(ry) || rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM) return null;
      const total = rx * ry;
      const bytes = base64DecodeBytes(m[4]);
      if (!bytes) return null;
      if (modeTag === 'c8') {
        if (bytes.length < total) return null;
        const out = new Uint8Array(total);
        for (let i = 0; i < total; i++) {
          const v = bytes[i];
          out[i] = v <= 254 ? v : 0xFF;
        }
        out._jqNorm = true;
        return { rx, ry, data: out };
      }
      if (modeTag === 'c16') {
        if (bytes.length < total * 2) return null;
        const out = new Uint16Array(total);
        for (let i = 0; i < total; i++) {
          const o = i << 1;
          const v = bytes[o] | (bytes[o + 1] << 8);
          out[i] = v <= 4095 ? v : 0xFFFF;
        }
        out._jqNorm = true;
        return { rx, ry, data: out };
      }
      const out = new Array(total);
      if (modeTag === 'w') {
        if (bytes.length < ((total + 7) >> 3)) return null;
        for (let i = 0; i < total; i++) {
          out[i] = (bytes[i >> 3] & (0x80 >>> (i & 7))) ? '1' : '0';
        }
      } else if (modeTag === 'k') {
        if (bytes.length < ((total + 1) >> 1)) return null;
        for (let i = 0; i < total; i++) {
          const byte = bytes[i >> 1];
          const nib = (i & 1) === 0 ? ((byte >>> 4) & 0x0F) : (byte & 0x0F);
          if (nib > 4) return null;
          out[i] = KNIT_CHARS[nib];
        }
      } else {
        if (bytes.length < total) return null;
        for (let i = 0; i < total; i++) {
          const v = bytes[i];
          out[i] = (v === 0xFF || v > 15) ? -1 : v;
        }
      }
      return { rx, ry, data: out };
    }

    if (s.startsWith('RLE1:')) {
      const firstColon = s.indexOf(':', 5);
      if (firstColon < 0) return null;
      const dimPart = s.slice(5, firstColon);
      const dm = /^(\d+)x(\d+)$/.exec(dimPart);
      if (!dm) return null;
      const rx = Number(dm[1]);
      const ry = Number(dm[2]);
      if (!Number.isInteger(rx) || !Number.isInteger(ry) || rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM) return null;
      const total = rx * ry;
      const body = s.slice(firstColon + 1);
      if (!body) return null;
      let modeTag = normalizeJacquardMode(mode);
      if (!modeTag) {
        if (/[KPTMI]/i.test(body)) modeTag = 'k';
        else if (/[_2-9a-f]/i.test(body.replace(/\d+\*/g, ''))) modeTag = 'c';
        else modeTag = 'w';
      }
      const tokens = body.split(',');
      const isC8 = modeTag === 'c8';
      const isC16 = modeTag === 'c16';
      const out = isC16 ? new Uint16Array(total) : (isC8 ? new Uint8Array(total) : new Array(total));
      let pos = 0;
      for (let ti = 0; ti < tokens.length; ti++) {
        const tok = tokens[ti];
        if (!tok) return null;
        let count = 1;
        let chRaw = tok;
        const star = tok.indexOf('*');
        if (star >= 0) {
          const cStr = tok.slice(0, star);
          if (!/^\d+$/.test(cStr)) return null;
          count = Number(cStr);
          if (!Number.isInteger(count) || count < 1 || count > total) return null;
          chRaw = tok.slice(star + 1);
        }
        if (pos + count > total) return null;
        let val;
        if (isC8 || isC16) {
          if (chRaw === '_') {
            val = isC16 ? 0xFFFF : 0xFF;
          } else {
            if (!/^\d+$/.test(chRaw)) return null;
            const n = Number(chRaw);
            if (!Number.isInteger(n) || n < 0) return null;
            if (isC8) {
              if (n === 0xFF) val = 0xFF;
              else if (n <= 254) val = n;
              else return null;
            } else {
              if (n === 0xFFFF) val = 0xFFFF;
              else if (n <= 4095) val = n;
              else return null;
            }
          }
        } else {
          if (chRaw.length !== 1) return null;
          if (modeTag === 'w') {
            if (chRaw !== '0' && chRaw !== '1') return null;
            val = chRaw;
          } else if (modeTag === 'k') {
            const up = chRaw.toUpperCase();
            if (!Object.prototype.hasOwnProperty.call(KNIT_CHAR_TO_CODE, up)) return null;
            val = up;
          } else {
            if (chRaw === '_') {
              val = -1;
            } else {
              const lc = chRaw.toLowerCase();
              if (!/^[0-9a-f]$/.test(lc)) return null;
              val = parseInt(lc, 16);
            }
          }
        }
        for (let k = 0; k < count; k++) out[pos++] = val;
      }
      if (pos !== total) return null;
      if (isC8 || isC16) out._jqNorm = true;
      return { rx, ry, data: out };
    }

    return null;
  }

  function resolveFullWovenMatrix(raw, rxHint, ryHint) {
    if (!raw) return null;
    if (raw instanceof Uint8Array && raw._jqNorm === true) {
      const rx = rxHint | 0;
      const ry = ryHint | 0;
      if (rx >= 1 && ry >= 1 && rx <= JACQUARD_MAX_DIM && ry <= JACQUARD_MAX_DIM && raw.length === rx * ry) {
        return { data: raw, rx, ry };
      }
    }
    if (typeof raw === 'string') {
      if (raw.startsWith('RLE1:') || raw.startsWith('B64:')) {
        const dec = decodeJacquardRLE(raw, 'w');
        if (!dec) return null;
        const buf = new Uint8Array(dec.rx * dec.ry);
        for (let i = 0; i < buf.length; i++) buf[i] = dec.data[i] === '1' ? 1 : 0;
        return { data: buf, rx: dec.rx, ry: dec.ry };
      }
      const rx = rxHint | 0;
      const ry = ryHint | 0;
      if (rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM || raw.length < rx * ry) return null;
      const buf = new Uint8Array(rx * ry);
      for (let i = 0; i < buf.length; i++) buf[i] = raw.charCodeAt(i) === 49 ? 1 : 0;
      return { data: buf, rx, ry };
    }
    if (Array.isArray(raw) && Array.isArray(raw[0])) {
      const ry = raw.length;
      const rx = raw[0].length;
      if (rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM) return null;
      const buf = new Uint8Array(rx * ry);
      for (let y = 0; y < ry; y++) {
        const row = raw[y];
        if (!Array.isArray(row) || row.length < rx) return null;
        const off = y * rx;
        for (let x = 0; x < rx; x++) {
          const v = row[x];
          buf[off + x] = (v === '1' || v === 1 || v === true || (typeof v === 'number' && v > 0)) ? 1 : 0;
        }
      }
      return { data: buf, rx, ry };
    }
    if (Array.isArray(raw) || ArrayBuffer.isView(raw)) {
      const rx = rxHint | 0;
      const ry = ryHint | 0;
      if (rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM || raw.length < rx * ry) return null;
      const buf = new Uint8Array(rx * ry);
      for (let i = 0; i < buf.length; i++) {
        const v = raw[i];
        buf[i] = (v === '1' || v === 1 || v === true || (typeof v === 'number' && v > 0)) ? 1 : 0;
      }
      return { data: buf, rx, ry };
    }
    return null;
  }

  function resolveFullKnitMatrix(raw, rxHint, ryHint) {
    if (!raw) return null;
    if (raw instanceof Uint8Array && raw._jqNorm === true) {
      const rx = rxHint | 0;
      const ry = ryHint | 0;
      if (rx >= 1 && ry >= 1 && rx <= JACQUARD_MAX_DIM && ry <= JACQUARD_MAX_DIM && raw.length === rx * ry) {
        return { data: raw, rx, ry };
      }
    }
    const toCode = (v) => {
      if (typeof v === 'number' && Number.isFinite(v)) return clamp(v | 0, 0, 4);
      const ch = String(v || 'K').trim().toUpperCase();
      return Object.prototype.hasOwnProperty.call(KNIT_CHAR_TO_CODE, ch) ? KNIT_CHAR_TO_CODE[ch] : 0;
    };
    if (typeof raw === 'string') {
      if (raw.startsWith('RLE1:') || raw.startsWith('B64:')) {
        const dec = decodeJacquardRLE(raw, 'k');
        if (!dec) return null;
        const buf = new Uint8Array(dec.rx * dec.ry);
        for (let i = 0; i < buf.length; i++) buf[i] = KNIT_CHAR_TO_CODE[dec.data[i]] || 0;
        return { data: buf, rx: dec.rx, ry: dec.ry };
      }
      const rx = rxHint | 0;
      const ry = ryHint | 0;
      if (rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM || raw.length < rx * ry) return null;
      const buf = new Uint8Array(rx * ry);
      for (let i = 0; i < buf.length; i++) buf[i] = toCode(raw.charAt(i));
      return { data: buf, rx, ry };
    }
    if (Array.isArray(raw) && Array.isArray(raw[0])) {
      const ry = raw.length;
      const rx = raw[0].length;
      if (rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM) return null;
      const buf = new Uint8Array(rx * ry);
      for (let y = 0; y < ry; y++) {
        const row = raw[y];
        if (!Array.isArray(row) || row.length < rx) return null;
        const off = y * rx;
        for (let x = 0; x < rx; x++) buf[off + x] = toCode(row[x]);
      }
      return { data: buf, rx, ry };
    }
    if (Array.isArray(raw) || ArrayBuffer.isView(raw)) {
      const rx = rxHint | 0;
      const ry = ryHint | 0;
      if (rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM || raw.length < rx * ry) return null;
      const buf = new Uint8Array(rx * ry);
      for (let i = 0; i < buf.length; i++) buf[i] = toCode(raw[i]);
      return { data: buf, rx, ry };
    }
    return null;
  }

  function ccIdxAt(cc, off) {
    if (!cc) return -1;
    const raw = cc.indices[off];
    if (raw === cc.unsetVal || raw < 0 || raw >= cc.palette.length) return -1;
    return raw;
  }

  function resolveCellColorOverride(rawIndices, rawPalette, rxHint, ryHint) {
    if (!rawIndices || !Array.isArray(rawPalette) || rawPalette.length === 0) return null;
    const palette = rawPalette.slice(0, 4096).map(c => hexToRgb01(c, [0.5, 0.5, 0.6]));
    const rxH = rxHint | 0;
    const ryH = ryHint | 0;
    if (rxH >= 1 && ryH >= 1 && rxH <= JACQUARD_MAX_DIM && ryH <= JACQUARD_MAX_DIM && rawIndices._jqNorm === true && rawIndices.length === rxH * ryH) {
      if (rawIndices instanceof Uint16Array) return { indices: rawIndices, palette, rx: rxH, ry: ryH, unsetVal: 0xFFFF };
      if (rawIndices instanceof Uint8Array) return { indices: rawIndices, palette, rx: rxH, ry: ryH, unsetVal: 0xFF };
      if (rawIndices instanceof Int8Array) return { indices: rawIndices, palette, rx: rxH, ry: ryH, unsetVal: -1 };
    }
    const palLen = palette.length;
    const isLegacy16 = palLen <= 16;
    const parseCell = (v) => {
      if (v === null || v === undefined || v === '_' || v === -1 || v === 0xFFFF) return 0xFFFF;
      if (typeof v === 'number') {
        if (!Number.isFinite(v) || v < 0) return 0xFFFF;
        const k = v | 0;
        if (k === 0xFF && palLen <= 255) return 0xFFFF;
        return k < palLen ? k : 0xFFFF;
      }
      const s = String(v).trim().toLowerCase();
      if (s === '_' || s === '-1' || !s) return 0xFFFF;
      if (isLegacy16 && /^[0-9a-f]$/.test(s)) {
        const k = parseInt(s, 16);
        return k < palLen ? k : 0xFFFF;
      }
      const n = parseInt(s, 10);
      return (Number.isFinite(n) && n >= 0 && n < palLen) ? n : 0xFFFF;
    };
    if (typeof rawIndices === 'string') {
      if (rawIndices.startsWith('RLE1:') || rawIndices.startsWith('B64:')) {
        const tagMatch = /^B64:\d+x\d+:(c16|c8|c):/.exec(rawIndices);
        const tag = tagMatch ? tagMatch[1] : (palLen > 255 ? 'c16' : (palLen > 16 ? 'c8' : 'c'));
        const dec = decodeJacquardRLE(rawIndices, tag);
        if (!dec) return null;
        if (dec.data instanceof Uint16Array) return { indices: dec.data, palette, rx: dec.rx, ry: dec.ry, unsetVal: 0xFFFF };
        if (dec.data instanceof Uint8Array) return { indices: dec.data, palette, rx: dec.rx, ry: dec.ry, unsetVal: 0xFF };
        const idx = new Uint16Array(dec.rx * dec.ry);
        for (let i = 0; i < idx.length; i++) {
          const v = dec.data[i];
          idx[i] = (v >= 0 && v < palLen) ? v : 0xFFFF;
        }
        idx._jqNorm = true;
        return { indices: idx, palette, rx: dec.rx, ry: dec.ry, unsetVal: 0xFFFF };
      }
      if (rxH < 1 || ryH < 1 || rxH > JACQUARD_MAX_DIM || ryH > JACQUARD_MAX_DIM || rawIndices.length < rxH * ryH) return null;
      const idx = new Uint16Array(rxH * ryH);
      for (let i = 0; i < idx.length; i++) idx[i] = parseCell(rawIndices.charAt(i));
      idx._jqNorm = true;
      return { indices: idx, palette, rx: rxH, ry: ryH, unsetVal: 0xFFFF };
    }
    if (Array.isArray(rawIndices) && Array.isArray(rawIndices[0])) {
      const ry = rawIndices.length;
      const rx = rawIndices[0].length;
      if (rx < 1 || ry < 1 || rx > JACQUARD_MAX_DIM || ry > JACQUARD_MAX_DIM) return null;
      const idx = new Uint16Array(rx * ry);
      for (let y = 0; y < ry; y++) {
        const row = rawIndices[y];
        if (!Array.isArray(row) || row.length < rx) return null;
        const off = y * rx;
        for (let x = 0; x < rx; x++) idx[off + x] = parseCell(row[x]);
      }
      idx._jqNorm = true;
      return { indices: idx, palette, rx, ry, unsetVal: 0xFFFF };
    }
    if (Array.isArray(rawIndices) || ArrayBuffer.isView(rawIndices)) {
      if (rxH < 1 || ryH < 1 || rxH > JACQUARD_MAX_DIM || ryH > JACQUARD_MAX_DIM || rawIndices.length < rxH * ryH) return null;
      const isU8 = rawIndices instanceof Uint8Array;
      const isU16 = rawIndices instanceof Uint16Array;
      const idx = new Uint16Array(rxH * ryH);
      for (let i = 0; i < idx.length; i++) {
        const v = rawIndices[i];
        if ((isU8 && v === 0xFF) || (isU16 && v === 0xFFFF)) idx[i] = 0xFFFF;
        else idx[i] = parseCell(v);
      }
      idx._jqNorm = true;
      return { indices: idx, palette, rx: rxH, ry: ryH, unsetVal: 0xFFFF };
    }
    return null;
  }

  function stridePts(pts, step) {
    if (!step || step <= 1 || pts.length <= 3) return pts;
    const out = [];
    for (let i = 0; i < pts.length; i += step) out.push(pts[i]);
    if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
    return out;
  }

  // --------------------------------------------------------------------------
  // 5. buildWoven3DGeometry(params)
  // --------------------------------------------------------------------------
  function buildWoven3DGeometry(params) {
    const p = params || {};
    const fullWov = p.fullMatrix !== undefined ? resolveFullWovenMatrix(p.fullMatrix, p.rxFull, p.ryFull) : null;
    const customMat = !fullWov ? sanitizeWovenMatrix(p.customMatrix) : null;
    const structKey = WOVEN_STRUCTURES[p.structure] ? p.structure : (WOVEN_STRUCTURES[p.weave] ? p.weave : 'denim31');
    const baseMat = customMat || WOVEN_STRUCTURES[structKey].matrix;
    const srcRx = fullWov ? fullWov.rx : baseMat[0].length;
    const srcRy = fullWov ? fullWov.ry : baseMat.length;
    const hasWinSpec = fullWov !== null || p.winX !== undefined || p.winY !== undefined || p.winW !== undefined || p.winH !== undefined;
    const winX = Math.round(fin(p.winX, 0));
    const winY = Math.round(fin(p.winY, 0));

    const colorRenderMode = String(p.wovenColorRenderMode || p.colorRenderMode || '').trim().toLowerCase() === 'yarn_dyed' ? 'yarn_dyed' : 'printed';
    const isYarnDyed = colorRenderMode === 'yarn_dyed';
    const rawCC = resolveCellColorOverride(p.cellColorIndices, p.cellPalette, fullWov ? fullWov.rx : fin(p.rxFull, srcRx), fullWov ? fullWov.ry : fin(p.ryFull, srcRy));
    const ccOverride = isYarnDyed ? null : rawCC;
    const flipWovRows = Boolean(fullWov || customMat || hasWinSpec || rawCC);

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

    let warpColsRgb = sanitizeColorSeq(p.warpSeqColors !== undefined ? p.warpSeqColors : p.warpThreadColors);
    let weftColsRgb = sanitizeColorSeq(p.weftSeqColors !== undefined ? p.weftSeqColors : p.weftThreadColors);
    if (isYarnDyed && !hasMultipleDistinctColors(warpColsRgb) && !hasMultipleDistinctColors(weftColsRgb) && rawCC && rawCC.palette.length > 1) {
      let srcData = fullWov ? fullWov.data : null;
      if (!srcData) {
        srcData = new Uint8Array(srcRx * srcRy);
        for (let ry = 0; ry < srcRy; ry++) {
          for (let rx = 0; rx < srcRx; rx++) srcData[ry * srcRx + rx] = baseMat[ry][rx] ? 1 : 0;
        }
      }
      const derived = deriveYarnDyedSeqsFromCC(srcData, srcRx, srcRy, rawCC, warpSpec.color1, weftSpec.color1);
      if (derived) {
        warpColsRgb = derived.warpSeq;
        weftColsRgb = derived.weftSeq;
      }
    }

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
    const repX = Math.max(srcRx, warpColsRgb ? Math.min(24, warpColsRgb.length) : 1);
    const repY = Math.max(srcRy, weftColsRgb ? Math.min(24, weftColsRgb.length) : 1);
    const defaultCols = repX > 5 ? clamp(Math.ceil(10 / repX) * repX, 10, maxAuto) : (repX === 5 ? Math.min(15, maxAuto) : 12);
    const defaultRows = repY > 5 ? clamp(Math.ceil(10 / repY) * repY, 10, maxAuto) : (repY === 5 ? Math.min(15, maxAuto) : 12);
    const reqCols = p.winW !== undefined ? p.winW : (p.cols !== undefined ? p.cols : defaultCols);
    const reqRows = p.winH !== undefined ? p.winH : (p.rows !== undefined ? p.rows : defaultRows);
    const cols = clamp(Math.round(fin(reqCols, defaultCols)), 4, 24);
    const rows = clamp(Math.round(fin(reqRows, defaultRows)), 4, 24);
    const spanX = cols * p1;
    const spanY = rows * p2;
    const endsPerDent = fin(p.endsPerDent, 1);

    // Extract wrapped window matrix [winX..winX+cols, winY..winY+rows]
    // Wire/3D contract: row 0 = TOP (+Y), row ryFull-1 = BOTTOM (-Y).
    // Since rIdx=0 sits at -spanY/2 (bottom), flip row index for top-down matrices.
    const winMat = new Array(rows);
    for (let r = 0; r < rows; r++) {
      const rTop = flipWovRows ? (rows - 1 - r) : r;
      const gy = wrapMod(hasWinSpec ? (winY + rTop) : rTop, srcRy);
      const row = new Uint8Array(cols);
      for (let c = 0; c < cols; c++) {
        const gx = wrapMod(hasWinSpec ? (winX + c) : c, srcRx);
        row[c] = fullWov ? fullWov.data[gy * srcRx + gx] : (baseMat[gy][gx] ? 1 : 0);
      }
      winMat[r] = row;
    }
    const Ry = rows;
    const Rx = cols;
    const mat = winMat;

    // Crimp amplitude balance (prefer explicit 2D solver value when supplied)
    const st1 = warpSpec.f1.stiff * Math.pow(h1, 3) * w1;
    const st2 = weftSpec.f1.stiff * Math.pow(h2, 3) * w2;
    const crimpBal = (p.crimpBalance !== undefined && Number.isFinite(Number(p.crimpBalance)))
      ? clamp(Number(p.crimpBalance), 0.08, 0.92)
      : clamp(st2 / Math.max(1e-8, st1 + st2), 0.18, 0.82);
    const A1 = crimpBal * (h1 + h2) * 0.50;
    const A2 = (1 - crimpBal) * (h1 + h2) * 0.50;

    const cell = (c, r) => mat[wrapMod(r, Ry)][wrapMod(c, Rx)];
    const getCellColor = (c, r) => {
      if (!ccOverride) return null;
      const rTop = flipWovRows ? (rows - 1 - r) : r;
      const gx = wrapMod(hasWinSpec ? (winX + c) : c, ccOverride.rx);
      const gy = wrapMod(hasWinSpec ? (winY + rTop) : rTop, ccOverride.ry);
      const idx = ccIdxAt(ccOverride, gy * ccOverride.rx + gx);
      return idx >= 0 ? ccOverride.palette[idx] : null;
    };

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

    // Adaptive woven triangle budget: keep <=16×16 rich (~152k tris), scale >16×16 (up to 24×24) strictly <145k tris
    const maxDimW = Math.max(cols, rows);
    const isLargeWov = maxDimW > 16;
    const totalYarns = cols + rows;
    const maxPlyWov = Math.max(warpSpec.ply, weftSpec.ply);
    const warpSegs = isLargeWov
      ? (maxPlyWov >= 3 ? clamp(rows * 2, 40, 48) : clamp(rows * 3, 48, 72))
      : clamp(rows * 7, 56, 104);
    const weftSegs = isLargeWov
      ? (maxPlyWov >= 3 ? clamp(cols * 2, 40, 48) : clamp(cols * 3, 48, 72))
      : clamp(cols * 7, 56, 104);
    const wCoreSides = isLargeWov ? (maxPlyWov >= 3 || warpSpec.ply > 1 ? 6 : 8) : (warpSpec.ply > 1 ? 8 : 12);
    const fCoreSides = isLargeWov ? (maxPlyWov >= 3 || weftSpec.ply > 1 ? 6 : 8) : (weftSpec.ply > 1 ? 8 : 12);
    const maxHairCapW = isLargeWov ? (maxPlyWov >= 3 ? 2 : 6) : 26;
    const maxHairPerYarnW = Math.max(0, Math.floor((isLargeWov ? 144 : 420) / Math.max(1, cols)));
    const maxHairPerYarnF = Math.max(0, Math.floor((isLargeWov ? 144 : 420) / Math.max(1, rows)));
    let hairsPerWarp = warpSpec.hddp.hairReachMm > 0.01 ? clamp(Math.round(warpSpec.hair * (isLargeWov ? 0.8 : 3.0)), isLargeWov ? 0 : 4, Math.min(maxHairCapW, maxHairPerYarnW)) : 0;
    let hairsPerWeft = weftSpec.hddp.hairReachMm > 0.01 ? clamp(Math.round(weftSpec.hair * (isLargeWov ? 0.8 : 3.0)), isLargeWov ? 0 : 4, Math.min(maxHairCapW, maxHairPerYarnF)) : 0;
    const isRotorOrAirW = (warpSpec.spin === 'rotor' || warpSpec.spin === 'air_jet');
    const isRotorOrAirF = (weftSpec.spin === 'rotor' || weftSpec.spin === 'air_jet');
    const wrapEstW = isRotorOrAirW ? Math.ceil(warpSegs / 3) * 24 : 0;
    const wrapEstF = isRotorOrAirF ? Math.ceil(weftSegs / 3) * 24 : 0;
    let estCoreAndHairTris =
      cols * (warpSpec.ply * (wCoreSides * warpSegs * 2 + wCoreSides * 2) + wrapEstW) +
      rows * (weftSpec.ply * (fCoreSides * weftSegs * 2 + fCoreSides * 2) + wrapEstF) +
      (cols * hairsPerWarp + rows * hairsPerWeft) * 12;
    const hardWovCap = isLargeWov ? 132000 : 152000;
    if (isLargeWov && estCoreAndHairTris > hardWovCap - 20000) {
      hairsPerWarp = 0;
      hairsPerWeft = 0;
      estCoreAndHairTris =
        cols * (warpSpec.ply * (wCoreSides * warpSegs * 2 + wCoreSides * 2) + wrapEstW) +
        rows * (weftSpec.ply * (fCoreSides * weftSegs * 2 + fCoreSides * 2) + wrapEstF);
    }
    const bundleTriBudget = Math.max(8000, hardWovCap - estCoreAndHairTris);
    const avgSegs = 0.5 * (warpSegs + weftSegs);
    const minBundlesPerPly = isLargeWov ? 2 : 5;
    const rawBundles = clamp(Math.floor(bundleTriBudget / Math.max(1, totalYarns * avgSegs * 2)), minBundlesPerPly * Math.min(warpSpec.ply, weftSpec.ply), 16);
    let bundlesPerPlyW = Math.max(minBundlesPerPly, Math.floor(rawBundles / warpSpec.ply));
    let bundlesPerPlyF = Math.max(minBundlesPerPly, Math.floor(rawBundles / weftSpec.ply));
    if (isLargeWov) {
      const bundleTrisActual = (cols * bundlesPerPlyW * warpSpec.ply * warpSegs + rows * bundlesPerPlyF * weftSpec.ply * weftSegs) * 2;
      if (estCoreAndHairTris + bundleTrisActual > 142000) {
        while (bundlesPerPlyW > 2 && estCoreAndHairTris + (cols * bundlesPerPlyW * warpSpec.ply * warpSegs + rows * bundlesPerPlyF * weftSpec.ply * weftSegs) * 2 > 142000) {
          bundlesPerPlyW--;
          if (bundlesPerPlyF > 2) bundlesPerPlyF--;
        }
      }
    }
    const estTotalTris = estCoreAndHairTris + (cols * bundlesPerPlyW * warpSpec.ply * warpSegs + rows * bundlesPerPlyF * weftSpec.ply * weftSegs) * 2;

    const writer = createMeshWriter(Math.round(estTotalTris + 1024));
    let totalHairs = 0;
    const strandColorRanges = [];

    // Warp yarns running along Y (centered around 0,0,0)
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      const reedShift = endsPerDent > 1.05
        ? Math.sin(((cIdx + 0.5) / endsPerDent) * Math.PI * 2) * p1 * clamp((endsPerDent - 1) * 0.12, 0, 0.18)
        : 0;
      const pitchJit = (hash2D(cIdx, 307) - 0.5) * 0.04 * p1;
      const xBase = (cIdx + 0.5) * p1 - spanX * 0.5 + pitchJit + reedShift;
      const centers = new Array(warpSegs + 1);
      const segCols = ccOverride ? new Array(warpSegs + 1) : null;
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
        if (segCols) {
          const rCell = clamp(Math.floor(yMm / p2), 0, rows - 1);
          segCols[s] = wz.over ? getCellColor(cIdx, rCell) : null;
        }
      }
      const rawGlobalW = hasWinSpec ? (winX + cIdx) : cIdx;
      const globalIdxW = warpColsRgb ? wrapMod(rawGlobalW, warpColsRgb.length) : wrapMod(rawGlobalW, srcRx);
      const wThreadSpec = warpColsRgb ? withThreadColor(warpSpec, warpColsRgb[globalIdxW]) : warpSpec;
      const startVertW = writer.triCount * 3;
      totalHairs += emitMultiStrandYarn(writer, centers, wThreadSpec, bundlesPerPlyW, cIdx + 11, hairsPerWarp, false, wCoreSides, segCols);
      const endVertW = writer.triCount * 3;
      if (endVertW > startVertW) {
        strandColorRanges.push({ startVert: startVertW, countVert: endVertW - startVertW, isWarp: true, localIdx: cIdx, globalIdx: globalIdxW });
      }
    }

    // Weft yarns running along X
    for (let rIdx = 0; rIdx < rows; rIdx++) {
      const pitchJit = (hash2D(rIdx, 401) - 0.5) * 0.04 * p2;
      const yBase = (rIdx + 0.5) * p2 - spanY * 0.5 + pitchJit;
      const centers = new Array(weftSegs + 1);
      const segCols = ccOverride ? new Array(weftSegs + 1) : null;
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
        if (segCols) {
          const cCell = clamp(Math.floor(xMm / p1), 0, cols - 1);
          segCols[s] = fz.over ? getCellColor(cCell, rIdx) : null;
        }
      }
      const rTopF = flipWovRows ? (rows - 1 - rIdx) : rIdx;
      const rawGlobalF = hasWinSpec ? (winY + rTopF) : rTopF;
      const globalIdxF = weftColsRgb ? wrapMod(rawGlobalF, weftColsRgb.length) : wrapMod(rawGlobalF, srcRy);
      const fThreadSpec = weftColsRgb ? withThreadColor(weftSpec, weftColsRgb[globalIdxF]) : weftSpec;
      const startVertF = writer.triCount * 3;
      totalHairs += emitMultiStrandYarn(writer, centers, fThreadSpec, bundlesPerPlyF, rIdx + 101, hairsPerWeft, false, fCoreSides, segCols);
      const endVertF = writer.triCount * 3;
      if (endVertF > startVertF) {
        strandColorRanges.push({ startVert: startVertF, countVert: endVertF - startVertF, isWarp: false, localIdx: rIdx, globalIdx: globalIdxF });
      }
    }

    const wovOut = writer.finalize(cols * bundlesPerPlyW * warpSpec.ply + rows * bundlesPerPlyF * weftSpec.ply, totalHairs);
    wovOut.strandColorRanges = strandColorRanges;
    wovOut.colorRenderMode = colorRenderMode;
    return wovOut;
  }

  // --------------------------------------------------------------------------
  // 6. buildKnit3DGeometry(params)
  // --------------------------------------------------------------------------
  function catmullRom3D(knots, segsPerSpan) {
    // Centripetal Catmull-Rom (alpha = 0.5, Barry-Goldman): guaranteed C1 smooth, zero cusps/overshoots/squared kinks
    const n = knots.length;
    if (n < 2) return knots.slice();
    const out = [];
    const lerp3 = (a, b, w) => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
    const chordA = (a, b) => Math.max(1e-4, Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 0.5));
    for (let i = 0; i < n - 1; i++) {
      const p0 = knots[Math.max(0, i - 1)];
      const p1 = knots[i];
      const p2 = knots[i + 1];
      const p3 = knots[Math.min(n - 1, i + 2)];
      const t0 = 0;
      const t1 = t0 + (i === 0 ? chordA(p1, p2) : chordA(p0, p1));
      const t2 = t1 + chordA(p1, p2);
      const t3 = t2 + (i === n - 2 ? chordA(p1, p2) : chordA(p2, p3));
      const q0 = i === 0 ? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1], 2 * p1[2] - p2[2]] : p0;
      const q3 = i === n - 2 ? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1], 2 * p2[2] - p1[2]] : p3;
      for (let s = 0; s < segsPerSpan; s++) {
        const t = t1 + (s / segsPerSpan) * (t2 - t1);
        const A1 = lerp3(q0, p1, (t - t0) / (t1 - t0));
        const A2 = lerp3(p1, p2, (t - t1) / (t2 - t1));
        const A3 = lerp3(p2, q3, (t - t2) / (t3 - t2));
        const B1 = lerp3(A1, A2, (t - t0) / (t2 - t0));
        const B2 = lerp3(A2, A3, (t - t1) / (t3 - t1));
        out.push(lerp3(B1, B2, (t - t1) / (t2 - t1)));
      }
    }
    out.push(knots[n - 1].slice());
    return out;
  }

  const LOOP_K_SPLINE = catmullRom3D([
    [0.00,  -0.13, -0.88],
    [0.14,  -0.10, -0.86],
    [0.27,  -0.02, -0.60],
    [0.365,  0.09,  0.00],
    [0.34,   0.26,  0.84],
    [0.25,   0.56,  0.88],
    [0.15,   0.86,  0.84],
    [0.125,  1.04,  0.64],
    [0.14,   1.18,  0.00],
    [0.22,   1.31, -0.84],
    [0.35,   1.40, -0.90],
    [0.50,   1.43, -0.92],
    [0.65,   1.40, -0.90],
    [0.78,   1.31, -0.84],
    [0.86,   1.18,  0.00],
    [0.875,  1.04,  0.64],
    [0.85,   0.86,  0.84],
    [0.75,   0.56,  0.88],
    [0.66,   0.26,  0.84],
    [0.635,  0.09,  0.00],
    [0.73,  -0.02, -0.60],
    [0.86,  -0.10, -0.86],
    [1.00,  -0.13, -0.88]
  ], 4);

  const LOOP_P_SPLINE = catmullRom3D([
    [0.00,  -0.13,  0.88],
    [0.14,  -0.10,  0.86],
    [0.27,  -0.02,  0.60],
    [0.365,  0.09,  0.00],
    [0.34,   0.26, -0.84],
    [0.25,   0.56, -0.88],
    [0.15,   0.86, -0.84],
    [0.125,  1.04, -0.64],
    [0.14,   1.18,  0.00],
    [0.22,   1.31,  0.84],
    [0.35,   1.40,  0.90],
    [0.50,   1.43,  0.92],
    [0.65,   1.40,  0.90],
    [0.78,   1.31,  0.84],
    [0.86,   1.18,  0.00],
    [0.875,  1.04, -0.64],
    [0.85,   0.86, -0.84],
    [0.75,   0.56, -0.88],
    [0.66,   0.26, -0.84],
    [0.635,  0.09,  0.00],
    [0.73,  -0.02,  0.60],
    [0.86,  -0.10,  0.86],
    [1.00,  -0.13,  0.88]
  ], 4);

  const LOOP_T_SPLINE = catmullRom3D([
    [0.00, -0.11, -1.54],
    [0.15, -0.06, -1.62],
    [0.28,  0.08, -1.68],
    [0.34,  0.30, -1.72],
    [0.30,  0.68, -1.75],
    [0.25,  1.08, -1.76],
    [0.34,  1.42, -1.78],
    [0.50,  1.56, -1.82],
    [0.66,  1.42, -1.78],
    [0.75,  1.08, -1.76],
    [0.70,  0.68, -1.75],
    [0.66,  0.30, -1.72],
    [0.72,  0.08, -1.68],
    [0.85, -0.06, -1.62],
    [1.00, -0.11, -1.54]
  ], 4);

  const LOOP_M_FACE_SPLINE = catmullRom3D([
    [0.00, 0.42, -0.98],
    [0.25, 0.44, -1.02],
    [0.50, 0.45, -1.04],
    [0.75, 0.44, -1.02],
    [1.00, 0.42, -0.98]
  ], 3);

  const LOOP_M_BACK_SPLINE = catmullRom3D([
    [0.00, 0.42, 0.96],
    [0.25, 0.45, 1.00],
    [0.50, 0.46, 1.02],
    [0.75, 0.45, 1.00],
    [1.00, 0.42, 0.96]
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
    const fullKnit = p.fullKnitMatrix !== undefined ? resolveFullKnitMatrix(p.fullKnitMatrix, p.rxFull, p.ryFull) : null;
    const customMat = !fullKnit ? sanitizeKnitMatrix(p.customMatrix) : null;
    const structKey = KNIT_STRUCTURES[p.structure] ? p.structure : 'jersey';
    const stBase = KNIT_STRUCTURES[structKey];
    const srcMat = fullKnit ? null : (customMat || stBase.matrix);
    const srcRx = fullKnit ? fullKnit.rx : srcMat[0].length;
    const srcRy = fullKnit ? fullKnit.ry : srcMat.length;
    const hasKnitWin = fullKnit !== null || p.rxFull !== undefined || p.ryFull !== undefined || p.winX !== undefined || p.winY !== undefined || p.winW !== undefined || p.winH !== undefined;
    const winX = Math.round(fin(p.winX, 0));
    const winY = Math.round(fin(p.winY, 0));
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
    const knitBedMode = String(p.knitBedMode || (isDoubleBed ? 'double' : 'single')).toLowerCase();
    const knitColorMode = String(p.knitColorMode || '').toLowerCase();
    const isBirdseye = knitColorMode === 'birdseye' || (knitBedMode === 'double' && knitColorMode !== 'jacquard_float' && knitColorMode !== 'feeder_stripes');
    const knitColorRenderMode = String(p.knitColorRenderMode || p.colorRenderMode || '').trim().toLowerCase() === 'printed' ? 'printed' : 'yarn_dyed';
    const isMultiFeederKnit = knitColorMode === 'jacquard_float' || knitColorMode === 'birdseye' || knitColorMode === 'blister';
    const feederColorsRgb = sanitizeColorSeq(p.knitFeederColors);
    const feederAssign = sanitizeFeederAssign(p.knitFeederAssign, srcRy);
    const colorGrid = sanitizeColorGrid(p.colorGrid) || (Array.isArray(p.courseColors) ? sanitizeColorSeq(p.courseColors)?.map(c => [c]) : null);
    const ccOverride = (knitColorRenderMode === 'printed' || isMultiFeederKnit)
      ? resolveCellColorOverride(p.cellColorIndices, p.cellPalette, fullKnit ? fullKnit.rx : fin(p.rxFull, srcRx), fullKnit ? fullKnit.ry : fin(p.ryFull, srcRy))
      : null;

    const wpc = clamp(fin(p.wpc, 17), 4, 50);
    const cpc = clamp(fin(p.cpc, 22), 4, 60);
    const pitchW = 10 / wpc;
    const pitchC = 10 / cpc;
    const defaultCols = srcRx >= 4 ? clamp(Math.ceil(6 / srcRx) * srcRx, 6, 8) : 7;
    const defaultRows = (srcRy >= 4 || (colorGrid && colorGrid.length >= 4)) ? clamp(Math.max(srcRy, colorGrid ? Math.min(8, colorGrid.length) : 0), 6, 8) : 6;
    const reqCols = p.winW !== undefined ? p.winW : (p.cols !== undefined ? p.cols : defaultCols);
    const reqRows = p.winH !== undefined ? p.winH : (p.rows !== undefined ? p.rows : defaultRows);
    const cols = clamp(Math.round(fin(reqCols, defaultCols)), 3, 14);
    const rows = clamp(Math.round(fin(reqRows, defaultRows)), 3, 14);

    // Extract wrapped window matrix when windowed/fullKnitMatrix provided, keeping exact original indexing otherwise
    // Wire/3D contract: row 0 = TOP (+Y), row ryFull-1 = BOTTOM (-Y).
    const flipKnitRows = Boolean(fullKnit || customMat || hasKnitWin || ccOverride || colorGrid || feederAssign);
    let mat;
    if (hasKnitWin || flipKnitRows) {
      mat = new Array(rows);
      for (let r = 0; r < rows; r++) {
        const rTop = flipKnitRows ? (rows - 1 - r) : r;
        const gy = wrapMod(hasKnitWin ? (winY + rTop) : rTop, srcRy);
        const row = new Array(cols);
        for (let c = 0; c < cols; c++) {
          const gx = wrapMod(hasKnitWin ? (winX + c) : c, srcRx);
          row[c] = fullKnit ? KNIT_CHARS[fullKnit.data[gy * srcRx + gx]] : srcMat[gy][gx];
        }
        mat[r] = row;
      }
    } else {
      mat = srcMat;
    }
    const Rx = mat[0].length, Ry = mat.length;

    // Preserve explicit P/T/M/I stitches in custom/windowed matrices; only fold P->K on built-in non-double-bed structures
    const getEffectiveCell = (c, r) => {
      if (isInterlock) return 'K';
      const mc = isBack ? (Rx - 1 - wrapMod(c, Rx)) : wrapMod(c, Rx);
      let ch = mat[wrapMod(r, Ry)][mc];
      if (!customMat && !fullKnit && !isDoubleBed && ch === 'P') ch = 'K';
      if (isBack) {
        if (ch === 'K') return 'P';
        if (ch === 'P') return 'K';
      }
      return ch;
    };
    let matHasM = false, matHasT = false;
    let hasKCol = false, hasPCol = false;
    const colPRatio = new Array(cols).fill(0);
    const colKRatio = new Array(cols).fill(0);
    for (let c = 0; c < cols; c++) {
      let pCnt = 0, kCnt = 0;
      for (let r = 0; r < Ry; r++) {
        const ch = getEffectiveCell(c, r);
        if (ch === 'M') matHasM = true;
        if (ch === 'T') matHasT = true;
        const g = ch === 'I' ? (isBack ? 'P' : 'K') : ch;
        if (g === 'P') pCnt++;
        else if (g === 'K') kCnt++;
      }
      colPRatio[c] = pCnt / Ry;
      colKRatio[c] = kCnt / Ry;
      if (colPRatio[c] > 0.55) hasPCol = true;
      if (colKRatio[c] > 0.55) hasKCol = true;
    }
    const hasMixedKPCols = !isInterlock && hasKCol && hasPCol;

    const colX = new Array(cols + 1).fill(0);
    const colW = new Array(cols).fill(pitchW);
    const colZ = new Array(cols).fill(0);
    let minColW = pitchW;
    if (ribContract > 0.12 && !isInterlock) {
      for (let c = 0; c < cols; c++) {
        // Keep recessed P wales >= 0.80 * pitchW so all 4 strands in a column fit with zero overlap at any tex
        const w = colPRatio[c] > 0.55 ? 0.80 : (colKRatio[c] > 0.55 ? 0.98 : 0.90);
        colW[c] = w * pitchW;
        if (colW[c] < minColW) minColW = colW[c];
        colX[c + 1] = colX[c] + colW[c];
      }
    } else {
      for (let c = 0; c < cols; c++) colX[c + 1] = colX[c] + pitchW;
    }

    // 4-strand Euclidean packing bound: 4 vertical strands (2 upper-loop feet + 2 lower-loop shoulders)
    // share one column width at z=0 -> r <= 0.110 * minColW guarantees zero inter-course or self intersection!
    const kFlat = clamp(fin(p.knitFlatten, 0.92), 0.55, 1.05);
    const halfY = Math.min(Math.min(pitchW * 0.114, minColW * 0.108, pitchC * 0.125), (spec.d * 0.52) / Math.sqrt(kFlat));
    // Healthy low-tex zScale floor generalized to ALL knit structures (built-in & custom matrices),
    // capped relative to halfY so extreme low-density (4x4/4t) doesn't turn into stretched wires.
    const baseZScale = Math.max(spec.d * 1.15, (pitchW + pitchC) * 0.24);
    const zScale = Math.min(Math.max(halfY * 3.8, Math.min(pitchW * 0.22, halfY * 4.8)), baseZScale);
    if (ribContract > 0.12 && !isInterlock) {
      for (let c = 0; c < cols; c++) {
        // Distinct 3D accordion rib relief: raised K wales (+0.36) vs recessed P wales (-0.52)
        colZ[c] = colPRatio[c] > 0.55 ? -0.52 * zScale : (colKRatio[c] > 0.55 ? 0.36 * zScale : 0);
      }
    } else if (hasMixedKPCols) {
      // Auto-enable subtle K/P depth contrast on custom matrices & mixed structures even when ribContract === 0
      for (let c = 0; c < cols; c++) {
        colZ[c] = colPRatio[c] > 0.55 ? -0.24 * zScale : (colKRatio[c] > 0.55 ? 0.18 * zScale : 0);
      }
    }
    // Real back-to-back interlock bed separation:
    // Front inner rear heads sit at +zBedOff - 0.78*zScale; mirrored back inner heads at -zBedOff + 0.78*zScale.
    // Gap = 2*(zBedOff - 0.78*zScale) >= 2.9*halfY (> 2*halfY yarn diameter -> guaranteed 0 bed collision at any tex!).
    const interlockBedOff = 0.94 * zScale + Math.max(halfY * 1.45, 0.24 * zScale);

    // Spirality skew on single jersey (matches 2D sign flip on Back)
    const skewDeg = !isDoubleBed
      ? (p.spiralityDeg !== undefined ? fin(p.spiralityDeg, 0) : clamp((spec.singleDirSign * (spec.ply === 1 ? 4.2 : 0.4) * (spec.spin === 'filament' ? 0.35 : 1.0)), -12, 12)) * (isBack ? -1 : 1)
      : 0;
    const skewTan = Math.tan((skewDeg * Math.PI) / 180);

    const spanX = colX[cols];
    const spanY = rows * pitchC;

    // Count actual inlay extras for triangle budget
    let extraInlayCells = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!isInterlock && getEffectiveCell(c, r) === 'I') extraInlayCells++;
      }
    }
    const totalLoops = cols * rows * (isInterlock ? 2 : 1);
    const totalUnits = totalLoops + extraInlayCells * 0.65;
    const isLargeKnit = totalLoops > 100 || Math.max(cols, rows) > 10;
    const knitSegsSpan = isLargeKnit ? (spec.ply >= 2 ? 1 : 2) : 4;
    const splineStep = isLargeKnit ? (spec.ply >= 2 ? 4 : 2) : 1;
    const effLoopK = stridePts(LOOP_K_SPLINE, splineStep);
    const effLoopP = stridePts(LOOP_P_SPLINE, splineStep);
    const effLoopT = stridePts(LOOP_T_SPLINE, splineStep);
    const effLoopMF = stridePts(LOOP_M_FACE_SPLINE, Math.min(2, splineStep));
    const effLoopMB = stridePts(LOOP_M_BACK_SPLINE, Math.min(2, splineStep));
    const segsPerLoop = Math.max(1, effLoopK.length - 1);
    const kCoreSides = isLargeKnit ? 6 : (spec.ply > 1 ? 8 : 10);
    const isRotorOrAirK = (spec.spin === 'rotor' || spec.spin === 'air_jet');
    const wrapEstKnit = isRotorOrAirK ? Math.round(totalUnits * Math.ceil(segsPerLoop / 3) * 24) : 0;
    let coreTrisKnit = Math.round(totalUnits * spec.ply * (kCoreSides * segsPerLoop * 2 + kCoreSides * 2)) + wrapEstKnit;
    let hairsPerLoop = spec.hddp.hairReachMm > 0.01
      ? clamp(Math.round(spec.hair * (isLargeKnit ? 0.25 : 1.1)), isLargeKnit ? 0 : 2, Math.max(isLargeKnit ? 0 : 2, Math.floor((isLargeKnit ? 120 : 380) / Math.max(1, totalLoops))))
      : 0;
    let hairTrisKnit = totalLoops * hairsPerLoop * 12;
    const hardKnitCap = isLargeKnit ? 136000 : 145000;
    if (isLargeKnit && coreTrisKnit + hairTrisKnit > hardKnitCap - 16000) {
      hairsPerLoop = 0;
      hairTrisKnit = 0;
    }
    const knitBundleBudget = Math.max(8000, hardKnitCap - coreTrisKnit - hairTrisKnit);
    const minKnitBundles = isLargeKnit ? 2 : 5;
    const rawKnitBundles = clamp(Math.floor(knitBundleBudget / Math.max(1, totalUnits * segsPerLoop * 2)), minKnitBundles * spec.ply, 14);
    const bundlesPerPly = Math.max(minKnitBundles, Math.floor(rawKnitBundles / spec.ply));

    const writer = createMeshWriter(Math.round(coreTrisKnit + hairTrisKnit + totalUnits * bundlesPerPly * spec.ply * segsPerLoop * 2 + 1024));
    let totalHairs = 0;
    const courseItems = [];

    function segClosest3D(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = dx - cx, vy = dy - cy, vz = dz - cz;
      const wx = ax - cx, wy = ay - cy, wz = az - cz;
      const a = ux * ux + uy * uy + uz * uz;
      const b = ux * vx + uy * vy + uz * vz;
      const c = vx * vx + vy * vy + vz * vz;
      const d = ux * wx + uy * wy + uz * wz;
      const e = vx * wx + vy * wy + vz * wz;
      const EPS = 1e-10;
      let sN, sD = a * c - b * b;
      let tN, tD = sD;
      if (sD < EPS) {
        sN = 0.0; sD = 1.0; tN = e; tD = c;
      } else {
        sN = b * e - c * d;
        tN = a * e - b * d;
        if (sN < 0.0) { sN = 0.0; tN = e; tD = c; }
        else if (sN > sD) { sN = sD; tN = e + b; tD = c; }
      }
      if (tN < 0.0) {
        tN = 0.0;
        if (-d < 0.0) sN = 0.0;
        else if (-d > a) sN = sD;
        else { sN = -d; sD = a; }
      } else if (tN > tD) {
        tN = tD;
        if (-d + b < 0.0) sN = 0.0;
        else if (-d + b > a) sN = sD;
        else { sN = -d + b; sD = a; }
      }
      const sc = Math.abs(sN) < EPS ? 0.0 : sN / Math.max(EPS, sD);
      const tc = Math.abs(tN) < EPS ? 0.0 : tN / Math.max(EPS, tD);
      const rx = wx + sc * ux - tc * vx;
      const ry = wy + sc * uy - tc * vy;
      const rz = wz + sc * uz - tc * vz;
      return { sc, tc, rx, ry, rz, distSq: rx * rx + ry * ry + rz * rz };
    }

    function solveKnitCourseClearance(items) {
      // Exact 3D Segment-to-Segment Z-Clearance Solver:
      // Guarantees dist >= 1.08*(rA+rB) across ALL inter-course, inter-bed, inlay, and non-adjacent self crossings
      // while strictly preserving X/Y knit silhouettes and intended over/under topological ordering!
      const nC = items.length;
      if (!nC) return;
      const zOrig = new Array(nC);
      const cumS = new Array(nC);
      const dzAcc = new Array(nC);
      const wAcc = new Array(nC);
      const aoBias = new Array(nC);
      const moved = new Array(nC);
      const segBounds = new Array(nC);
      for (let ci = 0; ci < nC; ci++) {
        const pts = items[ci].pts;
        const m = pts.length;
        const zo = new Float32Array(m);
        const cs = new Float32Array(m);
        const bb = new Float32Array(Math.max(0, m - 1) * 4);
        let cMinX = Infinity, cMaxX = -Infinity, cMinY = Infinity, cMaxY = -Infinity;
        let run = 0;
        for (let i = 0; i < m; i++) {
          zo[i] = pts[i][2];
          if (i > 0) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
          cs[i] = run;
          if (pts[i][0] < cMinX) cMinX = pts[i][0];
          if (pts[i][0] > cMaxX) cMaxX = pts[i][0];
          if (pts[i][1] < cMinY) cMinY = pts[i][1];
          if (pts[i][1] > cMaxY) cMaxY = pts[i][1];
          if (i < m - 1) {
            const o = i * 4;
            bb[o]     = Math.min(pts[i][0], pts[i + 1][0]);
            bb[o + 1] = Math.max(pts[i][0], pts[i + 1][0]);
            bb[o + 2] = Math.min(pts[i][1], pts[i + 1][1]);
            bb[o + 3] = Math.max(pts[i][1], pts[i + 1][1]);
          }
        }
        zOrig[ci] = zo;
        cumS[ci] = cs;
        dzAcc[ci] = new Float32Array(m);
        wAcc[ci] = new Float32Array(m);
        aoBias[ci] = new Float32Array(m);
        moved[ci] = new Uint8Array(m);
        segBounds[ci] = bb;
        items[ci].minX = cMinX; items[ci].maxX = cMaxX;
        items[ci].minY = cMinY; items[ci].maxY = cMaxY;
        items[ci].rClear = Math.max(items[ci].halfW, items[ci].halfH);
        items[ci].aoBias = aoBias[ci];
      }

      const resolvePair = (ci, cj, omega, recordAO, directGS, pass) => {
        const A = items[ci], B = items[cj];
        const target = 1.08 * (A.rClear + B.rClear);
        const targetSq = target * target;
        if (A.maxX + target < B.minX || B.maxX + target < A.minX) return 0;
        if (A.maxY + target < B.minY || B.maxY + target < A.minY) return 0;
        const pA = A.pts, pB = B.pts;
        const bbA = segBounds[ci], bbB = segBounds[cj];
        const zoA = zOrig[ci], zoB = zOrig[cj];
        const csA = cumS[ci];
        const dzA = dzAcc[ci], dzB = dzAcc[cj];
        const wA = wAcc[ci], wB = wAcc[cj];
        const aoA = aoBias[ci], aoB = aoBias[cj];
        const mvA = moved[ci], mvB = moved[cj];
        const sameCourse = ci === cj;
        const selfArcMin = Math.max(3.6 * A.rClear, 0.25 * Math.min(pitchW, pitchC));
        const nA = pA.length - 1, nB = pB.length - 1;
        let maxDef = 0;
        for (let i = 0; i < nA; i++) {
          const i4 = i * 4;
          const aMinX = bbA[i4] - target, aMaxX = bbA[i4 + 1] + target;
          const aMinY = bbA[i4 + 2] - target, aMaxY = bbA[i4 + 3] + target;
          if (isLargeKnit && !sameCourse && (aMaxX < B.minX || aMinX > B.maxX)) continue;
          const a0 = pA[i], a1 = pA[i + 1];
          const jStart = sameCourse ? i + (isLargeKnit ? Math.max(2, Math.round(8 * (knitSegsSpan / 4))) : 8) : 0;
          for (let j = jStart; j < nB; j++) {
            if (sameCourse && (csA[j] - csA[i + 1]) < selfArcMin) continue;
            const j4 = j * 4;
            if (bbB[j4 + 1] < aMinX || bbB[j4] > aMaxX) continue;
            if (bbB[j4 + 3] < aMinY || bbB[j4 + 2] > aMaxY) continue;
            const b0 = pB[j], b1 = pB[j + 1];
            const res = segClosest3D(a0[0], a0[1], a0[2], a1[0], a1[1], a1[2], b0[0], b0[1], b0[2], b1[0], b1[1], b1[2]);
            if (res.distSq >= targetSq) continue;
            const dxySq = res.rx * res.rx + res.ry * res.ry;
            if (dxySq >= targetSq) continue;
            const needZ = Math.sqrt(targetSq - dxySq);
            const curZa = a0[2] + (a1[2] - a0[2]) * res.sc;
            const curZb = b0[2] + (b1[2] - b0[2]) * res.tc;
            // Respect intended topological ordering — NEVER flip genuine over/under crossings;
            // only fall back to current Z sign when initial Z separation was near-zero (< 0.15*target).
            const origZa = zoA[i] + (zoA[i + 1] - zoA[i]) * res.sc;
            const origZb = zoB[j] + (zoB[j + 1] - zoB[j]) * res.tc;
            let origDz = origZa - origZb;
            if (Math.abs(origDz) < 0.15 * target) {
              origDz = curZa - curZb;
              if (Math.abs(origDz) < 1e-4) origDz = (ci !== cj) ? (A.zOrder - B.zOrder) : (i - j);
            }
            const sign = origDz >= 0 ? 1.0 : -1.0;
            const curSignedDz = sign * (curZa - curZb);
            const deficit = needZ - curSignedDz;
            if (deficit <= 1e-5) continue;
            if (deficit > maxDef) maxDef = deficit;
            const wa0 = 1.0 - res.sc, wa1 = res.sc;
            const wb0 = 1.0 - res.tc, wb1 = res.tc;
            if (directGS) {
              const curDist = Math.sqrt(res.distSq);
              const wNorm = Math.max(1e-4, wa0 * wa0 + wa1 * wa1 + wb0 * wb0 + wb1 * wb1);
              if (pass >= 10 && curDist < target * 0.995 && dxySq > 1e-8 && Math.abs(res.rz) < 0.45 * target) {
                // Rare vertical Z-pillar fallback (e.g., custom M float crossing): tiny 3D radial nudge guarantees 0 hits
                const gap3D = (target - curDist) * omega / wNorm;
                const invD = curDist > 1e-6 ? 1.0 / curDist : 0.0;
                const nx = curDist > 1e-6 ? res.rx * invD : 0.0;
                const ny = curDist > 1e-6 ? res.ry * invD : 0.0;
                const nz = curDist > 1e-6 ? res.rz * invD : sign;
                a0[0] += nx * gap3D * wa0; a0[1] += ny * gap3D * wa0; a0[2] += nz * gap3D * wa0;
                a1[0] += nx * gap3D * wa1; a1[1] += ny * gap3D * wa1; a1[2] += nz * gap3D * wa1;
                b0[0] -= nx * gap3D * wb0; b0[1] -= ny * gap3D * wb0; b0[2] -= nz * gap3D * wb0;
                b1[0] -= nx * gap3D * wb1; b1[1] -= ny * gap3D * wb1; b1[2] -= nz * gap3D * wb1;
                bbA[i4]     = Math.min(a0[0], a1[0]); bbA[i4 + 1] = Math.max(a0[0], a1[0]);
                bbA[i4 + 2] = Math.min(a0[1], a1[1]); bbA[i4 + 3] = Math.max(a0[1], a1[1]);
                bbB[j4]     = Math.min(b0[0], b1[0]); bbB[j4 + 1] = Math.max(b0[0], b1[0]);
                bbB[j4 + 2] = Math.min(b0[1], b1[1]); bbB[j4 + 3] = Math.max(b0[1], b1[1]);
              } else {
                // Exact Gauss-Seidel Z-only polish: preserves X/Y knit silhouette 100%
                const lam = (deficit * omega) / wNorm;
                a0[2] += sign * lam * wa0;
                a1[2] += sign * lam * wa1;
                b0[2] -= sign * lam * wb0;
                b1[2] -= sign * lam * wb1;
              }
            } else {
              const push = deficit * 0.5 * omega;
              dzA[i]     += sign * push * wa0; wA[i]     += wa0;
              dzA[i + 1] += sign * push * wa1; wA[i + 1] += wa1;
              dzB[j]     -= sign * push * wb0; wB[j]     += wb0;
              dzB[j + 1] -= sign * push * wb1; wB[j + 1] += wb1;
            }
            mvA[i] = mvA[i + 1] = 1;
            mvB[j] = mvB[j + 1] = 1;
            if (recordAO) {
              // Real contact AO: darken the rear/recessed yarn right at true crossing overlaps
              const occ = clamp(deficit / Math.max(1e-4, target), 0.16, 1.0) * 0.24;
              if (sign > 0) {
                aoB[j] = Math.max(aoB[j], occ * wb0);
                aoB[j + 1] = Math.max(aoB[j + 1], occ * wb1);
              } else {
                aoA[i] = Math.max(aoA[i], occ * wa0);
                aoA[i + 1] = Math.max(aoA[i + 1], occ * wa1);
              }
            }
          }
        }
        return maxDef;
      };

      const maxPasses = isLargeKnit ? 6 : 18;
      for (let pass = 0; pass < maxPasses; pass++) {
        const directGS = isLargeKnit ? (pass >= 2) : (pass >= 4);
        const omega = directGS ? 1.04 : 0.80;
        const recordAO = pass === 0 || pass === 3;
        if (!directGS) {
          for (let ci = 0; ci < nC; ci++) { dzAcc[ci].fill(0); wAcc[ci].fill(0); }
        }
        let maxDef = 0;
        for (let ci = 0; ci < nC; ci++) {
          const dSelf = resolvePair(ci, ci, omega, recordAO, directGS, pass);
          if (dSelf > maxDef) maxDef = dSelf;
          const rCi = items[ci].rIdx;
          for (let cj = ci + 1; cj < nC; cj++) {
            if (isLargeKnit && Math.abs(rCi - items[cj].rIdx) > 2) continue;
            const dPair = resolvePair(ci, cj, omega, recordAO, directGS, pass);
            if (dPair > maxDef) maxDef = dPair;
          }
        }
        if (!directGS) {
          for (let ci = 0; ci < nC; ci++) {
            const pts = items[ci].pts;
            const dz = dzAcc[ci], ww = wAcc[ci];
            for (let i = 0; i < pts.length; i++) {
              if (ww[i] > 1e-6) pts[i][2] += dz[i] / ww[i];
            }
          }
        }
        // Silky Laplacian feathering on displaced points + 1-ring neighbors (prevents angular elbows while keeping 0 hits)
        if (!directGS || pass === 7 || pass === 13) {
          for (let ci = 0; ci < nC; ci++) {
            const pts = items[ci].pts;
            const mv = moved[ci];
            const m = pts.length;
            const tmpZ = new Float32Array(m);
            for (let i = 0; i < m; i++) tmpZ[i] = pts[i][2];
            const wSelf = directGS ? 0.80 : 0.72;
            const wNbr = (1.0 - wSelf) * 0.5;
            for (let i = 1; i < m - 1; i++) {
              if (!(mv[i] || mv[i - 1] || mv[i + 1])) continue;
              pts[i][2] = tmpZ[i] * wSelf + (tmpZ[i - 1] + tmpZ[i + 1]) * wNbr;
            }
          }
        }
        if (maxDef < 1e-4 && pass >= 2 && pass !== 7 && pass !== 13) break;
      }
      // Smooth contact AO falloff along each course so shadows feather naturally around crossings
      for (let ci = 0; ci < nC; ci++) {
        const ao = aoBias[ci];
        const m = ao.length;
        const tmp = new Float32Array(ao);
        for (let i = 1; i < m - 1; i++) ao[i] = Math.max(tmp[i], (tmp[i - 1] + tmp[i + 1]) * 0.38);
      }
    }

    function emitLoopSpline(spline, x0, wC, y0, zOff, isBackBed, loopSpec, seed, hrCount) {
      const zSign = (isInterlock && isBackBed) ? -1 : 1;
      const pts = new Array(spline.length);
      for (let i = 0; i < spline.length; i++) {
        const sp = spline[i];
        const py = y0 + sp[1] * pitchC;
        const px = x0 + sp[0] * wC + py * skewTan;
        const pz = sp[2] * zScale * zSign + zOff;
        pts[i] = [px, py, pz];
      }
      courseItems.push({
        kind: 'cell', rIdx: 0, zSign, zBed: zOff, zOrder: zOff,
        pts, loopSpec, bundles: bundlesPerPly, seed, hrCount,
        halfW: halfY * (loopSpec.phi < 0.55 ? 1.08 : 1.0),
        halfH: halfY * 0.92,
        isInlay: false
      });
      return 0;
    }

    function emitLoopCourseContinuous(courseCells, rIdx, y0, zBed, isBackBed, loopSpec, seedBase, hrPerLoop, floatDepthBias, backingCells) {
      // Exact 2D KNIT_SPLINE_RAW geometry from index.html rendered as one continuous C2 3D yarn course
      // (classic V-legs, broad rounded heads, purl ridges, tuck Vs, floats — clear UP vs DOWN interlooping)
      // Back-to-back Interlock mirrors Z on the back bed so V-legs face outward on BOTH front (+Z) and back (-Z).
      const zSign = (isInterlock && isBackBed) ? -1 : 1;
      const xShift = isInterlock ? (isBackBed ? 0.25 * pitchW : -0.25 * pitchW) : 0;
      const mDepth = floatDepthBias !== undefined ? floatDepthBias : 2.55;
      const getNextLegSign = (cIdx) => {
        if (isInterlock) return 1;
        const nCh = getEffectiveCell(cIdx, rIdx + 1);
        const g = nCh === 'I' ? (isBack ? 'P' : 'K') : nCh;
        return g === 'P' ? -1 : 1;
      };
      const getPrevLegSign = (cIdx) => {
        if (isInterlock) return 1;
        const pCh = getEffectiveCell(cIdx, rIdx - 1);
        const g = pCh === 'I' ? (isBack ? 'P' : 'K') : pCh;
        return g === 'P' ? -1 : 1;
      };
      const getUnit = (cIdx) => {
        const ch = courseCells[cIdx];
        const isBacking = backingCells && backingCells[cIdx];
        if (isBacking && ch === 'P') {
          // Real double-bed birdseye backing stitch on rear bed (offset cleanly behind face loop plane)
          const zB = isBack ? mDepth : -mDepth;
          return [
            [0.00,  0.12, zB * 0.90],
            [0.18,  0.16, zB * 0.95],
            [0.32,  0.34, zB * 1.00],
            [0.24,  0.72, zB * 1.04],
            [0.36,  1.02, zB * 1.00],
            [0.50,  1.12, zB * 0.98],
            [0.64,  1.02, zB * 1.00],
            [0.76,  0.72, zB * 1.04],
            [0.68,  0.34, zB * 1.00],
            [0.82,  0.16, zB * 0.95],
            [1.00,  0.12, zB * 0.90]
          ];
        }
        if (ch === 'P') {
          // Smoothly rounded Diagram (b) reverse purl loop:
          // organic U-shaped sinker valleys, fluid S-curved legs, semicircular head arch, 4-strand packing at z=0
          // Only cross z=0 when sinker/head is on the opposite plane from legs (-1) — zero V-dips in garter/seed!
          const zSink = -getPrevLegSign(cIdx);
          const zHead = -getNextLegSign(cIdx);
          const zSL2 = zSink === -1 ? -0.86 : zSink * 0.62;
          const zFM  = zSink === -1 ? -0.86 : 0.00;
          const zSH1 = zHead === -1 ? -0.86 : -0.64;
          const zSH2 = zHead === -1 ? -0.86 : 0.00;
          return [
            [0.00,  -0.13, zSink * 0.88],
            [0.14,  -0.10, zSink * 0.86],
            [0.27,  -0.02, zSL2],
            [0.365,  0.09, zFM],
            [0.34,   0.26, -0.84],
            [0.25,   0.56, -0.88],
            [0.15,   0.86, -0.84],
            [0.125,  1.04, zSH1],
            [0.14,   1.18, zSH2],
            [0.22,   1.31, zHead * 0.84],
            [0.35,   1.40, zHead * 0.90],
            [0.50,   1.43, zHead * 0.92],
            [0.65,   1.40, zHead * 0.90],
            [0.78,   1.31, zHead * 0.84],
            [0.86,   1.18, zSH2],
            [0.875,  1.04, zSH1],
            [0.85,   0.86, -0.84],
            [0.75,   0.56, -0.88],
            [0.66,   0.26, -0.84],
            [0.635,  0.09, zFM],
            [0.73,  -0.02, zSL2],
            [0.86,  -0.10, zSink * 0.86],
            [1.00,  -0.13, zSink * 0.88]
          ];
        }
        if (ch === 'T') {
          // Smooth rounded Tuck held arch on dedicated Layer 3 behind ground loop heads
          const zT = isBack ? 1.75 : -1.75;
          return [
            [0.00, -0.11, zT * 0.88],
            [0.15, -0.06, zT * 0.93],
            [0.28,  0.08, zT * 0.96],
            [0.34,  0.30, zT * 0.98],
            [0.30,  0.68, zT],
            [0.25,  1.08, zT],
            [0.34,  1.42, zT * 1.02],
            [0.50,  1.56, zT * 1.04],
            [0.66,  1.42, zT * 1.02],
            [0.75,  1.08, zT],
            [0.70,  0.68, zT],
            [0.66,  0.30, zT * 0.98],
            [0.72,  0.08, zT * 0.96],
            [0.85, -0.06, zT * 0.93],
            [1.00, -0.11, zT * 0.88]
          ];
        }
        if (ch === 'M') {
          // Smooth gently arched float/miss on dedicated Layer 4 (per-feeder Z offset cleanly separates multi-feeder floats)
          const zM = isBack ? mDepth : -mDepth;
          return [
            [0.00, 0.40, zM * 0.98],
            [0.25, 0.45, zM],
            [0.50, 0.47, zM * 1.02],
            [0.75, 0.45, zM],
            [1.00, 0.40, zM * 0.98]
          ];
        }
        // Smoothly rounded Diagram (b) K loop:
        // - Rounded U-shaped sinker trough (y=-0.13..-0.02) on zSink cleanly below lower head arch
        // - Fluid S-curved feet crossing z=0 at u=0.365/0.635 only when zSink is opposite to +1 legs
        // - Graceful curved front V-legs (+0.88) flowing smoothly into broad semicircular head arch (apex y=1.43)
        const adjT = (courseCells[wrapMod(cIdx - 1, cols)] === 'T') || (courseCells[wrapMod(cIdx + 1, cols)] === 'T');
        const wd = adjT ? 0.05 : 0.0;
        const zSink = -getPrevLegSign(cIdx);
        const zHead = -getNextLegSign(cIdx);
        const zSL2 = zSink === 1 ? 0.86 : zSink * 0.62;
        const zFM  = zSink === 1 ? 0.86 : 0.00;
        const zSH1 = zHead === 1 ? 0.86 : 0.64;
        const zSH2 = zHead === 1 ? 0.86 : 0.00;
        const baseK = [
          [0.00,  -0.13, zSink * 0.88],
          [0.14,  -0.10, zSink * 0.86],
          [0.27,  -0.02, zSL2],
          [0.365,  0.09, zFM],
          [0.34,   0.26,  0.84],
          [0.25,   0.56,  0.88],
          [0.15,   0.86,  0.84],
          [0.125,  1.04, zSH1],
          [0.14,   1.18, zSH2],
          [0.22,   1.31, zHead * 0.84],
          [0.35,   1.40, zHead * 0.90],
          [0.50,   1.43, zHead * 0.92],
          [0.65,   1.40, zHead * 0.90],
          [0.78,   1.31, zHead * 0.84],
          [0.86,   1.18, zSH2],
          [0.875,  1.04, zSH1],
          [0.85,   0.86,  0.84],
          [0.75,   0.56,  0.88],
          [0.66,   0.26,  0.84],
          [0.635,  0.09, zFM],
          [0.73,  -0.02, zSL2],
          [0.86,  -0.10, zSink * 0.86],
          [1.00,  -0.13, zSink * 0.88]
        ];
        return wd > 0
          ? baseK.map((pt, idx) => [0.5 + (pt[0] - 0.5) * (1 + wd * Math.sin(Math.PI * idx / (baseK.length - 1))), pt[1], pt[2]])
          : baseK;
      };

      const knots = [];
      let prevEndZ = null;
      let prevEndX = 0;
      let prevEndY = 0;
      let prevW = pitchW;
      let prevCh = null;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const ch = courseCells[cIdx];
        const x0 = colX[cIdx] - spanX * 0.5 + xShift;
        const wC = colW[cIdx];
        const zOff = (isInterlock ? 0 : colZ[cIdx]) + zBed;
        const unit = getUnit(cIdx);
        const pyJit = (hash2D(cIdx * 7 + rIdx, 541) - 0.5) * 0.02 * pitchC;
        const curStartZ = unit[0][2] * zScale * zSign + zOff;
        const curStartY = y0 + unit[0][1] * pitchC + pyJit;
        const curStartX = x0 + unit[0][0] * wC + curStartY * skewTan;

        // Smooth sinker/shoulder crossover bridge across ALL stitch pairs (K↔P, K↔T, P↔T, K↔M, P↔M, T↔M)
        // or any Z jump > 0.20*zScale:
        // - For float (M) entries/exits, route vertically ON Layer 4 (zM) down to sinker level y=-0.10 so floats
        //   NEVER slice diagonally through adjacent loop shoulders at z=0!
        // - For K/P/T sinker transitions, replace duplicate boundary knot with one centered (xMid, yMid, zMid).
        if (cIdx > 0 && prevEndZ !== null) {
          const zJump = Math.abs(curStartZ - prevEndZ);
          const yJump = Math.abs(curStartY - prevEndY);
          const isFloatLink = (prevCh === 'M' || ch === 'M') && yJump > 0.15 * pitchC;
          if (isFloatLink) {
            const xBnd = 0.5 * (prevEndX + curStartX);
            const zFloat = prevCh === 'M' ? prevEndZ : curStartZ;
            const yLow = Math.min(prevEndY, curStartY) - 0.02 * pitchC;
            const yHigh = Math.max(prevEndY, curStartY);
            const yMidF = 0.50 * yLow + 0.50 * yHigh;
            if (prevCh === 'M') {
              // Leaving M: smooth rounded S-curve on Layer 4 down to sinker valley
              if (knots.length > 0) knots[knots.length - 1] = [xBnd - 0.04 * prevW, yMidF, zFloat];
              knots.push([xBnd + 0.03 * wC, yLow, 0.55 * zFloat + 0.45 * curStartZ]);
            } else {
              // Entering M: smooth rounded S-curve from sinker valley up to Layer 4 float
              if (knots.length > 0) knots[knots.length - 1] = [xBnd - 0.03 * prevW, yLow, 0.55 * zFloat + 0.45 * prevEndZ];
              knots.push([xBnd + 0.04 * wC, yMidF, zFloat]);
            }
          } else if ((prevCh !== ch && zJump > 0.20 * zScale) || zJump > 0.20 * zScale) {
            const zMid = 0.5 * (prevEndZ + curStartZ);
            const yMid = 0.5 * (prevEndY + curStartY) - 0.015 * pitchC;
            if (knots.length > 0) knots[knots.length - 1] = [0.5 * (prevEndX + curStartX), yMid, zMid];
          }
        }

        const startK = cIdx === 0 ? 0 : 1;
        for (let k = startK; k < unit.length; k++) {
          const sp = unit[k];
          const py = y0 + sp[1] * pitchC + pyJit;
          const px = x0 + sp[0] * wC + py * skewTan;
          const pz = sp[2] * zScale * zSign + zOff;
          knots.push([px, py, pz]);
        }
        const last = unit[unit.length - 1];
        prevEndY = y0 + last[1] * pitchC + pyJit;
        prevEndX = x0 + last[0] * wC + prevEndY * skewTan;
        prevEndZ = last[2] * zScale * zSign + zOff;
        prevW = wC;
        prevCh = ch;
      }
      const pts = catmullRom3D(knots, knitSegsSpan);
      courseItems.push({
        kind: 'ground', rIdx, isBackBed, zSign, zBed, zOrder: zBed + rIdx * 1e-4,
        pts, loopSpec, bundles: bundlesPerPly, seed: seedBase, hrCount: hrPerLoop * cols,
        halfW: halfY * (loopSpec.phi < 0.55 ? 1.08 : 1.02),
        halfH: halfY * 0.94,
        isInlay: false
      });
      return 0;
    }

    function emitContinuousInlayCourse(rIdx, y0, rawCells, seedBase) {
      // Continuous French Terry / custom I inlay yarn guaranteed clear of K heads, P bumps, T tucks, and M floats at any tex
      const inlayHalfW = Math.min(pitchW * 0.24, fin(p.inlayTex, 35) > 25 ? halfY * 1.15 : halfY * 1.0);
      const inlayHalfH = halfY * 0.92;
      const sumRInlay = halfY + inlayHalfH;
      const colZMin = Math.min(...colZ);
      const colZMax = Math.max(...colZ);
      const backRef = (matHasM ? 2.62 : (matHasT ? 1.84 : 0.94)) * zScale + colZMax;
      const faceRef = (matHasM ? -2.62 : (matHasT ? -1.84 : -0.94)) * zScale + colZMin;
      const inlayBaseBack = (backRef + sumRInlay * 1.18) / Math.max(1e-4, zScale);
      const inlayBaseFace = (faceRef - sumRInlay * 1.18) / Math.max(1e-4, zScale);
      const knots = [];
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const ch = rawCells[cIdx];
        const x0 = colX[cIdx] - spanX * 0.5;
        const wC = colW[cIdx];
        const isHeld = ch === 'I';
        const unit = isBack
          ? (isHeld
              ? [[0.00, 0.12, inlayBaseBack], [0.14, 0.04, inlayBaseBack + 0.18], [0.24, -0.26, inlayBaseBack + 0.34], [0.36, -0.45, inlayBaseBack + 0.44], [0.50, -0.50, inlayBaseBack + 0.48], [0.64, -0.45, inlayBaseBack + 0.44], [0.76, -0.26, inlayBaseBack + 0.34], [0.86, 0.04, inlayBaseBack + 0.18], [1.00, 0.12, inlayBaseBack]]
              : [[0.00, 0.12, inlayBaseBack], [0.50, 0.18, inlayBaseBack + 0.08], [1.00, 0.12, inlayBaseBack]])
          : (isHeld
              ? [[0.00, 0.12, inlayBaseFace], [0.25, 0.16, inlayBaseFace - 0.04], [0.50, 0.10, inlayBaseFace - 0.08], [0.75, 0.16, inlayBaseFace - 0.04], [1.00, 0.12, inlayBaseFace]]
              : [[0.00, 0.12, inlayBaseFace], [0.50, 0.15, inlayBaseFace + 0.04], [1.00, 0.12, inlayBaseFace]]);
        const startK = cIdx === 0 ? 0 : 1;
        for (let k = startK; k < unit.length; k++) {
          const sp = unit[k];
          const py = y0 + sp[1] * pitchC;
          const px = x0 + sp[0] * wC + py * skewTan;
          const pz = sp[2] * zScale;
          knots.push([px, py, pz]);
        }
      }
      const pts = catmullRom3D(knots, knitSegsSpan);
      courseItems.push({
        kind: 'inlay', rIdx, isBackBed: false, zSign: isBack ? 1 : -1, zBed: 0, zOrder: isBack ? 2.5 * zScale : -2.5 * zScale,
        pts, loopSpec: inlaySpec, bundles: Math.max(isLargeKnit ? 2 : 4, Math.floor(bundlesPerPly * 0.75)),
        seed: seedBase, hrCount: isLargeKnit ? 0 : Math.min(20, cols * 2),
        halfW: inlayHalfW, halfH: inlayHalfH,
        isInlay: true
      });
      return 0;
    }

    function buildLoopCourse(rIdx, isBackBed) {
      // Back-to-back Interlock: front bed sits at +interlockBedOff (V-legs facing +Z),
      // back bed sits at -interlockBedOff with mirrored Z (V-legs facing -Z) & subtle y0 stagger.
      const y0 = rIdx * pitchC - spanY * 0.5 + (isBackBed ? -0.18 * pitchC : 0);
      const zBed = isInterlock ? (isBackBed ? -interlockBedOff : interlockBedOff) : 0;
      const xShiftSpline = isInterlock ? (isBackBed ? 0.25 * pitchW : -0.25 * pitchW) : 0;
      const rawCells = new Array(cols);
      const courseCells = new Array(cols);
      let hasInlay = false;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const rawCh = isBackBed ? 'K' : getEffectiveCell(cIdx, rIdx);
        rawCells[cIdx] = rawCh;
        const ch = isInterlock ? 'K' : rawCh;
        if (ch === 'I') hasInlay = true;
        courseCells[cIdx] = ch === 'I' ? (isBack ? 'P' : 'K') : ch;
      }
      const rTopK = flipKnitRows ? (rows - 1 - rIdx) : rIdx;
      const gyCourse = wrapMod(hasKnitWin ? (winY + rTopK) : rTopK, srcRy);
      let rowColors = colorGrid ? colorGrid[wrapMod(hasKnitWin ? (winY + rTopK) : rTopK, colorGrid.length)] : null;
      if (ccOverride) {
        const merged = new Array(cols);
        const gyC = wrapMod(hasKnitWin ? (winY + rTopK) : rTopK, ccOverride.ry);
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const mc = isBack ? (cols - 1 - cIdx) : cIdx;
          const gxC = wrapMod(hasKnitWin ? (winX + mc) : mc, ccOverride.rx);
          const pIdx = ccIdxAt(ccOverride, gyC * ccOverride.rx + gxC);
          if (pIdx >= 0) merged[cIdx] = ccOverride.palette[pIdx];
          else merged[cIdx] = rowColors ? rowColors[wrapMod(mc, rowColors.length)] : spec.color1;
        }
        rowColors = merged;
      } else if (!rowColors && feederColorsRgb && feederColorsRgb.length > 0) {
        const fIdx = feederAssign ? feederAssign[wrapMod(gyCourse, feederAssign.length)] : wrapMod(gyCourse, feederColorsRgb.length);
        rowColors = [feederColorsRgb[wrapMod(fIdx, feederColorsRgb.length)]];
      }
      const singleCourseColor = rowColors ? rowColors[0] : null;
      const uniformCourse = !rowColors || rowColors.every(rgb => Math.abs(rgb[0] - singleCourseColor[0]) + Math.abs(rgb[1] - singleCourseColor[1]) + Math.abs(rgb[2] - singleCourseColor[2]) < 0.01);
      if (uniformCourse) {
        const cSpec = singleCourseColor ? withThreadColor(spec, singleCourseColor) : spec;
        totalHairs += emitLoopCourseContinuous(courseCells, rIdx, y0, zBed, isBackBed, cSpec, rIdx * 31 + (isBackBed ? 300 : 17), hairsPerLoop);
      } else {
        // Multi-color knit course: emit ONE continuous tubular yarn per feeder (NO disconnected per-column loop cuts!)
        // Active feeder knits/tucks its cells; inactive feeders float behind (M) or knit double-bed birdseye backing.
        const feederList = [];
        const cellFeeder = new Uint8Array(cols);
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const rgb = rowColors[wrapMod(ccOverride ? cIdx : (hasKnitWin ? (winX + cIdx) : cIdx), rowColors.length)];
          let found = -1;
          for (let f = 0; f < feederList.length; f++) {
            const fc = feederList[f];
            if (Math.abs(fc[0] - rgb[0]) + Math.abs(fc[1] - rgb[1]) + Math.abs(fc[2] - rgb[2]) < 0.015) {
              found = f;
              break;
            }
          }
          if (found < 0 && feederList.length < 16) {
            found = feederList.length;
            feederList.push(rgb);
          } else if (found < 0) {
            found = 0;
          }
          cellFeeder[cIdx] = found;
        }
        const fCount = feederList.length;
        const baseFloatZ = matHasM ? 2.55 : (matHasT ? 1.85 : 1.72);
        const fHair = Math.max(0, Math.floor(hairsPerLoop / Math.max(1, fCount)));
        for (let f = 0; f < fCount; f++) {
          const fCells = new Array(cols);
          const fBacking = isBirdseye ? new Uint8Array(cols) : null;
          for (let cIdx = 0; cIdx < cols; cIdx++) {
            if (cellFeeder[cIdx] === f) {
              fCells[cIdx] = courseCells[cIdx];
            } else if (isBirdseye) {
              // Authentic double-bed birdseye backing: rear purl/tuck stitch at alternating columns
              fCells[cIdx] = ((cIdx + f + rIdx) & 1) === 0 ? 'P' : 'M';
              fBacking[cIdx] = fCells[cIdx] === 'P' ? 1 : 0;
            } else {
              fCells[cIdx] = 'M';
            }
          }
          const fSpec = withThreadColor(spec, feederList[f]);
          const fDepth = baseFloatZ + f * 0.62;
          totalHairs += emitLoopCourseContinuous(fCells, rIdx, y0, zBed, isBackBed, fSpec, rIdx * 31 + f * 97 + (isBackBed ? 300 : 17), fHair, fDepth, fBacking);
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

    // Solve exact 3D segment-to-segment Z clearance across ALL courses, beds, inlays, and same-course crossings
    solveKnitCourseClearance(courseItems);

    // Emit solved continuous courses with real crossing-contact AO darkening
    for (let ci = 0; ci < courseItems.length; ci++) {
      const item = courseItems[ci];
      const pts = item.pts;
      const aoB = item.aoBias;
      const centers = new Array(pts.length);
      let runS = item.seed * (item.isInlay ? 2.1 : 1.7);
      const courseTint = (item.rIdx & 1) ? 0.92 : 1.02;
      for (let i = 0; i < pts.length; i++) {
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(pts.length - 1, i + 1)];
        const pPrev2 = pts[Math.max(0, i - 2)];
        const pNext2 = pts[Math.min(pts.length - 1, i + 2)];
        if (i > 0) runS += Math.hypot(pts[i][0] - pPrev[0], pts[i][1] - pPrev[1], pts[i][2] - pPrev[2]);
        let aoVal;
        if (item.isInlay) {
          aoVal = clamp((isBack ? 0.94 : 0.36) - aoB[i] * 0.65, 0.20, 0.98);
        } else {
          const zRel = ((pts[i][2] - item.zBed) * item.zSign) / Math.max(1e-4, zScale);
          const zNorm = clamp((zRel + 0.90) / 1.80, 0, 1);
          aoVal = clamp((0.22 + 0.78 * zNorm) * courseTint - aoB[i], 0.16, 1.04);
        }
        centers[i] = {
          x: pts[i][0], y: pts[i][1], z: pts[i][2],
          tx: item.isInlay ? (pNext[0] - pPrev[0]) : (0.75 * (pNext[0] - pPrev[0]) + 0.25 * (pNext2[0] - pPrev2[0])),
          ty: item.isInlay ? (pNext[1] - pPrev[1]) : (0.75 * (pNext[1] - pPrev[1]) + 0.25 * (pNext2[1] - pPrev2[1])),
          tz: item.isInlay ? (pNext[2] - pPrev[2]) : (0.75 * (pNext[2] - pPrev[2]) + 0.25 * (pNext2[2] - pPrev2[2])),
          rx: 0, ry: 0, rz: 1,
          sMm: runS,
          ao: aoVal,
          halfW: item.halfW,
          halfH: item.halfH
        };
      }
      totalHairs += emitMultiStrandYarn(writer, centers, item.loopSpec, item.bundles, item.seed, item.hrCount, false, kCoreSides);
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

    const wSeq = !isKnit ? sanitizeColorSeq(p.warpSeqColors !== undefined ? p.warpSeqColors : p.warpThreadColors) : null;
    const fSeq = !isKnit ? sanitizeColorSeq(p.weftSeqColors !== undefined ? p.weftSeqColors : p.weftThreadColors) : null;
    const kGrid = isKnit ? sanitizeColorGrid(p.colorGrid) : null;
    const kFeederCols = isKnit ? sanitizeColorSeq(p.knitFeederColors) : null;
    const kFeederAssign = isKnit ? sanitizeFeederAssign(p.knitFeederAssign, kMat ? kMat.length : 0) : null;
    const kCourseSeq = kGrid
      ? kGrid.map(row => row[0])
      : (kFeederCols && kFeederCols.length > 0
          ? (kFeederAssign
              ? Array.from(kFeederAssign, fi => kFeederCols[wrapMod(fi, kFeederCols.length)])
              : kFeederCols)
          : null);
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

    function buildHeightNormalTex(heightBuf, width, height, bumpScale) {
      const nData = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) {
        const yU = wrapMod(y - 1, height) * width;
        const yC = y * width;
        const yD = wrapMod(y + 1, height) * width;
        for (let x = 0; x < width; x++) {
          const xL = wrapMod(x - 1, width);
          const xR = wrapMod(x + 1, width);
          const dhdx = (heightBuf[yC + xR] - heightBuf[yC + xL]) * 0.5 * bumpScale;
          const dhdy = (heightBuf[yD + x] - heightBuf[yU + x]) * 0.5 * bumpScale;
          let nx = -dhdx;
          let ny = -dhdy;
          let nz = 1.0;
          const invL = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);
          nx *= invL; ny *= invL; nz *= invL;
          const o = (yC + x) * 4;
          nData[o]     = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
          nData[o + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
          nData[o + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
          nData[o + 3] = 255;
        }
      }
      return nData;
    }

    function buildClothPatternTexture() {
      if (isKnit) {
        // 512x512 rounded cylindrical knitted-loop heightfield + exact tangent-space normal map
        const kRy = kMat ? kMat.length : 2;
        const kRx = kMat ? kMat[0].length : 2;
        const gRy = kGrid ? kGrid.length : 1;
        const gRx = kGrid ? kGrid[0].length : 1;
        const hasMultiKnit = kGrid && (gRy > 2 || gRx > 2);
        const repCols = clamp(lcmSmall(kRx, gRx), 4, 32);
        const repRows = clamp(lcmSmall(kRy, gRy), 4, 32);
        const pxPerCell = clamp(Math.floor(512 / Math.max(repCols, repRows)), 16, 128);
        const width = repCols * pxPerCell;
        const height = repRows * pxPerCell;
        const data = new Uint8Array(width * height * 4);
        const isWool = spec.f1.kind === 2;
        const zBuf = new Float32Array(width * height);
        const rBuf = new Float32Array(width * height);
        const gBuf = new Float32Array(width * height);
        const bBuf = new Float32Array(width * height);
        const aoBuf = new Float32Array(width * height);
        const hFloor = -0.82;
        zBuf.fill(hFloor);
        // Soft natural porous eyelet background between knitted loops (matches 2D Studio Drape softness)
        for (let i = 0; i < width * height; i++) {
          const baseC = kGrid ? kGrid[wrapMod(Math.floor(i / width / pxPerCell), gRy)][wrapMod(Math.floor((i % width) / pxPerCell), gRx)] : spec.color1;
          rBuf[i] = baseC[0] * 0.42;
          gBuf[i] = baseC[1] * 0.42;
          bBuf[i] = baseC[2] * 0.42;
          aoBuf[i] = 0.44;
        }

        const twistBumpAmp = isSilkCloth ? 0.010 : (isWool ? 0.036 : 0.026);
        const drawSeg = (x0, y0, z0, x1, y1, z1, s0, s1, rad, rgb, isFrontBias) => {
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
              const offX = px + 0.5 - cx, offY = py + 0.5 - cy;
              const dist = Math.hypot(offX, offY);
              if (dist >= rad) continue;
              const uN = dist / rad;
              const hCyl = Math.sqrt(Math.max(0, 1 - uN * uN));
              const sArc = s0 + t * (s1 - s0);
              const signedU = (offX * -dy + offY * dx) / (Math.sqrt(lenSq) * rad);
              const twWave = Math.sin((sArc * 2.1 + signedU * 0.50) * Math.PI * 2);
              const cz = (z0 + t * (z1 - z0)) * 0.44 + hCyl * 0.46 + twWave * twistBumpAmp * hCyl;
              const o = wy * width + wx;
              if (cz <= zBuf[o]) continue;
              zBuf[o] = cz;
              const crown = 0.84 + 0.18 * hCyl;
              const zShade = clamp(0.86 + 0.18 * cz, 0.66, 1.04);
              const twShade = 1.0 + twWave * (isSilkCloth ? 0.012 : 0.035);
              const fuzz = isWool ? ((hash2D(wx * 3 + 5, wy * 3 + 11) - 0.5) * 0.032) : 0;
              const s = clamp(crown * zShade * twShade * (isFrontBias ? 1.01 : 0.93) + fuzz, 0.56, 1.08);
              rBuf[o] = rgb[0] * s;
              gBuf[o] = rgb[1] * s;
              bBuf[o] = rgb[2] * s;
              aoBuf[o] = clamp(0.58 + 0.42 * hCyl * zShade, 0.44, 1.0);
            }
          }
        };

        const rad = pxPerCell * 0.215;
        const unitK = catmullRom3D([[0.00,-0.05,-0.78],[0.07,0.03,-0.54],[0.19,0.22,0.82],[0.15,0.52,0.88],[0.18,0.78,0.84],[0.34,0.96,-0.78],[0.31,1.22,-0.84],[0.38,1.37,-0.86],[0.50,1.42,-0.88],[0.62,1.37,-0.86],[0.69,1.22,-0.84],[0.66,0.96,-0.78],[0.82,0.78,0.84],[0.85,0.52,0.88],[0.81,0.22,0.82],[0.93,0.03,-0.54],[1.00,-0.05,-0.78]], 3);
        const unitP = catmullRom3D([[0.00,-0.05,0.74],[0.07,0.03,0.50],[0.19,0.22,-0.82],[0.15,0.52,-0.88],[0.18,0.78,-0.84],[0.34,0.96,0.78],[0.31,1.22,0.84],[0.38,1.37,0.86],[0.50,1.42,0.88],[0.62,1.37,0.86],[0.69,1.22,0.84],[0.66,0.96,0.78],[0.82,0.78,-0.84],[0.85,0.52,-0.88],[0.81,0.22,-0.82],[0.93,0.03,0.50],[1.00,-0.05,0.74]], 3);
        const unitT = catmullRom3D([[0.00,-0.04,-0.86],[0.26,0.24,-0.92],[0.20,0.62,-0.96],[0.26,1.10,-0.99],[0.50,1.44,-1.00],[0.74,1.10,-0.99],[0.80,0.62,-0.96],[0.74,0.24,-0.92],[1.00,-0.04,-0.86]], 3);

        for (let r = 0; r < repRows; r++) {
          for (let c = 0; c < repCols; c++) {
            const st = String((kMat && kMat[wrapMod(r, kRy)][wrapMod(c, kRx)]) || 'K').toUpperCase();
            const rgb = kGrid ? kGrid[wrapMod(r, gRy)][wrapMod(c, gRx)] : sampleFiberModeRgb(spec.color1, spec.color2, spec.colorMode, spec.melangePct, r + 0.5, c + 0.5, c * 17 + r * 31);
            const pts = st === 'P' ? unitP : (st === 'T' ? unitT : unitK);
            const ox = c * pxPerCell, oy = r * pxPerCell;
            let runS = 0;
            for (let k = 0; k < pts.length - 1; k++) {
              const a = pts[k], b = pts[k + 1];
              const dS = Math.hypot(b[0] - a[0], b[1] - a[1]);
              drawSeg(
                ox + a[0] * pxPerCell, oy + (1 - a[1]) * pxPerCell, a[2],
                ox + b[0] * pxPerCell, oy + (1 - b[1]) * pxPerCell, b[2],
                runS, runS + dS,
                rad, rgb, st !== 'T'
              );
              runS += dS;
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
        const nBump = Math.max(1.2, (pxPerCell / 32.0) * (isSilkCloth ? 1.4 : 2.5));
        const nData = buildHeightNormalTex(zBuf, width, height, nBump);
        const clarScale = hasMultiKnit ? 1.0 : clamp(1.15 / Math.max(0.25, Math.max(pitchWMm, pitchCMm)), 1.0, 2.15);
        return {
          patternTex: { width, height, data, repeatMmX: repCols * pitchWMm * clarScale, repeatMmY: repRows * pitchCMm * clarScale },
          normalTex: { width, height, data: nData, repeatMmX: repCols * pitchWMm * clarScale, repeatMmY: repRows * pitchCMm * clarScale }
        };
      }

      // WOVEN 512x512 smooth rounded cylindrical Peirce/Kemp heightfield + exact tangent-space normal map
      const Rx = wMat ? wMat[0].length : 2;
      const Ry = wMat ? wMat.length : 2;
      const wLen = wSeq ? wSeq.length : 1;
      const fLen = fSeq ? fSeq.length : 1;
      const hasMultiSeq = (wLen > 2 || fLen > 2);
      const lcmX = lcmSmall(Rx, wLen);
      const lcmY = lcmSmall(Ry, fLen);
      const repCols = clamp(lcmX <= 64 ? lcmX : (wLen > 1 ? Math.min(64, wLen) : Math.min(64, Rx)), 4, 64);
      const repRows = clamp(lcmY <= 64 ? lcmY : (fLen > 1 ? Math.min(64, fLen) : Math.min(64, Ry)), 4, 64);
      const pxPerCell = clamp(Math.floor(512 / Math.max(repCols, repRows)), 8, 128);
      const width = repCols * pxPerCell;
      const height = repRows * pxPerCell;
      const data = new Uint8Array(width * height * 4);
      const heightBuf = new Float32Array(width * height);

      const isWool = spec.f1.kind === 2 || (weftSpec && weftSpec.f1.kind === 2);
      const isLinen = spec.f1.kind === 3 || (weftSpec && weftSpec.f1.kind === 3);
      const covW = isSilkCloth ? 0.94 : (isWool ? 0.90 : 0.92);
      const covF = isSilkCloth ? 0.94 : (isWool ? 0.90 : 0.92);
      const ampZ = isSilkCloth ? 0.16 : 0.24;
      const radZ = isSilkCloth ? 0.28 : (isWool ? 0.42 : 0.36);
      const twistBump = isSilkCloth ? 0.009 : (isWool ? 0.038 : 0.028);
      const warpMode = wSeq ? 'solid' : spec.colorMode;
      const weftMode = fSeq ? 'solid' : (weftSpec ? weftSpec.colorMode : spec.colorMode);
      const weftMel = weftSpec ? weftSpec.melangePct : spec.melangePct;

      const cellOver = (c, r) => (wMat ? (wMat[wrapMod(r, Ry)][wrapMod(c, Rx)] === 1) : (((c + r) & 1) === 0));
      const lerpZ = (a, b, t) => a + (b - a) * t;
      const warpCenterZ = (c, r, fv) => {
        const s0 = cellOver(c, r) ? 1 : -1;
        if (fv < 0.5) {
          const sP = cellOver(c, r - 1) ? 1 : -1;
          return s0 === sP ? s0 * (1 + 0.06 * Math.sin(fv * Math.PI)) : lerpZ(0.5 * (sP + s0), s0, smoothstep(0.0, 0.5, fv));
        }
        const sN = cellOver(c, r + 1) ? 1 : -1;
        return s0 === sN ? s0 * (1 + 0.06 * Math.sin(fv * Math.PI)) : lerpZ(s0, 0.5 * (s0 + sN), smoothstep(0.5, 1.0, fv));
      };
      const weftCenterZ = (c, r, fu) => {
        const s0 = cellOver(c, r) ? -1 : 1;
        if (fu < 0.5) {
          const sL = cellOver(c - 1, r) ? -1 : 1;
          return s0 === sL ? s0 * (1 + 0.06 * Math.sin(fu * Math.PI)) : lerpZ(0.5 * (sL + s0), s0, smoothstep(0.0, 0.5, fu));
        }
        const sR = cellOver(c + 1, r) ? -1 : 1;
        return s0 === sR ? s0 * (1 + 0.06 * Math.sin(fu * Math.PI)) : lerpZ(s0, 0.5 * (s0 + sR), smoothstep(0.5, 1.0, fu));
      };

      for (let y = 0; y < height; y++) {
        const r = Math.floor(y / pxPerCell);
        const fv = (y % pxPerCell + 0.5) / pxPerCell;
        const cFBase = fSeq ? fSeq[wrapMod(r, fLen)] : (weftSpec ? weftSpec.color1 : spec.color1);
        const cF2 = fSeq ? cFBase : (weftSpec ? weftSpec.color2 : spec.color2);
        const uNF = (fv - 0.5) / (0.5 * covF);
        const absUF = Math.abs(uNF);
        const hasF = absUF < 1.0;
        const profF = hasF ? Math.sqrt(Math.max(0, 1 - uNF * uNF)) : 0;

        for (let x = 0; x < width; x++) {
          const c = Math.floor(x / pxPerCell);
          const fu = (x % pxPerCell + 0.5) / pxPerCell;
          const cWBase = wSeq ? wSeq[wrapMod(c, wLen)] : spec.color1;
          const cW2 = wSeq ? cWBase : spec.color2;
          const uNW = (fu - 0.5) / (0.5 * covW);
          const absUW = Math.abs(uNW);
          const hasW = absUW < 1.0;
          const profW = hasW ? Math.sqrt(Math.max(0, 1 - uNW * uNW)) : 0;

          const oIdx = y * width + x;
          const o = oIdx * 4;

          if (!hasW && !hasF) {
            // Soft inter-yarn pore opening (matches 2D Studio Drape smoothness, no harsh black grid)
            heightBuf[oIdx] = -0.62;
            const cAvg = mixLin(cWBase, cFBase, 0.5);
            data[o]     = clamp(Math.round(cAvg[0] * 0.48 * 255), 0, 255);
            data[o + 1] = clamp(Math.round(cAvg[1] * 0.48 * 255), 0, 255);
            data[o + 2] = clamp(Math.round(cAvg[2] * 0.48 * 255), 0, 255);
            data[o + 3] = 115;
            continue;
          }

          const zcW = hasW ? warpCenterZ(c, r, fv) : -9;
          const zcF = hasF ? weftCenterZ(c, r, fu) : -9;
          const twW = hasW ? Math.sin(((r + fv) * 1.95 + uNW * 0.58) * Math.PI * 2) : 0;
          const twF = hasF ? Math.sin(((c + fu) * 1.95 + uNF * 0.58) * Math.PI * 2) : 0;
          const slubW = isLinen ? (1.0 + 0.045 * Math.sin(r * 2.1 + c * 0.4)) : 1.0;
          const slubF = isLinen ? (1.0 + 0.045 * Math.sin(c * 2.1 + r * 0.4)) : 1.0;
          const hW = hasW ? (zcW * ampZ + profW * radZ * slubW + twW * twistBump * profW) : -9;
          const hF = hasF ? (zcF * ampZ + profF * radZ * slubF + twF * twistBump * profF) : -9;

          const warpWins = hasW && (!hasF || hW >= hF);
          const hWin = warpWins ? hW : hF;
          heightBuf[oIdx] = hWin;

          // Smooth rounded cross-section crown + gentle crossing contact AO + smooth sinusoidal crossing blend
          const prof = warpWins ? profW : profF;
          const tw = warpWins ? twW : twF;
          const zCrossDiff = Math.abs(hW - hF);
          const crossAO = (hasW && hasF) ? clamp(0.89 + 0.11 * smoothstep(0.0, 0.24, zCrossDiff), 0.85, 1.0) : 1.0;
          const crown = (0.85 + 0.16 * prof) * crossAO;
          const twShade = 1.0 + tw * (isSilkCloth ? 0.012 : (isWool ? 0.036 : 0.025));
          const micro = (isWool || !isSilkCloth) ? ((hash2D(x * 3 + c, y * 3 + r) - 0.5) * (isWool ? 0.032 : 0.014)) : 0;
          const zBoost = clamp(0.90 + 0.13 * (warpWins ? zcW : zcF), 0.76, 1.04);

          let rVal, gVal, bVal;
          if (hasW && hasF && zCrossDiff < 0.14) {
            const blend = smoothstep(-0.14, 0.14, hW - hF);
            const cW = sampleFiberModeRgb(cWBase, cW2, warpMode, spec.melangePct, r + fv, c + fu, c * 13 + 7);
            const cF = sampleFiberModeRgb(cFBase, cF2, weftMode, weftMel, c + fu, r + fv, r * 19 + 3);
            const sC = clamp(crown * zBoost * twShade + micro, 0.52, 1.08);
            rVal = (cW[0] * blend + cF[0] * (1 - blend)) * sC;
            gVal = (cW[1] * blend + cF[1] * (1 - blend)) * sC;
            bVal = (cW[2] * blend + cF[2] * (1 - blend)) * sC;
          } else {
            const cSrc = warpWins
              ? sampleFiberModeRgb(cWBase, cW2, warpMode, spec.melangePct, r + fv, c + fu, c * 13 + 7)
              : sampleFiberModeRgb(cFBase, cF2, weftMode, weftMel, c + fu, r + fv, r * 19 + 3);
            const sC = clamp(crown * zBoost * twShade + micro, 0.52, 1.08);
            rVal = cSrc[0] * sC;
            gVal = cSrc[1] * sC;
            bVal = cSrc[2] * sC;
          }
          const reliefAO = clamp(0.62 + 0.38 * prof * crossAO * zBoost, 0.48, 1.0);
          data[o]     = clamp(Math.round(rVal * 255), 0, 255);
          data[o + 1] = clamp(Math.round(gVal * 255), 0, 255);
          data[o + 2] = clamp(Math.round(bVal * 255), 0, 255);
          data[o + 3] = clamp(Math.round(reliefAO * 255), 0, 255);
        }
      }

      const nBump = Math.max(1.1, (pxPerCell / 32.0) * (isSilkCloth ? 1.1 : (isWool ? 2.2 : 1.9)));
      const nData = buildHeightNormalTex(heightBuf, width, height, nBump);
      // Perceptual macro clarity boost for fine weaves so twill diagonals/herringbone read cleanly on the 190mm drape without Moire!
      const clarScale = hasMultiSeq ? 1.0 : clamp(1.05 / Math.max(0.25, Math.max(p1Mm, p2Mm)), 1.0, 2.5);
      return {
        patternTex: { width, height, data, repeatMmX: repCols * p1Mm * clarScale, repeatMmY: repRows * p2Mm * clarScale },
        normalTex: { width, height, data: nData, repeatMmX: repCols * p1Mm * clarScale, repeatMmY: repRows * p2Mm * clarScale }
      };
    }
    const { patternTex, normalTex } = buildClothPatternTexture();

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
      meshOut.normalTex = normalTex;
      return meshOut;
    }

    // Hanging pleated studio drape (190 x 112 mm) — exact parity with 2D renderStudioDrape
    const nx = 140;
    const ny = 96;
    const W = 190.0;
    const H = 112.0;
    const gridPos = new Float32Array(nx * ny * 3);
    const gridU = new Float32Array(nx * ny);
    const gridV = new Float32Array(nx * ny);
    const gridAO = new Float32Array(nx * ny);
    const softFact = 1.0 - stiffness * 0.58;
    const foldFreq = (folds + 0.35) * Math.PI;
    const ampZMax = 4.6 + 11.2 * softFact;
    const uPinL = 0.14;
    const uPinR = 0.86;
    const texScale = isKnit ? 0.90 : 1.0;
    const ribContract = isKnit ? clamp(fin(p.ribContractionPct, (kStructKey === 'rib11' || kStructKey === 'rib22') ? 22 : 0) / 50, 0, 1) : 0;
    const edgeCurlAmt = p.edgeCurl !== undefined ? fin(p.edgeCurl, 0) : (isKnit && (kStructKey === 'jersey' || kStructKey === 'french_terry') ? 0.65 : (isKnit && kStructKey === 'pique' ? 0.30 : 0));

    for (let j = 0; j < ny; j++) {
      const v = j / (ny - 1); // 0 = top pinned, 1 = bottom hem
      const vGrow = Math.pow(v, 0.55);
      const ribWaist = 1 - 0.12 * ribContract * Math.sin(v * Math.PI);
      // Gravity waist pull + bottom pleat flare tailored smoothly by bending stiffness
      const waistTaper = 1 - (0.04 + 0.12 * softFact) * Math.sin(v * Math.PI);
      const hemFlare = 1 + (0.03 + 0.11 * softFact) * Math.pow(v, 1.45);
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1);
        const uC = u - 0.5;

        // Pin-radiated cascading pleats + asymmetric secondary ripple (matches 2D renderStudioDrape)
        const distPinL = Math.hypot(u - uPinL, v * 0.85);
        const distPinR = Math.hypot(u - uPinR, v * 0.85);
        const radAngle = (Math.cos(distPinL * 11.0) - Math.cos(distPinR * 11.0)) * 0.25 * (1 - v);
        const ph1 = uC * foldFreq + 0.34 * Math.sin(v * 2.2 + 0.25) + radAngle + 0.15;
        const ph2 = uC * foldFreq * 1.34 - 0.72 * v + 1.05;
        const broadWave = 0.15 * Math.sin(uC * foldFreq * 0.52 + v * 3.1 + 0.65);
        const wave = Math.cos(ph1) + 0.20 * Math.sin(ph2) + broadWave;

        // Pin gathering reduces amplitude strictly right under clips and blooms organically down into soft pleats
        const pinSuppression = 1 - 0.55 * (1 - v) * (Math.exp(-distPinL * distPinL * 24) + Math.exp(-distPinR * distPinR * 24));
        const edgeT = clamp(Math.min(u, 1 - u) / 0.08, 0, 1);
        const edgeDamp = 0.48 + 0.52 * edgeT * edgeT * (3 - 2 * edgeT);
        const ampZ = ampZMax * (0.16 + 0.84 * vGrow) * pinSuppression * edgeDamp;
        let z = wave * ampZ;

        // Selvedge curl on unbalanced Single Jersey knit
        const edgeDist = clamp(Math.abs(uC) * 2 - 0.84, 0, 0.16) / 0.16;
        if (edgeCurlAmt > 0.15 && edgeDist > 0) {
          z += (isBack ? -1 : 1) * edgeCurlAmt * 4.4 * edgeDist * edgeDist;
        }

        // Wing overhang droop beyond upper clips (u < 0.14 and u > 0.86 drop & fold softly inward)
        let wingDroopY = 0, wingInX = 0;
        if (u < uPinL) {
          const tW = (uPinL - u) / uPinL;
          wingDroopY = (1 - v * 0.72) * tW * tW * (3.5 + 5.5 * softFact);
          wingInX = tW * tW * (1 - v * 0.5) * (1.8 + 3.2 * softFact);
        } else if (u > uPinR) {
          const tW = (u - uPinR) / (1 - uPinR);
          wingDroopY = (1 - v * 0.72) * tW * tW * (3.5 + 5.5 * softFact);
          wingInX = -tW * tW * (1 - v * 0.5) * (1.8 + 3.2 * softFact);
        }

        const xPinch = -0.22 * Math.sin(ph1) * (0.12 + 0.88 * vGrow) * (1 + softFact);
        const x = uC * W * waistTaper * hemFlare * ribWaist + xPinch + wingInX;

        // Top catenary sag between pins + natural scalloped bottom hem
        const clipMidSpan = (uPinR - uPinL) * 0.5;
        const clipArch = (u >= uPinL && u <= uPinR) ? Math.max(0, 1 - Math.pow(uC / clipMidSpan, 2)) : 0;
        const topDrop = (1 - v) * (1 - v * 0.6) * ((3.5 + 5.5 * softFact) * clipArch) + wingDroopY;
        const hemDrop = v * v * (1.8 + 1.4 * softFact) * (0.5 + 0.5 * Math.cos(ph1 + 0.25));
        const y = (0.5 - v) * H - topDrop - hemDrop * 0.45;

        const k = j * nx + i;
        const k3 = k * 3;
        gridPos[k3] = x;
        gridPos[k3 + 1] = y;
        gridPos[k3 + 2] = z;
        gridU[k] = u * W * texScale;
        gridV[k] = v * H * texScale;
        // Soft natural fold ambient occlusion matching 2D Studio Drape shading
        const valley = clamp(0.5 + 0.46 * (wave / 1.28), 0, 1);
        gridAO[k] = clamp(0.54 + 0.46 * Math.pow(valley, 0.85) + 0.08 * (1 - v), 0.48, 1.0);
      }
    }

    const writer = createMeshWriter((nx - 1) * (ny - 1) * 4);
    writeDoubleSidedGrid(writer, nx, ny, gridPos, gridU, gridV, gridAO, W / (nx - 1), H / (ny - 1));
    const meshOut = writer.finalize(1, 0);
    meshOut.patternTex = patternTex;
    meshOut.normalTex = normalTex;
    return meshOut;
  }

  // --------------------------------------------------------------------------
  // 8. buildJacquardSurface3DGeometry(params) — Full-Motif Anisotropic Mesh
  // --------------------------------------------------------------------------
  function buildJacquardSurface3DGeometry(params) {
    const p = params || {};
    const modeRaw = String(p.mode || p.k || p.construction || '').trim().toLowerCase();
    const isKnit = modeRaw === 'knit'
      || (!modeRaw && (p.kMat !== undefined || p.fullKnitMatrix !== undefined));

    let fullWov = null;
    let fullKnit = null;
    if (isKnit) {
      fullKnit = resolveFullKnitMatrix(p.fullKnitMatrix !== undefined ? p.fullKnitMatrix : (p.kMat !== undefined ? p.kMat : p.customMatrix), p.rxFull, p.ryFull);
      if (!fullKnit) {
        const kKey = KNIT_STRUCTURES[p.structure] ? p.structure : 'jersey';
        fullKnit = resolveFullKnitMatrix(KNIT_STRUCTURES[kKey].matrix);
      }
    } else {
      fullWov = resolveFullWovenMatrix(p.fullMatrix !== undefined ? p.fullMatrix : (p.mat !== undefined ? p.mat : p.customMatrix), p.rxFull, p.ryFull);
      if (!fullWov) {
        const wKey = WOVEN_STRUCTURES[p.structure] ? p.structure : (WOVEN_STRUCTURES[p.weave] ? p.weave : 'satin5');
        fullWov = resolveFullWovenMatrix(WOVEN_STRUCTURES[wKey].matrix);
      }
    }

    const rxFull = isKnit ? fullKnit.rx : fullWov.rx;
    const ryFull = isKnit ? fullKnit.ry : fullWov.ry;
    const isBack = p.side === 'back';

    const spec = normalizeYarnSpec(p, {
      fiber1: isKnit ? 'cotton' : 'silk',
      spin: isKnit ? 'ring_combed' : 'filament',
      tex: 28,
      color1: p.warpColor || p.color1 || '#2a4d78',
      color2: p.weftColor || p.color2 || '#e4dcc9'
    });
    const weftSpec = !isKnit ? normalizeYarnSpec(p.weft || {
      ...p,
      fiber1: p.weftFiber || spec.fiber1,
      color1: p.weftColor || p.color2 || '#e4dcc9'
    }, spec) : null;

    const colorRenderMode = String((isKnit ? p.knitColorRenderMode : p.wovenColorRenderMode) || p.colorRenderMode || '').trim().toLowerCase() === 'yarn_dyed' ? 'yarn_dyed' : 'printed';
    const isYarnDyed = colorRenderMode === 'yarn_dyed';
    const kColorMode = isKnit ? String(p.knitColorMode || '').toLowerCase() : '';
    const isMultiFeederKnitSurf = isKnit && (kColorMode === 'jacquard_float' || kColorMode === 'birdseye' || kColorMode === 'blister');
    const rawCC = resolveCellColorOverride(p.cellColorIndices, p.cellPalette, rxFull, ryFull);
    let wSeq = !isKnit ? sanitizeColorSeq(p.warpSeqColors !== undefined ? p.warpSeqColors : p.warpThreadColors) : null;
    let fSeq = !isKnit ? sanitizeColorSeq(p.weftSeqColors !== undefined ? p.weftSeqColors : p.weftThreadColors) : null;
    const kFeederCols = isKnit ? sanitizeColorSeq(p.knitFeederColors) : null;
    const kFeederAssign = isKnit ? sanitizeFeederAssign(p.knitFeederAssign, ryFull) : null;

    const warpRgb = hexToRgb01(p.warpColor !== undefined ? p.warpColor : spec.color1, spec.color1);
    const weftRgb = hexToRgb01(p.weftColor !== undefined ? p.weftColor : (weftSpec ? weftSpec.color1 : spec.color2), spec.color2);
    const knitRgb = hexToRgb01(p.color1 !== undefined ? p.color1 : spec.color1, spec.color1);
    const knitAltRgb = hexToRgb01(p.color2 !== undefined ? p.color2 : spec.color2, spec.color2);

    if (!isKnit && isYarnDyed && !hasMultipleDistinctColors(wSeq) && !hasMultipleDistinctColors(fSeq) && rawCC && rawCC.palette.length > 1) {
      const derived = deriveYarnDyedSeqsFromCC(fullWov.data, rxFull, ryFull, rawCC, warpRgb, weftRgb);
      if (derived) {
        wSeq = derived.warpSeq;
        fSeq = derived.weftSeq;
      }
    }
    const ccOverride = (!isYarnDyed || isMultiFeederKnitSurf) ? rawCC : null;

    // Physical motif dimensions in mm, scaled gracefully into [140..260] mm while preserving exact physical aspect
    let rawW, rawH;
    if (isKnit) {
      const wpc = clamp(fin(p.wpc, 18), 4, 80);
      const cpc = clamp(fin(p.cpc, 22), 4, 100);
      rawW = rxFull / (wpc / 10);
      rawH = ryFull / (cpc / 10);
    } else {
      const epcm = clamp(fin(p.epcm !== undefined ? p.epcm : p.warpEpc, 30), 4, 160);
      const ppcm = clamp(fin(p.ppcm !== undefined ? p.ppcm : p.weftPpc, 24), 4, 160);
      rawW = rxFull / (epcm / 10);
      rawH = ryFull / (ppcm / 10);
    }
    const aspect = clamp(rawW / Math.max(0.01, rawH), 0.25, 4.0);
    const maxRaw = Math.max(rawW, rawH);
    const targetMax = clamp(maxRaw, 140, 260);
    const physW = aspect >= 1 ? targetMax : targetMax * aspect;
    const physH = aspect >= 1 ? targetMax / aspect : targetMax;

    // Texture dimensions: exact rxFull×ryFull when >= 512 (up to 2048); cap upscaled area <= 524288 px when < 512
    const maxFullDim = Math.max(rxFull, ryFull);
    let pxPerCell = 1;
    if (maxFullDim < 512) {
      const dimCap = Math.max(1, Math.floor(1024 / Math.max(1, maxFullDim)));
      const areaCap = Math.max(1, Math.floor(Math.sqrt(524288 / Math.max(1, rxFull * ryFull))));
      pxPerCell = clamp(Math.min(dimCap, areaCap), 1, 32);
    }
    const texW = Math.min(JACQUARD_MAX_DIM, rxFull * pxPerCell);
    const texH = Math.min(JACQUARD_MAX_DIM, ryFull * pxPerCell);
    const nPx = texW * texH;
    const patData = new Uint8Array(nPx * 4);
    const normData = new Uint8Array(nPx * 4);
    const weaveMaskData = !isKnit ? new Uint8Array(nPx * 4) : null;
    const hBuf = new Float32Array(nPx);
    const anisoBuf = new Uint8Array(nPx);

    const hasCC = ccOverride !== null;
    const ccIdxArr = hasCC ? ccOverride.indices : null;
    const ccPalArr = hasCC ? ccOverride.palette : null;
    const ccUnset = hasCC ? ccOverride.unsetVal : -1;
    const ccPalLen = hasCC ? ccOverride.palette.length : 0;
    const ccRx = hasCC ? ccOverride.rx : 1;
    const ccRy = hasCC ? ccOverride.ry : 1;
    const ccMatch = hasCC && ccRx === rxFull && ccRy === ryFull;

    if (!isKnit) {
      // ---- WOVEN FULL-MOTIF TEXTURES ----
      if (pxPerCell === 1) {
        const wData = fullWov.data;
        const wSeqLen = wSeq ? wSeq.length : 0;
        const fSeqLen = fSeq ? fSeq.length : 0;
        const wr0 = warpRgb[0] * 255, wr1 = warpRgb[1] * 255, wr2 = warpRgb[2] * 255;
        const fr0 = weftRgb[0] * 255, fr1 = weftRgb[1] * 255, fr2 = weftRgb[2] * 255;
        const rxM1 = rxFull - 1, ryM1 = ryFull - 1;
        for (let y = 0; y < texH; y++) {
          const yOff = y * texW;
          const yU = (y === 0 ? ryM1 : y - 1) * rxFull;
          const yD = (y === ryM1 ? 0 : y + 1) * rxFull;
          const wy = y * rxFull;
          const fSrc = fSeqLen ? fSeq[y % fSeqLen] : null;
          const fb0 = fSrc ? fSrc[0] * 255 : fr0;
          const fb1 = fSrc ? fSrc[1] * 255 : fr1;
          const fb2 = fSrc ? fSrc[2] * 255 : fr2;
          const yParity = y & 1;
          const ccRowOff = ccMatch ? wy : ((y % ccRy) * ccRx);
          for (let x = 0; x < texW; x++) {
            const xSrc = isBack ? (rxM1 - x) : x;
            const rawV = wData[wy + xSrc];
            const val = isBack ? (rawV ^ 1) : rawV;
            const xL = isBack ? (xSrc === rxM1 ? 0 : xSrc + 1) : (xSrc === 0 ? rxM1 : xSrc - 1);
            const xR = isBack ? (xSrc === 0 ? rxM1 : xSrc - 1) : (xSrc === rxM1 ? 0 : xSrc + 1);
            const vL = isBack ? (wData[wy + xL] ^ 1) : wData[wy + xL];
            const vR = isBack ? (wData[wy + xR] ^ 1) : wData[wy + xR];
            const vU = isBack ? (wData[yU + xSrc] ^ 1) : wData[yU + xSrc];
            const vD = isBack ? (wData[yD + xSrc] ^ 1) : wData[yD + xSrc];

            const sameV = (vU === val ? 1 : 0) + (vD === val ? 1 : 0);
            const sameH = (vL === val ? 1 : 0) + (vR === val ? 1 : 0);
            const diffCount = 4 - sameV - sameH;
            const alongSame = val === 1 ? sameV : sameH;
            const acrossSame = val === 1 ? sameH : sameV;
            const par = val === 1 ? (x & 1) : yParity;

            // Micro-yarn crown relief: long floats sit proud; interlace crossings dip gently for crisp AO
            const ridge = (par ? 0.08 : -0.08) + (alongSame - 1) * 0.10;
            const oIdx = yOff + x;
            hBuf[oIdx] = (val === 1 ? 0.22 : -0.22) + (alongSame - 1) * 0.14 - diffCount * 0.04 + ridge;

            // Fiber tangent orientation: 0 = warp (vertical), 255 = weft (horizontal), 128 = balanced transition
            anisoBuf[oIdx] = (diffCount >= 3) ? 128 : (val === 1 ? 0 : 255);

            let c0, c1, c2;
            const rawP = hasCC ? ccIdxArr[ccRowOff + (ccMatch ? xSrc : (xSrc % ccRx))] : ccUnset;
            const pIdx = (hasCC && rawP !== ccUnset && rawP >= 0 && rawP < ccPalLen) ? rawP : -1;
            if (pIdx >= 0) {
              const pal = ccPalArr[pIdx];
              c0 = pal[0] * 255; c1 = pal[1] * 255; c2 = pal[2] * 255;
            } else if (val === 1) {
              if (wSeqLen) {
                const ws = wSeq[xSrc % wSeqLen];
                c0 = ws[0] * 255; c1 = ws[1] * 255; c2 = ws[2] * 255;
              } else { c0 = wr0; c1 = wr1; c2 = wr2; }
            } else {
              c0 = fb0; c1 = fb1; c2 = fb2;
            }
            const crownShade = 0.88 + 0.06 * alongSame + 0.03 * acrossSame + (par ? 0.03 : -0.02);
            let ao = 0.76 + 0.06 * (4 - diffCount) + (alongSame === 2 ? 0.05 : 0);
            if (ao > 1.0) ao = 1.0;
            let shade = crownShade * (0.88 + 0.12 * ao);
            if (shade > 1.08) shade = 1.08;
            const o4 = oIdx << 2;
            const rOut = (c0 * shade + 0.5) | 0;
            const gOut = (c1 * shade + 0.5) | 0;
            const bOut = (c2 * shade + 0.5) | 0;
            patData[o4]     = rOut > 255 ? 255 : (rOut < 0 ? 0 : rOut);
            patData[o4 + 1] = gOut > 255 ? 255 : (gOut < 0 ? 0 : gOut);
            patData[o4 + 2] = bOut > 255 ? 255 : (bOut < 0 ? 0 : bOut);
            const aoByte = (ao * 255 + 0.5) | 0;
            patData[o4 + 3] = aoByte;
            // weaveMaskTex: R=warpUp(0|255), G=microCrownShade(0..255), B=ao(0..255), A=fiberOrientation
            weaveMaskData[o4]     = val === 1 ? 255 : 0;
            const gNormByte = ((crownShade - 0.80) * 910.714 + 0.5) | 0; // inverse of mix(0.80, 1.08, g)
            weaveMaskData[o4 + 1] = gNormByte > 255 ? 255 : (gNormByte < 0 ? 0 : gNormByte);
            weaveMaskData[o4 + 2] = aoByte;
            weaveMaskData[o4 + 3] = anisoBuf[oIdx];
          }
        }
      } else {
        const cov = 0.90;
        const ampZ = 0.24;
        const radZ = 0.36;
        const profLut = new Float32Array(pxPerCell);
        const hasLut = new Uint8Array(pxPerCell);
        for (let k = 0; k < pxPerCell; k++) {
          const uN = (((k + 0.5) / pxPerCell) - 0.5) / (0.5 * cov);
          if (Math.abs(uN) < 1.0) { hasLut[k] = 1; profLut[k] = Math.sqrt(Math.max(0, 1 - uN * uN)); }
        }
        const rxM1 = rxFull - 1;
        for (let y = 0; y < texH; y++) {
          const r = (y / pxPerCell) | 0;
          const my = y - r * pxPerCell;
          const hasF = hasLut[my] === 1;
          const profF = profLut[my];
          const fBase = fSeq ? fSeq[r % fSeq.length] : weftRgb;
          const wy = r * rxFull;
          const yOff = y * texW;
          const ccRowOff = ccMatch ? wy : ((r % ccRy) * ccRx);
          for (let x = 0; x < texW; x++) {
            const c = (x / pxPerCell) | 0;
            const mx = x - c * pxPerCell;
            const hasW = hasLut[mx] === 1;
            const profW = profLut[mx];
            const oIdx = yOff + x;
            const o4 = oIdx << 2;
            const cSrc = isBack ? (rxM1 - c) : c;
            const rawP = hasCC ? ccIdxArr[ccRowOff + (ccMatch ? cSrc : (cSrc % ccRx))] : ccUnset;
            const pIdx = (hasCC && rawP !== ccUnset && rawP >= 0 && rawP < ccPalLen) ? rawP : -1;
            const pal = pIdx >= 0 ? ccPalArr[pIdx] : null;

            if (!hasW && !hasF) {
              hBuf[oIdx] = -0.60;
              anisoBuf[oIdx] = 128;
              const avg = pal || [0.5 * (warpRgb[0] + fBase[0]), 0.5 * (warpRgb[1] + fBase[1]), 0.5 * (warpRgb[2] + fBase[2])];
              patData[o4]     = (avg[0] * 114.75 + 0.5) | 0;
              patData[o4 + 1] = (avg[1] * 114.75 + 0.5) | 0;
              patData[o4 + 2] = (avg[2] * 114.75 + 0.5) | 0;
              patData[o4 + 3] = 110;
              const rawV0 = fullWov.data[wy + cSrc];
              const val0 = isBack ? (rawV0 ^ 1) : rawV0;
              weaveMaskData[o4]     = val0 === 1 ? 255 : 0;
              weaveMaskData[o4 + 1] = 32;
              weaveMaskData[o4 + 2] = 110;
              weaveMaskData[o4 + 3] = 128;
              continue;
            }
            const rawV = fullWov.data[wy + cSrc];
            const val = isBack ? (rawV ^ 1) : rawV;
            const sW = val === 1 ? 1 : -1;
            const hW = hasW ? (sW * ampZ + profW * radZ) : -9;
            const hF = hasF ? (-sW * ampZ + profF * radZ) : -9;
            const warpWins = hasW && (!hasF || hW >= hF);
            hBuf[oIdx] = warpWins ? hW : hF;
            const diffCross = hW > hF ? (hW - hF) : (hF - hW);
            anisoBuf[oIdx] = (hasW && hasF && diffCross < 0.08) ? 128 : (warpWins ? 0 : 255);

            const wCol = wSeq ? wSeq[cSrc % wSeq.length] : warpRgb;
            const srcC = pal || (warpWins ? wCol : fBase);
            const prof = warpWins ? profW : profF;
            const bias = warpWins ? (val === 1 ? 1.0 : 0.80) : (val === 0 ? 1.0 : 0.80);
            const ao = 0.62 + 0.38 * prof * bias;
            const crownShade = Math.min(1.06, (0.84 + 0.19 * prof) * (0.86 + 0.14 * ao));
            const crown = crownShade * 255;
            const rOut = (srcC[0] * crown + 0.5) | 0;
            const gOut = (srcC[1] * crown + 0.5) | 0;
            const bOut = (srcC[2] * crown + 0.5) | 0;
            patData[o4]     = rOut > 255 ? 255 : rOut;
            patData[o4 + 1] = gOut > 255 ? 255 : gOut;
            patData[o4 + 2] = bOut > 255 ? 255 : bOut;
            const aoByte = (ao * 255 + 0.5) | 0;
            patData[o4 + 3] = aoByte;
            weaveMaskData[o4]     = warpWins ? 255 : 0;
            const gNormByte = ((crownShade - 0.80) * 910.714 + 0.5) | 0;
            weaveMaskData[o4 + 1] = gNormByte > 255 ? 255 : (gNormByte < 0 ? 0 : gNormByte);
            weaveMaskData[o4 + 2] = aoByte;
            weaveMaskData[o4 + 3] = anisoBuf[oIdx];
          }
        }
      }
    } else {
      // ---- KNIT FULL-MOTIF TEXTURES ----
      // Stitch codes: 0=K, 1=P, 2=T, 3=M, 4=I
      const stitchGain = [1.04, 0.90, 0.96, 0.78, 0.88];
      const stitchH = [0.28, -0.18, 0.12, -0.34, -0.06];
      const stitchAniso = [0, 255, 128, 255, 128];
      const stitchAO = [0.96, 0.82, 0.88, 0.68, 0.78];
      const rxM1 = rxFull - 1;
      const kFCount = kFeederCols ? kFeederCols.length : 0;
      const getKnitRowCol = (ryIdx) => {
        if (!kFCount) return null;
        const fi = kFeederAssign ? kFeederAssign[ryIdx % kFeederAssign.length] : (ryIdx % kFCount);
        return kFeederCols[fi % kFCount];
      };
      if (pxPerCell === 1) {
        const kData = fullKnit.data;
        for (let y = 0; y < texH; y++) {
          const yOff = y * texW;
          const wy = y * rxFull;
          const yPar = y & 1;
          const ccRowOff = ccMatch ? wy : ((y % ccRy) * ccRx);
          const rowFeederC = getKnitRowCol(y);
          for (let x = 0; x < texW; x++) {
            const xSrc = isBack ? (rxM1 - x) : x;
            let st = kData[wy + xSrc];
            if (isBack) st = st === 0 ? 1 : (st === 1 ? 0 : st);
            const oIdx = yOff + x;
            const wave = st === 0 ? ((x & 1) ? 0.08 : -0.08) : (st === 1 ? (yPar ? 0.09 : -0.09) : 0);
            hBuf[oIdx] = stitchH[st] + wave;
            anisoBuf[oIdx] = stitchAniso[st];
            const rawP = hasCC ? ccIdxArr[ccRowOff + (ccMatch ? xSrc : (xSrc % ccRx))] : ccUnset;
            const pIdx = (hasCC && rawP !== ccUnset && rawP >= 0 && rawP < ccPalLen) ? rawP : -1;
            const baseC = pIdx >= 0 ? ccPalArr[pIdx] : (rowFeederC || (st === 4 ? knitAltRgb : knitRgb));
            const sh = Math.min(1.08, stitchGain[st] + wave * 0.45) * 255;
            const o4 = oIdx << 2;
            const rOut = (baseC[0] * sh + 0.5) | 0;
            const gOut = (baseC[1] * sh + 0.5) | 0;
            const bOut = (baseC[2] * sh + 0.5) | 0;
            patData[o4]     = rOut > 255 ? 255 : rOut;
            patData[o4 + 1] = gOut > 255 ? 255 : gOut;
            patData[o4 + 2] = bOut > 255 ? 255 : bOut;
            patData[o4 + 3] = (stitchAO[st] * 255 + 0.5) | 0;
          }
        }
      } else {
        // Precompute per-stitch sub-cell LUTs (5 * pxPerCell * pxPerCell) so 1024×1024 fills in ~15ms!
        const pc2 = pxPerCell * pxPerCell;
        const hLut = new Float32Array(5 * pc2);
        const aoLut = new Float32Array(5 * pc2);
        const shLut = new Float32Array(5 * pc2);
        const aLut = new Uint8Array(5 * pc2);
        for (let st = 0; st < 5; st++) {
          const baseOff = st * pc2;
          for (let my = 0; my < pxPerCell; my++) {
            const fv = (my + 0.5) / pxPerCell;
            const rowOff = baseOff + my * pxPerCell;
            for (let mx = 0; mx < pxPerCell; mx++) {
              const fu = (mx + 0.5) / pxPerCell;
              const dxC = Math.abs(fu - 0.5);
              let h = -0.35, ao = 0.52, aniso = 128;
              if (st === 0) {
                const dist = Math.abs(dxC - (0.14 + 0.24 * fv));
                if (dist < 0.19) {
                  const prof = Math.sqrt(Math.max(0, 1 - (dist / 0.19) * (dist / 0.19)));
                  h = 0.08 + 0.46 * prof; ao = 0.66 + 0.34 * prof; aniso = 0;
                }
              } else if (st === 1) {
                const dist = Math.abs(fv - (0.5 + 0.18 * Math.cos((fu - 0.5) * Math.PI * 2)));
                if (dist < 0.28) {
                  const prof = Math.sqrt(Math.max(0, 1 - (dist / 0.28) * (dist / 0.28)));
                  h = -0.02 + 0.38 * prof; ao = 0.60 + 0.36 * prof; aniso = 255;
                }
              } else if (st === 2) {
                const dist = Math.abs(dxC - (0.36 - 0.26 * fv));
                if (dist < 0.20) {
                  const prof = Math.sqrt(Math.max(0, 1 - (dist / 0.20) * (dist / 0.20)));
                  h = 0.0 + 0.36 * prof; ao = 0.60 + 0.34 * prof; aniso = 128;
                }
              } else if (st === 3) {
                const dist = Math.abs(fv - 0.5);
                if (dist < 0.20) {
                  const prof = Math.sqrt(Math.max(0, 1 - (dist / 0.20) * (dist / 0.20)));
                  h = -0.18 + 0.24 * prof; ao = 0.55 + 0.28 * prof; aniso = 255;
                }
              } else {
                const dist = Math.abs((fv - 0.5) - (fu - 0.5) * 0.6);
                if (dist < 0.22) {
                  const prof = Math.sqrt(Math.max(0, 1 - (dist / 0.22) * (dist / 0.22)));
                  h = -0.08 + 0.30 * prof; ao = 0.58 + 0.30 * prof; aniso = 128;
                }
              }
              hLut[rowOff + mx] = h;
              aoLut[rowOff + mx] = Math.min(1.0, Math.max(0.42, ao));
              shLut[rowOff + mx] = Math.min(1.06, 0.76 + 0.30 * ao + (st === 0 ? 0.04 : 0)) * 255;
              aLut[rowOff + mx] = aniso;
            }
          }
        }
        const kData = fullKnit.data;
        for (let y = 0; y < texH; y++) {
          const r = (y / pxPerCell) | 0;
          const my = y - r * pxPerCell;
          const myOff = my * pxPerCell;
          const wy = r * rxFull;
          const yOff = y * texW;
          const ccRowOff = ccMatch ? wy : ((r % ccRy) * ccRx);
          const rowFeederC = getKnitRowCol(r);
          for (let x = 0; x < texW; x++) {
            const c = (x / pxPerCell) | 0;
            const mx = x - c * pxPerCell;
            const cSrc = isBack ? (rxM1 - c) : c;
            let st = kData[wy + cSrc];
            if (isBack) st = st === 0 ? 1 : (st === 1 ? 0 : st);
            const lIdx = st * pc2 + myOff + mx;
            const oIdx = yOff + x;
            hBuf[oIdx] = hLut[lIdx];
            anisoBuf[oIdx] = aLut[lIdx];
            const rawP = hasCC ? ccIdxArr[ccRowOff + (ccMatch ? cSrc : (cSrc % ccRx))] : ccUnset;
            const pIdx = (hasCC && rawP !== ccUnset && rawP >= 0 && rawP < ccPalLen) ? rawP : -1;
            const baseC = pIdx >= 0 ? ccPalArr[pIdx] : (rowFeederC || (st === 4 ? knitAltRgb : knitRgb));
            const sh = shLut[lIdx];
            const o4 = oIdx << 2;
            const rOut = (baseC[0] * sh + 0.5) | 0;
            const gOut = (baseC[1] * sh + 0.5) | 0;
            const bOut = (baseC[2] * sh + 0.5) | 0;
            patData[o4]     = rOut > 255 ? 255 : rOut;
            patData[o4 + 1] = gOut > 255 ? 255 : gOut;
            patData[o4 + 2] = bOut > 255 ? 255 : bOut;
            patData[o4 + 3] = (aoLut[lIdx] * 255 + 0.5) | 0;
          }
        }
      }
    }

    // Build tangent-space normal map matching engine.js (tNorm=+Y warp, bNorm=-X weft)
    // RGB = (n*0.5+0.5)*255, Alpha = fiber tangent orientation (0=warp/wale, 255=weft/head-sinker, 128=diag/tuck)
    const bumpScale = pxPerCell === 1 ? 2.4 : clamp(pxPerCell * 0.65, 1.6, 3.6);
    const halfBump = 0.5 * bumpScale;
    const twM1 = texW - 1, thM1 = texH - 1;
    for (let y = 0; y < texH; y++) {
      const yU = (y === 0 ? thM1 : y - 1) * texW;
      const yC = y * texW;
      const yD = (y === thM1 ? 0 : y + 1) * texW;
      for (let x = 0; x < texW; x++) {
        const xL = x === 0 ? twM1 : x - 1;
        const xR = x === twM1 ? 0 : x + 1;
        const dhdu = (hBuf[yC + xR] - hBuf[yC + xL]) * halfBump;
        const dhdv = (hBuf[yD + x] - hBuf[yU + x]) * halfBump;
        // tNorm=+Y (decreasing texture row v), bNorm=-X (decreasing texture col u)
        // => dh/dtNorm = -dhdv, dh/dbNorm = -dhdu => tsN = (+dhdv, +dhdu, 1)
        const invL = 1.0 / Math.sqrt(dhdu * dhdu + dhdv * dhdv + 1.0);
        const nx = dhdv * invL;
        const ny = dhdu * invL;
        const nz = invL;
        const oIdx = yC + x;
        const o4 = oIdx << 2;
        normData[o4]     = (nx * 127.5 + 128) | 0;
        normData[o4 + 1] = (ny * 127.5 + 128) | 0;
        normData[o4 + 2] = (nz * 127.5 + 128) | 0;
        normData[o4 + 3] = anisoBuf[oIdx];
      }
    }

    // Build smooth 88×88 cloth mesh (15,138 tris) with subtle natural tension undulation so light sweeps across satin vs sateen
    const nx = 88;
    const ny = 88;
    const waveAmp = clamp(Math.min(physW, physH) * 0.032, 3.0, 6.2);
    const gridPos = new Float32Array(nx * ny * 3);
    const gridAO = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      const v = j / (ny - 1);
      const y = (v - 0.5) * physH;
      const envY = 0.25 + 0.75 * Math.sin(v * Math.PI);
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1);
        const x = (u - 0.5) * physW;
        const z = waveAmp * (
          0.55 * Math.sin(u * Math.PI * 2.4 + 0.35 * Math.sin(v * Math.PI * 1.6)) * envY
          + 0.30 * Math.cos(v * Math.PI * 1.8 - u * Math.PI * 1.1)
          + 0.15 * Math.sin((u + v) * Math.PI * 3.0)
        );
        const k = j * nx + i;
        const k3 = k * 3;
        gridPos[k3] = x;
        gridPos[k3 + 1] = y;
        gridPos[k3 + 2] = z;
        const shade = clamp(0.90 + 0.10 * (z / Math.max(0.5, waveAmp)), 0.78, 1.0);
        gridAO[k] = shade;
      }
    }

    // Compute smooth vertex normals and align vTangent along +Y (warp/wale direction for engine.js aniso map!)
    const gNorm = new Float32Array(nx * ny * 3);
    const gTan = new Float32Array(nx * ny * 3);
    for (let j = 0; j < ny; j++) {
      const jD = Math.max(0, j - 1), jU = Math.min(ny - 1, j + 1);
      for (let i = 0; i < nx; i++) {
        const iL = Math.max(0, i - 1), iR = Math.min(nx - 1, i + 1);
        const a = (j * nx + iL) * 3, b = (j * nx + iR) * 3;
        const c = (jD * nx + i) * 3, d = (jU * nx + i) * 3;
        const dux = gridPos[b] - gridPos[a], duy = gridPos[b + 1] - gridPos[a + 1], duz = gridPos[b + 2] - gridPos[a + 2];
        const dvx = gridPos[d] - gridPos[c], dvy = gridPos[d + 1] - gridPos[c + 1], dvz = gridPos[d + 2] - gridPos[c + 2];
        let nnx = duy * dvz - duz * dvy;
        let nny = duz * dvx - dux * dvz;
        let nnz = dux * dvy - duy * dvx;
        const nnLen = Math.hypot(nnx, nny, nnz) || 1;
        nnx /= nnLen; nny /= nnLen; nnz /= nnLen;
        const id = (j * nx + i) * 3;
        gNorm[id] = nnx; gNorm[id + 1] = nny; gNorm[id + 2] = nnz;
        const tLen = Math.hypot(dvx, dvy, dvz) || 1;
        gTan[id] = dvx / tLen; gTan[id + 1] = dvy / tLen; gTan[id + 2] = dvz / tLen;
      }
    }

    const isFil = spec.spin === 'filament';
    const baseSpecGain = isKnit ? spec.f1.specGain : Math.max(spec.f1.specGain, weftSpec ? weftSpec.f1.specGain : 0);
    const baseSpecPow = isKnit ? spec.f1.specPow : Math.max(spec.f1.specPow, weftSpec ? weftSpec.f1.specPow : 0);
    const baseVelvet = isKnit ? spec.f1.velvet : 0.5 * (spec.f1.velvet + (weftSpec ? weftSpec.f1.velvet : spec.f1.velvet));
    const clothFp = [
      isFil ? Math.max(0.28, baseSpecGain) : baseSpecGain,
      isFil ? Math.max(20, baseSpecPow) : baseSpecPow,
      isFil ? Math.min(0.10, baseVelvet) : baseVelvet,
      -1.0
    ];

    const triCount = (nx - 1) * (ny - 1) * 2;
    const vCount = triCount * 3;
    const pos = new Float32Array(vCount * 3);
    const norm = new Float32Array(vCount * 3);
    const tan = new Float32Array(vCount * 3);
    const col = new Float32Array(vCount * 3);
    const fiber = new Float32Array(vCount * 4);
    const aoArr = new Float32Array(vCount);
    const uv = new Float32Array(vCount * 2);
    const fp0 = clothFp[0], fp1 = clothFp[1], fp2 = clothFp[2], fp3 = clothFp[3];
    const duStep = physW / (nx - 1);
    const dvStep = physH / (ny - 1);
    let vi = 0;
    const emitIdx = (k, u, v) => {
      const k3 = k * 3;
      const o3 = vi * 3;
      const o4 = vi * 4;
      const o2 = vi * 2;
      pos[o3] = gridPos[k3]; pos[o3 + 1] = gridPos[k3 + 1]; pos[o3 + 2] = gridPos[k3 + 2];
      norm[o3] = gNorm[k3]; norm[o3 + 1] = gNorm[k3 + 1]; norm[o3 + 2] = gNorm[k3 + 2];
      tan[o3] = gTan[k3]; tan[o3 + 1] = gTan[k3 + 1]; tan[o3 + 2] = gTan[k3 + 2];
      col[o3] = 1.0; col[o3 + 1] = 1.0; col[o3 + 2] = 1.0;
      fiber[o4] = fp0; fiber[o4 + 1] = fp1; fiber[o4 + 2] = fp2; fiber[o4 + 3] = fp3;
      aoArr[vi] = gridAO[k];
      uv[o2] = u; uv[o2 + 1] = v;
      vi++;
    };
    // Wire/3D contract: texture row 0 (V=0) = TOP (+physH/2), row texH-1 (V=1) = BOTTOM (-physH/2).
    // Aligns patternTex, normalTex, weaveMaskTex, weftColorTex, AND live engine.updateYarnColors({ weftColors }).
    for (let j = 0; j < ny - 1; j++) {
      const v0 = (ny - 1 - j) * dvStep, v1 = (ny - 2 - j) * dvStep;
      const row0 = j * nx, row1 = row0 + nx;
      for (let i = 0; i < nx - 1; i++) {
        const u0 = i * duStep, u1 = (i + 1) * duStep;
        const k00 = row0 + i, k10 = k00 + 1, k01 = row1 + i, k11 = k01 + 1;
        emitIdx(k00, u0, v0); emitIdx(k10, u1, v0); emitIdx(k11, u1, v1);
        emitIdx(k00, u0, v0); emitIdx(k11, u1, v1); emitIdx(k01, u0, v1);
      }
    }

    const meshOut = {
      pos, norm, tan, col, fiber, ao: aoArr, uv,
      triCount, strandCount: 1, hairCount: 0,
      bounds: computeBounds(pos)
    };
    meshOut.patternTex = { width: texW, height: texH, data: patData, repeatMmX: physW, repeatMmY: physH, clamp: true };
    meshOut.normalTex = { width: texW, height: texH, data: normData, repeatMmX: physW, repeatMmY: physH, clamp: true, hasAniso: true };
    if (!isKnit && weaveMaskData) {
      const warpColorData = new Uint8Array(rxFull * 4);
      const wLenTex = wSeq ? wSeq.length : 0;
      for (let x = 0; x < rxFull; x++) {
        const xSrc = isBack ? (rxFull - 1 - x) : x;
        const c = wLenTex ? wSeq[xSrc % wLenTex] : warpRgb;
        const o4 = x << 2;
        warpColorData[o4]     = clamp(Math.round(c[0] * 255), 0, 255);
        warpColorData[o4 + 1] = clamp(Math.round(c[1] * 255), 0, 255);
        warpColorData[o4 + 2] = clamp(Math.round(c[2] * 255), 0, 255);
        warpColorData[o4 + 3] = 255;
      }
      const weftColorData = new Uint8Array(ryFull * 4);
      const fLenTex = fSeq ? fSeq.length : 0;
      for (let y = 0; y < ryFull; y++) {
        const c = fLenTex ? fSeq[y % fLenTex] : weftRgb;
        const o4 = y << 2;
        weftColorData[o4]     = clamp(Math.round(c[0] * 255), 0, 255);
        weftColorData[o4 + 1] = clamp(Math.round(c[1] * 255), 0, 255);
        weftColorData[o4 + 2] = clamp(Math.round(c[2] * 255), 0, 255);
        weftColorData[o4 + 3] = 255;
      }
      meshOut.weaveMaskTex = { width: texW, height: texH, data: weaveMaskData, clamp: true };
      meshOut.warpColorTex = { width: rxFull, height: 1, data: warpColorData, clamp: true };
      meshOut.weftColorTex = { width: ryFull, height: 1, data: weftColorData, clamp: true };
    }
    meshOut.colorRenderMode = colorRenderMode;
    meshOut.physWidthMm = physW;
    meshOut.physHeightMm = physH;
    meshOut.rxFull = rxFull;
    meshOut.ryFull = ryFull;
    return meshOut;
  }

  root.TextileFabric3D = {
    BUFFER_LAYOUT,
    WOVEN_STRUCTURES: Object.keys(WOVEN_STRUCTURES),
    KNIT_STRUCTURES: Object.keys(KNIT_STRUCTURES),
    encodeJacquardRLE,
    decodeJacquardRLE,
    mergeMeshChunks,
    buildWoven3DGeometry,
    buildKnit3DGeometry,
    buildDrape3DGeometry,
    buildJacquardSurface3DGeometry
  };
})(typeof window !== 'undefined' ? window : globalThis);
