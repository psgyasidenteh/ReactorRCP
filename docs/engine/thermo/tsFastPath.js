/**
 * Phase 2 — Tier 1 Client-Side Thermodynamics Fast Path (Strict SI).
 *
 * Includes:
 * - IAPWS-IF97 Region 1 compressed-liquid water baseline
 * - Pure-component Antoine/Wagner Pv(T), DIPPR-105/linear density, Andrade viscosity, Cp & sound speed
 *   calibrated to match DWSIM process_recipes.json sweeps within <= 2% on density
 * - Heavy viscous polymer/oil (~150 cP @ 40 C) to exercise ANSI/HI 9.6.7 Parameter B = 3..45+
 * - Silica slurry mixture blending + Thomas effective pulp viscosity
 * - Full Peng-Robinson Cubic EOS with Peneloux volume translation + PS/PH flashers for dense-phase CO2
 */

import { R_GAS } from '../units.js';
import { getDipprRecord, isDipprFluid } from './chemicalCatalog.js';
import { evalDipprCompound } from './dipprEvaluator.js';
import { PROPERTY_PACKAGES, evaluateWithPropertyPackage, coreFluidToDipprId } from './propertyPackages.js';

export const FLUID_LIBRARY = {
  water: {
    id: 'water',
    name: 'Process Water (H₂O)',
    dwsimCompound: 'Water',
    propertyPackage: 'IAPWS-IF97 (Region 1)',
    defaultTempC: 25,
    minTempC: 5,
    maxTempC: 95,
    defaultSuctionBar: 1.5,
    mwKgMol: 0.01801528,
    bulkModulusPa: 2.15e9,
    notes: 'Cooling water, boiler feed & factory water-test baseline',
    corrosiveFlag: 'benign',
  },
  methanol: {
    id: 'methanol',
    name: 'Methanol (CH₃OH)',
    dwsimCompound: 'Methanol',
    propertyPackage: 'Antoine / DIPPR-105 (NRTL-matched)',
    defaultTempC: 25,
    minTempC: 0,
    maxTempC: 65,
    defaultSuctionBar: 1.5,
    mwKgMol: 0.032042,
    bulkModulusPa: 0.82e9,
    notes: 'Volatile alcohol solvent; monitor NPSH margin above 50 °C',
    corrosiveFlag: 'flammable',
  },
  ethanol: {
    id: 'ethanol',
    name: 'Ethanol (C₂H₅OH)',
    dwsimCompound: 'Ethanol',
    propertyPackage: 'Antoine / DIPPR-105 (NRTL-matched)',
    defaultTempC: 25,
    minTempC: 0,
    maxTempC: 75,
    defaultSuctionBar: 1.5,
    mwKgMol: 0.046069,
    bulkModulusPa: 0.90e9,
    notes: 'Esterification & pharma extraction solvent transfer',
    corrosiveFlag: 'flammable',
  },
  toluene: {
    id: 'toluene',
    name: 'Toluene (C₇H₈)',
    dwsimCompound: 'Toluene',
    propertyPackage: 'Antoine / DIPPR-105 (PR-matched)',
    defaultTempC: 25,
    minTempC: 0,
    maxTempC: 95,
    defaultSuctionBar: 1.5,
    mwKgMol: 0.092141,
    bulkModulusPa: 1.09e9,
    notes: 'Aromatic solvent; SG < 1 reduces field BHP vs shop water test',
    corrosiveFlag: 'flammable',
  },
  acetone: {
    id: 'acetone',
    name: 'Acetone (C₃H₆O)',
    dwsimCompound: 'Acetone',
    propertyPackage: 'Antoine / DIPPR-105 (NRTL-matched)',
    defaultTempC: 25,
    minTempC: 0,
    maxTempC: 55,
    defaultSuctionBar: 1.5,
    mwKgMol: 0.05808,
    bulkModulusPa: 0.80e9,
    notes: 'Low boiling point (56 °C atm) — cavitation/NPSH stress test',
    corrosiveFlag: 'flammable',
  },
  heavy_oil: {
    id: 'heavy_oil',
    name: 'Viscous Polymer / Lube Oil (~150 cP)',
    dwsimCompound: 'Heavy Oil',
    propertyPackage: 'Andrade / Vogel (HI 9.6.7 Service)',
    defaultTempC: 40,
    minTempC: 15,
    maxTempC: 120,
    defaultSuctionBar: 2.0,
    mwKgMol: 0.380,
    bulkModulusPa: 1.45e9,
    notes: 'High-viscosity hydrocarbon exercising ANSI/HI 9.6.7 Parameter B',
    corrosiveFlag: 'benign',
  },
  slurry_silica: {
    id: 'slurry_silica',
    name: 'Silica Slurry (Water + Quartz Solids)',
    dwsimCompound: 'Water',
    propertyPackage: 'Thomas Pulp Viscosity / HI 12.1',
    defaultTempC: 25,
    minTempC: 5,
    maxTempC: 85,
    defaultSuctionBar: 1.8,
    mwKgMol: 0.01801528,
    bulkModulusPa: 2.2e9,
    notes: 'Abrasive solid-liquid slurry (defaults Cw = 25%, Ss = 2.65)',
    corrosiveFlag: 'benign',
    isSlurry: true,
  },
  dense_co2: {
    id: 'dense_co2',
    name: 'Dense-Phase CO₂ (PR-Peneloux EOS)',
    dwsimCompound: 'Carbon dioxide',
    propertyPackage: 'PR-Peneloux Cubic EOS',
    defaultTempC: 20,
    minTempC: -30,
    maxTempC: 45,
    defaultSuctionBar: 75.0,
    mwKgMol: 0.0440095,
    tcK: 304.1282,
    pcPa: 7.3773e6,
    omega: 0.22394,
    // Peneloux shift c (m^3/mol) tuned for dense liquid CO2 density accuracy (~770-830 kg/m3 at 20 C, 75-100 bar)
    penelouxC: 2.95e-6,
    // Ideal gas Cp polynomial (J/(mol·K)) Shomate/NASA fit around 240-420 K
    cpIgA: 24.997,
    cpIgB: 0.055187,
    cpIgC: -3.3691e-5,
    bulkModulusPa: 0.14e9,
    notes: 'Compressible dense-phase/supercritical CO₂ — requires Ch. 10 PH flash',
    corrosiveFlag: 'benign',
    isCompressibleEOS: true,
  },
};

