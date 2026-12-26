/**
 * Interactive Process Engineering Diagrams & Stressed KPIs Workbench.
 * Zero-dependency ES module styled in pure monochrome minimalism (#fafafa / #fff / #18181b / #141414).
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
import { renderPidSymbol, pidSvgStyleBlock } from './pidSymbols.js';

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
    .pdw-btn.primary { background: #18181b; border-color: #18181b; color: #ffffff; }
    .pdw-btn.active { background: #18181b; border-color: #18181b; color: #fff; }
    .pdw-sync-pill {
      display: inline-flex; align-items: center; gap: 5px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px; font-weight: 600;
      padding: 4px 8px; border-radius: 9999px;
      background: #f4f4f5; color: #18181b; border: 1px solid #e5e7eb;
    }
    .pdw-sync-pill .sdot { width: 6px; height: 6px; border-radius: 50%; background: #15803d; }

    /* Dark Stressed KPI Command Strip */
    .pdw-kpi-strip {
      display: grid; grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 8px; background: #141414; padding: 12px;
      border-radius: 12px; border: 1px solid #27272a;
    }
    .pdw-ktile {
      background: #1c1c1f; border: 1px solid #2a2a2e;
      border-radius: 9px; padding: 10px 11px;
      display: flex; flex-direction: column; gap: 3px;
      min-width: 0;
    }
    .pdw-ktile.warn { border-color: #4a3a1c; background: #211d16; }
    .pdw-ktile.fail { border-color: #522525; background: #241717; }
    .pdw-kl {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 8.8px; font-weight: 600; text-transform: uppercase;
      letter-spacing: 0.05em; color: #a1a1aa;
      display: flex; justify-content: space-between; align-items: center; gap: 4px;
    }
    .pdw-kb {
      font-size: 8px; padding: 1.5px 5px; border-radius: 5px; font-weight: 700;
      white-space: nowrap; flex-shrink: 0;
      background: #27272a; color: #e4e4e7; border: 1px solid #3f3f46;
    }
    .pdw-ktile.warn .pdw-kb { background: rgba(245, 158, 11, 0.16); color: #fcd34d; border-color: rgba(245, 158, 11, 0.35); }
    .pdw-ktile.fail .pdw-kb { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border-color: rgba(239, 68, 68, 0.35); }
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
      height: 2.5px; border-radius: 9999px; background: #2e2e32; margin-top: 3px; overflow: hidden;
    }
    .pdw-kbar > i {
      display: block; height: 100%; background: #e4e4e7; border-radius: 9999px;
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
      letter-spacing: 0.08em; color: #52525b;
    }
    .pdw-chip-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .pdw-chip {
      border: 1px solid #e5e7eb; background: #fafafa; color: #52525b;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9.5px; font-weight: 600;
      padding: 3px 8px; border-radius: 6px; cursor: pointer;
    }
    .pdw-chip:hover { border-color: #18181b; color: #18181b; }
    .pdw-chip.active { background: #18181b; border-color: #18181b; color: #ffffff; }

    .pdw-svg-wrap {
      position: relative; width: 100%; background: #fafafa;
      border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;
    }
    .pdw-svg-wrap svg { display: block; width: 100%; height: auto; max-height: 325px; margin: 0 auto; }
    .pdw-node { cursor: pointer; }
    .pdw-node:hover .pdw-node-ring { stroke-width: 2.8px !important; }
    .pdw-node.selected .pdw-node-ring { stroke: #18181b !important; stroke-width: 3.1px !important; }
    .pdw-node.gate-hl .pdw-node-ring { stroke: #dc2626 !important; stroke-width: 3.1px !important; }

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
      font-size: 10.5px; font-weight: 700; color: #ffffff;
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
    .pdw-ed-field input:focus, .pdw-ed-field select:focus { border-color: #ffffff; }

    /* Live Crosshair Readout */
    .pdw-readout {
      margin-top: 8px; padding: 7px 11px; border-radius: 8px;
      background: #141414; color: #e4e4e7;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10.5px; display: flex; align-items: center; justify-content: space-between;
      gap: 10px; flex-wrap: wrap;
    }
    .pdw-readout strong { color: #ffffff; }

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
    .pdw-tip b { display: block; color: #ffffff; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; margin-bottom: 2px; }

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
const pipIsThrottle = (pi) => pi?.controlMode === 'throttle_valve';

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
  const hasA = Number(hm.vesselAreaM2 || spec?.heating_area_m2 || 1);
  const areaPct = (reqA / Math.max(0.01, hasA)) * 100;
  const fillPct = (design.inputs.batchL / Math.max(1, spec?.nominal_capacity_l || 1)) * 100;
  const kin = design.kinetics;
  const xFinPct = kin ? kin.xFinal * 100 : design.inputs.convPct;
  const xEqPct = kin ? kin.xEqT * 100 : 99.9;
  const convSt = kin?.exceedsEquilibrium ? 'fail' : (xFinPct + 3 < design.inputs.convPct ? 'warn' : 'ok');
  const dutySt = design.balance.tempPinch ? 'fail' : (areaPct > 100 ? 'warn' : 'ok');
  const areaSt = areaPct > 100 ? 'fail' : (areaPct > 85 ? 'warn' : 'ok');
  const fillSt = fillPct > 100 ? 'fail' : ((fillPct > 85 || fillPct < 15) ? 'warn' : 'ok');
  const risk = design.safety.runawayRisk;
  const riskSt = risk === 'CRITICAL' ? 'fail' : (risk === 'HIGH' || risk === 'MODERATE' ? 'warn' : 'ok');
  const boilSt = hm.boilingRisk ? 'fail' : 'ok';
  const dHT = kin?.thermo?.deltaHTKjMol ?? design.stoich.thermo?.deltaHrxnKjMol ?? null;
  const kEqStr = kin?.thermo ? (kin.thermo.kEqT > 1e5 ? '>10⁵' : (kin.thermo.kEqT < 1e-2 ? kin.thermo.kEqT.toExponential(1) : kin.thermo.kEqT.toFixed(2))) : '—';

  return [
    {
      label: design.fogler.id === 'cstr' ? 'CSTR Conv. X_ss' : 'Fogler Conv. X',
      badge: kin?.exceedsEquilibrium ? 'EQ LIM' : design.fogler.shortName.toUpperCase(),
      status: convSt,
      value: `${xFinPct.toFixed(1)}%`,
      sub: `Spec ${design.inputs.convPct}% · Xe ${xEqPct.toFixed(0)}% · Ea ${kin ? kin.eaKjMol.toFixed(0) : '—'}`,
      pct: Math.min(100, xFinPct),
    },
    {
      label: 'Jacket Duty',
      badge: design.balance.tempPinch ? 'PINCH' : (dutyKw < 0 ? 'COOL' : 'HEAT'),
      status: dutySt,
      value: `${dutyKw >= 0 ? '+' : ''}${dutyKw.toFixed(1)} kW`,
      sub: `${dHT !== null ? `ΔH(T) ${dHT.toFixed(1)}` : `ΔT ${design.balance.dTDrive.toFixed(0)} K`} · Tj=${design.inputs.jacketTempC}°C`,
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
      label: design.fogler.id === 'cstr' ? 'Fill & Space τ' : 'True Fill Level',
      badge: fillPct > 100 ? 'OVERFILL' : (fillPct > 85 ? 'HIGH' : 'OK'),
      status: fillSt,
      value: design.fogler.id === 'cstr' && kin ? `τ ${kin.tauHr.toFixed(2)} hr` : `${fillPct.toFixed(0)}%`,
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
      label: 'ChemSep Thermo',
      badge: hm.boilingRisk ? 'BOIL RISK' : design.thermo.packageShort.toUpperCase().slice(0, 8),
      status: boilSt,
      value: dHT !== null ? `${dHT.toFixed(1)} kJ/mol` : '—',
      sub: `Keq ${kEqStr} · ΔPboil ${hm.boilingMarginBar >= 0 ? '+' : ''}${hm.boilingMarginBar.toFixed(2)}b`,
      pct: hm.boilingRisk ? 95 : 42,
    },
  ];
}

export function renderReactorMiniPreview(svgEl, design, hm, spec) {
  if (!svgEl || !design) return;
  const fillPct = Math.max(0, Math.min(100, (design.inputs.batchL / Math.max(1, spec?.nominal_capacity_l || 1)) * 100));
  const liqH = Math.max(2, (fillPct / 100) * 38);
  const liqY = 58 - liqH;
  const col = `#${(design.recipe.liquidColorHex || 0x06b6d4).toString(16).padStart(6, '0')}`;
  const isReflux = design.fogler.id === 'reflux_batch';
  const dutyKw = design.balance.jacketDutyKw;
  const risk = design.safety.runawayRisk;
  const isAlarm = risk === 'CRITICAL' || design.balance.tempPinch || hm?.boilingRisk;
  const pipeCol = isAlarm ? '#dc2626' : '#0891b2';
  const vesselCol = isAlarm ? '#dc2626' : '#18181b';
  const jacketCol = dutyKw < 0 ? '#0284c7' : '#d97706';
  const refluxCol = isReflux ? '#15803d' : '#a1a1aa';

  svgEl.innerHTML = `
    ${pidSvgStyleBlock(1.25)}
    <defs>
      <clipPath id="mini-rxr-clip">
        <path d="M34 14Q34 4 48 4Q62 4 62 14V50Q62 60 48 60Q34 60 34 50Z" transform="translate(55,15) scale(1.4,0.75)"/>
      </clipPath>
    </defs>
    <rect x="0" y="0" width="264" height="78" rx="6" fill="#fafafa"/>
    <!-- Feed line -->
    <line x1="10" y1="30" x2="103" y2="30" stroke="${pipeCol}" stroke-width="1.8" class="pid-flow-line${isAlarm ? ' alarm' : ''}"/>
    ${renderPidSymbol('control-valve', { x: 34, y: 15, w: 42, h: 30, color: '#18181b', opaque: true })}
    <text x="55" y="12" text-anchor="middle" font-size="5.3" font-weight="700" fill="#18181b">FCV-201 · ${design.fogler.shortName}</text>
    <text x="55" y="49" text-anchor="middle" font-size="5.1" fill="#71717a">${design.inputs.batchL.toLocaleString()} L · X=${design.inputs.convPct}%</text>

    <!-- Vessel R-101 (PIP vertical-vessel + clipped liquid + agitator) -->
    ${renderPidSymbol('vertical-vessel', { x: 55, y: 15, w: 134.4, h: 48, color: vesselCol, opaque: true })}
    <rect x="102" y="${liqY.toFixed(1)}" width="40" height="${liqH.toFixed(1)}" fill="${col}" opacity="0.45" clip-path="url(#mini-rxr-clip)"/>
    <path d="M99.5,35 L99.5,52 Q99.5,62.5 122.2,62.5 Q145,62.5 145,52 L145,35" fill="none" stroke="${jacketCol}" stroke-width="1.9" opacity="0.8"/>
    ${renderPidSymbol('agitator', { x: 92.2, y: 5, w: 60, h: 40, color: '#18181b', opaque: true })}
    <text x="122" y="72" text-anchor="middle" font-size="5.9" font-weight="800" fill="#18181b">R-101 · ${fillPct.toFixed(0)}% · ${design.inputs.reactorTempC}°C</text>

    <!-- Overhead Condenser E-201 (PIP shell-and-tube-heat-exchanger) -->
    <path d="M135,19 L135,11 L191,11" fill="none" stroke="${refluxCol}" stroke-width="1.2" stroke-dasharray="2.5,2"/>
    ${renderPidSymbol('shell-and-tube-heat-exchanger', { x: 175, y: 6, w: 46, h: 28, color: refluxCol, opaque: true })}
    <text x="225" y="18" font-size="5.0" font-weight="700" fill="${refluxCol}">E-201</text>
    <text x="225" y="25" font-size="4.6" fill="${refluxCol}">${isReflux ? 'ON' : 'STBY'}</text>

    <!-- Jacket utility loop -->
    <path d="M145,42 L192,42 L192,55 L145,55" fill="none" stroke="${jacketCol}" stroke-width="1.6" class="pid-flow-line"/>
    <text x="198" y="42" font-size="5.5" font-weight="700" fill="${dutyKw < 0 ? '#0284c7' : '#b45309'}">${dutyKw >= 0 ? '+' : ''}${dutyKw.toFixed(0)} kW</text>
    <text x="198" y="51" font-size="5.1" fill="#52525b">Tj = ${design.inputs.jacketTempC} °C</text>
    <text x="198" y="60" font-size="5.0" fill="${hm?.boilingRisk ? '#dc2626' : '#15803d'}">MTSR ${design.safety.mtsrC.toFixed(0)}°C</text>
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
    rxrChartMode: 'auto', // 'auto' | 'x_time' | 'c_time' | 'x_vol' | 'duty_tj' | 'u_rpm'
    lastFoglerId: null,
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

    // Full PIP PIC001 / ISA-5.1 Interactive Plant Loop P&ID (780 x 245)
    const isPressFeed = Number(pipingInput.sourcePressBarAbs) > 1.5;
    const isPdPump = Boolean(hyd.vis?.pdPumpRecommended);
    const pumpColor = cavRisk ? '#dc2626' : '#18181b';
    const pumpSvg = isDual
      ? `<g class="pdw-node ${ui.selectedNode === 'P-101' ? 'selected' : ''} ${hlTag === 'P-101' ? 'gate-hl' : ''}" data-node="P-101" data-tip-t="${pumpTag}" data-tip-b="${STAGING_MODES[p.stagingMode] || p.stagingMode} · Click to cycle staging or open Wizard">
          ${renderPidSymbol('centrifugal-pump', { x: 343, y: 86.25, w: 84, h: 56, color: pumpColor, opaque: true, ringClass: true })}
          ${renderPidSymbol('centrifugal-pump', { x: 343, y: 142.25, w: 84, h: 56, color: pumpColor, opaque: true, ringClass: true })}
          <text x="385" y="213" text-anchor="middle" font-size="10.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pumpTag}</text>
          <text x="385" y="226" text-anchor="middle" font-size="9" fill="#71717a" font-family="JetBrains Mono, monospace">${input.speedRpm} RPM · Ø${Math.round(input.impellerDiaM * 1000)}mm</text>
        </g>`
      : (isPdPump
        ? `<g class="pdw-node ${ui.selectedNode === 'P-101' ? 'selected' : ''} ${hlTag === 'P-101' ? 'gate-hl' : ''}" data-node="P-101" data-tip-t="P-101 (PD Recommended)" data-tip-b="High viscosity B=${hyd.vis.B.toFixed(1)} · Click to edit staging & impeller">
            ${renderPidSymbol('positive-displacement-pump', { x: 312, y: 108, w: 112, h: 80, color: pumpColor, opaque: true, ringClass: true })}
            <text x="368" y="205" text-anchor="middle" font-size="11" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pumpTag} (PD)</text>
            <text x="368" y="219" text-anchor="middle" font-size="9.2" fill="#71717a" font-family="JetBrains Mono, monospace">${input.speedRpm} RPM · Ø${Math.round(input.impellerDiaM * 1000)}mm</text>
          </g>`
        : `<g class="pdw-node ${ui.selectedNode === 'P-101' ? 'selected' : ''} ${hlTag === 'P-101' ? 'gate-hl' : ''}" data-node="P-101" data-tip-t="P-101 (${input.stages}-Stage)" data-tip-b="D₂=${Math.round(input.impellerDiaM * 1000)}mm · ${input.speedRpm} RPM · Click to edit staging & impeller">
            ${renderPidSymbol('centrifugal-pump', { x: 325, y: 105.5, w: 120, h: 80, color: pumpColor, opaque: true, ringClass: true })}
            <text x="385" y="205" text-anchor="middle" font-size="11" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pumpTag}</text>
            <text x="385" y="219" text-anchor="middle" font-size="9.2" fill="#71717a" font-family="JetBrains Mono, monospace">${input.speedRpm} RPM · Ø${Math.round(input.impellerDiaM * 1000)}mm</text>
          </g>`);

    const suctPath = isDual
      ? `<path d="M120,148 L328,148 L328,116 L347,116 M328,148 L328,172 L347,172" fill="none" stroke="${pipeCol}" stroke-width="3" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`
      : `<line x1="120" y1="148" x2="${isPdPump ? 317 : 330}" y2="148" stroke="${pipeCol}" stroke-width="3.2" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`;
    const dischPath = isDual
      ? `<path d="M409.5,102 L426,102 L426,128 L657,128 M409.5,158 L426,158 L426,128" fill="none" stroke="${pipeCol}" stroke-width="3" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`
      : (isPdPump
        ? `<path d="M419.3,148 L419.3,128 L657,128" fill="none" stroke="${pipeCol}" stroke-width="3.2" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`
        : `<line x1="420" y1="128" x2="657" y2="128" stroke="${pipeCol}" stroke-width="3.2" class="pid-flow-line${cavRisk ? ' alarm' : ''}"/>`);

    const feedClipPath = isPressFeed
      ? `<path d="M34 14Q34 4 48 4Q62 4 62 14V50Q62 60 48 60Q34 60 34 50Z" transform="translate(-52,52) scale(2.7917,2.0)"/>`
      : `<path d="M18 22L48 8L78 22V60H18Z" transform="translate(22,54) scale(1.25,1.9375)"/>`;
    const feedVesselSym = isPressFeed
      ? renderPidSymbol('vertical-vessel', { x: -52, y: 52, w: 268, h: 128, color: '#18181b', opaque: true, ringClass: true })
      : renderPidSymbol('cone-roof-tank', { x: 22, y: 54, w: 120, h: 124, color: '#18181b', opaque: true, ringClass: true });
    const fcvSym = pipIsThrottle(pipingInput)
      ? renderPidSymbol('control-valve', { x: 536, y: 100, w: 72, h: 56, color: '#b45309', opaque: true, ringClass: true })
      : renderPidSymbol('motor-operated-valve', { x: 536, y: 100, w: 72, h: 56, color: '#18181b', opaque: true, ringClass: true });

    const pidSvg = `
      <svg id="pdw-pid-svg" viewBox="0 0 780 245" role="img" aria-label="Interactive Plant Loop P and ID">
        ${pidSvgStyleBlock(1.9)}
        <defs>
          <pattern id="pdwGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="#ececef" stroke-width="0.8"/></pattern>
          <clipPath id="pdw-feed-clip">${feedClipPath}</clipPath>
          <clipPath id="pdw-dest-clip"><path d="M34 14Q34 4 48 4Q62 4 62 14V50Q62 60 48 60Q34 60 34 50Z" transform="translate(562,52) scale(2.7917,2.0)"/></clipPath>
        </defs>
        <rect width="780" height="245" fill="url(#pdwGrid)"/>

        ${suctPath}
        ${dischPath}

        <!-- T-101 Feed Vessel (PIP cone-roof-tank / vertical-vessel) -->
        <g class="pdw-node ${ui.selectedNode === 'T-101' ? 'selected' : ''}" data-node="T-101" data-tip-t="T-101 Feed Vessel" data-tip-b="P_src=${pipingInput.sourcePressBarAbs} bar abs · Z_s=${pipingInput.suctionStaticHeadM} m · Click to edit">
          ${feedVesselSym}
          <rect x="38" y="118" width="88" height="58" fill="#06b6d4" opacity="0.26" clip-path="url(#pdw-feed-clip)"/>
          <text x="82" y="48" text-anchor="middle" font-size="10.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">T-101 FEED</text>
          <text x="82" y="106" text-anchor="middle" font-size="9.5" font-weight="600" fill="#3f3f46">Suction</text>
          <text x="82" y="148" text-anchor="middle" font-size="9.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${Number(pipingInput.sourcePressBarAbs).toFixed(2)} bar</text>
          <text x="82" y="192" text-anchor="middle" font-size="9.5" fill="#71717a" font-family="JetBrains Mono, monospace">Z_s = ${Number(pipingInput.suctionStaticHeadM).toFixed(1)} m</text>
        </g>

        <!-- STR-101 Y-Strainer (PIP y-strainer) -->
        <g class="pdw-node ${ui.selectedNode === 'SUCT-LINE' ? 'selected' : ''}" data-node="SUCT-LINE" data-tip-t="Suction Line & Y-Strainer" data-tip-b="DN${dn1} · L_s=${pipingInput.suctionLengthM}m · Strainer ${pipingInput.hasSuctionStrainer ? 'ON' : 'OFF'} · Click to edit">
          ${renderPidSymbol('y-strainer', { x: 142, y: 122, w: 76, h: 52, color: '#18181b', opacity: pipingInput.hasSuctionStrainer ? 1 : 0.25, opaque: true, ringClass: true })}
          <text x="180" y="193" text-anchor="middle" font-size="9" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">STR-101</text>
          <text x="234" y="170" text-anchor="middle" font-size="9" fill="#52525b" font-family="JetBrains Mono, monospace">DN${dn1} · L=${pipingInput.suctionLengthM}m</text>
        </g>

        <!-- PI-101 Suction Instrument (PIP field-mounted-instrument) -->
        <g class="pdw-node ${hlTag === 'PI-101' ? 'gate-hl' : ''}" data-node="T-101" data-tip-t="PI-101 / TI-101 Suction" data-tip-b="P₁=${p1Bar.toFixed(2)} bar · T₁=${fmtUnit(stream.temperatureK,'temp',u)} · NPSHa=${fmtUnit(p.plantNpshaM ?? hyd.npshaM,'head',u)}">
          <line x1="258" y1="148" x2="258" y2="74.3" stroke="#52525b" stroke-width="1.5"/>
          ${renderPidSymbol('field-mounted-instrument', { x: 225, y: 42, w: 66, h: 44, color: cavRisk ? '#dc2626' : '#18181b', opaque: true, tagTop: 'PI', tagBottom: '101', ringClass: true })}
          <text x="258" y="34" text-anchor="middle" font-size="9.2" font-weight="700" fill="${cavRisk ? '#dc2626' : '#15803d'}" font-family="JetBrains Mono, monospace">NPSHa ${fmtUnit(p.plantNpshaM ?? hyd.npshaM,'head',u)}</text>
          <text x="258" y="96" text-anchor="middle" font-size="8.6" fill="#52525b" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="#fafafa" stroke-width="4">${p1Bar.toFixed(2)} bar</text>
        </g>

        ${pumpSvg}

        <!-- CV-101 Check Valve (PIP check-valve) -->
        <g class="pdw-node" data-node="P-101" data-tip-t="CV-101 Check Valve" data-tip-b="Non-return discharge isolation valve (PIP PIC001)">
          ${renderPidSymbol('check-valve', { x: 434, y: 106, w: 56, h: 44, color: '#18181b', opaque: true, ringClass: true })}
          <text x="462" y="160" text-anchor="middle" font-size="8.5" font-weight="700" fill="#52525b" font-family="JetBrains Mono, monospace">CV-101</text>
        </g>

        <!-- PI-102 Discharge Instrument (PIP field-mounted-instrument) -->
        <g class="pdw-node" data-node="V-102" data-tip-t="PI-102 Discharge" data-tip-b="P₂=${p2Bar.toFixed(2)} bar · T₂=${fmtUnit(regime.dischargeTempK,'temp',u)} · Head=${fmtUnit(op.hOpM,'head',u)}">
          <line x1="510" y1="128" x2="510" y2="68.8" stroke="#52525b" stroke-width="1.5"/>
          ${renderPidSymbol('field-mounted-instrument', { x: 478, y: 38, w: 64, h: 42, color: '#18181b', opaque: true, tagTop: 'PI', tagBottom: '102', ringClass: true })}
          <text x="510" y="30" text-anchor="middle" font-size="9.0" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">DN${dn2} · ${fmtUnit(op.hOpM,'head',u)}</text>
          <text x="510" y="88" text-anchor="middle" font-size="8.5" fill="#52525b" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="#fafafa" stroke-width="4">${p2Bar.toFixed(2)} bar</text>
        </g>

        <!-- FCV-102 / MOV Flow Control (PIP control-valve / motor-operated-valve) -->
        <g class="pdw-node ${ui.selectedNode === 'FCV-102' ? 'selected' : ''} ${hlTag === 'FCV-102' ? 'gate-hl' : ''}" data-node="FCV-102" data-tip-t="FCV-102 / Flow Control" data-tip-b="Mode: ${pipIsThrottle(pipingInput) ? `Throttle (${pipingInput.controlValveOpenPct}% open)` : 'VFD Speed Control'} · Click to toggle">
          ${fcvSym}
          <text x="572" y="166" text-anchor="middle" font-size="9.2" font-weight="700" fill="${pipIsThrottle(pipingInput) ? '#b45309' : '#18181b'}" font-family="JetBrains Mono, monospace">${pipIsThrottle(pipingInput) ? `FCV ${pipingInput.controlValveOpenPct}%` : 'VFD / MOV'}</text>
          <text x="572" y="180" text-anchor="middle" font-size="8.8" fill="#52525b" font-family="JetBrains Mono, monospace">${fmtUnit(toSI.m3hToM3s(op.qOpTotalM3h),'flow',u)}</text>
        </g>

        <!-- V-102 / R-101 Target Vessel (PIP vertical-vessel) -->
        <g class="pdw-node ${ui.selectedNode === 'V-102' ? 'selected' : ''}" data-node="V-102" data-tip-t="Target Vessel" data-tip-b="P_dest=${pipingInput.destPressBarAbs} bar · Z_d=${pipingInput.dischargeStaticElevM} m · L_d=${pipingInput.dischargeLengthM} m · Click to edit">
          ${renderPidSymbol('vertical-vessel', { x: 562, y: 52, w: 268, h: 128, color: '#18181b', opaque: true, ringClass: true })}
          <rect x="652" y="122" width="88" height="54" fill="#18181b" opacity="0.09" clip-path="url(#pdw-dest-clip)"/>
          ${pipingInput.coupledReactorId ? renderPidSymbol('agitator', { x: 666, y: 36, w: 60, h: 60, color: '#18181b', opaque: true }) : ''}
          <text x="696" y="34" text-anchor="middle" font-size="10.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${pipingInput.coupledReactorId ? 'R-101' : 'V-102'} DEST</text>
          <text x="696" y="108" text-anchor="middle" font-size="9.5" font-weight="600" fill="#3f3f46">${pipingInput.coupledReactorId ? 'OPX Reactor' : 'Target'}</text>
          <text x="696" y="148" text-anchor="middle" font-size="9.5" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${Number(pipingInput.destPressBarAbs).toFixed(2)} bar</text>
          <text x="696" y="192" text-anchor="middle" font-size="9.5" fill="#71717a" font-family="JetBrains Mono, monospace">Z_d=${Number(pipingInput.dischargeStaticElevM).toFixed(1)}m · L=${pipingInput.dischargeLengthM}m</text>
        </g>

        <text x="770" y="238" text-anchor="end" font-size="8.2" fill="#a1a1aa" font-family="JetBrains Mono, monospace">PIP PIC001 / ISA-5.1</text>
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
    const etaPts = curves.map((c) => `${sx(c.qM3h).toFixed(1)},${syPct(c.etaDeratedPct ?? hyd.effPct ?? 0).toFixed(1)}`).join(' ');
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
        <rect x="${xAor0.toFixed(1)}" y="${padT}" width="${Math.max(0, xAor1 - xAor0).toFixed(1)}" height="${ph}" fill="rgba(24,24,27,0.05)"/>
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
        <circle cx="${xOp.toFixed(1)}" cy="${yOp.toFixed(1)}" r="6.5" fill="${cavRisk ? '#dc2626' : '#ffffff'}" stroke="#18181b" stroke-width="2.4"/>
        <text x="${Math.min(W - padR - 20, xOp + 10).toFixed(1)}" y="${Math.max(padT + 14, yOp - 8).toFixed(1)}" font-size="10" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">OP (${Math.round(op.pctBep)}%)</text>

        <!-- Axis Labels -->
        <text x="${(padL + W - padR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">Flow Q (${u === 'US' ? 'GPM' : 'm³/h'}) — click anywhere on chart to set rated flow</text>
        <text x="14" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 14 ${(padT + H - padB) / 2})" font-size="10.5" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">Head (${u === 'US' ? 'ft' : 'm'})</text>
        <text x="${W - 14}" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(90 ${W - 14} ${(padT + H - padB) / 2})" font-size="10.5" font-weight="600" fill="#16a34a" font-family="JetBrains Mono, monospace">Eff η (%)</text>

        <!-- Dynamic crosshair -->
        <line id="pdw-ch-x" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#18181b" stroke-width="1" stroke-dasharray="2,2" opacity="0"/>
        <circle id="pdw-ch-dot" cx="0" cy="0" r="4" fill="#18181b" stroke="#ffffff" stroke-width="1.5" opacity="0"/>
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
    const kin = design.kinetics || null;
    const foglerId = design.fogler.id;
    const kpiTiles = buildReactorKpiTiles(design, hm, spec);
    const fillPct = Math.max(0, Math.min(135, (design.inputs.batchL / Math.max(1, spec?.nominal_capacity_l || 1)) * 100));
    const liqH = Math.max(8, Math.min(132, (fillPct / 100) * 116));
    const col = `#${(design.recipe.liquidColorHex || 0x06b6d4).toString(16).padStart(6, '0')}`;
    const isReflux = foglerId === 'reflux_batch';
    const isSemi = foglerId === 'semibatch';
    const isCstr = foglerId === 'cstr';
    const isAlarm = design.safety.runawayRisk === 'CRITICAL' || design.balance.tempPinch || hm.boilingRisk;
    const isInterlockTrip = design.safety.runawayRisk === 'CRITICAL' || design.safety.runawayRisk === 'HIGH' || hm.boilingRisk;
    const dutyKw = design.balance.jacketDutyKw;
    const vesselCol = isAlarm ? '#dc2626' : '#18181b';
    const jacketCol = dutyKw < 0 ? '#0284c7' : '#d97706';
    const refluxCol = isReflux ? '#15803d' : '#71717a';
    const ilockCol = isInterlockTrip ? '#dc2626' : '#52525b';
    const feedPipeCol = isAlarm ? '#dc2626' : '#0891b2';

    // Choose default Fogler chart mode per reactor type when switching configurations
    let chartMode = ui.rxrChartMode;
    if (chartMode === 'auto') {
      chartMode = isCstr ? 'x_vol' : 'x_time';
    }

    // Build reactor-specific Feed Control Train (PIP PIC001)
    const feedTrainSvg = (isSemi || isCstr)
      ? `
        <line x1="8" y1="122" x2="26.5" y2="122" stroke="${feedPipeCol}" stroke-width="2.6"/>
        <path d="M71.5,112.2 L94,112.2 L94,118 L344,118" fill="none" stroke="${feedPipeCol}" stroke-width="2.8" class="pid-flow-line${isAlarm ? ' alarm' : ''}"/>
        ${renderPidSymbol('centrifugal-pump', { x: 24, y: 101, w: 60, h: 40, color: '#18181b', opaque: true })}
        <text x="54" y="151" text-anchor="middle" font-size="7.8" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">P-201</text>
        ${renderPidSymbol('magnetic-flow-meter', { x: 96, y: 102, w: 48, h: 32, color: '#18181b', opaque: true })}
        <text x="120" y="143" text-anchor="middle" font-size="7.4" font-weight="700" fill="#52525b" font-family="JetBrains Mono, monospace">FT-201</text>
        <line x1="120" y1="102" x2="120" y2="87" stroke="#71717a" stroke-width="1.1" stroke-dasharray="3,2"/>
        <path d="M148,72 L262,72 L262,96" fill="none" stroke="#71717a" stroke-width="1.1" stroke-dasharray="3,2"/>
        <g class="pdw-node ${ui.selectedNode === 'FCV-201' ? 'selected' : ''}" data-node="FCV-201" data-tip-t="FIC-201 / FCV-201 (${design.fogler.shortName})" data-tip-b="${isSemi ? 'Dosing flow control interlocked to I-201 runaway trip' : 'Continuous feed flow control setting τ = V/v₀'} · Click to edit">
          ${renderPidSymbol('dcs-shared-display', { x: 91.5, y: 54, w: 57, h: 38, color: '#18181b', opaque: true, tagTop: 'FIC', tagBottom: '201', ringClass: true })}
          ${renderPidSymbol('shutdown-valve', { x: 158, y: 95, w: 62, h: 46, color: ilockCol, opaque: true })}
          <text x="189" y="150" text-anchor="middle" font-size="7.5" font-weight="700" fill="${ilockCol}" font-family="JetBrains Mono, monospace">XV-201</text>
          ${renderPidSymbol('control-valve', { x: 230, y: 95, w: 64, h: 46, color: '#18181b', opaque: true, ringClass: true })}
          <text x="262" y="150" text-anchor="middle" font-size="7.8" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">FCV-201</text>
        </g>`
      : `
        <line x1="16" y1="118" x2="344" y2="118" stroke="${feedPipeCol}" stroke-width="2.8" class="pid-flow-line${isAlarm ? ' alarm' : ''}"/>
        ${renderPidSymbol('magnetic-flow-meter', { x: 50, y: 102, w: 48, h: 32, color: '#18181b', opaque: true })}
        <text x="74" y="143" text-anchor="middle" font-size="7.4" font-weight="700" fill="#52525b" font-family="JetBrains Mono, monospace">FT-201</text>
        <line x1="74" y1="102" x2="74" y2="87" stroke="#71717a" stroke-width="1.1" stroke-dasharray="3,2"/>
        <path d="M102,72 L262,72 L262,96" fill="none" stroke="#71717a" stroke-width="1.1" stroke-dasharray="3,2"/>
        <g class="pdw-node ${ui.selectedNode === 'FCV-201' ? 'selected' : ''}" data-node="FCV-201" data-tip-t="FQIC-201 / FCV-201 Batch Charge" data-tip-b="Totalizer ${design.inputs.batchL}L · X=${design.inputs.convPct}% · Click to edit">
          ${renderPidSymbol('dcs-shared-display', { x: 45.5, y: 54, w: 57, h: 38, color: '#18181b', opaque: true, tagTop: 'FQIC', tagBottom: '201', ringClass: true })}
          ${renderPidSymbol('shutdown-valve', { x: 158, y: 95, w: 62, h: 46, color: ilockCol, opaque: true })}
          <text x="189" y="150" text-anchor="middle" font-size="7.5" font-weight="700" fill="${ilockCol}" font-family="JetBrains Mono, monospace">XV-201</text>
          ${renderPidSymbol('control-valve', { x: 230, y: 95, w: 64, h: 46, color: '#18181b', opaque: true, ringClass: true })}
          <text x="262" y="150" text-anchor="middle" font-size="7.8" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">FCV-201</text>
        </g>`;

    // Bottom Discharge / CSTR Continuous Level-Control Train
    const bottomSvg = isCstr
      ? `
        <path d="M400,212 L400,256 L776,256" fill="none" stroke="#0891b2" stroke-width="2.6" class="pid-flow-line"/>
        ${renderPidSymbol('centrifugal-pump', { x: 446, y: 235.5, w: 57, h: 38, color: '#18181b', opaque: true })}
        <text x="474" y="284" text-anchor="middle" font-size="7.6" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">P-202</text>
        ${renderPidSymbol('control-valve', { x: 540, y: 236, w: 56, h: 40, color: '#18181b', opaque: true })}
        <text x="568" y="285" text-anchor="middle" font-size="7.6" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">LCV-202</text>
        <path d="M293,174 L293,268 L628,268 L628,258" fill="none" stroke="#71717a" stroke-width="1.0" stroke-dasharray="3,2"/>
        <path d="M600,248 L568,248 L568,242" fill="none" stroke="#71717a" stroke-width="1.0" stroke-dasharray="3,2"/>
        ${renderPidSymbol('dcs-shared-display', { x: 600, y: 230, w: 57, h: 38, color: '#18181b', opaque: true, tagTop: 'LIC', tagBottom: '201' })}
        <text x="734" y="246" text-anchor="middle" font-size="7.8" font-weight="700" fill="#0891b2" font-family="JetBrains Mono, monospace">PRODUCT</text>
        <text x="734" y="272" text-anchor="middle" font-size="7.2" fill="#52525b" font-family="JetBrains Mono, monospace">τ=${kin ? kin.tauHr.toFixed(2) : design.inputs.cycleHr}h</text>`
      : `
        <path d="M400,212 L400,256 L584,256" fill="none" stroke="#52525b" stroke-width="2.4"/>
        ${renderPidSymbol('motor-operated-valve', { x: 444, y: 236, w: 56, h: 40, color: '#18181b', opaque: true })}
        <text x="472" y="285" text-anchor="middle" font-size="7.5" font-weight="700" fill="#52525b" font-family="JetBrains Mono, monospace">XV-202</text>
        ${renderPidSymbol('drain', { x: 536, y: 236, w: 56, h: 40, color: '#18181b', opaque: true })}
        <text x="646" y="259" font-size="7.8" font-weight="700" fill="#52525b" font-family="JetBrains Mono, monospace">BATCH DISCHARGE</text>`;

    // Reflux Overhead Coolant Control Loop
    const refluxCtrlSvg = isReflux
      ? `
        <line x1="654" y1="58" x2="778" y2="58" stroke="#15803d" stroke-width="1.9" class="pid-flow-line"/>
        ${renderPidSymbol('control-valve', { x: 678, y: 42, w: 46, h: 32, color: '#15803d', opaque: true })}
        <text x="701" y="83" text-anchor="middle" font-size="7.4" font-weight="700" fill="#15803d" font-family="JetBrains Mono, monospace">TCV-203</text>
        ${renderPidSymbol('panel-mounted-instrument', { x: 734, y: 40, w: 54, h: 36, color: '#15803d', opaque: true, tagTop: 'TIC', tagBottom: '203' })}
        <text x="761" y="86" text-anchor="middle" font-size="7.2" font-weight="700" fill="#15803d" font-family="JetBrains Mono, monospace">Qc ${kin ? kin.peakQCondKw.toFixed(0) : Math.abs(design.balance.condenserDutyKw).toFixed(0)}kW</text>`
      : `<text x="684" y="57" font-size="9.0" font-weight="700" fill="#52525b" font-family="JetBrains Mono, monospace">E-201</text>
         <text x="684" y="70" font-size="8.0" fill="#71717a" font-family="JetBrains Mono, monospace">STANDBY</text>`;

    const pidSvg = `
      <svg id="pdw-rxr-pid-svg" viewBox="0 0 820 295" role="img" aria-label="Integrated ISA-5.1 Reactor Control P and ID">
        ${pidSvgStyleBlock(1.85)}
        <defs>
          <pattern id="pdwRGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="#ececef" stroke-width="0.8"/></pattern>
          <clipPath id="pdw-rxr-clip"><path d="M34 14Q34 4 48 4Q62 4 62 14V50Q62 60 48 60Q34 60 34 50Z" transform="translate(208,58) scale(4,2.5625)"/></clipPath>
        </defs>
        <rect width="820" height="295" fill="url(#pdwRGrid)"/>

        <!-- Top Pressure Control & Vent Header (PCV-201 / PIC-201 / PT-201) -->
        <path d="M352,72 L352,24 L302,24" fill="none" stroke="#52525b" stroke-width="1.3"/>
        <path d="M250,24 L152,24" fill="none" stroke="#71717a" stroke-width="1.0" stroke-dasharray="3,2"/>
        <line x1="278" y1="42" x2="278" y2="54" stroke="#71717a" stroke-width="1.0" stroke-dasharray="3,2"/>
        <g class="pdw-node ${ui.selectedNode === 'PIC-201' ? 'selected' : ''}" data-node="PIC-201" data-tip-t="PIC-201 / PT-201 Pressure Control" data-tip-b="P=${design.inputs.pressBarAbs} bar abs · ΔPboil=${hm.boilingMarginBar.toFixed(2)} bar · Click to edit">
          ${renderPidSymbol('dcs-shared-display', { x: 184, y: 6, w: 54, h: 36, color: hm.boilingRisk ? '#dc2626' : '#18181b', opaque: true, tagTop: 'PIC', tagBottom: '201', ringClass: true })}
          ${renderPidSymbol('field-mounted-instrument', { x: 252, y: 6, w: 54, h: 36, color: hm.boilingRisk ? '#dc2626' : '#18181b', opaque: true, tagTop: 'PT', tagBottom: '201' })}
          <text x="211" y="50" text-anchor="middle" font-size="7.4" fill="#52525b" font-family="JetBrains Mono, monospace">${design.inputs.pressBarAbs} bar</text>
        </g>

        <!-- Reactor-Specific Feed Control Train -->
        ${feedTrainSvg}

        <!-- Safety Interlock System I-201 (SIS) -->
        <path d="M268,206 L189,206 L189,192" fill="none" stroke="${ilockCol}" stroke-width="1.2" stroke-dasharray="3,2"/>
        <line x1="189" y1="164" x2="189" y2="142" stroke="${ilockCol}" stroke-width="1.2" stroke-dasharray="3,2"/>
        <g class="pdw-node" data-node="R-101" data-tip-t="I-201 Safety Interlock (${design.safety.runawayRisk})" data-tip-b="Trips XV-201 feed shutoff on high T / MTSR / boiling risk">
          ${renderPidSymbol('interlock', { x: 164, y: 162, w: 50, h: 34, color: ilockCol, opaque: true })}
          <text x="148" y="182" text-anchor="end" font-size="7.2" font-weight="700" fill="${ilockCol}" font-family="JetBrains Mono, monospace">I-201</text>
        </g>

        <!-- R-101 Glass-Lined Vessel (PIP vertical-vessel + agitator + SIC-201) -->
        <g class="pdw-node ${ui.selectedNode === 'R-101' ? 'selected' : ''}" data-node="R-101" data-tip-t="R-101 ${spec?.display_name || 'OPX Vessel'} & SIC-201" data-tip-b="RPM=${design.inputs.rpm} · Fill=${fillPct.toFixed(0)}% · Re=${Math.round(hm.reImpeller).toLocaleString()} · Click to edit">
          ${renderPidSymbol('vertical-vessel', { x: 208, y: 58, w: 384, h: 164, color: vesselCol, opaque: true, ringClass: true })}
          <rect x="342" y="${(212 - liqH).toFixed(1)}" width="116" height="${liqH.toFixed(1)}" fill="${col}" opacity="0.40" clip-path="url(#pdw-rxr-clip)"/>
          <path d="M336,120 L336,188 Q336,219 400,219 Q464,219 464,188 L464,120" fill="none" stroke="${jacketCol}" stroke-width="3.4" opacity="0.80"/>
          ${renderPidSymbol('agitator', { x: 292, y: 24, w: 216, h: 144, color: '#18181b', opaque: true })}
          <line x1="418" y1="45" x2="444" y2="33" stroke="#71717a" stroke-width="1.0" stroke-dasharray="3,2"/>
          ${renderPidSymbol('dcs-shared-display', { x: 438, y: 12, w: 54, h: 36, color: '#18181b', opaque: true, tagTop: 'SIC', tagBottom: '201' })}
          <text x="498" y="29" font-size="7.4" font-weight="700" fill="#52525b" font-family="JetBrains Mono, monospace">${design.inputs.rpm}</text>
          <text x="498" y="39" font-size="6.8" fill="#71717a" font-family="JetBrains Mono, monospace">RPM</text>
          <text x="400" y="232" text-anchor="middle" font-size="8.8" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="#fafafa" stroke-width="3">R-101 · ${fillPct.toFixed(0)}%</text>
        </g>

        <!-- PSV-201 Relief Valve -->
        <g class="pdw-node" data-node="PIC-201" data-tip-t="PSV-201 Relief Valve" data-tip-b="Overpressure protection on R-101 top head (PIP PIC001)">
          <line x1="353.5" y1="68" x2="353.5" y2="82" stroke="${isAlarm ? '#dc2626' : '#18181b'}" stroke-width="1.7"/>
          ${renderPidSymbol('pressure-safety-valve', { x: 331, y: 38, w: 45, h: 30, color: isAlarm ? '#dc2626' : '#18181b', opaque: true })}
          <text x="353.5" y="31" text-anchor="middle" font-size="7.4" font-weight="700" fill="${isAlarm ? '#dc2626' : '#52525b'}" font-family="JetBrains Mono, monospace">PSV-201</text>
        </g>

        <!-- LT-201 Level Transmitter & TT-201 Temperature Transmitter -->
        <line x1="306" y1="161" x2="344" y2="161" stroke="#52525b" stroke-width="1.3"/>
        ${renderPidSymbol('field-mounted-instrument', { x: 266, y: 144, w: 54, h: 36, color: '#18181b', opaque: true, tagTop: 'LT', tagBottom: '201' })}
        <text x="260" y="165" text-anchor="end" font-size="7.2" fill="#52525b" font-family="JetBrains Mono, monospace">${fillPct.toFixed(0)}%</text>

        <line x1="306" y1="205" x2="344" y2="205" stroke="#52525b" stroke-width="1.3"/>
        <g class="pdw-node ${ui.selectedNode === 'TCV-202' ? 'selected' : ''}" data-node="TCV-202" data-tip-t="TT-201 Reactor Temp" data-tip-b="T_rxn=${design.inputs.reactorTempC} °C · Click to edit T_rxn & Tj">
          ${renderPidSymbol('field-mounted-instrument', { x: 266, y: 188, w: 54, h: 36, color: '#18181b', opaque: true, tagTop: 'TT', tagBottom: '201', ringClass: true })}
          <text x="260" y="210" text-anchor="end" font-size="7.4" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace" paint-order="stroke" stroke="#fafafa" stroke-width="4">${design.inputs.reactorTempC}°C</text>
        </g>

        <!-- E-201 Overhead Reflux Condenser -->
        <path d="M434,72 L434,41.9 L593.8,41.9" fill="none" stroke="${refluxCol}" stroke-width="2.0" stroke-dasharray="4,3"/>
        <path d="M624.2,88.1 L456,88.1" fill="none" stroke="${refluxCol}" stroke-width="1.8" stroke-dasharray="4,3"/>
        <g class="pdw-node ${ui.selectedNode === 'E-201' ? 'selected' : ''}" data-node="E-201" data-tip-t="E-201 Overhead Condenser" data-tip-b="${isReflux ? 'ACTIVE — absorbs boil-up exotherm at T_bub' : 'STANDBY — click to toggle Reflux Batch'}">
          ${renderPidSymbol('shell-and-tube-heat-exchanger', { x: 548, y: 28, w: 122, h: 74, color: refluxCol, opaque: true, ringClass: true })}
          ${refluxCtrlSvg}
        </g>

        <!-- Cascade Jacket Temperature Control: TT-201 -> TIC-201 -> TCV-202 -->
        <path d="M464,152 L646,152" fill="none" stroke="${jacketCol}" stroke-width="2.5" class="pid-flow-line"/>
        <path d="M646,194 L464,194" fill="none" stroke="${jacketCol}" stroke-width="2.5" class="pid-flow-line"/>
        <path d="M293,222 L293,229 L602,229 L602,148" fill="none" stroke="#71717a" stroke-width="1.0" stroke-dasharray="3,2"/>
        <path d="M526,131 L526,118 L576,118 L576,128" fill="none" stroke="#71717a" stroke-width="1.0" stroke-dasharray="3,2"/>
        <g class="pdw-node ${ui.selectedNode === 'TCV-202' ? 'selected' : ''}" data-node="TCV-202" data-tip-t="TIC-201 / TCV-202 Cascade Temp Loop" data-tip-b="T_rxn=${design.inputs.reactorTempC}°C · Tj=${design.inputs.jacketTempC}°C · Q=${dutyKw.toFixed(1)} kW · Click to edit">
          ${renderPidSymbol('control-valve', { x: 496, y: 131, w: 60, h: 42, color: jacketCol, opaque: true, ringClass: true })}
          <text x="526" y="182" text-anchor="middle" font-size="7.6" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">TCV-202</text>
          ${renderPidSymbol('dcs-shared-display', { x: 572, y: 112, w: 60, h: 40, color: '#18181b', opaque: true, tagTop: 'TIC', tagBottom: '201', ringClass: true })}
          <rect class="pdw-node-ring" x="646" y="140" width="152" height="66" rx="9" fill="#fff" stroke="${jacketCol}" stroke-width="1.9"/>
          <text x="722" y="158" text-anchor="middle" font-size="8.6" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">JACKET UTILITY</text>
          <text x="722" y="177" text-anchor="middle" font-size="12" font-weight="700" fill="${dutyKw < 0 ? '#0284c7' : '#b45309'}" font-family="JetBrains Mono, monospace">${dutyKw >= 0 ? '+' : ''}${dutyKw.toFixed(1)} kW</text>
          <text x="722" y="193" text-anchor="middle" font-size="8.6" fill="#52525b" font-family="JetBrains Mono, monospace">Tj=${design.inputs.jacketTempC}°C · ΔT=${design.balance.dTDrive.toFixed(0)}K</text>
        </g>

        <!-- Reactor-Specific Bottom Discharge / CSTR Level Control Loop -->
        ${bottomSvg}

        <text x="810" y="288" text-anchor="end" font-size="7.8" fill="#a1a1aa" font-family="JetBrains Mono, monospace">PIP PIC001 / ISA-5.1 · ${design.fogler.name.toUpperCase()}</text>
      </svg>`;

    let edHtml = '';
    if (ui.selectedNode === 'FCV-201') {
      edHtml = `<div class="pdw-ed-title">Edit Feed &amp; Fogler Mode (${esc(design.fogler.shortName)})</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">Vol (L)<input type="number" id="red-batch" step="50" min="10" max="40000" value="${design.inputs.batchL}"/></label>
        <label class="pdw-ed-field">Conv (%)<input type="number" id="red-conv" step="1" min="1" max="99.9" value="${design.inputs.convPct}"/></label>
        <label class="pdw-ed-field">Cycle/τ (hr)<input type="number" id="red-cycle" step="0.25" min="0.25" max="24" value="${design.inputs.cycleHr}"/></label>
        <label class="pdw-ed-field">Mode<select id="red-fog">${Object.values(FOGLER_CONFIGURATIONS).map((f) => `<option value="${f.id}" ${design.fogler.id === f.id ? 'selected' : ''}>${esc(f.shortName)}</option>`).join('')}</select></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'R-101') {
      edHtml = `<div class="pdw-ed-title">Edit R-101 Agitator (SIC-201)</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">RPM<input type="number" id="red-rpm" step="5" min="20" max="240" value="${design.inputs.rpm}"/></label>
        <button type="button" class="pdw-btn primary" id="red-wiz">Open Reaction Wizard</button>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'TCV-202') {
      edHtml = `<div class="pdw-ed-title">Edit Cascade Temp Loop (TIC-201 / TCV-202)</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">T_rxn (°C)<input type="number" id="red-trxn" step="2" min="-10" max="260" value="${design.inputs.reactorTempC}"/></label>
        <label class="pdw-ed-field">Tj (°C)<input type="number" id="red-tj" step="2" min="-40" max="260" value="${design.inputs.jacketTempC}"/></label>
        <label class="pdw-ed-field">T_feed (°C)<input type="number" id="red-tfeed" step="2" min="-20" max="200" value="${design.inputs.feedTempC}"/></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'PIC-201') {
      edHtml = `<div class="pdw-ed-title">Edit Pressure Control (PIC-201)</div><div class="pdw-ed-fields">
        <label class="pdw-ed-field">P (bar abs)<input type="number" id="red-press" step="0.2" min="0.2" max="12" value="${design.inputs.pressBarAbs}"/></label>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    } else if (ui.selectedNode === 'E-201') {
      edHtml = `<div class="pdw-ed-title">E-201 Reflux Condenser</div><div class="pdw-ed-fields">
        <button type="button" class="pdw-btn primary" id="red-toggle-reflux">${isReflux ? 'Switch to Batch' : 'Enable Reflux Batch'}</button>
        <button type="button" class="pdw-btn" id="ed-close">Done</button></div>`;
    }

    // Unified Interactive Fogler First-Principles Chart Suite (780 x 308)
    const W = 780, H = 308, padL = 62, padR = 60, padT = 28, padB = 42;
    const pw = W - padL - padR, ph = H - padT - padB;
    let chartSvg = '';
    let chartReadout = '';
    let chartTitle = 'Fogler Kinetics & Thermodynamics';

    const gridAxes = (xTicks, yLTicks, yRTicks, xLabel, yLLabel, yRLabel, yRCol = '#71717a') => `
      ${yLTicks.map((tk) => `<line x1="${padL}" y1="${tk.y.toFixed(1)}" x2="${W - padR}" y2="${tk.y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>
        <text x="${padL - 8}" y="${(tk.y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#71717a" font-family="JetBrains Mono, monospace">${tk.lbl}</text>`).join('')}
      ${yRTicks.map((tk) => `<text x="${W - padR + 8}" y="${(tk.y + 3.5).toFixed(1)}" text-anchor="start" font-size="9.5" fill="${yRCol}" font-family="JetBrains Mono, monospace">${tk.lbl}</text>`).join('')}
      ${xTicks.map((tk) => `<line x1="${tk.x.toFixed(1)}" y1="${padT}" x2="${tk.x.toFixed(1)}" y2="${H - padB}" stroke="#f0f0f2" stroke-width="1"/>
        <text x="${tk.x.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle" font-size="9.5" fill="#71717a" font-family="JetBrains Mono, monospace">${tk.lbl}</text>`).join('')}
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#18181b" stroke-width="1.3"/>
      <text x="${(padL + W - padR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.2" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">${xLabel}</text>
      <text x="16" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 16 ${(padT + H - padB) / 2})" font-size="10.2" font-weight="600" fill="#18181b" font-family="JetBrains Mono, monospace">${yLLabel}</text>
      ${yRLabel ? `<text x="${W - 14}" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(90 ${W - 14} ${(padT + H - padB) / 2})" font-size="10.2" font-weight="600" fill="${yRCol}" font-family="JetBrains Mono, monospace">${yRLabel}</text>` : ''}`;

    if (chartMode === 'x_time' && kin) {
      chartTitle = isCstr ? 'Fogler CSTR Startup: Conversion X(t) & Temperature vs Time' : `Fogler ${design.fogler.shortName}: Conversion X(t) & Dynamic T(t) vs Time`;
      const ts = kin.timeSeries;
      const tMax = Math.max(0.1, kin.tEndHr);
      const tLo = Math.floor(Math.min(...ts.map((p) => p.tempC), design.inputs.reactorTempC, design.inputs.jacketTempC) - 5);
      const tHi = Math.ceil(Math.max(...ts.map((p) => p.tempC), design.inputs.reactorTempC + 20, design.safety.tBubbleC ?? 0) + 5);
      const tSpan = Math.max(10, tHi - tLo);
      const sx = (t) => padL + (t / tMax) * pw;
      const syX = (x) => padT + (1 - Math.max(0, Math.min(1, x))) * ph;
      const syT = (tc) => padT + (1 - Math.max(0, Math.min(1, (tc - tLo) / tSpan))) * ph;
      const vMax = Math.max(1, design.inputs.batchL);
      const syV = (v) => padT + (1 - Math.max(0, Math.min(1, v / vMax))) * ph;

      const xPts = ts.map((p) => `${sx(p.tHr).toFixed(1)},${syX(p.X).toFixed(1)}`).join(' ');
      const tPts = ts.map((p) => `${sx(p.tHr).toFixed(1)},${syT(p.tempC).toFixed(1)}`).join(' ');
      const vPts = isSemi ? ts.map((p) => `${sx(p.tHr).toFixed(1)},${syV(p.volL).toFixed(1)}`).join(' ') : '';
      const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ x: padL + f * pw, lbl: (f * tMax).toFixed(2) }));
      const yLTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: padT + (1 - f) * ph, lbl: `${Math.round(f * 100)}%` }));
      const yRTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: padT + (1 - f) * ph, lbl: `${Math.round(tLo + f * tSpan)}°` }));
      const yEq = syX(kin.xEqT);
      const ySpec = syX(design.inputs.convPct / 100);

      chartSvg = `<svg id="pdw-rxr-env-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        ${gridAxes(xTicks, yLTicks, yRTicks, isCstr ? 'Time t (hr) — Startup 0 to 3τ' : 'Reaction Time t (hr)', 'Conversion X (%)', 'Temp T (°C)', '#dc2626')}
        <line x1="${padL}" y1="${yEq.toFixed(1)}" x2="${W - padR}" y2="${yEq.toFixed(1)}" stroke="#15803d" stroke-width="1.4" stroke-dasharray="6,3"/>
        <text x="${W - padR - 4}" y="${Math.max(padT + 11, yEq - 4).toFixed(1)}" text-anchor="end" font-size="8.6" font-weight="700" fill="#15803d" font-family="JetBrains Mono, monospace">Xe(T) = ${(kin.xEqT * 100).toFixed(1)}%</text>
        <line x1="${padL}" y1="${ySpec.toFixed(1)}" x2="${W - padR}" y2="${ySpec.toFixed(1)}" stroke="#71717a" stroke-width="1.1" stroke-dasharray="2,3"/>
        <text x="${padL + 6}" y="${Math.min(H - padB - 4, ySpec + 11).toFixed(1)}" font-size="8.2" fill="#52525b" font-family="JetBrains Mono, monospace">Spec ${design.inputs.convPct}%</text>
        ${isSemi ? `<polyline fill="none" stroke="#0891b2" stroke-width="2.0" stroke-dasharray="4,3" points="${vPts}"/>` : ''}
        <polyline fill="none" stroke="#dc2626" stroke-width="2.0" stroke-dasharray="5,3" points="${tPts}"/>
        <polyline fill="none" stroke="#18181b" stroke-width="2.8" stroke-linecap="round" points="${xPts}"/>
        <text x="${padL + 4}" y="15" font-size="8.8" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">— X(t)   <tspan fill="#dc2626">-- T_dyn(t)</tspan>${isSemi ? '   <tspan fill="#0891b2">-- V(t) fill</tspan>' : ''}</text>
        <line id="pdw-rch-x" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#18181b" stroke-width="1" stroke-dasharray="2,2" opacity="0"/>
        <circle id="pdw-rch-dot" cx="0" cy="0" r="4.5" fill="#fff" stroke="#18181b" stroke-width="2" opacity="0"/>
      </svg>`;
      chartReadout = `<span><strong>X_final = ${(kin.xFinal * 100).toFixed(1)}%</strong> · X_e(T) = ${(kin.xEqT * 100).toFixed(1)}% · T_peak = ${kin.peakTempC.toFixed(1)} °C · Q_rxn,peak = ${kin.peakQRxnKw.toFixed(1)} kW</span><span style="color:#a1a1aa">Hover curve to inspect point</span>`;
    } else if (chartMode === 'c_time' && kin) {
      chartTitle = `Fogler Species Concentrations C_i(t) — ${design.recipe.name}`;
      const ts = kin.timeSeries;
      const tMax = Math.max(0.1, kin.tEndHr);
      let cMax = 0.5;
      for (const p of ts) {
        for (const sp of kin.species) {
          cMax = Math.max(cMax, p.conc[sp.key] || 0);
        }
      }
      cMax *= 1.12;
      const sx = (t) => padL + (t / tMax) * pw;
      const syC = (c) => padT + (1 - Math.max(0, Math.min(cMax, c)) / cMax) * ph;
      const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ x: padL + f * pw, lbl: (f * tMax).toFixed(2) }));
      const yLTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: padT + (1 - f) * ph, lbl: (f * cMax).toFixed(1) }));
      const linesSvg = kin.species.map((sp) => {
        const pts = ts.map((p) => `${sx(p.tHr).toFixed(1)},${syC(p.conc[sp.key] || 0).toFixed(1)}`).join(' ');
        return `<polyline fill="none" stroke="${sp.color}" stroke-width="${sp.role === 'A' ? '2.8' : '2.1'}" stroke-dasharray="${sp.isGas ? '4,3' : 'none'}" points="${pts}"/>`;
      }).join('');
      const legendSvg = kin.species.map((sp, i) => {
        const lx = padL + 4 + i * 118;
        return `<rect x="${lx}" y="9" width="10" height="3" fill="${sp.color}"/><text x="${lx + 14}" y="14" font-size="8.4" font-weight="700" fill="${sp.color}" font-family="JetBrains Mono, monospace">${esc(sp.label)} (${sp.nu > 0 ? '+' : ''}${sp.nu.toFixed(0)})</text>`;
      }).join('');

      chartSvg = `<svg id="pdw-rxr-env-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        ${gridAxes(xTicks, yLTicks, [], 'Reaction Time t (hr)', 'Concentration C_i (mol/L)', '')}
        ${linesSvg}
        ${legendSvg}
        <line id="pdw-rch-x" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#18181b" stroke-width="1" stroke-dasharray="2,2" opacity="0"/>
      </svg>`;
      const last = ts[ts.length - 1];
      chartReadout = `<span>${kin.species.map((sp) => `<strong style="color:${sp.color === '#18181b' ? '#fff' : '#e4e4e7'}">${esc(sp.label)}=${(last.conc[sp.key] || 0).toFixed(2)}</strong>`).join(' · ')} mol/L</span><span style="color:#a1a1aa">Hover to inspect C_i(t)</span>`;
    } else if (chartMode === 'x_vol' && kin) {
      chartTitle = isCstr
        ? 'Fogler Design Comparison: Conversion X(V) — CSTR vs PFR'
        : (isSemi ? 'Fogler Semi-Batch X(V) Trajectory vs CSTR' : 'Fogler Volume Comparison: Batch / PFR vs CSTR');
      const vs = kin.volumeSeries;
      const vMax = Math.max(100, kin.vMaxL);
      const sx = (v) => padL + (Math.max(0, Math.min(vMax, v)) / vMax) * pw;
      const syX = (x) => padT + (1 - Math.max(0, Math.min(1, x))) * ph;
      const cstrPts = vs.map((p) => `${sx(p.volL).toFixed(1)},${syX(p.xCstr).toFixed(1)}`).join(' ');
      const pfrPts = vs.map((p) => `${sx(p.volL).toFixed(1)},${syX(p.xPfr).toFixed(1)}`).join(' ');
      const semiPts = vs.filter((p) => p.xSemi !== null).map((p) => `${sx(p.volL).toFixed(1)},${syX(p.xSemi).toFixed(1)}`).join(' ');
      const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ x: padL + f * pw, lbl: Math.round(f * vMax).toLocaleString() }));
      const yLTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: padT + (1 - f) * ph, lbl: `${Math.round(f * 100)}%` }));
      const xOpx = sx(kin.vNomL);
      const yEq = syX(kin.xEqT);
      const xActive = sx(design.inputs.batchL);
      const activePt = vs.reduce((best, p) => (Math.abs(p.volL - design.inputs.batchL) < Math.abs(best.volL - design.inputs.batchL) ? p : best), vs[0]);
      const yActive = syX(isCstr ? activePt.xCstr : activePt.xPfr);

      chartSvg = `<svg id="pdw-rxr-env-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        ${gridAxes(xTicks, yLTicks, [], 'Reactor Volume V (L) — click chart to set active volume', 'Conversion X (%)', '')}
        <line x1="${padL}" y1="${yEq.toFixed(1)}" x2="${W - padR}" y2="${yEq.toFixed(1)}" stroke="#15803d" stroke-width="1.3" stroke-dasharray="6,3"/>
        <text x="${W - padR - 4}" y="${Math.max(padT + 11, yEq - 4).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="700" fill="#15803d" font-family="JetBrains Mono, monospace">Xe(T) = ${(kin.xEqT * 100).toFixed(1)}%</text>
        <line x1="${xOpx.toFixed(1)}" y1="${padT}" x2="${xOpx.toFixed(1)}" y2="${H - padB}" stroke="#52525b" stroke-width="1.1" stroke-dasharray="3,3"/>
        <text x="${(xOpx + 4).toFixed(1)}" y="${H - padB - 6}" font-size="8.2" fill="#52525b" font-family="JetBrains Mono, monospace">OPX ${Math.round(kin.vNomL)}L</text>
        <polyline fill="none" stroke="${isCstr ? '#0891b2' : '#18181b'}" stroke-width="${isCstr ? '2.2' : '2.7'}" stroke-dasharray="${isCstr ? '5,3' : 'none'}" points="${pfrPts}"/>
        <polyline fill="none" stroke="${isCstr ? '#18181b' : '#0891b2'}" stroke-width="${isCstr ? '2.8' : '2.2'}" stroke-dasharray="${isCstr ? 'none' : '5,3'}" points="${cstrPts}"/>
        ${isSemi && semiPts ? `<polyline fill="none" stroke="#d97706" stroke-width="2.6" points="${semiPts}"/>` : ''}
        <circle cx="${xActive.toFixed(1)}" cy="${yActive.toFixed(1)}" r="6" fill="#fff" stroke="#18181b" stroke-width="2.4"/>
        <text x="${padL + 4}" y="15" font-size="8.8" font-weight="700" fill="#18181b" font-family="JetBrains Mono, monospace">${isCstr ? '— CSTR X(V)   <tspan fill="#0891b2">-- PFR X(V)</tspan>' : `— Batch/PFR X(V)   <tspan fill="#0891b2">-- CSTR X(V)</tspan>${isSemi ? '   <tspan fill="#d97706">— Semi-Batch</tspan>' : ''}`}</text>
        <line id="pdw-rch-x" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#18181b" stroke-width="1" stroke-dasharray="2,2" opacity="0"/>
        <circle id="pdw-rch-dot" cx="0" cy="0" r="4.5" fill="#fff" stroke="#18181b" stroke-width="2" opacity="0"/>
      </svg>`;
      chartReadout = `<span><strong>V_CSTR = ${Math.round(kin.vCstrReqL).toLocaleString()} L</strong> vs <strong>V_PFR = ${Math.round(kin.vPfrReqL).toLocaleString()} L</strong> (ratio ${(kin.vCstrReqL / Math.max(1, kin.vPfrReqL)).toFixed(2)}×) · F_A0=${(kin.fA0MolS * 3600).toFixed(0)} mol/h</span><span style="color:#a1a1aa">Click chart to resize batch V</span>`;
    } else if (chartMode === 'duty_tj') {
      chartTitle = 'Thermal Envelope: Jacket Capacity Q_cap(Tj) vs Required Duty Q_req';
      const tRxn = design.inputs.reactorTempC;
      const tMin = -20, tMax = Math.max(180, tRxn + 60, design.inputs.jacketTempC + 20);
      const qReqAbs = Math.max(10, Math.abs(dutyKw));
      const qCapMax = Math.max(qReqAbs * 1.6, (hm.uCalcWM2K * Number(hm.vesselAreaM2 || spec?.heating_area_m2 || 2) * Math.max(40, Math.abs(tRxn - design.inputs.jacketTempC)) * 1.2) / 1000);
      const sxT = (t) => padL + ((t - tMin) / (tMax - tMin)) * pw;
      const syQ = (q) => padT + (1 - Math.max(0, Math.min(qCapMax, q)) / qCapMax) * ph;
      const capPts = [];
      for (let i = 0; i <= 40; i++) {
        const tj = tMin + (i / 40) * (tMax - tMin);
        const qKw = (hm.uCalcWM2K * Number(hm.vesselAreaM2 || spec?.heating_area_m2 || 1) * Math.abs(tRxn - tj)) / 1000;
        capPts.push(`${sxT(tj).toFixed(1)},${syQ(qKw).toFixed(1)}`);
      }
      const xPinch0 = sxT(tRxn - 5), xPinch1 = sxT(tRxn + 5);
      const xTj = sxT(design.inputs.jacketTempC);
      const yReq = syQ(qReqAbs);
      const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ x: padL + f * pw, lbl: `${Math.round(tMin + f * (tMax - tMin))}°` }));
      const yLTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: padT + (1 - f) * ph, lbl: Math.round(f * qCapMax) }));
      chartSvg = `<svg id="pdw-rxr-env-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        <rect x="${xPinch0.toFixed(1)}" y="${padT}" width="${Math.max(4, xPinch1 - xPinch0).toFixed(1)}" height="${ph}" fill="rgba(220,38,38,0.14)"/>
        ${gridAxes(xTicks, yLTicks, [], 'Jacket Utility Temp Tj (°C) — click chart to set Tj', 'Thermal Duty (kW)', '')}
        <line x1="${padL}" y1="${yReq.toFixed(1)}" x2="${W - padR}" y2="${yReq.toFixed(1)}" stroke="#dc2626" stroke-width="2" stroke-dasharray="6,3"/>
        <polyline fill="none" stroke="#18181b" stroke-width="2.6" points="${capPts.join(' ')}"/>
        <circle cx="${xTj.toFixed(1)}" cy="${yReq.toFixed(1)}" r="6.5" fill="#ffffff" stroke="#18181b" stroke-width="2.4"/>
        <text x="${(xTj + 10).toFixed(1)}" y="${Math.max(padT + 14, yReq - 8).toFixed(1)}" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">Tj=${design.inputs.jacketTempC}°C</text>
        <text x="${padL + 8}" y="${(yReq - 6).toFixed(1)}" font-size="9.2" font-weight="700" fill="#dc2626" font-family="JetBrains Mono, monospace">Q_req = ${qReqAbs.toFixed(1)} kW</text>
        <text x="${((xPinch0 + xPinch1) / 2).toFixed(1)}" y="${padT + 13}" text-anchor="middle" font-size="8.2" font-weight="700" fill="#dc2626" font-family="JetBrains Mono, monospace">5K PINCH</text>
      </svg>`;
      chartReadout = `<span><strong>Q_req = ${qReqAbs.toFixed(1)} kW</strong> · Tj = ${design.inputs.jacketTempC} °C · ΔT = ${design.balance.dTDrive.toFixed(0)} K · U = ${Math.round(hm.uCalcWM2K)} W/m²K</span><span style="color:#a1a1aa">Click chart to set Tj</span>`;
    } else {
      chartTitle = 'Mixing & Heat Transfer: U_calc & P/V vs Agitator RPM';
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
      const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ x: padL + f * pw, lbl: Math.round(rMin + f * (rMax - rMin)) }));
      const yLTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: padT + (1 - f) * ph, lbl: Math.round(f * uPeak) }));
      const yRTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: padT + (1 - f) * ph, lbl: (f * pvPeak).toFixed(1) }));
      chartSvg = `<svg id="pdw-rxr-env-svg" viewBox="0 0 ${W} ${H}" style="cursor:crosshair;">
        <rect width="${W}" height="${H}" fill="#fafafa"/>
        ${gridAxes(xTicks, yLTicks, yRTicks, 'Agitator Speed (RPM) — click chart to set RPM', 'U_calc (W/m²K)', 'P/V (kW/m³)', '#0891b2')}
        <polyline fill="none" stroke="#18181b" stroke-width="2.6" points="${uPts.join(' ')}"/>
        <polyline fill="none" stroke="#0891b2" stroke-width="2.2" stroke-dasharray="5,3" points="${pvPts.join(' ')}"/>
        <circle cx="${sxR(design.inputs.rpm).toFixed(1)}" cy="${(padT + (1 - hm.uCalcWM2K / uPeak) * ph).toFixed(1)}" r="6.5" fill="#ffffff" stroke="#18181b" stroke-width="2.4"/>
      </svg>`;
      chartReadout = `<span><strong>U_calc = ${Math.round(hm.uCalcWM2K)} W/m²K</strong> · P/V = ${hm.powerPerVolKwM3.toFixed(2)} kW/m³ · Re = ${Math.round(hm.reImpeller).toLocaleString()}</span><span style="color:#a1a1aa">Click chart to set RPM</span>`;
    }

    containerEl.innerHTML = `<div class="pdw">
      <div class="pdw-topbar">
        <div class="pdw-title-wrap">
          <h2>Interactive Reactor Process Diagrams &amp; Fogler Kinetics</h2>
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
          <span class="pdw-eyebrow">ISA-5.1 Integrated Control P&amp;ID — ${esc(design.fogler.name)} (Click Nodes to Edit)</span>
          <button type="button" class="pdw-chip" id="pdw-exp-rpid">Export .SVG</button>
        </div>
        <div class="pdw-svg-wrap">${pidSvg}</div>
        <div class="pdw-editor ${ui.selectedNode ? 'open' : ''}">${edHtml}</div>
      </div>

      <div class="pdw-card" id="pdw-sec-curve">
        <div class="pdw-card-head">
          <span class="pdw-eyebrow">${esc(chartTitle)}</span>
          <div class="pdw-chip-row">
            <button type="button" class="pdw-chip ${chartMode === 'x_time' ? 'active' : ''}" data-rmode="x_time">X(t) vs Time</button>
            <button type="button" class="pdw-chip ${chartMode === 'c_time' ? 'active' : ''}" data-rmode="c_time">C_i(t) Species</button>
            <button type="button" class="pdw-chip ${chartMode === 'x_vol' ? 'active' : ''}" data-rmode="x_vol">X(V) vs Volume</button>
            <button type="button" class="pdw-chip ${chartMode === 'duty_tj' ? 'active' : ''}" data-rmode="duty_tj">Q_j vs Tj</button>
            <button type="button" class="pdw-chip ${chartMode === 'u_rpm' ? 'active' : ''}" data-rmode="u_rpm">U &amp; P/V</button>
            <button type="button" class="pdw-chip" id="pdw-exp-renv">Export .SVG</button>
          </div>
        </div>
        <div class="pdw-svg-wrap">${chartSvg}</div>
        <div class="pdw-readout" id="pdw-rxr-readout">${chartReadout}</div>
        ${kin ? `<div class="pdw-quick-bar" style="justify-content:space-between;border-top:1px solid #e5e7eb;padding-top:8px;margin-top:9px;">
          <span><strong>Fogler:</strong> ${esc(kin.equationLabel)}</span>
          <span>ΔH(T)=${kin.thermo.deltaHTKjMol.toFixed(1)} kJ/mol · ΔG°=${kin.thermo.deltaG298KjMol.toFixed(1)} kJ/mol · k(T)=${kin.kT.toExponential(2)} · K_γ=${kin.thermo.kGamma.toFixed(2)}</span>
        </div>` : ''}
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
    containerEl.querySelector('#pdw-exp-renv')?.addEventListener('click', () => downloadSvg(containerEl.querySelector('#pdw-rxr-env-svg'), `Reactor_${chartMode}.svg`));

    containerEl.querySelectorAll('.pdw-node').forEach((n) => {
      n.addEventListener('click', () => { ui.selectedNode = ui.selectedNode === n.dataset.node ? null : n.dataset.node; renderReactorView(ui.lastState); });
      n.addEventListener('mousemove', (e) => showTip(n.dataset.tipT, n.dataset.tipB, e));
      n.addEventListener('mouseleave', hideTip);
    });
    containerEl.querySelector('#ed-close')?.addEventListener('click', () => { ui.selectedNode = null; renderReactorView(ui.lastState); });
    containerEl.querySelector('#red-batch')?.addEventListener('change', (e) => onReactorMutate({ batchL: Math.max(10, Number(e.target.value) || 1000) }));
    containerEl.querySelector('#red-conv')?.addEventListener('change', (e) => onReactorMutate({ convPct: Math.max(1, Math.min(99.9, Number(e.target.value) || 90)) }));
    containerEl.querySelector('#red-cycle')?.addEventListener('change', (e) => onReactorMutate({ cycleHr: Math.max(0.25, Math.min(24, Number(e.target.value) || 1.5)) }));
    containerEl.querySelector('#red-fog')?.addEventListener('change', (e) => { ui.rxrChartMode = 'auto'; onReactorMutate({ foglerConfig: e.target.value }); });
    containerEl.querySelector('#red-rpm')?.addEventListener('change', (e) => onReactorMutate({ rpm: Math.max(20, Math.min(240, Number(e.target.value) || 100)) }));
    containerEl.querySelector('#red-trxn')?.addEventListener('change', (e) => onReactorMutate({ reactorTempC: Math.max(-10, Math.min(260, Number(e.target.value) || 55)) }));
    containerEl.querySelector('#red-tj')?.addEventListener('change', (e) => onReactorMutate({ tjC: Number(e.target.value) || 15 }));
    containerEl.querySelector('#red-tfeed')?.addEventListener('change', (e) => onReactorMutate({ feedTempC: Number(e.target.value) || 25 }));
    containerEl.querySelector('#red-press')?.addEventListener('change', (e) => onReactorMutate({ pressBarAbs: Math.max(0.2, Math.min(12, Number(e.target.value) || 1.5)) }));
    containerEl.querySelector('#red-wiz')?.addEventListener('click', () => onOpenWizard('reactor'));
    containerEl.querySelector('#red-toggle-reflux')?.addEventListener('click', () => { ui.rxrChartMode = 'auto'; onReactorMutate({ foglerConfig: isReflux ? 'batch' : 'reflux_batch' }); });

    containerEl.querySelectorAll('[data-rmode]').forEach((b) => {
      b.addEventListener('click', () => { ui.rxrChartMode = b.dataset.rmode; renderReactorView(ui.lastState); });
    });

    const envEl = containerEl.querySelector('#pdw-rxr-env-svg');
    const rxrRead = containerEl.querySelector('#pdw-rxr-readout');
    if (envEl) {
      envEl.addEventListener('pointermove', (evt) => {
        if (!kin || !rxrRead) return;
        const rect = envEl.getBoundingClientRect();
        const xSvg = ((evt.clientX - rect.left) / Math.max(1, rect.width)) * W;
        const frac = Math.max(0, Math.min(1, (xSvg - padL) / pw));
        const chX = envEl.querySelector('#pdw-rch-x');
        const chDot = envEl.querySelector('#pdw-rch-dot');
        if (chartMode === 'x_time') {
          const ts = kin.timeSeries;
          const idx = Math.round(frac * (ts.length - 1));
          const pt = ts[idx];
          const px = padL + (pt.tHr / Math.max(0.1, kin.tEndHr)) * pw;
          if (chX) { chX.setAttribute('x1', px.toFixed(1)); chX.setAttribute('x2', px.toFixed(1)); chX.setAttribute('opacity', '0.7'); }
          if (chDot) { chDot.setAttribute('cx', px.toFixed(1)); chDot.setAttribute('cy', (padT + (1 - pt.X) * ph).toFixed(1)); chDot.setAttribute('opacity', '1'); }
          rxrRead.innerHTML = `<span><strong>t=${pt.tHr.toFixed(2)} hr</strong> · X=${(pt.X * 100).toFixed(1)}% · T_dyn=${pt.tempC.toFixed(1)} °C · −r_A=${pt.rateMolLS.toExponential(2)} mol/L·s · Q_rxn=${pt.qRxnKw.toFixed(1)} kW</span><span style="color:#a1a1aa">V=${Math.round(pt.volL)} L</span>`;
        } else if (chartMode === 'c_time') {
          const ts = kin.timeSeries;
          const idx = Math.round(frac * (ts.length - 1));
          const pt = ts[idx];
          const px = padL + (pt.tHr / Math.max(0.1, kin.tEndHr)) * pw;
          if (chX) { chX.setAttribute('x1', px.toFixed(1)); chX.setAttribute('x2', px.toFixed(1)); chX.setAttribute('opacity', '0.7'); }
          rxrRead.innerHTML = `<span><strong>t=${pt.tHr.toFixed(2)} hr</strong> · ${kin.species.map((sp) => `${esc(sp.label)}=${(pt.conc[sp.key] || 0).toFixed(2)}`).join(' · ')} mol/L</span><span style="color:#a1a1aa">X=${(pt.X * 100).toFixed(1)}%</span>`;
        } else if (chartMode === 'x_vol') {
          const vs = kin.volumeSeries;
          const idx = Math.round(frac * (vs.length - 1));
          const pt = vs[idx];
          const px = padL + (pt.volL / Math.max(100, kin.vMaxL)) * pw;
          if (chX) { chX.setAttribute('x1', px.toFixed(1)); chX.setAttribute('x2', px.toFixed(1)); chX.setAttribute('opacity', '0.7'); }
          if (chDot) { chDot.setAttribute('cx', px.toFixed(1)); chDot.setAttribute('cy', (padT + (1 - (isCstr ? pt.xCstr : pt.xPfr)) * ph).toFixed(1)); chDot.setAttribute('opacity', '1'); }
          rxrRead.innerHTML = `<span><strong>V=${Math.round(pt.volL).toLocaleString()} L</strong> (τ=${pt.tauHr.toFixed(2)} hr) · X_CSTR=${(pt.xCstr * 100).toFixed(1)}% · X_PFR=${(pt.xPfr * 100).toFixed(1)}%</span><span style="color:#a1a1aa">Click to set batch V</span>`;
        }
      });
      envEl.addEventListener('pointerleave', () => {
        const chX = envEl.querySelector('#pdw-rch-x');
        const chDot = envEl.querySelector('#pdw-rch-dot');
        if (chX) chX.setAttribute('opacity', '0');
        if (chDot) chDot.setAttribute('opacity', '0');
      });
      envEl.addEventListener('click', (evt) => {
        const rect = envEl.getBoundingClientRect();
        const xSvg = ((evt.clientX - rect.left) / Math.max(1, rect.width)) * W;
        const frac = Math.max(0, Math.min(1, (xSvg - padL) / pw));
        if (chartMode === 'duty_tj') {
          const tRxn = design.inputs.reactorTempC;
          const tMin = -20, tMax = Math.max(180, tRxn + 60, design.inputs.jacketTempC + 20);
          onReactorMutate({ tjC: Math.round(tMin + frac * (tMax - tMin)) });
        } else if (chartMode === 'u_rpm') {
          onReactorMutate({ rpm: Math.round((20 + frac * 220) / 5) * 5 });
        } else if (chartMode === 'x_vol' && kin) {
          onReactorMutate({ batchL: Math.max(25, Math.round((frac * kin.vMaxL) / 25) * 25) });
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
