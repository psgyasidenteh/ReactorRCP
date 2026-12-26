/**
 * Fogler First-Principles Chemical Reactor Kinetics & Thermodynamics Engine.
 *
 * Implements coupled mole, stoichiometry, equilibrium & energy balances from:
 *   H. Scott Fogler, "Elements of Chemical Reaction Engineering" (Ch. 2, 4, 6, 11, 12, 13)
 *
 * Coupled directly to ReactorRCP's DIPPR/ChemSep SI property packages:
 *   - Kirchhoff's Law:  ΔH_rxn(T) = ΔH°_rxn(298) + ΔCp(T) · (T - 298.15)
 *   - Van 't Hoff:      K_eq(T) = K_eq(298) · exp[-(ΔH°_rxn / R) · (1/T - 1/298.15)]
 *   - Activity Coupling: K_c(T) = K_eq(T) / Π(γ_i^ν_i)   (NRTL / Scatchard-Hildebrand)
 *   - Arrhenius:        k(T) = k_ref · exp[-(E_a / R) · (1/T - 1/T_ref)]
 *
 * Solves all 4 reactor configurations via RK4 & bisection:
 *   - Batch Reactor:          dX/dt = (-r_A) / C_A0;   dT/dt = [UA(Tj-T) + (-r_A V)(-ΔH)] / Σ(N_i Cp_i)
 *   - Semi-Batch / Fed-Batch: dV/dt = v_0;  dN_i/dt = F_i0 + ν_i(-r_A)V;  dT/dt incl. cold feed term
 *   - Continuous CSTR:        V = F_A0·X / (-r_A); transient startup dC_i/dt = (C_i0-C_i)/τ + ν_i(-r_A)
 *   - Reflux Batch:           Batch RK4 with VLE Bubble-Point clamping at T_bub(P) → Q_cond(t)
 *
 * Plus comparative Volume-Domain Design Curves:
 *   - X_CSTR(V) vs X_PFR(V) vs X_Batch(V) / X_SemiBatch(V) and Levenspiel F_A0/(-r_A).
 */

import { evalDipprCompound } from '../thermo/dipprEvaluator.js';

const R_GAS = 8.314462618; // J/(mol·K)

const SPECIES_COLORS = [
  '#18181b', // limiting reactant A (ink)
  '#0891b2', // co-reactant B (cyan)
  '#15803d', // primary product C (green)
  '#d97706', // product D (amber)
  '#7c3aed', // extra species (violet)
  '#dc2626', // overflow (red)
];

export const REACTION_KINETICS = Object.freeze({
  acetic_anhydride_hydrolysis:     { eaKjMol: 45.2, orderA: 1, orderB: 1, reversible: false, tRefC: 55,  tauRefHr: 1.5, convRefPct: 95 },
  ethyl_acetate_esterification:    { eaKjMol: 62.5, orderA: 1, orderB: 1, reversible: true,  tRefC: 75,  tauRefHr: 2.0, convRefPct: 68 },
  methyl_acetate_esterification:   { eaKjMol: 58.0, orderA: 1, orderB: 1, reversible: true,  tRefC: 60,  tauRefHr: 1.8, convRefPct: 70 },
  isopropyl_acetate_esterification:{ eaKjMol: 64.0, orderA: 1, orderB: 1, reversible: true,  tRefC: 82,  tauRefHr: 2.5, convRefPct: 66 },
  nitrobenzene_hydrogenation:      { eaKjMol: 54.0, orderA: 1, orderB: 0, reversible: false, tRefC: 120, tauRefHr: 3.5, convRefPct: 98 },
  benzene_nitration:               { eaKjMol: 71.0, orderA: 1, orderB: 1, reversible: false, tRefC: 55,  tauRefHr: 2.5, convRefPct: 96 },
  maleic_anhydride_hydrolysis:     { eaKjMol: 48.0, orderA: 1, orderB: 1, reversible: false, tRefC: 65,  tauRefHr: 1.5, convRefPct: 94 },
  benzene_hydrogenation:           { eaKjMol: 60.0, orderA: 1, orderB: 0, reversible: false, tRefC: 160, tauRefHr: 3.0, convRefPct: 92 },
  ethylbenzene_dehydrogenation:    { eaKjMol: 91.0, orderA: 1, orderB: 0, reversible: true,  tRefC: 195, tauRefHr: 2.0, convRefPct: 68 },
  cumene_alkylation:               { eaKjMol: 68.0, orderA: 1, orderB: 0, reversible: false, tRefC: 135, tauRefHr: 2.5, convRefPct: 90 },
  toluene_hda:                     { eaKjMol: 85.0, orderA: 1, orderB: 0, reversible: false, tRefC: 175, tauRefHr: 3.0, convRefPct: 75 },
  ethylene_oxide_hydration:        { eaKjMol: 76.0, orderA: 1, orderB: 1, reversible: false, tRefC: 90,  tauRefHr: 2.5, convRefPct: 97 },
  propylene_carbonate_co2:         { eaKjMol: 66.0, orderA: 1, orderB: 0, reversible: false, tRefC: 115, tauRefHr: 4.0, convRefPct: 92 },
  mma_esterification:              { eaKjMol: 65.0, orderA: 1, orderB: 1, reversible: true,  tRefC: 75,  tauRefHr: 3.0, convRefPct: 72 },
  ethylene_carbonate_co2:          { eaKjMol: 63.0, orderA: 1, orderB: 0, reversible: false, tRefC: 110, tauRefHr: 3.5, convRefPct: 94 },
  dme_dehydration:                 { eaKjMol: 82.0, orderA: 2, orderB: 0, reversible: true,  tRefC: 140, tauRefHr: 2.0, convRefPct: 74 },
});

