/**
 * Modular ChemSep / DIPPR Property Package Engine (Strict SI, Zero-Dependency).
 *
 * All 6 packages are evaluated 100% client-side from `dipprDb.json` (compiled from
 * `Technical_Papers/DATA.xlsx`), which provides:
 *   Tc, Pc, Vc, Zc, omega, Hildebrand solubility parameter δ (sp), dipole moment (dip),
 *   second virial B(T) (bVir), vapor viscosity μ_V (muV), vapor k_V (kV),
 *   and full liquid DIPPR correlations (rhoL, pv, ant, hvap, cpL, cpIG, muL, kL, sigma).
 */

import { R_GAS } from '../units.js';
import { evalDipprCompound, evalDipprVaporProps } from './dipprEvaluator.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const CORE_TO_DIPPR_ID = {
  water: 'dippr:water',
  methanol: 'dippr:methanol',
  ethanol: 'dippr:ethanol',
  toluene: 'dippr:toluene',
  acetone: 'dippr:acetone',
  dense_co2: 'dippr:carbon_dioxide',
  slurry_silica: 'dippr:water',
};

export function coreFluidToDipprId(fluidId) {
  return CORE_TO_DIPPR_ID[fluidId] || null;
}

export const PROPERTY_PACKAGES = {
  dippr_ideal: {
    id: 'dippr_ideal',
    shortName: 'DIPPR / Raoult',
    name: 'DIPPR / Raoult (Ideal Liquid)',
    family: 'Ideal γ–φ',
    summary: 'DIPPR liquid correlations with ideal Raoult VLE (γᵢ = 1, Zᵥ = 1). Best for single benign utilities.',
  },
  nrtl: {
    id: 'nrtl',
    shortName: 'NRTL',
    name: 'NRTL Polar Activity (DECHEMA + Fallback)',
    family: 'Activity γ–φ',
    summary: 'Non-Random Two-Liquid model for strongly polar, aqueous, alcohol, acid & ester systems.',
  },
  scatchard_hildebrand: {
    id: 'scatchard_hildebrand',
    shortName: 'Scatchard-Hildebrand',
    name: 'Regular Solution (Scatchard-Hildebrand + Virial)',
    family: 'Activity γ–φ',
    summary: 'Hildebrand solubility parameter δᵢ activity + DIPPR second virial B(T) vapor fugacity across all 418 compounds.',
  },
  peng_robinson: {
    id: 'peng_robinson',
    shortName: 'Peng-Robinson',
    name: 'Peng-Robinson (PR-EOS + Peneloux)',
    family: 'Cubic EOS',
    summary: 'Generalized multi-component PR cubic EOS with Peneloux shift for high pressure, light gases & CO₂.',
  },
  srk: {
    id: 'srk',
    shortName: 'SRK',
    name: 'Soave-Redlich-Kwong (SRK-EOS + Peneloux)',
    family: 'Cubic EOS',
    summary: 'Industry-standard cubic EOS for refinery hydrocarbons, aromatics, H₂ and moderate/high pressures.',
  },
  chao_seader: {
    id: 'chao_seader',
    shortName: 'Chao-Seader',
    name: 'Chao-Seader / Grayson-Streed',
    family: 'Semi-Empirical',
    summary: 'Curl-Pitzer liquid fugacity νᵢ⁰ + Regular Solution γᵢ + RK vapor φ̂ᵢ for hydrocarbon & petroleum mixes.',
  },
};

// Curated symmetric/asymmetric binary interaction parameters k_ij for PR / SRK
const EOS_KIJ_TABLE = {
  'carbon dioxide|methane': 0.0919,
  'carbon dioxide|ethane': 0.132,
  'carbon dioxide|propane': 0.124,
  'carbon dioxide|benzene': 0.077,
  'carbon dioxide|toluene': 0.105,
  'carbon dioxide|water': 0.189,
  'hydrogen|benzene': 0.15,
  'hydrogen|cyclohexane': 0.14,
  'hydrogen|toluene': 0.16,
  'hydrogen|methane': 0.015,
  'methane|benzene': 0.038,
  'methane|toluene': 0.097,
  'benzene|toluene': 0.002,
  'benzene|cyclohexane': 0.011,
  'ethylbenzene|styrene': 0.003,
  'benzene|propylene': 0.018,
};

function pairKey(a, b) {
  return [a.toLowerCase(), b.toLowerCase()].sort().join('|');
}

function getKij(nameA, nameB) {
  if (!nameA || !nameB || nameA.toLowerCase() === nameB.toLowerCase()) return 0;
  return EOS_KIJ_TABLE[pairKey(nameA, nameB)] ?? 0;
}

