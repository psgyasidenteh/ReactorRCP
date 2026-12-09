"""
Parametric B-Rep CAD builder for De Dietrich OPX AE 63 - 630 OptiMix reactors.
Uses build123d (OpenCASCADE) to produce exact solid multi-body assemblies
suitable for STEP (Fusion 360), STL, and animated PBR GLB export.

Note: Never nest `with bd.BuildPart()` blocks — build sub-parts independently
and combine them cleanly so no un-located shapes leak into parent builders.
"""

import math
from dataclasses import dataclass
from typing import List, Tuple

import build123d as bd
from build123d import Align, Axis, Location, Plane, Pos, Rot

from catalog.specs.opx_ae_optimix import DIN_FLANGES, ReactorSpec


@dataclass
class NamedPart:
    name: str
    material: str
    group: str  # Static group or animated node ("Agitator_Rotor", "Bottom_Valve_Plug")
    shape: bd.Shape


def _make_torispherical_profile_pts(
    diameter: float,
    crown_height: float,
    straight_skirt: float,
    n_pts: int = 22,
) -> List[Tuple[float, float]]:
    """
    Generate smooth (r, z) points for a DIN 28011-style elliptical/torispherical
    dished head profile from centerline (r=0, z=crown_height) down to skirt (r=R, z=-straight_skirt).
    """
    r_max = diameter / 2.0
    pts: List[Tuple[float, float]] = []
    for i in range(n_pts + 1):
        theta = (math.pi / 2.0) * (i / n_pts)
        r = r_max * math.sin(theta)
        z = crown_height * math.cos(theta)
        pts.append((r, z))
    if straight_skirt > 0:
        pts.append((r_max, -straight_skirt))
    return pts


def _make_shell_body(
    inner_d: float,
    wall_t: float,
    cyl_h: float,
    head_crown_h: float,
) -> bd.Part:
    """Create a revolved pressure vessel shell (cylinder + bottom dished head, open top)."""
    r_in = inner_d / 2.0
    r_out = r_in + wall_t

    pts_bot_out = _make_torispherical_profile_pts(inner_d + 2 * wall_t, head_crown_h + wall_t, 0.0, 20)
    pts_bot_in = _make_torispherical_profile_pts(inner_d, head_crown_h, 0.0, 20)

    outer_pts = [(r, -z) for (r, z) in pts_bot_out]
    inner_pts = [(r, -z) for (r, z) in pts_bot_in]

    with bd.BuildPart() as bp:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                bd.Spline(outer_pts)
                bd.Line((r_out, 0), (r_out, cyl_h))
                bd.Line((r_out, cyl_h), (r_in, cyl_h))
                bd.Line((r_in, cyl_h), (r_in, 0))
                bd.Spline(list(reversed(inner_pts)))
                bd.Line((0, -head_crown_h), (0, -(head_crown_h + wall_t)))
            bd.make_face()
        bd.revolve(axis=Axis.Z, revolution_arc=360)
    return bp.part


def _make_upper_dome(
    inner_d: float,
    wall_t: float,
    head_crown_h: float,
    skirt_h: float,
    z_upper_tan: float,
    z_parting: float,
) -> bd.Part:
    """Create revolved upper torispherical head dome from z_parting up to z_upper_tan + head_crown_h + wall_t."""
    r_in = inner_d / 2.0
    r_out = r_in + wall_t
    pts_top_out = _make_torispherical_profile_pts(inner_d + 2 * wall_t, head_crown_h + wall_t, skirt_h, 20)
    pts_top_in = _make_torispherical_profile_pts(inner_d, head_crown_h, skirt_h, 20)

    with bd.BuildPart() as bp:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                bd.Spline([(r, z_upper_tan + z) for (r, z) in pts_top_out[:-1]])
                bd.Line((r_out, z_upper_tan), (r_out, z_parting))
                bd.Line((r_out, z_parting), (r_in, z_parting))
                bd.Line((r_in, z_parting), (r_in, z_upper_tan))
                bd.Spline(list(reversed([(r, z_upper_tan + z) for (r, z) in pts_top_in[:-1]])))
                bd.Line((0, z_upper_tan + head_crown_h), (0, z_upper_tan + head_crown_h + wall_t))
            bd.make_face()
        bd.revolve(axis=Axis.Z, revolution_arc=360)
    return bp.part


