/**
 * Phase 2 — Tier 2 DWSIM 11 / MCP Sidecar Sync & Parity Checker.
 *
 * - Never blocks the browser UI: uses AbortController (1.5 s timeout) and caches results per stream hash.
 * - On static hosts (GitHub Pages / Cloudflare Workers), compares TS fast-path properties against the
 *   pre-solved DWSIM sweeps baked into `process_recipes.json`.
 * - Respects GPL-3.0 boundary by talking to DWSIM strictly over HTTP/JSON sidecar API.
 */

import { FLUID_LIBRARY } from './tsFastPath.js';

const _cache = new Map();

function streamCacheKey(input) {
  return [
    input.fluidId,
    (input.tempSuctionK - 273.15).toFixed(1),
    (input.suctionPressPa / 1e5).toFixed(2),
    (input.flowRatedM3S * 3600).toFixed(1),
    input.speedRpm,
  ].join('|');
}

function interpBakedSweep(recipesData, fluidId, tempC) {
  if (!recipesData || !Array.isArray(recipesData.pump_fluids)) return null;
  const f = recipesData.pump_fluids.find((pf) => pf.fluid_id === fluidId);
  if (!f || !Array.isArray(f.sweep) || !f.sweep.length) return null;
  const pts = f.sweep;
  if (tempC <= pts[0].T_C) return { ...pts[0], property_package: f.property_package };
  if (tempC >= pts[pts.length - 1].T_C) return { ...pts[pts.length - 1], property_package: f.property_package };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (tempC >= a.T_C && tempC <= b.T_C) {
      const frac = (tempC - a.T_C) / Math.max(1e-6, b.T_C - a.T_C);
      // Clausius-Clapeyron log-linear interpolation for vapor pressure (avoids linear bow on exponential curve)
      const pvA = Math.max(1e-6, a.vapor_pressure_kPa);
      const pvB = Math.max(1e-6, b.vapor_pressure_kPa);
      const pvInterp = Math.exp(Math.log(pvA) + (Math.log(pvB) - Math.log(pvA)) * frac);
      return {
        T_C: tempC,
        density_kg_m3: a.density_kg_m3 + (b.density_kg_m3 - a.density_kg_m3) * frac,
        vapor_pressure_kPa: pvInterp,
        enthalpy_kJ_kg: a.enthalpy_kJ_kg + (b.enthalpy_kJ_kg - a.enthalpy_kJ_kg) * frac,
        property_package: f.property_package,
      };
    }
  }
  return null;
}

/**
 * Compute parity delta between Tier 1 TS fast-path and DWSIM reference (live or baked envelope).
 */
export function computeThermoParity(tsStream, dwsimRef) {
  if (!dwsimRef || !tsStream) {
    return { available: false, deltaRhoPct: 0, deltaPvPct: 0, maxDeltaPct: 0, refSource: 'None (TS Fast Path Only)' };
  }
  const refRho = Number(dwsimRef.density_kg_m3 || 0);
  const refPvPa = Number(dwsimRef.vapor_pressure_kPa || 0) * 1000;
  const deltaRhoPct = refRho > 0 ? Math.abs((tsStream.densityKgM3 - refRho) / refRho) * 100 : 0;
  const deltaPvPct = refPvPa > 200 ? Math.abs((tsStream.vaporPressurePa - refPvPa) / refPvPa) * 100 : 0;
  const maxDeltaPct = Math.max(deltaRhoPct, deltaPvPct);
  return {
    available: true,
    deltaRhoPct,
    deltaPvPct,
    maxDeltaPct,
    refRhoKgM3: refRho,
    refPvPa,
    refPackage: dwsimRef.property_package || 'DWSIM',
    refSource: dwsimRef.engine || `DWSIM Envelope (${dwsimRef.property_package || 'Baked'})`,
  };
}

/**
 * Synchronous parity lookup against baked DWSIM envelopes (zero latency).
 */
export function getBakedDwsimRef(recipesData, fluidId, tempK) {
  return interpBakedSweep(recipesData, fluidId, tempK - 273.15);
}

/**
 * Async Tier 2 live sync against Flask `/api/simulate/pump` (DWSIM.MCPServer.exe sidecar).
 * Falls back cleanly on timeout (1.5s default; configurable for cold start).
 */
export async function syncPumpWithDwsim(input, hyd, { timeoutMs = 4500 } = {}) {
  const key = streamCacheKey(input);
  if (_cache.has(key)) return _cache.get(key);

  const fluid = FLUID_LIBRARY[input.fluidId];
  if (!fluid || fluid.isSlurry || fluid.isCompressibleEOS) {
    return null;
  }

  const pkgMap = {
    water: 'Steam Tables (IAPWS-IF97)',
    methanol: 'NRTL',
    ethanol: 'NRTL',
    toluene: 'Peng-Robinson (PR)',
    acetone: 'NRTL',
  };
  const propertyPackage = pkgMap[fluid.id];
  if (!propertyPackage) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch('/api/simulate/pump', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        compound: fluid.dwsimCompound,
        property_package: propertyPackage,
        temperature_c: input.tempSuctionK - 273.15,
        suction_pressure_bar_abs: input.suctionPressPa / 1e5,
        mass_flow_kg_s: hyd.massFlowKgS,
        delta_p_bar: hyd.deltaPPa / 1e5,
        efficiency_pct: hyd.effPct,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    _cache.set(key, data);
    return data;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
