/**
 * Pure Browser ES Module — Pump Studio Export Pack (Zero External Dependencies).
 *
 * Exports:
 * - buildGlbArrayBuffer(THREE, rootObj)
 * - exportConfiguredGlb(THREE, reactorRoot, filename)
 * - exportPumpSpecJson(pumpResult, pipingResult, lccResult, filename)
 * - openPrintableDatasheet({ pumpResult, pipingResult, lccResult, svgCurveMarkup, pidSvgMarkup })
 * - encodeConfigToQueryParams(pumpInput, pipingInput)
 * - decodeConfigFromQueryParams(searchParams)
 */

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_VERSION = 2;
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

const COMPONENT_FLOAT = 5126;
const COMPONENT_UINT = 5125;
const TARGET_ARRAY_BUFFER = 34962;
const TARGET_ELEMENT_ARRAY_BUFFER = 34963;

function align4(n) {
  return (n + 3) & ~3;
}

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function sanitizeFilename(name, fallback) {
  const s = String(name || fallback || 'export').trim();
  return s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || fallback;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isObjectTreeVisible(obj) {
  let cur = obj;
  while (cur) {
    if (cur.visible === false) return false;
    cur = cur.parent;
  }
  return true;
}

/**
 * Computes vertex normals into a freshly allocated Float32Array without mutating geometry.
 */
function computeVertexNormalsNonMutating(positions, indices) {
  const vCount = positions.length / 3;
  const normals = new Float32Array(positions.length);
  const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vCount / 3);

  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;

    const p0x = positions[i0 * 3];
    const p0y = positions[i0 * 3 + 1];
    const p0z = positions[i0 * 3 + 2];

    const ax = positions[i1 * 3] - p0x;
    const ay = positions[i1 * 3 + 1] - p0y;
    const az = positions[i1 * 3 + 2] - p0z;

    const bx = positions[i2 * 3] - p0x;
    const by = positions[i2 * 3 + 1] - p0y;
    const bz = positions[i2 * 3 + 2] - p0z;

    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;

    normals[i0 * 3] += nx;
    normals[i0 * 3 + 1] += ny;
    normals[i0 * 3 + 2] += nz;

    normals[i1 * 3] += nx;
    normals[i1 * 3 + 1] += ny;
    normals[i1 * 3 + 2] += nz;

    normals[i2 * 3] += nx;
    normals[i2 * 3 + 1] += ny;
    normals[i2 * 3 + 2] += nz;
  }

  for (let i = 0; i < vCount; i++) {
    const ox = i * 3;
    const x = normals[ox];
    const y = normals[ox + 1];
    const z = normals[ox + 2];
    const len = Math.hypot(x, y, z);
    if (len > 1e-12) {
      normals[ox] = x / len;
      normals[ox + 1] = y / len;
      normals[ox + 2] = z / len;
    } else {
      normals[ox] = 0;
      normals[ox + 1] = 1;
      normals[ox + 2] = 0;
    }
  }
  return normals;
}

/**
 * Builds a strict valid glTF 2.0 Binary (.glb) ArrayBuffer from a Three.js Object3D subtree.
 * Handles indexed and non-indexed BufferGeometries, transforms vertices & normals into world space,
 * skips InstancedMesh and hidden subtrees cleanly, and encodes PBR metallic-roughness materials.
 */
