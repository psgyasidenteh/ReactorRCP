/**
 * Parametric Real-Time 3D Pump Morpher & Procedural Engineering Hardware Generator.
 *
 * Operates in the GLB's native CAD millimeter space (inside `reactorRoot.children[0]`):
 *   +X = shaft axis (suction -150..0, casing 0..176, cover 126..210, bracket 210..306, motor 306..718.8)
 *    Y = lateral (0 = shaft CL, -Y = camera-facing front / terminal box, +Y = rear utility deck)
 *   +Z = vertical UP (0 = pump feet / skid top, 26.6 = motor feet, 160 = shaft CL, -90..0 = skid, -96..-90 = vib pads)
 *
 * Every reconfiguration restores baseline node transforms FIRST so repeated Wizard runs
 * never drift, float, or compound scale errors.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const SEAL_HIDE_PREFIXES = ['Mechanical_Seal', 'Seal_'];
const MOTOR_SCALE_IGNORE = new Set(['Pump_Shaft', 'Shaft_Key', 'Motor_NDE_Fan_Shaft']);

function isInsideNodePrefix(obj, prefix) {
  let cur = obj;
  while (cur) {
    if (cur.name && cur.name.startsWith(prefix)) return true;
    cur = cur.parent;
  }
  return false;
}

function disposeGroup(group) {
  if (!group) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  group.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) geometries.add(child.geometry);
      const matList = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of matList) {
        if (!m) continue;
        materials.add(m);
        if (m.map) textures.add(m.map);
        if (m.emissiveMap) textures.add(m.emissiveMap);
        if (m.alphaMap) textures.add(m.alphaMap);
        if (m.bumpMap) textures.add(m.bumpMap);
        if (m.normalMap) textures.add(m.normalMap);
        if (m.roughnessMap) textures.add(m.roughnessMap);
        if (m.metalnessMap) textures.add(m.metalnessMap);
      }
    }
  });
  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}

export function capturePumpBaseline(reactorRoot, namedNodes) {
  if (!reactorRoot) return null;
  const nodes = {};
  const mats = new Map();

  for (const [name, obj] of Object.entries(namedNodes)) {
    nodes[name] = {
      pos: obj.position.clone(),
      scale: obj.scale.clone(),
      visible: obj.visible,
    };
  }

  reactorRoot.traverse((obj) => {
    if (obj.isMesh && obj.material && !Array.isArray(obj.material)) {
      if (!mats.has(obj.uuid)) {
        mats.set(obj.uuid, {
          color: obj.material.color ? obj.material.color.getHex() : null,
          metalness: obj.material.metalness,
          roughness: obj.material.roughness,
          transparent: obj.material.transparent,
          opacity: obj.material.opacity,
          depthWrite: obj.material.depthWrite,
        });
      }
    }
  });

  const baseline = {
    nodes,
    mats,
    auxNodeNames: [],
    auxRotors: [],
  };
  reactorRoot.userData.pumpBaseline = baseline;
  return baseline;
}

function restoreBaseline(reactorRoot, namedNodes, basePos, rotatingPumpMeshes) {
  const baseline = reactorRoot.userData.pumpBaseline;
  if (!baseline) return null;

  // Remove previous procedural auxiliary group
  const cadRoot = reactorRoot.children[0] || reactorRoot;
  const prevAux = cadRoot.getObjectByName('Pump_Configured_Aux');
  if (prevAux) {
    cadRoot.remove(prevAux);
    disposeGroup(prevAux);
  }
  for (const nm of baseline.auxNodeNames) {
    delete namedNodes[nm];
    delete basePos[nm];
  }
  baseline.auxNodeNames = [];

  if (baseline.auxRotors.length && rotatingPumpMeshes) {
    const rotorSet = new Set(baseline.auxRotors);
    for (let i = rotatingPumpMeshes.length - 1; i >= 0; i--) {
      if (rotorSet.has(rotatingPumpMeshes[i])) rotatingPumpMeshes.splice(i, 1);
    }
    baseline.auxRotors = [];
  }

  for (const [name, snap] of Object.entries(baseline.nodes)) {
    const obj = namedNodes[name];
    if (!obj) continue;
    obj.position.copy(snap.pos);
    obj.scale.copy(snap.scale);
    obj.visible = snap.visible;
    basePos[name] = { x: snap.pos.x, y: snap.pos.y, z: snap.pos.z };
  }

  reactorRoot.traverse((obj) => {
    const ms = baseline.mats.get(obj.uuid);
    if (ms && obj.material) {
      if (ms.color !== null && obj.material.color) obj.material.color.setHex(ms.color);
      if (ms.metalness !== undefined) obj.material.metalness = ms.metalness;
      if (ms.roughness !== undefined) obj.material.roughness = ms.roughness;
      obj.material.transparent = ms.transparent;
      obj.material.opacity = ms.opacity;
      obj.material.depthWrite = ms.depthWrite;
    }
  });

  return baseline;
}

function makeMat(THREE, color, metalness, roughness, clipPlane, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    clippingPlanes: clipPlane ? [clipPlane] : [],
    ...extra,
  });
}

function tagMesh(mesh, info, isShell = false) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (info) mesh.userData.partInfo = info;
  if (isShell) mesh.userData.isShell = true;
  return mesh;
}

function buildGaugeMesh(THREE, radius, clipPlane, info) {
  const g = new THREE.Group();
  const caseMat = makeMat(THREE, 0xbec5cf, 0.72, 0.25, clipPlane);
  const dialCanvas = document.createElement('canvas');
  dialCanvas.width = 128;
  dialCanvas.height = 128;
  const ctx = dialCanvas.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const ang = (Math.PI * 0.75) + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(ang) * 44, 64 + Math.sin(ang) * 44);
    ctx.lineTo(64 + Math.cos(ang) * 55, 64 + Math.sin(ang) * 55);
    ctx.strokeStyle = i >= 8 ? '#dc2626' : '#0f172a';
    ctx.lineWidth = i % 2 === 0 ? 3.5 : 2;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(94, 42);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(64, 64, 7, 0, Math.PI * 2);
  ctx.fill();
  const dialTex = new THREE.CanvasTexture(dialCanvas);
  const dialMat = new THREE.MeshBasicMaterial({ map: dialTex, clippingPlanes: clipPlane ? [clipPlane] : [] });

  const body = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 16, 24), caseMat), info);
  g.add(body);
  const face = tagMesh(new THREE.Mesh(new THREE.CircleGeometry(radius * 0.88, 24), dialMat), info);
  face.rotation.x = -Math.PI / 2;
  face.position.y = 8.4;
  g.add(face);
  // Orient dial toward camera (-Y in CAD space)
  g.rotation.x = Math.PI / 2;
  return g;
}

function pickGaugeFullScaleBar(pBar) {
  const target = Math.max(2.0, Math.abs(pBar || 0) * 1.45);
  const steps = [4, 6, 10, 16, 25, 40, 60, 100, 160, 250, 400];
  for (const s of steps) {
    if (s >= target) return s;
  }
  return Math.ceil(target / 100) * 100;
}

function buildLiveGaugeDialCap(THREE, { radius, tag, pressureBar, fullScaleBar, clipPlane, info }) {
  const scaleMax = fullScaleBar || pickGaugeFullScaleBar(pressureBar);
  const pVal = Number.isFinite(pressureBar) ? pressureBar : 0;
  const frac = clamp(pVal / scaleMax, 0, 1);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const cx = 128;
  const cy = 128;

  // Background dial face
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Outer bezel ring
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Subtle green normal arc & red high-pressure arc
  const angStart = Math.PI * 0.75;
  const angSweep = Math.PI * 1.5;
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(cx, cy, 98, angStart, angStart + angSweep * 0.8);
  ctx.stroke();
  ctx.strokeStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(cx, cy, 98, angStart + angSweep * 0.8, angStart + angSweep);
  ctx.stroke();

  // Vacuum / negative alert indicator
  if (pVal < 0) {
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 114, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Scale ticks
  const majorTicks = 5;
  const totalTicks = 20;
  for (let i = 0; i <= totalTicks; i++) {
    const t = i / totalTicks;
    const ang = angStart + t * angSweep;
    const isMajor = i % (totalTicks / majorTicks) === 0;
    const rIn = isMajor ? 74 : 84;
    const rOut = 104;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
    ctx.lineTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
    ctx.strokeStyle = t >= 0.8 ? '#dc2626' : '#0f172a';
    ctx.lineWidth = isMajor ? 5 : 2.5;
    ctx.stroke();

    if (isMajor) {
      const valLabel = Math.round(scaleMax * t);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(valLabel), cx + Math.cos(ang) * 56, cy + Math.sin(ang) * 56);
    }
  }

  // Tag & unit label
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(tag, cx, 78);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('bar abs', cx, 100);

  // Digital numeric readout pill
  const readoutText = Math.abs(pVal) >= 100 ? pVal.toFixed(0) : Math.abs(pVal) >= 10 ? pVal.toFixed(1) : pVal.toFixed(2);
  ctx.fillStyle = pVal < 0 ? '#991b1b' : '#0f172a';
  ctx.beginPath();
  ctx.roundRect(cx - 56, 168, 112, 42, 8);
  ctx.fill();
  ctx.fillStyle = pVal < 0 ? '#fecaca' : '#38bdf8';
  ctx.font = 'bold 26px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(readoutText, cx, 190);

  // Tapered red indicator needle (-135° at 0 -> +135° at fullScale)
  const needleAng = angStart + frac * angSweep;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(needleAng);
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-22, -6);
  ctx.lineTo(86, -2.5);
  ctx.lineTo(86, 2.5);
  ctx.lineTo(-22, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Center cap pin
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  const dialTex = new THREE.CanvasTexture(canvas);
  if (THREE.SRGBColorSpace && 'colorSpace' in dialTex) {
    dialTex.colorSpace = THREE.SRGBColorSpace;
  }
  dialTex.needsUpdate = true;

  const cap = new THREE.Group();
  const bezelGeo = new THREE.CylinderGeometry(radius + 1.4, radius + 1.4, 1.8, 32);
  // CylinderGeometry axis Y already points along CAD Y (toward -Y / +Y)
  const bezelMat = makeMat(THREE, 0x1e293b, 0.72, 0.30, clipPlane);
  const bezel = tagMesh(new THREE.Mesh(bezelGeo, bezelMat), info);
  bezel.position.y = 0.7;
  cap.add(bezel);

  // CircleGeometry normal is +Z; rotateX(+PI/2) maps normal -> -Y (camera), +u -> +X, +v -> +Z
  const faceGeo = new THREE.CircleGeometry(radius, 32);
  faceGeo.rotateX(Math.PI / 2);
  const faceMat = new THREE.MeshBasicMaterial({
    map: dialTex,
    clippingPlanes: clipPlane ? [clipPlane] : [],
  });
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.position.y = -0.35;
  face.userData.partInfo = info;
  cap.add(face);

  return cap;
}

export function applyPump3DConfiguration({
  THREE,
  reactorRoot,
  namedNodes,
  basePos,
  rotatingPumpMeshes,
  result,
  pipingResult = null,
  options = {},
  clipPlane,
  xray = false,
}) {
  if (!reactorRoot || !result || !result.input) return null;
  if (!reactorRoot.userData.pumpBaseline) {
    capturePumpBaseline(reactorRoot, namedNodes);
  }

  const baseline = restoreBaseline(reactorRoot, namedNodes, basePos, rotatingPumpMeshes);
  if (!baseline) return null;

  const cadRoot = reactorRoot.children[0] || reactorRoot;
  const inp = result.input;
  const regime = inp.regime || 'chemical-oh';
  const api682Plan = result.mech?.seal?.api682Plan || 'Plan 11';

  const stages = clamp(Math.round(inp.stages || 1), 1, 8);
  const stagePitch = 56;
  const axialExt = (stages - 1) * stagePitch;
  const d2Scale = clamp((inp.impellerDiaM || 0.200) / 0.200, 0.78, 1.22);
  const sCasing = 1 + (d2Scale - 1) * 0.65;
  const sDN1 = clamp((inp.suctionPipeIdM || 0.080) / 0.080, 0.74, 1.42);
  const sDN2 = clamp((inp.dischargePipeIdM || 0.050) / 0.050, 0.74, 1.45);
  const motorKW = Math.max(3, (inp.motorRatedW || 7500) / 1000);
  const motorScaleX = clamp(Math.pow(motorKW / 7.5, 0.20), 0.88, 1.52);
  const motorScaleRad = clamp(Math.pow(motorKW / 7.5, 0.15), 0.90, 1.35);
  const shaftRadScale = clamp((inp.shaftDiaSealM || 0.035) / 0.035, 0.85, 1.55);

  // Exact foot elevations to guarantee zero floating parts
  const zCasingFoot = 160 * (1 - sCasing);
  const zMotorFoot = 160 - (160 - 26.6) * motorScaleRad;
  const zSkidTop = Math.min(zCasingFoot, zMotorFoot - 8);
  const skidEndX = Math.max(665, 306 + axialExt + 412.8 * motorScaleX - 38);
  const skidScaleX = (skidEndX - 15) / 650;
  const skidScaleY = Math.max(1.0, motorScaleRad * 0.96);

  const scaleAboutPivot = (name, sx, sy, sz, px, py, pz, dx = 0, dy = 0, dz = 0) => {
    const obj = namedNodes[name];
    const snap = baseline.nodes[name];
    if (!obj || !snap) return;
    obj.scale.set(snap.scale.x * sx, snap.scale.y * sy, snap.scale.z * sz);
    obj.position.set(
      px + (snap.pos.x - px) * sx + dx,
      py + (snap.pos.y - py) * sy + dy,
      pz + (snap.pos.z - pz) * sz + dz
    );
    basePos[name] = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
  };

  // Scale wet-end components around shaft centerline (100, 0, 160)
  for (const name of Object.keys(baseline.nodes)) {
    const obj = namedNodes[name];
    if (!obj || !obj.isMesh) continue;

    // 1. Wet-end stationary front
    if (
      name === 'Pump_Casing' ||
      name === 'Plug_Drain' ||
      name === 'Plug_Suction_Prime' ||
      name === 'Plug_Discharge_Vent' ||
      name.startsWith('Pump_Anchor_Bolt')
    ) {
      scaleAboutPivot(name, 1, sCasing, sCasing, 100, 0, 160);
      continue;
    }

    // 2. Impeller & Wear Rings
    if (
      name === 'Impeller' ||
      name === 'Impeller_Fastener' ||
      name === 'Impeller_Key' ||
      name === 'Wear_Ring_Front' ||
      name === 'Wear_Ring_Rear'
    ) {
      scaleAboutPivot(name, 1, d2Scale, d2Scale, 100, 0, 160);
      continue;
    }

    // 3. Rear Case Cover & Cover Bolts (shift +axialExt)
    if (
      name === 'Case_Cover' ||
      name === 'O_Ring_Casing' ||
      name === 'Plug_Seal_Flush' ||
      name.startsWith('Case_Cover_Bolt') ||
      name.startsWith('Case_Cover_Jackscrew')
    ) {
      scaleAboutPivot(name, 1, sCasing, sCasing, 100, 0, 160, axialExt, 0, 0);
      continue;
    }

    // 4. Mechanical Seal Stack & Sleeve
    if (SEAL_HIDE_PREFIXES.some((p) => name.startsWith(p)) || name === 'Shaft_Sleeve' || name === 'Sleeve_ORing') {
      if (regime === 'vertical-sealless' && SEAL_HIDE_PREFIXES.some((p) => name.startsWith(p))) {
        obj.visible = false;
      } else {
        scaleAboutPivot(name, 1, shaftRadScale * 0.6 + 0.4, shaftRadScale * 0.6 + 0.4, 150, 0, 160, axialExt, 0, 0);
      }
      continue;
    }

    // 5. Lantern Bracket (replaced by closed Mag-Drive Bell in vertical-sealless mode)
    if (name === 'Motor_Bracket' || name.startsWith('Bracket_Bolt')) {
      if (regime === 'vertical-sealless') {
        obj.visible = false;
      } else {
        const sBrk = 1 + (motorScaleRad - 1) * 0.45;
        scaleAboutPivot(name, 1, sBrk, sBrk, 306, 0, 160, axialExt, 0, 0);
      }
      continue;
    }

    // 6. Pump Shaft & Shaft Key (spans from impeller eye X=95 into motor)
    if (name === 'Pump_Shaft' || name === 'Shaft_Key') {
      const sX = (465 + axialExt + 200 * (motorScaleX - 1)) / 465;
      scaleAboutPivot(name, sX, shaftRadScale, shaftRadScale, 95, 0, 160);
      continue;
    }

    // 7. Motor Fan Shaft extension inside motor
    if (name === 'Motor_NDE_Fan_Shaft') {
      scaleAboutPivot(name, motorScaleX, shaftRadScale, shaftRadScale, 306, 0, 160, axialExt, 0, 0);
      continue;
    }

    // 8. TEFC Motor & Mounting Bolts (GLTFLoader strips ':' so match prefix)
    if (
      !MOTOR_SCALE_IGNORE.has(name) &&
      (isInsideNodePrefix(obj, '04_TEFC_Motor_213_5JP') ||
        isInsideNodePrefix(obj, '4a_Motor_Frame') ||
        isInsideNodePrefix(obj, '4b_Motor_Internal') ||
        isInsideNodePrefix(obj, '4c_Motor_Bearings') ||
        isInsideNodePrefix(obj, '4d_Motor_Terminal') ||
        name.startsWith('Motor_CFlange_Bolt') ||
        name.startsWith('Motor_Anchor_Bolt'))
    ) {
      scaleAboutPivot(name, motorScaleX, motorScaleRad, motorScaleRad, 306, 0, 160, axialExt, 0, 0);
      continue;
    }

    // 9. Suction Flange, Gasket & Gauge
    if (name === 'Suction_Companion_Flange' || name === 'Suction_Gasket_DN1' || name.startsWith('Suction_Flange_Bolt')) {
      scaleAboutPivot(name, 1, sDN1, sDN1, 0, 0, 160);
      continue;
    }
    if (name.startsWith('Suction_Gauge')) {
      scaleAboutPivot(name, 1, 1, 1, 0, 0, 160, 0, 0, (sDN1 - 1) * 78);
      continue;
    }

    // 10. Discharge Flange, Gasket & Gauge
    if (name === 'Discharge_Companion_Flange' || name === 'Discharge_Gasket_DN2' || name.startsWith('Discharge_Flange_Bolt')) {
      scaleAboutPivot(name, sDN2, sDN2, 1, 100, 0, 363.2, 0, 0, (sCasing - 1) * 200);
      continue;
    }
    if (name.startsWith('Discharge_Gauge')) {
      scaleAboutPivot(name, 1, 1, 1, 100, 0, 363.2, 0, -(sDN2 - 1) * 44, (sCasing - 1) * 200);
      continue;
    }

    // 11. Skid Baseplate, Motor Risers & Anti-Vibration Pads
    if (name === 'Skid_Baseplate') {
      scaleAboutPivot(name, skidScaleX, skidScaleY, 1, 15, 0, 0, 0, 0, zSkidTop);
      continue;
    }
    if (name === 'Skid_Motor_Riser_PosY' || name === 'Skid_Motor_Riser_NegY') {
      const zRiserS = Math.max(0.25, (zMotorFoot - zSkidTop) / 26.6);
      scaleAboutPivot(name, motorScaleX, motorScaleRad, zRiserS, 306, 0, 0, axialExt, 0, zSkidTop);
      continue;
    }
    if (name === 'Skid_VibPad_1' || name === 'Skid_VibPad_3') {
      const dyPad = name === 'Skid_VibPad_3' ? (skidScaleY - 1) * 145 : -(skidScaleY - 1) * 145;
      scaleAboutPivot(name, 1, 1, 1, 0, 0, 0, 0, dyPad, zSkidTop);
      continue;
    }
    if (name === 'Skid_VibPad_2' || name === 'Skid_VibPad_4') {
      const dyPad = name === 'Skid_VibPad_4' ? (skidScaleY - 1) * 145 : -(skidScaleY - 1) * 145;
      scaleAboutPivot(name, 1, 1, 1, 0, 0, 0, skidEndX - 665, dyPad, zSkidTop);
      continue;
    }
  }

  // Wet-End Metallurgy Finish
  let casingHex = null;
  let casingMetal = 0.25;
  let casingRough = 0.44;
  if (regime === 'slurry') {
    const met = (result.regime.slurry?.metallurgy || '').toLowerCase();
    if (met.includes('elastomer')) { casingHex = 0x2d5a5e; casingMetal = 0.14; casingRough = 0.56; }
    else if (met.includes('ni-hard')) { casingHex = 0x383e49; casingMetal = 0.46; casingRough = 0.36; }
    else { casingHex = 0x4b5668; casingMetal = 0.48; casingRough = 0.34; }
  } else if (regime === 'compressible-liquid') {
    casingHex = 0x3e4d5e; casingMetal = 0.44; casingRough = 0.34;
  } else if (regime === 'multistage-bb') {
    casingHex = 0x233c63; casingMetal = 0.30; casingRough = 0.40;
  } else if (regime === 'vertical-sealless') {
    casingHex = 0x1f4d5e; casingMetal = 0.28; casingRough = 0.38;
  }

  if (casingHex !== null) {
    for (const nm of ['Pump_Casing', 'Case_Cover']) {
      const obj = namedNodes[nm];
      if (obj?.isMesh && obj.material?.color) {
        obj.material.color.setHex(casingHex);
        obj.material.metalness = casingMetal;
        obj.material.roughness = casingRough;
      }
    }
  }

  // Create fresh auxiliary procedural engineering hardware group
  const pumpAuxGroup = new THREE.Group();
  pumpAuxGroup.name = 'Pump_Configured_Aux';
  cadRoot.add(pumpAuxGroup);

  const auxExplodeDeltas = {};
  const registerAuxSub = (subGroup, explodeDelta) => {
    pumpAuxGroup.add(subGroup);
    namedNodes[subGroup.name] = subGroup;
    basePos[subGroup.name] = { x: subGroup.position.x, y: subGroup.position.y, z: subGroup.position.z };
    baseline.auxNodeNames.push(subGroup.name);
    if (explodeDelta) auxExplodeDeltas[subGroup.name] = explodeDelta;
  };

  const steelMat = makeMat(THREE, 0xcbd5e1, 0.72, 0.28, clipPlane);
  const darkBoltMat = makeMat(THREE, 0x334155, 0.65, 0.35, clipPlane);
  const brassMat = makeMat(THREE, 0xd4a64e, 0.78, 0.28, clipPlane);
  const shellHex = casingHex !== null ? casingHex : 0x1d4ed8;
  const bodyMat = makeMat(THREE, shellHex, casingMetal, casingRough, clipPlane);

  // A. Pump Foot Support Pedestals (guarantees ZERO floating pump feet when larger motor lowers skid)
  if (zCasingFoot - zSkidTop > 1.5) {
    const pedGroup = new THREE.Group();
    pedGroup.name = 'Aux_Skid_Pedestals';
    const pedH = zCasingFoot - zSkidTop;
    const pedInfo = {
      tag: 'SKID · RISER PEDESTALS',
      title: 'Machined Pump Foot Elevation Pedestals',
      spec: `Height ${pedH.toFixed(1)} mm · Centers Casing Axis to ${Math.round(motorKW)} kW Motor Frame`,
    };
    const pedMat = makeMat(THREE, 0x475569, 0.38, 0.48, clipPlane);
    for (const sgn of [-1, 1]) {
      const box = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(118, 62 * sCasing, pedH), pedMat), pedInfo);
      box.position.set(88, sgn * 100 * sCasing, zSkidTop + pedH / 2);
      pedGroup.add(box);
    }
    registerAuxSub(pedGroup, { dx: 120, dy: 0, dz: -135, lift: 0 });
  }

  // B. Multistage Barrel / Interstage Diffuser Stack / Double-Suction Collar
  if (stages > 1 || inp.doubleSuctionFirstStage) {
    const msGroup = new THREE.Group();
    msGroup.name = 'Aux_Multistage_Barrel';
    const isCO2 = regime === 'compressible-liquid';
    const msInfo = {
      tag: isCO2 ? 'BB5 · FORGED BARREL' : `BB · ${stages}-STAGE STACK`,
      title: isCO2 ? 'API 610 BB5 Forged Outer Barrel Casing' : `${stages}-Stage Interstage Diffuser Rings & Tie-Bolts`,
      spec: `${stages} Stages · Pitch ${stagePitch} mm · Axial Span +${axialExt} mm · ${inp.voluteType} Volute`,
    };

    if (stages > 1) {
      // Interstage diffuser rings
      const rOuter = 131 * sCasing;
      for (let i = 1; i < stages; i++) {
        const xRing = 148 + (i - 0.5) * stagePitch;
        const ringGeo = new THREE.CylinderGeometry(rOuter, rOuter, stagePitch - 5, 36);
        ringGeo.rotateZ(Math.PI / 2);
        const ring = tagMesh(new THREE.Mesh(ringGeo, bodyMat), msInfo, isCO2);
        ring.position.set(xRing, 0, 160);
        msGroup.add(ring);

        // Raised flange sealing lip
        const lipGeo = new THREE.CylinderGeometry(rOuter + 8, rOuter + 8, 9, 36);
        lipGeo.rotateZ(Math.PI / 2);
        const lip = tagMesh(new THREE.Mesh(lipGeo, steelMat), msInfo, isCO2);
        lip.position.set(xRing + stagePitch * 0.44, 0, 160);
        msGroup.add(lip);
      }

      // 8 Heavy Axial Tie-Bolts + Hex Nuts
      const rBolt = (isCO2 ? 156 : 140) * sCasing;
      const boltLen = axialExt + 72;
      for (let b = 0; b < 8; b++) {
        const ang = (b / 8) * Math.PI * 2 + Math.PI / 8;
        const by = Math.cos(ang) * rBolt;
        const bz = 160 + Math.sin(ang) * rBolt;
        const rodGeo = new THREE.CylinderGeometry(isCO2 ? 8.5 : 6.2, isCO2 ? 8.5 : 6.2, boltLen, 10);
        rodGeo.rotateZ(Math.PI / 2);
        const rod = tagMesh(new THREE.Mesh(rodGeo, darkBoltMat), msInfo);
        rod.position.set(148 + axialExt / 2, by, bz);
        msGroup.add(rod);

        for (const xNut of [118, 178 + axialExt]) {
          const nutGeo = new THREE.CylinderGeometry(isCO2 ? 13 : 10, isCO2 ? 13 : 10, 10, 6);
          nutGeo.rotateZ(Math.PI / 2);
          const nut = tagMesh(new THREE.Mesh(nutGeo, steelMat), msInfo);
          nut.position.set(xNut, by, bz);
          msGroup.add(nut);
        }
      }

      // Forged Class 600/900 Outer Barrel Shell for Dense CO2 BB5
      if (isCO2) {
        const bOuter = 148 * sCasing;
        const barrelLen = axialExt + 58;
        const barrelGeo = new THREE.CylinderGeometry(bOuter, bOuter, barrelLen, 40);
        barrelGeo.rotateZ(Math.PI / 2);
        const barrelMat = makeMat(THREE, 0x3b495c, 0.56, 0.30, clipPlane);
        const barrel = tagMesh(new THREE.Mesh(barrelGeo, barrelMat), msInfo, true);
        barrel.position.set(148 + axialExt / 2, 0, 160);
        msGroup.add(barrel);

        for (const xCol of [122, 174 + axialExt]) {
          const colGeo = new THREE.CylinderGeometry(bOuter + 18, bOuter + 18, 22, 40);
          colGeo.rotateZ(Math.PI / 2);
          const col = tagMesh(new THREE.Mesh(colGeo, steelMat), msInfo, true);
          col.position.set(xCol, 0, 160);
          msGroup.add(col);
        }
      }

      // Swept 316L Balance Drum Return Line (-Y front-upper arch back to suction)
      const retY = -(isCO2 ? 138 : 112) * sCasing;
      const retCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(170 + axialExt, retY * 0.65, 226),
        new THREE.Vector3(170 + axialExt, retY, 240),
        new THREE.Vector3(98 + axialExt * 0.45, retY - 12, 246),
        new THREE.Vector3(34, retY, 210),
        new THREE.Vector3(24, -64 * sDN1, 186),
      ]);
      const retTube = tagMesh(new THREE.Mesh(new THREE.TubeGeometry(retCurve, 32, 7.2, 10, false), steelMat), {
        tag: 'BB · BALANCE RETURN',
        title: 'Axial Balance-Drum Leak-Off Return Line',
        spec: '316L Tubing Returning Balance Chamber Pressure to Suction Eye',
      });
      msGroup.add(retTube);
    }

    // Double-suction twin-eye collar
    if (inp.doubleSuctionFirstStage) {
      const dsGeo = new THREE.TorusGeometry(96 * sDN1, 15 * sDN1, 14, 32);
      dsGeo.rotateY(Math.PI / 2);
      const dsMesh = tagMesh(new THREE.Mesh(dsGeo, bodyMat), {
        tag: '1ST STAGE · DOUBLE-SUCTION',
        title: 'Double-Suction Twin-Eye Crossover Collar',
        spec: 'Splits Eye Flow 50/50 to Lower NPSHr by ~28%',
      });
      dsMesh.position.set(42, 0, 160);
      msGroup.add(dsMesh);
    }

    registerAuxSub(msGroup, { dx: 120, dy: 0, dz: 0, lift: 0 });
  }

  // C. Slurry Radial Casing Armor Ribs
  if (regime === 'slurry') {
    const ribGroup = new THREE.Group();
    ribGroup.name = 'Aux_Slurry_Armor_Ribs';
    const ribInfo = {
      tag: 'SLURRY · ARMOR RIBS',
      title: 'Heavy-Duty Slurry Volute Stiffening Ribs',
      spec: result.regime.slurry?.metallurgy || 'High-Chrome 27% Cr Iron',
    };
    const ribMat = makeMat(THREE, 0x3f4a5a, 0.50, 0.34, clipPlane);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.35;
      const rib = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(58, 13, 38 * sCasing), ribMat), ribInfo);
      rib.position.set(92, Math.cos(ang) * 134 * sCasing, 160 + Math.sin(ang) * 134 * sCasing);
      rib.rotation.x = ang - Math.PI / 2;
      ribGroup.add(rib);
    }
    registerAuxSub(ribGroup, { dx: -140, dy: 0, dz: 0, lift: 0 });
  }

  // D. Sealless Mag-Drive Bell, Containment Shroud & Internal Magnet Rotor
  if (regime === 'vertical-sealless') {
    const magGroup = new THREE.Group();
    magGroup.name = 'Aux_MagDrive_Assembly';
    const bellR = 112 * (1 + (motorScaleRad - 1) * 0.45);
    const bellLen = 104;
    const xStart = 205 + axialExt;

    const bellInfo = {
      tag: 'API 685 · MAG-DRIVE BELL',
      title: 'Closed Magnetic Coupling Drive Bell Housing',
      spec: `Zero-Leakage Sealless Drive · Containment: ${inp.containmentShell}`,
    };
    const bellGeo = new THREE.CylinderGeometry(bellR, bellR * 1.04, bellLen, 36);
    bellGeo.rotateZ(Math.PI / 2);
    const bellMat = makeMat(THREE, 0x1e4e5f, 0.34, 0.36, clipPlane);
    const bell = tagMesh(new THREE.Mesh(bellGeo, bellMat), bellInfo, true);
    bell.position.set(xStart + bellLen / 2, 0, 160);
    magGroup.add(bell);

    // Flanges fore & aft
    for (const xf of [xStart + 4, xStart + bellLen - 4]) {
      const flGeo = new THREE.CylinderGeometry(bellR + 14, bellR + 14, 12, 36);
      flGeo.rotateZ(Math.PI / 2);
      const fl = tagMesh(new THREE.Mesh(flGeo, bellMat), bellInfo, true);
      fl.position.set(xf, 0, 160);
      magGroup.add(fl);
    }

    // Containment Shell Can (colored by Hastelloy / Titanium / Ceramic)
    let canColor = 0x9aa5b1;
    let canMetal = 0.72;
    let canRough = 0.25;
    if (inp.containmentShell === 'Titanium') { canColor = 0x8f8d84; canMetal = 0.68; canRough = 0.30; }
    else if (inp.containmentShell === 'Ceramic/CFRP') { canColor = 0xf4f1ea; canMetal = 0.08; canRough = 0.22; }
    const canInfo = {
      tag: 'CONTAINMENT SHELL',
      title: `${inp.containmentShell} Static Containment Shroud`,
      spec: `Eddy-Current Loss: ${(result.regime.eddyLossW / 1000).toFixed(2)} kW · ΔT_mag +${result.regime.deltaTMagC.toFixed(1)} °C`,
    };
    const canGeo = new THREE.CylinderGeometry(58, 58, 88, 32);
    canGeo.rotateZ(Math.PI / 2);
    const can = tagMesh(new THREE.Mesh(canGeo, makeMat(THREE, canColor, canMetal, canRough, clipPlane)), canInfo);
    can.position.set(xStart + 42, 0, 160);
    magGroup.add(can);

    // Inner & Outer Rare-Earth Magnet Poles (12 alternating N/S bars — visible through X-Ray!)
    const rotorHub = new THREE.Group();
    rotorHub.name = 'Aux_MagDrive_Rotor';
    rotorHub.position.set(xStart + 44, 0, 160);
    const magNMat = makeMat(THREE, 0xdc2626, 0.55, 0.30, clipPlane);
    const magSMat = makeMat(THREE, 0x2563eb, 0.55, 0.30, clipPlane);
    for (let m = 0; m < 12; m++) {
      const ang = (m / 12) * Math.PI * 2;
      const bar = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(56, 12, 14), m % 2 === 0 ? magNMat : magSMat), {
        tag: 'RARE-EARTH MAGNETS',
        title: 'SmCo Outer Magnetic Coupling Drive Ring',
        spec: '12-Pole Synchronous Coupling (Zero Shaft Seal Contact)',
      });
      bar.position.set(0, Math.cos(ang) * 76, Math.sin(ang) * 76);
      bar.rotation.x = ang;
      rotorHub.add(bar);
    }
    magGroup.add(rotorHub);
    if (rotatingPumpMeshes) {
      rotatingPumpMeshes.push(rotorHub);
      baseline.auxRotors.push(rotorHub);
    }

    // Shroud RTD Thermal Sensor on top of bell housing
    const rtdGeo = new THREE.CylinderGeometry(5.5, 5.5, 42, 12);
    rtdGeo.rotateX(Math.PI / 2);
    const rtd = tagMesh(new THREE.Mesh(rtdGeo, brassMat), {
      tag: 'TE-102 · SHROUD RTD',
      title: 'Containment Shell Temperature Sensor',
      spec: 'Monitors Mag-Drive Eddy-Current Heating & Dry-Run Protection',
    });
    rtd.position.set(xStart + 48, 0, 160 + bellR + 20);
    magGroup.add(rtd);
    const rtdHead = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(22, 22, 24), makeMat(THREE, 0x334155, 0.5, 0.4, clipPlane)), {
      tag: 'TE-102 · SHROUD RTD',
      title: 'Containment Shell Temperature Transmitter',
      spec: '4–20 mA High-Temp Trip Interlock',
    });
    rtdHead.position.set(xStart + 48, 0, 160 + bellR + 48);
    magGroup.add(rtdHead);

    registerAuxSub(magGroup, { dx: 330, dy: 0, dz: 0, lift: 0 });
  }

  // E. API 682 Mechanical Seal Flush Hardware (on rear open skid deck +Y)
  if (regime !== 'vertical-sealless') {
    const flushGroup = new THREE.Group();
    flushGroup.name = 'Aux_API682_Flush_System';
    const planUpper = api682Plan.toUpperCase();
    const xSeal = 174 + axialExt;

    if (planUpper.includes('PLAN 52') || planUpper.includes('PLAN 53')) {
      const potX = 225 + axialExt;
      const potY = 186 * Math.max(1, skidScaleY * 0.92);
      const potZ = 278;
      const potInfo = {
        tag: `API 682 · ${api682Plan.split(' ')[0]} ${api682Plan.split(' ')[1]}`,
        title: 'API 682 Pressurized Barrier Reservoir / Accumulator',
        spec: `${api682Plan} · Skid-Mounted Stanchion, Sight Glass & Dual 316L Thermosyphon Loops`,
      };
      // Stanchion bolted flush onto skid top (zSkidTop -> pot bottom)
      const stanH = potZ - 88 - zSkidTop;
      const stanGeo = new THREE.BoxGeometry(16, 16, stanH);
      const stan = tagMesh(new THREE.Mesh(stanGeo, darkBoltMat), potInfo);
      stan.position.set(potX, potY, zSkidTop + stanH / 2);
      flushGroup.add(stan);
      const foot = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(64, 56, 10), darkBoltMat), potInfo);
      foot.position.set(potX, potY, zSkidTop + 5);
      flushGroup.add(foot);

      // Vertical vessel cylinder + domes
      const potMat = makeMat(THREE, 0xdbe4ee, 0.78, 0.22, clipPlane);
      const vesselGeo = new THREE.CylinderGeometry(44, 44, 175, 28);
      vesselGeo.rotateX(Math.PI / 2);
      const vessel = tagMesh(new THREE.Mesh(vesselGeo, potMat), potInfo);
      vessel.position.set(potX, potY, potZ);
      flushGroup.add(vessel);
      for (const dzDome of [-87.5, 87.5]) {
        const dome = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(44, 24, 12), potMat), potInfo);
        dome.scale.set(1, 1, 0.52);
        dome.position.set(potX, potY, potZ + dzDome);
        flushGroup.add(dome);
      }
      // Top Pressure Gauge
      const gauge = buildGaugeMesh(THREE, 24, clipPlane, {
        tag: 'PI-682 · BARRIER GAUGE',
        title: 'API 682 Barrier Pressure Dial Gauge',
        spec: 'Monitors Barrier Fluid Overpressure (ΔP ≥ 1.7 bar above Seal Chamber)',
      });
      gauge.position.set(potX, potY, potZ + 128);
      flushGroup.add(gauge);
      const gStemGeo = new THREE.CylinderGeometry(4.5, 4.5, 26, 10);
      gStemGeo.rotateX(Math.PI / 2);
      const gStem = tagMesh(new THREE.Mesh(gStemGeo, brassMat), potInfo);
      gStem.position.set(potX, potY, potZ + 112);
      flushGroup.add(gStem);

      // Dual 316L Thermosyphon Loops into Seal Gland
      for (const zOff of [14, -18]) {
        const cLoop = new THREE.CatmullRomCurve3([
          new THREE.Vector3(potX, potY - 40, potZ + zOff * 2.5),
          new THREE.Vector3(potX - 18, potY - 92, potZ + zOff * 2.0),
          new THREE.Vector3(xSeal + 8, 92, 160 + 28 + zOff),
          new THREE.Vector3(xSeal, 30, 160 + 18 + zOff),
        ]);
        flushGroup.add(tagMesh(new THREE.Mesh(new THREE.TubeGeometry(cLoop, 28, 4.8, 8, false), steelMat), potInfo));
      }
    } else if (planUpper.includes('PLAN 31') || planUpper.includes('PLAN 32')) {
      const cycX = 128 + axialExt * 0.25;
      const cycY = 162;
      const cycInfo = {
        tag: 'API 682 · PLAN 31 CYCLONE',
        title: 'Hydrocyclone Abrasive Separator',
        spec: 'Centrifugally Separates Solids Before Seal Chamber Flush',
      };
      // Stanchion to skid top
      const stanH = 228 - zSkidTop;
      const stan = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(12, 12, stanH), darkBoltMat), cycInfo);
      stan.position.set(cycX, cycY, zSkidTop + stanH / 2);
      flushGroup.add(stan);
      // Conical cyclone body
      const coneGeo = new THREE.ConeGeometry(28, 125, 24);
      coneGeo.rotateX(-Math.PI / 2);
      const cone = tagMesh(new THREE.Mesh(coneGeo, steelMat), cycInfo);
      cone.position.set(cycX, cycY, 275);
      flushGroup.add(cone);
      const topGeo = new THREE.CylinderGeometry(28, 28, 42, 24);
      topGeo.rotateX(Math.PI / 2);
      const top = tagMesh(new THREE.Mesh(topGeo, steelMat), cycInfo);
      top.position.set(cycX, cycY, 358);
      flushGroup.add(top);

      // Feed from discharge volute, clean line to seal, underflow to suction
      const feedCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(100, 44 * sDN2, 360 * sCasing * 0.92),
        new THREE.Vector3(cycX - 8, cycY * 0.65, 365),
        new THREE.Vector3(cycX, cycY - 22, 360),
      ]);
      const cleanCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cycX, cycY, 378),
        new THREE.Vector3(xSeal, cycY * 0.72, 330),
        new THREE.Vector3(xSeal, 30, 198),
      ]);
      const retCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cycX, cycY, 212),
        new THREE.Vector3(55, cycY * 0.65, 190),
        new THREE.Vector3(-4, 52 * sDN1, 168),
      ]);
      for (const c of [feedCurve, cleanCurve, retCurve]) {
        flushGroup.add(tagMesh(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 4.6, 8, false), steelMat), cycInfo));
      }
    } else if (planUpper.includes('PLAN 21') || planUpper.includes('PLAN 23')) {
      const hxX = 212 + axialExt;
      const hxY = 178;
      const hxInfo = {
        tag: 'API 682 · PLAN 21/23 COOLER',
        title: 'Finned Seal-Flush Heat Exchanger',
        spec: 'Lowers Seal Chamber Flush Temperature for Hot Process Duty',
      };
      const stanH = 195 - zSkidTop;
      const stan = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(14, 14, stanH), darkBoltMat), hxInfo);
      stan.position.set(hxX, hxY, zSkidTop + stanH / 2);
      flushGroup.add(stan);
      const hxGeo = new THREE.CylinderGeometry(34, 34, 128, 24);
      hxGeo.rotateX(Math.PI / 2);
      const hx = tagMesh(new THREE.Mesh(hxGeo, makeMat(THREE, 0x0e7490, 0.45, 0.35, clipPlane)), hxInfo);
      hx.position.set(hxX, hxY, 265);
      flushGroup.add(hx);
      const cLoop = new THREE.CatmullRomCurve3([
        new THREE.Vector3(hxX, hxY - 30, 310),
        new THREE.Vector3(xSeal, hxY * 0.55, 290),
        new THREE.Vector3(xSeal, 28, 196),
      ]);
      flushGroup.add(tagMesh(new THREE.Mesh(new THREE.TubeGeometry(cLoop, 24, 4.6, 8, false), steelMat), hxInfo));
    } else {
      // Standard Plan 11: Discharge bypass tube to seal flush port with brass orifice union
      const p11Info = {
        tag: 'API 682 · PLAN 11',
        title: 'Discharge-to-Seal Bypass Flush Line',
        spec: '316L Stainless Recirculation Tube w/ Brass Orifice Union',
      };
      const c11 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(78, 34 * sCasing, 296 * sCasing),
        new THREE.Vector3(120 + axialExt * 0.3, 62 * sCasing, 308 * sCasing),
        new THREE.Vector3(xSeal, 56, 268),
        new THREE.Vector3(xSeal, 12, 232),
      ]);
      flushGroup.add(tagMesh(new THREE.Mesh(new THREE.TubeGeometry(c11, 24, 4.0, 8, false), steelMat), p11Info));
      const union = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 16, 6), brassMat), p11Info);
      union.position.set(xSeal, 56, 268);
      flushGroup.add(union);
    }

    registerAuxSub(flushGroup, { dx: 245, dy: 0, dz: 145, lift: 0 });
  }

  // F. 3D Suction Isolation Gate Valve & Discharge Pneumatic Control Valve
  const showValves = options?.showValves !== false && (!pipingResult || pipingResult.enabled !== false);
  if (showValves) {
    const valveBodyMat = makeMat(THREE, 0x334155, 0.42, 0.44, clipPlane);
    const valveAccentMat = makeMat(THREE, 0x475569, 0.48, 0.38, clipPlane);
    const redWheelMat = makeMat(THREE, 0xdc2626, 0.28, 0.42, clipPlane);
    const emeraldDomeMat = makeMat(THREE, 0x0f766e, 0.34, 0.36, clipPlane);
    const boreDarkMat = makeMat(THREE, 0x0f172a, 0.15, 0.85, clipPlane);

    // F1. Suction Isolation Gate Valve mounted flush on Suction Companion Flange (X = -150, Y = 0, Z = 160)
    const sucValve = new THREE.Group();
    sucValve.name = 'Aux_Suction_Gate_Valve';
    const svInfo = {
      tag: 'XV-101 · SUCTION GATE VALVE',
      title: 'Flanged Rising-Stem Suction Isolation Gate Valve',
      spec: `DN${Math.round((inp.suctionPipeIdM || 0.08) * 1000)} Ductile Iron / 316L Trim · Full-Port Bolted Bonnet`,
    };
    const svScale = sDN1;
    // Inner geometry built relative to flange mating face (0,0,0), scaled uniformly by svScale, placed at (-150, 0, 160)
    const svGroupInner = new THREE.Group();
    svGroupInner.scale.setScalar(svScale);

    // Mating flange flush against X = -150 (spans X = -12..0)
    const fGeo = new THREE.CylinderGeometry(86, 86, 12, 28);
    fGeo.rotateZ(Math.PI / 2);
    const fPump = tagMesh(new THREE.Mesh(fGeo, valveAccentMat), svInfo);
    fPump.position.set(-6, 0, 0);
    svGroupInner.add(fPump);

    // Outer companion flange end (spans X = -75..-63)
    const fEnd = tagMesh(new THREE.Mesh(fGeo, valveAccentMat), svInfo);
    fEnd.position.set(-69, 0, 0);
    svGroupInner.add(fEnd);

    // Dark recessed pipe bore at inlet X = -75.3
    const boreGeo = new THREE.CylinderGeometry(40, 40, 2, 24);
    boreGeo.rotateZ(Math.PI / 2);
    const bore = tagMesh(new THREE.Mesh(boreGeo, boreDarkMat), svInfo);
    bore.position.set(-74.6, 0, 0);
    svGroupInner.add(bore);

    // 8 Hex flange bolts on each flange
    const boltGeoS = new THREE.CylinderGeometry(6.5, 6.5, 16, 6);
    boltGeoS.rotateZ(Math.PI / 2);
    for (let b = 0; b < 8; b++) {
      const ang = (b / 8) * Math.PI * 2 + Math.PI / 8;
      const by = Math.cos(ang) * 69;
      const bz = Math.sin(ang) * 69;
      for (const bx of [-6, -69]) {
        const bolt = tagMesh(new THREE.Mesh(boltGeoS, darkBoltMat), svInfo);
        bolt.position.set(bx, by, bz);
        svGroupInner.add(bolt);
      }
    }

    // Horizontal valve barrel (X = -63..-12)
    const barrelGeo = new THREE.CylinderGeometry(50, 50, 52, 24);
    barrelGeo.rotateZ(Math.PI / 2);
    const barrel = tagMesh(new THREE.Mesh(barrelGeo, valveBodyMat), svInfo);
    barrel.position.set(-37.5, 0, 0);
    svGroupInner.add(barrel);

    // Gate wedge chamber (central oval/box housing)
    const wedge = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(36, 98, 108), valveBodyMat), svInfo);
    wedge.position.set(-37.5, 0, 12);
    svGroupInner.add(wedge);

    // Bolted bonnet flange (horizontal XY plane at Z = 66)
    const bonFlangeGeo = new THREE.BoxGeometry(46, 114, 12);
    const bonFlange = tagMesh(new THREE.Mesh(bonFlangeGeo, valveAccentMat), svInfo);
    bonFlange.position.set(-37.5, 0, 68);
    svGroupInner.add(bonFlange);

    for (const bx of [-53, -22]) {
      for (const by of [-44, 0, 44]) {
        const bGeo = new THREE.CylinderGeometry(4.5, 4.5, 18, 6);
        bGeo.rotateX(Math.PI / 2);
        const bn = tagMesh(new THREE.Mesh(bGeo, darkBoltMat), svInfo);
        bn.position.set(bx, by, 70);
        svGroupInner.add(bn);
      }
    }

    // Upper bolted bonnet tapering up +Z
    const bonGeo = new THREE.CylinderGeometry(18, 36, 72, 20);
    bonGeo.rotateX(Math.PI / 2);
    const bon = tagMesh(new THREE.Mesh(bonGeo, valveBodyMat), svInfo);
    bon.position.set(-37.5, 0, 110);
    svGroupInner.add(bon);

    // Packing gland collar
    const glandGeo = new THREE.CylinderGeometry(14, 16, 20, 16);
    glandGeo.rotateX(Math.PI / 2);
    const gland = tagMesh(new THREE.Mesh(glandGeo, brassMat), svInfo);
    gland.position.set(-37.5, 0, 152);
    svGroupInner.add(gland);

    // Rising stainless steel stem
    const stemGeo = new THREE.CylinderGeometry(5.5, 5.5, 62, 12);
    stemGeo.rotateX(Math.PI / 2);
    const svStem = tagMesh(new THREE.Mesh(stemGeo, steelMat), svInfo);
    svStem.position.set(-37.5, 0, 178);
    svGroupInner.add(svStem);

    // Crisp red cast-iron handwheel (TorusGeometry lies in XY plane -> horizontal wheel around Z stem)
    const wheelZ = 186;
    const rim = tagMesh(new THREE.Mesh(new THREE.TorusGeometry(48, 5.5, 14, 32), redWheelMat), svInfo);
    rim.position.set(-37.5, 0, wheelZ);
    svGroupInner.add(rim);

    const hubGeo = new THREE.CylinderGeometry(12, 12, 12, 16);
    hubGeo.rotateX(Math.PI / 2);
    const hub = tagMesh(new THREE.Mesh(hubGeo, redWheelMat), svInfo);
    hub.position.set(-37.5, 0, wheelZ);
    svGroupInner.add(hub);

    // 2 perpendicular full-diameter bars forming 4 crisp spokes
    for (let s = 0; s < 2; s++) {
      const ang = (s / 2) * Math.PI;
      const spokeGeo = new THREE.CylinderGeometry(3.4, 3.4, 92, 8);
      spokeGeo.rotateZ(ang);
      const spoke = tagMesh(new THREE.Mesh(spokeGeo, redWheelMat), svInfo);
      spoke.position.set(-37.5, 0, wheelZ);
      svGroupInner.add(spoke);
    }
    const nutGeo = new THREE.CylinderGeometry(7.5, 7.5, 8, 6);
    nutGeo.rotateX(Math.PI / 2);
    const nut = tagMesh(new THREE.Mesh(nutGeo, brassMat), svInfo);
    nut.position.set(-37.5, 0, wheelZ + 8);
    svGroupInner.add(nut);

    svGroupInner.position.set(-150, 0, 160);
    sucValve.add(svGroupInner);
    registerAuxSub(sucValve, { dx: -520, dy: 0, dz: 0, lift: 0 });

    // F2. Discharge Pneumatic Control Valve mounted flush on Discharge Companion Flange
    const isThrottle = pipingResult?.controlMode === 'throttle_valve';
    const openPct = isThrottle
      ? clamp(Number.isFinite(pipingResult.controlValveOpenPct) ? pipingResult.controlValveOpenPct : 65, 5, 100)
      : 100;
    const cvStemLiftMm = ((openPct / 100) - 0.5) * 18; // -9 mm (near closed) .. +9 mm (full open)

    const disValve = new THREE.Group();
    disValve.name = 'Aux_Discharge_Control_Valve';
    const dvInfo = {
      tag: 'FCV-102 · CONTROL VALVE',
      title: isThrottle ? 'Pneumatic Throttling Globe Control Valve' : 'Pneumatic Discharge Control Valve (VFD Full-Open)',
      spec: `DN${Math.round((inp.dischargePipeIdM || 0.05) * 1000)} Globe Body · ${
        isThrottle ? `Throttling ${openPct.toFixed(0)}% Open` : '100% Open (VFD Speed Control)'
      } · Spring-Diaphragm Actuator`,
    };
    const dvInner = new THREE.Group();
    dvInner.scale.setScalar(sDN2);

    // Slim discharge riser spool clearing PI-102 Discharge_Gauge (which sits at Y = -44..-70.8, Z = 460..523.6)
    const neckGeo = new THREE.CylinderGeometry(28, 32, 42, 24);
    neckGeo.rotateX(Math.PI / 2);
    const neck = tagMesh(new THREE.Mesh(neckGeo, valveAccentMat), dvInfo);
    neck.position.set(0, 0, 21);
    dvInner.add(neck);

    // Lower flange sitting above gauge clearance (Z_local = 40..52)
    const dvFlangeGeo = new THREE.CylinderGeometry(58, 58, 12, 28);
    dvFlangeGeo.rotateX(Math.PI / 2);
    const dvFlangeBot = tagMesh(new THREE.Mesh(dvFlangeGeo, valveAccentMat), dvInfo);
    dvFlangeBot.position.set(0, 0, 44);
    dvInner.add(dvFlangeBot);

    // Compact base ring right at Z_local = 0..10 (radius 38 clears gauge Y=-44)
    const baseRingGeo = new THREE.CylinderGeometry(38, 38, 10, 24);
    baseRingGeo.rotateX(Math.PI / 2);
    const baseRing = tagMesh(new THREE.Mesh(baseRingGeo, valveAccentMat), dvInfo);
    baseRing.position.set(0, 0, 5);
    dvInner.add(baseRing);

    // Globe valve cast body centered at Z_local = 88
    const globe = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(42, 24, 18), valveBodyMat), dvInfo);
    globe.scale.set(1.08, 0.92, 1.0);
    globe.position.set(0, 0, 88);
    dvInner.add(globe);

    // Side discharge exit stub (+X direction toward plant header)
    const outStubGeo = new THREE.CylinderGeometry(28, 30, 56, 20);
    outStubGeo.rotateZ(Math.PI / 2);
    const outStub = tagMesh(new THREE.Mesh(outStubGeo, valveBodyMat), dvInfo);
    outStub.position.set(42, 0, 88);
    dvInner.add(outStub);

    const outFlangeGeo = new THREE.CylinderGeometry(52, 52, 11, 24);
    outFlangeGeo.rotateZ(Math.PI / 2);
    const outFlange = tagMesh(new THREE.Mesh(outFlangeGeo, valveAccentMat), dvInfo);
    outFlange.position.set(70, 0, 88);
    dvInner.add(outFlange);

    const outBoreGeo = new THREE.CylinderGeometry(22, 22, 2, 20);
    outBoreGeo.rotateZ(Math.PI / 2);
    const outBore = tagMesh(new THREE.Mesh(outBoreGeo, boreDarkMat), dvInfo);
    outBore.position.set(75.1, 0, 88);
    dvInner.add(outBore);

    // Upper bonnet flange & bolted bonnet neck
    const dvFlangeTop = tagMesh(new THREE.Mesh(dvFlangeGeo, valveAccentMat), dvInfo);
    dvFlangeTop.position.set(0, 0, 128);
    dvInner.add(dvFlangeTop);

    const boltGeoZ = new THREE.CylinderGeometry(4.8, 4.8, 16, 6);
    boltGeoZ.rotateX(Math.PI / 2);
    for (let b = 0; b < 6; b++) {
      const ang = (b / 6) * Math.PI * 2;
      const bx = Math.cos(ang) * 47;
      const by = Math.sin(ang) * 47;
      for (const bz of [44, 128]) {
        const bolt = tagMesh(new THREE.Mesh(boltGeoZ, darkBoltMat), dvInfo);
        bolt.position.set(bx, by, bz);
        dvInner.add(bolt);
      }
    }

    const bonnetNeckGeo = new THREE.CylinderGeometry(18, 28, 28, 20);
    bonnetNeckGeo.rotateX(Math.PI / 2);
    const bonnetNeck = tagMesh(new THREE.Mesh(bonnetNeckGeo, valveBodyMat), dvInfo);
    bonnetNeck.position.set(0, 0, 146);
    dvInner.add(bonnetNeck);

    // Twin yoke pillars connecting bonnet to diaphragm actuator (Z_local = 156..218)
    for (const sgn of [-1, 1]) {
      const pillar = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(10, 14, 64), valveAccentMat), dvInfo);
      pillar.position.set(0, sgn * 28, 186);
      dvInner.add(pillar);
    }
    const yokeBase = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(22, 68, 10), valveAccentMat), dvInfo);
    yokeBase.position.set(0, 0, 158);
    dvInner.add(yokeBase);

    // Moving stainless steel valve stem (tagged for live micro-regulation animation!)
    const dvStemGeo = new THREE.CylinderGeometry(4.5, 4.5, 68, 12);
    dvStemGeo.rotateX(Math.PI / 2);
    const dvStem = tagMesh(new THREE.Mesh(dvStemGeo, steelMat), dvInfo);
    dvStem.position.set(0, 0, 188 + cvStemLiftMm);
    dvStem.userData.valveStem = true;
    dvStem.userData.baseZ = 188 + cvStemLiftMm;
    dvStem.userData.regAmpMm = isThrottle ? 1.4 : 0.3;
    // Small brass stem travel pointer clamp attached to stem
    const ptr = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(18, 14, 5), brassMat), dvInfo);
    ptr.position.set(0, -10, 0);
    dvStem.add(ptr);
    dvInner.add(dvStem);
    pumpAuxGroup.userData.valveStemRef = dvStem;

    // Dark-teal/emerald pneumatic diaphragm actuator dome (tilted slightly only via clean placement above yoke)
    const actGroup = new THREE.Group();
    actGroup.position.set(0, 0, 224);
    const lowerPanGeo = new THREE.CylinderGeometry(64, 34, 20, 32);
    lowerPanGeo.rotateX(Math.PI / 2);
    const lowerPan = tagMesh(new THREE.Mesh(lowerPanGeo, emeraldDomeMat), dvInfo);
    lowerPan.position.set(0, 0, -4);
    actGroup.add(lowerPan);

    const clampFlangeGeo = new THREE.CylinderGeometry(68, 68, 7, 32);
    clampFlangeGeo.rotateX(Math.PI / 2);
    const clampFlange = tagMesh(new THREE.Mesh(clampFlangeGeo, steelMat), dvInfo);
    clampFlange.position.set(0, 0, 8);
    actGroup.add(clampFlange);

    const upperDome = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(64, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), emeraldDomeMat), dvInfo);
    upperDome.rotation.x = Math.PI / 2;
    upperDome.scale.set(1, 0.52, 1);
    upperDome.position.set(0, 0, 11);
    actGroup.add(upperDome);

    // Top air supply fitting
    const airFitGeo = new THREE.CylinderGeometry(6, 6, 16, 10);
    airFitGeo.rotateX(Math.PI / 2);
    const airFit = tagMesh(new THREE.Mesh(airFitGeo, brassMat), dvInfo);
    airFit.position.set(0, 0, 48);
    actGroup.add(airFit);
    dvInner.add(actGroup);

    // Side-mounted brass electropneumatic positioner box + air-set mini gauge facing -Y
    const posBox = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(26, 20, 30), brassMat), {
      tag: 'FY-102 · POSITIONER',
      title: 'I/P Electropneumatic Valve Positioner',
      spec: '4–20 mA Smart Feedback · Instrument Air 1.4–4.0 bar',
    });
    posBox.position.set(-28, -28, 186);
    dvInner.add(posBox);
    const posAirGaugeGeo = new THREE.CylinderGeometry(9, 9, 8, 18);
    const posAirGauge = tagMesh(new THREE.Mesh(posAirGaugeGeo, steelMat), dvInfo);
    posAirGauge.position.set(-28, -40, 188);
    dvInner.add(posAirGauge);

    dvInner.position.set(100, 0, 485 + (sCasing - 1) * 200);
    disValve.add(dvInner);
    registerAuxSub(disValve, { dx: -60, dy: 0, dz: 340, lift: 0 });
  }

  // G. Live 3D Cavitation Vapor Bubble Cloud (when effective NPSH margin < 0.6 m)
  const effNpshMargin =
    pipingResult && Number.isFinite(pipingResult.npshMarginM)
      ? pipingResult.npshMarginM
      : (result.hyd?.npshMarginM ?? 10);
  if (effNpshMargin < 0.6) {
    const cavGroup = new THREE.Group();
    cavGroup.name = 'Aux_Cavitation_Bubbles';
    const cavInfo = {
      tag: 'ALERT · CAVITATION CLOUD',
      title: 'Vapor Bubble Implosion Zone (Impeller Eye)',
      spec: `NPSH Margin ${effNpshMargin >= 0 ? '+' : ''}${effNpshMargin.toFixed(2)} m (< 0.60 m threshold) · Raise P₁ or lower T₁/Q`,
    };
    const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
    const bubbleMat = makeMat(THREE, 0xe0f2fe, 0.08, 0.12, clipPlane, {
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const count = 28;
    for (let i = 0; i < count; i++) {
      // Deterministic golden-ratio spread so re-renders feel cohesive
      const t = (i + 0.5) / count;
      const angle = i * 2.399963229728653;
      const radius = (24 + ((i * 37) % 55)) * d2Scale;
      const xBase = 52 + ((i * 23) % 61);
      const speed = 1.6 + (i % 7) * 0.35;
      const phase = t * Math.PI * 2;
      const baseR = 3.2 + (i % 5) * 0.9;

      const bubble = new THREE.Mesh(bubbleGeo, bubbleMat);
      bubble.scale.setScalar(baseR);
      bubble.position.set(xBase, Math.cos(angle) * radius, 160 + Math.sin(angle) * radius);
      bubble.renderOrder = 6;
      bubble.userData.partInfo = cavInfo;
      bubble.userData.cav = { angle, radius, xBase, speed, phase, baseR };
      cavGroup.add(bubble);
    }
    registerAuxSub(cavGroup, { dx: -75, dy: 0, dz: 0, lift: 0 });
  }

  // H. Live 3D Pressure Gauge Dial Overlays (PI-101 Suction & PI-102 Discharge)
  const gaugeGroup = new THREE.Group();
  gaugeGroup.name = 'Aux_Gauge_Needles';
  pumpAuxGroup.add(gaugeGroup);

  const p1Pa =
    pipingResult && Number.isFinite(pipingResult.suctionFlangePressPa)
      ? pipingResult.suctionFlangePressPa
      : (result.stream?.pressurePa ?? inp.suctionPressPa ?? 1.5e5);
  const p2Pa =
    pipingResult && Number.isFinite(pipingResult.dischargeFlangePressPa)
      ? pipingResult.dischargeFlangePressPa
      : (result.regime?.dischargePressPa ?? result.hyd?.dischargePressPa ?? 5.0e5);
  const p1Bar = p1Pa / 1e5;
  const p2Bar = p2Pa / 1e5;

  const pi101 = buildLiveGaugeDialCap(THREE, {
    radius: 28.5,
    tag: 'PI-101',
    pressureBar: p1Bar,
    fullScaleBar: pickGaugeFullScaleBar(Math.max(p1Bar, 2.5)),
    clipPlane,
    info: {
      tag: 'PI-101 · SUCTION GAUGE',
      title: 'Live Suction Flange Pressure Readout',
      spec: `${p1Bar.toFixed(2)} bar abs (${((p1Pa - 101325) / 1e5).toFixed(2)} bar g) · NPSH Margin ${effNpshMargin.toFixed(2)} m`,
    },
  });
  pi101.name = 'Aux_Gauge_PI101';
  pi101.position.set(-95, -15.1, 268 + (sDN1 - 1) * 78);
  gaugeGroup.add(pi101);
  namedNodes[pi101.name] = pi101;
  basePos[pi101.name] = { x: pi101.position.x, y: pi101.position.y, z: pi101.position.z };
  baseline.auxNodeNames.push(pi101.name);
  auxExplodeDeltas[pi101.name] = { dx: -360, dy: 0, dz: 110, lift: 0 };

  const pi102 = buildLiveGaugeDialCap(THREE, {
    radius: 28.5,
    tag: 'PI-102',
    pressureBar: p2Bar,
    fullScaleBar: pickGaugeFullScaleBar(p2Bar),
    clipPlane,
    info: {
      tag: 'PI-102 · DISCHARGE GAUGE',
      title: 'Live Discharge Flange Pressure Readout',
      spec: `${p2Bar.toFixed(2)} bar abs (${((p2Pa - 101325) / 1e5).toFixed(2)} bar g) · ΔP ${(p2Bar - p1Bar).toFixed(2)} bar`,
    },
  });
  pi102.name = 'Aux_Gauge_PI102';
  pi102.position.set(100, -71.1 - (sDN2 - 1) * 44, 491.6 + (sCasing - 1) * 200);
  gaugeGroup.add(pi102);
  namedNodes[pi102.name] = pi102;
  basePos[pi102.name] = { x: pi102.position.x, y: pi102.position.y, z: pi102.position.z };
  baseline.auxNodeNames.push(pi102.name);
  auxExplodeDeltas[pi102.name] = { dx: -60, dy: 0, dz: 250, lift: 0 };

  // Apply X-Ray transparency immediately to new shell meshes if enabled
  if (xray) {
    pumpAuxGroup.traverse((child) => {
      if (child.isMesh && child.userData?.isShell && child.material) {
        child.material.transparent = true;
        child.material.opacity = 0.24;
        child.material.depthWrite = false;
      }
    });
  }

  return {
    axialExt,
    sCasing,
    d2Scale,
    sDN1,
    sDN2,
    motorScaleX,
    motorScaleRad,
    zSkidTop,
    zCasingFoot,
    zMotorFoot,
    skidEndX,
    stages,
    regime,
    api682Plan,
    effNpshMargin,
    auxExplodeDeltas,
  };
}

/**
 * Per-frame micro-animation for procedural pump auxiliary hardware:
 * - Swirling & pulsing cavitation vapor bubbles at the impeller eye when active
 * - Gentle pneumatic control-valve stem micro-regulation
 * Safe no-op on reactors or when auxiliary nodes are absent.
 */
