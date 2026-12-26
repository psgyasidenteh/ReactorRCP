/**
 * Reaction Recipe & Process Configuration Wizard Engine (Fogler 1st Principles + ChemSep/DIPPR SI).
 *
 * Covers:
 *   - 6 Industries (Fine Chemicals, Pharma/API, Petrochemicals, Polymers, Green CO2, Custom Builder)
 *   - 4 Fogler Reactor Configurations (Batch, Semi-Batch / Fed-Batch, CSTR, Reflux Batch)
 *   - 16 Fully-Validated Industrial Reactions built from verified `dipprDb.json` compounds
 *   - Full Custom Reaction Builder using any of the 418 DIPPR compounds
 *   - Integrated ChemSep Property Package VLE, Adiabatic ΔT_ad, MTSR, Stoessel Runaway Safety,
 *     DD 3009 film heat-transfer sizing, and optimal OPX vessel auto-selection.
 */

import { getDipprRecord } from '../thermo/chemicalCatalog.js';
import { computeStoichiometricThermo } from '../thermo/dipprEvaluator.js';
import {
  PROPERTY_PACKAGES,
  recommendPropertyPackage,
  evaluateWithPropertyPackage,
} from '../thermo/propertyPackages.js';
import { solveReactorHeatAndMixing } from './heatAndMixing.js';
import { computeVesselCavityProfile } from './vesselGeometry.js';
import { solveFoglerReactorKinetics } from './foglerKinetics.js';

export const REACTOR_INDUSTRIES = [
  { id: 'fine_chem', name: 'Fine Chemicals', shortName: 'Fine Chem', desc: 'Esters, anhydrides & solvent synthesis' },
  { id: 'pharma_api', name: 'Pharma & APIs', shortName: 'Pharma/API', desc: 'Hydrogenations, nitrations & intermediates' },
  { id: 'petrochem', name: 'Petrochemicals', shortName: 'Petrochem', desc: 'Monomers, alkylations & high-P aromatics' },
  { id: 'polymers', name: 'Polymers & Glycols', shortName: 'Polymers', desc: 'Ethoxylations, monomers & cyclic carbonates' },
  { id: 'green_spec', name: 'Green & CO₂', shortName: 'Green CO₂', desc: 'CO₂ utilization & clean fuel precursors' },
  { id: 'custom', name: 'Custom Builder', shortName: 'Custom', desc: 'Define any stoichiometry from 418 DIPPR species' },
];

export const FOGLER_CONFIGURATIONS = {
  batch: {
    id: 'batch',
    name: 'Batch Reactor',
    shortName: 'Batch',
    ref: 'Fogler Ch. 2 / Ch. 4',
    summary: 'All reactants charged upfront. Peak exotherm occurs early; jacket must absorb full batch duty.',
    condenserShare: 0.0,
    fillTargetPct: 80,
  },
  semibatch: {
    id: 'semibatch',
    name: 'Semi-Batch / Fed-Batch',
    shortName: 'Semi-Batch',
    ref: 'Fogler Ch. 6 / Ch. 12',
    summary: 'Controlled reagent dosing attenuates instantaneous heat release and cuts runaway MTSR.',
    condenserShare: 0.0,
    fillTargetPct: 78,
  },
  cstr: {
    id: 'cstr',
    name: 'Continuous CSTR',
    shortName: 'CSTR',
    ref: 'Fogler Ch. 2 / Ch. 4',
    summary: 'Steady-state backmixed vessel sized on residence time τ = V / V̇; continuous heat removal.',
    condenserShare: 0.0,
    fillTargetPct: 75,
  },
  reflux_batch: {
    id: 'reflux_batch',
    name: 'Reflux / Evaporative Batch',
    shortName: 'Reflux',
    ref: 'Fogler Ch. 12 + Condenser',
    summary: 'Boiling vessel with overhead condenser sharing ~35% of exotherm duty with the jacket.',
    condenserShare: 0.35,
    fillTargetPct: 72,
  },
};

