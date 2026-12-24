/**
 * Zero-dependency ChemSep / DIPPR Temperature-Dependent Correlation Evaluator (Strict SI).
 *
 * Implements all equation forms present in `Technical_Papers/DATA.xlsx` (Sheet 2):
 *   1, 2, 3, 4, 10, 16, 100, 101, 102, 104, 105, 106, 107, 118, 200
 *
 * Reusable across Pump Hydraulics, Reactor Heat-Transfer & Mixing, and Mixture Blending.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function evalDipprEq(eq, coeffs, T, tcK = null) {
  const A = Number(coeffs[0] ?? 0);
  const B = Number(coeffs[1] ?? 0);
  const C = Number(coeffs[2] ?? 0);
  const D = Number(coeffs[3] ?? 0);
  const E = Number(coeffs[4] ?? 0);
  const t = Math.max(1e-3, Number(T));

  let out = NaN;
  switch (eq) {
    case 1:
      out = A;
      break;
    case 2:
      out = A + B * t;
      break;
    case 3:
      out = A + B * t + C * t * t;
      break;
    case 4:
      out = A + B * t + C * t * t + D * t * t * t;
      break;
    case 10: {
      const denom = C + t;
      if (Math.abs(denom) < 1e-9) return NaN;
      out = Math.exp(A - B / denom);
      break;
    }
    case 16:
      out = A + Math.exp(B / t + C + D * t + E * t * t);
      break;
    case 100:
      out = A + B * t + C * t * t + D * Math.pow(t, 3) + E * Math.pow(t, 4);
      break;
    case 101:
      out = Math.exp(A + B / t + C * Math.log(t) + D * Math.pow(t, E));
      break;
    case 102:
      out = (A * Math.pow(t, B)) / (1 + C / t + D / (t * t));
      break;
    case 104:
      out = A + B / t + (C * 1e6) / Math.pow(t, 3) + (D * 1e16) / Math.pow(t, 8) + (E * 1e18) / Math.pow(t, 9);
      break;
    case 105: {
      if (C <= 0 || B <= 0) return NaN;
      const trRem = Math.max(1e-6, 1 - t / C);
      out = A / Math.pow(B, 1 + Math.pow(trRem, D));
      break;
    }
    case 106: {
      if (!tcK || tcK <= 0) return NaN;
      const tr = clamp(t / tcK, 0.01, 0.999);
      out = A * Math.pow(1 - tr, B + C * tr + D * tr * tr + E * Math.pow(tr, 3));
      break;
    }
    case 107:
      out =
        A +
        B * Math.pow((C / t) / Math.sinh(C / t), 2) +
        D * Math.pow((E / t) / Math.cosh(E / t), 2);
      break;
    case 118:
      out = Math.exp(A + B / Math.pow(t, E) + C * Math.log(t) + D * t * t);
      break;
    case 200: {
      if (!tcK || tcK <= 0) return NaN;
      const tr = clamp(1 - t / tcK, 1e-5, 0.99);
      out = E * Math.exp((A * tr + B * Math.pow(tr, 1.5) + C * Math.pow(tr, 2.5) + D * Math.pow(tr, 5)) / (1 - tr));
      break;
    }
    default:
      return NaN;
  }
  return Number.isFinite(out) ? out : NaN;
}

function evalBlock(blk, T, tcK) {
  if (!blk) return { value: NaN, clamped: false, tMin: NaN, tMax: NaN };
  const [eq, A, B, C, D, E, tMin, tMax] = blk;
  const clamped = T < tMin - 0.5 || T > tMax + 0.5;
  const tEval = clamp(T, tMin, tMax);
  const value = evalDipprEq(eq, [A, B, C, D, E], tEval, tcK);
  return { value, clamped, tMin, tMax };
}

/**
 * Evaluates a single DIPPR compound record into a canonical ReactorRCP StreamState (SI).
 */
