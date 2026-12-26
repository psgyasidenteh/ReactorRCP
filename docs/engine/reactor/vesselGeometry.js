/**
 * Physically Accurate De Dietrich OPX Vessel Internal Cavity & Contoured 3D Liquid Fill.
 *
 * Matches the exact CAD revolution equations in:
 *   - `catalog/cad/opx_ae_pro_builder.py` (AE_CLAMPED_JACKET)
 *   - `catalog/cad/opx_be_ce_pro_builder.py` (BE_MONOBLOC, CE_COVER_MONOBLOC)
 *
 * Uses a 240-slice cumulative volume lookup table calibrated to `spec.total_capacity_l`
 * so `0%` = empty, `5%` = shallow bottom-crown puddle, `50%` = true half-volume,
 * `100%` = true nominal working level with authentic vapor headspace, and `>100%`
 * visibly rises into the upper torispherical dome.
 */

const SLICE_COUNT = 240;

export function computeVesselCavityProfile(spec) {
  const d = spec?.dimensions_mm || {};
  const d1 = Math.max(300, Number(d.d1 || 600));
  const d2 = Math.max(d1 + 60, Number(d.d2 || d1 + 100));
  const rIn = d1 / 2;
  const h1 = Number(d.h1 || 600);
  const constr = spec?.construction || 'AE_CLAMPED_JACKET';
  const isAE = constr === 'AE_CLAMPED_JACKET';

  let wallT;
  let zBotInMm;
  let zBotTanMm;
  let zTopTanMm;
  let zTopInMm;
  let radiusAtZMm;

  if (isAE) {
    wallT = d1 <= 600 ? 10 : (d1 <= 800 ? 12 : 14);
    const h4 = Number(d.h4 || 70);
    const h5 = Number(d.h5 || 200);
    const h6Min = Number(d.h6_min || 500);
    const zJacketBot = h6Min + h4;
    const zParting = zJacketBot + h1;
    const innerHeadH = Math.max(d1 * 0.16, 78);
    const jacketGapBot = Math.max(32, (d2 - d1) * 0.36);
    zBotTanMm = zJacketBot + jacketGapBot + innerHeadH + wallT;
    zBotInMm = zBotTanMm - innerHeadH;

    const upperDomeH = Math.max(d1 * 0.21, h5 - 48);
    const upperDomeSkirt = Math.max(20, h5 - upperDomeH - wallT);
    zTopTanMm = zParting + 10 + upperDomeSkirt;
    zTopInMm = zTopTanMm + upperDomeH;

    radiusAtZMm = (z) => {
      if (z <= zBotInMm) return 0;
      if (z >= zTopInMm) return 0;
      if (z < zBotTanMm) {
        const u = Math.min(1, Math.max(0, (zBotTanMm - z) / innerHeadH));
        return rIn * Math.sqrt(Math.max(0, 1 - u * u));
      }
      if (z <= zTopTanMm) {
        return rIn;
      }
      const u = Math.min(1, Math.max(0, (z - zTopTanMm) / upperDomeH));
      return rIn * Math.sqrt(Math.max(0, 1 - u * u));
    };
  } else {
    wallT = d1 <= 1400 ? 14 : (d1 <= 2000 ? 16 : (d1 <= 2600 ? 20 : 24));
    const hR = Number(d.hR || d1 * 0.2);
    const crownHIn = Math.max(40, hR - wallT);
    const zBotCrown = Number(d.z_bot_crown ?? (Number(d.h6_min || 140) + 360));
    const zTopCrown = Number(d.z_top_crown ?? (zBotCrown + h1));
    zBotTanMm = zBotCrown + hR;
    zBotInMm = zBotTanMm - crownHIn;
    zTopTanMm = Number(d.z_datum ?? (zTopCrown - hR));
    zTopInMm = zTopTanMm + crownHIn;

    const invExp = 1 / 0.94;
    radiusAtZMm = (z) => {
      if (z <= zBotInMm) return 0;
      if (z >= zTopInMm) return 0;
      if (z < zBotTanMm) {
        const zRel = Math.min(crownHIn, Math.max(0, zBotTanMm - z));
        const cosT = Math.pow(zRel / crownHIn, invExp);
        return rIn * Math.sqrt(Math.max(0, 1 - cosT * cosT));
      }
      if (z <= zTopTanMm) {
        return rIn;
      }
      const zRel = Math.min(crownHIn, Math.max(0, z - zTopTanMm));
      const cosT = Math.pow(zRel / crownHIn, invExp);
      return rIn * Math.sqrt(Math.max(0, 1 - cosT * cosT));
    };
  }

  // Integrate 240 vertical slices to build volume LUT (mm^3 -> Liters)
  const dz = (zTopInMm - zBotInMm) / SLICE_COUNT;
  const zLUT = new Float64Array(SLICE_COUNT + 1);
  const volLUT = new Float64Array(SLICE_COUNT + 1);
  zLUT[0] = zBotInMm;
  volLUT[0] = 0;

  let rawVolMm3 = 0;
  for (let i = 1; i <= SLICE_COUNT; i++) {
    const z0 = zBotInMm + (i - 1) * dz;
    const z1 = z0 + dz;
    const r0 = radiusAtZMm(z0);
    const r1 = radiusAtZMm(z1);
    const dV = (Math.PI * dz / 3) * (r0 * r0 + r0 * r1 + r1 * r1);
    rawVolMm3 += dV;
    zLUT[i] = z1;
    volLUT[i] = rawVolMm3 / 1e6; // Liters
  }

  const rawGeoTotalL = Math.max(1e-3, volLUT[SLICE_COUNT]);
  const nominalL = Number(spec?.nominal_capacity_l || rawGeoTotalL * 0.78);
  const totalL = Number(spec?.total_capacity_l || rawGeoTotalL);
  const calScale = totalL / rawGeoTotalL;

  for (let i = 0; i <= SLICE_COUNT; i++) {
    volLUT[i] *= calScale;
  }

  const heightForVolumeL = (volL) => {
    const v = Math.max(0, Math.min(totalL, Number(volL) || 0));
    if (v <= 0) return zBotInMm;
    if (v >= totalL) return zTopInMm;
    let lo = 0;
    let hi = SLICE_COUNT;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (volLUT[mid] <= v) lo = mid;
      else hi = mid;
    }
    const v0 = volLUT[lo];
    const v1 = volLUT[hi];
    const t = (v - v0) / Math.max(1e-9, v1 - v0);
    return zLUT[lo] + t * (zLUT[hi] - zLUT[lo]);
  };

  const volumeForHeightMm = (zMm) => {
    const z = Math.max(zBotInMm, Math.min(zTopInMm, Number(zMm) || zBotInMm));
    const idxF = (z - zBotInMm) / dz;
    const i0 = Math.min(SLICE_COUNT - 1, Math.floor(idxF));
    const t = idxF - i0;
    return volLUT[i0] + t * (volLUT[i0 + 1] - volLUT[i0]);
  };

  const zNominalMm = heightForVolumeL(nominalL);
  const maxFillPctOfNominal = (totalL / Math.max(1, nominalL)) * 100;

  return {
    construction: constr,
    d1Mm: d1,
    wallTMm: wallT,
    zBotInMm,
    zBotTanMm,
    zTopTanMm,
    zTopInMm,
    zNominalMm,
    nominalL,
    totalL,
    rawGeoTotalL,
    calScale,
    maxFillPctOfNominal,
    radiusAtZMm,
    heightForVolumeL,
    volumeForHeightMm,
  };
}

