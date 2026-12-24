/**
 * Interactive Process Engineering Diagrams & Stressed KPIs Workbench.
 * Zero-dependency ES module styled in Slightly Techie minimalism (#fafafa / #fff / #18181b / #c6f432 / #141414).
 *
 * Exports:
 *   - createProcessDiagramsWorkbench(opts)
 *   - renderReactorMiniPreview(svgEl, design, hm, spec)
 *   - buildPumpKpiTiles(pumpRes, pipingRes, lccRes)
 *   - buildReactorKpiTiles(design, hm, spec)
 */

import { fmtUnit, toSI, fromSI } from '../units.js';
import { STAGING_MODES, PIPE_MATERIALS } from '../pump/pipingNetwork.js';
import { FOGLER_CONFIGURATIONS } from '../reactor/reactionWizard.js';

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected || typeof document === 'undefined') return;
  stylesInjected = true;
  const st = document.createElement('style');
  st.id = 'pdw-styles';
  st.textContent = `
    .pdw {
      width: 100%; height: 100%; overflow-y: auto;
      background: #fafafa; color: #18181b;
      padding: 18px 20px 28px;
      display: flex; flex-direction: column; gap: 14px;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
    }
    .pdw-topbar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; flex-wrap: wrap;
    }
    .pdw-title-wrap h2 {
      margin: 0; font-family: 'Space Grotesk', 'Inter', system-ui, sans-serif;
      font-size: 19px; font-weight: 700; letter-spacing: -0.025em; color: #18181b;
    }
    .pdw-title-wrap p {
      margin: 2px 0 0; font-size: 11.5px; color: #71717a;
    }
    .pdw-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .pdw-btn {
      border: 1px solid #e5e7eb; background: #fff; color: #18181b;
      font-family: inherit; font-size: 11.5px; font-weight: 600;
      padding: 6px 11px; border-radius: 8px; cursor: pointer;
      transition: border-color 0.14s, background 0.14s;
    }
    .pdw-btn:hover { border-color: #18181b; }
    .pdw-btn.primary { background: #18181b; border-color: #18181b; color: #c6f432; }
    .pdw-btn.active { background: #18181b; border-color: #18181b; color: #fff; }
    .pdw-sync-pill {
      display: inline-flex; align-items: center; gap: 5px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px; font-weight: 600;
      padding: 4px 8px; border-radius: 9999px;
      background: rgba(198, 244, 50, 0.35); color: #141414;
    }
    .pdw-sync-pill .sdot { width: 6px; height: 6px; border-radius: 50%; background: #15803d; }

    /* Dark Stressed KPI Command Strip */
    .pdw-kpi-strip {
      display: grid; grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 8px; background: #141414; padding: 12px;
      border-radius: 12px; border: 1px solid #27272a;
    }
    .pdw-ktile {
      background: #1c1c1f; border: 1px solid #2e2e32;
      border-top: 3px solid #c6f432;
      border-radius: 9px; padding: 9px 10px;
      display: flex; flex-direction: column; gap: 3px;
      min-width: 0;
    }
    .pdw-ktile.ok { border-top-color: #c6f432; }
    .pdw-ktile.warn { border-top-color: #f59e0b; background: #221d14; }
    .pdw-ktile.fail { border-top-color: #ef4444; background: #261616; }
    .pdw-ktile.info { border-top-color: #38bdf8; }
    .pdw-kl {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 8.8px; font-weight: 600; text-transform: uppercase;
      letter-spacing: 0.05em; color: #a1a1aa;
      display: flex; justify-content: space-between; gap: 4px;
    }
    .pdw-kb {
      font-size: 8px; padding: 1px 5px; border-radius: 9999px; font-weight: 700;
      background: rgba(198, 244, 50, 0.22); color: #c6f432;
    }
    .pdw-ktile.warn .pdw-kb { background: rgba(245, 158, 11, 0.25); color: #fbbf24; }
    .pdw-ktile.fail .pdw-kb { background: rgba(239, 68, 68, 0.28); color: #fca5a5; }
    .pdw-kv {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 16px; font-weight: 700; color: #ffffff;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .pdw-ks {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9px; color: #a1a1aa; line-height: 1.3;
    }
    .pdw-kbar {
      height: 3px; border-radius: 9999px; background: #2e2e32; margin-top: 3px; overflow: hidden;
    }
    .pdw-kbar > i {
      display: block; height: 100%; background: #c6f432; border-radius: 9999px;
    }
    .pdw-ktile.warn .pdw-kbar > i { background: #f59e0b; }
    .pdw-ktile.fail .pdw-kbar > i { background: #ef4444; }

    /* Cards & Interactive SVG Frames */
    .pdw-card {
      background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px;
      padding: 14px 16px; position: relative;
    }
    .pdw-card-head {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; margin-bottom: 10px; flex-wrap: wrap;
    }
    .pdw-eyebrow {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px; font-weight: 600; text-transform: uppercase;
      letter-spacing: 0.08em; color: #18181b;
      background: linear-gradient(transparent 56%, #c6f432 56%); padding: 0 3px;
    }
    .pdw-chip-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .pdw-chip {
      border: 1px solid #e5e7eb; background: #fafafa; color: #52525b;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px; font-weight: 600;
      padding: 3px 8px; border-radius: 6px; cursor: pointer;
    }
    .pdw-chip:hover { border-color: #18181b; color: #18181b; }
    .pdw-chip.active { background: #18181b; border-color: #18181b; color: #c6f432; }

    .pdw-svg-wrap {
      position: relative; width: 100%; background: #fafafa;
      border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;
    }
    .pdw-svg-wrap svg { display: block; width: 100%; height: auto; max-height: 290px; margin: 0 auto; }
    .pdw-node { cursor: pointer; }
    .pdw-node:hover .pdw-node-ring { stroke: #18181b !important; stroke-width: 2.6px !important; }
    .pdw-node.selected .pdw-node-ring { stroke: #18181b !important; stroke-width: 3px !important; filter: drop-shadow(0 0 4px rgba(198,244,50,0.9)); }
    .pdw-node.gate-hl .pdw-node-ring { stroke: #dc2626 !important; stroke-width: 3.2px !important; }

    /* Inline Node Editor Bar */
    .pdw-editor {
      display: none; margin-top: 10px; padding: 10px 12px;
      border-radius: 9px; background: #141414; color: #fff;
      border: 1px solid #27272a;
      align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    }
    .pdw-editor.open { display: flex; }
    .pdw-ed-title {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10.5px; font-weight: 700; color: #c6f432;
    }
    .pdw-ed-fields { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pdw-ed-field {
      display: flex; align-items: center; gap: 5px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px; color: #d4d4d8;
    }
    .pdw-ed-field input, .pdw-ed-field select {
      background: #27272a; border: 1px solid #3f3f46; color: #fff;
      border-radius: 6px; padding: 4px 7px; font-family: inherit; font-size: 11px; font-weight: 600;
      width: 78px; outline: none;
    }
    .pdw-ed-field select { width: auto; }
    .pdw-ed-field input:focus, .pdw-ed-field select:focus { border-color: #c6f432; }

    /* Live Crosshair Readout */
    .pdw-readout {
      margin-top: 8px; padding: 7px 11px; border-radius: 8px;
      background: #141414; color: #e4e4e7;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10.5px; display: flex; align-items: center; justify-content: space-between;
      gap: 10px; flex-wrap: wrap;
    }
    .pdw-readout strong { color: #c6f432; }

    .pdw-quick-bar {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      margin-top: 8px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10px;
      color: #52525b;
    }
    .pdw-quick-bar label { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; }
    .pdw-quick-bar input {
      width: 68px; border: 1px solid #d4d4d8; border-radius: 6px; padding: 4px 6px;
      font-family: inherit; font-size: 11px; font-weight: 600; color: #18181b;
    }

    /* Interactive Gate Scorecard */
    .pdw-gate-grid {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px;
    }
    .pdw-gate {
      text-align: left; border: 1px solid #e5e7eb; background: #fafafa;
      border-radius: 9px; padding: 8px 10px; cursor: pointer; font-family: inherit;
      transition: border-color 0.14s, background 0.14s;
    }
    .pdw-gate:hover { border-color: #18181b; background: #fff; }
    .pdw-gate.selected { border-color: #18181b; background: #fff; box-shadow: inset 0 0 0 1px #18181b; }
    .pdw-gate.fail { border-color: #fecaca; background: #fef2f2; }
    .pdw-gate.warn { border-color: #fde68a; background: #fffbeb; }
    .pdw-gtop { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .pdw-gname { font-size: 11.5px; font-weight: 700; color: #18181b; }
    .pdw-gpill {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 8.5px; font-weight: 700; padding: 1px 6px; border-radius: 9999px;
      background: #dcfce7; color: #166534;
    }
    .pdw-gpill.warn { background: #fef3c7; color: #92400e; }
    .pdw-gpill.fail { background: #fee2e2; color: #991b1b; }
    .pdw-gpill.na { background: #e4e4e7; color: #52525b; }
    .pdw-gmeta { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 9.5px; color: #52525b; margin-top: 2px; }
    .pdw-gbar { height: 4px; border-radius: 9999px; background: #e4e4e7; margin-top: 5px; overflow: hidden; }
    .pdw-gbar > i { display: block; height: 100%; background: #15803d; }
    .pdw-gate.warn .pdw-gbar > i { background: #d97706; }
    .pdw-gate.fail .pdw-gbar > i { background: #dc2626; }
    .pdw-diag {
      margin-top: 9px; padding: 9px 11px; border-radius: 8px;
      background: #f4f4f5; border: 1px solid #d4d4d8;
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      font-size: 11px; color: #18181b;
    }
    .pdw-diag strong { font-family: 'JetBrains Mono', ui-monospace, monospace; }

    /* Hover Tooltip */
    .pdw-tip {
      display: none; position: fixed; z-index: 2500; pointer-events: none;
      max-width: 240px; padding: 8px 10px;
      background: #141414; color: #fff; border: 1px solid #27272a; border-radius: 8px;
      font-size: 10.5px; box-shadow: 0 12px 26px rgba(0,0,0,0.25);
    }
    .pdw-tip b { display: block; color: #c6f432; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; margin-bottom: 2px; }

    /* Stoessel Ladder */
    .pdw-ladder {
      display: flex; align-items: stretch; gap: 6px; margin-top: 10px; flex-wrap: wrap;
    }
    .pdw-rung {
      flex: 1 1 110px; border: 1px solid #e5e7eb; border-radius: 8px;
      padding: 7px 9px; background: #fafafa;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
    }
    .pdw-rung span { display: block; font-size: 8.5px; color: #71717a; text-transform: uppercase; }
    .pdw-rung strong { display: block; font-size: 14px; color: #18181b; margin-top: 2px; }
    .pdw-rung.danger { background: #fef2f2; border-color: #fca5a5; }
    .pdw-rung.danger strong { color: #991b1b; }
    .pdw-rung.warn { background: #fffbeb; border-color: #fcd34d; }
    .pdw-rung.ok { background: #f0fdf4; border-color: #86efac; }

    @media (max-width: 1120px) {
      .pdw-kpi-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .pdw-gate-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 680px) {
      .pdw-kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `;
  document.head.appendChild(st);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function downloadSvg(svgEl, filename) {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const blob = new Blob([clone.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export function buildPumpKpiTiles(pumpRes, pipingRes, lccRes) {
  if (!pumpRes) return [];
  const { input, hyd, regime, mech } = pumpRes;
  const u = input.unitSystem;
  const p = pipingRes || {};
  const op = p.operatingPoint || { qOpTotalM3h: hyd.qM3h, hOpM: regime.headEffectiveM, pctBep: hyd.pctBep };
  const npshM = Number.isFinite(p.npshMarginM) ? p.npshMarginM : hyd.npshMarginM;
  const npshR = (Number.isFinite(p.plantNpshaM) ? p.plantNpshaM : hyd.npshaM) / Math.max(0.2, hyd.npshrM);
  const pwrPct = (regime.governingPowerW / Math.max(1, input.motorRatedW)) * 100;
  const cavSt = npshM < 0.6 ? 'fail' : (npshM < 1.2 ? 'warn' : 'ok');
  const opSt = (op.pctBep < 60 || op.pctBep > 120) ? 'fail' : ((op.pctBep < 70 || op.pctBep > 110) ? 'warn' : 'ok');
  const pwrSt = pwrPct > 100 ? 'fail' : (pwrPct > 90 ? 'warn' : 'ok');
  const sealSt = mech.seal.isSealless ? 'ok' : (mech.seal.pvUtilPct > 95 || mech.shaft.ySealMm > mech.standard.maxShaftDeflectionMm ? 'fail' : (mech.seal.pvUtilPct > 75 ? 'warn' : 'ok'));
  const visSt = hyd.vis.pdPumpRecommended ? 'fail' : (hyd.vis.B > 10 ? 'warn' : 'ok');
  const usd = (v) => `$${Math.round(v).toLocaleString('en-US')}`;

  return [
    {
      label: 'Operating Point',
      badge: hyd.operatingZone || 'POR',
      status: opSt,
      value: `${fmtUnit(toSI.m3hToM3s(op.qOpTotalM3h), 'flow', u)}`,
      sub: `H ${fmtUnit(op.hOpM, 'head', u)} · ${Math.round(op.pctBep)}% BEP`,
      pct: Math.min(100, (op.pctBep / 120) * 100),
    },
    {
      label: 'NPSH Margin',
      badge: cavSt === 'fail' ? 'CAVIT.' : (cavSt === 'warn' ? 'LOW' : 'SAFE'),
      status: cavSt,
      value: `${npshM >= 0 ? '+' : ''}${fmtUnit(npshM, 'head', u)}`,
      sub: `NPSHa ${fmtUnit(p.plantNpshaM ?? hyd.npshaM, 'head', u)} · R=${npshR.toFixed(1)}×`,
      pct: Math.min(100, Math.max(4, (npshR / 3.0) * 100)),
    },
    {
      label: 'Power & Eff.',
      badge: `${Math.round(pwrPct)}% LOAD`,
      status: pwrSt,
      value: `${fmtUnit(regime.governingPowerW, 'power', u)}`,
      sub: `η ${regime.effEffectivePct.toFixed(1)}% · Motor ${fmtUnit(input.motorRatedW, 'power', u)}`,
      pct: Math.min(100, pwrPct),
    },
    {
      label: 'Seal & Shaft',
      badge: sealSt === 'fail' ? 'LIMIT' : 'OK',
      status: sealSt,
      value: mech.seal.isSealless ? 'Mag-Drive' : `${mech.seal.api682Plan.split(' (')[0]}`,
      sub: mech.seal.isSealless ? `ΔT +${(regime.deltaTMagC || 0).toFixed(1)}°C` : `PV ${Math.round(mech.seal.pvUtilPct)}% · y ${mech.shaft.ySealMm.toFixed(3)}mm`,
      pct: Math.min(100, mech.seal.isSealless ? 35 : mech.seal.pvUtilPct),
    },
    {
      label: 'HI 9.6.7 Visc.',
      badge: hyd.vis.pdPumpRecommended ? 'USE PD' : (hyd.vis.B > 1 ? 'DERATED' : 'WATER'),
      status: visSt,
      value: `B = ${hyd.vis.B.toFixed(2)}`,
      sub: `Cη ${hyd.vis.cEta.toFixed(2)} · CH ${hyd.vis.cH.toFixed(2)} · CQ ${hyd.vis.cQ.toFixed(2)}`,
      pct: Math.min(100, (hyd.vis.B / 40) * 100),
    },
    {
      label: '15-Yr LCC / VFD',
      badge: lccRes?.vfdPaybackMonths ? `${lccRes.vfdPaybackMonths.toFixed(0)} MO` : 'NPV',
      status: 'info',
      value: lccRes ? usd(lccRes.totalLccUsd) : '—',
      sub: lccRes ? `Save ${usd(lccRes.annualEnergySavingsUsd)}/yr · ${lccRes.co2AvoidedTonnesYr.toFixed(1)} tCO₂` : '—',
      pct: lccRes ? lccRes.energyPct : 50,
    },
  ];
}

export function buildReactorKpiTiles(design, hm, spec) {
  if (!design || !hm) return [];
  const dutyKw = design.balance.jacketDutyKw;
  const reqA = hm.reqAreaCalcM2;
  const hasA = Number(spec?.heating_area_m2 || 1);
  const areaPct = (reqA / Math.max(0.01, hasA)) * 100;
  const fillPct = (design.inputs.batchL / Math.max(1, spec?.nominal_capacity_l || 1)) * 100;
  const dutySt = design.balance.tempPinch ? 'fail' : (areaPct > 100 ? 'warn' : 'ok');
  const areaSt = areaPct > 100 ? 'fail' : (areaPct > 85 ? 'warn' : 'ok');
  const fillSt = fillPct > 100 ? 'fail' : ((fillPct > 85 || fillPct < 15) ? 'warn' : 'ok');
  const risk = design.safety.runawayRisk;
  const riskSt = risk === 'CRITICAL' ? 'fail' : (risk === 'HIGH' || risk === 'MODERATE' ? 'warn' : 'ok');
  const boilSt = hm.boilingRisk ? 'fail' : 'ok';

  return [
    {
      label: 'Jacket Duty',
      badge: design.balance.tempPinch ? 'PINCH' : (dutyKw < 0 ? 'COOL' : 'HEAT'),
      status: dutySt,
      value: `${dutyKw >= 0 ? '+' : ''}${dutyKw.toFixed(1)} kW`,
      sub: `ΔT ${design.balance.dTDrive.toFixed(0)} K · Tj=${design.inputs.jacketTempC}°C`,
      pct: Math.min(100, areaPct),
    },
    {
      label: 'Jacket Area',
      badge: areaPct > 100 ? 'SHORT' : 'PASS',
      status: areaSt,
      value: `${reqA.toFixed(2)} / ${hasA} m²`,
      sub: `${Math.round(areaPct)}% used · U=${Math.round(hm.uCalcWM2K)} W/m²K`,
      pct: Math.min(100, areaPct),
    },
    {
      label: 'True Fill Level',
      badge: fillPct > 100 ? 'OVERFILL' : (fillPct > 85 ? 'HIGH' : 'OK'),
      status: fillSt,
      value: `${fillPct.toFixed(0)}%`,
      sub: `${design.inputs.batchL.toLocaleString()} L · H=${Math.round(design.balance.fillHeightMm || 0)} mm`,
      pct: Math.min(100, fillPct),
    },
    {
      label: 'Stoessel Safety',
      badge: risk,
      status: riskSt,
      value: `MTSR ${design.safety.mtsrC.toFixed(0)} °C`,
      sub: `ΔTad ${design.safety.deltaTadEffectiveC.toFixed(0)} K · Tbub ${design.safety.tBubbleC !== null ? design.safety.tBubbleC.toFixed(0) + '°C' : '—'}`,
      pct: Math.min(100, (design.safety.deltaTadEffectiveC / 200) * 100),
    },
    {
      label: 'Mixing Regime',
      badge: hm.flowRegime.toUpperCase(),
      status: hm.flowRegime === 'Turbulent' ? 'ok' : 'warn',
      value: `${hm.powerPerVolKwM3.toFixed(2)} kW/m³`,
      sub: `Re ${Math.round(hm.reImpeller).toLocaleString()} · vtip ${hm.tipSpeedMS.toFixed(2)} m/s`,
      pct: Math.min(100, (Math.log10(Math.max(10, hm.reImpeller)) / 6) * 100),
    },
    {
      label: 'ChemSep Thermo',
      badge: hm.boilingRisk ? 'BOIL RISK' : design.thermo.packageShort.toUpperCase().slice(0, 8),
      status: boilSt,
      value: design.stoich.thermo ? `${design.stoich.thermo.deltaHrxnKjMol.toFixed(1)} kJ/mol` : '—',
      sub: `ΔPboil ${hm.boilingMarginBar >= 0 ? '+' : ''}${hm.boilingMarginBar.toFixed(2)} bar · ${design.thermo.packageShort}`,
      pct: hm.boilingRisk ? 95 : 42,
    },
  ];
}

export function renderReactorMiniPreview(svgEl, design, hm, spec) {
  if (!svgEl || !design) return;
  const fillPct = Math.max(0, Math.min(100, (design.inputs.batchL / Math.max(1, spec?.nominal_capacity_l || 1)) * 100));
  const liqH = Math.max(2, (fillPct / 100) * 32);
  const liqY = 55 - liqH;
  const col = `#${(design.recipe.liquidColorHex || 0x06b6d4).toString(16).padStart(6, '0')}`;
  const isReflux = design.fogler.id === 'reflux_batch';
  const dutyKw = design.balance.jacketDutyKw;
  const risk = design.safety.runawayRisk;
  const isAlarm = risk === 'CRITICAL' || design.balance.tempPinch || hm?.boilingRisk;
  const pipeCol = isAlarm ? '#dc2626' : '#0891b2';

  svgEl.innerHTML = `
    <rect x="0" y="0" width="264" height="78" rx="6" fill="#fafafa"/>
    <!-- Feed line -->
    <line x1="10" y1="26" x2="96" y2="26" stroke="${pipeCol}" stroke-width="2" class="pid-flow-line${isAlarm ? ' alarm' : ''}"/>
    <polygon points="44,21 52,26 44,31" fill="#18181b"/><polygon points="60,21 52,26 60,31" fill="#18181b"/>
    <text x="52" y="17" text-anchor="middle" font-size="5.5" font-weight="700" fill="#18181b">FCV-201 · ${design.fogler.shortName}</text>
    <text x="52" y="40" text-anchor="middle" font-size="5.3" fill="#71717a">${design.inputs.batchL.toLocaleString()} L · X=${design.inputs.convPct}%</text>

    <!-- Vessel R-101 -->
    <rect x="96" y="18" width="54" height="40" rx="10" fill="#fff" stroke="${isAlarm ? '#dc2626' : '#18181b'}" stroke-width="1.6"/>
    <rect x="98" y="${liqY.toFixed(1)}" width="50" height="${liqH.toFixed(1)}" rx="6" fill="${col}" opacity="0.45"/>
    <line x1="123" y1="10" x2="123" y2="49" stroke="#18181b" stroke-width="1.5"/>
    <line x1="112" y1="47" x2="134" y2="47" stroke="#18181b" stroke-width="2"/>
    <text x="123" y="70" text-anchor="middle" font-size="6.1" font-weight="800" fill="#18181b">R-101 · ${fillPct.toFixed(0)}%</text>
    <text x="123" y="7" text-anchor="middle" font-size="5.2" font-weight="700" fill="#52525b">${design.inputs.reactorTempC}°C · ${design.inputs.pressBarAbs}b</text>

    <!-- Jacket utility line -->
    <path d="M150,48 L196,48 L196,34 L150,34" fill="none" stroke="${dutyKw < 0 ? '#0284c7' : '#d97706'}" stroke-width="1.8" class="pid-flow-line"/>
    <text x="205" y="34" font-size="5.6" font-weight="700" fill="${dutyKw < 0 ? '#0284c7' : '#b45309'}">${dutyKw >= 0 ? '+' : ''}${dutyKw.toFixed(0)} kW</text>
    <text x="205" y="43" font-size="5.4" fill="#52525b">Tj = ${design.inputs.jacketTempC} °C</text>
    <text x="205" y="52" font-size="5.3" fill="${hm?.boilingRisk ? '#dc2626' : '#15803d'}">MTSR ${design.safety.mtsrC.toFixed(0)}°C</text>

    <!-- Reflux Condenser E-201 -->
    <rect x="174" y="10" width="24" height="14" rx="4" fill="${isReflux ? '#dcfce7' : '#f4f4f5'}" stroke="${isReflux ? '#15803d' : '#a1a1aa'}" stroke-width="1.2"/>
    <path d="M142,18 L174,18" fill="none" stroke="${isReflux ? '#15803d' : '#a1a1aa'}" stroke-width="1.2" stroke-dasharray="3,2"/>
    <text x="204" y="19" font-size="5.1" font-weight="700" fill="${isReflux ? '#15803d' : '#a1a1aa'}">E-201 ${isReflux ? 'ON' : 'STBY'}</text>
  `;
}

function gateTagForPump(gateId) {
  if (gateId.includes('npsh') || gateId === 'nss') return 'PI-101';
  if (gateId.includes('por') || gateId.includes('op') || gateId.includes('viscosity') || gateId.includes('slurry')) return 'P-101';
  if (gateId.includes('seal')) return 'SEAL';
  if (gateId.includes('shaft') || gateId.includes('bearing') || gateId.includes('crit')) return 'P-101';
  if (gateId.includes('driver')) return 'FCV-102';
  return 'P-101';
}

export function createProcessDiagramsWorkbench({
  containerEl,
  onPumpMutate = () => {},
  onPipingMutate = () => {},
  onReactorMutate = () => {},
  onOpenWizard = () => {},
  onPopOut = () => {},
  onBackTo3D = () => {},
  isStandalone = false,
} = {}) {
  injectStyles();

  const ui = {
    mode: 'pump', // 'pump' | 'reactor'
    selectedNode: null,
    selectedGateId: null,
    curveToggles: { hEff: true, hWater: true, sys: true, eta: true, pwr: false, npsh: true },
    rxrChartMode: 'duty_tj', // 'duty_tj' | 'u_rpm'
    lastState: null,
    hoverQ: null,
    tipEl: null,
  };

  const ensureTip = () => {
    if (!ui.tipEl) {
      ui.tipEl = document.createElement('div');
      ui.tipEl.className = 'pdw-tip';
      document.body.appendChild(ui.tipEl);
    }
    return ui.tipEl;
  };

  const showTip = (title, body, evt) => {
    const t = ensureTip();
    t.innerHTML = `<b>${esc(title)}</b>${esc(body)}`;
    t.style.display = 'block';
    const x = Math.min(window.innerWidth - 250, evt.clientX + 14);
    const y = Math.min(window.innerHeight - 90, evt.clientY + 14);
    t.style.left = `${x}px`;
    t.style.top = `${y}px`;
  };
  const hideTip = () => { if (ui.tipEl) ui.tipEl.style.display = 'none'; };

  function renderKpiStrip(tiles) {
    return `<div class="pdw-kpi-strip">${tiles.map((t) => `
      <div class="pdw-ktile ${t.status}">
        <div class="pdw-kl"><span>${esc(t.label)}</span><span class="pdw-kb">${esc(t.badge)}</span></div>
        <div class="pdw-kv">${esc(t.value)}</div>
        <div class="pdw-ks">${esc(t.sub)}</div>
        <div class="pdw-kbar"><i style="width:${Math.max(3, Math.min(100, t.pct || 0)).toFixed(0)}%"></i></div>
      </div>
    `).join('')}</div>`;
  }

  function renderPumpView(state) {
    const { pumpRes, pipingRes, lccRes, pipingInput } = state;
    const { input, hyd, regime, mech, stream } = pumpRes;
    const u = input.unitSystem;
    const p = pipingRes || {};
    const op = p.operatingPoint || { qOpTotalM3h: hyd.qM3h, hOpM: regime.headEffectiveM, pctBep: hyd.pctBep };
    const dn1 = Math.round((input.suctionPipeIdM || 0.08) * 1000);
    const dn2 = Math.round((input.dischargePipeIdM || 0.05) * 1000);
    const npshM = Number.isFinite(p.npshMarginM) ? p.npshMarginM : hyd.npshMarginM;
    const cavRisk = npshM < 0.6;
    const pipeCol = cavRisk ? '#dc2626' : '#0891b2';
    const isDual = p.stagingMode === 'parallel_2' || p.stagingMode === 'standby_2' || p.stagingMode === 'series_2';
    const pumpTag = p.stagingMode === 'parallel_2' ? 'P-101 A/B' : (p.stagingMode === 'standby_2' ? 'P-101 D/S' : (p.stagingMode === 'series_2' ? 'P-101 ×2S' : 'P-101'));
    const p1Bar = Number.isFinite(p.suctionFlangePressPa) ? p.suctionFlangePressPa / 1e5 : stream.pressurePa / 1e5;
    const p2Bar = Number.isFinite(p.dischargeFlangePressPa) ? p.dischargeFlangePressPa / 1e5 : regime.dischargePressPa / 1e5;
    const hlTag = ui.selectedGateId ? gateTagForPump(ui.selectedGateId) : null;

    const kpiTiles = buildPumpKpiTiles(pumpRes, pipingRes, lccRes);

    // Full ISA-5.1 Interactive Plant Loop P&ID (780 x 235)
    const pumpSvg = isDual
      ? `<g class="pdw-node ${ui.selectedNode === 'P-101' ? 'selected' : ''} ${hlTag === 'P-101' ? 'gate-hl' : ''}" data-node="P-101" data-tip-t="${pumpTag}" data-tip-b="${STAGING_MODES[p.stagingMode] || p.stagingMode} · Click to cycle staging or open Wizard">
          <circle class="pdw-node-ring" cx="385" cy="96" r="26" fill="#fff" stroke="${cavRisk ? '#dc2626' : '#18181b'}" stroke-width="2.2"/>
          <polygon points="376,82 403,96 376,110" fill="#18181b"/>
          <circle class="pdw-node-ring" cx="385" cy="160" r="26" fill="#fff" stroke="${cavRisk ? '#dc2626' : '#18181b'}" stroke-width="2.2"/>
          <polygon points="376,146 403,160 376,174" fill="#18181b"/>
          <text x="385" y="202" text-anchor="middle" font-size="11" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pumpTag}</text>
        </g>`
      : `<g class="pdw-node ${ui.selectedNode === 'P-101' ? 'selected' : ''} ${hlTag === 'P-101' ? 'gate-hl' : ''}" data-node="P-101" data-tip-t="P-101 (${input.stages}-Stage)" data-tip-b="D₂=${Math.round(input.impellerDiaM*1000)}mm · ${input.speedRpm} RPM · Click to edit staging & impeller">
          <circle class="pdw-node-ring" cx="385" cy="128" r="34" fill="#fff" stroke="${cavRisk ? '#dc2626' : '#18181b'}" stroke-width="2.4"/>
          <polygon points="373,110 409,128 373,146" fill="${cavRisk ? '#dc2626' : '#18181b'}"/>
          <text x="385" y="182" text-anchor="middle" font-size="11.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pumpTag}</text>
          <text x="385" y="196" text-anchor="middle" font-size="9.5" fill="#71717a" font-family="JetBrains Mono, monospace">${input.speedRpm} RPM · Ø${Math.round(input.impellerDiaM*1000)}mm</text>
        </g>`;

    const suctPath = isDual
      ? `<path d="M134,128 L332,128 L359,96 M332,128 L359,160" fill="none" stroke="${pipeCol}" stroke-width="3.2" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`
      : `<line x1="134" y1="128" x2="351" y2="128" stroke="${pipeCol}" stroke-width="3.6" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`;
    const dischPath = isDual
      ? `<path d="M411,96 L438,128 L646,128 M411,160 L438,128" fill="none" stroke="${pipeCol}" stroke-width="3.2" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`
      : `<line x1="419" y1="128" x2="646" y2="128" stroke="${pipeCol}" stroke-width="3.6" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`;

    const pidSvg = `
      <svg id="pdw-pid-svg" viewBox="0 0 780 235" role="img" aria-label="Interactive Plant Loop P and ID">
        <defs><pattern id="pdwGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="#ececef" stroke-width="0.8"/></pattern></defs>
        <rect width="780" height="235" fill="url(#pdwGrid)"/>

        ${suctPath}
        ${dischPath}

        <!-- T-101 Feed Tank -->
        <g class="pdw-node ${ui.selectedNode === 'T-101' ? 'selected' : ''}" data-node="T-101" data-tip-t="T-101 Feed Vessel" data-tip-b="P_src=${pipingInput.sourcePressBarAbs} bar abs · Z_s=${pipingInput.suctionStaticHeadM} m · Click to edit">
          <rect class="pdw-node-ring" x="34" y="66" width="100" height="114" rx="14" fill="#fff" stroke="#18181b" stroke-width="2"/>
          <rect x="40" y="114" width="88" height="60" rx="8" fill="#06b6d4" opacity="0.28"/>
          <text x="84" y="54" text-anchor="middle" font-size="11" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">T-101 FEED</text>
          <text x="84" y="96" text-anchor="middle" font-size="10.5" font-weight="600" fill="#18181b">Suction Tank</text>
          <text x="84" y="148" text-anchor="middle" font-size="10" fill="#3f3f46" font-family="JetBrains Mono, monospace">${Number(pipingInput.sourcePressBarAbs).toFixed(2)} bar</text>
          <text x="84" y="198" text-anchor="middle" font-size="9.5" fill="#71717a" font-family="JetBrains Mono, monospace">Z_s = ${Number(pipingInput.suctionStaticHeadM).toFixed(1)} m</text>
        </g>

        <!-- STR-101 Strainer -->
        <g class="pdw-node ${ui.selectedNode === 'SUCT-LINE' ? 'selected' : ''}" data-node="SUCT-LINE" data-tip-t="Suction Line & Strainer" data-tip-b="DN${dn1} · L_s=${pipingInput.suctionLengthM}m · Strainer ${pipingInput.hasSuctionStrainer ? 'ON' : 'OFF'} · Click to edit">
          <polygon class="pdw-node-ring" points="168,116 196,128 168,140" fill="${pipingInput.hasSuctionStrainer ? '#c6f432' : '#f4f4f5'}" stroke="#18181b" stroke-width="1.6"/>
          <line x1="182" y1="114" x2="182" y2="142" stroke="#18181b" stroke-width="1.3" stroke-dasharray="2,2"/>
          <text x="182" y="160" text-anchor="middle" font-size="9" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">STR-101</text>
          <text x="234" y="150" text-anchor="middle" font-size="9.5" fill="#52525b" font-family="JetBrains Mono, monospace">DN${dn1} · L=${pipingInput.suctionLengthM}m</text>
        </g>

        <!-- PI-101 / TI-101 -->
        <g class="pdw-node ${hlTag === 'PI-101' ? 'gate-hl' : ''}" data-node="T-101" data-tip-t="PI-101 / TI-101 Suction" data-tip-b="P₁=${p1Bar.toFixed(2)} bar · T₁=${fmtUnit(stream.temperatureK,'temp',u)} · NPSHa=${fmtUnit(p.plantNpshaM ?? hyd.npshaM,'head',u)}">
          <line x1="258" y1="128" x2="258" y2="76" stroke="#71717a" stroke-width="1.4"/>
          <circle class="pdw-node-ring" cx="258" cy="56" r="21" fill="#fff" stroke="${cavRisk ? '#dc2626' : '#18181b'}" stroke-width="1.8"/>
          <text x="258" y="53" text-anchor="middle" font-size="9.5" font-weight="700" fill="${cavRisk ? '#dc2626' : '#18181b'}" font-family="JetBrains Mono, monospace">PI-101</text>
          <text x="258" y="65" text-anchor="middle" font-size="8.2" fill="#52525b" font-family="JetBrains Mono, monospace">${p1Bar.toFixed(2)}b</text>
          <text x="258" y="25" text-anchor="middle" font-size="9.2" font-weight="700" fill="${cavRisk ? '#dc2626' : '#15803d'}" font-family="JetBrains Mono, monospace">NPSHa ${fmtUnit(p.plantNpshaM ?? hyd.npshaM,'head',u)}</text>
        </g>

        ${pumpSvg}

        <!-- PI-102 Discharge -->
        <g class="pdw-node" data-node="V-102" data-tip-t="PI-102 Discharge" data-tip-b="P₂=${p2Bar.toFixed(2)} bar · T₂=${fmtUnit(regime.dischargeTempK,'temp',u)} · Head=${fmtUnit(op.hOpM,'head',u)}">
          <line x1="490" y1="128" x2="490" y2="76" stroke="#71717a" stroke-width="1.4"/>
          <circle class="pdw-node-ring" cx="490" cy="56" r="21" fill="#fff" stroke="#18181b" stroke-width="1.8"/>
          <text x="490" y="53" text-anchor="middle" font-size="9.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">PI-102</text>
          <text x="490" y="65" text-anchor="middle" font-size="8.2" fill="#52525b" font-family="JetBrains Mono, monospace">${p2Bar.toFixed(2)}b</text>
          <text x="490" y="25" text-anchor="middle" font-size="9.2" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">DN${dn2} · ${fmtUnit(op.hOpM,'head',u)}</text>
        </g>

        <!-- FCV-102 / VFD Control Valve -->
        <g class="pdw-node ${ui.selectedNode === 'FCV-102' ? 'selected' : ''} ${hlTag === 'FCV-102' ? 'gate-hl' : ''}" data-node="FCV-102" data-tip-t="FCV-102 / Flow Control" data-tip-b="Mode: ${pipingInput.controlMode === 'throttle_valve' ? `Throttle (${pipingInput.controlValveOpenPct}% open)` : 'VFD Speed Control'} · Click to toggle">
          <line x1="566" y1="100" x2="566" y2="128" stroke="#18181b" stroke-width="1.6"/>
          <path d="M552,100 A14,10 0 0,1 580,100 Z" fill="${pipingInput.controlMode === 'throttle_valve' ? '#f59e0b' : '#c6f432'}" stroke="#18181b" stroke-width="1.4"/>
          <polygon class="pdw-node-ring" points="548,116 566,128 548,140" fill="#fff" stroke="#18181b" stroke-width="1.8"/>
          <polygon class="pdw-node-ring" points="584,116 566,128 584,140" fill="#fff" stroke="#18181b" stroke-width="1.8"/>
          <text x="566" y="158" text-anchor="middle" font-size="9.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pipingInput.controlMode === 'throttle_valve' ? `FCV ${pipingInput.controlValveOpenPct}%` : 'VFD CTRL'}</text>
          <text x="566" y="172" text-anchor="middle" font-size="9" fill="#52525b" font-family="JetBrains Mono, monospace">${fmtUnit(toSI.m3hToM3s(op.qOpTotalM3h),'flow',u)}</text>
        </g>

        <!-- V-102 / R-101 Target Vessel -->
        <g class="pdw-node ${ui.selectedNode === 'V-102' ? 'selected' : ''}" data-node="V-102" data-tip-t="Target Vessel" data-tip-b="P_dest=${pipingInput.destPressBarAbs} bar · Z_d=${pipingInput.dischargeStaticElevM} m · L_d=${pipingInput.dischargeLengthM} m · Click to edit">
          <rect class="pdw-node-ring" x="646" y="66" width="100" height="114" rx="14" fill="#fff" stroke="#18181b" stroke-width="2"/>
          <rect x="652" y="120" width="88" height="54" rx="8" fill="#18181b" opacity="0.08"/>
          <text x="696" y="54" text-anchor="middle" font-size="11" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pipingInput.coupledReactorId ? 'R-101' : 'V-102'} DEST</text>
          <text x="696" y="96" text-anchor="middle" font-size="10.2" font-weight="600" fill="#18181b">${pipingInput.coupledReactorId ? 'OPX Reactor' : 'Target Vessel'}</text>
          <text x="696" y="148" text-anchor="middle" font-size="10" fill="#3f3f46" font-family="JetBrains Mono, monospace">${Number(pipingInput.destPressBarAbs).toFixed(2)} bar</text>
          <text x="696" y="198" text-anchor="middle" font-size="9.5" fill="#71717a" font-family="JetBrains Mono, monospace">Z_d=${Number(pipingInput.dischargeStaticElevM).toFixed(1)}m · L=${pipingInput.dischargeLengthM}m</text>
        </g>
      </svg>`;

    // Interactive Node Editor
    let edHtml = '';
    if (ui.selectedNode === 'T-101') {
      edHtml = `<div class="pdw-ed-title">Edit T-101 Feed Vessel</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">P_src (bar)<input type="number" id="ed-p-src" step="0.1" min="0.2" max="110" value="${pipingInput.sourcePressBarAbs}"/></label>
        <label class="pdw-ed-field">Z_s (m)<input type="number" id="ed-z-s" step="0.5" min="-6" max="20" value="${pipingInput.suctionStaticHeadM}"/></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'SUCT-LINE') {
      edHtml = `<div class="pdw-ed-title">Edit Suction Line & Strainer</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">L_s (m)<input type="number" id="ed-l-s" step="1" min="0" max="250" value="${pipingInput.suctionLengthM}"/></label>
        <label class="pdw-ed-field">Material<select id="ed-mat">${Object.entries(PIPE_MATERIALS).map(([k, m]) => `<option value="${k}" ${pipingInput.pipeMaterial === k ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
        <button type="button" class="pdw-btn ${pipingInput.hasSuctionStrainer ? 'primary' : ''}" id="ed-strainer">Strainer: ${pipingInput.hasSuctionStrainer ? 'ON' : 'OFF'}</button>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'P-101') {
      edHtml = `<div class="pdw-ed-title">Edit P-101 Pump & Staging</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">Staging<select id="ed-staging">${Object.entries(STAGING_MODES).map(([k, v]) => `<option value="${k}" ${pipingInput.stagingMode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label class="pdw-ed-field">RPM<input type="number" id="ed-rpm" step="50" min="900" max="4200" value="${input.speedRpm}"/></label>
        <label class="pdw-ed-field">D₂ (mm)<input type="number" id="ed-d2" step="2" min="140" max="210" value="${Math.round(input.impellerDiaM * 1000)}"/></label>
        <button type="button" class="pdw-btn primary" id="ed-wiz">Open Pump Wizard</button>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'FCV-102') {
      edHtml = `<div class="pdw-ed-title">Edit FCV-102 Flow Control</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">Mode<select id="ed-ctrl"><option value="vfd" ${pipingInput.controlMode === 'vfd' ? 'selected' : ''}>VFD Speed</option><option value="throttle_valve" ${pipingInput.controlMode === 'throttle_valve' ? 'selected' : ''}>Throttle Valve</option></select></label>
        <label class="pdw-ed-field">Valve %<input type="number" id="ed-cv" step="5" min="10" max="100" value="${pipingInput.controlValveOpenPct}"/></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'V-102') {
      edHtml = `<div class="pdw-ed-title">Edit Discharge Vessel & Line</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">P_dest (bar)<input type="number" id="ed-p-dest" step="0.1" min="0.5" max="220" value="${pipingInput.destPressBarAbs}"/></label>
        <label class="pdw-ed-field">Z_d (m)<input type="number" id="ed-z-d" step="0.5" min="-10" max="250" value="${pipingInput.dischargeStaticElevM}"/></label>
        <label class="pdw-ed-field">L_d (m)<input type="number" id="ed-l-d" step="5" min="0" max="2000" value="${pipingInput.dischargeLengthM}"/></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    }

    // Large Interactive Multi-Curve Performance Chart (780 x 310)
    const W = 780, H = 310, padL = 56, padR = 54, padT = 20, padB = 38;
    const pw = W - padL - padR, ph = H - padT - padB;
    const curves = hyd.curves;
    const hasSys = Array.isArray(p.systemCurvePts) && p.systemCurvePts.length > 1;
    const qMax = Math.max(56, hyd.qPlotMaxM3h, hasSys ? p.qPlotMaxM3h : 0);
    const hMax = Math.max(52, ...curves.map((c) => Math.max(c.hWaterM, c.hDeratedM)), ...(hasSys ? p.compositeCurvePts.map((c) => c.hPumpM) : []), op.hOpM * 1.25);
    const pwrMax = Math.max(8, (input.motorRatedW / 1000) * 1.25, ...curves.map((c) => (c.powerW || (regime.governingPowerW)) / 1000));
    const sx = (q) => padL + (Math.max(0, Math.min(qMax, q)) / qMax) * pw;
    const syH = (h) => padT + (1 - Math.max(0, Math.min(hMax, h)) / hMax) * ph;
    const syPct = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * ph;
    const syPwr = (kw) => padT + (1 - Math.max(0, Math.min(pwrMax, kw)) / pwrMax) * ph;
    const nScale = Math.max(1.0, (hMax / 45) * 2.1);

    const gridLinesY = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const y = padT + f * ph;
      const hv = hMax * (1 - f);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#71717a" font-family="JetBrains Mono, monospace">${Math.round(u === 'US' ? fromSI.mToFt(hv) : hv)}</text>
        <text x="${W - padR + 8}" y="${(y + 4).toFixed(1)}" text-anchor="start" font-size="10" fill="#71717a" font-family="JetBrains Mono, monospace">${Math.round((1 - f) * 100)}%</text>`;
    }).join('');
    const gridLinesX = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const x = padL + f * pw;
      const qv = qMax * f;
      return `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="#f0f0f2" stroke-width="1"/>
        <text x="${x.toFixed(1)}" y="${H - padB + 16}" text-anchor="middle" font-size="10" fill="#71717a" font-family="JetBrains Mono, monospace">${Math.round(u === 'US' ? fromSI.m3sToGpm(toSI.m3hToM3s(qv)) : qv)}</text>`;
    }).join('');

    const hEffPts = curves.map((c) => `${sx(c.qM3h).toFixed(1)},${syH(c.hDeratedM).toFixed(1)}`).join(' ');
    const hWatPts = curves.map((c) => `${sx(c.qM3h).toFixed(1)},${syH(c.hWaterM).toFixed(1)}`).join(' ');
    const sysPts = (hasSys ? p.systemCurvePts : curves).map((c) => `${sx(c.qM3h).toFixed(1)},${syH(c.hSysM).toFixed(1)}`).join(' ');
    const etaPts = curves.map((c) => `${sx(c.qM3h).toFixed(1)},${syPct(c.etaPct ?? (hyd.etaEffectivePct * 0.9)).toFixed(1)}`).join(' ');
    const pwrPts = curves.map((c) => `${sx(c.qM3h).toFixed(1)},${syPwr((c.powerW ?? regime.governingPowerW * (0.5 + 0.5 * (c.qM3h / Math.max(1, hyd.qM3h)))) / 1000).toFixed(1)}`).join(' ');
    const npshPts = curves.map((c) => `${sx(c.qM3h).toFixed(1)},${syH(c.npshrM * nScale).toFixed(1)}`).join(' ');
    const npshaVal = p.plantNpshaM ?? hyd.npshaM;
    const npshaY = syH(npshaVal * nScale);
    const xPor0 = sx(hyd.porMinM3h), xPor1 = sx(hyd.porMaxM3h);
    const xAor0 = sx(hyd.aorMinM3h), xAor1 = sx(hyd.aorMaxM3h);
    const xMcsf = sx(hyd.mcsfM3h || hyd.aorMinM3h * 0.85);
    const xOp = sx(op.qOpTotalM3h), yOp = syH(op.hOpM);

    const chartSvg = `
      <svg id="pdw-hq-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;" role="img" aria-label="Interactive Pump Performance Chart">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        <rect x="${xAor0.toFixed(1)}" y="${padT}" width="${Math.max(0, xAor1 - xAor0).toFixed(1)}" height="${ph}" fill="rgba(198,244,50,0.16)"/>
        <rect x="${xPor0.toFixed(1)}" y="${padT}" width="${Math.max(0, xPor1 - xPor0).toFixed(1)}" height="${ph}" fill="rgba(21,128,61,0.12)"/>
        ${gridLinesY}${gridLinesX}
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
        <line x1="${xMcsf.toFixed(1)}" y1="${padT}" x2="${xMcsf.toFixed(1)}" y2="${H - padB}" stroke="#dc2626" stroke-width="1.1" stroke-dasharray="4,3" opacity="0.65"/>
        <text x="${(xMcsf + 4).toFixed(1)}" y="${padT + 12}" font-size="8.5" font-weight="700" fill="#dc2626" font-family="JetBrains Mono, monospace">MCSF</text>
        <text x="${((xPor0 + xPor1) / 2).toFixed(1)}" y="${H - padB - 7}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#15803d" font-family="JetBrains Mono, monospace">POR (70–120% BEP)</text>

        ${ui.curveToggles.npsh ? `<line x1="${padL}" y1="${npshaY.toFixed(1)}" x2="${W - padR}" y2="${npshaY.toFixed(1)}" stroke="${cavRisk ? '#dc2626' : '#15803d'}" stroke-width="1.5" stroke-dasharray="5,3"/>
          <polyline fill="none" stroke="#d97706" stroke-width="1.8" stroke-dasharray="5,3" points="${npshPts}"/>
          <text x="${W - padR - 6}" y="${Math.max(padT + 12, npshaY - 5).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="${cavRisk ? '#dc2626' : '#15803d'}" font-family="JetBrains Mono, monospace">NPSHa ${fmtUnit(npshaVal, 'head', u)}</text>` : ''}
        ${ui.curveToggles.hWater ? `<polyline fill="none" stroke="rgba(24,24,27,0.28)" stroke-width="1.6" stroke-dasharray="4,3" points="${hWatPts}"/>` : ''}
        ${ui.curveToggles.hEff ? `<polyline fill="none" stroke="#18181b" stroke-width="2.8" stroke-linecap="round" points="${hEffPts}"/>` : ''}
        ${ui.curveToggles.sys ? `<polyline fill="none" stroke="#0891b2" stroke-width="2.3" points="${sysPts}"/>` : ''}
        ${ui.curveToggles.eta ? `<polyline fill="none" stroke="#16a34a" stroke-width="1.9" points="${etaPts}"/>` : ''}
        ${ui.curveToggles.pwr ? `<polyline fill="none" stroke="#7c3aed" stroke-width="1.9" points="${pwrPts}"/>` : ''}

        <!-- Operating Point -->
        <line x1="${xOp.toFixed(1)}" y1="${yOp.toFixed(1)}" x2="${xOp.toFixed(1)}" y2="${H - padB}" stroke="${cavRisk ? '#dc2626' : '#18181b'}" stroke-width="1.2" stroke-dasharray="3,2"/>
        <circle cx="${xOp.toFixed(1)}" cy="${yOp.toFixed(1)}" r="6.5" fill="${cavRisk ? '#dc2626' : '#c6f432'}" stroke="#18181b" stroke-width="2.2"/>
        <text x="${Math.min(W - padR - 20, xOp + 10).toFixed(1)}" y="${Math.max(padT + 14, yOp - 8).toFixed(1)}" font-size="10" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">OP (${Math.round(op.pctBep)}%)</text>

        <!-- Axis Labels -->
        <text x="${(padL + W - padR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">Flow Q (${u === 'US' ? 'GPM' : 'm³/h'}) — click anywhere on chart to set rated flow</text>
        <text x="14" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 14 ${(padT + H - padB) / 2})" font-size="10.5" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">Head (${u === 'US' ? 'ft' : 'm'})</text>
        <text x="${W - 14}" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(90 ${W - 14} ${(padT + H - padB) / 2})" font-size="10.5" font-weight="600" fill="#16a34a" font-family="JetBrains Mono, monospace">Eff η (%)</text>

        <!-- Dynamic crosshair -->
        <line id="pdw-ch-x" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#18181b" stroke-width="1" stroke-dasharray="2,2" opacity="0"/>
        <circle id="pdw-ch-dot" cx="0" cy="0" r="4" fill="#18181b" stroke="#c6f432" stroke-width="1.5" opacity="0"/>
      </svg>`;

    const selectedGate = mech.kpis.find((g) => g.id === ui.selectedGateId) || null;
    const gateCards = mech.kpis.map((g) => {
      const util = g.status === 'fail' ? 100 : (g.status === 'warn' ? 80 : (g.status === 'na' ? 0 : 48));
      return `<button type="button" class="pdw-gate ${g.status} ${ui.selectedGateId === g.id ? 'selected' : ''}" data-gate="${g.id}" title="${esc(g.formula)} — ${esc(g.standardRef)}">
        <div class="pdw-gtop"><span class="pdw-gname">${esc(g.label)}</span><span class="pdw-gpill ${g.status}">${g.status.toUpperCase()}</span></div>
        <div class="pdw-gmeta">${esc(g.valueText)} · Target: ${esc(g.targetText)}</div>
        <div class="pdw-gbar"><i style="width:${util}%"></i></div>
      </button>`;
    }).join('');

    const diagHtml = selectedGate ? `<div class="pdw-diag">
      <div><strong>${esc(selectedGate.label)}</strong> (${esc(selectedGate.standardRef)}) — ${esc(selectedGate.formula)} · Current: <b>${esc(selectedGate.valueText)}</b> vs Target: <b>${esc(selectedGate.targetText)}</b></div>
      <div class="pdw-chip-row">
        ${selectedGate.status !== 'pass' ? `<button type="button" class="pdw-btn primary" id="pdw-gate-fix">Auto-Configure in Wizard</button>` : ''}
      </div>
    </div>` : '';

    containerEl.innerHTML = `<div class="pdw">
      <div class="pdw-topbar">
        <div class="pdw-title-wrap">
          <h2>Interactive Pump Process Diagrams &amp; KPIs</h2>
          <p>${esc(stream.fluidName || input.fluidId)} · ${esc(stream.thermoPackage ? stream.thermoPackage.shortName : stream.propertyPackage)} · ${esc(mech.standard.label)}</p>
        </div>
        <div class="pdw-actions">
          <span class="pdw-sync-pill"><span class="sdot"></span>${isStandalone ? 'LIVE SYNC TAB' : 'SYNCED TO 3D'}</span>
          ${isStandalone ? '' : `<button type="button" class="pdw-btn" id="pdw-back-3d">← 3D View</button>`}
          ${isStandalone ? '' : `<button type="button" class="pdw-btn primary" id="pdw-popout">Pop Out Tab ↗</button>`}
        </div>
      </div>

      ${renderKpiStrip(kpiTiles)}

      <div class="pdw-card" id="pdw-sec-pid">
        <div class="pdw-card-head">
          <span class="pdw-eyebrow">ISA-5.1 Plant Loop P&amp;ID (Click Any Equipment Node to Edit)</span>
          <div class="pdw-chip-row">
            <button type="button" class="pdw-chip" id="pdw-exp-pid">Export .SVG</button>
          </div>
        </div>
        <div class="pdw-svg-wrap">${pidSvg}</div>
        <div class="pdw-editor ${ui.selectedNode ? 'open' : ''}">${edHtml}</div>
      </div>

      <div class="pdw-card" id="pdw-sec-curve">
        <div class="pdw-card-head">
          <span class="pdw-eyebrow">Interactive H-Q · System · η · Power · NPSHr Chart</span>
          <div class="pdw-chip-row">
            ${[['hEff', 'H-Q (Eff)'], ['hWater', 'H-Q (H₂O)'], ['sys', 'System'], ['eta', 'Eff η%'], ['pwr', 'Power kW'], ['npsh', 'NPSH']].map(([k, lbl]) =>
              `<button type="button" class="pdw-chip ${ui.curveToggles[k] ? 'active' : ''}" data-ctog="${k}">${lbl}</button>`
            ).join('')}
            <button type="button" class="pdw-chip" id="pdw-exp-hq">Export .SVG</button>
          </div>
        </div>
        <div class="pdw-svg-wrap">${chartSvg}</div>
        <div class="pdw-readout" id="pdw-hq-readout">
          <span><strong>Q=${fmtUnit(toSI.m3hToM3s(op.qOpTotalM3h), 'flow', u)}</strong> · H=${fmtUnit(op.hOpM, 'head', u)} · η=${regime.effEffectivePct.toFixed(1)}% · P=${fmtUnit(regime.governingPowerW, 'power', u)} · NPSHa=${fmtUnit(npshaVal, 'head', u)} · Margin=${npshM >= 0 ? '+' : ''}${fmtUnit(npshM, 'head', u)}</span>
          <span style="color:#a1a1aa">Hover to inspect · Click to set Q</span>
        </div>
        <div class="pdw-quick-bar">
          <label>Speed RPM <input type="number" id="pdw-q-rpm" min="900" max="4200" step="50" value="${input.speedRpm}"/></label>
          <label>Impeller D₂ (mm) <input type="number" id="pdw-q-d2" min="140" max="210" step="2" value="${Math.round(input.impellerDiaM * 1000)}"/></label>
          <label>Valve % <input type="number" id="pdw-q-cv" min="10" max="100" step="5" value="${pipingInput.controlValveOpenPct}"/></label>
        </div>
      </div>

      <div class="pdw-card">
        <div class="pdw-card-head">
          <span class="pdw-eyebrow">Interactive 12-KPI Gate Scorecard (Click Gate to Highlight P&amp;ID)</span>
          <span class="pdw-sync-pill">${mech.summary.passCount}/${mech.summary.totalActive} PASS${mech.summary.failCount ? ` · ${mech.summary.failCount} FAIL` : ''}</span>
        </div>
        <div class="pdw-gate-grid">${gateCards}</div>
        ${diagHtml}
      </div>
    </div>`;

    // Bind events
    containerEl.querySelector('#pdw-back-3d')?.addEventListener('click', onBackTo3D);
    containerEl.querySelector('#pdw-popout')?.addEventListener('click', onPopOut);
    containerEl.querySelector('#pdw-exp-pid')?.addEventListener('click', () => downloadSvg(containerEl.querySelector('#pdw-pid-svg'), 'Pump_Loop_PID.svg'));
    containerEl.querySelector('#pdw-exp-hq')?.addEventListener('click', () => downloadSvg(containerEl.querySelector('#pdw-hq-svg'), 'Pump_HQ_Curve.svg'));

    containerEl.querySelectorAll('.pdw-node').forEach((n) => {
      n.addEventListener('click', () => {
        ui.selectedNode = ui.selectedNode === n.dataset.node ? null : n.dataset.node;
        renderPumpView(ui.lastState);
      });
      n.addEventListener('mousemove', (e) => showTip(n.dataset.tipT, n.dataset.tipB, e));
      n.addEventListener('mouseleave', hideTip);
    });

    containerEl.querySelector('#ed-close')?.addEventListener('click', () => { ui.selectedNode = null; renderPumpView(ui.lastState); });
    containerEl.querySelector('#ed-wiz')?.addEventListener('click', () => onOpenWizard('pump'));
    containerEl.querySelector('#ed-p-src')?.addEventListener('change', (e) => onPipingMutate({ sourcePressBarAbs: Math.max(0.2, Number(e.target.value) || 1.5) }));
    containerEl.querySelector('#ed-z-s')?.addEventListener('change', (e) => onPipingMutate({ suctionStaticHeadM: Number(e.target.value) || 0 }));
    containerEl.querySelector('#ed-l-s')?.addEventListener('change', (e) => onPipingMutate({ suctionLengthM: Math.max(0, Number(e.target.value) || 0) }));
    containerEl.querySelector('#ed-mat')?.addEventListener('change', (e) => onPipingMutate({ pipeMaterial: e.target.value }));
    containerEl.querySelector('#ed-strainer')?.addEventListener('click', () => onPipingMutate({ hasSuctionStrainer: !pipingInput.hasSuctionStrainer }));
    containerEl.querySelector('#ed-staging')?.addEventListener('change', (e) => onPipingMutate({ stagingMode: e.target.value }));
    containerEl.querySelector('#ed-rpm')?.addEventListener('change', (e) => onPumpMutate({ speedRpm: Math.max(600, Math.min(6000, Number(e.target.value) || 3500)) }));
    containerEl.querySelector('#ed-d2')?.addEventListener('change', (e) => onPumpMutate({ impellerDiaM: Math.max(0.14, Math.min(0.21, (Number(e.target.value) || 200) / 1000)) }));
    containerEl.querySelector('#ed-ctrl')?.addEventListener('change', (e) => onPipingMutate({ controlMode: e.target.value }));
    containerEl.querySelector('#ed-cv')?.addEventListener('change', (e) => onPipingMutate({ controlValveOpenPct: Math.max(10, Math.min(100, Number(e.target.value) || 100)), controlMode: 'throttle_valve' }));
    containerEl.querySelector('#ed-p-dest')?.addEventListener('change', (e) => onPipingMutate({ destPressBarAbs: Math.max(0.5, Number(e.target.value) || 1.5) }));
    containerEl.querySelector('#ed-z-d')?.addEventListener('change', (e) => onPipingMutate({ dischargeStaticElevM: Number(e.target.value) || 0 }));
    containerEl.querySelector('#ed-l-d')?.addEventListener('change', (e) => onPipingMutate({ dischargeLengthM: Math.max(0, Number(e.target.value) || 0) }));

    containerEl.querySelectorAll('[data-ctog]').forEach((b) => {
      b.addEventListener('click', () => {
        ui.curveToggles[b.dataset.ctog] = !ui.curveToggles[b.dataset.ctog];
        renderPumpView(ui.lastState);
      });
    });

    containerEl.querySelector('#pdw-q-rpm')?.addEventListener('change', (e) => onPumpMutate({ speedRpm: Math.max(600, Math.min(6000, Number(e.target.value) || 3500)) }));
    containerEl.querySelector('#pdw-q-d2')?.addEventListener('change', (e) => onPumpMutate({ impellerDiaM: Math.max(0.14, Math.min(0.21, (Number(e.target.value) || 200) / 1000)) }));
    containerEl.querySelector('#pdw-q-cv')?.addEventListener('change', (e) => onPipingMutate({ controlValveOpenPct: Math.max(10, Math.min(100, Number(e.target.value) || 100)), controlMode: 'throttle_valve' }));

    containerEl.querySelectorAll('[data-gate]').forEach((b) => {
      b.addEventListener('click', () => {
        ui.selectedGateId = ui.selectedGateId === b.dataset.gate ? null : b.dataset.gate;
        renderPumpView(ui.lastState);
      });
    });
    containerEl.querySelector('#pdw-gate-fix')?.addEventListener('click', () => onOpenWizard('pump'));

    // Interactive H-Q Crosshair + Click-to-Set Flow Q
    const hqSvg = containerEl.querySelector('#pdw-hq-svg');
    const readout = containerEl.querySelector('#pdw-hq-readout');
    if (hqSvg) {
      const qFromEvt = (evt) => {
        const rect = hqSvg.getBoundingClientRect();
        const xSvg = ((evt.clientX - rect.left) / Math.max(1, rect.width)) * W;
        const frac = Math.max(0.05, Math.min(1.0, (xSvg - padL) / pw));
        return frac * qMax;
      };
      hqSvg.addEventListener('pointermove', (evt) => {
        const q = qFromEvt(evt);
        const cx = sx(q);
        const nearest = curves.reduce((best, c) => (Math.abs(c.qM3h - q) < Math.abs(best.qM3h - q) ? c : best), curves[0]);
        const chX = hqSvg.querySelector('#pdw-ch-x');
        const chDot = hqSvg.querySelector('#pdw-ch-dot');
        if (chX) { chX.setAttribute('x1', cx.toFixed(1)); chX.setAttribute('x2', cx.toFixed(1)); chX.setAttribute('opacity', '0.7'); }
        if (chDot && nearest) { chDot.setAttribute('cx', sx(nearest.qM3h).toFixed(1)); chDot.setAttribute('cy', syH(nearest.hDeratedM).toFixed(1)); chDot.setAttribute('opacity', '1'); }
        if (readout && nearest) {
          const mg = npshaVal - nearest.npshrM;
          readout.innerHTML = `<span><strong>Q=${fmtUnit(toSI.m3hToM3s(nearest.qM3h), 'flow', u)}</strong> · H_pump=${fmtUnit(nearest.hDeratedM, 'head', u)} · H_sys=${fmtUnit(nearest.hSysM, 'head', u)} · NPSHr=${fmtUnit(nearest.npshrM, 'head', u)} · Margin=${mg >= 0 ? '+' : ''}${fmtUnit(mg, 'head', u)}</span><span style="color:#a1a1aa">Click to set rated Q</span>`;
        }
      });
      hqSvg.addEventListener('pointerleave', () => {
        const chX = hqSvg.querySelector('#pdw-ch-x');
        const chDot = hqSvg.querySelector('#pdw-ch-dot');
        if (chX) chX.setAttribute('opacity', '0');
        if (chDot) chDot.setAttribute('opacity', '0');
      });
      hqSvg.addEventListener('click', (evt) => {
        const q = qFromEvt(evt);
        onPumpMutate({ flowRatedM3S: toSI.m3hToM3s(Math.max(4, Math.min(qMax, q))) });
      });
    }
  }

  function renderReactorView(state) {
    const { design, hm, spec } = state;
    if (!design || !hm) return;
    const kpiTiles = buildReactorKpiTiles(design, hm, spec);
    const fillPct = Math.max(0, Math.min(135, (design.inputs.batchL / Math.max(1, spec?.nominal_capacity_l || 1)) * 100));
    const liqH = Math.max(6, Math.min(92, (fillPct / 100) * 86));
    const col = `#${(design.recipe.liquidColorHex || 0x06b6d4).toString(16).padStart(6, '0')}`;
    const isReflux = design.fogler.id === 'reflux_batch';
    const isAlarm = design.safety.runawayRisk === 'CRITICAL' || design.balance.tempPinch || hm.boilingRisk;
    const dutyKw = design.balance.jacketDutyKw;

    const pidSvg = `
      <svg id="pdw-rxr-pid-svg" viewBox="0 0 780 235" role="img" aria-label="Interactive Reactor Process P and ID">
        <defs><pattern id="pdwRGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="#ececef" stroke-width="0.8"/></pattern></defs>
        <rect width="780" height="235" fill="url(#pdwRGrid)"/>

        <!-- Feed Line & FCV-201 -->
        <line x1="36" y1="86" x2="318" y2="86" stroke="${isAlarm ? '#dc2626' : '#0891b2'}" stroke-width="3.2" class="pid-flow-line${isAlarm ? ' alarm' : ''}"/>
        <g class="pdw-node ${ui.selectedNode === 'FCV-201' ? 'selected' : ''}" data-node="FCV-201" data-tip-t="FCV-201 Feed / Dosing" data-tip-b="Batch=${design.inputs.batchL}L · X=${design.inputs.convPct}% · ${design.fogler.name} · Click to edit">
          <polygon class="pdw-node-ring" points="148,74 166,86 148,98" fill="#c6f432" stroke="#18181b" stroke-width="1.8"/>
          <polygon class="pdw-node-ring" points="184,74 166,86 184,98" fill="#c6f432" stroke="#18181b" stroke-width="1.8"/>
          <text x="166" y="64" text-anchor="middle" font-size="10" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">FCV-201 (${design.fogler.shortName})</text>
          <text x="166" y="114" text-anchor="middle" font-size="9.5" fill="#52525b" font-family="JetBrains Mono, monospace">${design.inputs.batchL.toLocaleString()} L · X=${design.inputs.convPct}%</text>
        </g>

        <!-- R-101 Glass-Lined Vessel -->
        <g class="pdw-node ${ui.selectedNode === 'R-101' ? 'selected' : ''}" data-node="R-101" data-tip-t="R-101 ${spec?.display_name || 'OPX Vessel'}" data-tip-b="RPM=${design.inputs.rpm} · Fill=${fillPct.toFixed(0)}% · Re=${Math.round(hm.reImpeller).toLocaleString()} · Click to edit">
          <rect class="pdw-node-ring" x="318" y="48" width="136" height="136" rx="22" fill="#fff" stroke="${isAlarm ? '#dc2626' : '#18181b'}" stroke-width="2.4"/>
          <rect x="324" y="${(176 - liqH).toFixed(1)}" width="124" height="${liqH.toFixed(1)}" rx="12" fill="${col}" opacity="0.42"/>
          <!-- Jacket outline -->
          <path d="M312,92 L312,162 A24,24 0 0,0 336,188 L436,188 A24,24 0 0,0 460,162 L460,92" fill="none" stroke="${dutyKw < 0 ? '#0284c7' : '#d97706'}" stroke-width="4" opacity="0.7"/>
          <!-- Agitator M-101 -->
          <line x1="386" y1="26" x2="386" y2="154" stroke="#18181b" stroke-width="3"/>
          <line x1="358" y1="150" x2="414" y2="150" stroke="#18181b" stroke-width="4.5" stroke-linecap="round"/>
          <circle cx="386" cy="24" r="14" fill="#18181b"/>
          <text x="386" y="28" text-anchor="middle" font-size="9" font-weight="700" fill="#c6f432" font-family="JetBrains Mono, monospace">M</text>
          <text x="386" y="216" text-anchor="middle" font-size="11" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">R-101 · ${fillPct.toFixed(0)}% FILL (${design.inputs.rpm} RPM)</text>
        </g>

        <!-- Instrument Bubbles TI-201 & PI-201 -->
        <circle cx="282" cy="148" r="18" fill="#fff" stroke="#18181b" stroke-width="1.6"/>
        <line x1="300" y1="148" x2="318" y2="148" stroke="#71717a" stroke-width="1.3"/>
        <text x="282" y="146" text-anchor="middle" font-size="8.5" font-weight="700" font-family="JetBrains Mono, monospace">TI-201</text>
        <text x="282" y="156" text-anchor="middle" font-size="8" fill="#52525b" font-family="JetBrains Mono, monospace">${design.inputs.reactorTempC}°C</text>

        <circle cx="330" cy="26" r="17" fill="#fff" stroke="${hm.boilingRisk ? '#dc2626' : '#18181b'}" stroke-width="1.6"/>
        <line x1="330" y1="43" x2="330" y2="52" stroke="#71717a" stroke-width="1.3"/>
        <text x="330" y="24" text-anchor="middle" font-size="8.2" font-weight="700" font-family="JetBrains Mono, monospace">PI-201</text>
        <text x="330" y="34" text-anchor="middle" font-size="7.8" fill="#52525b" font-family="JetBrains Mono, monospace">${design.inputs.pressBarAbs}b</text>

        <!-- E-201 Overhead Reflux Condenser -->
        <path d="M432,52 L432,34 L548,34" fill="none" stroke="${isReflux ? '#15803d' : '#a1a1aa'}" stroke-width="2.2" stroke-dasharray="4,3"/>
        <g class="pdw-node ${ui.selectedNode === 'E-201' ? 'selected' : ''}" data-node="E-201" data-tip-t="E-201 Overhead Condenser" data-tip-b="${isReflux ? 'ACTIVE — absorbs 35% of exotherm' : 'STANDBY — click to toggle Reflux Batch'}">
          <rect class="pdw-node-ring" x="548" y="16" width="118" height="36" rx="10" fill="${isReflux ? '#dcfce7' : '#f4f4f5'}" stroke="${isReflux ? '#15803d' : '#a1a1aa'}" stroke-width="1.8"/>
          <text x="607" y="32" text-anchor="middle" font-size="9.5" font-weight="700" fill="${isReflux ? '#166534' : '#52525b'}" font-family="JetBrains Mono, monospace">E-201 CONDENSER</text>
          <text x="607" y="45" text-anchor="middle" font-size="8.5" fill="${isReflux ? '#15803d' : '#71717a'}" font-family="JetBrains Mono, monospace">${isReflux ? 'ACTIVE (35% LOAD)' : 'CLICK TO ENABLE'}</text>
        </g>

        <!-- TCV-202 Jacket Utility Loop -->
        <path d="M460,118 L576,118 L576,158 L460,158" fill="none" stroke="${dutyKw < 0 ? '#0284c7' : '#d97706'}" stroke-width="2.8" class="pid-flow-line"/>
        <g class="pdw-node ${ui.selectedNode === 'TCV-202' ? 'selected' : ''}" data-node="TCV-202" data-tip-t="TCV-202 Jacket Utility" data-tip-b="Tj=${design.inputs.jacketTempC}°C · Q=${dutyKw.toFixed(1)} kW · Click to edit Tj">
          <rect class="pdw-node-ring" x="576" y="106" width="166" height="62" rx="10" fill="#fff" stroke="${dutyKw < 0 ? '#0284c7' : '#d97706'}" stroke-width="2"/>
          <text x="659" y="128" text-anchor="middle" font-size="10" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">TCV-202 JACKET LOOP</text>
          <text x="659" y="145" text-anchor="middle" font-size="12" font-weight="700" fill="${dutyKw < 0 ? '#0284c7' : '#b45309'}" font-family="JetBrains Mono, monospace">${dutyKw >= 0 ? '+' : ''}${dutyKw.toFixed(1)} kW</text>
          <text x="659" y="160" text-anchor="middle" font-size="9.5" fill="#52525b" font-family="JetBrains Mono, monospace">Tj = ${design.inputs.jacketTempC} °C · ΔT=${design.balance.dTDrive.toFixed(0)} K</text>
        </g>
      </svg>`;

    let edHtml = '';
    if (ui.selectedNode === 'FCV-201') {
      edHtml = `<div class="pdw-ed-title">Edit FCV-201 Feed / Mode</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">Batch (L)<input type="number" id="red-batch" step="50" min="10" max="40000" value="${design.inputs.batchL}"/></label>
        <label class="pdw-ed-field">Conv (%)<input type="number" id="red-conv" step="1" min="1" max="99.9" value="${design.inputs.convPct}"/></label>
        <label class="pdw-ed-field">Mode<select id="red-fog">${Object.values(FOGLER_CONFIGURATIONS).map((f) => `<option value="${f.id}" ${design.fogler.id === f.id ? 'selected' : ''}>${esc(f.shortName)}</option>`).join('')}</select></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'R-101') {
      edHtml = `<div class="pdw-ed-title">Edit R-101 Agitator & Wizard</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">RPM<input type="number" id="red-rpm" step="5" min="20" max="240" value="${design.inputs.rpm}"/></label>
        <button type="button" class="pdw-btn primary" id="red-wiz">Open Reaction Wizard</button>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'TCV-202') {
      edHtml = `<div class="pdw-ed-title">Edit TCV-202 Jacket Utility</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">Tj (°C)<input type="number" id="red-tj" step="2" min="-40" max="260" value="${design.inputs.jacketTempC}"/></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'E-201') {
      edHtml = `<div class="pdw-ed-title">E-201 Reflux Condenser</div><div class="pdw-ed-fields">
        <button type="button" class="pdw-btn primary" id="red-toggle-reflux">${isReflux ? 'Switch to Batch' : 'Enable Reflux Batch'}</button>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    }

    // Thermal Envelope Chart (780 x 285): Q_cap(Tj) vs Q_req OR U_calc & P/V vs RPM
    const W = 780, H = 285, padL = 62, padR = 54, padT = 20, padB = 38;
    const pw = W - padL - padR, ph = H - padT - padB;
    const tRxn = design.inputs.reactorTempC;
    const tMin = -20, tMax = Math.max(180, tRxn + 60, design.inputs.jacketTempC + 20);
    const qReqAbs = Math.max(10, Math.abs(dutyKw));
    const qCapMax = Math.max(qReqAbs * 1.6, (hm.uCalcWM2K * Number(spec?.heating_area_m2 || 2) * Math.max(40, Math.abs(tRxn - design.inputs.jacketTempC)) * 1.2) / 1000);
    const sxT = (t) => padL + ((t - tMin) / (tMax - tMin)) * pw;
    const syQ = (q) => padT + (1 - Math.max(0, Math.min(qCapMax, q)) / qCapMax) * ph;

    let envSvg;
    if (ui.rxrChartMode === 'duty_tj') {
      const capPts = [];
      for (let i = 0; i <= 40; i++) {
        const tj = tMin + (i / 40) * (tMax - tMin);
        const qKw = (hm.uCalcWM2K * Number(spec?.heating_area_m2 || 1) * Math.abs(tRxn - tj)) / 1000;
        capPts.push(`${sxT(tj).toFixed(1)},${syQ(qKw).toFixed(1)}`);
      }
      const xPinch0 = sxT(tRxn - 5), xPinch1 = sxT(tRxn + 5);
      const xTj = sxT(design.inputs.jacketTempC);
      const yReq = syQ(qReqAbs);
      envSvg = `<svg id="pdw-rxr-env-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        <rect x="${xPinch0.toFixed(1)}" y="${padT}" width="${Math.max(4, xPinch1 - xPinch0).toFixed(1)}" height="${ph}" fill="rgba(220,38,38,0.14)"/>
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
        <line x1="${padL}" y1="${yReq.toFixed(1)}" x2="${W - padR}" y2="${yReq.toFixed(1)}" stroke="#dc2626" stroke-width="2" stroke-dasharray="6,3"/>
        <polyline fill="none" stroke="#18181b" stroke-width="2.6" points="${capPts.join(' ')}"/>
        <circle cx="${xTj.toFixed(1)}" cy="${yReq.toFixed(1)}" r="6.5" fill="#c6f432" stroke="#18181b" stroke-width="2.2"/>
        <text x="${(xTj + 10).toFixed(1)}" y="${Math.max(padT + 14, yReq - 8).toFixed(1)}" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">Tj=${design.inputs.jacketTempC}°C</text>
        <text x="${padL + 8}" y="${(yReq - 6).toFixed(1)}" font-size="9.5" font-weight="700" fill="#dc2626" font-family="JetBrains Mono, monospace">Q_req = ${qReqAbs.toFixed(1)} kW</text>
        <text x="${((xPinch0 + xPinch1) / 2).toFixed(1)}" y="${padT + 13}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#dc2626" font-family="JetBrains Mono, monospace">5K PINCH</text>
        <text x="${(padL + W - padR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" font-weight="600" font-family="JetBrains Mono, monospace">Jacket Utility Temp Tj (°C) — click chart to set Tj</text>
        <text x="16" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 16 ${(padT + H - padB) / 2})" font-size="10.5" font-weight="600" font-family="JetBrains Mono, monospace">Thermal Duty (kW)</text>
      </svg>`;
    } else {
      const rMin = 20, rMax = 240;
      const sxR = (r) => padL + ((r - rMin) / (rMax - rMin)) * pw;
      const uPts = [], pvPts = [];
      let uPeak = 600, pvPeak = 5;
      const sample = [];
      for (let i = 0; i <= 22; i++) {
        const rpm = rMin + (i / 22) * (rMax - rMin);
        const f = rpm / Math.max(20, design.inputs.rpm);
        const uEst = hm.uCalcWM2K * Math.pow(f, 0.45);
        const pvEst = hm.powerPerVolKwM3 * Math.pow(f, 3);
        uPeak = Math.max(uPeak, uEst * 1.15);
        pvPeak = Math.max(pvPeak, pvEst * 1.15);
        sample.push({ rpm, uEst, pvEst });
      }
      for (const s of sample) {
        uPts.push(`${sxR(s.rpm).toFixed(1)},${(padT + (1 - s.uEst / uPeak) * ph).toFixed(1)}`);
        pvPts.push(`${sxR(s.rpm).toFixed(1)},${(padT + (1 - s.pvEst / pvPeak) * ph).toFixed(1)}`);
      }
      envSvg = `<svg id="pdw-rxr-env-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
        <polyline fill="none" stroke="#18181b" stroke-width="2.6" points="${uPts.join(' ')}"/>
        <polyline fill="none" stroke="#0891b2" stroke-width="2.2" stroke-dasharray="5,3" points="${pvPts.join(' ')}"/>
        <circle cx="${sxR(design.inputs.rpm).toFixed(1)}" cy="${(padT + (1 - hm.uCalcWM2K / uPeak) * ph).toFixed(1)}" r="6.5" fill="#c6f432" stroke="#18181b" stroke-width="2.2"/>
        <text x="${(padL + W - padR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" font-weight="600" font-family="JetBrains Mono, monospace">Agitator Speed (RPM) — click chart to set RPM</text>
        <text x="16" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 16 ${(padT + H - padB) / 2})" font-size="10.5" font-weight="600" font-family="JetBrains Mono, monospace">U_calc (W/m²K)</text>
        <text x="${padL + 10}" y="${padT + 14}" font-size="9.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">U_calc = ${Math.round(hm.uCalcWM2K)} W/m²K (solid) · P/V = ${hm.powerPerVolKwM3.toFixed(2)} kW/m³ (dashed)</text>
      </svg>`;
    }

    containerEl.innerHTML = `<div class="pdw">
      <div class="pdw-topbar">
        <div class="pdw-title-wrap">
          <h2>Interactive Reactor Process Diagrams &amp; KPIs</h2>
          <p>${esc(design.recipe.name)} · ${esc(design.fogler.name)} · ${esc(design.thermo.packageName)}</p>
        </div>
        <div class="pdw-actions">
          <span class="pdw-sync-pill"><span class="sdot"></span>${isStandalone ? 'LIVE SYNC TAB' : 'SYNCED TO 3D'}</span>
          ${isStandalone ? '' : `<button type="button" class="pdw-btn" id="pdw-back-3d">← 3D View</button>`}
          ${isStandalone ? '' : `<button type="button" class="pdw-btn primary" id="pdw-popout">Pop Out Tab ↗</button>`}
        </div>
      </div>

      ${renderKpiStrip(kpiTiles)}

      <div class="pdw-card" id="pdw-sec-pid">
        <div class="pdw-card-head">
          <span class="pdw-eyebrow">ISA-5.1 Reactor P&amp;ID (Click FCV-201, R-101, E-201, or TCV-202)</span>
          <button type="button" class="pdw-chip" id="pdw-exp-rpid">Export .SVG</button>
        </div>
        <div class="pdw-svg-wrap">${pidSvg}</div>
        <div class="pdw-editor ${ui.selectedNode ? 'open' : ''}">${edHtml}</div>
      </div>

      <div class="pdw-card" id="pdw-sec-curve">
        <div class="pdw-card-head">
          <span class="pdw-eyebrow">Thermal Envelope &amp; Mixing Performance</span>
          <div class="pdw-chip-row">
            <button type="button" class="pdw-chip ${ui.rxrChartMode === 'duty_tj' ? 'active' : ''}" data-rmode="duty_tj">Q_jacket vs Tj</button>
            <button type="button" class="pdw-chip ${ui.rxrChartMode === 'u_rpm' ? 'active' : ''}" data-rmode="u_rpm">U_calc &amp; P/V vs RPM</button>
            <button type="button" class="pdw-chip" id="pdw-exp-renv">Export .SVG</button>
          </div>
        </div>
        <div class="pdw-svg-wrap">${envSvg}</div>
        <div class="pdw-ladder">
          <div class="pdw-rung"><span>Jacket Utility Tj</span><strong>${design.inputs.jacketTempC} °C</strong></div>
          <div class="pdw-rung"><span>Feed Temp T₀</span><strong>${design.inputs.feedTempC} °C</strong></div>
          <div class="pdw-rung ok"><span>Reactor T_rxn</span><strong>${design.inputs.reactorTempC} °C</strong></div>
          <div class="pdw-rung ${hm.boilingRisk ? 'danger' : 'warn'}"><span>Bubble Pt T_bub</span><strong>${design.safety.tBubbleC !== null ? design.safety.tBubbleC.toFixed(1) + ' °C' : 'N/A'}</strong></div>
          <div class="pdw-rung ${design.safety.runawayRisk === 'CRITICAL' ? 'danger' : (design.safety.runawayRisk === 'HIGH' ? 'warn' : 'ok')}"><span>Adiabatic MTSR</span><strong>${design.safety.mtsrC.toFixed(0)} °C (${design.safety.runawayRisk})</strong></div>
        </div>
      </div>
    </div>`;

    containerEl.querySelector('#pdw-back-3d')?.addEventListener('click', onBackTo3D);
    containerEl.querySelector('#pdw-popout')?.addEventListener('click', onPopOut);
    containerEl.querySelector('#pdw-exp-rpid')?.addEventListener('click', () => downloadSvg(containerEl.querySelector('#pdw-rxr-pid-svg'), 'Reactor_PID.svg'));
    containerEl.querySelector('#pdw-exp-renv')?.addEventListener('click', () => downloadSvg(containerEl.querySelector('#pdw-rxr-env-svg'), 'Reactor_Thermal_Envelope.svg'));

    containerEl.querySelectorAll('.pdw-node').forEach((n) => {
      n.addEventListener('click', () => { ui.selectedNode = ui.selectedNode === n.dataset.node ? null : n.dataset.node; renderReactorView(ui.lastState); });
      n.addEventListener('mousemove', (e) => showTip(n.dataset.tipT, n.dataset.tipB, e));
      n.addEventListener('mouseleave', hideTip);
    });
    containerEl.querySelector('#ed-close')?.addEventListener('click', () => { ui.selectedNode = null; renderReactorView(ui.lastState); });
    containerEl.querySelector('#red-batch')?.addEventListener('change', (e) => onReactorMutate({ batchL: Math.max(10, Number(e.target.value) || 1000) }));
    containerEl.querySelector('#red-conv')?.addEventListener('change', (e) => onReactorMutate({ convPct: Math.max(1, Math.min(99.9, Number(e.target.value) || 90)) }));
    containerEl.querySelector('#red-fog')?.addEventListener('change', (e) => onReactorMutate({ foglerConfig: e.target.value }));
    containerEl.querySelector('#red-rpm')?.addEventListener('change', (e) => onReactorMutate({ rpm: Math.max(20, Math.min(240, Number(e.target.value) || 100)) }));
    containerEl.querySelector('#red-tj')?.addEventListener('change', (e) => onReactorMutate({ tjC: Number(e.target.value) || 15 }));
    containerEl.querySelector('#red-wiz')?.addEventListener('click', () => onOpenWizard('reactor'));
    containerEl.querySelector('#red-toggle-reflux')?.addEventListener('click', () => onReactorMutate({ foglerConfig: isReflux ? 'batch' : 'reflux_batch' }));

    containerEl.querySelectorAll('[data-rmode]').forEach((b) => {
      b.addEventListener('click', () => { ui.rxrChartMode = b.dataset.rmode; renderReactorView(ui.lastState); });
    });

    const envEl = containerEl.querySelector('#pdw-rxr-env-svg');
    if (envEl) {
      envEl.addEventListener('click', (evt) => {
        const rect = envEl.getBoundingClientRect();
        const xSvg = ((evt.clientX - rect.left) / Math.max(1, rect.width)) * W;
        const frac = Math.max(0, Math.min(1, (xSvg - padL) / pw));
        if (ui.rxrChartMode === 'duty_tj') {
          onReactorMutate({ tjC: Math.round(tMin + frac * (tMax - tMin)) });
        } else {
          onReactorMutate({ rpm: Math.round((20 + frac * 220) / 5) * 5 });
        }
      });
    }
  }

  return {
    render(nextState) {
      if (!containerEl || !nextState) return;
      ui.mode = nextState.mode || 'pump';
      ui.lastState = nextState;
      if (ui.mode === 'pump') renderPumpView(nextState);
      else renderReactorView(nextState);
    },
    scrollToSection(sec) {
      const id = sec === 'curve' ? 'pdw-sec-curve' : 'pdw-sec-pid';
      containerEl?.querySelector(`#${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  };
}