const DEFAULT_KINETICS = Object.freeze({
  eaKjMol: 58.0,
  orderA: 1,
  orderB: 1,
  reversible: false,
  tRefC: 65,
  tauRefHr: 2.0,
  convRefPct: 90,
});

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function isGasSpecies(rec) {
  const nm = (rec?.name || '').toLowerCase();
  return nm === 'hydrogen' || nm === 'carbon dioxide' || nm === 'methane' || nm === 'nitrogen' || (rec?.tb && rec.tb < 245);
}

/**
 * Extracts liquid-phase activity correction factor K_gamma = prod(gamma_i ^ nu_i)
 * when the active ChemSep property package reports activity coefficients.
 */
function extractActivityRatio(stream, species) {
  const pkgComps = stream?.thermoPackage?.components;
  const gammas = stream?.thermoPackage?.gammas;
  if (!pkgComps && !gammas) return 1.0;

  let lnKg = 0;
  for (const sp of species) {
    let g = 1.0;
    if (Array.isArray(gammas) && Number.isFinite(gammas[sp.feedIndex])) {
      g = gammas[sp.feedIndex];
    } else if (Array.isArray(pkgComps)) {
      const hit = pkgComps.find((c) => c.id === sp.id || c.name === sp.name);
      if (hit && Number.isFinite(hit.gamma)) g = hit.gamma;
    }
    g = clamp(g, 0.1, 10.0);
    lnKg += sp.nu * Math.log(g);
  }
  return clamp(Math.exp(lnKg), 0.1, 10.0);
}

/**
 * Evaluates Kirchhoff ΔH_rxn(T) and Van 't Hoff K_eq(T) in SI units.
 */
function computeRxnThermoAtT({ species, stoichThermo, tempK, pressPa, stream, reversibleFlag }) {
  const dH298 = stoichThermo && Number.isFinite(stoichThermo.deltaHrxnKjMol)
    ? stoichThermo.deltaHrxnKjMol * 1000
    : -45000;
  const dG298 = stoichThermo && Number.isFinite(stoichThermo.deltaGrxnKjMol)
    ? stoichThermo.deltaGrxnKjMol * 1000
    : -35000;

  // ΔCp(T) = Σ ν_i · Cp_molar,i(T)  [J/(mol·K)]
  let dCp = 0;
  let cpValid = 0;
  for (const sp of species) {
    if (!sp.rec) continue;
    try {
      const st = evalDipprCompound(sp.rec, tempK, pressPa);
      const cpMol = st.specificHeatJKgK * (st.mwKgMol || 0.05);
      if (Number.isFinite(cpMol) && cpMol > 0) {
        dCp += sp.nu * cpMol;
        cpValid++;
      }
    } catch (_) {}
  }
  if (cpValid < species.length) dCp = 0;

  const dHT = dH298 + dCp * (tempK - 298.15); // Kirchhoff [J/mol]
  // Bound K only after the temperature correction: strongly exergonic reactions have ln K(298) >> 40
  const lnK298 = -dG298 / (R_GAS * 298.15);
  const lnKT = clamp(lnK298 - (dH298 / R_GAS) * (1 / Math.max(100, tempK) - 1 / 298.15), -40, 40);
  const kEqT = Math.exp(lnKT);
  const kGamma = extractActivityRatio(stream, species);
  const kCT = clamp(kEqT / kGamma, 1e-12, 1e18);

  // Respect thermodynamic reversibility if flag set OR K_eq is modest
  const isReversible = Boolean(reversibleFlag || kCT < 2e4);
  return {
    deltaH298KjMol: dH298 / 1000,
    deltaG298KjMol: dG298 / 1000,
    deltaCpJKmol: dCp,
    deltaHTKjMol: dHT / 1000,
    kEq298: Math.exp(clamp(lnK298, -40, 40)),
    kEqT,
    kGamma,
    kCT,
    isReversible,
  };
}

/**
 * Computes equilibrium conversion X_e(T) via bisection for the stoichiometric table.
 */
function solveEquilibriumConversion(species, cA0, kCT, isReversible, orderA, orderB) {
  if (!isReversible || kCT > 1e6) return 0.999;

  const reactants = species.filter((s) => s.nu < 0 && !s.isGas);
  const products = species.filter((s) => s.nu > 0);
  if (!products.length || !reactants.length) return 0.999;

  // Max conversion before any liquid reactant hits 0
  let xMax = 0.9999;
  for (const r of reactants) {
    if (r.c0 > 0) {
      xMax = Math.min(xMax, r.c0 / (Math.abs(r.nu) * Math.max(1e-9, cA0)) * 0.9999);
    }
  }
  xMax = clamp(xMax, 0.05, 0.9999);

  const fEq = (X) => {
    let prodTerm = 1.0;
    for (const p of products) {
      const cp = Math.max(1e-12, p.c0 + p.nu * cA0 * X);
      prodTerm *= Math.pow(cp, p.nu);
    }
    let reactTerm = 1.0;
    for (const r of reactants) {
      const cr = Math.max(1e-12, r.c0 + r.nu * cA0 * X);
      reactTerm *= Math.pow(cr, Math.abs(r.nu));
    }
    // For reactions with stoichiometric powers matching concentration ratio:
    // K_c = prodTerm / reactTerm  =>  f(X) = prodTerm - K_c * reactTerm
    return prodTerm - kCT * reactTerm;
  };

  if (fEq(1e-5) >= 0) return 0.01;
  if (fEq(xMax) <= 0) return Math.min(0.999, xMax);

  let lo = 1e-5;
  let hi = xMax;
  for (let i = 0; i < 48; i++) {
    const mid = 0.5 * (lo + hi);
    if (fEq(mid) > 0) hi = mid;
    else lo = mid;
  }
  return clamp(0.5 * (lo + hi), 0.01, 0.999);
}