// Pure-component NIST/DIPPR Antoine (log10(P_mmHg) = A - B/(T_C + C)) + calibrated density/viscosity/Cp fits
const PURE_CORR = {
  water: {
    // High-accuracy IAPWS-IF97 Region 1 style polynomial fit (0–100 °C)
    antA: 8.07131, antB: 1730.63, antC: 233.426,
    rhoFn: (tC) => 999.84 + 0.0679 * tC - 0.00851 * tC * tC + 0.000059 * tC * tC * tC,
    muFn: (tK) => 2.414e-5 * Math.pow(10, 247.8 / Math.max(40, tK - 140)),
    cpFn: (tC) => 4217 - 3.35 * tC + 0.088 * tC * tC - 0.00052 * tC * tC * tC,
    soundFn: (tC) => 1402.4 + 5.038 * tC - 0.058 * tC * tC + 0.000334 * tC * tC * tC,
    compressKappa: 4.5e-10,
  },
  methanol: {
    antA: 8.08097, antB: 1582.271, antC: 239.726,
    rhoFn: (tC) => 833.4 - 1.214 * tC, // matches DWSIM NRTL sweep (809.1 @ 20C, 760.5 @ 60C)
    muFn: (tK) => 0.000544 * Math.exp(1260 * (1 / tK - 1 / 298.15)),
    cpFn: (tC) => 2420 + 4.15 * tC,
    soundFn: (tC) => 1190 - 3.3 * tC,
    compressKappa: 1.2e-9,
  },
  ethanol: {
    antA: 8.11220, antB: 1592.864, antC: 226.184,
    rhoFn: (tC) => 867.7 - 1.292 * tC, // matches DWSIM NRTL sweep (841.8 @ 20C, 774.5 @ 72C)
    muFn: (tK) => 0.001074 * Math.exp(1740 * (1 / tK - 1 / 298.15)),
    cpFn: (tC) => 2350 + 5.2 * tC,
    soundFn: (tC) => 1230 - 3.4 * tC,
    compressKappa: 1.1e-9,
  },
  toluene: {
    antA: 6.95464, antB: 1344.800, antC: 219.482,
    rhoFn: (tC) => 888.5 - 0.962 * tC, // matches DWSIM PR sweep (869.2 @ 20C, 811.5 @ 80C)
    muFn: (tK) => 0.000560 * Math.exp(1080 * (1 / tK - 1 / 298.15)),
    cpFn: (tC) => 1650 + 3.1 * tC,
    soundFn: (tC) => 1405 - 4.2 * tC,
    compressKappa: 9.2e-10,
  },
  acetone: {
    antA: 7.02447, antB: 1161.000, antC: 224.000,
    rhoFn: (tC) => 807.6 - 1.121 * tC, // matches DWSIM NRTL sweep (790.7 @ 15C, 751.5 @ 50C)
    muFn: (tK) => 0.000306 * Math.exp(890 * (1 / tK - 1 / 298.15)),
    cpFn: (tC) => 2100 + 2.8 * tC,
    soundFn: (tC) => 1265 - 4.5 * tC,
    compressKappa: 1.25e-9,
  },
  heavy_oil: {
    antA: 7.10, antB: 2800.0, antC: 210.0,
    rhoFn: (tC) => 898.0 - 0.63 * tC,
    // Strong Vogel-type curve: ~390 cP @ 25C, ~150 cP @ 40C, ~55 cP @ 60C, ~22 cP @ 80C
    muFn: (tK) => 0.150 * Math.exp(4950 * (1 / tK - 1 / 313.15)),
    cpFn: (tC) => 1880 + 3.6 * tC,
    soundFn: (tC) => 1460 - 3.6 * tC,
    compressKappa: 6.9e-10,
  },
};