export function buildGlbArrayBuffer(THREE, rootObj) {
  if (!rootObj) {
    throw new Error('buildGlbArrayBuffer: rootObj is required');
  }
  rootObj.updateMatrixWorld(true);

  const vTemp = new THREE.Vector3();
  const nTemp = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  const gltfMeshes = [];
  const gltfNodes = [];
  const gltfMaterials = [];
  const gltfAccessors = [];
  const gltfBufferViews = [];
  const materialCache = new Map();
  const binChunks = [];
  let binOffset = 0;

  const appendBinaryChunk = (typedArray, target) => {
    const raw = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const padOffset = align4(binOffset);
    if (padOffset > binOffset) {
      binChunks.push(new Uint8Array(padOffset - binOffset));
      binOffset = padOffset;
    }
    const bvIndex = gltfBufferViews.length;
    const bv = {
      buffer: 0,
      byteOffset: binOffset,
      byteLength: raw.byteLength,
    };
    if (target) bv.target = target;
    gltfBufferViews.push(bv);
    binChunks.push(raw);
    binOffset += raw.byteLength;
    return bvIndex;
  };

  const getOrCreateMaterial = (mat) => {
    const opacity = mat && Number.isFinite(mat.opacity) ? clamp01(mat.opacity) : 1.0;
    const isBlend = Boolean(mat && mat.transparent && opacity < 0.99);
    const doubleSided = Boolean(mat && mat.side === 2);

    let r = 0.8;
    let g = 0.8;
    let b = 0.8;
    if (mat && mat.color) {
      r = clamp01(mat.color.r);
      g = clamp01(mat.color.g);
      b = clamp01(mat.color.b);
    }

    const isBasic = Boolean(mat && mat.isMeshBasicMaterial);
    const metallic = !isBasic && mat && Number.isFinite(mat.metalness) ? clamp01(mat.metalness) : 0.0;
    const roughness = !isBasic && mat && Number.isFinite(mat.roughness) ? clamp01(mat.roughness) : 0.85;

    const key = [
      r.toFixed(4),
      g.toFixed(4),
      b.toFixed(4),
      opacity.toFixed(4),
      metallic.toFixed(4),
      roughness.toFixed(4),
      isBlend ? 'B' : 'O',
      doubleSided ? 'D' : 'S',
    ].join('|');

    if (materialCache.has(key)) return materialCache.get(key);

    const matDef = {
      pbrMetallicRoughness: {
        baseColorFactor: [r, g, b, opacity],
        metallicFactor: metallic,
        roughnessFactor: roughness,
      },
    };
    if (mat && mat.name) matDef.name = mat.name;
    if (isBlend) matDef.alphaMode = 'BLEND';
    if (doubleSided) matDef.doubleSided = true;

    const idx = gltfMaterials.length;
    gltfMaterials.push(matDef);
    materialCache.set(key, idx);
    return idx;
  };

  rootObj.traverse((obj) => {
    if (!obj || !obj.isMesh || obj.isInstancedMesh) return;
    if (!isObjectTreeVisible(obj)) return;

    const geom = obj.geometry;
    if (!geom || !geom.attributes || !geom.attributes.position) return;

    const posAttr = geom.attributes.position;
    const vCount = posAttr.count;
    if (!vCount || vCount < 3) return;

    // Extract raw index buffer as Uint32Array (handles both indexed and non-indexed geometries)
    const idxAttr = geom.index;
    let indices = null;
    if (idxAttr && idxAttr.count >= 3) {
      const usableCount = Math.floor(idxAttr.count / 3) * 3;
      indices = new Uint32Array(usableCount);
      for (let i = 0; i < usableCount; i++) {
        indices[i] = idxAttr.getX(i);
      }
    } else {
      const usableCount = Math.floor(vCount / 3) * 3;
      if (usableCount < 3) return;
      indices = new Uint32Array(usableCount);
      for (let i = 0; i < usableCount; i++) {
        indices[i] = i;
      }
    }

    // Raw local positions (used if we must compute normals)
    const localPositions = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      localPositions[i * 3] = posAttr.getX(i);
      localPositions[i * 3 + 1] = posAttr.getY(i);
      localPositions[i * 3 + 2] = posAttr.getZ(i);
    }

    // World-space positions + exact min/max bounds
    const worldPositions = new Float32Array(vCount * 3);
    const minP = [Infinity, Infinity, Infinity];
    const maxP = [-Infinity, -Infinity, -Infinity];
    const mw = obj.matrixWorld;

    for (let i = 0; i < vCount; i++) {
      const ox = i * 3;
      vTemp.set(localPositions[ox], localPositions[ox + 1], localPositions[ox + 2]);
      vTemp.applyMatrix4(mw);
      const wx = Number.isFinite(vTemp.x) ? vTemp.x : 0;
      const wy = Number.isFinite(vTemp.y) ? vTemp.y : 0;
      const wz = Number.isFinite(vTemp.z) ? vTemp.z : 0;
      worldPositions[ox] = wx;
      worldPositions[ox + 1] = wy;
      worldPositions[ox + 2] = wz;
      if (wx < minP[0]) minP[0] = wx;
      if (wy < minP[1]) minP[1] = wy;
      if (wz < minP[2]) minP[2] = wz;
      if (wx > maxP[0]) maxP[0] = wx;
      if (wy > maxP[1]) maxP[1] = wy;
      if (wz > maxP[2]) maxP[2] = wz;
    }

    // World-space normals (compute locally if missing, transform by normalMatrix, re-normalize)
    const normAttr = geom.attributes.normal;
    const localNormals =
      normAttr && normAttr.count >= vCount
        ? null
        : computeVertexNormalsNonMutating(localPositions, indices);

    const worldNormals = new Float32Array(vCount * 3);
    normalMat.getNormalMatrix(mw);

    for (let i = 0; i < vCount; i++) {
      const ox = i * 3;
      if (normAttr && normAttr.count >= vCount) {
        nTemp.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      } else {
        nTemp.set(localNormals[ox], localNormals[ox + 1], localNormals[ox + 2]);
      }
      nTemp.applyMatrix3(normalMat);
      const len = nTemp.length();
      if (Number.isFinite(len) && len > 1e-12) {
        nTemp.multiplyScalar(1 / len);
      } else {
        nTemp.set(0, 1, 0);
      }
      worldNormals[ox] = nTemp.x;
      worldNormals[ox + 1] = nTemp.y;
      worldNormals[ox + 2] = nTemp.z;
    }

    const posBv = appendBinaryChunk(worldPositions, TARGET_ARRAY_BUFFER);
    const posAccIdx = gltfAccessors.length;
    gltfAccessors.push({
      bufferView: posBv,
      componentType: COMPONENT_FLOAT,
      count: vCount,
      type: 'VEC3',
      min: minP,
      max: maxP,
    });

    const normBv = appendBinaryChunk(worldNormals, TARGET_ARRAY_BUFFER);
    const normAccIdx = gltfAccessors.length;
    gltfAccessors.push({
      bufferView: normBv,
      componentType: COMPONENT_FLOAT,
      count: vCount,
      type: 'VEC3',
    });

    const idxBv = appendBinaryChunk(indices, TARGET_ELEMENT_ARRAY_BUFFER);
    const idxAccIdx = gltfAccessors.length;
    gltfAccessors.push({
      bufferView: idxBv,
      componentType: COMPONENT_UINT,
      count: indices.length,
      type: 'SCALAR',
    });

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matIdx = getOrCreateMaterial(mat);

    const meshIdx = gltfMeshes.length;
    gltfMeshes.push({
      name: obj.name || `Mesh_${meshIdx}`,
      primitives: [
        {
          attributes: {
            POSITION: posAccIdx,
            NORMAL: normAccIdx,
          },
          indices: idxAccIdx,
          material: matIdx,
          mode: 4, // TRIANGLES
        },
      ],
    });

    gltfNodes.push({
      name: obj.name || `Node_${meshIdx}`,
      mesh: meshIdx,
    });
  });

  // Pad BIN chunk to 4-byte boundary
  const binPaddedLen = align4(binOffset);
  if (binPaddedLen > binOffset) {
    binChunks.push(new Uint8Array(binPaddedLen - binOffset));
  }

  const rootNodeIndices = gltfNodes.map((_, i) => i);
  const gltf = {
    asset: {
      version: '2.0',
      generator: 'ReactorRCP Integrated Plant-Loop Pump Studio',
    },
    scene: 0,
    scenes: [
      {
        name: 'ConfiguredPumpAssembly',
        nodes: rootNodeIndices,
      },
    ],
    nodes: gltfNodes,
    meshes: gltfMeshes,
    materials: gltfMaterials,
    accessors: gltfAccessors,
    bufferViews: gltfBufferViews,
  };
  if (binPaddedLen > 0) {
    gltf.buffers = [{ byteLength: binPaddedLen }];
  }

  const encoder = new TextEncoder();
  const jsonBytes = encoder.encode(JSON.stringify(gltf));
  const jsonPaddedLen = align4(jsonBytes.byteLength);

  const totalLen = 12 + 8 + jsonPaddedLen + (binPaddedLen > 0 ? 8 + binPaddedLen : 0);
  const outBuf = new ArrayBuffer(totalLen);
  const dv = new DataView(outBuf);
  const outU8 = new Uint8Array(outBuf);

  // 12-byte GLB header
  dv.setUint32(0, GLB_MAGIC, true);
  dv.setUint32(4, GLB_VERSION, true);
  dv.setUint32(8, totalLen, true);

  // JSON chunk (space-padded with 0x20)
  dv.setUint32(12, jsonPaddedLen, true);
  dv.setUint32(16, CHUNK_JSON, true);
  outU8.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPaddedLen; i++) {
    outU8[20 + i] = 0x20;
  }

  // BIN chunk (zero-padded with 0x00)
  if (binPaddedLen > 0) {
    const binHeaderOff = 20 + jsonPaddedLen;
    dv.setUint32(binHeaderOff, binPaddedLen, true);
    dv.setUint32(binHeaderOff + 4, CHUNK_BIN, true);
    let writeOff = binHeaderOff + 8;
    for (const chunk of binChunks) {
      outU8.set(chunk, writeOff);
      writeOff += chunk.byteLength;
    }
  }

  return outBuf;
}

