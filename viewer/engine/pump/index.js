/**
 * Unified Entry Point for ReactorRCP v2 Pump Design & Hybrid Thermodynamics Engine.
 */

export { G_STD, ATM_PA, toSI, fromSI, fmtUnit } from '../units.js';
export {
  PUMP_REGIMES,
  GOVERNING_STANDARDS,
  SHAFT_MATERIALS,
  SEAL_FACE_PAIRS,
  CONTAINMENT_SHELLS,
  createDefaultPumpInput,
} from '../thermo/types.js';
export { FLUID_LIBRARY, evaluateStreamFastPath, solvePengRobinsonEOS, flashPS, flashPH } from '../thermo/tsFastPath.js';
export { evalDipprEq, evalDipprCompound, evalDipprVaporProps, evalMixtureProperties, computeStoichiometricThermo } from '../thermo/dipprEvaluator.js';
export {
  PROPERTY_PACKAGES,
  coreFluidToDipprId,
  recommendPropertyPackage,
  evaluateWithPropertyPackage,
} from '../thermo/propertyPackages.js';
export {
  registerDipprDatabase,
  loadDipprDatabase,
  getDipprRecord,
  isDipprFluid,
  getFluidMeta,
  getChemicalCategories,
  searchChemicals,
  getCatalogStats,
} from '../thermo/chemicalCatalog.js';
export { RECIPE_STOICHIOMETRY, evalRecipeFeedMixture, evalRecipeStoichThermo, solveReactorHeatAndMixing } from '../reactor/heatAndMixing.js';
export { computeVesselCavityProfile, buildContouredLiquidGroup, animateLiquidMeniscus, disposeLiquidGroup } from '../reactor/vesselGeometry.js';
export {
  REACTOR_INDUSTRIES,
  FOGLER_CONFIGURATIONS,
  CURATED_REACTIONS,
  getReactionsByIndustry,
  getCuratedReaction,
  solveReactionRecipeDesign,
} from '../reactor/reactionWizard.js';
export { getBakedDwsimRef, computeThermoParity, syncPumpWithDwsim } from '../thermo/dwsimSync.js';
export { computeHI967Correction } from './hi967Viscosity.js';
export { solveHydraulics } from './hydraulics.js';
export { WIZARD_PRESETS, STANDARD_MOTOR_KW, STANDARD_PIPE_DN_MM, autoConfigurePumpFromSpecs } from './autoConfigurator.js';
export {
  PIPE_MATERIALS,
  STAGING_MODES,
  createDefaultPipingInput,
  darcyFrictionFactor,
  evalPipingLossAtFlow,
  solvePipingNetwork,
  buildReactorCoupledSpecs,
} from './pipingNetwork.js';
export {
  createDefaultLccInput,
  computePumpLifecycleCost,
} from './lifecycleCost.js';
export {
  buildGlbArrayBuffer,
  exportConfiguredGlb,
  exportPumpSpecJson,
  openPrintableDatasheet,
  encodeConfigToQueryParams,
  decodeConfigFromQueryParams,
} from './exportPack.js';

import { evaluateStreamFastPath } from '../thermo/tsFastPath.js';
import { getBakedDwsimRef, computeThermoParity } from '../thermo/dwsimSync.js';
import { solveHydraulics } from './hydraulics.js';
import {
  solveChemicalOH,
  solveMultistageBB,
  solveVerticalSealless,
  solveSlurry,
  solveCompressibleLiquid,
} from './regimes.js';
import { solveMechanicalAndSeals } from './mechanical.js';

export function runPumpDesign(input, { recipesData = null, liveDwsimRef = null } = {}) {
  // Tier 1: Zero-latency deterministic StreamState
  const stream = evaluateStreamFastPath(input);

  // Hydraulic Core + HI 9.6.7 Viscosity Correction
  const hyd = solveHydraulics(input, stream);

  // Regime-specific solver strategy
  let regimeRes;
  switch (input.regime) {
    case 'multistage-bb':
      regimeRes = solveMultistageBB(input, stream, hyd);
      break;
    case 'vertical-sealless':
      regimeRes = solveVerticalSealless(input, stream, hyd);
      break;
    case 'slurry':
      regimeRes = solveSlurry(input, stream, hyd);
      break;
    case 'compressible-liquid':
      regimeRes = solveCompressibleLiquid(input, stream, hyd);
      break;
    case 'chemical-oh':
    default:
      regimeRes = solveChemicalOH(input, stream, hyd);
      break;
  }

  // Tier 2: DWSIM Parity Check (live sidecar overrides baked sweep if present)
  const bakedRef = getBakedDwsimRef(recipesData, input.fluidId, input.tempSuctionK);
  const activeRef = liveDwsimRef || bakedRef;
  const parity = computeThermoParity(stream, activeRef);

  // Mechanical, Shaft/Bearings, API 682 Seals, Rotordynamics & 12-KPI Gate Scorecard
  const mech = solveMechanicalAndSeals(input, stream, hyd, regimeRes, parity);

  return {
    input,
    stream,
    hyd,
    regime: regimeRes,
    parity,
    mech,
  };
}