/**
 * Evaluates normalized rate factor g(C, T) such that (-r_A) = k(T) * g(C, T) [mol/(L·s)].
 */
function evalRateFactorFromConc(concArr, species, idxA, idxB, kCT, isReversible, orderA, orderB, cA0) {
  const cA = Math.max(0, concArr[idxA]);
  if (cA <= 1e-10) return 0;

  let fwd = Math.pow(cA, orderA);
  if (idxB >= 0 && orderB > 0) {
    const spB = species[idxB];
    const cB = spB.isGas ? Math.max(0.05 * cA0, spB.c0) : Math.max(0, concArr[idxB]);
    if (cB <= 1e-10) return 0;
    fwd *= Math.pow(cB, orderB);
  }

  let rev = 0;
  if (isReversible && kCT < 1e6) {
    const products = species.filter((s) => s.nu > 0);
    if (products.length) {
      let prodPow = 1.0;
      for (const p of products) {
        const cp = Math.max(0, concArr[p.idx]);
        prodPow *= Math.pow(cp, p.nu);
      }
      // Match concentration power scaling when orderA/B differ slightly from stoichiometry
      rev = prodPow / Math.max(1e-12, kCT);
    }
  }
  return Math.max(0, fwd - rev);
}

function concFromConversion(species, cA0, X) {
  return species.map((s) => {
    if (s.isGas && s.nu < 0) return Math.max(0, s.c0);
    return Math.max(0, s.c0 + s.nu * cA0 * X);
  });
}

function evalRateFactorFromX(X, ctx, kCTOverride = null) {
  const conc = concFromConversion(ctx.species, ctx.cA0, clamp(X, 0, ctx.xLimit));
  const kC = kCTOverride ?? ctx.kCT;
  return evalRateFactorFromConc(conc, ctx.species, ctx.idxA, ctx.idxB, kC, ctx.isReversible, ctx.orderA, ctx.orderB, ctx.cA0);
}

function solveCstrXForVolume(volL, v0LS, ctx, kRefOverride = null) {
  if (volL <= 0 || v0LS <= 0) return 0;
  const k = kRefOverride ?? ctx.kT;
  const tauS = volL / v0LS;
  const lhs = (x) => x;
  const rhs = (x) => (tauS * k * evalRateFactorFromX(x, ctx)) / Math.max(1e-9, ctx.cA0);
  // Solve x - rhs(x) = 0; monotonic increasing for positive orders
  const f = (x) => lhs(x) - rhs(x);
  const xHi = Math.min(ctx.xEq * 0.9999, ctx.xLimit);
  if (f(0) >= 0) return 0;
  if (f(xHi) <= 0) return xHi;
  let lo = 0;
  let hi = xHi;
  for (let i = 0; i < 48; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  return clamp(0.5 * (lo + hi), 0, xHi);
}

function integratePfrXToVolume(volL, fA0MolS, ctx, steps = 40) {
  if (volL <= 0 || fA0MolS <= 0) return 0;
  const h = volL / steps;
  let X = 0;
  const xCap = Math.min(ctx.xEq * 0.9995, ctx.xLimit);
  const dXdV = (x) => {
    const rate = ctx.kT * evalRateFactorFromX(x, ctx);
    return rate / Math.max(1e-12, fA0MolS);
  };
  for (let i = 0; i < steps; i++) {
    if (X >= xCap) { X = xCap; break; }
    const k1 = dXdV(X);
    const k2 = dXdV(clamp(X + 0.5 * h * k1, 0, xCap));
    const k3 = dXdV(clamp(X + 0.5 * h * k2, 0, xCap));
    const k4 = dXdV(clamp(X + h * k3, 0, xCap));
    X = clamp(X + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4), 0, xCap);
  }
  return X;
}

function integrateRequiredPfrVolL(xTarget, fA0MolS, ctx, steps = 80) {
  const xT = clamp(xTarget, 0.01, Math.min(ctx.xEq * 0.97, ctx.xLimit * 0.97));
  const dx = xT / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const xm = (i + 0.5) * dx;
    const rate = Math.max(1e-9, ctx.kT * evalRateFactorFromX(xm, ctx));
    sum += (fA0MolS / rate) * dx;
  }
  return sum;
}

function buildSpeciesMap(concArr, species) {
  const out = {};
  for (const sp of species) {
    out[sp.key] = Math.max(0, concArr[sp.idx] || 0);
  }
  return out;
}

const JACKET_CONTROL_BAND_K = 3;

/**
 * Jacket temperature delivered by a proportional reactor-temperature controller. The jacket is
 * tempered between the setpoint (no demand) and the utility temperature (full demand), so cooling
 * eases off once the batch reaches setpoint and heating eases off once it is hot.
 */