export function evalDipprCompound(rec, tempK, pressPa = 150000) {
  if (!rec || !rec.c) {
    throw new Error(`Invalid DIPPR compound record: ${rec && rec.id}`);
  }
  const c = rec.c;
  const tcK = rec.tc;
  const mwKgMol = rec.mw / 1000.0; // kg/mol (since rec.mw is kg/kmol)
  const T = Number.isFinite(tempK) ? tempK : rec.tRef;
  const P = Math.max(1000, Number(pressPa) || 150000);

  const rhoRes = evalBlock(c.rhoL, T, tcK);
  const muRes = evalBlock(c.muL, T, tcK);
  const cpRes = evalBlock(c.cpL, T, tcK);
  const pvBlk = c.pv || c.ant;
  const pvRes = evalBlock(pvBlk, T, tcK);
  const kRes = c.kL ? evalBlock(c.kL, T, tcK) : { value: 0.145, clamped: false };
  const hvapRes = c.hvap ? evalBlock(c.hvap, T, tcK) : { value: NaN, clamped: false };
  const sigRes = c.sigma ? evalBlock(c.sigma, T, tcK) : { value: NaN, clamped: false };

  // Mild liquid compressibility correction (~1e-9 Pa^-1 typical organic liquid)
  const tr = clamp(T / Math.max(1, tcK), 0.1, 0.99);
  const kappa = clamp(0.45e-9 + 2.2e-9 * Math.pow(tr, 4), 0.4e-9, 5e-9);
  const rhoSat = Number.isFinite(rhoRes.value) && rhoRes.value > 0 ? rhoRes.value * rec.mw : rec.rhoRef;
  const pvPa = Number.isFinite(pvRes.value) && pvRes.value >= 0 ? pvRes.value : 100;
  const densityKgM3 = Math.max(100, rhoSat * (1 + kappa * Math.max(0, P - pvPa)));

  const dynamicViscosityPaS =
    Number.isFinite(muRes.value) && muRes.value > 0
      ? muRes.value
      : Math.max(1e-5, (rec.muRefCp || 1.0) * 1e-3);

  const specificHeatJKgK =
    Number.isFinite(cpRes.value) && cpRes.value > 0
      ? cpRes.value / rec.mw
      : 2000;

  const thermalConductivityWMK =
    Number.isFinite(kRes.value) && kRes.value > 0.01 ? kRes.value : 0.145;

  const heatOfVaporizationJKg =
    Number.isFinite(hvapRes.value) && hvapRes.value > 0 ? hvapRes.value / rec.mw : null;

  const surfaceTensionNM =
    Number.isFinite(sigRes.value) && sigRes.value > 0 ? sigRes.value : null;

  const bulkModulusPa = clamp(1 / kappa, 1.5e8, 2.4e9);
  const soundSpeedMS = Math.sqrt(bulkModulusPa / densityKgM3);

  const tRefK = rec.tRef || 298.15;
  const enthalpyJKg = specificHeatJKgK * (T - tRefK);
  const entropyJKgK = specificHeatJKgK * Math.log(Math.max(100, T) / tRefK);

  const outOfRange = Boolean(rhoRes.clamped || muRes.clamped || pvRes.clamped);
  const validMinK = Math.max(
    c.rhoL ? c.rhoL[6] : 100,
    c.muL ? c.muL[6] : 100,
    pvBlk ? pvBlk[6] : 100
  );
  const validMaxK = Math.min(
    c.rhoL ? c.rhoL[7] : 900,
    c.muL ? c.muL[7] : 900,
    pvBlk ? pvBlk[7] : 900
  );

  // Liquid fraction hint (flashing if P < Pv)
  const liquidFractionMol = P >= pvPa ? 1.0 : clamp(P / Math.max(1, pvPa), 0.1, 0.99);
  const massFlowRef = 1.0;

  return {
    source: 'dippr-chemsep',
    fluidId: rec.id,
    fluidName: rec.name,
    name: rec.name,
    formula: rec.formula,
    propertyPackage: 'DIPPR / ChemSep (DATA.xlsx SI)',
    provider: 'dippr',
    temperatureK: T,
    pressurePa: P,
    densityKgM3,
    dynamicViscosityPaS,
    specificHeatJKgK,
    thermalConductivityWMK,
    surfaceTensionNM,
    heatOfVaporizationJKg,
    vaporPressurePa: pvPa,
    enthalpyJKg,
    entropyJKgK,
    compressibilityZ: (P * mwKgMol) / (densityKgM3 * 8.314462618 * Math.max(1, T)),
    bulkModulusPa,
    soundSpeedMS,
    liquidFractionMol,
    mwKgMol,
    gasVolumeFractionPct: 0,
    solids: null,
    tbK: rec.tb ?? null,
    tfpK: rec.tfp ?? null,
    tcK: rec.tc,
    pcPa: rec.pc,
    omega: rec.om,
    delHfJKmol: rec.dhf ?? null,
    delGfJKmol: rec.dgf ?? null,
    outOfRange,
    validRangeK: validMaxK > validMinK ? [validMinK, validMaxK] : null,
    massFlowRef,
  };
}

/**
 * Evaluates a liquid mixture from DIPPR component records using ideal blending rules:
 *   - Amagat volume-averaged density
 *   - Grunberg-Nissan log-molar viscosity
 *   - Mass-weighted Cp and thermal conductivity k
 *   - Raoult's law bubble vapor pressure
 */
