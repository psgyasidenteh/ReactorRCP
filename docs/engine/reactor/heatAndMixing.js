/**
 * First-Principles Batch Reactor Mixing & Jacket Heat-Transfer Engine.
 *
 * Uses live DIPPR/ChemSep liquid transport properties (rho, mu, Cp, k, Pv) and
 * ideal-gas formation properties (delHf, delGf) from `DATA.xlsx` to evaluate:
 *   - Impeller Tip Speed, Reynolds (Re_i), Flow Regime (Laminar/Transitional/Turbulent)
 *   - OptiMix® baffled turbine Power Number (Np), Agitator Shaft Power & P/V (kW/m³)
 *   - Prandtl (Pr), Nusselt (Nu), Internal Film Coefficient (h_i)
 *   - Overall U_calc (including DD 3009 glass-lined steel wall resistance)
 *   - Boiling / Reflux pressure margin & Stoichiometric ΔH°rxn / ΔG°rxn
 */

import { getDipprRecord } from '../thermo/chemicalCatalog.js';
import { computeWettedJacketAreaM2 } from './vesselGeometry.js';
import { evalMixtureProperties, computeStoichiometricThermo } from '../thermo/dipprEvaluator.js';

export const RECIPE_STOICHIOMETRY = {
  acetic_anhydride_hydrolysis: {
    name: 'Acetic Anhydride Hydrolysis',
    feedMix: [
      { name: 'Acetic anhydride', moleFrac: 0.45 },
      { name: 'Water', moleFrac: 0.55 },
    ],
    stoich: [
      { name: 'Acetic anhydride', coeff: -1 },
      { name: 'Water', coeff: -1 },
      { name: 'Acetic acid', coeff: 2 },
    ],
  },
  ethyl_acetate_esterification: {
    name: 'Ethyl Acetate Esterification',
    feedMix: [
      { name: 'Acetic acid', moleFrac: 0.5 },
      { name: 'Ethanol', moleFrac: 0.5 },
    ],
    stoich: [
      { name: 'Acetic acid', coeff: -1 },
      { name: 'Ethanol', coeff: -1 },
      { name: 'Ethyl acetate', coeff: 1 },
      { name: 'Water', coeff: 1 },
    ],
  },
  methyl_acetate_synthesis: {
    name: 'Methyl Acetate Synthesis',
    feedMix: [
      { name: 'Acetic acid', moleFrac: 0.5 },
      { name: 'Methanol', moleFrac: 0.5 },
    ],
    stoich: [
      { name: 'Acetic acid', coeff: -1 },
      { name: 'Methanol', coeff: -1 },
      { name: 'Methyl acetate', coeff: 1 },
      { name: 'Water', coeff: 1 },
    ],
  },
  benzene_hydrogenation: {
    name: 'Benzene Hydrogenation',
    feedMix: [
      { name: 'Benzene', moleFrac: 1.0 },
    ],
    stoich: [
      { name: 'Benzene', coeff: -1 },
      { name: 'Hydrogen', coeff: -3 },
      { name: 'Cyclohexane', coeff: 1 },
    ],
  },
};

export function evalRecipeFeedMixture(recipeId, tempK, pressPa) {
  const rdef = RECIPE_STOICHIOMETRY[recipeId];
  if (!rdef) return null;
  const comps = [];
  for (const item of rdef.feedMix) {
    const rec = getDipprRecord(item.name);
    if (!rec) return null;
    comps.push({ rec, moleFrac: item.moleFrac });
  }
  return evalMixtureProperties(comps, tempK, pressPa);
}

export function evalRecipeStoichThermo(recipeId) {
  const rdef = RECIPE_STOICHIOMETRY[recipeId];
  if (!rdef) return null;
  const list = [];
  for (const item of rdef.stoich) {
    const rec = getDipprRecord(item.name);
    if (!rec) return null;
    list.push({ rec, coeff: item.coeff });
  }
  return computeStoichiometricThermo(list);
}

