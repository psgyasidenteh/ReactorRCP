/**
 * Phase 1A — Plant Piping Network, Pump Staging & Reactor Coupling Engine.
 * Pure browser ES module (zero external deps, strict SI internally).
 */

import { G_STD, PSI_TO_PA, fromSI, toSI } from '../units.js';
import { evalWaterStageCurve } from './hydraulics.js';

export const PIPE_MATERIALS = {
  carbon_steel: { name: 'Commercial Carbon Steel (Sched 40)', roughnessM: 0.000046 },
  stainless_316l: { name: '316L Stainless Steel', roughnessM: 0.000015 },
  pvc_hdpe: { name: 'PVC / HDPE / Glass-Lined', roughnessM: 0.0000015 },
  cast_iron: { name: 'Ductile / Cast Iron (Aged)', roughnessM: 0.00026 },
};

export const STAGING_MODES = {
  single: '1×100% Single Pump',
  parallel_2: '2×50% Parallel (2 Running)',
  standby_2: '2×100% Duty / Standby',
  series_2: '2-Pump Series (High Head)',
};

export function createDefaultPipingInput(overrides = {}) {
  return {
    enabled: true,
    stagingMode: 'single',
    pipeMaterial: 'stainless_316l',
    sourcePressBarAbs: 1.5,
    suctionStaticHeadM: 2.5,
    suctionLengthM: 12,
    suctionElbows90: 2,
    suctionIsolationValves: 1,
    hasSuctionStrainer: true,
    destPressBarAbs: 1.5,
    dischargeStaticElevM: 18.0,
    dischargeLengthM: 85,
    dischargeElbows90: 6,
    hasCheckValve: true,
    controlMode: 'vfd',
    controlValveOpenPct: 100,
    controlValveCvMax: 65,
    coupledReactorId: null,
    coupledRecipeId: null,
    chargeTimeMin: 20,
    ...overrides,
  };
}

/**
 * Darcy friction factor:
 * - Laminar (Re < 2300): exact Hagen-Poiseuille 64 / Re
 * - Transitional / Turbulent (Re >= 2300): Swamee-Jain explicit equation
 */
export function darcyFrictionFactor(re, relRough) {
  const reSafe = Math.max(1, Number(re) || 1);
  if (reSafe < 2300) {
    return 64 / reSafe;
  }
  const epsD = Math.max(0, Number(relRough) || 0);
  const term = epsD / 3.7 + 5.74 / Math.pow(reSafe, 0.9);
  const logTerm = Math.log10(Math.max(1e-12, term));
  return 0.25 / (logTerm * logTerm);
}

/**
 * Evaluates velocity, Reynolds number, Darcy friction factor, and head losses
 * for a straight pipe run plus equivalent minor-loss K fittings.
 */
export function evalPipingLossAtFlow(qM3S, pipeIdM, lengthM, kFittings, stream, roughnessM) {
  const q = Math.max(0, Number(qM3S) || 0);
  const d = Math.max(0.01, Number(pipeIdM) || 0.05);
  const len = Math.max(0, Number(lengthM) || 0);
  const k = Math.max(0, Number(kFittings) || 0);
  const rho = Math.max(1, Number(stream?.densityKgM3) || 997.0);
  const mu = Math.max(1e-6, Number(stream?.dynamicViscosityPaS) || 8.9e-4);
  const eps = Math.max(0, Number(roughnessM) || PIPE_MATERIALS.stainless_316l.roughnessM);

  const area = Math.PI * 0.25 * d * d;
  const velMS = q / area;
  if (velMS <= 1e-9) {
    return { velMS: 0, re: 0, fDarcy: 0, hfPipeM: 0, hfFittingsM: 0, hfTotalM: 0 };
  }

  const re = (rho * velMS * d) / mu;
  const fDarcy = darcyFrictionFactor(re, eps / d);
  const vHeadM = (velMS * velMS) / (2 * G_STD);
  const hfPipeM = fDarcy * (len / d) * vHeadM;
  const hfFittingsM = k * vHeadM;
  const hfTotalM = hfPipeM + hfFittingsM;

  return { velMS, re, fDarcy, hfPipeM, hfFittingsM, hfTotalM };
}

function evalControlValveLossM(qTotalM3S, rho, piping) {
  if (piping.controlMode !== 'throttle_valve') return 0;
  const q = Math.max(0, Number(qTotalM3S) || 0);
  if (q <= 1e-9) return 0;

  const openPct = Math.max(1, Math.min(100, Number(piping.controlValveOpenPct ?? 100)));
  const cvMax = Math.max(0.1, Number(piping.controlValveCvMax ?? 65));
  const cvEff = cvMax * Math.pow(openPct / 100, 1.6);
  const qGpm = fromSI.m3sToGpm(q);
  const sg = Math.max(0.1, rho / 999.0);
  const dPPsi = Math.pow(qGpm / Math.max(1e-6, cvEff), 2) * sg;
  const dPPa = dPPsi * PSI_TO_PA;
  return dPPa / (rho * G_STD);
}