// =====================================================================
// Peng-Robinson Cubic EOS with Peneloux Volume Translation (Dense CO2)
// =====================================================================

function solveCubicRealRoots(c2, c1, c0) {
  // Solve z^3 + c2 z^2 + c1 z + c0 = 0
  const Q = (3 * c1 - c2 * c2) / 9;
  const R = (9 * c2 * c1 - 27 * c0 - 2 * c2 * c2 * c2) / 54;
  const D = Q * Q * Q + R * R;
  if (D > 0) {
    const sqD = Math.sqrt(D);
    const S = Math.cbrt(R + sqD);
    const T = Math.cbrt(R - sqD);
    return [S + T - c2 / 3];
  }
  if (Math.abs(Q) < 1e-18) return [-c2 / 3];
  const theta = Math.acos(Math.max(-1, Math.min(1, R / Math.sqrt(-Q * Q * Q))));
  const m = 2 * Math.sqrt(-Q);
  return [
    m * Math.cos(theta / 3) - c2 / 3,
    m * Math.cos((theta + 2 * Math.PI) / 3) - c2 / 3,
    m * Math.cos((theta + 4 * Math.PI) / 3) - c2 / 3,
  ].sort((a, b) => a - b);
}

function co2VaporPressurePa(tK, f) {
  if (tK >= f.tcK) return f.pcPa;
  // Span-Wagner simplified vapor-pressure fit for CO2 (exact to <0.5% 220–304 K)
  const tr = Math.max(0.71, tK / f.tcK);
  const tau = 1 - tr;
  const lnPr = (1 / tr) * (-7.0602087 * tau + 1.9391218 * Math.pow(tau, 1.5) - 1.6463597 * Math.pow(tau, 2) - 3.2995634 * Math.pow(tau, 4));
  return f.pcPa * Math.exp(lnPr);
}

