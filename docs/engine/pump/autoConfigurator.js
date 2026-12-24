/**
 * First-Principles Guided Pump Specification Auto-Configurator.
 *
 * Accepts process/duty engineering specifications from the Wizard modal and computes:
 *  - Optimal Pump Regime (OH / BB / VS-Sealless / Slurry / Compressible Dense CO2)
 *  - Governing Standard alignment, Stage Count (Zst), Impeller Trim (D2), Vane Count (Zv)
 *  - Suction & Discharge pipe DN sizes (respecting velocity envelopes & Durand VL)
 *  - Standard IEC/NEMA Motor Frame Rating (1.15–1.35x margin over max(BHP, GHP))
 *  - Shaft Diameter & Metallurgy (meeting deflection y_seal & Soderberg FoS gates)
 *  - API 682 Mechanical Seal Face Pair, Balance Ratio & Containment Shell
 *  - Concise engineering rationale (`decisions[]`) & physical CAD change list (`cadChanges[]`)
 */

import { G_STD, fromSI, toSI } from '../units.js';
import {
  PUMP_REGIMES,
  GOVERNING_STANDARDS,
  createDefaultPumpInput,
} from '../thermo/types.js';
import { FLUID_LIBRARY, evaluateStreamFastPath } from '../thermo/tsFastPath.js';
import { getFluidMeta } from '../thermo/chemicalCatalog.js';
import { runPumpDesign } from './index.js';

export const STANDARD_MOTOR_KW = [
  3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200,
];

export const STANDARD_PIPE_DN_MM = [32, 40, 50, 65, 80, 100, 125, 150];

const BEARING_C_BY_SHAFT_MM = [
  [35, 41000],
  [40, 52000],
  [45, 68000],
  [50, 88000],
  [55, 112000],
  [60, 138000],
];

const SHAFT_DIAS_MM = [35, 40, 45, 50, 55, 60];

const K_H_BASE = (44.5 - 36.0) / (36.0 * 36.0);

export const WIZARD_PRESETS = {
  chemical_transfer: {
    id: 'chemical_transfer',
    label: 'Chemical Transfer',
    shortDesc: 'ASME B73.1 · Single-Stage OH',
    fluidId: 'water',
    dutyMode: 'head',
    flowM3h: 36,
    requiredHeadM: 36,
    dischargeTargetBarAbs: 5.0,
    suctionBarAbs: 1.5,
    tempC: 25,
    standard: 'ASME_B73_1',
    preferredRegime: 'auto',
    hazardClass: 'benign',
    zeroLeakage: false,
    hasSolids: false,
    cwPct: 0,
    d50Microns: 220,
    abrasionClass: 2,
    pH: 7.0,
    gasVolumeFractionPct: 0,
    speedRpm: 'auto',
    containmentShell: 'Alloy C-276',
    unitSystem: 'SI',
  },
  multistage_hc: {
    id: 'multistage_hc',
    label: 'High-Head HC (BB)',
    shortDesc: 'API 610 · 4-Stage · Plan 53',
    fluidId: 'toluene',
    dutyMode: 'head',
    flowM3h: 42,
    requiredHeadM: 145,
    dischargeTargetBarAbs: 16.0,
    suctionBarAbs: 3.0,
    tempC: 60,
    standard: 'API_610_12E',
    preferredRegime: 'auto',
    hazardClass: 'flammable',
    zeroLeakage: false,
    hasSolids: false,
    cwPct: 0,
    d50Microns: 220,
    abrasionClass: 2,
    pH: 7.0,
    gasVolumeFractionPct: 0,
    speedRpm: 3500,
    containmentShell: 'Alloy C-276',
    unitSystem: 'SI',
  },
  sealless_toxic: {
    id: 'sealless_toxic',
    label: 'Zero-Leakage Mag-Drive',
    shortDesc: 'API 685 · Sealless Shroud',
    fluidId: 'methanol',
    dutyMode: 'head',
    flowM3h: 28,
    requiredHeadM: 38,
    dischargeTargetBarAbs: 5.5,
    suctionBarAbs: 2.2,
    tempC: 35,
    standard: 'API_685',
    preferredRegime: 'auto',
    hazardClass: 'toxic',
    zeroLeakage: true,
    hasSolids: false,
    cwPct: 0,
    d50Microns: 220,
    abrasionClass: 2,
    pH: 7.0,
    gasVolumeFractionPct: 0,
    speedRpm: 3500,
    containmentShell: 'Alloy C-276',
    unitSystem: 'SI',
  },
  slurry_mining: {
    id: 'slurry_mining',
    label: 'Abrasive Slurry',
    shortDesc: 'High-Chrome · Plan 31 Cyclone',
    fluidId: 'slurry_silica',
    dutyMode: 'head',
    flowM3h: 34,
    requiredHeadM: 30,
    dischargeTargetBarAbs: 5.8,
    suctionBarAbs: 1.8,
    tempC: 25,
    standard: 'ISO_5199',
    preferredRegime: 'auto',
    hazardClass: 'benign',
    zeroLeakage: false,
    hasSolids: true,
    cwPct: 30,
    d50Microns: 220,
    abrasionClass: 3,
    pH: 7.0,
    gasVolumeFractionPct: 0,
    speedRpm: 3500,
    containmentShell: 'Alloy C-276',
    unitSystem: 'SI',
  },
  dense_co2: {
    id: 'dense_co2',
    label: 'Supercritical CO₂',
    shortDesc: 'API 610 BB5 · Heavy Barrel',
    fluidId: 'dense_co2',
    dutyMode: 'pressure',
    flowM3h: 32,
    requiredHeadM: 680,
    dischargeTargetBarAbs: 135,
    suctionBarAbs: 80,
    tempC: 22,
    standard: 'API_610_12E',
    preferredRegime: 'auto',
    hazardClass: 'benign',
    zeroLeakage: false,
    hasSolids: false,
    cwPct: 0,
    d50Microns: 220,
    abrasionClass: 2,
    pH: 7.0,
    gasVolumeFractionPct: 0,
    speedRpm: 3500,
    containmentShell: 'Alloy C-276',
    unitSystem: 'SI',
  },
};