// Curated DECHEMA / DWSIM NRTL binary parameters: τ_ij = a_ij + b_ij / T (K), G_ij = exp(-α * τ_ij)
// Key format: "compA|compB" -> { a12, b12, a21, b21, alpha } where 1 = compA (lowercase), 2 = compB (lowercase)
const NRTL_BIN_TABLE = {
  'water|ethanol': { a12: 3.4578, b12: -586.08, a21: -0.8009, b21: 246.18, alpha: 0.30 },
  'water|methanol': { a12: 2.7322, b12: -617.27, a21: -0.693, b21: 172.99, alpha: 0.30 },
  'water|acetic acid': { a12: -1.9763, b12: 609.89, a21: 3.3293, b21: -723.89, alpha: 0.30 },
  'water|acetone': { a12: 1.23, b12: 0.0, a21: 0.62, b21: 0.0, alpha: 0.30 },
  'water|ethyl acetate': { a12: 3.85, b12: -210.0, a21: 1.15, b21: 185.0, alpha: 0.20 },
  'water|methyl acetate': { a12: 3.12, b12: -155.0, a21: 0.98, b21: 160.0, alpha: 0.20 },
  'water|isopropanol': { a12: 2.55, b12: -245.0, a21: -0.42, b21: 165.0, alpha: 0.30 },
  'water|ethylene glycol': { a12: -0.45, b12: 180.0, a21: 0.35, b21: -110.0, alpha: 0.30 },
  'water|acetic anhydride': { a12: 1.62, b12: -120.0, a21: 0.74, b21: 85.0, alpha: 0.30 },
  'water|glycerol': { a12: -0.32, b12: 95.0, a21: 0.25, b21: -65.0, alpha: 0.30 },
  'acetic acid|ethanol': { a12: -0.38, b12: 112.0, a21: 0.65, b21: -145.0, alpha: 0.30 },
  'acetic acid|methanol': { a12: -0.25, b12: 88.0, a21: 0.52, b21: -120.0, alpha: 0.30 },
  'acetic acid|ethyl acetate': { a12: -0.18, b12: 75.0, a21: 0.42, b21: -80.0, alpha: 0.30 },
  'ethanol|ethyl acetate': { a12: 0.35, b12: 145.0, a21: 0.28, b21: 95.0, alpha: 0.30 },
  'ethanol|benzene': { a12: 0.22, b12: 495.0, a21: 0.14, b21: 310.0, alpha: 0.47 },
  'methanol|benzene': { a12: 0.38, b12: 520.0, a21: 0.12, b21: 425.0, alpha: 0.47 },
  'benzene|toluene': { a12: 0.0, b12: 15.0, a21: 0.0, b21: -12.0, alpha: 0.30 },
  'water|phenol': { a12: 2.15, b12: 120.0, a21: 0.35, b21: -85.0, alpha: 0.30 },
  'water|aniline': { a12: 2.85, b12: 90.0, a21: 0.55, b21: -45.0, alpha: 0.25 },
  'water|maleic acid': { a12: -0.85, b12: 240.0, a21: 1.25, b21: -260.0, alpha: 0.30 },
};

function getNrtlTau(recI, recJ, T) {
  const nI = (recI.name || '').toLowerCase();
  const nJ = (recJ.name || '').toLowerCase();
  if (nI === nJ) return { tau: 0, alpha: 0.3, curated: true };

  const fwd = NRTL_BIN_TABLE[`${nI}|${nJ}`];
  if (fwd) {
    const tau = clamp(fwd.a12 + fwd.b12 / T, -4.5, 8.0);
    return { tau, alpha: fwd.alpha, curated: true };
  }
  const rev = NRTL_BIN_TABLE[`${nJ}|${nI}`];
  if (rev) {
    const tau = clamp(rev.a21 + rev.b21 / T, -4.5, 8.0);
    return { tau, alpha: rev.alpha, curated: true };
  }

  // Polar-corrected Hildebrand solubility-parameter fallback (ensures valid NRTL across all 418 compounds)
  const spI = Number(recI.sp || 18000);
  const spJ = Number(recJ.sp || 18000);
  const dipI = Number(recI.dip || 0);
  const dipJ = Number(recJ.dip || 0);
  const vI = Math.max(1.8e-5, (recI.mw || 60) / Math.max(200, recI.rhoRef || 900) / 1000);
  const deltaDiff = Math.abs(spI - spJ);
  const polarFactor = 1 + 0.12 * Math.abs(dipI - dipJ);
  const tauEst = clamp((vI * deltaDiff * deltaDiff * 0.22 * polarFactor) / (R_GAS * T), -2.5, 6.0);
  return { tau: tauEst, alpha: 0.30, curated: false };
}

