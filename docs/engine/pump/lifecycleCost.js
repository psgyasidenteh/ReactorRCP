/**
 * Phase 1A — Pump 15-Year Lifecycle Cost (LCC), Energy, CO2 & VFD Payback Engine.
 * Pure browser ES module (zero external deps).
 */

const CO2_KG_PER_KWH = 0.417;

export function createDefaultLccInput(overrides = {}) {
  return {
    operatingHoursYr: 8000,
    electricityRateUsdKwh: 0.12,
    projectLifeYr: 15,
    discountRatePct: 6.0,
    motorEffClass: 'IE3',
    partLoadFlowPct: 75,
    partLoadTimeFrac: 0.65,
    ...overrides,
  };
}

function getStandardCapexMultiplier(standard) {
  switch (standard) {
    case 'API_610_12E':
    case 'API_685':
      return 1.55;
    case 'ISO_5199':
      return 1.15;
    case 'ASME_B73_3':
      return 1.25;
    case 'ASME_B73_1':
    default:
      return 1.0;
  }
}

function getRegimeCapexMultiplier(regimeId) {
  switch (regimeId) {
    case 'slurry':
      return 1.40;
    case 'vertical-sealless':
      return 1.30;
    case 'compressible-liquid':
      return 1.65;
    case 'multistage-bb':
      return 1.25;
    case 'chemical-oh':
    default:
      return 1.0;
  }
}

function getMotorEfficiency(motorRatedKw, effClass) {
  const kw = Math.max(1, Number(motorRatedKw) || 7.5);
  const logFactor = Math.log10(Math.max(1, kw / 3));
  if (effClass === 'IE4') {
    return Math.min(0.96, Math.max(0.93, 0.93 + 0.018 * logFactor));
  }
  return Math.min(0.95, Math.max(0.91, 0.91 + 0.018 * logFactor));
}

/**
 * Computes industrial CAPEX, VFD vs throttle-valve energy & CO2 comparison,
 * annual seal/bearing maintenance, and project-life NPV lifecycle cost.
 */