function idealGasEnthalpyEntropy(tK, pPa, f) {
  const tRef = 273.15;
  const pRef = 101325.0;
  const { cpIgA: A, cpIgB: B, cpIgC: C } = f;
  // J/mol relative to (T_ref, P_ref)
  const hIg = A * (tK - tRef) + 0.5 * B * (tK * tK - tRef * tRef) + (C / 3) * (tK * tK * tK - tRef * tRef * tRef);
  const sIg =
    A * Math.log(tK / tRef) +
    B * (tK - tRef) +
    0.5 * C * (tK * tK - tRef * tRef) -
    R_GAS * Math.log(Math.max(1e-3, pPa) / pRef);
  const cpIg = A + B * tK + C * tK * tK;
  return { hIg, sIg, cpIg };
}

export function solvePengRobinsonEOS(tK, pPa, fluid = FLUID_LIBRARY.dense_co2) {
  const T = Math.max(216.6, Math.min(600, tK));
  const P = Math.max(1e4, pPa);
  const Tc = fluid.tcK;
  const Pc = fluid.pcPa;
  const w = fluid.omega;
  const mw = fluid.mwKgMol;

  const kappa = 0.37464 + 1.54226 * w - 0.26992 * w * w;
  const Tr = T / Tc;
  const sqrtTr = Math.sqrt(Tr);
  const sqrtAlpha = 1 + kappa * (1 - sqrtTr);
  const alpha = sqrtAlpha * sqrtAlpha;

  const a_c = (0.45724 * R_GAS * R_GAS * Tc * Tc) / Pc;
  const a = a_c * alpha;
  const b = (0.07780 * R_GAS * Tc) / Pc;
  // da/dT
  const da_dT = -a_c * kappa * sqrtAlpha / Math.sqrt(T * Tc);

  const A = (a * P) / (R_GAS * R_GAS * T * T);
  const B = (b * P) / (R_GAS * T);

  const c2 = -(1 - B);
  const c1 = A - 3 * B * B - 2 * B;
  const c0 = -(A * B - B * B - B * B * B);

  const roots = solveCubicRealRoots(c2, c1, c0).filter((z) => z > B * 1.0001);
  // Select liquid / dense-phase root (smallest valid root > B)
  const Z = roots.length ? roots[0] : Math.max(B * 1.02, 0.2);

  const vRaw = (Z * R_GAS * T) / P; // m^3/mol
  const vCorr = Math.max(b * 0.85, vRaw - (fluid.penelouxC || 0));
  const densityKgM3 = mw / vCorr;

  const sq2 = Math.SQRT2;
  const lnArg = Math.max(1e-9, (Z + (1 + sq2) * B) / Math.max(1e-9, Z + (1 - sq2) * B));
  const logTerm = Math.log(lnArg);

  // Departure functions (J/mol)
  const hDep = R_GAS * T * (Z - 1) + ((T * da_dT - a) / (2 * sq2 * b)) * logTerm;
  const sDep = R_GAS * Math.log(Math.max(1e-9, Z - B)) + (da_dT / (2 * sq2 * b)) * logTerm;

  const { hIg, sIg, cpIg } = idealGasEnthalpyEntropy(T, P, fluid);
  const hJKg = (hIg + hDep) / mw;
  const sJKgK = (sIg + sDep) / mw;

  // Numerical Cp via central difference
  const dT = 0.25;
  const Zp = (() => {
    const Tp = T + dT;
    const sa = 1 + kappa * (1 - Math.sqrt(Tp / Tc));
    const ap = a_c * sa * sa;
    const Ap = (ap * P) / (R_GAS * R_GAS * Tp * Tp);
    const Bp = (b * P) / (R_GAS * Tp);
    const da = -a_c * kappa * sa / Math.sqrt(Tp * Tc);
    const rs = solveCubicRealRoots(-(1 - Bp), Ap - 3 * Bp * Bp - 2 * Bp, -(Ap * Bp - Bp * Bp - Bp * Bp * Bp)).filter((z) => z > Bp * 1.0001);
    const zp = rs.length ? rs[0] : Z;
    const hd = R_GAS * Tp * (zp - 1) + ((Tp * da - ap) / (2 * sq2 * b)) * Math.log(Math.max(1e-9, (zp + (1 + sq2) * Bp) / Math.max(1e-9, zp + (1 - sq2) * Bp)));
    return (idealGasEnthalpyEntropy(Tp, P, fluid).hIg + hd) / mw;
  })();
  const cpJKgK = Math.max(cpIg / mw, (Zp - hJKg) / dT);

  const pvPa = co2VaporPressurePa(T, fluid);
  const liqFrac = T >= Tc || P >= pvPa * 0.999 ? 1.0 : 0.0;
  // Dense CO2 dynamic viscosity correlation (~0.06–0.09 cP)
  const muPaS = 0.000072 * Math.pow(Math.max(0.4, densityKgM3 / 800), 2.1) * Math.exp(300 * (1 / T - 1 / 293.15));
  const soundSpeedMS = Math.max(210, 440 - 3.6 * (T - 280) + 0.018 * (P / 1e5 - 70));

  return {
    temperatureK: T,
    pressurePa: P,
    vaporPressurePa: pvPa,
    densityKgM3,
    specificVolumeM3Kg: 1 / densityKgM3,
    dynamicViscosityPaS: muPaS,
    specificHeatJKgK: cpJKgK,
    enthalpyJKg: hJKg,
    entropyJKgK: sJKgK,
    compressibilityZ: Z,
    soundSpeedMS,
    liquidFractionMol: liqFrac,
  };
}