def _make_din_flange(
    dn: int,
    length: float,
    with_bolts: bool = True,
    blind: bool = False,
) -> bd.Part:
    """
    Create a DIN EN 1092-1 / DIN 28136 flanged nozzle extending along +Z from z=0 to z=length.
    Top mating flange face is at z=length.
    """
    spec = DIN_FLANGES[dn]
    pipe_od = spec["pipe_od"]
    pipe_id = max(pipe_od - 2 * max(4.0, pipe_od * 0.06), dn * 0.92)
    fl_od = spec["flange_od"]
    fl_t = spec["flange_t"]
    bcd = spec["bcd"]
    n_bolts = int(spec["bolts"])

    with bd.BuildPart() as bp:
        bd.Cylinder(radius=pipe_od / 2.0, height=length, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, length - fl_t))):
            bd.Cylinder(radius=fl_od / 2.0, height=fl_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, length - 2.0))):
            bd.Cylinder(radius=(pipe_od + fl_od) * 0.25, height=2.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        if not blind:
            bd.Cylinder(
                radius=pipe_id / 2.0,
                height=length + 4.0,
                align=(Align.CENTER, Align.CENTER, Align.MIN),
                mode=bd.Mode.SUBTRACT,
            )
        bolt_pts = [
            (
                (bcd / 2.0) * math.cos(2 * math.pi * i / n_bolts),
                (bcd / 2.0) * math.sin(2 * math.pi * i / n_bolts),
                length - fl_t - 1.0,
            )
            for i in range(n_bolts)
        ]
        for bx, by, bz in bolt_pts:
            with bd.Locations(Location((bx, by, bz))):
                if with_bolts:
                    bd.Cylinder(radius=spec["hole_d"] * 0.28, height=fl_t + 8.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
                else:
                    bd.Cylinder(
                        radius=spec["hole_d"] / 2.0,
                        height=fl_t + 2.0,
                        align=(Align.CENTER, Align.CENTER, Align.MIN),
                        mode=bd.Mode.SUBTRACT,
                    )
    return bp.part


def _make_capsule_baffle(baffle_w: float, baffle_h: float) -> bd.Part:
    """Create a single vertical capsule-shaped OptiMix wall baffle centered at origin."""
    rib_len = max(baffle_h - baffle_w, baffle_w)
    with bd.BuildPart() as bp:
        with bd.Locations(Location((0, 0, -rib_len / 2.0))):
            bd.Cylinder(radius=baffle_w / 2.0, height=rib_len, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, rib_len / 2.0))):
            bd.Sphere(radius=baffle_w / 2.0)
        with bd.Locations(Location((0, 0, -rib_len / 2.0))):
            bd.Sphere(radius=baffle_w / 2.0)
    return bp.part


def _alpha_to_xy(alpha_deg: float) -> Tuple[float, float]:
    """Convert De Dietrich top-view angle alpha (0 deg at -X / 9 o'clock, clockwise) to XY unit vector."""
    rad = math.radians(alpha_deg)
    return (-math.cos(rad), math.sin(rad))


def _make_nozzle_location(alpha_deg: float, radius_r: float, beta_deg: float, base_z: float) -> Location:
    """Compute Location at (ux*R, uy*R, base_z) with +Z tilted outward by beta_deg."""
    ux, uy = _alpha_to_xy(alpha_deg)
    px, py = ux * radius_r, uy * radius_r
    if abs(beta_deg) < 1e-6:
        return Location((px, py, base_z))
    phi_deg = math.degrees(math.atan2(uy, ux))
    return Pos(px, py, base_z) * Rot(0, 0, phi_deg) * Rot(0, beta_deg, 0)