function computeNrtlGammas(comps, x, T) {
  const n = comps.length;
  if (n === 1) return { gammas: [1.0], binarySource: 'Pure Component' };

  const tau = Array.from({ length: n }, () => new Array(n).fill(0));
  const G = Array.from({ length: n }, () => new Array(n).fill(1));
  let allCurated = true;
  let anyCurated = false;

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const res = getNrtlTau(comps[i].rec, comps[j].rec, T);
      tau[i][j] = res.tau;
      G[i][j] = Math.exp(-res.alpha * res.tau);
      if (res.curated) anyCurated = true;
      else allCurated = false;
    }
  }

  const gammas = new Array(n).fill(1.0);
  for (let i = 0; i < n; i++) {
    let num1 = 0;
    let den1 = 0;
    for (let j = 0; j < n; j++) {
      num1 += x[j] * tau[j][i] * G[j][i];
      den1 += x[j] * G[j][i];
    }
    let term2 = 0;
    for (let j = 0; j < n; j++) {
      let sumXkGkj = 0;
      let sumXkTauG = 0;
      for (let k = 0; k < n; k++) {
        sumXkGkj += x[k] * G[k][j];
        sumXkTauG += x[k] * tau[k][j] * G[k][j];
      }
      const d = Math.max(1e-12, sumXkGkj);
      term2 += (x[j] * G[i][j] / d) * (tau[i][j] - sumXkTauG / d);
    }
    const lnG = num1 / Math.max(1e-12, den1) + term2;
    gammas[i] = clamp(Math.exp(clamp(lnG, -3.0, 6.2)), 0.05, 500);
  }

  const binarySource = allCurated
    ? 'DECHEMA-NRTL'
    : (anyCurated ? 'DECHEMA-NRTL + Polar Est.' : 'NRTL + Polar-Hildebrand Est.');
  return { gammas, binarySource };
}

function computeScatchardGammas(comps, states, x, T) {
  const n = comps.length;
  if (n === 1) return [1.0];

  const vMolar = states.map((st, i) => Math.max(1.5e-5, (comps[i].rec.mw / 1000) / Math.max(100, st.densityKgM3)));
  const sp = comps.map((c) => Number(c.rec.sp || 18000));
  const totalVol = x.reduce((acc, xi, i) => acc + xi * vMolar[i], 0);
  const deltaBar = x.reduce((acc, xi, i) => acc + ((xi * vMolar[i]) / Math.max(1e-12, totalVol)) * sp[i], 0);

  return comps.map((_, i) => {
    const diff = sp[i] - deltaBar;
    const lnG = (vMolar[i] * diff * diff) / (R_GAS * Math.max(100, T));
    return clamp(Math.exp(clamp(lnG, -3.0, 6.2)), 0.05, 500);
  });
}

function solveCubicRealRoots(c2, c1, c0) {
  const Q = (3 * c1 - c2 * c2) / 9;
  const R = (9 * c2 * c1 - 27 * c0 - 2 * c2 * c2 * c2) / 54;
  const D = Q * Q * Q + R * R;
  if (D > 0) {
    const sqD = Math.sqrt(D);
    return [Math.cbrt(R + sqD) + Math.cbrt(R - sqD) - c2 / 3];
  }
  if (Math.abs(Q) < 1e-18) return [-c2 / 3];
  const theta = Math.acos(clamp(R / Math.sqrt(-Q * Q * Q), -1, 1));
  const m = 2 * Math.sqrt(-Q);
  return [
    m * Math.cos(theta / 3) - c2 / 3,
    m * Math.cos((theta + 2 * Math.PI) / 3) - c2 / 3,
    m * Math.cos((theta + 4 * Math.PI) / 3) - c2 / 3,
  ].sort((a, b) => a - b);
}

/**
 * Generalized multi-component Cubic EOS (Peng-Robinson or Soave-Redlich-Kwong)
 * with Peneloux volume translation.
 */