export const CURATED_REACTIONS = [
  // Fine Chemicals
  {
    id: 'acetic_anhydride_hydrolysis',
    industry: 'fine_chem',
    name: 'Acetic Anhydride Hydrolysis',
    equation: 'Ac₂O + H₂O → 2 CH₃COOH',
    description: 'Fast exothermic hydrolysis for acetic acid production. Classic runaway-sensitive batch benchmark.',
    defaultConfig: 'batch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Acetic anhydride', coeff: -1 }, { name: 'Water', coeff: -1 }, { name: 'Acetic acid', coeff: 2 }],
    feedMix: [{ name: 'Acetic anhydride', moleFrac: 0.45 }, { name: 'Water', moleFrac: 0.55 }],
    defaultBatchL: 1000, defaultConvPct: 95, defaultCycleHr: 1.5,
    defaultFeedTempC: 25, defaultReactorTempC: 55, defaultPressBarAbs: 1.5, defaultJacketTempC: 15,
    jacketUtility: 'Chilled Glycol / Water (15 °C)', recommendedRpm: 110,
    liquidColorHex: 0x06b6d4,
    dwxmzRelpath: 'SuperExport/DWSIM_Recipes/OPX_Acetic_Anhydride_Hydrolysis.dwxmz',
  },
  {
    id: 'ethyl_acetate_esterification',
    industry: 'fine_chem',
    name: 'Ethyl Acetate Esterification',
    equation: 'CH₃COOH + C₂H₅OH → CH₃COOC₂H₅ + H₂O',
    description: 'Fischer esterification of acetic acid with ethanol requiring glass-lined OPX corrosion resistance.',
    defaultConfig: 'reflux_batch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Acetic acid', coeff: -1 }, { name: 'Ethanol', coeff: -1 }, { name: 'Ethyl acetate', coeff: 1 }, { name: 'Water', coeff: 1 }],
    feedMix: [{ name: 'Acetic acid', moleFrac: 0.5 }, { name: 'Ethanol', moleFrac: 0.5 }],
    defaultBatchL: 630, defaultConvPct: 85, defaultCycleHr: 2.0,
    defaultFeedTempC: 25, defaultReactorTempC: 75, defaultPressBarAbs: 1.5, defaultJacketTempC: 135,
    jacketUtility: 'LP Steam / Thermal Fluid (135 °C)', recommendedRpm: 95,
    liquidColorHex: 0x0ea5e9,
    dwxmzRelpath: 'SuperExport/DWSIM_Recipes/OPX_Ethyl_Acetate_Esterification.dwxmz',
  },
  {
    id: 'methyl_acetate_esterification',
    industry: 'fine_chem',
    name: 'Methyl Acetate Synthesis',
    equation: 'CH₃COOH + CH₃OH → CH₃COOCH₃ + H₂O',
    description: 'Liquid-phase esterification of methanol and acetic acid under slight positive N₂ blanket.',
    defaultConfig: 'batch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Acetic acid', coeff: -1 }, { name: 'Methanol', coeff: -1 }, { name: 'Methyl acetate', coeff: 1 }, { name: 'Water', coeff: 1 }],
    feedMix: [{ name: 'Acetic acid', moleFrac: 0.5 }, { name: 'Methanol', moleFrac: 0.5 }],
    defaultBatchL: 250, defaultConvPct: 88, defaultCycleHr: 1.8,
    defaultFeedTempC: 25, defaultReactorTempC: 60, defaultPressBarAbs: 2.0, defaultJacketTempC: 120,
    jacketUtility: 'Hot Water / LP Steam (120 °C)', recommendedRpm: 100,
    liquidColorHex: 0x38bdf8,
    dwxmzRelpath: 'SuperExport/DWSIM_Recipes/OPX_Methyl_Acetate_Synthesis.dwxmz',
  },
  {
    id: 'isopropyl_acetate_esterification',
    industry: 'fine_chem',
    name: 'Isopropyl Acetate Esterification',
    equation: 'CH₃COOH + i-C₃H₇OH → CH₃COOC₃H₇ + H₂O',
    description: 'Specialty solvent ester synthesis with mild heat duty and azeotropic water removal option.',
    defaultConfig: 'reflux_batch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Acetic acid', coeff: -1 }, { name: 'Isopropanol', coeff: -1 }, { name: 'Isopropyl acetate', coeff: 1 }, { name: 'Water', coeff: 1 }],
    feedMix: [{ name: 'Acetic acid', moleFrac: 0.5 }, { name: 'Isopropanol', moleFrac: 0.5 }],
    defaultBatchL: 1600, defaultConvPct: 82, defaultCycleHr: 2.5,
    defaultFeedTempC: 25, defaultReactorTempC: 82, defaultPressBarAbs: 1.3, defaultJacketTempC: 130,
    jacketUtility: 'LP Steam (130 °C)', recommendedRpm: 90,
    liquidColorHex: 0x22d3ee,
  },

  // Pharma & APIs
  {
    id: 'nitrobenzene_hydrogenation',
    industry: 'pharma_api',
    name: 'Nitrobenzene Hydrogenation',
    equation: 'C₆H₅NO₂ + 3 H₂ → C₆H₅NH₂ + 2 H₂O',
    description: 'Highly exothermic catalytic reduction to aniline. Semi-batch H₂ feed strongly recommended.',
    defaultConfig: 'semibatch',
    recommendedPkg: 'peng_robinson',
    stoich: [{ name: 'Nitrobenzene', coeff: -1 }, { name: 'Hydrogen', coeff: -3 }, { name: 'Aniline', coeff: 1 }, { name: 'Water', coeff: 2 }],
    feedMix: [{ name: 'Nitrobenzene', moleFrac: 0.90 }, { name: 'Hydrogen', moleFrac: 0.10 }],
    defaultBatchL: 2500, defaultConvPct: 98, defaultCycleHr: 3.5,
    defaultFeedTempC: 35, defaultReactorTempC: 120, defaultPressBarAbs: 5.5, defaultJacketTempC: 35,
    jacketUtility: 'Tempered Cooling Water (35 °C)', recommendedRpm: 140,
    liquidColorHex: 0xf59e0b,
  },
  {
    id: 'benzene_nitration',
    industry: 'pharma_api',
    name: 'Benzene Nitration',
    equation: 'C₆H₆ + HNO₃ → C₆H₅NO₂ + H₂O',
    description: 'Corrosive mixed-acid electrophilic nitration requiring DD 3009 glass-lining & strict thermal control.',
    defaultConfig: 'semibatch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Benzene', coeff: -1 }, { name: 'Nitric acid', coeff: -1 }, { name: 'Nitrobenzene', coeff: 1 }, { name: 'Water', coeff: 1 }],
    feedMix: [{ name: 'Benzene', moleFrac: 0.52 }, { name: 'Nitric acid', moleFrac: 0.48 }],
    defaultBatchL: 1600, defaultConvPct: 96, defaultCycleHr: 2.5,
    defaultFeedTempC: 25, defaultReactorTempC: 55, defaultPressBarAbs: 1.5, defaultJacketTempC: 12,
    jacketUtility: 'Chilled Brine / Glycol (12 °C)', recommendedRpm: 125,
    liquidColorHex: 0xeab308,
  },
  {
    id: 'maleic_anhydride_hydrolysis',
    industry: 'pharma_api',
    name: 'Maleic Anhydride Hydration',
    equation: 'C₄H₂O₃ + H₂O → C₄H₄O₄ (Maleic Acid)',
    description: 'Aqueous ring-opening hydration producing maleic acid intermediate for API & resin synthesis.',
    defaultConfig: 'batch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Maleic anhydride', coeff: -1 }, { name: 'Water', coeff: -1 }, { name: 'Maleic acid', coeff: 1 }],
    feedMix: [{ name: 'Maleic anhydride', moleFrac: 0.35 }, { name: 'Water', moleFrac: 0.65 }],
    defaultBatchL: 1000, defaultConvPct: 94, defaultCycleHr: 1.5,
    defaultFeedTempC: 30, defaultReactorTempC: 65, defaultPressBarAbs: 1.2, defaultJacketTempC: 20,
    jacketUtility: 'Cooling Water (20 °C)', recommendedRpm: 105,
    liquidColorHex: 0x10b981,
  },

  // Petrochemicals & Monomers
  {
    id: 'benzene_hydrogenation',
    industry: 'petrochem',
    name: 'Benzene Hydrogenation',
    equation: 'C₆H₆ + 3 H₂ → C₆H₁₂',
    description: 'High-exotherm catalytic hydrogenation demanding large half-coil heat-transfer surface.',
    defaultConfig: 'semibatch',
    recommendedPkg: 'peng_robinson',
    stoich: [{ name: 'Benzene', coeff: -1 }, { name: 'Hydrogen', coeff: -3 }, { name: 'Cyclohexane', coeff: 1 }],
    feedMix: [{ name: 'Benzene', moleFrac: 0.90 }, { name: 'Hydrogen', moleFrac: 0.10 }],
    defaultBatchL: 4000, defaultConvPct: 92, defaultCycleHr: 3.0,
    defaultFeedTempC: 40, defaultReactorTempC: 160, defaultPressBarAbs: 5.0, defaultJacketTempC: 45,
    jacketUtility: 'Tempered Cooling Oil (45 °C)', recommendedRpm: 130,
    liquidColorHex: 0x8b5cf6,
    dwxmzRelpath: 'SuperExport/DWSIM_Recipes/OPX_Benzene_Hydrogenation.dwxmz',
  },
  {
    id: 'ethylbenzene_dehydrogenation',
    industry: 'petrochem',
    name: 'Ethylbenzene Dehydrogenation',
    equation: 'C₈H₁₀ → C₈H₈ (Styrene) + H₂',
    description: 'Strongly endothermic monomer route requiring high-temperature thermal oil heating.',
    defaultConfig: 'cstr',
    recommendedPkg: 'srk',
    stoich: [{ name: 'Ethylbenzene', coeff: -1 }, { name: 'Styrene', coeff: 1 }, { name: 'Hydrogen', coeff: 1 }],
    feedMix: [{ name: 'Ethylbenzene', moleFrac: 1.0 }],
    defaultBatchL: 6300, defaultConvPct: 68, defaultCycleHr: 2.0,
    defaultFeedTempC: 120, defaultReactorTempC: 195, defaultPressBarAbs: 2.0, defaultJacketTempC: 245,
    jacketUtility: 'HP Thermal Oil (245 °C)', recommendedRpm: 115,
    liquidColorHex: 0x6366f1,
  },
  {
    id: 'cumene_alkylation',
    industry: 'petrochem',
    name: 'Cumene Alkylation (Benzene + C₃H₆)',
    equation: 'C₆H₆ + C₃H₆ → C₉H₁₂ (Cumene)',
    description: 'Exothermic aromatic alkylation feeding phenol/acetone value chain.',
    defaultConfig: 'cstr',
    recommendedPkg: 'chao_seader',
    stoich: [{ name: 'Benzene', coeff: -1 }, { name: 'Propylene', coeff: -1 }, { name: 'Cumene', coeff: 1 }],
    feedMix: [{ name: 'Benzene', moleFrac: 0.72 }, { name: 'Propylene', moleFrac: 0.28 }],
    defaultBatchL: 4000, defaultConvPct: 90, defaultCycleHr: 2.5,
    defaultFeedTempC: 45, defaultReactorTempC: 135, defaultPressBarAbs: 6.0, defaultJacketTempC: 60,
    jacketUtility: 'Pressurized Cooling Water (60 °C)', recommendedRpm: 110,
    liquidColorHex: 0x3b82f6,
  },
  {
    id: 'toluene_hda',
    industry: 'petrochem',
    name: 'Toluene Hydrodealkylation',
    equation: 'C₇H₈ + H₂ → C₆H₆ + CH₄',
    description: 'Exothermic aromatic dealkylation yielding benzene and fuel gas.',
    defaultConfig: 'cstr',
    recommendedPkg: 'peng_robinson',
    stoich: [{ name: 'Toluene', coeff: -1 }, { name: 'Hydrogen', coeff: -1 }, { name: 'Benzene', coeff: 1 }, { name: 'Methane', coeff: 1 }],
    feedMix: [{ name: 'Toluene', moleFrac: 0.85 }, { name: 'Hydrogen', moleFrac: 0.15 }],
    defaultBatchL: 8000, defaultConvPct: 75, defaultCycleHr: 3.0,
    defaultFeedTempC: 60, defaultReactorTempC: 175, defaultPressBarAbs: 6.0, defaultJacketTempC: 65,
    jacketUtility: 'Cooling Oil Loop (65 °C)', recommendedRpm: 120,
    liquidColorHex: 0x14b8a6,
  },

  // Polymers & Glycols
  {
    id: 'ethylene_oxide_hydration',
    industry: 'polymers',
    name: 'Ethylene Oxide Hydration (MEG)',
    equation: 'C₂H₄O + H₂O → HOCH₂CH₂OH',
    description: 'Exothermic epoxide ring opening to monoethylene glycol (PET monomer precursor).',
    defaultConfig: 'semibatch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Ethylene oxide', coeff: -1 }, { name: 'Water', coeff: -1 }, { name: 'Ethylene glycol', coeff: 1 }],
    feedMix: [{ name: 'Ethylene oxide', moleFrac: 0.25 }, { name: 'Water', moleFrac: 0.75 }],
    defaultBatchL: 4000, defaultConvPct: 97, defaultCycleHr: 2.5,
    defaultFeedTempC: 25, defaultReactorTempC: 90, defaultPressBarAbs: 4.5, defaultJacketTempC: 25,
    jacketUtility: 'Cooling Water (25 °C)', recommendedRpm: 115,
    liquidColorHex: 0x06b6d4,
  },
  {
    id: 'propylene_carbonate_co2',
    industry: 'polymers',
    name: 'Propylene Carbonate (PO + CO₂)',
    equation: 'C₃H₆O + CO₂ → C₄H₆O₃',
    description: 'Cycloaddition producing polar aprotic battery electrolyte & polymer solvent.',
    defaultConfig: 'semibatch',
    recommendedPkg: 'peng_robinson',
    stoich: [{ name: '1,2-propylene oxide', coeff: -1 }, { name: 'Carbon dioxide', coeff: -1 }, { name: 'Propylene carbonate', coeff: 1 }],
    feedMix: [{ name: '1,2-propylene oxide', moleFrac: 0.85 }, { name: 'Carbon dioxide', moleFrac: 0.15 }],
    defaultBatchL: 2500, defaultConvPct: 92, defaultCycleHr: 4.0,
    defaultFeedTempC: 30, defaultReactorTempC: 115, defaultPressBarAbs: 6.0, defaultJacketTempC: 40,
    jacketUtility: 'Tempered Water (40 °C)', recommendedRpm: 120,
    liquidColorHex: 0x2dd4bf,
  },
  {
    id: 'mma_esterification',
    industry: 'polymers',
    name: 'Methyl Methacrylate Synthesis',
    equation: 'CH₂=C(CH₃)COOH + CH₃OH → MMA + H₂O',
    description: 'Liquid-phase esterification to acrylic glass (PMMA) monomer under inhibited mild heat.',
    defaultConfig: 'reflux_batch',
    recommendedPkg: 'nrtl',
    stoich: [{ name: 'Methacrylic acid', coeff: -1 }, { name: 'Methanol', coeff: -1 }, { name: 'Methyl methacrylate', coeff: 1 }, { name: 'Water', coeff: 1 }],
    feedMix: [{ name: 'Methacrylic acid', moleFrac: 0.45 }, { name: 'Methanol', moleFrac: 0.55 }],
    defaultBatchL: 1600, defaultConvPct: 86, defaultCycleHr: 3.0,
    defaultFeedTempC: 25, defaultReactorTempC: 75, defaultPressBarAbs: 1.5, defaultJacketTempC: 125,
    jacketUtility: 'LP Steam (125 °C)', recommendedRpm: 95,
    liquidColorHex: 0xa855f7,
  },

  // Green & CO2 Utilization
  {
    id: 'ethylene_carbonate_co2',
    industry: 'green_spec',
    name: 'Ethylene Carbonate (CO₂ Capture)',
    equation: 'C₂H₄O + CO₂ → C₃H₄O₃',
    description: 'Direct CO₂ valorization via catalytic cycloaddition into Li-ion battery solvent.',
    defaultConfig: 'semibatch',
    recommendedPkg: 'peng_robinson',
    stoich: [{ name: 'Ethylene oxide', coeff: -1 }, { name: 'Carbon dioxide', coeff: -1 }, { name: 'Ethylene carbonate', coeff: 1 }],
    feedMix: [{ name: 'Ethylene oxide', moleFrac: 0.85 }, { name: 'Carbon dioxide', moleFrac: 0.15 }],
    defaultBatchL: 2500, defaultConvPct: 94, defaultCycleHr: 3.5,
    defaultFeedTempC: 30, defaultReactorTempC: 110, defaultPressBarAbs: 6.0, defaultJacketTempC: 35,
    jacketUtility: 'Tempered Water (35 °C)', recommendedRpm: 120,
    liquidColorHex: 0x22c55e,
  },
  {
    id: 'dme_dehydration',
    industry: 'green_spec',
    name: 'Dimethyl Ether (Methanol Dehydration)',
    equation: '2 CH₃OH → CH₃OCH₃ + H₂O',
    description: 'Clean diesel-substitute precursor via mildly exothermic catalytic methanol dehydration.',
    defaultConfig: 'cstr',
    recommendedPkg: 'srk',
    stoich: [{ name: 'Methanol', coeff: -2 }, { name: 'Dimethyl ether', coeff: 1 }, { name: 'Water', coeff: 1 }],
    feedMix: [{ name: 'Methanol', moleFrac: 1.0 }],
    defaultBatchL: 4000, defaultConvPct: 80, defaultCycleHr: 2.0,
    defaultFeedTempC: 35, defaultReactorTempC: 140, defaultPressBarAbs: 5.5, defaultJacketTempC: 100,
    jacketUtility: 'Boiling Water / Steam (100 °C)', recommendedRpm: 105,
    liquidColorHex: 0x84cc16,
  },
];