function snapPipeDN(targetDiaM, minDiaM = 0.032, maxDiaM = 0.150) {
  const reqMm = Math.max(minDiaM, Math.min(maxDiaM, targetDiaM)) * 1000;
  for (const dn of STANDARD_PIPE_DN_MM) {
    if (dn >= reqMm - 1.5) return dn / 1000;
  }
  return maxDiaM;
}

function nextMotorKw(reqKw) {
  for (const kw of STANDARD_MOTOR_KW) {
    if (kw >= reqKw) return kw;
  }
  return STANDARD_MOTOR_KW[STANDARD_MOTOR_KW.length - 1];
}

function bearingCForShaft(diaMm) {
  for (const [d, c] of BEARING_C_BY_SHAFT_MM) {
    if (d >= diaMm) return c;
  }
  return 138000;
}

function buildCadChanges(input, result) {
  const changes = [];
  const d2Mm = Math.round(input.impellerDiaM * 1000);
  const dn1 = Math.round(input.suctionPipeIdM * 1000);
  const dn2 = Math.round(input.dischargePipeIdM * 1000);
  const motorKw = (input.motorRatedW / 1000).toFixed(1).replace(/\.0$/, '');

  if (input.regime === 'compressible-liquid') {
    changes.push(`BB5 forged Class 600/900 barrel casing (${input.stages} stages) + heavy ring-joint flanges`);
  } else if (input.stages > 1) {
    changes.push(`${input.stages}-stage interstage diffuser stack, 8 tie-bolts & balance-drum return line`);
  } else {
    changes.push(`Single-stage volute casing scaled to D₂ = ${d2Mm} mm impeller`);
  }

  if (input.doubleSuctionFirstStage) {
    changes.push('Double-suction twin-eye suction crossover collar (reduced NPSHr)');
  }

  changes.push(`Companion flanges morphed to DN${dn1} suction × DN${dn2} discharge`);
  changes.push(`TEFC driver frame scaled to ${motorKw} kW (${(input.motorRatedW / 745.7).toFixed(1)} HP) with flush skid risers`);

  if (input.regime === 'vertical-sealless') {
    changes.push(`Sealless Mag-Drive coupling bell + ${input.containmentShell} containment shroud + RTD sensor`);
  } else {
    changes.push(`API 682 seal hardware: ${result.mech.seal.api682Plan}`);
  }

  if (input.regime === 'slurry') {
    const met = result.regime.slurry?.metallurgy || 'High-Chrome 27% Cr';
    changes.push(`Armored wet-end finish (${met.split(' (')[0]}) + bolted radial casing ribs`);
  }

  return changes;
}