function solveCubicEosMixture(comps, zFrac, T, P, kind = 'PR') {
  const isPR = kind === 'PR';
  const u1 = isPR ? 1 + Math.SQRT2 : 1;
  const u2 = isPR ? 1 - Math.SQRT2 : 0;
  const omegaA = isPR ? 0.45724 : 0.42747;
  const omegaB = isPR ? 0.07780 : 0.08664;
  const n = comps.length;

  const ai = new Array(n);
  const bi = new Array(n);
  const dAidT = new Array(n);
  const cShift = new Array(n);

  for (let i = 0; i < n; i++) {
    const rec = comps[i].rec;
    const Tc = Math.max(20, Number(rec.tc || 500));
    const Pc = Math.max(1e5, Number(rec.pc || 4e6));
    const w = clamp(Number(rec.om || 0.2), -0.35, 1.8);
    const m = isPR
      ? (w <= 0.491 ? 0.37464 + 1.54226 * w - 0.26992 * w * w : 0.379642 + 1.48503 * w - 0.164423 * w * w + 0.016666 * w * w * w)
      : 0.480 + 1.574 * w - 0.176 * w * w;
    const Tr = Math.max(0.05, T / Tc);
    const sqrtTr = Math.sqrt(Tr);
    const sqrtAlpha = Math.max(0.05, 1 + m * (1 - sqrtTr));
    const ac = (omegaA * R_GAS * R_GAS * Tc * Tc) / Pc;
    ai[i] = ac * sqrtAlpha * sqrtAlpha;
    bi[i] = (omegaB * R_GAS * Tc) / Pc;
    dAidT[i] = -ac * m * sqrtAlpha / Math.sqrt(T * Tc);
    // Rackett / Peneloux volume translation
    const zRA = 0.29056 - 0.08775 * w;
    cShift[i] = isPR
      ? (0.40768 * (R_GAS * Tc / Pc) * (0.29441 - zRA))
      : (0.40768 * (R_GAS * Tc / Pc) * (0.29441 - zRA) * 1.05);
  }

  let aMix = 0;
  let bMix = 0;
  let cMix = 0;
  let daMixdT = 0;
  const aijSum = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    bMix += zFrac[i] * bi[i];
    cMix += zFrac[i] * cShift[i];
    for (let j = 0; j < n; j++) {
      const kij = getKij(comps[i].rec.name, comps[j].rec.name);
      const aij = Math.sqrt(ai[i] * ai[j]) * (1 - kij);
      const zizj = zFrac[i] * zFrac[j];
      aMix += zizj * aij;
      aijSum[i] += zFrac[j] * aij;
      if (ai[i] > 0 && ai[j] > 0) {
        const dAij = 0.5 * (1 - kij) * (Math.sqrt(ai[j] / ai[i]) * dAidT[i] + Math.sqrt(ai[i] / ai[j]) * dAidT[j]);
        daMixdT += zizj * dAij;
      }
    }
  }

  const A = (aMix * P) / (R_GAS * R_GAS * T * T);
  const B = (bMix * P) / (R_GAS * T);

  const c2 = isPR ? -(1 - B) : -1;
  const c1 = isPR ? (A - 3 * B * B - 2 * B) : (A - B - B * B);
  const c0 = isPR ? -(A * B - B * B - B * B * B) : -(A * B);

  const roots = solveCubicRealRoots(c2, c1, c0).filter((z) => Number.isFinite(z) && z > B * 1.0005);
  const zL = roots.length ? roots[0] : Math.max(B * 1.02, 0.05);
  const zV = roots.length ? roots[roots.length - 1] : Math.max(zL, 0.95);

  const fugacityAt = (Z) => {
    const phi = new Array(n).fill(1);
    const denomLog = Math.max(1e-12, Z + u2 * B);
    const logTerm = Math.log(Math.max(1e-12, (Z + u1 * B) / denomLog));
    const uDiff = isPR ? 2 * Math.SQRT2 : 1.0;
    for (let i = 0; i < n; i++) {
      const bRatio = bi[i] / Math.max(1e-15, bMix);
      const lnPhi =
        bRatio * (Z - 1) -
        Math.log(Math.max(1e-12, Z - B)) -
        (A / (uDiff * Math.max(1e-12, B))) *
          ((2 * aijSum[i]) / Math.max(1e-15, aMix) - bRatio) *
          logTerm;
      phi[i] = clamp(Math.exp(clamp(lnPhi, -15, 15)), 1e-6, 1e6);
    }
    return phi;
  };

  const phiL = fugacityAt(zL);
  const phiV = fugacityAt(zV);

  const uDiff = isPR ? 2 * Math.SQRT2 : 1.0;
  const logTermL = Math.log(Math.max(1e-12, (zL + u1 * B) / Math.max(1e-12, zL + u2 * B)));
  const hDepMolL = R_GAS * T * (zL - 1) + ((T * daMixdT - aMix) / (uDiff * Math.max(1e-15, bMix))) * logTermL;

  const vMolL = Math.max(bMix * 0.85, (zL * R_GAS * T) / P - cMix);
  const vMolV = Math.max(bMix * 1.1, (zV * R_GAS * T) / P - cMix);

  return { zL, zV, phiL, phiV, hDepMolL, vMolL, vMolV, hasTwoRoots: roots.length >= 2 && (zV - zL) > 1e-3 };
}