/**
 * Exports the live configured 3D pump assembly (including procedural valves, barrel, flush system & dial caps)
 * as a binary glTF 2.0 (.glb) file.
 */
export function exportConfiguredGlb(THREE, reactorRoot, filename = 'ReactorRCP_Configured_Pump.glb') {
  const safeName = sanitizeFilename(filename, 'ReactorRCP_Configured_Pump.glb');
  const buf = buildGlbArrayBuffer(THREE, reactorRoot);
  const blob = new Blob([buf], { type: 'model/gltf-binary' });
  triggerBlobDownload(blob, safeName);
  return { byteLength: buf.byteLength, filename: safeName };
}

/**
 * Downloads a formatted JSON engineering specification package covering pump design,
 * piping network hydraulics, and 15-year lifecycle cost analysis.
 */
export function exportPumpSpecJson(
  pumpResult,
  pipingResult = null,
  lccResult = null,
  filename = 'ReactorRCP_Pump_Spec.json'
) {
  const safeName = sanitizeFilename(filename, 'ReactorRCP_Pump_Spec.json');
  const payload = {
    schemaVersion: '1.0',
    generator: 'ReactorRCP Integrated Plant-Loop Pump Studio',
    generatedAt: new Date().toISOString(),
    pump: pumpResult || null,
    piping: pipingResult || null,
    lifecycleCost: lccResult || null,
  };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, safeName);
  return { byteLength: blob.size, filename: safeName };
}

