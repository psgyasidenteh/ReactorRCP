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
  group.traverse((child) => {
    if (child.isMesh) {
      child.geometry?.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m?.dispose());
      } else {
        child.material?.dispose();
      }
    }
  });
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

export function applyPump3DConfiguration({
  THREE,
  reactorRoot,
  namedNodes,
  basePos,
  rotatingPumpMeshes,
  result,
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
    auxExplodeDeltas,
  };
}