function rkVaporPhi(comps, y, T, P) {
  // Simplified Redlich-Kwong vapor fugacity coefficient for Chao-Seader
  const n = comps.length;
  const ai = comps.map((c) => {
    const Tc = Math.max(20, c.rec.tc || 500);
    const Pc = Math.max(1e5, c.rec.pc || 4e6);
    return (0.42748 * R_GAS * R_GAS * Math.pow(Tc, 2.5)) / (Pc * Math.sqrt(Math.max(50, T)));
  });
  const bi = comps.map((c) => (0.08664 * R_GAS * Math.max(20, c.rec.tc || 500)) / Math.max(1e5, c.rec.pc || 4e6));
  let aMix = 0;
  let bMix = 0;
  for (let i = 0; i < n; i++) {
    bMix += y[i] * bi[i];
    for (let j = 0; j < n; j++) {
      aMix += y[i] * y[j] * Math.sqrt(ai[i] * ai[j]);
    }
  }
  const A = (aMix * P) / (R_GAS * R_GAS * T * T);
  const B = (bMix * P) / (R_GAS * T);
  const roots = solveCubicRealRoots(-1, A - B - B * B, -A * B).filter((z) => z > B * 1.0005);
  const Z = roots.length ? roots[roots.length - 1] : 0.99;
  const phiV = comps.map((_, i) => {
    const br = bi[i] / Math.max(1e-15, bMix);
    const lnPhi =
      (Z - 1) * br -
      Math.log(Math.max(1e-12, Z - B)) -
      (A / Math.max(1e-12, B)) * (2 * Math.sqrt(ai[i] / Math.max(1e-15, aMix)) - br) * Math.log(1 + B / Math.max(1e-12, Z));
    return clamp(Math.exp(clamp(lnPhi, -8, 8)), 0.05, 20);
  });
  return { phiV, zV: Z };
}

function chaoSeaderNu0(rec, T, P) {
  // Curl-Pitzer / Chao-Seader liquid reference fugacity coefficient ν_i^0(Tr, Pr, ω)
  const Tc = Math.max(20, rec.tc || 500);
  const Pc = Math.max(1e5, rec.pc || 4e6);
  const w = clamp(rec.om || 0.2, -0.35, 1.5);
  const Tr = clamp(T / Tc, 0.35, 1.35);
  const Pr = clamp(P / Pc, 0.001, 20.0);

  const logNu0 =
    5.75748 - 3.01761 / Tr - 4.985 * Tr + 2.02299 * Tr * Tr +
    (0.08427 + 0.26667 * Tr - 0.31138 * Tr * Tr - 0.02855 * Tr * Tr * Tr) * Pr +
    (-0.0009599 - 0.00308 * Tr) * Pr * Pr;
  const logNu1 =
    -4.23893 + 8.65808 * Tr - 1.22060 / Tr - 3.15224 * Tr * Tr * Tr - 0.025 * (Pr - 0.6);

  const nu0 = Math.pow(10, clamp(logNu0 + w * logNu1, -8, 4));
  return clamp(nu0, 1e-6, 1e4);
}