/**
 * Opens a clean print-ready HTML engineering datasheet popup/tab with @media print CSS,
 * H-Q & P&ID SVGs, 12-KPI Scorecard, Piping Hydraulics table, and 15-yr LCC summary.
 */
export function openPrintableDatasheet({
  pumpResult,
  pipingResult = null,
  lccResult = null,
  svgCurveMarkup = '',
  pidSvgMarkup = '',
} = {}) {
  if (!pumpResult || !pumpResult.input) {
    throw new Error('openPrintableDatasheet: pumpResult with input is required');
  }

  const inp = pumpResult.input;
  const stream = pumpResult.stream || {};
  const hyd = pumpResult.hyd || {};
  const reg = pumpResult.regime || {};
  const mech = pumpResult.mech || {};
  const std = mech.standard || {};
  const seal = mech.seal || {};
  const kpis = Array.isArray(mech.kpis) ? mech.kpis : [];
  const summary = mech.summary || {};

  const fNum = (v, d = 2, fallback = '—') => (Number.isFinite(v) ? v.toFixed(d) : fallback);
  const fUsd = (v) =>
    Number.isFinite(v)
      ? `$${Math.round(v).toLocaleString('en-US')}`
      : '—';

  const badgeClass = (status) => {
    if (status === 'pass') return 'badge-pass';
    if (status === 'warn') return 'badge-warn';
    if (status === 'fail') return 'badge-fail';
    return 'badge-na';
  };
  const badgeLabel = (status) => {
    if (status === 'pass') return 'PASS';
    if (status === 'warn') return 'WARN';
    if (status === 'fail') return 'FAIL';
    return 'N/A';
  };

  const kpiRowsHtml = kpis
    .map(
      (k) => `
      <tr>
        <td class="bold">${escapeHtml(k.label)}</td>
        <td class="mono">${escapeHtml(k.valueText)}</td>
        <td class="mono muted">${escapeHtml(k.targetText)}</td>
        <td class="center"><span class="badge ${badgeClass(k.status)}">${badgeLabel(k.status)}</span></td>
        <td class="small muted">${escapeHtml(k.formula)}</td>
        <td class="small">${escapeHtml(k.standardRef)}</td>
      </tr>`
    )
    .join('');

  const extraRegimeRows = Array.isArray(reg.extraRows)
    ? reg.extraRows
        .map(
          ([label, val]) => `
        <div class="kv"><span class="k">${escapeHtml(label)}</span><span class="v mono">${escapeHtml(val)}</span></div>`
        )
        .join('')
    : '';

  const pipingSection =
    pipingResult && pipingResult.enabled !== false
      ? `
    <section class="card">
      <h2>Plant-Loop Piping Network Hydraulics</h2>
      <div class="grid-4">
        <div class="metric"><div class="ml">Staging Mode</div><div class="mv">${escapeHtml(pipingResult.stagingMode || 'single')}</div></div>
        <div class="metric"><div class="ml">Operating Point Q_op</div><div class="mv mono">${fNum(pipingResult.operatingPoint?.qOpTotalM3h, 1)} m³/h</div></div>
        <div class="metric"><div class="ml">Operating Head H_op</div><div class="mv mono">${fNum(pipingResult.operatingPoint?.hOpM, 1)} m</div></div>
        <div class="metric"><div class="ml">Plant NPSHa / Margin</div><div class="mv mono">${fNum(pipingResult.plantNpshaM, 2)} m / ${fNum(pipingResult.npshMarginM, 2)} m</div></div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Parameter</th>
            <th>Value</th>
            <th>Parameter</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Pipe Material</td>
            <td>${escapeHtml(pipingResult.pipeMaterialName || '—')}</td>
            <td>Total Static Head</td>
            <td class="mono">${fNum(pipingResult.hStaticTotalM, 2)} m</td>
          </tr>
          <tr>
            <td>Suction Friction Loss</td>
            <td class="mono">${fNum(pipingResult.suctionLoss?.hfTotalM, 2)} m (V=${fNum(pipingResult.suctionLoss?.velMS, 2)} m/s)</td>
            <td>Discharge Friction Loss</td>
            <td class="mono">${fNum(pipingResult.dischargeLoss?.hfTotalM, 2)} m (V=${fNum(pipingResult.dischargeLoss?.velMS, 2)} m/s)</td>
          </tr>
          <tr>
            <td>Suction Flange P₁</td>
            <td class="mono">${fNum(Number.isFinite(pipingResult.suctionFlangePressPa) ? pipingResult.suctionFlangePressPa / 1e5 : NaN, 2)} bar abs</td>
            <td>Discharge Flange P₂</td>
            <td class="mono">${fNum(Number.isFinite(pipingResult.dischargeFlangePressPa) ? pipingResult.dischargeFlangePressPa / 1e5 : NaN, 2)} bar abs</td>
          </tr>
          <tr>
            <td>Control Mode</td>
            <td>${escapeHtml(pipingResult.controlMode || 'vfd')}</td>
            <td>Throttle Valve Loss</td>
            <td class="mono">${fNum(pipingResult.hValveLossM, 2)} m</td>
          </tr>
        </tbody>
      </table>
    </section>`
      : '';

  const lccSection = lccResult
    ? `
    <section class="card">
      <h2>${escapeHtml(lccResult.projectLifeYr || 15)}-Year Lifecycle Cost (LCC) &amp; Energy Summary</h2>
      <div class="grid-4">
        <div class="metric"><div class="ml">Total LCC (NPV)</div><div class="mv mono">${fUsd(lccResult.totalLccUsd)}</div></div>
        <div class="metric"><div class="ml">CAPEX Share</div><div class="mv mono">${fUsd(lccResult.capexPvUsd)} (${fNum(lccResult.capexPct, 0)}%)</div></div>
        <div class="metric"><div class="ml">Energy Share</div><div class="mv mono">${fUsd(lccResult.energyPvUsd)} (${fNum(lccResult.energyPct, 0)}%)</div></div>
        <div class="metric"><div class="ml">Maintenance Share</div><div class="mv mono">${fUsd(lccResult.maintPvUsd)} (${fNum(lccResult.maintPct, 0)}%)</div></div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>VFD Control</th>
            <th>Valve Throttling</th>
            <th>Savings / Impact</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Annual Energy Consumption</td>
            <td class="mono">${Number.isFinite(lccResult.annualEnergyKwhVfd) ? Math.round(lccResult.annualEnergyKwhVfd).toLocaleString('en-US') : '—'} kWh/yr</td>
            <td class="mono">${Number.isFinite(lccResult.annualEnergyKwhThrottle) ? Math.round(lccResult.annualEnergyKwhThrottle).toLocaleString('en-US') : '—'} kWh/yr</td>
            <td class="mono bold">${Number.isFinite(lccResult.annualEnergySavingsKwh) ? Math.round(lccResult.annualEnergySavingsKwh).toLocaleString('en-US') : '—'} kWh/yr</td>
          </tr>
          <tr>
            <td>Annual Energy Savings / CO₂</td>
            <td class="mono">${fUsd(lccResult.annualEnergyUsd)}/yr</td>
            <td class="mono">${fUsd(lccResult.totalLccNoVfdUsd)} LCC</td>
            <td class="mono bold">${fUsd(lccResult.annualEnergySavingsUsd)}/yr · ${fNum(lccResult.co2AvoidedTonnesYr, 1)} t CO₂/yr</td>
          </tr>
          <tr>
            <td>Total Installed CAPEX</td>
            <td class="mono">${fUsd(lccResult.totalCapexUsd)}</td>
            <td>Simple VFD Payback</td>
            <td class="mono">${fNum(lccResult.vfdPaybackMonths, 1)} months</td>
          </tr>
        </tbody>
      </table>
    </section>`
    : '';

  const chartsSection =
    svgCurveMarkup || pidSvgMarkup
      ? `
    <section class="card charts-row">
      ${svgCurveMarkup ? `<div class="chart-box"><h3>H-Q, Efficiency &amp; System Curve</h3><div class="svg-wrap">${svgCurveMarkup}</div></div>` : ''}
      ${pidSvgMarkup ? `<div class="chart-box"><h3>Plant-Loop P&amp;ID Schematic</h3><div class="svg-wrap">${pidSvgMarkup}</div></div>` : ''}
    </section>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>ReactorRCP Pump Engineering Datasheet</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #f1f5f9;
      line-height: 1.4;
      font-size: 12px;
    }
    .sheet {
      max-width: 1020px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 22px 24px;
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08);
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
      gap: 16px;
    }
    h1 { margin: 0 0 4px 0; font-size: 20px; letter-spacing: -0.02em; }
    h2 { margin: 0 0 10px 0; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #1e3a8a; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    h3 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; }
    .sub { color: #475569; font-size: 11.5px; }
    .print-btn {
      background: #1d4ed8;
      color: #fff;
      border: none;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .print-btn:hover { background: #1e40af; }
    .card { margin-bottom: 16px; page-break-inside: avoid; }
    .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
    .metric { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
    .ml { font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; }
    .mv { font-size: 14px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    .kv-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 14px; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; background: #ffffff; }
    .kv { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px dashed #e2e8f0; padding: 3px 0; }
    .kv .k { color: #64748b; }
    .kv .v { font-weight: 600; color: #0f172a; text-align: right; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: middle; }
    th { background: #f1f5f9; font-weight: 700; color: #1e293b; text-transform: uppercase; font-size: 9.5px; letter-spacing: 0.04em; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .bold { font-weight: 700; }
    .muted { color: #64748b; }
    .small { font-size: 10px; }
    .center { text-align: center; }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-weight: 700; font-size: 9.5px; letter-spacing: 0.04em; }
    .badge-pass { background: #dcfce7; color: #166534; }
    .badge-warn { background: #fef3c7; color: #92400e; }
    .badge-fail { background: #fee2e2; color: #991b1b; }
    .badge-na { background: #e2e8f0; color: #475569; }
    .charts-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .chart-box { border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; background: #0f172a; color: #e2e8f0; }
    .chart-box h3 { color: #cbd5e1; }
    .svg-wrap svg { width: 100%; height: auto; display: block; }
    footer { margin-top: 12px; padding-top: 8px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
    @page { size: A4; margin: 10mm; }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { box-shadow: none; border: none; padding: 0; max-width: none; }
      .print-btn { display: none !important; }
      .chart-box { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .badge { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <header>
      <div>
        <h1>Centrifugal Pump Engineering Datasheet</h1>
        <div class="sub">
          Regime: <strong>${escapeHtml(inp.regime)}</strong> &nbsp;|&nbsp;
          Standard: <strong>${escapeHtml(std.label || inp.standard)}</strong> &nbsp;|&nbsp;
          Fluid: <strong>${escapeHtml(stream.fluidName || inp.fluidId)}</strong> &nbsp;|&nbsp;
          Generated: ${escapeHtml(new Date().toISOString().replace('T', ' ').slice(0, 19))} UTC
        </div>
      </div>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </header>

    <section class="card">
      <h2>Process Duty &amp; Equipment Summary</h2>
      <div class="grid-4">
        <div class="metric"><div class="ml">Rated Flow / BEP</div><div class="mv mono">${fNum(hyd.qM3h, 1)} / ${fNum(hyd.qBepM3h, 1)} m³/h</div></div>
        <div class="metric"><div class="ml">Effective Head</div><div class="mv mono">${fNum(reg.headEffectiveM ?? hyd.headTotalM, 1)} m</div></div>
        <div class="metric"><div class="ml">Governing Power / Motor</div><div class="mv mono">${fNum((reg.governingPowerW ?? hyd.bhpW ?? 0) / 1000, 2)} / ${fNum((inp.motorRatedW || 0) / 1000, 1)} kW</div></div>
        <div class="metric"><div class="ml">Efficiency / Region</div><div class="mv mono">${fNum(reg.effEffectivePct ?? hyd.effPct, 1)}% · ${escapeHtml(hyd.operatingZone || '—')}</div></div>
      </div>
      <div class="kv-grid">
        <div class="kv"><span class="k">Speed / Stages</span><span class="v mono">${escapeHtml(inp.speedRpm)} RPM · ${escapeHtml(inp.stages)} stg</span></div>
        <div class="kv"><span class="k">Impeller D₂ / Trim</span><span class="v mono">${fNum((inp.impellerDiaM || 0) * 1000, 0)} mm (${fNum(hyd.trimPct, 1)}%)</span></div>
        <div class="kv"><span class="k">Nozzles DN₁ × DN₂</span><span class="v mono">DN${Math.round((inp.suctionPipeIdM || 0) * 1000)} × DN${Math.round((inp.dischargePipeIdM || 0) * 1000)}</span></div>
        <div class="kv"><span class="k">Suction P₁ / T₁</span><span class="v mono">${fNum((stream.pressurePa ?? inp.suctionPressPa ?? 0) / 1e5, 2)} bar · ${fNum((stream.temperatureK ?? inp.tempSuctionK ?? 298.15) - 273.15, 1)} °C</span></div>
        <div class="kv"><span class="k">Discharge P₂</span><span class="v mono">${fNum((reg.dischargePressPa ?? hyd.dischargePressPa ?? 0) / 1e5, 2)} bar abs</span></div>
        <div class="kv"><span class="k">Density / Viscosity</span><span class="v mono">${fNum(stream.densityKgM3, 1)} kg/m³ · ${fNum((stream.dynamicViscosityPaS || 0) * 1000, 2)} cP</span></div>
        <div class="kv"><span class="k">API 682 Flush Plan</span><span class="v">${escapeHtml(seal.api682Plan || '—')}</span></div>
        <div class="kv"><span class="k">Shaft Mat / Ø</span><span class="v mono">${escapeHtml(inp.shaftMat)} · ${fNum((inp.shaftDiaSealM || 0) * 1000, 1)} mm</span></div>
        <div class="kv"><span class="k">NPSHa / NPSHr</span><span class="v mono">${fNum(hyd.npshaM, 2)} / ${fNum(hyd.npshrM, 2)} m</span></div>
        ${extraRegimeRows}
      </div>
    </section>

    ${chartsSection}

    <section class="card">
      <h2>12-KPI Engineering Gate Scorecard (${escapeHtml(summary.passCount ?? 0)} Pass · ${escapeHtml(summary.warnCount ?? 0)} Warn · ${escapeHtml(summary.failCount ?? 0)} Fail)</h2>
      <table>
        <thead>
          <tr>
            <th>KPI Gate</th>
            <th>Calculated Value</th>
            <th>Acceptance Target</th>
            <th class="center">Status</th>
            <th>Equation</th>
            <th>Standard Ref</th>
          </tr>
        </thead>
        <tbody>${kpiRowsHtml}</tbody>
      </table>
    </section>

    ${pipingSection}
    ${lccSection}

    <footer>
      <span>ReactorRCP Integrated Plant-Loop Pump Studio</span>
      <span>Note: Preliminary engineering sizing report — verify final vendor curves &amp; API/ASME compliance prior to procurement.</span>
    </footer>
  </div>
</body>
</html>`;

  const win = typeof window !== 'undefined' ? window.open('', '_blank', 'width=1120,height=840') : null;
  if (win && win.document) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    return { opened: true, fallbackUsed: false };
  }

  // Fallback if popup blocker prevents opening a new tab
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, 'ReactorRCP_Pump_Datasheet.html');
  return { opened: false, fallbackUsed: true };
}