export function evalMixtureProperties(components, tempK, pressPa = 150000) {
  if (!Array.isArray(components) || components.length === 0) {
    throw new Error('evalMixtureProperties requires at least one component');
  }
  const sumX = components.reduce((acc, item) => acc + Math.max(0, Number(item.moleFrac || 0)), 0);
  if (sumX <= 0) throw new Error('Mixture mole fractions must sum to > 0');

  let mwMix = 0;
  let invRhoMass = 0;
  let lnMu = 0;
  let pvMix = 0;
  let cpMix = 0;
  let kMix = 0;
  let massSum = 0;
  let anyOutOfRange = false;

  const states = components.map((item) => {
    const x = Math.max(0, Number(item.moleFrac || 0)) / sumX;
    const st = evalDipprCompound(item.rec, tempK, pressPa);
    if (st.outOfRange) anyOutOfRange = true;
    const mPart = x * (item.rec.mw || 18);
    mwMix += mPart;
    lnMu += x * Math.log(Math.max(1e-6, st.dynamicViscosityPaS));
    pvMix += x * st.vaporPressurePa;
    massSum += mPart;
    return { x, mPart, st, rec: item.rec };
  });

  for (const s of states) {
    const w = s.mPart / Math.max(1e-9, massSum);
    invRhoMass += w / Math.max(1, s.st.densityKgM3);
    cpMix += w * s.st.specificHeatJKgK;
    kMix += w * s.st.thermalConductivityWMK;
  }

  const densityKgM3 = 1 / Math.max(1e-9, invRhoMass);
  const dynamicViscosityPaS = Math.exp(lnMu);
  const bulkModulusPa = states.reduce((acc, s) => acc + s.x * s.st.bulkModulusPa, 0);

  return {
    fluidId: 'dippr:mixture',
    name: states.map((s) => `${s.rec.name} (${(s.x * 100).toFixed(0)}%)`).join(' + '),
    propertyPackage: 'DIPPR Mixture (Amagat / Grunberg-Nissan / Raoult)',
    provider: 'dippr',
    temperatureK: tempK,
    pressurePa: pressPa,
    densityKgM3,
    dynamicViscosityPaS,
    specificHeatJKgK: cpMix,
    thermalConductivityWMK: kMix,
    surfaceTensionNM: states.reduce((acc, s) => acc + s.x * (s.st.surfaceTensionNM || 0.03), 0),
    heatOfVaporizationJKg: null,
    vaporPressurePa: pvMix,
    enthalpyJKg: 0,
    entropyJKgK: 0,
    compressibilityZ: 0.005,
    bulkModulusPa,
    soundSpeedMS: Math.sqrt(bulkModulusPa / densityKgM3),
    liquidFractionMol: pressPa >= pvMix ? 1.0 : clamp(pressPa / Math.max(1, pvMix), 0.1, 0.99),
    mwKgMol: mwMix / 1000,
    gasVolumeFractionPct: 0,
    solids: null,
    outOfRange: anyOutOfRange,
    validRangeK: null,
  };
}

/**
 * Computes standard ideal-gas reaction enthalpy & Gibbs energy from stoichiometry:
 *   stoichList: [{ rec, coeff }]  (coeff < 0 for reactants, > 0 for products)
 * Returns null if any species lacks formation properties.
 */
export function computeStoichiometricThermo(stoichList) {
  if (!Array.isArray(stoichList) || stoichList.length < 2) return null;
  let dhJKmol = 0;
  let dgJKmol = 0;
  for (const { rec, coeff } of stoichList) {
    if (!rec || rec.dhf === undefined || rec.dhf === null) return null;
    dhJKmol += coeff * Number(rec.dhf);
    if (rec.dgf !== undefined && rec.dgf !== null) {
      dgJKmol += coeff * Number(rec.dgf);
    }
  }
  const hasG = stoichList.every(({ rec }) => rec && rec.dgf !== undefined && rec.dgf !== null);
  return {
    deltaHrxnJKmol: dhJKmol,
    deltaHrxnKjMol: dhJKmol / 1e6, // J/kmol -> kJ/mol
    deltaGrxnJKmol: hasG ? dgJKmol : null,
    deltaGrxnKjMol: hasG ? dgJKmol / 1e6 : null,
    reactionType: dhJKmol < 0 ? 'Exothermic' : 'Endothermic',
    spontaneous: hasG ? dgJKmol < 0 : null,
  };
}

/**
 * Evaluates ChemSep/DIPPR vapor-phase & non-ideal virial properties at T (K).
 * Converts bVir from m^3/kmol to m^3/mol via / 1000.
 */
export function evalDipprVaporProps(rec, tempK) {
  if (!rec || !rec.c) {
    return { secondVirialM3Mol: 0, vaporViscosityPaS: null, vaporThermalCondWMK: null };
  }
  const c = rec.c;
  const tcK = rec.tc;
  const T = Number.isFinite(tempK) ? tempK : rec.tRef;

  const bRes = c.bVir ? evalBlock(c.bVir, T, tcK) : { value: NaN };
  const muVRes = c.muV ? evalBlock(c.muV, T, tcK) : { value: NaN };
  const kVRes = c.kV ? evalBlock(c.kV, T, tcK) : { value: NaN };

  return {
    secondVirialM3Mol: Number.isFinite(bRes.value) ? bRes.value / 1000.0 : 0,
    vaporViscosityPaS: Number.isFinite(muVRes.value) && muVRes.value > 0 ? muVRes.value : null,
    vaporThermalCondWMK: Number.isFinite(kVRes.value) && kVRes.value > 0 ? kVRes.value : null,
  };
}