export function getReactionsByIndustry(industryId) {
  if (!industryId || industryId === 'all') return CURATED_REACTIONS;
  return CURATED_REACTIONS.filter((r) => r.industry === industryId);
}

export function getCuratedReaction(reactionId) {
  return CURATED_REACTIONS.find((r) => r.id === reactionId) || CURATED_REACTIONS[0];
}

function buildCustomEquation(reactants, products) {
  const fmtSide = (list) =>
    list
      .filter((x) => x && x.rec && Number(x.coeff) > 0)
      .map((x) => `${Number(x.coeff) === 1 ? '' : `${Number(x.coeff)} `}${x.rec.formula || x.rec.name}`)
      .join(' + ');
  return `${fmtSide(reactants) || '?'} → ${fmtSide(products) || '?'}`;
}

const MIN_FILL_PCT = 15;

/**
 * Upper design pressure (bar gauge) from a datasheet rating such as "-1/+6".
 */
export function parseMaxPressureBarG(rating) {
  const nums = String(rating ?? '').match(/[+-]?\d+(?:\.\d+)?/g);
  return nums ? Math.max(...nums.map(Number)) : null;
}

/**
 * Full integrated reaction recipe sizing & safety solver.
 */
export function solveReactionRecipeDesign(wizardSpec = {}, catalogModels = []) {
  const isCustom = wizardSpec.mode === 'custom';
  const curated = !isCustom ? getCuratedReaction(wizardSpec.reactionId) : null;
  const foglerId = FOGLER_CONFIGURATIONS[wizardSpec.foglerConfig]
    ? wizardSpec.foglerConfig
    : (curated ? curated.defaultConfig : 'batch');
  const fogler = FOGLER_CONFIGURATIONS[foglerId];

  // Resolve stoichiometric species list & feed mixture
  let stoichList = [];
  let feedComps = [];
  let recipeMeta;

  if (isCustom) {
    const rawReacts = (wizardSpec.reactants || []).map((r) => ({
      rec: getDipprRecord(r.fluidId || r.name),
      coeff: Math.max(0.1, Number(r.coeff || 1)),
      moleFrac: Math.max(0.01, Number(r.moleFrac || 0.5)),
    })).filter((r) => r.rec);
    const rawProds = (wizardSpec.products || []).map((p) => ({
      rec: getDipprRecord(p.fluidId || p.name),
      coeff: Math.max(0.1, Number(p.coeff || 1)),
    })).filter((p) => p.rec);

    for (const r of rawReacts) stoichList.push({ rec: r.rec, coeff: -r.coeff });
    for (const p of rawProds) stoichList.push({ rec: p.rec, coeff: p.coeff });
    feedComps = rawReacts.map((r) => ({ rec: r.rec, moleFrac: r.moleFrac }));

    if (wizardSpec.solventId) {
      const sRec = getDipprRecord(wizardSpec.solventId);
      const sFrac = Math.max(0, Math.min(0.9, Number(wizardSpec.solventMoleFrac ?? 0.35)));
      if (sRec && sFrac > 0) {
        const rem = 1 - sFrac;
        const rSum = feedComps.reduce((a, c) => a + c.moleFrac, 0) || 1;
        feedComps = feedComps.map((c) => ({ rec: c.rec, moleFrac: (c.moleFrac / rSum) * rem }));
        feedComps.push({ rec: sRec, moleFrac: sFrac });
      }
    }

    recipeMeta = {
      id: 'custom_reaction',
      industry: 'custom',
      name: wizardSpec.customName || 'Custom DIPPR Reaction',
      equation: buildCustomEquation(rawReacts, rawProds),
      description: 'User-defined stoichiometry evaluated directly with DIPPR / ChemSep SI correlations.',
      defaultConfig: foglerId,
      recommendedPkg: recommendPropertyPackage(feedComps).id,
      liquidColorHex: 0x6366f1,
      dwxmzRelpath: null,
    };
  } else {
    stoichList = curated.stoich
      .map((item) => ({ rec: getDipprRecord(item.name), coeff: item.coeff }))
      .filter((x) => x.rec);
    feedComps = curated.feedMix
      .map((item) => ({ rec: getDipprRecord(item.name), moleFrac: item.moleFrac }))
      .filter((x) => x.rec);
    recipeMeta = { ...curated };
  }

  // Fallback guard if empty
  if (!feedComps.length) {
    const wRec = getDipprRecord('Water');
    if (wRec) feedComps = [{ rec: wRec, moleFrac: 1.0 }];
  }

  const batchL = Math.max(10, Number(wizardSpec.batchL ?? (curated ? curated.defaultBatchL : 1000)));
  const convPct = Math.max(1, Math.min(99.9, Number(wizardSpec.convPct ?? (curated ? curated.defaultConvPct : 90))));
  const cycleHr = Math.max(0.25, Math.min(24, Number(wizardSpec.cycleHr ?? (curated ? curated.defaultCycleHr : 2.0))));
  const feedTempC = Number(wizardSpec.feedTempC ?? (curated ? curated.defaultFeedTempC : 25));
  const reactorTempC = Number(wizardSpec.reactorTempC ?? (curated ? curated.defaultReactorTempC : 65));
  const pressBarAbs = Math.max(0.2, Number(wizardSpec.pressBarAbs ?? (curated ? curated.defaultPressBarAbs : 1.5)));
  const jacketTempC = Number(wizardSpec.jacketTempC ?? (curated ? curated.defaultJacketTempC : 20));
  const rpm = Math.max(10, Math.min(300, Number(wizardSpec.rpm ?? (curated ? curated.recommendedRpm : 100))));

  const tempK = reactorTempC + 273.15;
  const pressPa = pressBarAbs * 1e5;

  const autoRec = recommendPropertyPackage(feedComps, tempK, pressPa);
  const chosenPkgId =
    wizardSpec.propertyPackage && wizardSpec.propertyPackage !== 'auto' && PROPERTY_PACKAGES[wizardSpec.propertyPackage]
      ? wizardSpec.propertyPackage
      : (curated && PROPERTY_PACKAGES[curated.recommendedPkg] ? curated.recommendedPkg : autoRec.id);

  const stream = evaluateWithPropertyPackage({
    packageId: chosenPkgId,
    components: feedComps,
    tempK,
    pressPa,
  });

  // Stoichiometric ΔH°rxn & ΔG°rxn (from DIPPR formation data)
  const stoichThermo = computeStoichiometricThermo(stoichList);

  // Compute molar extent based on limiting reactant in feed
  const rho = Math.max(200, stream.densityKgM3 || 900);
  const batchKg = (batchL / 1000) * rho;
  const mwMixKgMol = Math.max(0.012, stream.mwKgMol || 0.05);
  const totalFeedMol = batchKg / mwMixKgMol;
  const sumX = feedComps.reduce((a, c) => a + c.moleFrac, 0) || 1;

  // Identify limiting reactant in liquid charge (skip continuously-sparged gas feeds like H2/CO2/CH4 when liquid substrate is present)
  const isGasFeed = (rec) => {
    const nm = (rec?.name || '').toLowerCase();
    return nm === 'hydrogen' || nm === 'carbon dioxide' || nm === 'methane' || nm === 'nitrogen' || (rec?.tb && rec.tb < 245);
  };
  const liquidReactantFeeds = feedComps.filter((fc) => {
    const stEntry = stoichList.find((s) => s.rec.id === fc.rec.id && s.coeff < 0);
    return stEntry && !isGasFeed(fc.rec);
  });
  const candidateFeeds = liquidReactantFeeds.length ? liquidReactantFeeds : feedComps;

  let limitMolRatio = Infinity;
  let limitCoeffAbs = 1;
  let limitName = candidateFeeds[0]?.rec?.name || 'Reactant';
  for (const fc of candidateFeeds) {
    const stEntry = stoichList.find((s) => s.rec.id === fc.rec.id && s.coeff < 0);
    if (!stEntry) continue;
    const x = fc.moleFrac / sumX;
    const nAvail = totalFeedMol * x;
    const ratio = nAvail / Math.abs(stEntry.coeff);
    if (ratio < limitMolRatio) {
      limitMolRatio = ratio;
      limitCoeffAbs = Math.abs(stEntry.coeff);
      limitName = fc.rec.name;
    }
  }
  if (!Number.isFinite(limitMolRatio)) {
    limitMolRatio = totalFeedMol * 0.5;
  }

  const extentMol = limitMolRatio * (convPct / 100);
  const deltaHrxnKjMol = stoichThermo ? stoichThermo.deltaHrxnKjMol : -45.0;
  // Reaction heat per batch (kJ): exothermic < 0 (heat must be removed)
  const qRxnBatchKj = (extentMol / limitCoeffAbs) * deltaHrxnKjMol * limitCoeffAbs;
  const cpKjKgK = Math.max(0.5, (stream.specificHeatJKgK || 2000) / 1000);
  const qSensibleKj = batchKg * cpKjKgK * (reactorTempC - feedTempC);
  const totalHeatBatchKj = qRxnBatchKj + qSensibleKj;
  const avgDutyKw = totalHeatBatchKj / Math.max(900, cycleHr * 3600);
  // Effective jacket duty accounts for reflux condenser load share
  const jacketDutyKw = avgDutyKw < 0
    ? avgDutyKw * (1 - fogler.condenserShare)
    : avgDutyKw;

  const mDotKgS = batchKg / Math.max(900, cycleHr * 3600);

  // Evaluate candidate OPX reactors using actual DD 3009 film U_calc
  const reactors = (catalogModels || [])
    .filter((m) => m.equipment_type !== 'centrifugal_pump' && Number(m.nominal_capacity_l) > 0)
    .slice()
    .sort((a, b) => a.nominal_capacity_l - b.nominal_capacity_l);

  const targetNomL = batchL / (fogler.fillTargetPct / 100);
  const dTDrive = jacketDutyKw < 0 ? (reactorTempC - jacketTempC) : (jacketTempC - reactorTempC);
  const tempPinch = dTDrive < 5.0;

  const maxPressBarAbs = (m) => (parseMaxPressureBarG(m.design_ratings?.Inside?.pressure_bar) ?? 6) + 1.013;

  let optimalModel = null;
  let optimalHm = null;

  for (const m of reactors) {
    const pressOk = pressBarAbs <= maxPressBarAbs(m);
    // Below MIN_FILL_PCT the agitator and jacket are largely out of the liquid (same limit as the UI fill check)
    const volOk = m.nominal_capacity_l >= targetNomL && (batchL / m.nominal_capacity_l) * 100 >= MIN_FILL_PCT;
    const hm = solveReactorHeatAndMixing({
      reactorSpec: m,
      stream,
      rpm,
      batchL,
      dutyKw: jacketDutyKw,
      jacketTempC,
      reactorTempC,
      reactorPressBarAbs: pressBarAbs,
      stoichThermoOverride: stoichThermo,
    });
    const areaOk = hm.vesselAreaM2 >= hm.reqAreaCalcM2 && !tempPinch;
    if (volOk && pressOk && areaOk) {
      optimalModel = m;
      optimalHm = hm;
      break;
    }
  }
  if (!optimalModel && reactors.length) {
    optimalModel = reactors.find((m) => m.nominal_capacity_l >= targetNomL) || reactors[reactors.length - 1];
    optimalHm = solveReactorHeatAndMixing({
      reactorSpec: optimalModel,
      stream,
      rpm,
      batchL,
      dutyKw: jacketDutyKw,
      jacketTempC,
      reactorTempC,
      reactorPressBarAbs: pressBarAbs,
      stoichThermoOverride: stoichThermo,
    });
  }

  const cavity = optimalModel ? computeVesselCavityProfile(optimalModel) : null;
  const fillPct = optimalModel ? (batchL / optimalModel.nominal_capacity_l) * 100 : 0;

  // Couple Fogler first-principles kinetics & thermodynamics (Kirchhoff, Van 't Hoff, RK4 ODEs)
  const kinetics = solveFoglerReactorKinetics({
    recipeMeta,
    fogler,
    stoichList,
    feedComps,
    stream,
    stoichThermo,
    inputs: { batchL, convPct, cycleHr, feedTempC, reactorTempC, pressBarAbs, jacketTempC, rpm },
    optimalModel,
    mixing: optimalHm,
  });

  // Thermal runaway safety (Stoessel): if cooling fails at time t, everything unreacted in the vessel
  // can still react adiabatically, so MTSR = max over the cycle of T(t) + accumulation(t) · ΔT_ad.
  // ΔT_ad is taken at full conversion because a runaway does not stop at the target conversion.
  const deltaTad = qRxnBatchKj < 0
    ? Math.abs(qRxnBatchKj) / (convPct / 100) / Math.max(1, batchKg * cpKjKgK)
    : 0;
  let mtsrC = reactorTempC;
  if (deltaTad > 0) {
    if (kinetics) {
      for (const p of kinetics.timeSeries) {
        // Early in a semi-batch the same heat is released into a smaller mass
        mtsrC = Math.max(mtsrC, p.tempC + p.accum * deltaTad * (batchL / Math.max(1, p.volL)));
      }
    } else {
      mtsrC = reactorTempC + deltaTad;
    }
  }
  const effDeltaTad = mtsrC - reactorTempC;
  const tBubC = stream.thermoPackage?.bubblePointK ? stream.thermoPackage.bubblePointK - 273.15 : null;
  let runawayRisk = 'LOW';
  if (qRxnBatchKj < 0) {
    if (effDeltaTad >= 140 || (tBubC !== null && mtsrC > tBubC + 45)) runawayRisk = 'CRITICAL';
    else if (effDeltaTad >= 80 || (tBubC !== null && mtsrC > tBubC + 15)) runawayRisk = 'HIGH';
    else if (effDeltaTad >= 35) runawayRisk = 'MODERATE';
  }

  const warnings = [];
  if (optimalModel && pressBarAbs > maxPressBarAbs(optimalModel)) {
    warnings.push(`Over design pressure: ${pressBarAbs} bar abs exceeds the ${maxPressBarAbs(optimalModel).toFixed(1)} bar abs vessel rating.`);
  }
  if (kinetics?.exceedsEquilibrium) {
    warnings.push(`Equilibrium limit: target X=${convPct}% exceeds Van 't Hoff Xe(${reactorTempC} °C) = ${(kinetics.xEqT * 100).toFixed(1)}%.`);
  }
  if (tempPinch) {
    const modeLbl = jacketDutyKw < 0 ? 'cooling' : 'heating';
    warnings.push(`Thermal pinch (${modeLbl}): T_rxn=${reactorTempC} °C vs T_j=${jacketTempC} °C (driving ΔT=${dTDrive.toFixed(1)} K < 5 K).`);
  }
  if (runawayRisk === 'CRITICAL' || runawayRisk === 'HIGH') {
    warnings.push(`Runaway alert (${runawayRisk}): MTSR ${mtsrC.toFixed(0)} °C — ${foglerId === 'semibatch' ? 'dose more slowly, dilute or add cooling area' : 'consider Semi-Batch dosing or dilution'}.`);
  }
  if (optimalHm?.boilingRisk) {
    warnings.push(`Boiling/reflux risk: P_rxn − P_bub = ${optimalHm.boilingMarginBar.toFixed(2)} bar.`);
  }
  if (optimalHm && optimalModel && optimalHm.reqAreaCalcM2 > optimalHm.vesselAreaM2) {
    warnings.push(`Jacket area shortfall: requires ${optimalHm.reqAreaCalcM2.toFixed(2)} m² vs ${optimalHm.vesselAreaM2.toFixed(2)} m² wetted at this fill — lengthen the cycle, split the batch or use a colder/hotter jacket.`);
  }
  if (fillPct > 88) {
    warnings.push(`High liquid fill (${fillPct.toFixed(0)}% of nominal) — low vapor disengagement headspace.`);
  }

  return {
    recipe: recipeMeta,
    fogler,
    thermo: {
      packageId: chosenPkgId,
      packageName: PROPERTY_PACKAGES[chosenPkgId].name,
      packageShort: PROPERTY_PACKAGES[chosenPkgId].shortName,
      recommendedPkgId: autoRec.id,
      recommendedReason: autoRec.reason,
      stream,
    },
    stoich: {
      list: stoichList.map((s) => ({ name: s.rec.name, formula: s.rec.formula, coeff: s.coeff })),
      limitingReactant: limitName,
      thermo: stoichThermo,
    },
    inputs: { batchL, convPct, cycleHr, feedTempC, reactorTempC, pressBarAbs, jacketTempC, rpm },
    balance: {
      batchKg,
      mDotKgS,
      qRxnBatchKj,
      qSensibleKj,
      avgDutyKw,
      jacketDutyKw,
      condenserDutyKw: avgDutyKw - jacketDutyKw,
      dTDrive,
      tempPinch,
      fillPct,
      fillHeightMm: cavity ? cavity.heightForVolumeL(batchL) - cavity.zBotInMm : null,
    },
    safety: {
      deltaTadRawC: deltaTad,
      deltaTadEffectiveC: effDeltaTad,
      mtsrC,
      tBubbleC: tBubC,
      runawayRisk,
    },
    mixing: optimalHm,
    kinetics,
    optimalModel,
    warnings,
  };
}