/**
 * Encodes pump and piping input configs into compact URLSearchParams for shareable links.
 */
export function encodeConfigToQueryParams(pumpInput = {}, pipingInput = {}) {
  const params = new URLSearchParams();
  params.set('p_cfg', '1');

  const put = (key, val) => {
    if (val === undefined || val === null || val === '') return;
    if (typeof val === 'number' && !Number.isFinite(val)) return;
    params.set(key, String(val));
  };

  const p = pumpInput || {};
  const pn = pipingInput || {};

  put('regime', p.regime);
  put('std', p.standard);
  put('fluid', p.fluidId);
  if (Number.isFinite(p.flowRatedM3S)) put('flow', (p.flowRatedM3S * 3600).toFixed(2));
  if (Number.isFinite(p.suctionPressPa)) put('P1', (p.suctionPressPa / 1e5).toFixed(3));
  if (Number.isFinite(p.tempSuctionK)) put('T1', (p.tempSuctionK - 273.15).toFixed(2));
  if (Number.isFinite(p.speedRpm)) put('N', Math.round(p.speedRpm));
  if (Number.isFinite(p.stages)) put('stages', Math.round(p.stages));
  if (Number.isFinite(p.impellerDiaM)) put('D2', Math.round(p.impellerDiaM * 1000));
  if (Number.isFinite(p.suctionPipeIdM)) put('DN1', Math.round(p.suctionPipeIdM * 1000));
  if (Number.isFinite(p.dischargePipeIdM)) put('DN2', Math.round(p.dischargePipeIdM * 1000));
  if (Number.isFinite(p.motorRatedW)) put('motor', Number((p.motorRatedW / 1000).toFixed(2)));
  if (Number.isFinite(p.shaftDiaSealM)) put('shaft', Number((p.shaftDiaSealM * 1000).toFixed(1)));
  put('mat', p.shaftMat);
  put('seal', p.sealFacePair);
  put('shell', p.containmentShell);
  if (Number.isFinite(p.cwMassFrac)) put('cw', Number(p.cwMassFrac.toFixed(3)));
  if (Number.isFinite(p.d50Microns)) put('d50', Math.round(p.d50Microns));
  if (Number.isFinite(p.dischargeTargetPressPa)) put('p2', (p.dischargeTargetPressPa / 1e5).toFixed(2));

  put('staging', pn.stagingMode);
  put('pipe', pn.pipeMaterial);
  if (Number.isFinite(pn.sourcePressBarAbs)) put('ps', Number(pn.sourcePressBarAbs.toFixed(2)));
  if (Number.isFinite(pn.suctionStaticHeadM)) put('zs', Number(pn.suctionStaticHeadM.toFixed(2)));
  if (Number.isFinite(pn.suctionLengthM)) put('ls', Number(pn.suctionLengthM.toFixed(1)));
  if (Number.isFinite(pn.destPressBarAbs)) put('pd', Number(pn.destPressBarAbs.toFixed(2)));
  if (Number.isFinite(pn.dischargeStaticElevM)) put('zd', Number(pn.dischargeStaticElevM.toFixed(2)));
  if (Number.isFinite(pn.dischargeLengthM)) put('ld', Number(pn.dischargeLengthM.toFixed(1)));
  put('ctrl', pn.controlMode);
  if (Number.isFinite(pn.controlValveOpenPct)) put('cv', Number(pn.controlValveOpenPct.toFixed(1)));

  return params;
}