export function controlledJacketTempC(tempC, setpointC, utilityC) {
  const dir = utilityC <= setpointC ? 1 : -1;
  const demand = clamp((dir * (tempC - setpointC)) / JACKET_CONTROL_BAND_K, 0, 1);
  return setpointC + demand * (utilityC - setpointC);
}

const MAX_STEP_DT_K = 0.5;   // temperature change allowed per integration step
const MAX_STEP_DX = 0.005;   // conversion change allowed per integration step
const MIN_STEP_FRACTION = 1 / 1000; // of an output interval, bounds the work per interval

/**
 * Adaptive step (s): resolves the jacket control loop, and keeps temperature and conversion changes
 * small through an exotherm. Fixed steps overshoot a fast exotherm by well over 100 K.
 */
function adaptiveStepS({ remainingS, intervalS, uaWK, heatCapJK, setpointC, utilityC, dTdt, dXdt }) {
  const loopRate = (uaWK / heatCapJK) * (1 + Math.abs(setpointC - utilityC) / JACKET_CONTROL_BAND_K);
  const h = Math.min(
    0.3 / Math.max(1e-12, loopRate),
    MAX_STEP_DT_K / Math.max(1e-12, Math.abs(dTdt)),
    MAX_STEP_DX / Math.max(1e-12, Math.abs(dXdt)),
  );
  return Math.min(remainingS, Math.max(h, intervalS * MIN_STEP_FRACTION));
}

/**
 * Main Fogler first-principles reactor solver.
 */