function computeKValues(pkgId, comps, states, x, T, P) {
  const n = comps.length;
  if (pkgId === 'peng_robinson' || pkgId === 'srk') {
    const eos = solveCubicEosMixture(comps, x, T, P, pkgId === 'peng_robinson' ? 'PR' : 'SRK');
    const kValues = eos.phiL.map((pl, i) => clamp(pl / Math.max(1e-8, eos.phiV[i]), 1e-6, 1e6));
    return {
      kValues,
      gammas: new Array(n).fill(1.0),
      phiV: eos.phiV,
      zLiquid: eos.zL,
      zVapor: eos.zV,
      eos,
      binarySource: pkgId === 'peng_robinson' ? 'PR-EOS (k_ij table)' : 'SRK-EOS (k_ij table)',
    };
  }

  if (pkgId === 'chao_seader') {
    const gammas = computeScatchardGammas(comps, states, x, T);
    const { phiV, zV } = rkVaporPhi(comps, x, T, P);
    const kValues = comps.map((c, i) => {
      const nu0 = chaoSeaderNu0(c.rec, T, P);
      return clamp((gammas[i] * nu0) / Math.max(0.05, phiV[i]), 1e-6, 1e6);
    });
    return {
      kValues,
      gammas,
      phiV,
      zLiquid: 0.01,
      zVapor: zV,
      eos: null,
      binarySource: 'Chao-Seader (δᵢ + RK φ̂ᵥ)',
    };
  }

  // Activity γ–φ packages: dippr_ideal, scatchard_hildebrand, nrtl
  let gammas = new Array(n).fill(1.0);
  let binarySource = 'Ideal Raoult (γᵢ = 1)';
  if (pkgId === 'nrtl') {
    const nrtlRes = computeNrtlGammas(comps, x, T);
    gammas = nrtlRes.gammas;
    binarySource = nrtlRes.binarySource;
  } else if (pkgId === 'scatchard_hildebrand') {
    gammas = computeScatchardGammas(comps, states, x, T);
    binarySource = 'Scatchard-Hildebrand (δᵢ + DIPPR B(T))';
  }

  const phiV = new Array(n).fill(1.0);
  const kValues = new Array(n).fill(1.0);
  for (let i = 0; i < n; i++) {
    const pv = Math.max(10, states[i].vaporPressurePa);
    if (pkgId === 'dippr_ideal') {
      phiV[i] = 1.0;
      kValues[i] = clamp(pv / P, 1e-6, 1e6);
    } else {
      const vap = evalDipprVaporProps(comps[i].rec, T);
      const bM3Mol = clamp(vap.secondVirialM3Mol, -0.02, 0.005);
      const vLiq = (comps[i].rec.mw / 1000) / Math.max(100, states[i].densityKgM3);
      const poynting = Math.exp(clamp((vLiq * (P - pv)) / (R_GAS * T), -0.5, 0.8));
      phiV[i] = clamp(Math.exp(clamp((bM3Mol * (P - pv)) / (R_GAS * T), -0.8, 0.5)), 0.4, 1.8);
      kValues[i] = clamp((gammas[i] * pv * poynting) / (P * phiV[i]), 1e-6, 1e6);
    }
  }
  return { kValues, gammas, phiV, zLiquid: 0.01, zVapor: clamp(phiV[0], 0.5, 1.1), eos: null, binarySource };
}

function solveRachfordRice(z, K) {
  const sumKZ = z.reduce((acc, zi, i) => acc + zi * K[i], 0);
  const sumZoverK = z.reduce((acc, zi, i) => acc + zi / Math.max(1e-9, K[i]), 0);
  if (sumKZ <= 1.0) return { vf: 0.0, phase: 'Subcooled Liquid' };
  if (sumZoverK <= 1.0) return { vf: 1.0, phase: 'Superheated Vapor' };

  let lo = 0.0;
  let hi = 1.0;
  for (let iter = 0; iter < 40; iter++) {
    const mid = 0.5 * (lo + hi);
    let f = 0;
    for (let i = 0; i < z.length; i++) {
      f += (z[i] * (K[i] - 1)) / (1 + mid * (K[i] - 1));
    }
    if (Math.abs(f) < 1e-7) return { vf: mid, phase: 'Two-Phase (VLE)' };
    if (f > 0) lo = mid;
    else hi = mid;
  }
  return { vf: 0.5 * (lo + hi), phase: 'Two-Phase (VLE)' };
}