/**
 * Jacket area actually in contact with the liquid (m²): the datasheet heating area scaled by the
 * wetted wall area at the current fill relative to the wetted wall area at nominal fill.
 */
export function computeWettedJacketAreaM2(spec, fillVolumeL) {
  const ratedM2 = Number(spec?.heating_area_m2 || 1.0);
  const profile = computeVesselCavityProfile(spec);
  const wallArea = (zTopMm) => {
    const steps = 120;
    const h = (zTopMm - profile.zBotInMm) / steps;
    if (h <= 0) return 0;
    let area = 0;
    let r0 = 0;
    for (let i = 1; i <= steps; i++) {
      const r1 = profile.radiusAtZMm(profile.zBotInMm + i * h);
      area += Math.PI * (r0 + r1) * Math.hypot(h, r1 - r0);
      r0 = r1;
    }
    return area;
  };
  const wetted = wallArea(profile.heightForVolumeL(fillVolumeL));
  return ratedM2 * Math.min(1, wetted / Math.max(1e-9, wallArea(profile.zNominalMm)));
}

/**
 * Builds a contoured 3D liquid volume strictly matching the vessel's inner dish & cylinder wall.
 * CAD Z-up mm -> Three.js Y-up meters (`y = z_mm * 0.001`).
 */
export function buildContouredLiquidGroup(THREE, spec, fillVolumeL, options = {}) {
  const {
    clipPlane = null,
    colorHex = 0x06b6d4,
    isOverfill = false,
    showNominalRing = false,
    radialSegs = 48,
    capRings = 7,
  } = options;

  const profile = computeVesselCavityProfile(spec);
  const group = new THREE.Group();
  group.name = 'Liquid_Fill_Assembly';

  const clampedVolL = Math.max(0, Math.min(profile.totalL, Number(fillVolumeL) || 0));
  const zSurfMm = profile.heightForVolumeL(clampedVolL);
  const shellClearMm = Math.max(4.5, profile.d1Mm * 0.006);
  const rSurfMm = Math.max(2, profile.radiusAtZMm(zSurfMm) - shellClearMm);
  const fillHeightMm = Math.max(0, zSurfMm - profile.zBotInMm);
  const effectiveColor = isOverfill ? 0xf59e0b : colorHex;

  // Nominal 100% Working-Level reference ring (dashed)
  const rNomM = Math.max(0.05, (profile.radiusAtZMm(profile.zNominalMm) - shellClearMm * 0.5) * 0.001);
  const nomPts = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    nomPts.push(new THREE.Vector3(Math.cos(a) * rNomM, profile.zNominalMm * 0.001, Math.sin(a) * rNomM));
  }
  const nomGeo = new THREE.BufferGeometry().setFromPoints(nomPts);
  const nomMat = new THREE.LineDashedMaterial({
    color: 0x0f766e,
    dashSize: Math.max(0.03, rNomM * 0.14),
    gapSize: Math.max(0.02, rNomM * 0.08),
    transparent: true,
    opacity: showNominalRing ? 0.90 : 0.0,
    depthTest: true,
  });
  const nomLine = new THREE.Line(nomGeo, nomMat);
  nomLine.computeLineDistances();
  nomLine.name = 'Nominal_Level_Ring';
  nomLine.visible = showNominalRing;
  group.add(nomLine);

  const meta = {
    profile,
    fillVolumeL: clampedVolL,
    zSurfMm,
    rSurfMm,
    fillHeightMm,
    isOverfill,
    nominalRing: nomLine,
    capMesh: null,
    capBasePos: null,
    capRadialNorm: null,
    capAngles: null,
    bodyMesh: null,
    waterlineMesh: null,
  };
  group.userData.liquidMeta = meta;

  if (clampedVolL <= 0.1 || fillHeightMm < 4) {
    return group;
  }

  // 1. Build contoured liquid wall (LatheGeometry from bottom crown + 3 mm up to zSurfMm)
  const lathePts = [];
  const zStart = profile.zBotInMm + 3.0;
  const latheSteps = 36;
  lathePts.push(new THREE.Vector2(0.0, zStart * 0.001));
  for (let i = 0; i <= latheSteps; i++) {
    const frac = i / latheSteps;
    // Concentrate rings near curved bottom dish & top dome
    const z = zStart + frac * Math.max(1, zSurfMm - zStart);
    const r = Math.max(2.0, profile.radiusAtZMm(z) - shellClearMm);
    lathePts.push(new THREE.Vector2(r * 0.001, z * 0.001));
  }
  const bodyGeo = new THREE.LatheGeometry(lathePts, radialSegs);
  const clipPlanes = clipPlane ? [clipPlane] : [];
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: effectiveColor,
    transparent: true,
    opacity: isOverfill ? 0.56 : 0.46,
    roughness: 0.14,
    metalness: 0.04,
    side: THREE.DoubleSide,
    depthWrite: false,
    clippingPlanes: clipPlanes,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'Liquid_Body';
  bodyMesh.renderOrder = 2;
  group.add(bodyMesh);
  meta.bodyMesh = bodyMesh;

  // 2. Multi-ring top meniscus disk (strictly bounded inside rSurfMm for vortex/wave animation)
  const rSurfM = rSurfMm * 0.001;
  const ySurfM = zSurfMm * 0.001;
  const verts = [];
  const radialNorm = [];
  const angles = [];
  const indices = [];

  for (let ri = 0; ri <= capRings; ri++) {
    const rn = ri / capRings;
    const r = rn * rSurfM;
    for (let ai = 0; ai <= radialSegs; ai++) {
      const ang = (ai / radialSegs) * Math.PI * 2;
      verts.push(Math.cos(ang) * r, ySurfM, Math.sin(ang) * r);
      radialNorm.push(rn);
      angles.push(ang);
    }
  }
  const stride = radialSegs + 1;
  for (let ri = 0; ri < capRings; ri++) {
    for (let ai = 0; ai < radialSegs; ai++) {
      const a = ri * stride + ai;
      const b = a + 1;
      const c = (ri + 1) * stride + ai;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }
  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  capGeo.setIndex(indices);
  capGeo.computeVertexNormals();

  const capCol = new THREE.Color(effectiveColor).offsetHSL(0, 0.04, 0.14);
  const capMat = new THREE.MeshPhysicalMaterial({
    color: capCol,
    transparent: true,
    opacity: isOverfill ? 0.72 : 0.62,
    roughness: 0.08,
    metalness: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
    clippingPlanes: clipPlanes,
  });
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.name = 'Liquid_Meniscus';
  capMesh.renderOrder = 3;
  group.add(capMesh);

  meta.capMesh = capMesh;
  meta.capBasePos = new Float32Array(verts);
  meta.capRadialNorm = new Float32Array(radialNorm);
  meta.capAngles = new Float32Array(angles);

  // 3. Crisp meniscus waterline torus ring at zSurfMm
  const tubeR = Math.max(0.004, Math.min(0.016, rSurfM * 0.014));
  const wlGeo = new THREE.TorusGeometry(Math.max(0.01, rSurfM - tubeR * 0.5), tubeR, 8, radialSegs);
  wlGeo.rotateX(Math.PI / 2);
  wlGeo.translate(0, ySurfM, 0);
  const wlCol = new THREE.Color(effectiveColor).offsetHSL(0, 0.06, -0.10);
  const wlMat = new THREE.MeshBasicMaterial({
    color: wlCol,
    transparent: true,
    opacity: 0.90,
    clippingPlanes: clipPlanes,
  });
  const wlMesh = new THREE.Mesh(wlGeo, wlMat);
  wlMesh.name = 'Liquid_Waterline_Ring';
  wlMesh.renderOrder = 4;
  group.add(wlMesh);
  meta.waterlineMesh = wlMesh;

  return group;
}