/**
 * Solves the full suction + discharge piping network against the composite
 * pump curve (single, parallel_2, standby_2, or series_2) via 40-step bisection.
 */
export function solvePipingNetwork(pipingInput, pumpInput, stream, pumpDesignResult) {
  const p = createDefaultPipingInput(pipingInput || {});
  const stagingMode = STAGING_MODES[p.stagingMode] ? p.stagingMode : 'single';
  const mat = PIPE_MATERIALS[p.pipeMaterial] || PIPE_MATERIALS.stainless_316l;
  const roughnessM = mat.roughnessM;

  const rho = Math.max(1, Number(stream?.densityKgM3) || 997.0);
  const pvPa = Math.max(0, Number(stream?.vaporPressurePa) || 0);

  const sourcePressPa = toSI.barToPa(Math.max(0, Number(p.sourcePressBarAbs ?? 1.5)));
  const destPressPa = toSI.barToPa(Math.max(0, Number(p.destPressBarAbs ?? 1.5)));
  const suctionStaticHeadM = Number(p.suctionStaticHeadM ?? 0);
  const dischargeStaticElevM = Number(p.dischargeStaticElevM ?? 0);

  const suctionPipeIdM = Math.max(0.02, Number(pumpInput?.suctionPipeIdM || 0.080));
  const dischargePipeIdM = Math.max(0.02, Number(pumpInput?.dischargePipeIdM || 0.050));

  const kSuction =
    Math.max(0, Number(p.suctionElbows90 || 0)) * 0.75 +
    Math.max(0, Number(p.suctionIsolationValves || 0)) * 0.2 +
    (p.hasSuctionStrainer ? 1.8 : 0) +
    0.5;

  const kDisch =
    Math.max(0, Number(p.dischargeElbows90 || 0)) * 0.75 +
    (p.hasCheckValve ? 2.0 : 0) +
    1.0;

  const hStaticTotalM =
    (destPressPa - sourcePressPa) / (rho * G_STD) + (dischargeStaticElevM - suctionStaticHeadM);

  const speedRpm = Math.max(300, Number(pumpInput?.speedRpm || pumpDesignResult?.hyd?.speedRpm || 3500));
  const impellerDiaM = Math.max(0.08, Number(pumpInput?.impellerDiaM || 0.200));
  const stages = Math.max(1, Math.min(8, Math.round(Number(pumpInput?.stages || pumpDesignResult?.hyd?.stages || 1))));
  const doubleSuction = Boolean(pumpInput?.doubleSuctionFirstStage);

  const cH = Number(pumpDesignResult?.hyd?.vis?.cH ?? 1.0);
  const cGasHead = Number(pumpDesignResult?.hyd?.cGasHead ?? 1.0);
  const hydHeadTotalM = Number(pumpDesignResult?.hyd?.headTotalM || 0);
  const regimeHeadEffectiveM = Number(pumpDesignResult?.regime?.headEffectiveM || 0);
  const regimeHeadFactor =
    hydHeadTotalM > 0 && regimeHeadEffectiveM > 0
      ? Math.max(0.1, regimeHeadEffectiveM / hydHeadTotalM)
      : 1.0;

  const evalSinglePumpHeadM = (qSingleM3h) => {
    const wPt = evalWaterStageCurve(Math.max(0, qSingleM3h), speedRpm, impellerDiaM, stages, doubleSuction);
    return wPt.headTotalWaterM * cH * cGasHead * regimeHeadFactor;
  };

  const evalCompositePumpHeadM = (qTotalM3h) => {
    if (stagingMode === 'parallel_2') {
      return evalSinglePumpHeadM(qTotalM3h / 2);
    }
    if (stagingMode === 'series_2') {
      return 2 * evalSinglePumpHeadM(qTotalM3h);
    }
    return evalSinglePumpHeadM(qTotalM3h);
  };

  const evalSystemAtM3h = (qTotalM3h) => {
    const qM3S = toSI.m3hToM3s(Math.max(0, qTotalM3h));
    const sLoss = evalPipingLossAtFlow(qM3S, suctionPipeIdM, p.suctionLengthM, kSuction, stream, roughnessM);
    const dLoss = evalPipingLossAtFlow(qM3S, dischargePipeIdM, p.dischargeLengthM, kDisch, stream, roughnessM);
    const hValveM = evalControlValveLossM(qM3S, rho, p);
    const hFrictionM = sLoss.hfTotalM + dLoss.hfTotalM;
    const hSysM = hStaticTotalM + hFrictionM + hValveM;
    return { sLoss, dLoss, hValveM, hFrictionM, hSysM };
  };

  const refCurve = evalWaterStageCurve(0, speedRpm, impellerDiaM, stages, doubleSuction);
  const qBepWaterM3h = Number(pumpDesignResult?.hyd?.qBepWaterM3h || refCurve.qBepM3h || 36);
  const qBepEffM3h = Math.max(1e-3, Number(pumpDesignResult?.hyd?.qBepM3h || qBepWaterM3h));
  const isParallel = stagingMode === 'parallel_2';
  const qPlotMaxM3h = Math.max(
    isParallel ? 2 * qBepEffM3h * 1.45 : qBepEffM3h * 1.55,
    isParallel ? 2 * qBepWaterM3h * 1.45 : qBepWaterM3h * 1.5,
    20
  );

  // 40-step bisection solver for H_pump(Q) = H_sys(Q)
  const findIntersection = (headFn, qUpperM3h) => {
    const diffAt = (q) => headFn(q) - evalSystemAtM3h(q).hSysM;
    const f0 = diffAt(0);
    if (f0 <= 0) {
      return { qM3h: 0, hM: Math.max(0, headFn(0)), converged: false };
    }
    const fMax = diffAt(qUpperM3h);
    if (fMax >= 0) {
      return { qM3h: qUpperM3h, hM: Math.max(0, headFn(qUpperM3h)), converged: false };
    }

    let lo = 0;
    let hi = qUpperM3h;
    for (let i = 0; i < 40; i++) {
      const mid = 0.5 * (lo + hi);
      if (diffAt(mid) > 0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const qSol = 0.5 * (lo + hi);
    return { qM3h: qSol, hM: Math.max(0, headFn(qSol)), converged: true };
  };

  const op = findIntersection(evalCompositePumpHeadM, qPlotMaxM3h);
  const qOpTotalM3h = op.qM3h;
  const hOpM = op.hM;
  const qPerPumpM3h = isParallel ? qOpTotalM3h / 2 : qOpTotalM3h;
  const operatingPoint = {
    qOpTotalM3h,
    hOpM,
    qPerPumpM3h,
    pctBep: (qPerPumpM3h / qBepEffM3h) * 100,
    converged: op.converged,
  };

  let singleTripPoint = null;
  if (isParallel) {
    const trip = findIntersection(evalSinglePumpHeadM, qPlotMaxM3h);
    singleTripPoint = {
      qM3h: trip.qM3h,
      hM: trip.hM,
      pctBep: (trip.qM3h / qBepEffM3h) * 100,
    };
  }

  // Exact losses, NPSHa (signed — can go negative if flashing), and flange pressures at operating point
  const opSys = evalSystemAtM3h(qOpTotalM3h);
  const suctionLoss = opSys.sLoss;
  const dischargeLoss = opSys.dLoss;
  const hValveLossM = opSys.hValveM;

  const plantNpshaM = (sourcePressPa - pvPa) / (rho * G_STD) + suctionStaticHeadM - suctionLoss.hfTotalM;
  const npshrAtOpM = evalWaterStageCurve(qPerPumpM3h, speedRpm, impellerDiaM, stages, doubleSuction).npshrM;
  const npshMarginM = plantNpshaM - npshrAtOpM;

  const suctionFlangePressPa = sourcePressPa + rho * G_STD * (suctionStaticHeadM - suctionLoss.hfTotalM);
  const dischargeFlangePressPa = suctionFlangePressPa + rho * G_STD * hOpM;

  // Sweep 33 points (0 .. qPlotMaxM3h) for smooth interactive curves
  const steps = 32;
  const systemCurvePts = [];
  const compositeCurvePts = [];
  for (let i = 0; i <= steps; i++) {
    const qM3h = (qPlotMaxM3h * i) / steps;
    const sysPt = evalSystemAtM3h(qM3h);
    systemCurvePts.push({
      qM3h,
      hSysM: sysPt.hSysM,
      hStaticM: hStaticTotalM,
      hFrictionM: sysPt.hFrictionM,
      hValveM: sysPt.hValveM,
    });
    compositeCurvePts.push({
      qM3h,
      hPumpM: evalCompositePumpHeadM(qM3h),
      hSingleM: evalSinglePumpHeadM(qM3h),
    });
  }

  return {
    enabled: Boolean(p.enabled),
    suctionLoss,
    dischargeLoss,
    hStaticTotalM,
    hValveLossM,
    plantNpshaM,
    npshMarginM,
    suctionFlangePressPa,
    dischargeFlangePressPa,
    operatingPoint,
    singleTripPoint,
    systemCurvePts,
    compositeCurvePts,
    stagingMode,
    qPlotMaxM3h,
    pipeMaterialName: mat.name,
  };
}

/**
 * Generates coupled pump wizard specs & piping overrides from a reactor spec and batch recipe.
 */
export function buildReactorCoupledSpecs({ reactorSpec, recipe, chargeTimeMin = 20, unitSystem = 'SI' } = {}) {
  const capL = Number(reactorSpec?.nominal_capacity_l);
  const batchL = Number(recipe?.default_batch_L) || (capL > 0 ? capL * 0.8 : 1000);
  const chargeMin = Math.max(1, Number(chargeTimeMin) || 20);
  const rawFlowM3h = (batchL / 1000) / (chargeMin / 60);
  const flowM3h = Math.max(6, Math.min(180, rawFlowM3h));

  const destPressBarAbs = Number(recipe?.pressure_bar_abs) || 1.5;

  const dims = reactorSpec?.dimensions_mm || {};
  let dischargeStaticElevM = 4.5;
  if (dims.z_top_crown != null && Number(dims.z_top_crown) > 0) {
    dischargeStaticElevM = Number(dims.z_top_crown) / 1000 + 1.5;
  } else {
    const stackMm =
      (Number(dims.h6_min) || 0) +
      (Number(dims.h4) || 0) +
      (Number(dims.h2) || 0) +
      (Number(dims.h3) || 0);
    if (stackMm > 0) {
      dischargeStaticElevM = stackMm / 1000 + 1.5;
    }
  }

  const haystack = `${recipe?.name || ''} ${recipe?.equation || ''} ${recipe?.recipe_id || ''}`.toLowerCase();
  let fluidId = 'water';
  if (haystack.includes('methanol') || haystack.includes('ch₃oh') || haystack.includes('ch3oh')) {
    fluidId = 'methanol';
  } else if (haystack.includes('ethanol') || haystack.includes('c₂h₅oh') || haystack.includes('c2h5oh')) {
    fluidId = 'ethanol';
  } else if (
    haystack.includes('toluene') ||
    haystack.includes('benzene') ||
    haystack.includes('c₆h₆') ||
    haystack.includes('c6h6') ||
    haystack.includes('c₇h₈') ||
    haystack.includes('c7h8')
  ) {
    fluidId = 'toluene';
  } else if (haystack.includes('acetone') || haystack.includes('c₃h₆o') || haystack.includes('c3h6o')) {
    fluidId = 'acetone';
  } else if (haystack.includes('water') || haystack.includes('h₂o') || haystack.includes('h2o')) {
    fluidId = 'water';
  }

  const requiredHeadM = Math.max(18, dischargeStaticElevM - 2.0 + (destPressBarAbs - 1.5) * 10.2 + 8);
  const resolvedUnits = unitSystem === 'US' ? 'US' : 'SI';

  const wizardSpecs = {
    fluidId,
    dutyMode: 'head',
    flowM3h: Number(flowM3h.toFixed(1)),
    requiredHeadM: Number(requiredHeadM.toFixed(1)),
    suctionBarAbs: 1.5,
    tempC: Number(recipe?.feed_T_C ?? 25),
    hazardClass: fluidId === 'water' ? 'benign' : 'flammable',
    unitSystem: resolvedUnits,
  };

  const pipingOverrides = {
    enabled: true,
    destPressBarAbs,
    dischargeStaticElevM: Number(dischargeStaticElevM.toFixed(2)),
    coupledReactorId: reactorSpec?.id || reactorSpec?.reactor_id || reactorSpec?.name || null,
    coupledRecipeId: recipe?.recipe_id || recipe?.id || null,
    chargeTimeMin: chargeMin,
  };

  const reactorLabel = reactorSpec?.name || reactorSpec?.id || 'Reactor';
  const recipeLabel = recipe?.name || recipe?.recipe_id || 'Batch Recipe';
  const flowDisplay =
    resolvedUnits === 'US'
      ? `${(flowM3h * 4.40287).toFixed(1)} GPM`
      : `${flowM3h.toFixed(1)} m³/h`;
  const elevDisplay =
    resolvedUnits === 'US'
      ? `${(dischargeStaticElevM / 0.3048).toFixed(1)} ft`
      : `${dischargeStaticElevM.toFixed(1)} m`;

  const summaryText = `${reactorLabel} · ${recipeLabel}: ${Math.round(batchL)} L in ${chargeMin} min (${flowDisplay}) → ${elevDisplay} elev @ ${destPressBarAbs.toFixed(1)} bar abs (${fluidId})`;

  return { wizardSpecs, pipingOverrides, summaryText };
}