export function autoConfigurePumpFromSpecs(rawSpecs = {}, { recipesData = null } = {}) {
  const s = { ...WIZARD_PRESETS.chemical_transfer, ...rawSpecs };
  const unitSystem = s.unitSystem === 'US' ? 'US' : 'SI';
  const decisions = [];

  // Normalize fluid & solids trigger (supports Core 8 + 418+ DIPPR chemicals)
  const reqFluid = getFluidMeta(s.fluidId);
  const hasSolids = Boolean(s.hasSolids || reqFluid.isSlurry);
  let fluidId = reqFluid.id;
  if (hasSolids && !reqFluid.isSlurry) {
    fluidId = 'slurry_silica';
    decisions.push('Solids flag enabled: switched thermodynamic model to Silica Slurry carrier.');
  }
  const fluid = getFluidMeta(fluidId);

  const flowM3h = Math.max(4, Math.min(200, Number(s.flowM3h || 36)));
  const flowRatedM3S = toSI.m3hToM3s(flowM3h);
  const suctionBar = Math.max(
    fluid.isCompressibleEOS ? 45 : 0.8,
    Math.min(fluid.isCompressibleEOS ? 110 : 40, Number(s.suctionBarAbs || fluid.defaultSuctionBar))
  );
  const suctionPressPa = toSI.barToPa(suctionBar);
  const tempC = Math.max(fluid.minTempC, Math.min(fluid.maxTempC, Number(s.tempC ?? fluid.defaultTempC)));
  const tempSuctionK = toSI.cToK(tempC);
  const hazardClass = s.hazardClass || fluid.corrosiveFlag || 'benign';
  const cwMassFrac = hasSolids ? Math.max(0.05, Math.min(0.65, Number(s.cwPct || 25) / 100)) : 0;
  const d50Microns = hasSolids ? Math.max(30, Math.min(2000, Number(s.d50Microns || 220))) : 220;
  const abrasionClass = Math.max(1, Math.min(3, Math.round(Number(s.abrasionClass || 2))));
  const pH = Number(s.pH ?? 7.0);
  const gasVolumeFractionPct = Math.max(0, Math.min(15, Number(s.gasVolumeFractionPct || 0)));
  const propertyPackage = s.propertyPackage && s.propertyPackage !== 'auto' ? s.propertyPackage : 'auto';

  // Tier 1 seed stream evaluation for exact density & viscosity
  const seedInput = createDefaultPumpInput({
    fluidId,
    propertyPackage,
    flowRatedM3S,
    suctionPressPa,
    tempSuctionK,
    cwMassFrac,
    d50Microns,
    abrasionClass,
    pH,
    gasVolumeFractionPct,
    unitSystem,
  });
  const seedStream = evaluateStreamFastPath(seedInput);

  // Target head vs discharge pressure
  const dutyMode = s.dutyMode === 'pressure' ? 'pressure' : 'head';
  let requiredHeadM;
  let dischargeTargetPressPa = null;
  if (dutyMode === 'pressure') {
    const p2Bar = Math.max(suctionBar + 0.8, Number(s.dischargeTargetBarAbs || suctionBar + 4));
    dischargeTargetPressPa = toSI.barToPa(p2Bar);
    requiredHeadM = Math.max(8, (dischargeTargetPressPa - suctionPressPa) / (seedStream.densityKgM3 * G_STD));
  } else {
    requiredHeadM = Math.max(8, Math.min(850, Number(s.requiredHeadM || 36)));
    dischargeTargetPressPa = suctionPressPa + seedStream.densityKgM3 * G_STD * requiredHeadM;
  }

  // Auto-select Governing Standard & Regime
  let standard = GOVERNING_STANDARDS[s.standard] ? s.standard : 'ASME_B73_1';
  let regime = s.preferredRegime && s.preferredRegime !== 'auto' && PUMP_REGIMES[s.preferredRegime]
    ? s.preferredRegime
    : null;

  if (!regime) {
    if (fluid.isCompressibleEOS) {
      regime = 'compressible-liquid';
      standard = 'API_610_12E';
      decisions.push('Dense-phase EOS fluid detected → selected Compressible Liquid (BB5) under API 610 12th Ed.');
    } else if (hasSolids) {
      regime = 'slurry';
      decisions.push(`Abrasive solids (${Math.round(cwMassFrac * 100)}% wt, d₅₀=${d50Microns} μm) → selected Slurry HI 12.1–12.6 regime.`);
    } else if (s.zeroLeakage || standard === 'API_685' || standard === 'ASME_B73_3') {
      regime = 'vertical-sealless';
      if (standard !== 'API_685' && standard !== 'ASME_B73_3') {
        standard = (hazardClass === 'toxic' || hazardClass === 'flammable') ? 'API_685' : 'ASME_B73_3';
      }
      decisions.push(`Zero-leakage requirement (${hazardClass}) → selected Sealless Mag-Drive under ${GOVERNING_STANDARDS[standard].label}.`);
    } else if (requiredHeadM > 68) {
      regime = 'multistage-bb';
      if (standard === 'ASME_B73_1' && requiredHeadM > 110) {
        standard = 'API_610_12E';
      }
      decisions.push(`High total head (${requiredHeadM.toFixed(0)} m > 68 m single-stage limit) → selected Multistage BB.`);
    } else {
      regime = 'chemical-oh';
      decisions.push(`Moderate head (${requiredHeadM.toFixed(0)} m), clean liquid → selected Single-Stage Chemical OH.`);
    }
  } else {
    decisions.push(`User override regime: ${PUMP_REGIMES[regime].shortName} (${GOVERNING_STANDARDS[standard].label}).`);
  }

  // Ensure standard matches sealless selection if user chose sealless override
  if (regime === 'vertical-sealless' && standard !== 'API_685' && standard !== 'ASME_B73_3') {
    standard = (hazardClass === 'toxic' || hazardClass === 'flammable') ? 'API_685' : 'ASME_B73_3';
  }
  if (regime === 'compressible-liquid') {
    standard = 'API_610_12E';
  }

  // Drive Speed Selection
  let speedRpm;
  if (s.speedRpm === 'auto' || !s.speedRpm) {
    if (regime === 'slurry') {
      speedRpm = requiredHeadM <= 14 ? 1750 : (requiredHeadM > 22 ? 3500 : 2950);
    } else if (seedStream.dynamicViscosityPaS > 0.08) {
      speedRpm = 1750;
    } else if (requiredHeadM < 32 && regime === 'chemical-oh') {
      speedRpm = 2950;
    } else {
      speedRpm = 3500;
    }
    decisions.push(`Auto-selected ${speedRpm} RPM driver speed based on head (${requiredHeadM.toFixed(0)} m) & viscosity/wear.`);
  } else {
    speedRpm = Math.max(1200, Math.min(3600, Number(s.speedRpm)));
  }

  // Stage count & Impeller Diameter D2 solver using exact affinity scaling
  const nRatio = speedRpm / 3500;
  const maxStageHeadRef = 44.5 * nRatio * nRatio;
  const minStages = regime === 'multistage-bb'
    ? (requiredHeadM > 60 ? 2 : 1)
    : (regime === 'compressible-liquid' && (dischargeTargetPressPa - suctionPressPa) > 30e5 ? 4 : 1);

  let stages = minStages;
  let impellerDiaM = 0.200;
  // Estimate slight head margin for multistage crossover / slurry derating
  const headAllowance = regime === 'multistage-bb' ? 1.07 : (regime === 'slurry' ? 1.12 : 1.0);
  const effectiveTargetH = Math.min(requiredHeadM * headAllowance, regime === 'compressible-liquid' ? 350 : 900);

  for (let z = minStages; z <= 8; z++) {
    const hStageTarget = effectiveTargetH / z;
    const dRatioReq = Math.sqrt((hStageTarget + K_H_BASE * flowM3h * flowM3h) / Math.max(1e-3, maxStageHeadRef));
    const d2Candidate = 0.200 * dRatioReq;
    stages = z;
    impellerDiaM = Math.max(0.152, Math.min(0.210, d2Candidate));
    if (d2Candidate <= 0.208 || z === 8) {
      break;
    }
  }
  if (regime === 'multistage-bb' && stages < 2) stages = 2;
  if (regime === 'compressible-liquid' && stages < 4) stages = 4;

  // For single-stage pump keep nice even mm trim
  impellerDiaM = Math.round(impellerDiaM * 500) / 500; // 2 mm increments

  // Volute & Vane Count
  const voluteType = (stages >= 2 || standard === 'API_610_12E' || requiredHeadM > 55) ? 'double' : 'single';
  const vaneCount = regime === 'slurry' ? 5 : ((regime === 'multistage-bb' || regime === 'compressible-liquid') ? 7 : 6);

  // Pipe Sizing (DN1 suction target ~1.8 m/s, DN2 discharge target ~3.0 m/s)
  const targetSuctionDiaM = Math.sqrt((4 * flowRatedM3S) / (Math.PI * (regime === 'slurry' ? 2.2 : 1.8)));
  let targetDischDiaM = Math.sqrt((4 * flowRatedM3S) / (Math.PI * (regime === 'slurry' ? 3.2 : 3.0)));

  if (regime === 'slurry') {
    const ss = Math.max(1.2, 2.65);
    // Ensure v_discharge > 1.25 * V_L
    const maxSafeD = Math.pow((4 * flowRatedM3S) / (Math.PI * 1.25 * 1.15 * Math.sqrt(2 * G_STD * (ss - 1))), 0.4);
    targetDischDiaM = Math.min(targetDischDiaM, Math.max(0.032, maxSafeD));
  }
  const dischargePipeIdM = snapPipeDN(targetDischDiaM, 0.032, 0.125);
  const suctionPipeIdM = snapPipeDN(Math.max(targetSuctionDiaM, dischargePipeIdM * 1.15), dischargePipeIdM, 0.150);

  // System curve anchored to exact user duty point (H_sys(Q_duty) = H_req)
  const hSysAnchor = regime === 'compressible-liquid' ? Math.min(requiredHeadM, 300) : requiredHeadM;
  const staticElevationM = Number((hSysAnchor * 0.55).toFixed(2));
  const pipeLossCoeff = Number(Math.max(0.0005, (hSysAnchor * 0.45) / Math.max(1, flowM3h * flowM3h)).toFixed(5));

  // Initial mechanical, shaft, seal & shell picks
  const deltaPBar = (dischargeTargetPressPa - suctionPressPa) / 1e5;
  let sealFacePair = 'Carbon/Ceramic';
  let sealBalanceB = 0.72;
  if (regime === 'slurry') {
    sealFacePair = 'SiC/SiC';
    sealBalanceB = 0.68;
  } else if (
    standard === 'API_610_12E' ||
    hazardClass === 'toxic' ||
    hazardClass === 'flammable' ||
    regime === 'compressible-liquid' ||
    deltaPBar > 12
  ) {
    sealFacePair = 'Carbon/SiC';
    sealBalanceB = regime === 'compressible-liquid' ? 0.60 : 0.64;
  }

  let shaftMat = '316SS';
  if (regime === 'slurry' || pH < 4.5 || pH > 10.5) shaftMat = 'Duplex';
  else if (regime === 'compressible-liquid' || stages >= 3 || standard === 'API_610_12E') shaftMat = '17-4PH';

  let shaftIdx = stages >= 4 ? 3 : (stages >= 2 ? 2 : 0);
  if (regime === 'compressible-liquid') shaftIdx = Math.max(shaftIdx, 4);

  let containmentShell = s.containmentShell || 'Alloy C-276';
  let doubleSuctionFirstStage = false;
  let motorRatedW = 7500;

  let input = null;
  let result = null;

  // Iterative refinement loop (max 5 passes) to satisfy Driver, Deflection, FoS, L10h, Sealless ΔT & NPSH
  for (let pass = 0; pass < 5; pass++) {
    const shaftDiaMm = SHAFT_DIAS_MM[Math.min(SHAFT_DIAS_MM.length - 1, shaftIdx)];
    input = createDefaultPumpInput({
      regime,
      standard,
      unitSystem,
      fluidId,
      hazardClass,
      pH,
      flowRatedM3S,
      suctionPressPa,
      staticElevationM,
      pipeLossCoeff,
      tempSuctionK,
      gasVolumeFractionPct,
      speedRpm,
      stages,
      doubleSuctionFirstStage,
      voluteType,
      impellerDiaM,
      impellerMaxDiaM: Math.max(0.210, impellerDiaM + 0.006),
      vaneCount,
      suctionPipeIdM,
      dischargePipeIdM,
      motorRatedW,
      cwMassFrac,
      d50Microns,
      abrasionClass,
      shaftMat,
      shaftDiaSealM: shaftDiaMm / 1000,
      bearingDynamicC_N: bearingCForShaft(shaftDiaMm),
      sealBalanceB,
      sealFacePair,
      containmentShell,
      dischargeTargetPressPa: regime === 'compressible-liquid' ? dischargeTargetPressPa : null,
      propertyPackage,
    });

    result = runPumpDesign(input, { recipesData });
    let changed = false;

    // 1. Driver motor rating with 1.22x safety margin over max(BHP, GHP)
    const reqMotorKw = Math.max(3, (result.regime.governingPowerW / 1000) * 1.22);
    const chosenMotorW = nextMotorKw(reqMotorKw) * 1000;
    if (chosenMotorW > motorRatedW) {
      motorRatedW = chosenMotorW;
      changed = true;
    }

    // 2. Shaft deflection & Soderberg FoS
    const deflLimit = result.mech.standard.maxShaftDeflectionMm;
    if (
      (result.mech.shaft.ySealMm > deflLimit || result.mech.shaft.soderbergFoS < 2.2 || result.mech.bearings.l10h < result.mech.standard.minL10h) &&
      shaftIdx < SHAFT_DIAS_MM.length - 1
    ) {
      shaftIdx++;
      changed = true;
    }

    // 3. Upgrade shaft alloy if Soderberg FoS still tight at larger shaft
    if (result.mech.shaft.soderbergFoS < 2.0 && shaftMat === '316SS') {
      shaftMat = 'Duplex';
      changed = true;
    } else if (result.mech.shaft.soderbergFoS < 2.0 && shaftMat === 'Duplex') {
      shaftMat = '17-4PH';
      changed = true;
    }

    // 4. Double-suction first stage if NPSH margin is tight
    if (
      !doubleSuctionFirstStage &&
      result.hyd.npshMarginM < result.mech.standard.minNpshMarginM &&
      (stages >= 2 || regime === 'multistage-bb' || flowM3h >= 40)
    ) {
      doubleSuctionFirstStage = true;
      changed = true;
    }

    // 5. Mag-Drive containment shell upgrade if eddy-current heat rise too high
    if (
      regime === 'vertical-sealless' &&
      containmentShell !== 'Ceramic/CFRP' &&
      (result.regime.deltaTMagC > 10 || (streamMarginBar(result.stream) < 1.2))
    ) {
      containmentShell = 'Ceramic/CFRP';
      changed = true;
    }

    if (!changed) break;
  }

  decisions.push(
    `Sized ${stages} stage${stages > 1 ? 's' : ''} × Ø${Math.round(impellerDiaM * 1000)} mm (${vaneCount}-vane, ${voluteType} volute), DN${Math.round(suctionPipeIdM * 1000)}×DN${Math.round(dischargePipeIdM * 1000)} flanges.`
  );
  decisions.push(
    `Driver: ${(motorRatedW / 1000).toFixed(1).replace(/\.0$/, '')} kW (${(motorRatedW / 745.7).toFixed(1)} HP) for ${(result.regime.governingPowerW / 1000).toFixed(2)} kW shaft load (${(motorRatedW / Math.max(1, result.regime.governingPowerW)).toFixed(2)}× margin).`
  );
  decisions.push(
    `Shaft: Ø${Math.round(input.shaftDiaSealM * 1000)} mm ${shaftMat} (y_seal ${result.mech.shaft.ySealMm.toFixed(3)} mm vs ≤${result.mech.standard.maxShaftDeflectionMm.toFixed(2)} mm limit, FoS ${result.mech.shaft.soderbergFoS.toFixed(1)}).`
  );
  if (regime === 'vertical-sealless') {
    decisions.push(`Containment shell: ${containmentShell} (eddy ΔT_mag +${result.regime.deltaTMagC.toFixed(1)} °C).`);
  } else {
    decisions.push(`Seal & Flush: ${sealFacePair} (b=${sealBalanceB.toFixed(2)}) · ${result.mech.seal.api682Plan}.`);
  }
  if (doubleSuctionFirstStage) {
    decisions.push('Enabled double-suction 1st stage impeller to improve NPSH margin.');
  }

  const cadChanges = buildCadChanges(input, result);
  return { input, result, decisions, cadChanges };
}

function streamMarginBar(stream) {
  return (stream.pressurePa - stream.vaporPressurePa) / 1e5;
}