/**
 * Animates the meniscus vortex & surface ripple strictly bounded inside the vessel cavity.
 */
export function animateLiquidMeniscus(group, timeSec, omega, scaleH = 1.0) {
  const meta = group?.userData?.liquidMeta;
  if (!meta || !meta.capMesh || !meta.capBasePos) return;
  const pos = meta.capMesh.geometry.attributes.position;
  const arr = pos.array;
  const base = meta.capBasePos;
  const rNorm = meta.capRadialNorm;
  const angs = meta.capAngles;
  const dipScale = Math.min(0.14, 0.045 * scaleH, meta.fillHeightMm * 0.00035);
  const waveAmp = Math.min(0.012, 0.006 * scaleH);

  for (let i = 0; i < rNorm.length; i++) {
    const rn = rNorm[i];
    const ang = angs[i];
    // Pin outer edge (rn === 1) tightly to waterline ring
    const edgeTaper = 1 - rn * rn;
    const dip = edgeTaper * dipScale * omega;
    const wave = edgeTaper * Math.sin(ang * 3 - timeSec * 5.8 * Math.max(0.2, omega)) * waveAmp * omega;
    arr[i * 3 + 1] = base[i * 3 + 1] - dip + wave;
  }
  pos.needsUpdate = true;
  meta.capMesh.geometry.computeVertexNormals();
}

export function disposeLiquidGroup(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });
}
