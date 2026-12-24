/**
 * Phase 1 — Canonical Data Contracts, Governing Standard Limits & Material Libraries.
 * Mirrors the StreamState, PumpRegime, GoverningStandard, and KPI Gate specification.
 */

export const PUMP_REGIMES = {
  'chemical-oh': {
    id: 'chemical-oh',
    name: '1. Single-Stage Chemical (OH)',
    shortName: 'Chemical OH',
    defaultStandard: 'ASME_B73_1',
    defaultFluid: 'water',
    summary: 'ASME B73.1 / ISO 5199 / API 610 OH1–OH6 end-suction overhung chemical service.',
  },
  'multistage-bb': {
    id: 'multistage-bb',
    name: '2. Multistage & Double-Suction (BB)',
    shortName: 'Multistage BB',
    defaultStandard: 'API_610_12E',
    defaultFluid: 'toluene',
    summary: 'BB1–BB5 multistage high-head / double-suction with axial balance drum & opposed impellers.',
  },
  'vertical-sealless': {
    id: 'vertical-sealless',
    name: '3. Vertical, Canned & Mag-Drive (VS/Sealless)',
    shortName: 'VS / Sealless',
    defaultStandard: 'API_685',
    defaultFluid: 'methanol',
    summary: 'ASME B73.3 / API 685 sealless mag-drive eddy-current loss & shroud thermal margin.',
  },
  'slurry': {
    id: 'slurry',
    name: '4. Slurry & Abrasive (HI 12.1–12.6)',
    shortName: 'Slurry',
    defaultStandard: 'ISO_5199',
    defaultFluid: 'slurry_silica',
    summary: 'Warman / ANSI/HI 12.1–12.6 HR/ER derating, Durand settling velocity VL & alloy selection.',
  },
  'compressible-liquid': {
    id: 'compressible-liquid',
    name: '5. Compressible Liquids (Dense CO₂ / Light Ends)',
    shortName: 'Dense CO₂',
    defaultStandard: 'API_610_12E',
    defaultFluid: 'dense_co2',
    summary: 'Lobanoff & Ross Ch. 10 5-step isentropic + PH flash comparing GHP vs incompressible BHP.',
  },
};

export const GOVERNING_STANDARDS = {
  ASME_B73_1: {
    id: 'ASME_B73_1',
    label: 'ASME B73.1 (Chemical)',
    flangeClass: 'ANSI Class 125/150 / 300',
    minL10h: 17500,
    maxShaftDeflectionMm: 0.13,
    minNpshMarginM: 0.9,
    maxVibrationMmS: 5.0,
    hydrotestFactor: 1.5,
  },
  ISO_5199: {
    id: 'ISO_5199',
    label: 'ISO 5199 (Class II)',
    flangeClass: 'EN 1092-1 PN16 / PN40',
    minL10h: 17500,
    maxShaftDeflectionMm: 0.05,
    minNpshMarginM: 0.9,
    maxVibrationMmS: 4.5,
    hydrotestFactor: 1.5,
  },
  API_610_12E: {
    id: 'API_610_12E',
    label: 'API 610 12th Ed. / ISO 13709',
    flangeClass: 'ASME Class 300+ (to 200+ bar)',
    minL10h: 25000,
    maxShaftDeflectionMm: 0.05,
    minNpshMarginM: 1.0,
    maxVibrationMmS: 3.0,
    hydrotestFactor: 1.5,
  },
  ASME_B73_3: {
    id: 'ASME_B73_3',
    label: 'ASME B73.3 (Sealless)',
    flangeClass: 'ANSI Class 150 / 300 Sealless',
    minL10h: 17500,
    maxShaftDeflectionMm: 0.08,
    minNpshMarginM: 1.0,
    maxVibrationMmS: 4.5,
    hydrotestFactor: 1.5,
  },
  API_685: {
    id: 'API_685',
    label: 'API 685 (Sealless Refinery)',
    flangeClass: 'ASME Class 300+ Sealless',
    minL10h: 25000,
    maxShaftDeflectionMm: 0.05,
    minNpshMarginM: 1.0,
    maxVibrationMmS: 3.0,
    hydrotestFactor: 1.5,
  },
};