function solveBubblePointK(pkgId, comps, x, P, tGuessK) {
  let lo = Math.max(150, tGuessK - 120);
  let hi = Math.min(720, tGuessK + 180);
  const evalSum = (T) => {
    const sts = comps.map((c) => evalDipprCompound(c.rec, T, P));
    const { kValues } = computeKValues(pkgId, comps, sts, x, T, P);
    return x.reduce((acc, xi, i) => acc + xi * kValues[i], 0) - 1.0;
  };
  let fLo = evalSum(lo);
  let fHi = evalSum(hi);
  if (fLo * fHi > 0) return null;
  for (let iter = 0; iter < 28; iter++) {
    const mid = 0.5 * (lo + hi);
    const fMid = evalSum(mid);
    if (Math.abs(fMid) < 1e-3 || hi - lo < 0.05) return mid;
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Recommends the best ChemSep property package based on chemistry, polarity, and pressure.
 */
export function recommendPropertyPackage(components, tempK = 298.15, pressPa = 150000) {
  if (!Array.isArray(components) || components.length === 0) {
    return { id: 'dippr_ideal', reason: 'Default baseline DIPPR correlations' };
  }
  const hasLightGas = components.some((c) => {
    const nm = (c.rec?.name || '').toLowerCase();
    return nm.includes('hydrogen') || nm.includes('methane') || nm.includes('carbon dioxide') || nm.includes('nitrogen') || (c.rec?.tc && c.rec.tc < 320);
  });
  if (pressPa > 10e5 || hasLightGas) {
    return { id: 'peng_robinson', reason: hasLightGas ? 'Supercritical / light gas present (H₂/CO₂/CH₄)' : 'Elevated operating pressure (>10 bar abs)' };
  }
  if (components.length === 1) {
    const rec = components[0].rec;
    if (rec && rec.dip > 1.2) {
      return { id: 'dippr_ideal', reason: `Pure polar liquid (${rec.name}) — DIPPR SI exact correlations` };
    }
    return { id: 'dippr_ideal', reason: `Pure component (${rec?.name || 'fluid'}) — DIPPR SI baseline` };
  }
  const anyPolar = components.some((c) => (c.rec?.dip || 0) >= 1.1 || (c.rec?.sp || 0) >= 22000);
  if (anyPolar) {
    return { id: 'nrtl', reason: 'Polar / associating mixture (water, alcohols, acids, or esters)' };
  }
  const allHydrocarbon = components.every((c) => (c.rec?.dip || 0) < 0.8);
  if (allHydrocarbon) {
    return { id: 'srk', reason: 'Non-polar hydrocarbon / aromatic system' };
  }
  return { id: 'scatchard_hildebrand', reason: 'Moderately polar mixture using Hildebrand δᵢ + virial B(T)' };
}

/**
 * Evaluates a pure component or mixture under the chosen ChemSep property package.
 * Returns a canonical ReactorRCP StreamState enriched with `thermoPackage` VLE diagnostics.
 */
export function evaluateWithPropertyPackage({ packageId = 'dippr_ideal', components, tempK, pressPa = 150000 }) {
  if (!Array.isArray(components) || components.length === 0) {
    throw new Error('evaluateWithPropertyPackage requires at least one component');
  }
  const pkgId = PROPERTY_PACKAGES[packageId] ? packageId : 'dippr_ideal';
  const pkg = PROPERTY_PACKAGES[pkgId];
  const T = Number.isFinite(tempK) ? tempK : (components[0].rec.tRef || 298.15);
  const P = Math.max(1000, Number(pressPa) || 150000);

  const sumX = components.reduce((acc, c) => acc + Math.max(0, Number(c.moleFrac ?? 1)), 0);
  const x = components.map((c) => Math.max(0, Number(c.moleFrac ?? 1)) / Math.max(1e-12, sumX));

  const states = components.map((c) => evalDipprCompound(c.rec, T, P));
  const vapStates = components.map((c) => evalDipprVaporProps(c.rec, T));

  // VLE calculation under chosen property package
  const vle = computeKValues(pkgId, components, states, x, T, P);
  const rr = solveRachfordRice(x, vle.kValues);

  // Effective bubble pressure P_bub(T) = P * sum(x_i * K_i)
  const bubblePressPa = Math.max(10, P * x.reduce((acc, xi, i) => acc + xi * vle.kValues[i], 0));
  const yNormSum = x.reduce((acc, xi, i) => acc + xi * vle.kValues[i], 0);
  const y = x.map((xi, i) => (xi * vle.kValues[i]) / Math.max(1e-12, yNormSum));

  // Transport properties (liquid baseline from DIPPR; density refined by Peneloux EOS when applicable)
  let mwMix = 0;
  let lnMu = 0;
  let massSum = 0;
  let invRhoMass = 0;
  let cpMix = 0;
  let kMix = 0;
  let sigmaMix = 0;
  let hvapMix = 0;
  let hasHvap = false;
  let muVMix = 0;
  let kVMix = 0;
  let anyOutOfRange = false;

  for (let i = 0; i < components.length; i++) {
    const rec = components[i].rec;
    const st = states[i];
    if (st.outOfRange) anyOutOfRange = true;
    const mPart = x[i] * (rec.mw || 18);
    mwMix += mPart;
    massSum += mPart;
    lnMu += x[i] * Math.log(Math.max(1e-6, st.dynamicViscosityPaS));
    sigmaMix += x[i] * (st.surfaceTensionNM || 0.025);
    if (st.heatOfVaporizationJKg) {
      hvapMix += mPart * st.heatOfVaporizationJKg;
      hasHvap = true;
    }
    muVMix += x[i] * (vapStates[i].vaporViscosityPaS || 1.2e-5);
    kVMix += x[i] * (vapStates[i].vaporThermalCondWMK || 0.024);
  }
  for (let i = 0; i < components.length; i++) {
    const w = (x[i] * (components[i].rec.mw || 18)) / Math.max(1e-9, massSum);
    invRhoMass += w / Math.max(50, states[i].densityKgM3);
    cpMix += w * states[i].specificHeatJKgK;
    kMix += w * states[i].thermalConductivityWMK;
  }

  let densityKgM3 = 1 / Math.max(1e-9, invRhoMass);
  let enthalpyDepartureKjKg = 0;
  let vaporDensityKgM3 = (P * (mwMix / 1000)) / (Math.max(0.2, vle.zVapor) * R_GAS * T);

  if (vle.eos) {
    const eosRhoL = (mwMix / 1000) / Math.max(1e-6, vle.eos.vMolL);
    // Keep liquid density physically sensible away from critical singularity
    if (Number.isFinite(eosRhoL) && eosRhoL > 150 && eosRhoL < 2600 && rr.vf < 0.8) {
      densityKgM3 = eosRhoL;
    }
    const eosRhoV = (mwMix / 1000) / Math.max(1e-6, vle.eos.vMolV);
    if (Number.isFinite(eosRhoV) && eosRhoV > 0.01) vaporDensityKgM3 = eosRhoV;
    enthalpyDepartureKjKg = vle.eos.hDepMolL / Math.max(1e-3, mwMix);
  }

  const dynamicViscosityPaS = Math.exp(lnMu);
  const bulkModulusPa = states.reduce((acc, st, i) => acc + x[i] * st.bulkModulusPa, 0);
  const bubblePointK = solveBubblePointK(pkgId, components, x, P, T);

  const label = components.length === 1
    ? components[0].rec.name
    : components.map((c, i) => `${c.rec.name} (${(x[i] * 100).toFixed(0)}%)`).join(' + ');

  const componentVle = components.map((c, i) => ({
    name: c.rec.name,
    x: x[i],
    y: y[i],
    gamma: vle.gammas[i],
    kValue: vle.kValues[i],
    phiV: vle.phiV[i],
  }));

  return {
    source: 'chemsep-property-package',
    provider: 'dippr',
    fluidId: components.length === 1 ? components[0].rec.id : 'dippr:mixture',
    fluidName: label,
    name: label,
    formula: components.length === 1 ? components[0].rec.formula : 'Mixture',
    propertyPackage: pkg.name,
    temperatureK: T,
    pressurePa: P,
    densityKgM3,
    dynamicViscosityPaS,
    specificHeatJKgK: cpMix,
    thermalConductivityWMK: kMix,
    surfaceTensionNM: sigmaMix,
    heatOfVaporizationJKg: hasHvap ? hvapMix / Math.max(1e-9, massSum) : null,
    vaporPressurePa: bubblePressPa,
    enthalpyJKg: cpMix * (T - 298.15) + enthalpyDepartureKjKg * 1000,
    entropyJKgK: cpMix * Math.log(Math.max(100, T) / 298.15),
    compressibilityZ: rr.vf > 0.5 ? vle.zVapor : vle.zLiquid,
    bulkModulusPa,
    soundSpeedMS: Math.sqrt(bulkModulusPa / Math.max(50, densityKgM3)),
    liquidFractionMol: clamp(1 - rr.vf, 0, 1),
    mwKgMol: mwMix / 1000,
    gasVolumeFractionPct: 0,
    solids: null,
    tbK: components.length === 1 ? (components[0].rec.tb ?? null) : bubblePointK,
    tfpK: components.length === 1 ? (components[0].rec.tfp ?? null) : null,
    tcK: components.length === 1 ? components[0].rec.tc : null,
    pcPa: components.length === 1 ? components[0].rec.pc : null,
    omega: components.length === 1 ? components[0].rec.om : null,
    outOfRange: anyOutOfRange,
    validRangeK: components.length === 1 ? states[0].validRangeK : null,
    thermoPackage: {
      id: pkg.id,
      name: pkg.name,
      shortName: pkg.shortName,
      family: pkg.family,
      phase: rr.phase,
      vaporFrac: rr.vf,
      bubblePointK,
      bubblePressPa,
      zLiquid: vle.zLiquid,
      zVapor: vle.zVapor,
      enthalpyDepartureKjKg,
      binarySource: vle.binarySource,
      gammaMax: Math.max(...vle.gammas),
      componentVle,
      vaporDensityKgM3,
      vaporViscosityPaS: muVMix,
      vaporThermalCondWMK: kVMix,
      notes: pkg.summary,
    },
  };
}