def _dome_z_at_r(r: float, d1: float, dome_h: float, wall_t: float) -> float:
    """Height above upper tangent on outer upper torispherical head at radial offset r."""
    r_out = d1 / 2.0 + wall_t
    ratio = min(0.98, r / r_out)
    return (dome_h + wall_t) * math.sqrt(max(0.0, 1.0 - ratio * ratio))


def build_opx_ae_reactor(spec: ReactorSpec) -> List[NamedPart]:
    """
    Build all sub-assemblies of an OPX AE OptiMix reactor from its ReactorSpec.
    Coordinates: Z-up in mm, floor at Z = 0.
    """
    parts: List[NamedPart] = []

    wall_t = 10.0 if spec.d1 <= 600 else (12.0 if spec.d1 <= 800 else 14.0)
    jacket_wall_t = 6.0 if spec.d2 <= 700 else 8.0
    flange_thick = 28.0 if spec.d1 <= 600 else 34.0
    flange_od = spec.d1 + 2 * wall_t + (96.0 if spec.d1 <= 600 else 120.0)

    # Vertical datum elevations (mm from floor Z=0)
    z_l_face = spec.h6_min
    z_jacket_bot = z_l_face + spec.h4
    z_parting = z_jacket_bot + spec.h1
    z_upper_flange_top = z_parting + 10.0
    z_crown_top = z_jacket_bot + spec.h2
    z_drive_mount = z_crown_top + spec.h3
    z_motor_top = z_drive_mount + spec.h_drive

    # Torispherical head proportions matching h5 & h4
    inner_head_h = max(spec.d1 * 0.21, spec.h5 - 48.0)
    jacket_head_h = inner_head_h + (spec.d2 - spec.d1) * 0.42
    jacket_gap_bot = max(28.0, (spec.d2 - spec.d1) * 0.40)
    z_inner_bot_tan = z_jacket_bot + jacket_gap_bot + (jacket_head_h - inner_head_h) * 0.25
    inner_bot_crown_z = z_inner_bot_tan - inner_head_h - wall_t
    if inner_bot_crown_z < z_jacket_bot + jacket_gap_bot:
        z_inner_bot_tan += (z_jacket_bot + jacket_gap_bot) - inner_bot_crown_z

    inner_cyl_h = z_parting - z_inner_bot_tan
    upper_dome_skirt = max(20.0, spec.h5 - inner_head_h - wall_t)
    z_upper_tan = z_upper_flange_top + upper_dome_skirt

    # ------------------------------------------------------------------
    # 1. LOWER GLASS-LINED VESSEL BODY + OPTIMIX BAFFLES + BOTTOM OUTLET L
    # ------------------------------------------------------------------
    lower_shell = _make_shell_body(spec.d1, wall_t, inner_cyl_h, inner_head_h).located(
        Location((0, 0, z_inner_bot_tan))
    )
    baffle_h = inner_cyl_h * 0.68
    baffle_z_mid = z_inner_bot_tan + inner_cyl_h * 0.48
    baffle_w = spec.f * 1.05
    baffle_proto = _make_capsule_baffle(baffle_w, baffle_h)
    baffles = []
    for b_alpha in (30.0, 150.0, 270.0):
        ux, uy = _alpha_to_xy(b_alpha)
        phi = math.degrees(math.atan2(uy, ux))
        r_center = spec.d1 / 2.0 - spec.f * 0.35
        baffles.append(baffle_proto.located(Pos(ux * r_center, uy * r_center, baffle_z_mid) * Rot(0, 0, phi)))

    l_len = (z_inner_bot_tan - inner_head_h) - z_l_face + 18.0
    l_noz = _make_din_flange(spec.dn_l, length=l_len, with_bolts=False, blind=False).located(
        Pos(0, 0, z_l_face + l_len) * Rot(180, 0, 0)
    )
    l_bore_r = max(spec.dn_l * 0.46, DIN_FLANGES[spec.dn_l]["pipe_od"] / 2.0 - 6.0)

    with bd.BuildPart() as bp_lower:
        bd.add(lower_shell)
        with bd.Locations(Location((0, 0, z_parting - flange_thick))):
            bd.Cylinder(radius=flange_od / 2.0, height=flange_thick, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(
                radius=spec.d1 / 2.0,
                height=flange_thick + 2.0,
                align=(Align.CENTER, Align.CENTER, Align.MIN),
                mode=bd.Mode.SUBTRACT,
            )
        for baf in baffles:
            bd.add(baf)
        bd.add(l_noz)
        with bd.Locations(Location((0, 0, z_l_face - 2.0))):
            bd.Cylinder(
                radius=l_bore_r,
                height=(z_inner_bot_tan - inner_head_h) - z_l_face + 40.0,
                align=(Align.CENTER, Align.CENTER, Align.MIN),
                mode=bd.Mode.SUBTRACT,
            )

    parts.append(NamedPart("Vessel_Lower_Body", "cobalt_glass_steel", "Static_Vessel", bp_lower.part))

    # ------------------------------------------------------------------
    # 2. UPPER GLASS-LINED HEAD + CLAMP FLANGE + NOZZLES (M, N1..N10)
    # ------------------------------------------------------------------
    upper_dome = _make_upper_dome(spec.d1, wall_t, inner_head_h, upper_dome_skirt, z_upper_tan, z_parting)
    m_len = z_drive_mount - (z_crown_top - 22.0)
    m_noz = _make_din_flange(spec.dn_m, length=m_len, with_bolts=True, blind=False).located(
        Location((0, 0, z_crown_top - 22.0))
    )
    m_bore_r = max(spec.dn_m * 0.46, DIN_FLANGES[spec.dn_m]["pipe_od"] / 2.0 - 6.0)

    peripheral_nozzles = []
    nozzle_face_locs = {}
    for n_key, nspec in spec.nozzles.items():
        dome_surface_z = z_upper_tan + _dome_z_at_r(nspec.radius_r, spec.d1, inner_head_h, wall_t)
        if abs(nspec.beta_deg) < 1e-6:
            z_base = dome_surface_z - 22.0
            n_len = max((z_parting + nspec.h13) - z_base, 45.0)
            loc = _make_nozzle_location(nspec.alpha_deg, nspec.radius_r, 0.0, z_base)
        else:
            z_base = dome_surface_z - 18.0
            n_len = nspec.h13 + 18.0
            loc = _make_nozzle_location(nspec.alpha_deg, nspec.radius_r, nspec.beta_deg, z_base)

        noz_part = _make_din_flange(nspec.dn, length=n_len, with_bolts=True, blind=False).located(loc)
        n_bore_r = max(nspec.dn * 0.46, DIN_FLANGES[nspec.dn]["pipe_od"] / 2.0 - 6.0)
        peripheral_nozzles.append((noz_part, loc, n_len, n_bore_r))
        nozzle_face_locs[n_key] = loc * Location((0, 0, n_len))

    with bd.BuildPart() as bp_upper:
        bd.add(upper_dome)
        with bd.Locations(Location((0, 0, z_parting))):
            bd.Cylinder(radius=flange_od / 2.0, height=flange_thick, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(
                radius=spec.d1 / 2.0,
                height=flange_thick + 2.0,
                align=(Align.CENTER, Align.CENTER, Align.MIN),
                mode=bd.Mode.SUBTRACT,
            )
        bd.add(m_noz)
        with bd.Locations(Location((0, 0, z_crown_top - 40.0))):
            bd.Cylinder(radius=m_bore_r, height=m_len + 40.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        for noz_part, loc, n_len, n_bore_r in peripheral_nozzles:
            bd.add(noz_part)
            with bd.Locations(loc * Location((0, 0, -24.0))):
                bd.Cylinder(radius=n_bore_r, height=n_len + 30.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

    parts.append(NamedPart("Vessel_Upper_Head", "cobalt_glass_steel", "Static_Vessel", bp_upper.part))

    # ------------------------------------------------------------------
    # 2b. NOZZLE ACCESSORIES (N1 Sight-Glass Cover, N4 Light Glass, Clamp Bolts)
    # ------------------------------------------------------------------
    n1 = spec.nozzles["N1"]
    n1_fl = DIN_FLANGES[n1.dn]
    with bd.BuildPart() as bp_n1_cov:
        bd.Cylinder(radius=n1_fl["flange_od"] / 2.0, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 16.0))):
            bd.Cylinder(radius=n1_fl["pipe_od"] * 0.42, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 12.0))):
            bd.Cylinder(radius=n1_fl["pipe_od"] * 0.30, height=20.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
    n1_cov_part = bp_n1_cov.part.located(nozzle_face_locs["N1"])

    n4 = spec.nozzles["N4"]
    n4_fl = DIN_FLANGES[n4.dn]
    with bd.BuildPart() as bp_n4_lamp:
        bd.Cylinder(radius=n4_fl["flange_od"] / 2.0, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 14.0))):
            bd.Cylinder(radius=n4_fl["pipe_od"] * 0.55, height=58.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 72.0))):
            bd.Cylinder(radius=n4_fl["pipe_od"] * 0.35, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    n4_lamp_part = bp_n4_lamp.part.located(nozzle_face_locs["N4"])

    with bd.BuildPart() as bp_acc:
        bd.add(n1_cov_part)
        bd.add(n4_lamp_part)
        n_clamps = 16 if spec.d1 <= 600 else (20 if spec.d1 <= 800 else 24)
        clamp_r = flange_od / 2.0 - 8.0
        for i in range(n_clamps):
            ang = 2 * math.pi * i / n_clamps
            cx, cy = clamp_r * math.cos(ang), clamp_r * math.sin(ang)
            with bd.Locations(Pos(cx, cy, z_parting - flange_thick - 6.0) * Rot(0, 0, math.degrees(ang))):
                bd.Box(24.0, 20.0, flange_thick * 2.0 + 12.0, align=(Align.CENTER, Align.CENTER, Align.MIN))

    parts.append(NamedPart("Nozzle_Hardware_Clamps", "stainless_steel", "Static_Vessel", bp_acc.part))

    with bd.BuildPart() as bp_glass:
        bd.Cylinder(radius=n1_fl["pipe_od"] * 0.30, height=10.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("Sight_Glass", "borosilicate_glass", "Static_Vessel", bp_glass.part.located(nozzle_face_locs["N1"] * Location((0, 0, 18.0)))))

    # ------------------------------------------------------------------
    # 3. HEATING / COOLING JACKET + JACKET NOZZLES (N11, N15, N16) + TEMP PAD
    # ------------------------------------------------------------------
    jacket_top_z = z_parting - flange_thick - 24.0
    jacket_tan_z = z_jacket_bot + jacket_head_h
    jacket_cyl_h = max(80.0, jacket_top_z - jacket_tan_z)

    j_shell = _make_shell_body(spec.d2 - 2 * jacket_wall_t, jacket_wall_t, jacket_cyl_h, jacket_head_h - jacket_wall_t).located(
        Location((0, 0, jacket_tan_z))
    )

    n11 = spec.jacket_nozzles["N11"]
    n11_ux, n11_uy = _alpha_to_xy(n11.alpha_deg)
    n11_r = spec.d2 * 0.24
    n11_face_z = z_l_face + 15.0
    n11_len = max((jacket_tan_z - jacket_head_h * 0.65) - n11_face_z, 60.0)
    n11_part = _make_din_flange(n11.dn, length=n11_len, with_bolts=True, blind=False).located(
        Pos(n11_ux * n11_r, n11_uy * n11_r, n11_face_z + n11_len) * Rot(180, 0, 0)
    )

    n15 = spec.jacket_nozzles["N15"]
    n15_ux, n15_uy = _alpha_to_xy(n15.alpha_deg)
    n15_phi = math.degrees(math.atan2(n15_uy, n15_ux))
    n15_z = jacket_top_z - 75.0
    n15_part = _make_din_flange(n15.dn, length=105.0, with_bolts=True, blind=False).located(
        Pos(n15_ux * (spec.d2 / 2.0 - 10.0), n15_uy * (spec.d2 / 2.0 - 10.0), n15_z) * Rot(0, 0, n15_phi) * Rot(0, 90, 0)
    )

    n16_part = None
    if "N16" in spec.jacket_nozzles:
        n16 = spec.jacket_nozzles["N16"]
        n16_ux, n16_uy = _alpha_to_xy(n16.alpha_deg)
        n16_phi = math.degrees(math.atan2(n16_uy, n16_ux))
        n16_z = jacket_tan_z + 60.0
        n16_part = _make_din_flange(n16.dn, length=105.0, with_bolts=True, blind=False).located(
            Pos(n16_ux * (spec.d2 / 2.0 - 10.0), n16_uy * (spec.d2 / 2.0 - 10.0), n16_z) * Rot(0, 0, n16_phi) * Rot(0, 90, 0)
        )

    tp_part = None
    if spec.nominal_capacity_l >= 160:
        tp_ux, tp_uy = _alpha_to_xy(180.0)
        tp_loc = Pos(tp_ux * (spec.d2 * 0.30), tp_uy * (spec.d2 * 0.30), jacket_tan_z - jacket_head_h * 0.52) * Rot(0, 138, 0)
        with bd.BuildPart() as bp_tp:
            bd.Cylinder(radius=22.0, height=95.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, 95.0))):
                bd.Cylinder(radius=32.0, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        tp_part = bp_tp.part.located(tp_loc)

    with bd.BuildPart() as bp_jacket:
        bd.add(j_shell)
        with bd.Locations(Location((0, 0, jacket_top_z - 10.0))):
            bd.Cylinder(radius=spec.d2 / 2.0, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(
                radius=spec.d1 / 2.0 + wall_t - 1.0,
                height=18.0,
                align=(Align.CENTER, Align.CENTER, Align.MIN),
                mode=bd.Mode.SUBTRACT,
            )
        bd.add(n11_part)
        bd.add(n15_part)
        if n16_part is not None:
            bd.add(n16_part)
        if tp_part is not None:
            bd.add(tp_part)

    parts.append(NamedPart("Heating_Jacket", "jacket_steel_blue", "Static_Jacket", bp_jacket.part))

    # ------------------------------------------------------------------
    # 4. SUPPORT SYSTEM (4 LUGS, 4 TUBULAR LEGS, OPTIONAL SUPPORT RING d7)
    # ------------------------------------------------------------------
    lug_shelf_z = z_parting - spec.h7_min
    lug_bot_z = z_parting - spec.h8_min
    lug_r_inner = spec.d2 / 2.0 - 6.0
    leg_r = spec.d2 / 2.0 + spec.lug_a * 0.62
    leg_pipe_r = 26.0 if spec.d1 <= 600 else 34.0

    with bd.BuildPart() as bp_lug_proto:
        with bd.Locations(Location((spec.lug_a / 2.0, 0, lug_shelf_z))):
            bd.Box(spec.lug_a + 12.0, spec.lug_b, 18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        gusset_h = max(40.0, lug_shelf_z - lug_bot_z)
        with bd.Locations(Location((spec.lug_a * 0.35, 0, lug_bot_z))):
            bd.Box(spec.lug_a * 0.72, 16.0, gusset_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
    lug_proto = bp_lug_proto.part

    lug_parts = []
    leg_coords = []
    for idx in range(spec.support_legs_qty):
        ang = 45.0 + idx * (360.0 / spec.support_legs_qty)
        ux, uy = _alpha_to_xy(ang)
        phi = math.degrees(math.atan2(uy, ux))
        lug_parts.append(lug_proto.located(Pos(ux * lug_r_inner, uy * lug_r_inner, 0) * Rot(0, 0, phi)))
        leg_coords.append((ux * leg_r, uy * leg_r))

    with bd.BuildPart() as bp_sup:
        for lp in lug_parts:
            bd.add(lp)
        for lx, ly in leg_coords:
            with bd.Locations(Location((lx, ly, 24.0))):
                bd.Cylinder(radius=leg_pipe_r, height=max(100.0, lug_shelf_z - 24.0), align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((lx, ly, 0.0))):
                bd.Cylinder(radius=leg_pipe_r * 1.9, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((lx, ly, 18.0))):
                bd.Cylinder(radius=leg_pipe_r * 0.65, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        if spec.d7 is not None and spec.h12_min is not None:
            ring_z = z_l_face + spec.h12_min
            with bd.Locations(Location((0, 0, ring_z))):
                bd.Cylinder(radius=spec.d7 / 2.0, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
                bd.Cylinder(radius=spec.d2 / 2.0 - 4.0, height=26.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

    parts.append(NamedPart("Support_System", "carbon_steel_grey", "Static_Support", bp_sup.part))

    # ------------------------------------------------------------------
    # 5. MDL DRIVE LANTERN, SEAL, THERMOSYPHON POT & ELECTRIC MOTOR
    # ------------------------------------------------------------------
    m_fl = DIN_FLANGES[spec.dn_m]
    drive_base_r = m_fl["flange_od"] / 2.0
    lantern_h = spec.h_drive * 0.42
    gearbox_h = spec.h_drive * 0.24
    z_lan_bot = z_drive_mount + 24.0
    z_lan_top = z_drive_mount + lantern_h
    z_gb = z_lan_top
    gb_r = drive_base_r * 0.86
    z_mot = z_gb + gearbox_h + 18.0
    mot_len = max(140.0, z_motor_top - z_mot)
    mot_r = gb_r * 0.88
    pot_x = drive_base_r + 68.0
    pot_z = z_lan_bot + lantern_h * 0.16

    with bd.BuildPart() as bp_drive:
        with bd.Locations(Location((0, 0, z_drive_mount))):
            bd.Cylinder(radius=drive_base_r, height=24.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_lan_top - 24.0))):
            bd.Cylinder(radius=drive_base_r * 0.92, height=24.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        col_r = drive_base_r * 0.76
        for i in range(4):
            ang = 45.0 + i * 90.0
            cx, cy = col_r * math.cos(math.radians(ang)), col_r * math.sin(math.radians(ang))
            with bd.Locations(Pos(cx, cy, z_lan_bot) * Rot(0, 0, ang)):
                bd.Box(26.0, 26.0, lantern_h - 24.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_lan_bot + 10.0))):
            bd.Cylinder(radius=drive_base_r * 0.46, height=lantern_h * 0.45, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((pot_x, 0, pot_z))):
            bd.Cylinder(radius=46.0, height=130.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((pot_x, 0, pot_z + 130.0))):
            bd.Cylinder(radius=52.0, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        for dz in (28.0, 78.0):
            with bd.Locations(Pos(drive_base_r * 0.4, 0, pot_z + dz) * Rot(0, 90, 0)):
                bd.Cylinder(radius=7.0, height=pot_x - drive_base_r * 0.4, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_gb))):
            bd.Cylinder(radius=gb_r, height=gearbox_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_gb + gearbox_h))):
            bd.Cylinder(radius=gb_r * 1.05, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_mot))):
            bd.Cylinder(radius=mot_r, height=mot_len * 0.80, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((mot_r * 0.85, 0, z_mot + mot_len * 0.35))):
            bd.Box(48.0, 68.0, 76.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_mot + mot_len * 0.80))):
            bd.Cylinder(radius=mot_r * 0.94, height=mot_len * 0.20, align=(Align.CENTER, Align.CENTER, Align.MIN))
        for fi in range(12):
            fang = fi * 30.0
            fx, fy = (mot_r + 3.0) * math.cos(math.radians(fang)), (mot_r + 3.0) * math.sin(math.radians(fang))
            with bd.Locations(Pos(fx, fy, z_mot + mot_len * 0.12) * Rot(0, 0, fang)):
                bd.Box(8.0, 4.0, mot_len * 0.62, align=(Align.CENTER, Align.CENTER, Align.MIN))

    parts.append(NamedPart("MDL_Drive_Motor", "drive_slate_blue", "Static_Drive", bp_drive.part))

    # ------------------------------------------------------------------
    # 6. ANIMATABLE AGITATOR ROTOR (SHAFT + 3-BLADE OPTIMIX IMPELLER d4)
    # ------------------------------------------------------------------
    shaft_d = 42.0 if spec.d1 <= 600 else (55.0 if spec.d1 <= 800 else 70.0)
    z_impeller = z_inner_bot_tan - inner_head_h * 0.30
    z_shaft_top = z_drive_mount + spec.h_drive * 0.35

    blade_r_outer = spec.d4 / 2.0
    blade_r_inner = shaft_d * 0.75
    blade_len = blade_r_outer - blade_r_inner
    blade_h = max(36.0, spec.d4 * 0.14)
    blade_t = max(12.0, spec.d4 * 0.04)

    with bd.BuildPart() as bp_blade:
        with bd.Locations(Pos(blade_r_inner + blade_len / 2.0, 0, 0) * Rot(34, 0, 0)):
            bd.Box(blade_len, blade_t, blade_h, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        with bd.Locations(Pos(blade_r_outer, 0, 0) * Rot(34, 0, 0)):
            bd.Cylinder(radius=blade_t / 2.0, height=blade_h, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    blade_proto = bp_blade.part
    blades = [blade_proto.located(Rot(0, 0, 60.0 + bi * 120.0)) for bi in range(3)]

    with bd.BuildPart() as bp_agitator:
        bd.Cylinder(radius=shaft_d / 2.0, height=z_shaft_top - z_impeller, align=(Align.CENTER, Align.CENTER, Align.MIN))
        bd.Cylinder(radius=shaft_d * 0.95, height=shaft_d * 1.4, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        for b in blades:
            bd.add(b)

    parts.append(
        NamedPart(
            "Agitator_Rotor",
            "cobalt_glass_steel",
            "Agitator_Rotor",
            bp_agitator.part.located(Location((0, 0, z_impeller))),
        )
    )

    # ------------------------------------------------------------------
    # 7. BOTTOM OUTLET FLUSH VALVE (BODY STATIC + ANIMATABLE VALVE PLUG)
    # ------------------------------------------------------------------
    l_fl = DIN_FLANGES[spec.dn_l]
    with bd.BuildPart() as bp_valve_body:
        bd.Cylinder(radius=l_fl["flange_od"] / 2.0, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        with bd.Locations(Location((0, 0, -22.0))):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.65, height=90.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        with bd.Locations(Pos(0, 0, -68.0) * Rot(0, 90, 0)):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.45, height=95.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, 95.0))):
                bd.Cylinder(radius=l_fl["flange_od"] * 0.42, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, -112.0))):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.24, height=34.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        with bd.Locations(Location((0, 0, -145.0))):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.85, height=70.0, align=(Align.CENTER, Align.CENTER, Align.MAX))

    parts.append(NamedPart("Bottom_Valve_Body", "stainless_steel", "Static_Vessel", bp_valve_body.part.located(Location((0, 0, z_l_face)))))

    with bd.BuildPart() as bp_valve_plug:
        plug_r = max(spec.dn_l * 0.42, l_fl["pipe_od"] * 0.36)
        bd.Cylinder(radius=plug_r * 0.32, height=130.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        bd.Cylinder(radius=plug_r, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))

    parts.append(NamedPart("Bottom_Valve_Plug", "ptfe_white", "Bottom_Valve_Plug", bp_valve_plug.part.located(Location((0, 0, z_l_face + 28.0)))))

    return parts