export const SHAFT_MATERIALS = {
  '316SS': { name: 'AISI 316L Stainless', yieldMPa: 205, enduranceMPa: 175, E_GPa: 193, densityKgM3: 8000 },
  '17-4PH': { name: '17-4PH (H1150)', yieldMPa: 725, enduranceMPa: 410, E_GPa: 197, densityKgM3: 7780 },
  'Duplex': { name: 'Duplex 2205 (UNS S31803)', yieldMPa: 450, enduranceMPa: 290, E_GPa: 200, densityKgM3: 7805 },
  'K-500': { name: 'Monel K-500', yieldMPa: 690, enduranceMPa: 310, E_GPa: 179, densityKgM3: 8440 },
};

export const SEAL_FACE_PAIRS = {
  'Carbon/SiC': { name: 'Carbon-Graphite vs. SiC', pvLimitBarMs: 175, frictionCoeff: 0.06, maxTempC: 260 },
  'SiC/SiC': { name: 'Silicon Carbide vs. SiC (Abrasive)', pvLimitBarMs: 120, frictionCoeff: 0.08, maxTempC: 300 },
  'Carbon/Ceramic': { name: 'Carbon vs. Alumina Ceramic (Type 21)', pvLimitBarMs: 85, frictionCoeff: 0.07, maxTempC: 180 },
};

export const CONTAINMENT_SHELLS = {
  'Alloy C-276': { name: 'Hastelloy C-276 Metallic Shell', eddyLossFrac: 0.095, maxTempC: 260 },
  'Titanium': { name: 'Titanium Grade 5 Shell', eddyLossFrac: 0.065, maxTempC: 220 },
  'Ceramic/CFRP': { name: 'Zirconia Ceramic / CFRP Zero-Eddy', eddyLossFrac: 0.005, maxTempC: 180 },
};

/**
 * Default engineering input state anchored to EBARA TH 50-200 (DN80 x DN50, D2 = 200 mm, 10 HP, 3500 RPM).
 */
export function createDefaultPumpInput(overrides = {}) {
  return {
    regime: 'chemical-oh',
    standard: 'ASME_B73_1',
    unitSystem: 'SI',
    fluidId: 'water',
    hazardClass: 'benign', // 'benign' | 'flammable' | 'toxic' | 'crystallizing'
    pH: 7.0,
    flowRatedM3S: 36 / 3600, // 36 m3/h BEP
    suctionPressPa: 1.5e5, // 1.50 bar abs
    staticElevationM: 22.0,
    pipeLossCoeff: 0.011, // m / (m3/h)^2 -> ~14 m friction at 36 m3/h
    tempSuctionK: 298.15, // 25 °C
    gasVolumeFractionPct: 0.0,
    // Geometry (EBARA TH 50-200 baseline)
    speedRpm: 3500,
    stages: 1,
    doubleSuctionFirstStage: false,
    voluteType: 'single', // 'single' | 'double'
    impellerDiaM: 0.200,
    impellerMaxDiaM: 0.210,
    impellerExitWidthM: 0.018,
    vaneCount: 6,
    suctionPipeIdM: 0.080, // DN80
    dischargePipeIdM: 0.050, // DN50
    pipeWallThicknessM: 0.0045,
    wearRingClearM: 0.00020, // 0.20 mm radial
    motorRatedW: 7500, // 10 HP / 7.5 kW WEG 213/5JP
    // Slurry
    cwMassFrac: 0.25,
    solidDensityKgM3: 2650,
    d50Microns: 220,
    abrasionClass: 2,
    // Mechanical & Shaft (EBARA 213/5JP stepped shaft)
    shaftMat: '316SS',
    shaftDiaSealM: 0.035,
    shaftSpanM: 0.253, // DE 6308 to NDE 6208 bearing span
    shaftOverhangM: 0.165, // impeller CL to DE bearing
    bearingDynamicC_N: 41000, // 6308 deep-groove ball bearing C = 41 kN
    bearingType: 'ball', // 'ball' | 'roller'
    bearingOilIsoVg: 46,
    bearingTempC: 65,
    // API 682 Mechanical Seal
    sealBalanceB: 0.72,
    sealFacePair: 'Carbon/Ceramic',
    sealSpringPressPa: 2.0e5, // 2 bar spring closing pressure
    sealFaceWidthM: 0.0045,
    // Sealless Mag-Drive
    containmentShell: 'Alloy C-276',
    magFlushFrac: 0.04,
    // Optional target discharge pressure for compressible liquid (CO2) mode
    dischargeTargetPressPa: null,
    // Optional ChemSep property package override ('auto' | 'dippr_ideal' | 'nrtl' | 'scatchard_hildebrand' | 'peng_robinson' | 'srk' | 'chao_seader')
    propertyPackage: 'auto',
    ...overrides,
  };
}