/**
 * Decodes URL query params produced by encodeConfigToQueryParams into SI override objects.
 * Returns null if `p_cfg` is absent.
 */
export function decodeConfigFromQueryParams(searchParams) {
  let sp;
  if (searchParams instanceof URLSearchParams) {
    sp = searchParams;
  } else if (typeof searchParams === 'string') {
    sp = new URLSearchParams(searchParams.startsWith('?') ? searchParams.slice(1) : searchParams);
  } else if (searchParams && typeof searchParams === 'object') {
    sp = new URLSearchParams(searchParams);
  } else {
    return null;
  }

  const flag = sp.get('p_cfg');
  if (flag !== '1' && flag !== 'true') return null;

  const getNum = (key) => {
    const raw = sp.get(key);
    if (raw === null || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const getStr = (key) => {
    const raw = sp.get(key);
    return raw !== null && raw !== '' ? raw : null;
  };

  const pumpOverrides = {};
  const pipingOverrides = {};

  const regime = getStr('regime');
  if (regime) pumpOverrides.regime = regime;
  const std = getStr('std');
  if (std) pumpOverrides.standard = std;
  const fluid = getStr('fluid');
  if (fluid) pumpOverrides.fluidId = fluid;

  const flow = getNum('flow');
  if (flow !== null && flow > 0) pumpOverrides.flowRatedM3S = flow / 3600;
  const p1 = getNum('P1');
  if (p1 !== null && p1 > 0) pumpOverrides.suctionPressPa = p1 * 1e5;
  const t1 = getNum('T1');
  if (t1 !== null && t1 > -273) pumpOverrides.tempSuctionK = t1 + 273.15;
  const rpm = getNum('N');
  if (rpm !== null && rpm > 0) pumpOverrides.speedRpm = rpm;
  const stages = getNum('stages');
  if (stages !== null && stages >= 1) pumpOverrides.stages = Math.round(stages);
  const d2 = getNum('D2');
  if (d2 !== null && d2 > 0) pumpOverrides.impellerDiaM = d2 / 1000;
  const dn1 = getNum('DN1');
  if (dn1 !== null && dn1 > 0) pumpOverrides.suctionPipeIdM = dn1 / 1000;
  const dn2 = getNum('DN2');
  if (dn2 !== null && dn2 > 0) pumpOverrides.dischargePipeIdM = dn2 / 1000;
  const motor = getNum('motor');
  if (motor !== null && motor > 0) pumpOverrides.motorRatedW = motor * 1000;
  const shaft = getNum('shaft');
  if (shaft !== null && shaft > 0) pumpOverrides.shaftDiaSealM = shaft / 1000;

  const mat = getStr('mat');
  if (mat) pumpOverrides.shaftMat = mat;
  const seal = getStr('seal');
  if (seal) pumpOverrides.sealFacePair = seal;
  const shell = getStr('shell');
  if (shell) pumpOverrides.containmentShell = shell;

  const cw = getNum('cw');
  if (cw !== null && cw >= 0 && cw <= 0.9) pumpOverrides.cwMassFrac = cw;
  const d50 = getNum('d50');
  if (d50 !== null && d50 > 0) pumpOverrides.d50Microns = d50;
  const p2 = getNum('p2');
  if (p2 !== null && p2 > 0) pumpOverrides.dischargeTargetPressPa = p2 * 1e5;

  const staging = getStr('staging');
  if (staging) pipingOverrides.stagingMode = staging;
  const pipe = getStr('pipe');
  if (pipe) pipingOverrides.pipeMaterial = pipe;
  const ps = getNum('ps');
  if (ps !== null) pipingOverrides.sourcePressBarAbs = ps;
  const zs = getNum('zs');
  if (zs !== null) pipingOverrides.suctionStaticHeadM = zs;
  const ls = getNum('ls');
  if (ls !== null && ls >= 0) pipingOverrides.suctionLengthM = ls;
  const pd = getNum('pd');
  if (pd !== null) pipingOverrides.destPressBarAbs = pd;
  const zd = getNum('zd');
  if (zd !== null) pipingOverrides.dischargeStaticElevM = zd;
  const ld = getNum('ld');
  if (ld !== null && ld >= 0) pipingOverrides.dischargeLengthM = ld;
  const ctrl = getStr('ctrl');
  if (ctrl) pipingOverrides.controlMode = ctrl;
  const cv = getNum('cv');
  if (cv !== null && cv >= 0 && cv <= 100) pipingOverrides.controlValveOpenPct = cv;

  return { pumpOverrides, pipingOverrides };
}