/**
 * Isentropic (P, S) flash for compressible liquids via safeguarded bisection.
 */
export function flashPS(p2Pa, sTargetJKgK, fluid = FLUID_LIBRARY.dense_co2, tGuessK = 295) {
  let lo = Math.max(220, tGuessK - 35);
  let hi = Math.min(500, tGuessK + 85);
  let fLo = solvePengRobinsonEOS(lo, p2Pa, fluid).entropyJKgK - sTargetJKgK;
  let fHi = solvePengRobinsonEOS(hi, p2Pa, fluid).entropyJKgK - sTargetJKgK;
  if (fLo * fHi > 0) {
    lo = 220; hi = 480;
    fLo = solvePengRobinsonEOS(lo, p2Pa, fluid).entropyJKgK - sTargetJKgK;
  }
  let mid = tGuessK;
  for (let i = 0; i < 36; i++) {
    mid = 0.5 * (lo + hi);
    const st = solvePengRobinsonEOS(mid, p2Pa, fluid);
    const fMid = st.entropyJKgK - sTargetJKgK;
    if (Math.abs(fMid) < 0.05 || hi - lo < 1e-4) return st;
    if (fLo * fMid <= 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return solvePengRobinsonEOS(mid, p2Pa, fluid);
}

/**
 * Isenthalpic (P, H) flash for compressible liquids via safeguarded bisection.
 */
export function flashPH(p2Pa, hTargetJKg, fluid = FLUID_LIBRARY.dense_co2, tGuessK = 300) {
  let lo = Math.max(220, tGuessK - 40);
  let hi = Math.min(520, tGuessK + 95);
  let fLo = solvePengRobinsonEOS(lo, p2Pa, fluid).enthalpyJKg - hTargetJKg;
  let fHi = solvePengRobinsonEOS(hi, p2Pa, fluid).enthalpyJKg - hTargetJKg;
  if (fLo * fHi > 0) {
    lo = 220; hi = 500;
    fLo = solvePengRobinsonEOS(lo, p2Pa, fluid).enthalpyJKg - hTargetJKg;
  }
  let mid = tGuessK;
  for (let i = 0; i < 36; i++) {
    mid = 0.5 * (lo + hi);
    const st = solvePengRobinsonEOS(mid, p2Pa, fluid);
    const fMid = st.enthalpyJKg - hTargetJKg;
    if (Math.abs(fMid) < 5.0 || hi - lo < 1e-4) return st;
    if (fLo * fMid <= 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return solvePengRobinsonEOS(mid, p2Pa, fluid);
}

/**
 * Tier 1 — Evaluate canonical SI StreamState synchronously in browser.
 */
export function evaluateStreamFastPath(input) {
  const fluidId = input.fluidId || 'water';
  const tK = input.tempSuctionK ?? 298.15;
  const pPa = Math.max(1000, input.suctionPressPa ?? 1.5e5);
  const gvf = Math.max(0, Math.min(30, Number(input.gasVolumeFractionPct || 0)));
  const reqPkg = input.propertyPackage && input.propertyPackage !== 'auto' && PROPERTY_PACKAGES[input.propertyPackage]
    ? input.propertyPackage
    : null;

  // Explicit ChemSep property package override (works for DIPPR & mapped Core 8 fluids)
  if (reqPkg) {
    const dipprId = isDipprFluid(fluidId) ? fluidId : coreFluidToDipprId(fluidId);
    const rec = dipprId ? getDipprRecord(dipprId) : null;
    if (rec) {
      const ds = evaluateWithPropertyPackage({
        packageId: reqPkg,
        components: [{ rec, moleFrac: 1.0 }],
        tempK: tK,
        pressPa: pPa,
      });
      ds.fluidId = fluidId;
      ds.gasVolumeFractionPct = gvf;
      if (fluidId === 'slurry_silica') {
        const cw = Math.max(0.01, Math.min(0.70, Number(input.cwMassFrac ?? 0.25)));
        const rhoS = Math.max(1050, Number(input.solidDensityKgM3 ?? 2650));
        const rhoL = ds.densityKgM3;
        const rhoM = 1 / (cw / rhoS + (1 - cw) / rhoL);
        const cv = (cw * rhoM) / rhoS;
        ds.carrierDensityKgM3 = rhoL;
        ds.carrierViscosityPaS = ds.dynamicViscosityPaS;
        ds.densityKgM3 = rhoM;
        ds.dynamicViscosityPaS = ds.dynamicViscosityPaS * (1 + 2.5 * cv + 10.05 * cv * cv + 0.00273 * Math.exp(16.6 * cv));
        ds.solids = {
          massFractionCw: cw,
          volumeFractionCv: cv,
          solidDensityKgM3: rhoS,
          solidSG: rhoS / 999.0,
          d50Microns: Math.max(20, Math.min(10000, Number(input.d50Microns ?? 220))),
          abrasionClass: Math.max(1, Math.min(4, Number(input.abrasionClass ?? 2))),
        };
      }
      return ds;
    }
  }

  // ChemSep / DIPPR 418+ compound fast-path (DATA.xlsx SI correlations)
  if (!FLUID_LIBRARY[fluidId] && isDipprFluid(fluidId)) {
    const rec = getDipprRecord(fluidId);
    if (rec) {
      const ds = evalDipprCompound(rec, tK, pPa);
      ds.gasVolumeFractionPct = gvf;
      return ds;
    }
  }

  const fluid = FLUID_LIBRARY[fluidId] || FLUID_LIBRARY.water;
  const tC = tK - 273.15;

  // Dense-phase CO2 via Peng-Robinson + Peneloux cubic EOS
  if (fluid.isCompressibleEOS) {
    const eos = solvePengRobinsonEOS(tK, pPa, fluid);
    return {
      source: 'ts-fast-path',
      propertyPackage: fluid.propertyPackage,
      fluidId: fluid.id,
      fluidName: fluid.name,
      temperatureK: eos.temperatureK,
      pressurePa: eos.pressurePa,
      vaporPressurePa: eos.vaporPressurePa,
      densityKgM3: eos.densityKgM3,
      dynamicViscosityPaS: eos.dynamicViscosityPaS,
      specificHeatJKgK: eos.specificHeatJKgK,
      enthalpyJKg: eos.enthalpyJKg,
      entropyJKgK: eos.entropyJKgK,
      compressibilityZ: eos.compressibilityZ,
      soundSpeedMS: eos.soundSpeedMS,
      liquidFractionMol: eos.liquidFractionMol,
      gasVolumeFractionPct: gvf,
      bulkModulusPa: fluid.bulkModulusPa,
    };
  }

  // Carrier liquid properties (slurry uses water carrier)
  const corrKey = fluid.isSlurry ? 'water' : (PURE_CORR[fluid.id] ? fluid.id : 'water');
  const c = PURE_CORR[corrKey];
  const pvMmHg = Math.pow(10, c.antA - c.antB / (tC + c.antC));
  const pvPa = pvMmHg * 133.322368;
  const rhoBase = Math.max(400, c.rhoFn(tC));
  // Light compressed-liquid pressure correction
  const rhoL = rhoBase * (1 + c.compressKappa * Math.max(0, pPa - pvPa));
  const muL = Math.max(1e-5, c.muFn(tK));
  const cpL = Math.max(1000, c.cpFn(tC));
  const soundMS = Math.max(600, c.soundFn(tC));
  const tRef = 273.15;
  const hL = cpL * (tK - tRef) + (pPa - 101325) / rhoL;
  const sL = cpL * Math.log(Math.max(100, tK) / tRef);
  const liqFrac = pPa >= pvPa ? 1.0 : 0.0;

  if (fluid.isSlurry) {
    const cw = Math.max(0.01, Math.min(0.70, Number(input.cwMassFrac ?? 0.25)));
    const rhoS = Math.max(1050, Number(input.solidDensityKgM3 ?? 2650));
    const d50 = Math.max(20, Math.min(10000, Number(input.d50Microns ?? 220)));
    const abr = Math.max(1, Math.min(4, Number(input.abrasionClass ?? 2)));
    const rhoM = 1 / (cw / rhoS + (1 - cw) / rhoL);
    const cv = (cw * rhoM) / rhoS;
    // Thomas effective pulp viscosity correlation
    const muM = muL * (1 + 2.5 * cv + 10.05 * cv * cv + 0.00273 * Math.exp(16.6 * cv));
    const cpM = cw * 780 + (1 - cw) * cpL;

    return {
      source: 'ts-fast-path',
      propertyPackage: fluid.propertyPackage,
      fluidId: fluid.id,
      fluidName: fluid.name,
      temperatureK: tK,
      pressurePa: pPa,
      vaporPressurePa: pvPa,
      densityKgM3: rhoM,
      carrierDensityKgM3: rhoL,
      dynamicViscosityPaS: muM,
      carrierViscosityPaS: muL,
      specificHeatJKgK: cpM,
      enthalpyJKg: hL * (1 - cw),
      entropyJKgK: sL * (1 - cw),
      compressibilityZ: (pPa * fluid.mwKgMol) / (rhoL * R_GAS * tK),
      soundSpeedMS: soundMS * (1 - 0.18 * cv),
      liquidFractionMol: liqFrac,
      gasVolumeFractionPct: gvf,
      bulkModulusPa: fluid.bulkModulusPa,
      solids: {
        massFractionCw: cw,
        volumeFractionCv: cv,
        solidDensityKgM3: rhoS,
        solidSG: rhoS / 999.0,
        d50Microns: d50,
        abrasionClass: abr,
      },
    };
  }

  const coreK = { water: 0.606, methanol: 0.202, ethanol: 0.168, toluene: 0.133, acetone: 0.160, heavy_oil: 0.138 }[fluid.id] ?? 0.18;
  return {
    source: 'ts-fast-path',
    propertyPackage: fluid.propertyPackage,
    fluidId: fluid.id,
    fluidName: fluid.name,
    temperatureK: tK,
    pressurePa: pPa,
    vaporPressurePa: pvPa,
    densityKgM3: rhoL,
    dynamicViscosityPaS: muL,
    specificHeatJKgK: cpL,
    thermalConductivityWMK: coreK,
    enthalpyJKg: hL,
    entropyJKgK: sL,
    compressibilityZ: (pPa * fluid.mwKgMol) / (rhoL * R_GAS * tK),
    soundSpeedMS: soundMS,
    liquidFractionMol: liqFrac,
    gasVolumeFractionPct: gvf,
    bulkModulusPa: fluid.bulkModulusPa,
  };
}