export function solveReactorHeatAndMixing({
  reactorSpec,
  stream,
  rpm = 95,
  batchL = 1000,
  dutyKw = 0,
  jacketTempC = 15,
  reactorTempC = 55,
  reactorPressBarAbs = 1.5,
  recipeId = null,
  stoichThermoOverride = null,
}) {
  const d = reactorSpec?.dimensions_mm || {};
  const d1M = Math.max(0.25, (d.d1 || 600) / 1000);
  const dImpM = Math.max(0.12, (d.d5 || d.d4 || d.d1 * 0.5 || 300) / 1000);
  const nRevS = Math.max(0.05, Number(rpm || 0) / 60);

  const rho = Math.max(100, stream?.densityKgM3 || 997);
  const mu = Math.max(1e-5, stream?.dynamicViscosityPaS || 0.0009);
  const cp = Math.max(200, stream?.specificHeatJKgK || 4182);
  const k = Math.max(0.02, stream?.thermalConductivityWMK || 0.60);
  const pvBar = (stream?.vaporPressurePa || 0) / 1e5;

  // Mixing hydrodynamics
  const tipSpeedMS = Math.PI * nRevS * dImpM;
  const reImpeller = (rho * nRevS * dImpM * dImpM) / mu;
  const flowRegime = reImpeller >= 10000 ? 'Turbulent' : (reImpeller > 10 ? 'Transitional' : 'Laminar');

  // OptiMix® hydroformed baffled 3-blade turbine power number correlation
  const powerNumberNp = 1.65 + 48 / Math.max(1, reImpeller);
  const agitatorPowerW = powerNumberNp * rho * Math.pow(nRevS, 3) * Math.pow(dImpM, 5);
  const volM3 = Math.max(0.01, Number(batchL || 100) / 1000);
  const powerPerVolKwM3 = (agitatorPowerW / 1000) / volM3;

  // Vessel internal film heat-transfer coefficient (baffled glass-lined tank correlation)
  const prandtl = (cp * mu) / k;
  const nusselt = 0.54 * Math.pow(Math.max(1, reImpeller), 2 / 3) * Math.pow(Math.max(0.1, prandtl), 1 / 3);
  const hiWM2K = (nusselt * k) / d1M;

  // Overall U including DD 3009 glass-lined steel wall + jacket film + fouling
  const rGlassSteel = 0.0014; // m^2·K/W (carbon steel wall + ~1.5 mm glass lining)
  const hoJacket = 1800;      // W/(m^2·K) typical glycol/water/steam jacket side
  const rFouling = 0.0002;    // m^2·K/W
  const uCalcWM2K = 1 / (1 / Math.max(10, hiWM2K) + rGlassSteel + 1 / hoJacket + rFouling);

  const absDT = Math.max(5.0, Math.abs(reactorTempC - jacketTempC));
  const reqAreaCalcM2 = (Math.abs(dutyKw) * 1000) / (uCalcWM2K * absDT);
  // Only the wall the liquid touches transfers heat, so a part-filled vessel cannot use its full jacket
  const vesselAreaM2 = reactorSpec ? computeWettedJacketAreaM2(reactorSpec, batchL) : 1.0;
  const areaMarginPct = ((vesselAreaM2 - reqAreaCalcM2) / Math.max(0.01, reqAreaCalcM2)) * 100;

  // Boiling / reflux safety margin
  const boilingMarginBar = Number(reactorPressBarAbs || 1.5) - pvBar;
  const boilingRisk = boilingMarginBar < 0.15;

  const stoichThermo = stoichThermoOverride || (recipeId ? evalRecipeStoichThermo(recipeId) : null);

  return {
    d1M,
    dImpM,
    tipSpeedMS,
    reImpeller,
    flowRegime,
    powerNumberNp,
    agitatorPowerW,
    powerPerVolKwM3,
    prandtl,
    nusselt,
    hiWM2K,
    uCalcWM2K,
    reqAreaCalcM2,
    vesselAreaM2,
    areaMarginPct,
    boilingMarginBar,
    boilingRisk,
    stoichThermo,
  };
}