export function computePumpLifecycleCost(pumpResult, pipingResult, lccInput = {}) {
  const lcc = createDefaultLccInput(lccInput || {});
  const input = pumpResult?.input || {};
  const regime = pumpResult?.regime || {};
  const hyd = pumpResult?.hyd || {};

  const standard = input.standard || 'ASME_B73_1';
  const regimeId = input.regime || regime.regime || 'chemical-oh';
  const stages = Math.max(1, Math.round(Number(input.stages || hyd.stages || 1)));
  const motorRatedKw = Math.max(0.75, Number(input.motorRatedW || 7500) / 1000);
  const shaftPowerKw = Math.max(0.2, Number(regime.governingPowerW || hyd.bhpW || motorRatedKw * 700) / 1000);

  const stagingMode = pipingResult?.stagingMode || 'single';
  const isDual =
    stagingMode === 'parallel_2' || stagingMode === 'standby_2' || stagingMode === 'series_2';
  const pumpCount = isDual ? 2 : 1;
  const runningCount = stagingMode === 'parallel_2' || stagingMode === 'series_2' ? 2 : 1;

  // Industrial CAPEX breakdown
  const stdMult = getStandardCapexMultiplier(standard);
  const regimeMult = getRegimeCapexMultiplier(regimeId);
  const stageFactor = 1 + (stages - 1) * 0.28;

  const perPumpBaseUsd = (4200 + 480 * Math.pow(motorRatedKw, 0.78)) * stageFactor * regimeMult * stdMult;
  const perMotorUsd = (1200 + 260 * Math.pow(motorRatedKw, 0.80)) * (lcc.motorEffClass === 'IE4' ? 1.18 : 1.0);

  let perSealOrMagUsd;
  if (regimeId === 'vertical-sealless') {
    perSealOrMagUsd = (3600 + 220 * motorRatedKw) * (standard === 'API_685' ? 1.25 : 1.0);
  } else if (regimeId === 'slurry') {
    perSealOrMagUsd = 2400 + 95 * motorRatedKw;
  } else if (standard === 'API_610_12E') {
    perSealOrMagUsd = 3800 + 115 * motorRatedKw;
  } else {
    perSealOrMagUsd = 1800 + 65 * motorRatedKw;
  }

  const perVfdUsd = 1800 + 310 * Math.pow(motorRatedKw, 0.78);

  const pumpBaseUsd = perPumpBaseUsd * pumpCount;
  const motorUsd = perMotorUsd * pumpCount;
  const sealOrMagUsd = perSealOrMagUsd * pumpCount;
  const vfdUsd = perVfdUsd * pumpCount;

  const baseEquipUsd = pumpBaseUsd + motorUsd + sealOrMagUsd;
  const installNoVfdUsd = 0.28 * baseEquipUsd;
  const installUsd = installNoVfdUsd + 0.12 * vfdUsd;
  const totalCapexUsd = baseEquipUsd + vfdUsd + installUsd;
  const totalCapexNoVfdUsd = baseEquipUsd + installNoVfdUsd;

  // Electrical power & VFD vs throttle-valve energy comparison
  const etaMotor = getMotorEfficiency(motorRatedKw, lcc.motorEffClass);
  const etaVfd = 0.97;

  const totalShaftKw = shaftPowerKw * runningCount;
  const pElecRatedKw = totalShaftKw / (etaMotor * etaVfd);
  const pElecRatedNoVfdKw = totalShaftKw / etaMotor;

  const operatingHoursYr = Math.max(0, Number(lcc.operatingHoursYr ?? 8000));
  const electricityRateUsdKwh = Math.max(0, Number(lcc.electricityRateUsdKwh ?? 0.12));
  const partLoadFlowPct = Math.max(20, Math.min(100, Number(lcc.partLoadFlowPct ?? 75)));
  const partLoadTimeFrac = Math.max(0, Math.min(1, Number(lcc.partLoadTimeFrac ?? 0.65)));

  const qPart = partLoadFlowPct / 100;
  const hOpM = Number(pipingResult?.operatingPoint?.hOpM || 0);
  const hStaticM = Number(pipingResult?.hStaticTotalM || 0);
  const staticFloorFrac =
    hOpM > 0 ? Math.max(0, Math.min(0.55, hStaticM / hOpM)) : 0.25;

  const vfdPartFactor = staticFloorFrac * qPart + (1 - staticFloorFrac) * Math.pow(qPart, 2.85);
  const throttlePartFactor = 0.45 + 0.55 * qPart;

  const hrsFull = operatingHoursYr * (1 - partLoadTimeFrac);
  const hrsPart = operatingHoursYr * partLoadTimeFrac;

  const annualEnergyKwhVfd = pElecRatedKw * (hrsFull + hrsPart * vfdPartFactor);
  const annualEnergyKwhThrottle = pElecRatedNoVfdKw * (hrsFull + hrsPart * throttlePartFactor);
  const annualEnergySavingsKwh = annualEnergyKwhThrottle - annualEnergyKwhVfd;
  const annualEnergySavingsUsd = annualEnergySavingsKwh * electricityRateUsdKwh;
  const annualEnergyUsd = annualEnergyKwhVfd * electricityRateUsdKwh;
  const co2AvoidedTonnesYr = (Math.max(0, annualEnergySavingsKwh) * CO2_KG_PER_KWH) / 1000;

  const vfdCapexDeltaUsd = totalCapexUsd - totalCapexNoVfdUsd;
  const vfdPaybackMonths =
    annualEnergySavingsUsd > 0 ? (vfdCapexDeltaUsd / annualEnergySavingsUsd) * 12 : null;

  // Annual maintenance allowance
  let sealMaintPerPump;
  let bearingWearPerPump;
  if (regimeId === 'vertical-sealless') {
    sealMaintPerPump = 0; // Sealless mag-drive: zero mechanical seal face replacements
    bearingWearPerPump = 950 + 28 * motorRatedKw;
  } else if (regimeId === 'slurry') {
    sealMaintPerPump = 3200 + 85 * motorRatedKw;
    bearingWearPerPump = 2400 + 70 * motorRatedKw;
  } else if (regimeId === 'multistage-bb' || regimeId === 'compressible-liquid') {
    sealMaintPerPump = 2200 + 55 * motorRatedKw;
    bearingWearPerPump = 1450 + 38 * motorRatedKw;
  } else {
    sealMaintPerPump = 1400 + 35 * motorRatedKw;
    bearingWearPerPump = 850 + 24 * motorRatedKw;
  }

  const maintCountFactor = runningCount + (pumpCount - runningCount) * 0.25;
  const sealMaintUsdYr = sealMaintPerPump * maintCountFactor;
  const bearingWearUsdYr = bearingWearPerPump * maintCountFactor;
  const annualMaintUsd = sealMaintUsdYr + bearingWearUsdYr;

  // NPV Lifecycle Cost
  const projectLifeYr = Math.max(1, Math.round(Number(lcc.projectLifeYr ?? 15)));
  const r = Math.max(0, Number(lcc.discountRatePct ?? 6.0)) / 100;
  const npvFactor = r > 0 ? (1 - Math.pow(1 + r, -projectLifeYr)) / r : projectLifeYr;

  const capexPvUsd = totalCapexUsd;
  const energyPvUsd = annualEnergyUsd * npvFactor;
  const maintPvUsd = annualMaintUsd * npvFactor;
  const totalLccUsd = capexPvUsd + energyPvUsd + maintPvUsd;
  const totalLccNoVfdUsd =
    totalCapexNoVfdUsd +
    annualEnergyKwhThrottle * electricityRateUsdKwh * npvFactor +
    maintPvUsd;

  const denom = Math.max(1e-6, totalLccUsd);
  const capexPct = (capexPvUsd / denom) * 100;
  const energyPct = (energyPvUsd / denom) * 100;
  const maintPct = (maintPvUsd / denom) * 100;

  return {
    // CAPEX
    pumpBaseUsd,
    motorUsd,
    sealOrMagUsd,
    vfdUsd,
    installUsd,
    totalCapexUsd,
    totalCapexNoVfdUsd,
    // Efficiency & Power
    etaMotor,
    etaVfd,
    pElecRatedKw,
    // Energy & CO2
    annualEnergyKwhVfd,
    annualEnergyKwhThrottle,
    annualEnergySavingsKwh,
    annualEnergySavingsUsd,
    co2AvoidedTonnesYr,
    vfdPaybackMonths,
    annualEnergyUsd,
    // Maintenance
    sealMaintUsdYr,
    bearingWearUsdYr,
    annualMaintUsd,
    // NPV Lifecycle Cost
    capexPvUsd,
    energyPvUsd,
    maintPvUsd,
    totalLccUsd,
    totalLccNoVfdUsd,
    capexPct,
    energyPct,
    maintPct,
    npvFactor,
    projectLifeYr,
  };
}