export function solveFoglerReactorKinetics({
  recipeMeta,
  fogler,
  stoichList = [],
  feedComps = [],
  stream,
  stoichThermo,
  inputs,
  optimalModel,
  mixing,
}) {
  const kin = REACTION_KINETICS[recipeMeta?.id] || DEFAULT_KINETICS;
  const { batchL, convPct, cycleHr, feedTempC, reactorTempC, pressBarAbs, jacketTempC } = inputs;
  const tempK = reactorTempC + 273.15;
  const pressPa = pressBarAbs * 1e5;
  const tRefK = (kin.tRefC ?? reactorTempC) + 273.15;
  const eaJMol = kin.eaKjMol * 1000;

  // Deduplicate species from stoichiometry
  const spRaw = [];
  const seen = new Set();
  for (const item of stoichList) {
    if (!item?.rec || seen.has(item.rec.id)) continue;
    seen.add(item.rec.id);
    spRaw.push({ rec: item.rec, rawCoeff: Number(item.coeff) });
  }
  if (!spRaw.length) {
    return null;
  }

  // Feed mole fractions normalized
  const sumX = feedComps.reduce((a, c) => a + Math.max(0, Number(c.moleFrac || 0)), 0) || 1;
  const rhoKgM3 = Math.max(200, stream?.densityKgM3 || 900);
  const mwMixKgMol = Math.max(0.012, stream?.mwKgMol || 0.05);
  const batchKg = (batchL / 1000) * rhoKgM3;
  const totalFeedMol = batchKg / mwMixKgMol;

  const feedById = new Map();
  feedComps.forEach((fc, i) => {
    if (fc?.rec) feedById.set(fc.rec.id, { x: Math.max(0, Number(fc.moleFrac || 0)) / sumX, feedIndex: i });
  });

  // Identify limiting liquid reactant A
  const reactantsRaw = spRaw.filter((s) => s.rawCoeff < 0);
  const liquidReacts = reactantsRaw.filter((s) => !isGasSpecies(s.rec) && feedById.has(s.rec.id));
  const candA = liquidReacts.length ? liquidReacts : reactantsRaw;
  let limItem = candA[0] || spRaw[0];
  let bestRatio = Infinity;
  for (const item of candA) {
    const f = feedById.get(item.rec.id);
    if (!f) continue;
    const nAvail = totalFeedMol * f.x;
    const ratio = nAvail / Math.abs(item.rawCoeff);
    if (ratio < bestRatio) {
      bestRatio = ratio;
      limItem = item;
    }
  }
  const limScale = Math.max(1e-6, Math.abs(limItem.rawCoeff));

  // Build normalized species table (nu_A = -1)
  const species = spRaw.map((item, idx) => {
    const f = feedById.get(item.rec.id);
    const x = f ? f.x : 0;
    const n0 = totalFeedMol * x;
    const c0 = n0 / Math.max(1, batchL); // mol/L
    const nu = item.rawCoeff / limScale;
    const label = item.rec.formula || item.rec.name;
    const isLim = item.rec.id === limItem.rec.id;
    return {
      idx,
      id: item.rec.id,
      key: `${item.rec.id}_${idx}`,
      name: item.rec.name,
      label: label.length > 10 ? item.rec.name.slice(0, 9) : label,
      formula: item.rec.formula || item.rec.name,
      rec: item.rec,
      nu,
      role: isLim ? 'A' : (nu < 0 ? 'B' : 'P'),
      isGas: isGasSpecies(item.rec),
      feedIndex: f ? f.feedIndex : -1,
      n0Mol: n0,
      c0,
      color: SPECIES_COLORS[idx % SPECIES_COLORS.length],
    };
  });

  const idxA = species.findIndex((s) => s.role === 'A');
  const idxB = species.findIndex((s) => s.role === 'B');
  const cA0 = Math.max(0.01, species[idxA]?.c0 || 1.0);

  // Max conversion bounded by limiting non-gas reactants
  let xLimit = 0.999;
  for (const s of species) {
    if (s.nu < 0 && !s.isGas && s.c0 > 0) {
      xLimit = Math.min(xLimit, (s.c0 / (Math.abs(s.nu) * cA0)) * 0.999);
    }
  }
  xLimit = clamp(xLimit, 0.1, 0.999);

  // Thermodynamics at operating T and reference T
  const thermoAtT = computeRxnThermoAtT({
    species, stoichThermo, tempK, pressPa, stream, reversibleFlag: kin.reversible,
  });
  const thermoAtRef = computeRxnThermoAtT({
    species, stoichThermo, tempK: tRefK, pressPa, stream, reversibleFlag: kin.reversible,
  });

  const xEqT = solveEquilibriumConversion(species, cA0, thermoAtT.kCT, thermoAtT.isReversible, kin.orderA, kin.orderB);
  const xEqRef = solveEquilibriumConversion(species, cA0, thermoAtRef.kCT, thermoAtRef.isReversible, kin.orderA, kin.orderB);

  // Calibrate k_ref at (T_ref, tauRefHr) from the Fogler Batch/PFR integral so rate responds strictly to Arrhenius T
  const refCtx = {
    species, idxA, idxB, cA0, xLimit,
    xEq: xEqRef, kCT: thermoAtRef.kCT, isReversible: thermoAtRef.isReversible,
    orderA: kin.orderA, orderB: kin.orderB,
  };
  const xCalTarget = clamp((kin.convRefPct / 100) * 0.995, 0.12, Math.min(xEqRef * 0.94, xLimit * 0.97));
  const simpsN = 60;
  const dxCal = xCalTarget / simpsN;
  let intVal = 0;
  for (let i = 0; i < simpsN; i++) {
    const xm = (i + 0.5) * dxCal;
    const g = Math.max(1e-7, evalRateFactorFromX(xm, refCtx));
    intVal += (cA0 / g) * dxCal;
  }
  const tauRefS = Math.max(300, (kin.tauRefHr || 2.0) * 3600);
  const kRef = clamp(intVal / tauRefS, 1e-9, 1e3); // (L/mol)^(n-1) / s
  const kT = clamp(kRef * Math.exp(-(eaJMol / R_GAS) * (1 / Math.max(150, tempK) - 1 / tRefK)), 1e-12, 1e5);

  const ctx = {
    species, idxA, idxB, cA0, xLimit, xEq: xEqT,
    kCT: thermoAtT.kCT, isReversible: thermoAtT.isReversible,
    orderA: kin.orderA, orderB: kin.orderB, kT,
  };

  // Thermal parameters for coupled energy balance
  const uWM2K = mixing?.uCalcWM2K || 350;
  const uaRatedWK = Math.max(50, uWM2K * (optimalModel?.heating_area_m2 || 2.5));
  const uaWK = Math.max(50, uWM2K * (mixing?.vesselAreaM2 || optimalModel?.heating_area_m2 || 2.5));
  const jacketAt = (tC) => controlledJacketTempC(tC, reactorTempC, jacketTempC);
  const cpMixJKgK = Math.max(600, stream?.specificHeatJKgK || 2000);
  const heatCapJK = Math.max(5000, batchKg * cpMixJKgK);
  const dHJMol = thermoAtT.deltaHTKjMol * 1000;
  const tBubC = stream?.thermoPackage?.bubblePointK ? stream.thermoPackage.bubblePointK - 273.15 : null;
  const vNomL = Math.max(batchL, Number(optimalModel?.nominal_capacity_l || batchL));

  const foglerId = fogler?.id || 'batch';
  const nPts = 61;
  const timeSeries = [];

  // Shared design equation descriptor
  const equations = {
    batch: 't = C_A0 ∫₀ˣ dX / (−r_A)   |   dT/dt = [UA(T_j − T) + (−r_A V)(−ΔH_rxn)] / ΣN_i C_pi',
    semibatch: 'dN_i/dt = F_i0 + ν_i(−r_A)V   |   dV/dt = v₀   |   dT/dt incl. cold dosing',
    cstr: 'V = F_A0 · X / (−r_A)   |   τ = V / v₀   |   Startup: dC_i/dt = (C_i0 − C_i)/τ + ν_i(−r_A)',
    reflux_batch: 't = C_A0 ∫₀ˣ dX / (−r_A)   |   T ≤ T_bub(P), Q_cond = max(0, Q_rxn − UAΔT)',
  };

  const tCycleS = Math.max(300, cycleHr * 3600);
  let xFinal = 0;
  let xSsCstr = 0;
  let tauHr = cycleHr;
  let peakTempC = reactorTempC;
  let peakQRxnKw = 0;
  let peakQCondKw = 0;
  let tEndHr = cycleHr;

  if (foglerId === 'batch' || foglerId === 'reflux_batch') {
    const dt = tCycleS / (nPts - 1);
    let xIso = 0;
    let xDyn = 0;
    let tDynC = reactorTempC;
    const isReflux = foglerId === 'reflux_batch';

    for (let i = 0; i < nPts; i++) {
      const tS = i * dt;
      const tHr = tS / 3600;
      const concIso = concFromConversion(species, cA0, xIso);
      const rateIso = kT * evalRateFactorFromConc(concIso, species, idxA, idxB, thermoAtT.kCT, thermoAtT.isReversible, kin.orderA, kin.orderB, cA0);
      const kDyn = clamp(kRef * Math.exp(-(eaJMol / R_GAS) * (1 / Math.max(150, tDynC + 273.15) - 1 / tRefK)), 1e-12, 1e5);
      const concDyn = concFromConversion(species, cA0, xDyn);
      const rateDyn = kDyn * evalRateFactorFromConc(concDyn, species, idxA, idxB, thermoAtT.kCT, thermoAtT.isReversible, kin.orderA, kin.orderB, cA0);
      const qRxnKw = (rateDyn * batchL * (-dHJMol)) / 1000; // +ve = exothermic heat release
      const qJktKw = (uaWK * (tDynC - jacketAt(tDynC))) / 1000;  // +ve = removed by jacket
      const qCondKw = (isReflux && tBubC !== null && tDynC >= tBubC - 0.1) ? Math.max(0, qRxnKw - qJktKw) : 0;

      if (tDynC > peakTempC) peakTempC = tDynC;
      if (Math.abs(qRxnKw) > Math.abs(peakQRxnKw)) peakQRxnKw = qRxnKw;
      if (qCondKw > peakQCondKw) peakQCondKw = qCondKw;

      timeSeries.push({
        tHr,
        X: xIso,
        Xdyn: xDyn,
        accum: 1 - xDyn,
        tempC: tDynC,
        volL: batchL,
        rateMolLS: rateIso,
        qRxnKw,
        qJacketKw: qJktKw,
        qCondKw,
        conc: buildSpeciesMap(concIso, species),
      });

      if (i < nPts - 1) {
        // RK4 isothermal X
        const fIso = (x) => (kT * evalRateFactorFromX(x, ctx)) / cA0;
        const k1 = fIso(xIso);
        const k2 = fIso(clamp(xIso + 0.5 * dt * k1, 0, Math.min(xEqT, xLimit)));
        const k3 = fIso(clamp(xIso + 0.5 * dt * k2, 0, Math.min(xEqT, xLimit)));
        const k4 = fIso(clamp(xIso + dt * k3, 0, Math.min(xEqT, xLimit)));
        xIso = clamp(xIso + (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4), 0, Math.min(xEqT, xLimit));

        // RK4 coupled non-isothermal (Xdyn, tDynC)
        const dDyn = (x, tC) => {
          const kk = clamp(kRef * Math.exp(-(eaJMol / R_GAS) * (1 / Math.max(150, tC + 273.15) - 1 / tRefK)), 1e-12, 1e5);
          const th = computeRxnThermoAtT({ species, stoichThermo, tempK: tC + 273.15, pressPa, stream, reversibleFlag: kin.reversible });
          // No further reaction, and so no further heat, once conversion reaches its limit
          const r = x >= Math.min(xEqT, xLimit) ? 0 : kk * evalRateFactorFromX(x, ctx, th.kCT);
          const dx = r / cA0;
          const qR = r * batchL * (-th.deltaHTKjMol * 1000); // W released if exothermic
          const qRem = uaWK * (tC - jacketAt(tC));
          let dT = (qR - qRem) / heatCapJK;
          if (isReflux && tBubC !== null && tC >= tBubC && dT > 0) dT = 0;
          return [dx, dT];
        };
        let left = dt;
        while (left > 1e-9 * dt) {
          const [ax1, at1] = dDyn(xDyn, tDynC);
          const h = adaptiveStepS({
            remainingS: left, intervalS: dt, uaWK, heatCapJK,
            setpointC: reactorTempC, utilityC: jacketTempC, dTdt: at1, dXdt: ax1,
          });
          left -= h;
          const [ax2, at2] = dDyn(clamp(xDyn + 0.5 * h * ax1, 0, xLimit), clamp(tDynC + 0.5 * h * at1, jacketTempC - 30, reactorTempC + 260));
          const [ax3, at3] = dDyn(clamp(xDyn + 0.5 * h * ax2, 0, xLimit), clamp(tDynC + 0.5 * h * at2, jacketTempC - 30, reactorTempC + 260));
          const [ax4, at4] = dDyn(clamp(xDyn + h * ax3, 0, xLimit), clamp(tDynC + h * at3, jacketTempC - 30, reactorTempC + 260));
          xDyn = clamp(xDyn + (h / 6) * (ax1 + 2 * ax2 + 2 * ax3 + ax4), 0, Math.min(xEqT, xLimit));
          tDynC = clamp(tDynC + (h / 6) * (at1 + 2 * at2 + 2 * at3 + at4), Math.min(jacketTempC, feedTempC) - 15, isReflux && tBubC !== null ? tBubC : reactorTempC + 260);
        }
      }
    }
    xFinal = timeSeries[timeSeries.length - 1].X;
  } else if (foglerId === 'semibatch') {
    // Semi-batch: start at 55% volume containing limiting A; dose co-reactant B over first 70% of cycle
    const tDoseS = 0.70 * tCycleS;
    const v0L = 0.55 * batchL;
    const vAddL = 0.45 * batchL;
    const vDotLS = vAddL / tDoseS;
    const dt = tCycleS / (nPts - 1);

    // Initial moles N_i(0)
    const nInit = species.map((s) => (s.role === 'B' && !s.isGas ? 0 : s.c0 * batchL));
    const nDoseRate = species.map((s) => (s.role === 'B' && !s.isGas ? (s.c0 * batchL) / tDoseS : 0));
    const totalNA0 = Math.max(1e-6, species[idxA].c0 * batchL);

    // Fraction of the full charge that could still react if dosing stopped now (Stoessel accumulation):
    // limited by whichever of A and the co-reactants present in the vessel runs out first.
    const accumulation = (moles) => {
      let avail = moles[idxA];
      for (const s of species) {
        if (s.nu >= 0 || s.idx === idxA) continue;
        const held = s.isGas ? s.c0 * batchL : moles[s.idx];
        avail = Math.min(avail, held / Math.abs(s.nu));
      }
      return clamp(avail / totalNA0, 0, 1);
    };

    let N = nInit.slice();
    let V = v0L;
    let tDynC = reactorTempC;

    for (let i = 0; i < nPts; i++) {
      const tS = i * dt;
      const tHr = tS / 3600;
      const conc = N.map((nm, idx) => (species[idx].isGas ? species[idx].c0 : Math.max(0, nm / Math.max(1, V))));
      const X = clamp((totalNA0 - N[idxA]) / totalNA0, 0, Math.min(xEqT, xLimit));
      const rate = kT * evalRateFactorFromConc(conc, species, idxA, idxB, thermoAtT.kCT, thermoAtT.isReversible, kin.orderA, kin.orderB, cA0);
      const qRxnKw = (rate * V * (-dHJMol)) / 1000;
      const uaNow = uaRatedWK * Math.pow(clamp(V / vNomL, 0.2, 1.2), 0.8);
      const qJktKw = (uaNow * (tDynC - jacketAt(tDynC))) / 1000;

      if (tDynC > peakTempC) peakTempC = tDynC;
      if (Math.abs(qRxnKw) > Math.abs(peakQRxnKw)) peakQRxnKw = qRxnKw;

      timeSeries.push({
        tHr,
        X,
        Xdyn: X,
        accum: accumulation(N),
        tempC: tDynC,
        volL: V,
        rateMolLS: rate,
        qRxnKw,
        qJacketKw: qJktKw,
        qCondKw: 0,
        conc: buildSpeciesMap(conc, species),
      });

      if (i < nPts - 1) {
        let left = dt;
        while (left > 1e-9 * dt) {
          const ts = tS + (dt - left);
          const dosing = ts < tDoseS ? 1 : 0;
          const dV = dosing * vDotLS;
          const cNow = N.map((nm, idx) => (species[idx].isGas ? species[idx].c0 : Math.max(0, nm / Math.max(1, V))));
          const kk = clamp(kRef * Math.exp(-(eaJMol / R_GAS) * (1 / Math.max(150, tDynC + 273.15) - 1 / tRefK)), 1e-12, 1e5);
          let r = kk * evalRateFactorFromConc(cNow, species, idxA, idxB, thermoAtT.kCT, thermoAtT.isReversible, kin.orderA, kin.orderB, cA0);
          const uaSub = uaRatedWK * Math.pow(clamp(V / vNomL, 0.2, 1.2), 0.8);
          const heatCapNow = Math.max(10, (V / 1000) * rhoKgM3) * cpMixJKgK;
          const mFeedKgS = (dV / 1000) * rhoKgM3;
          const qRem = uaSub * (tDynC - jacketAt(tDynC));
          const qFeed = mFeedKgS * cpMixJKgK * (tDynC - feedTempC);
          const dTdt = (rate) => (rate * V * (-dHJMol) - qRem - qFeed) / heatCapNow;
          const h = adaptiveStepS({
            remainingS: left, intervalS: dt, uaWK: uaSub, heatCapJK: heatCapNow,
            setpointC: reactorTempC, utilityC: jacketTempC, dTdt: dTdt(r), dXdt: (r * V) / totalNA0,
          });
          left -= h;
          // A step cannot consume (or release heat from) more reactant than is present plus dosed
          for (const sp of species) {
            if (sp.nu >= 0 || sp.isGas) continue;
            r = Math.min(r, (N[sp.idx] / h + dosing * nDoseRate[sp.idx]) / (Math.abs(sp.nu) * V));
          }
          for (let idx = 0; idx < species.length; idx++) {
            if (species[idx].isGas) continue;
            N[idx] = Math.max(0, N[idx] + h * (dosing * nDoseRate[idx] + species[idx].nu * r * V));
          }
          tDynC = clamp(tDynC + h * dTdt(r), Math.min(jacketTempC, feedTempC) - 15, reactorTempC + 260);
          V = Math.min(batchL, V + h * dV);
        }
      }
    }
    xFinal = timeSeries[timeSeries.length - 1].X;
  } else {
    // CSTR: steady-state X_ss from Fogler Eq. 2-13 + transient startup ODE over 0..3τ
    const v0LS = batchL / tCycleS;
    const tauS = Math.max(60, batchL / v0LS);
    tauHr = tauS / 3600;
    xSsCstr = solveCstrXForVolume(batchL, v0LS, ctx);
    tEndHr = 3.0 * tauHr;
    const tEndS = tEndHr * 3600;
    const dt = tEndS / (nPts - 1);

    let C = species.map((s) => (s.nu > 0 ? 0 : s.c0));
    let tDynC = reactorTempC;

    for (let i = 0; i < nPts; i++) {
      const tS = i * dt;
      const tHr = tS / 3600;
      const X = clamp((cA0 - C[idxA]) / cA0, 0, Math.min(xEqT, xLimit));
      const rate = kT * evalRateFactorFromConc(C, species, idxA, idxB, thermoAtT.kCT, thermoAtT.isReversible, kin.orderA, kin.orderB, cA0);
      const qRxnKw = (rate * batchL * (-dHJMol)) / 1000;
      const qJktKw = (uaWK * (tDynC - jacketAt(tDynC))) / 1000;

      if (tDynC > peakTempC) peakTempC = tDynC;
      if (Math.abs(qRxnKw) > Math.abs(peakQRxnKw)) peakQRxnKw = qRxnKw;

      timeSeries.push({
        tHr,
        X,
        Xdyn: X,
        accum: 1 - X,
        tempC: tDynC,
        volL: batchL,
        rateMolLS: rate,
        qRxnKw,
        qJacketKw: qJktKw,
        qCondKw: 0,
        conc: buildSpeciesMap(C, species),
      });

      if (i < nPts - 1) {
        let left = dt;
        while (left > 1e-9 * dt) {
          const r = kT * evalRateFactorFromConc(C, species, idxA, idxB, thermoAtT.kCT, thermoAtT.isReversible, kin.orderA, kin.orderB, cA0);
          const qR = r * batchL * (-dHJMol);
          const qRem = uaWK * (tDynC - jacketAt(tDynC));
          const qFlow = ((v0LS / 1000) * rhoKgM3) * cpMixJKgK * (tDynC - feedTempC);
          const dTdt = (qR - qRem - qFlow) / heatCapJK;
          const h = adaptiveStepS({
            remainingS: left, intervalS: dt, uaWK, heatCapJK,
            setpointC: reactorTempC, utilityC: jacketTempC, dTdt, dXdt: r / cA0,
          });
          left -= h;
          C = C.map((c, idx) => {
            if (species[idx].isGas) return c;
            const cIn = species[idx].nu > 0 ? 0 : species[idx].c0;
            return Math.max(0, c + h * ((cIn - c) / tauS + species[idx].nu * r));
          });
          tDynC = clamp(tDynC + h * dTdt, Math.min(jacketTempC, feedTempC) - 15, reactorTempC + 260);
        }
      }
    }
    xFinal = xSsCstr;
  }

  // Volume-domain comparison curves (Fogler Ch. 2: CSTR vs PFR vs Batch/Semi-Batch)
  const v0EqLS = batchL / tCycleS;
  const fA0MolS = v0EqLS * cA0;
  const vMaxL = Math.max(vNomL * 2.2, batchL * 2.4, 250);
  const vPts = 49;
  const volumeSeries = [];

  for (let i = 0; i < vPts; i++) {
    const vL = (i / (vPts - 1)) * vMaxL;
    const xCstr = solveCstrXForVolume(vL, v0EqLS, ctx);
    const xPfr = integratePfrXToVolume(vL, fA0MolS, ctx, 32);
    const rateAtPfr = Math.max(1e-9, kT * evalRateFactorFromX(xPfr, ctx));
    let xSemi = null;
    if (foglerId === 'semibatch') {
      if (vL >= 0.55 * batchL && vL <= batchL) {
        const match = timeSeries.reduce((best, p) => (Math.abs(p.volL - vL) < Math.abs(best.volL - vL) ? p : best), timeSeries[0]);
        xSemi = match.X;
      }
    }
    volumeSeries.push({
      volL: vL,
      tauHr: (vL / Math.max(1e-9, v0EqLS)) / 3600,
      xCstr,
      xPfr,
      xBatch: xPfr, // Fogler Ch. 2 theorem: ideal Batch (t = τ) matches PFR
      xSemi,
      levenspielL: fA0MolS / rateAtPfr,
    });
  }

  // Exact required volumes for the user's target conversion (capped below equilibrium limit)
  const xTarget = convPct / 100;
  const xEval = Math.min(xTarget, xEqT * 0.96, xLimit * 0.96);
  const rateAtTarget = Math.max(1e-9, kT * evalRateFactorFromX(xEval, ctx));
  const vCstrReqL = (fA0MolS * xEval) / rateAtTarget;
  const vPfrReqL = integrateRequiredPfrVolL(xEval, fA0MolS, ctx, 70);

  return {
    foglerId,
    equationLabel: equations[foglerId] || equations.batch,
    limitingName: species[idxA]?.name || 'Reactant A',
    cA0MolL: cA0,
    fA0MolS,
    v0LS: v0EqLS,
    tauHr,
    tEndHr,
    eaKjMol: kin.eaKjMol,
    orderA: kin.orderA,
    orderB: kin.orderB,
    kRef,
    kT,
    tRefC: kin.tRefC,
    thermo: thermoAtT,
    xEqT,
    xTarget,
    xFinal,
    xSsCstr,
    exceedsEquilibrium: thermoAtT.isReversible && xTarget > xEqT + 0.005,
    peakTempC,
    peakQRxnKw,
    peakQCondKw,
    vCstrReqL,
    vPfrReqL,
    vNomL,
    vMaxL,
    species: species.map((s) => ({
      key: s.key,
      name: s.name,
      label: s.label,
      formula: s.formula,
      role: s.role,
      nu: s.nu,
      c0: s.c0,
      color: s.color,
      isGas: s.isGas,
    })),
    timeSeries,
    volumeSeries,
  };
}