export function animatePumpAuxFX(reactorRoot, timeSec = 0, rpm = 1800) {
  if (!reactorRoot) return;
  const cadRoot = reactorRoot.children[0] || reactorRoot;
  const aux = cadRoot.getObjectByName('Pump_Configured_Aux');
  if (!aux) return;

  const cavGroup = aux.getObjectByName('Aux_Cavitation_Bubbles');
  if (cavGroup) {
    const spin = Math.max(0.35, Math.abs(Number(rpm) || 1800) / 1800) * 1.45;
    for (const bubble of cavGroup.children) {
      const c = bubble.userData?.cav;
      if (!c) continue;
      const a = c.angle + timeSec * c.speed * spin;
      const r = c.radius + Math.sin(timeSec * 4.5 + c.phase) * 3.5;
      bubble.position.set(
        c.xBase + Math.sin(timeSec * 3.2 + c.phase) * 5.5,
        Math.cos(a) * r,
        160 + Math.sin(a) * r
      );
      const pulse = 0.68 + 0.45 * (0.5 + 0.5 * Math.sin(timeSec * 6.8 + c.phase));
      bubble.scale.setScalar((c.baseR || 4.0) * pulse);
    }
  }

  let stem = aux.userData?.valveStemRef || null;
  if (!stem) {
    aux.traverse((child) => {
      if (!stem && child.userData?.valveStem) stem = child;
    });
    if (stem) aux.userData.valveStemRef = stem;
  }
  if (stem && Number.isFinite(stem.userData?.baseZ)) {
    const amp = Number.isFinite(stem.userData.regAmpMm) ? stem.userData.regAmpMm : 0.4;
    stem.position.z = stem.userData.baseZ + Math.sin(timeSec * 2.1) * amp;
  }
}
