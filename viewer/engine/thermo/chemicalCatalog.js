/**
 * Unified Chemical Catalog wrapping:
 *   - Core 8 curated process fluids (`water`, `methanol`, ..., `dense_co2`)
 *   - 418+ validated ChemSep / DIPPR SI compounds compiled from `DATA.xlsx`
 *
 * Uses `new URL('./dipprDb.json', import.meta.url)` so loading works identically from
 * `/viewer/index.html`, `/docs/index.html`, root `/index.html`, and test pages.
 */

import { FLUID_LIBRARY } from './tsFastPath.js';

const dipprById = new Map();
const dipprByLowerName = new Map();
let dipprList = [];
let loadPromise = null;

export function registerDipprDatabase(dbJson) {
  if (!dbJson || !Array.isArray(dbJson.compounds)) {
    throw new Error('Invalid DIPPR database payload (expected { compounds: [...] })');
  }
  dipprById.clear();
  dipprByLowerName.clear();
  dipprList = dbJson.compounds.slice();
  for (const rec of dipprList) {
    dipprById.set(rec.id, rec);
    dipprByLowerName.set(rec.name.toLowerCase(), rec);
  }
  return dipprList.length;
}

export async function loadDipprDatabase(url = null) {
  if (dipprList.length > 0) return dipprList.length;
  if (loadPromise) return loadPromise;

  const targetUrl = url || new URL('./dipprDb.json', import.meta.url).href;
  loadPromise = (async () => {
    const res = await fetch(targetUrl);
    if (!res.ok) {
      throw new Error(`Failed to load DIPPR database (${res.status}): ${targetUrl}`);
    }
    const json = await res.json();
    return registerDipprDatabase(json);
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw err;
  }
}

export function getDipprRecord(fluidIdOrName) {
  if (!fluidIdOrName) return null;
  const direct = dipprById.get(fluidIdOrName);
  if (direct) return direct;
  const key = String(fluidIdOrName).toLowerCase();
  if (dipprByLowerName.has(key)) return dipprByLowerName.get(key);
  if (key.startsWith('dippr:')) {
    const stripped = key.slice(6).replace(/_/g, ' ');
    if (dipprByLowerName.has(stripped)) return dipprByLowerName.get(stripped);
  }
  return null;
}

export function isDipprFluid(fluidId) {
  if (!fluidId || FLUID_LIBRARY[fluidId]) return false;
  return Boolean(String(fluidId).startsWith('dippr:') || getDipprRecord(fluidId));
}

function dipprToMeta(rec) {
  const c = rec.c || {};
  const loK = Math.max(c.rhoL ? c.rhoL[6] : 200, c.muL ? c.muL[6] : 200);
  const hiK = Math.min(c.rhoL ? c.rhoL[7] : 500, c.muL ? c.muL[7] : 500);
  const minTempC = Math.round(loK - 273.15);
  const maxTempC = Math.round(Math.min(hiK - 273.15, rec.tb ? rec.tb - 273.15 + 35 : hiK - 273.15));
  const defaultTempC = Math.round((rec.tRef || 298.15) - 273.15);
  const isLightGas = rec.tb != null && rec.tb < 273.15;
  const defaultSuctionBar = isLightGas ? Math.max(2.0, Math.min(50, Math.round((rec.pc / 1e5) * 0.4))) : 1.5;

  return {
    id: rec.id,
    name: `${rec.name}${rec.formula ? ` (${rec.formula})` : ''}`,
    shortName: rec.name,
    formula: rec.formula || '',
    category: rec.cat || 'Specialty Organics',
    dwsimCompound: rec.name,
    propertyPackage: 'DIPPR / ChemSep (DATA.xlsx SI)',
    defaultTempC: Math.max(minTempC, Math.min(maxTempC, defaultTempC)),
    minTempC: Math.min(minTempC, maxTempC - 5),
    maxTempC: Math.max(maxTempC, minTempC + 5),
    defaultSuctionBar,
    mw: rec.mw,
    mwKgMol: rec.mw / 1000,
    tbC: rec.tb != null ? rec.tb - 273.15 : null,
    tfpC: rec.tfp != null ? rec.tfp - 273.15 : null,
    tcK: rec.tc,
    pcPa: rec.pc,
    omega: rec.om,
    rhoRef: rec.rhoRef,
    muRefCp: rec.muRefCp,
    hazardClass: rec.haz || 'benign',
    corrosiveFlag: rec.haz || 'benign',
    isDippr: true,
    isSlurry: false,
    isCompressibleEOS: false,
    notes: `DIPPR SI correlation · Tb=${rec.tb != null ? (rec.tb - 273.15).toFixed(1) + ' °C' : 'N/A'} · ρ=${rec.rhoRef} kg/m³ · μ=${rec.muRefCp} cP`,
  };
}

function coreToMeta(f) {
  return {
    ...f,
    shortName: f.name,
    formula: '',
    category: 'Core 8',
    mw: f.mwKgMol ? f.mwKgMol * 1000 : null,
    tbC: null,
    tfpC: null,
    rhoRef: null,
    muRefCp: null,
    hazardClass: f.corrosiveFlag || 'benign',
    isDippr: false,
  };
}

export function getFluidMeta(fluidId) {
  if (FLUID_LIBRARY[fluidId]) return coreToMeta(FLUID_LIBRARY[fluidId]);
  const rec = getDipprRecord(fluidId);
  if (rec) return dipprToMeta(rec);
  return coreToMeta(FLUID_LIBRARY.water);
}

export function getChemicalCategories() {
  const cats = new Set(['Core 8']);
  for (const rec of dipprList) {
    if (rec.cat) cats.add(rec.cat);
  }
  return ['All', ...Array.from(cats)];
}

export function searchChemicals(query = '', { category = 'All', liquidAtAmbient = false, limit = 60 } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const results = [];

  if (category === 'All' || category === 'Core 8') {
    for (const f of Object.values(FLUID_LIBRARY)) {
      const m = coreToMeta(f);
      if (!q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (m.dwsimCompound || '').toLowerCase().includes(q)) {
        results.push(m);
      }
    }
  }

  if (category !== 'Core 8') {
    for (const rec of dipprList) {
      if (category !== 'All' && rec.cat !== category) continue;
      if (liquidAtAmbient) {
        const tfp = rec.tfp ?? 0;
        const tb = rec.tb ?? 999;
        if (!(tfp <= 300 && tb >= 295)) continue;
      }
      if (q) {
        const hay = `${rec.name} ${rec.formula || ''} ${rec.cat || ''} ${rec.id}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      results.push(dipprToMeta(rec));
      if (results.length >= limit) break;
    }
  }

  return results.slice(0, limit);
}

export function getCatalogStats() {
  const coreCount = Object.keys(FLUID_LIBRARY).length;
  const dipprCount = dipprList.length;
  return { coreCount, dipprCount, totalCount: coreCount + dipprCount };
}
