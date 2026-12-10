"""
Pro-grade mechanical engineering B-Rep CAD builder for De Dietrich OPX AE 63 - 630 OptiMix reactors.
Produces a 16-component hierarchical multi-material assembly with authentic DIN flanges,
hexagonal fasteners & nuts, PTFE gaskets, forged C-clamps, swept OptiMix impeller blades,
double mechanical seal + thermosyphon barrier piping, TEFC finned motor with eyebolts & cable glands,
gusseted support legs/ring, and flush-bottom outlet ram valve.
"""

import math
from dataclasses import dataclass
from typing import Dict, List, Tuple

import build123d as bd
from build123d import Align, Axis, Location, Plane, Pos, Rot

from catalog.specs.opx_ae_optimix import DIN_FLANGES, ReactorSpec


@dataclass
class NamedPart:
    name: str
    material: str
    group: str  # "Static_Vessel", "Static_Jacket", "Static_Support", "Static_Drive", "Agitator_Rotor", "Bottom_Valve_Plug"
    shape: bd.Shape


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
    r_out = d1 / 2.0 + wall_t
    ratio = min(0.98, r / r_out)
    return (dome_h + wall_t) * math.sqrt(max(0.0, 1.0 - ratio * ratio))


def _make_torispherical_profile_pts(
    diameter: float,
    crown_height: float,
    straight_skirt: float,
    n_pts: int = 24,
) -> List[Tuple[float, float]]:
    r_max = diameter / 2.0
    pts: List[Tuple[float, float]] = []
    for i in range(n_pts + 1):
        theta = (math.pi / 2.0) * (i / n_pts)
        pts.append((r_max * math.sin(theta), crown_height * math.cos(theta)))
    if straight_skirt > 0:
        pts.append((r_max, -straight_skirt))
    return pts


def _make_shell_body(inner_d: float, wall_t: float, cyl_h: float, head_crown_h: float) -> bd.Part:
    r_in = inner_d / 2.0
    r_out = r_in + wall_t
    pts_bot_out = _make_torispherical_profile_pts(inner_d + 2 * wall_t, head_crown_h + wall_t, 0.0, 22)
    pts_bot_in = _make_torispherical_profile_pts(inner_d, head_crown_h, 0.0, 22)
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


def _make_upper_cavity(
    inner_d: float,
    head_crown_h: float,
    z_upper_tan: float,
    z_parting: float,
) -> bd.Part:
    """Solid interior volume of the upper dome to trim embedded nozzle stubs flush inside."""
    r_in = inner_d / 2.0
    pts_top_in = _make_torispherical_profile_pts(inner_d, head_crown_h, 0.0, 22)
    with bd.BuildPart() as bp:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                bd.Spline([(r, z_upper_tan + z) for (r, z) in pts_top_in])
                bd.Line((r_in, z_upper_tan), (r_in, z_parting - 4.0))
                bd.Line((r_in, z_parting - 4.0), (0.0, z_parting - 4.0))
                bd.Line((0.0, z_parting - 4.0), (0.0, z_upper_tan + head_crown_h))
            bd.make_face()
        bd.revolve(axis=Axis.Z, revolution_arc=360)
    return bp.part


def _make_lower_cavity(
    inner_d: float,
    cyl_h: float,
    head_crown_h: float,
    z_inner_bot_tan: float,
) -> bd.Part:
    """Solid interior volume of the lower vessel to trim embedded bottom nozzle L flush inside."""
    r_in = inner_d / 2.0
    pts_bot_in = _make_torispherical_profile_pts(inner_d, head_crown_h, 0.0, 22)
    inner_pts = [(r, z_inner_bot_tan - z) for (r, z) in pts_bot_in]
    with bd.BuildPart() as bp:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                bd.Spline(inner_pts)
                bd.Line((r_in, z_inner_bot_tan), (r_in, z_inner_bot_tan + cyl_h + 2.0))
                bd.Line((r_in, z_inner_bot_tan + cyl_h + 2.0), (0.0, z_inner_bot_tan + cyl_h + 2.0))
                bd.Line((0.0, z_inner_bot_tan + cyl_h + 2.0), (0.0, z_inner_bot_tan - head_crown_h))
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
    r_in = inner_d / 2.0
    r_out = r_in + wall_t
    pts_top_out = _make_torispherical_profile_pts(inner_d + 2 * wall_t, head_crown_h + wall_t, skirt_h, 22)
    pts_top_in = _make_torispherical_profile_pts(inner_d, head_crown_h, skirt_h, 22)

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


def _make_hex_bolt_proto(bolt_m: int, grip_len: float, with_nut: bool = True) -> bd.Part:
    """
    Create a DIN 933 hex bolt + washers + optional DIN 934 hex nut along +Z.
    Head sits below z=0 (from -head_h to 0), shank goes from z=0 to z=grip_len + protrusion.
    """
    af = 24.0 if bolt_m <= 16 else 30.0
    head_h = 10.0 if bolt_m <= 16 else 12.5
    nut_h = 14.0 if bolt_m <= 16 else 17.0
    hex_r = af / math.sqrt(3.0)
    washer_r = af * 0.64
    washer_t = 3.0
    shank_len = grip_len + (nut_h + 10.0 if with_nut else 4.0)

    with bd.BuildPart() as bp:
        # Hex head
        with bd.Locations(Location((0, 0, -head_h - washer_t))):
            with bd.BuildSketch():
                bd.RegularPolygon(radius=hex_r, side_count=6)
            bd.extrude(amount=head_h)
        # Top washer
        with bd.Locations(Location((0, 0, -washer_t))):
            bd.Cylinder(radius=washer_r, height=washer_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Threaded shank
        bd.Cylinder(radius=bolt_m / 2.0, height=shank_len, align=(Align.CENTER, Align.CENTER, Align.MIN))
        if with_nut:
            with bd.Locations(Location((0, 0, grip_len))):
                bd.Cylinder(radius=washer_r, height=washer_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, grip_len + washer_t))):
                with bd.BuildSketch():
                    bd.RegularPolygon(radius=hex_r, side_count=6)
                bd.extrude(amount=nut_h)
    return bp.part


def _make_flange_bolt_ring(dn: int, z_bottom: float, grip_len: float, with_nut: bool = True) -> List[bd.Part]:
    """Generate all hex bolts positioned on the DIN BCD for flange size DN."""
    spec = DIN_FLANGES[dn]
    bcd = spec["bcd"]
    n_bolts = int(spec["bolts"])
    bolt_m = int(spec["bolt_m"])
    proto = _make_hex_bolt_proto(bolt_m, grip_len, with_nut=with_nut)
    bolts = []
    for i in range(n_bolts):
        ang = 2 * math.pi * i / n_bolts
        bx, by = (bcd / 2.0) * math.cos(ang), (bcd / 2.0) * math.sin(ang)
        bolts.append(proto.located(Pos(bx, by, z_bottom) * Rot(0, 0, math.degrees(ang))))
    return bolts


def _make_ptfe_gasket(inner_d: float, outer_d: float, thickness: float = 3.5) -> bd.Part:
    with bd.BuildPart() as bp:
        bd.Cylinder(radius=outer_d / 2.0, height=thickness, align=(Align.CENTER, Align.CENTER, Align.MIN))
        bd.Cylinder(radius=inner_d / 2.0, height=thickness + 2.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
    return bp.part


def _make_din_nozzle(dn: int, length: float, add_weld_collar: bool = False) -> bd.Part:
    """
    Create a DIN 28136 glass-lined nozzle with smooth cylindrical pulled-neck pipe,
    raised sealing face, loose backing flange, and drilled bolt holes.
    Extends along +Z from z=0 to z=length (mating face at z=length).
    """
    spec = DIN_FLANGES[dn]
    pipe_od = spec["pipe_od"]
    pipe_id = max(pipe_od - 2 * max(4.5, pipe_od * 0.065), dn * 0.90)
    fl_od = spec["flange_od"]
    fl_t = spec["flange_t"]
    bcd = spec["bcd"]
    n_bolts = int(spec["bolts"])
    rf_od = (pipe_od + fl_od) * 0.49

    with bd.BuildPart() as bp:
        # Smooth neck pipe (embed_d ensures full 360-deg intersection into dome/shell)
        bd.Cylinder(radius=pipe_od / 2.0, height=length, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Backing flange sitting 4 mm below raised face
        with bd.Locations(Location((0, 0, length - fl_t - 3.0))):
            bd.Cylinder(radius=fl_od / 2.0, height=fl_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Raised glass-lined stub face (Form B, top at z=length)
        with bd.Locations(Location((0, 0, length - 4.0))):
            bd.Cylinder(radius=rf_od / 2.0, height=4.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Bore
        bd.Cylinder(radius=pipe_id / 2.0, height=length + 4.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        # Bolt holes
        for i in range(n_bolts):
            ang = 2 * math.pi * i / n_bolts
            bx, by = (bcd / 2.0) * math.cos(ang), (bcd / 2.0) * math.sin(ang)
            with bd.Locations(Location((bx, by, length - fl_t - 5.0))):
                bd.Cylinder(radius=spec["hole_d"] / 2.0, height=fl_t + 6.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
    return bp.part


def _make_capsule_baffle(baffle_w: float, baffle_h: float) -> bd.Part:
    rib_len = max(baffle_h - baffle_w, baffle_w)
    with bd.BuildPart() as bp:
        with bd.Locations(Location((0, 0, -rib_len / 2.0))):
            bd.Cylinder(radius=baffle_w / 2.0, height=rib_len, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, rib_len / 2.0))):
            bd.Sphere(radius=baffle_w / 2.0)
        with bd.Locations(Location((0, 0, -rib_len / 2.0))):
            bd.Sphere(radius=baffle_w / 2.0)
    return bp.part


def _make_c_clamp_proto(flange_pair_h: float, jaw_depth: float) -> bd.Part:
    """
    Authentic forged C-clamp wrapping upper and lower body flanges + vertical M20 stud & nut.
    Origin at radial outer flange rim, z=0 at parting line.
    """
    half_h = flange_pair_h / 2.0
    arm_t = 16.0
    spine_t = 18.0
    width = 34.0
    pts = [
        (-jaw_depth, half_h + arm_t),
        (spine_t, half_h + arm_t),
        (spine_t, -(half_h + arm_t)),
        (-jaw_depth, -(half_h + arm_t)),
        (-jaw_depth, -half_h),
        (2.0, -half_h),
        (2.0, half_h),
        (-jaw_depth, half_h),
    ]
    with bd.BuildPart() as bp:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                bd.Polyline(pts, close=True)
            bd.make_face()
        bd.extrude(amount=width / 2.0, both=True)
        # Vertical clamp bolt & hex nut on top jaw
        bx = -jaw_depth * 0.45
        with bd.Locations(Location((bx, 0, -half_h - arm_t - 6.0))):
            bd.Cylinder(radius=9.0, height=flange_pair_h + arm_t * 2.0 + 26.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((bx, 0, half_h + arm_t))):
            with bd.BuildSketch():
                bd.RegularPolygon(radius=15.5, side_count=6)
            bd.extrude(amount=14.0)
    return bp.part


def _make_pressure_gauge_parts(gauge_r: float, loc_center: Location) -> Tuple[bd.Part, bd.Part, bd.Part, bd.Part]:
    """
    Build a high-fidelity Bourdon-tube pressure gauge facing -Y in global coordinates
    (local +Z before rotation):
      - Stainless casing + recessed bezel rim
      - White dial face
      - 11 radial scale tick marks + tapered indicator needle + center cap
      - Clear borosilicate protective lens
    Returns (casing_bezel, dial_face, needle_and_ticks, glass_lens) located at loc_center.
    """
    depth = gauge_r * 0.56
    dial_r = gauge_r * 0.85

    with bd.BuildPart() as bp_case:
        # Back casing body
        bd.Cylinder(radius=gauge_r, height=depth * 0.85, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        # Front stepped bezel rim
        with bd.Locations(Location((0, 0, depth * 0.42))):
            bd.Cylinder(radius=gauge_r * 1.04, height=depth * 0.26, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(radius=dial_r, height=depth * 0.32, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

    with bd.BuildPart() as bp_dial:
        with bd.Locations(Location((0, 0, depth * 0.42))):
            bd.Cylinder(radius=dial_r, height=2.2, align=(Align.CENTER, Align.CENTER, Align.MIN))

    with bd.BuildPart() as bp_ticks:
        z_front = depth * 0.42 + 2.2
        # 11 radial scale ticks spanning 240 deg (-120 to +120 from top 12 o'clock)
        for ti in range(11):
            ang_deg = 90.0 + 120.0 - ti * 24.0
            ang_rad = math.radians(ang_deg)
            is_major = (ti % 2 == 0)
            tick_len = dial_r * (0.20 if is_major else 0.13)
            tick_w = max(1.1, gauge_r * (0.055 if is_major else 0.032))
            r_mid = dial_r * 0.78
            tx, ty = r_mid * math.cos(ang_rad), r_mid * math.sin(ang_rad)
            with bd.Locations(Pos(tx, ty, z_front) * Rot(0, 0, ang_deg)):
                bd.Box(tick_len, tick_w, 1.4, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Center pivot boss
        with bd.Locations(Location((0, 0, z_front))):
            bd.Cylinder(radius=max(2.2, gauge_r * 0.12), height=3.2, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Tapered pointer needle angled toward ~3.5 bar (upper-left / 10:30 position)
        needle_deg = 128.0
        needle_len = dial_r * 0.76
        with bd.BuildSketch(Plane.XY.offset(z_front + 0.4)):
            with bd.BuildLine():
                bd.Polyline([
                    (-dial_r * 0.18, -gauge_r * 0.055),
                    (needle_len, 0.0),
                    (-dial_r * 0.18, gauge_r * 0.055),
                ], close=True)
            bd.make_face()
        with bd.Locations(Rot(0, 0, needle_deg)):
            bd.extrude(amount=1.8)

    with bd.BuildPart() as bp_lens:
        with bd.Locations(Location((0, 0, depth * 0.58))):
            bd.Cylinder(radius=dial_r - 0.5, height=1.6, align=(Align.CENTER, Align.CENTER, Align.MIN))

    return (
        bp_case.part.located(loc_center),
        bp_dial.part.located(loc_center),
        bp_ticks.part.located(loc_center),
        bp_lens.part.located(loc_center),
    )


def _make_swept_tube(pts: List[Tuple[float, float, float]], radius: float, fillet_r: float = 14.0) -> bd.Part:
    """Create a smooth 3D bent stainless tube along polyline points."""
    with bd.BuildPart() as bp:
        with bd.BuildLine() as bl:
            bd.FilletPolyline(*pts, radius=fillet_r)
        wire = bl.wires()[0]
        plane = bd.Plane(origin=wire @ 0, z_dir=wire % 0)
        with bd.BuildSketch(plane):
            bd.Circle(radius)
        bd.sweep()
    return bp.part


def _make_curved_impeller_blade(r_inner: float, r_outer: float, blade_h: float, blade_t: float) -> bd.Part:
    """
    Create a twisted, retreat-curve hydrofoil OptiMix impeller blade via multi-section loft.
    """
    sections_info = [
        (r_inner, 0.0, 38.0, blade_h * 1.05, blade_t * 1.15),
        (r_inner + (r_outer - r_inner) * 0.35, -blade_t * 0.6, 34.0, blade_h, blade_t),
        (r_inner + (r_outer - r_inner) * 0.72, -blade_t * 1.9, 29.0, blade_h * 0.90, blade_t * 0.90),
        (r_outer, -blade_t * 3.4, 24.0, blade_h * 0.78, blade_t * 0.80),
    ]
    with bd.BuildPart() as bp:
        for rx, y_sweep, pitch_deg, bh, bt in sections_info:
            pln = Plane.YZ.offset(rx)
            with bd.BuildSketch(pln):
                with bd.Locations(Location((y_sweep, 0))):
                    bd.SlotOverall(width=bh, height=bt, rotation=pitch_deg)
        bd.loft()
    return bp.part


def build_opx_ae_pro_reactor(spec: ReactorSpec) -> List[NamedPart]:
    """
    Build all 16+ pro-grade sub-assemblies for a De Dietrich OPX AE OptiMix reactor.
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

    # Shallow DIN-style torispherical proportions matching Page 1 drawing
    inner_head_h = max(spec.d1 * 0.16, 78.0)
    jacket_head_h = max(spec.d2 * 0.155, inner_head_h + (spec.d2 - spec.d1) * 0.12)
    jacket_gap_bot = max(32.0, (spec.d2 - spec.d1) * 0.36)
    z_inner_bot_tan = z_jacket_bot + jacket_gap_bot + inner_head_h
    inner_bot_crown_z = z_inner_bot_tan - inner_head_h - wall_t
    if inner_bot_crown_z < z_jacket_bot + jacket_gap_bot:
        z_inner_bot_tan += (z_jacket_bot + jacket_gap_bot) - inner_bot_crown_z

    inner_cyl_h = z_parting - z_inner_bot_tan
    upper_dome_h = max(spec.d1 * 0.21, spec.h5 - 48.0)
    upper_dome_skirt = max(20.0, spec.h5 - upper_dome_h - wall_t)
    z_upper_tan = z_upper_flange_top + upper_dome_skirt

    # Accumulators for multi-solid hardware groups
    fastener_solids: List[bd.Shape] = []
    gasket_solids: List[bd.Shape] = []
    brass_solids: List[bd.Shape] = []

    # ------------------------------------------------------------------
    # 01. LOWER GLASS-LINED VESSEL BODY + OPTIMIX BAFFLES + NOZZLE L
    # ------------------------------------------------------------------
    lower_shell = _make_shell_body(spec.d1, wall_t, inner_cyl_h, inner_head_h).located(
        Location((0, 0, z_inner_bot_tan))
    )
    baffle_h = inner_cyl_h * 0.70
    baffle_z_mid = z_inner_bot_tan + inner_cyl_h * 0.48
    baffle_w = spec.f * 1.12
    baffle_proto = _make_capsule_baffle(baffle_w, baffle_h)
    baffles = []
    for b_alpha in (30.0, 150.0, 270.0):
        ux, uy = _alpha_to_xy(b_alpha)
        phi = math.degrees(math.atan2(uy, ux))
        r_center = spec.d1 / 2.0 - spec.f * 0.36
        baffles.append(baffle_proto.located(Pos(ux * r_center, uy * r_center, baffle_z_mid) * Rot(0, 0, phi)))

    lower_cavity = _make_lower_cavity(spec.d1, inner_cyl_h, inner_head_h, z_inner_bot_tan)

    l_embed = 52.0
    l_len = (z_inner_bot_tan - inner_head_h) - z_l_face + l_embed
    l_loc = Pos(0, 0, z_l_face + l_len) * Rot(180, 0, 0)
    l_noz = _make_din_nozzle(spec.dn_l, length=l_len, add_weld_collar=False).located(l_loc)
    l_bore_r = max(spec.dn_l * 0.46, DIN_FLANGES[spec.dn_l]["pipe_od"] / 2.0 - 6.0)

    with bd.BuildPart() as bp_lower:
        bd.add(lower_shell)
        with bd.Locations(Location((0, 0, z_parting - flange_thick - 2.0))):
            bd.Cylinder(radius=flange_od / 2.0, height=flange_thick, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(radius=spec.d1 / 2.0, height=flange_thick + 2.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        for baf in baffles:
            bd.add(baf)
        bd.add(l_noz)
        # Trim any embedded L stub flush with the inner glass-lined cavity
        bd.add(lower_cavity, mode=bd.Mode.SUBTRACT)
        with bd.Locations(Location((0, 0, z_l_face - 2.0))):
            bd.Cylinder(
                radius=l_bore_r,
                height=(z_inner_bot_tan - inner_head_h) - z_l_face + 42.0,
                align=(Align.CENTER, Align.CENTER, Align.MIN),
                mode=bd.Mode.SUBTRACT,
            )

    parts.append(NamedPart("01_Lower_Vessel_Body", "cobalt_glass_steel", "Static_Vessel", bp_lower.part))

    # ------------------------------------------------------------------
    # 02. UPPER GLASS-LINED COVER HEAD + M + N1..N10 NOZZLES
    # ------------------------------------------------------------------
    upper_dome = _make_upper_dome(spec.d1, wall_t, upper_dome_h, upper_dome_skirt, z_upper_tan, z_parting + 2.0)
    upper_cavity = _make_upper_cavity(spec.d1, upper_dome_h, z_upper_tan, z_parting + 2.0)

    m_embed = 54.0
    m_len = z_drive_mount - (z_crown_top - m_embed)
    m_loc = Location((0, 0, z_crown_top - m_embed))
    m_noz = _make_din_nozzle(spec.dn_m, length=m_len, add_weld_collar=False).located(m_loc)
    m_bore_r = max(spec.dn_m * 0.46, DIN_FLANGES[spec.dn_m]["pipe_od"] / 2.0 - 6.0)

    peripheral_nozzles = []
    nozzle_face_locs: Dict[str, Location] = {}
    r_dome_out = spec.d1 / 2.0 + wall_t
    for n_key, nspec in spec.nozzles.items():
        nfl = DIN_FLANGES[nspec.dn]
        r_pipe = nfl["pipe_od"] / 2.0
        dome_surface_z = z_upper_tan + _dome_z_at_r(nspec.radius_r, spec.d1, upper_dome_h, wall_t)
        # Compute exact dome curvature drop across pipe radius so 100% of nozzle base embeds below outer dome surface
        r_outer_edge = min(r_dome_out - 2.0, nspec.radius_r + r_pipe * math.cos(math.radians(abs(nspec.beta_deg))))
        edge_z = z_upper_tan + _dome_z_at_r(r_outer_edge, spec.d1, upper_dome_h, wall_t)
        drop_dz = max(0.0, dome_surface_z - edge_z)
        embed_d = drop_dz + r_pipe * math.sin(math.radians(abs(nspec.beta_deg))) + 38.0

        if abs(nspec.beta_deg) < 1e-6:
            z_face = z_parting + nspec.h13
            n_len = max(z_face - (dome_surface_z - embed_d), embed_d + 28.0)
            loc = _make_nozzle_location(nspec.alpha_deg, nspec.radius_r, 0.0, z_face - n_len)
        else:
            # Tilted nozzle: h13 measured outward along nozzle axis from dome_surface_z
            n_len = embed_d + nspec.h13
            loc = _make_nozzle_location(nspec.alpha_deg, nspec.radius_r, nspec.beta_deg, dome_surface_z) * Location((0, 0, -embed_d))

        noz_part = _make_din_nozzle(nspec.dn, length=n_len, add_weld_collar=False).located(loc)
        n_bore_r = max(nspec.dn * 0.46, nfl["pipe_od"] / 2.0 - 6.0)
        peripheral_nozzles.append((n_key, nspec, noz_part, loc, n_len, n_bore_r, embed_d))
        nozzle_face_locs[n_key] = loc * Location((0, 0, n_len))

    with bd.BuildPart() as bp_upper:
        bd.add(upper_dome)
        with bd.Locations(Location((0, 0, z_parting + 2.0))):
            bd.Cylinder(radius=flange_od / 2.0, height=flange_thick, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(radius=spec.d1 / 2.0, height=flange_thick + 2.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        bd.add(m_noz)
        for _, _, noz_part, loc, n_len, n_bore_r, _ in peripheral_nozzles:
            bd.add(noz_part)
        # Trim all embedded nozzle stubs flush with the smooth inner dome cavity
        bd.add(upper_cavity, mode=bd.Mode.SUBTRACT)
        # Bore clean through-holes for M and all peripheral nozzles
        with bd.Locations(Location((0, 0, z_crown_top - m_embed - 15.0))):
            bd.Cylinder(radius=m_bore_r, height=m_len + 20.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        for _, _, _, loc, n_len, n_bore_r, _ in peripheral_nozzles:
            with bd.Locations(loc * Location((0, 0, -15.0))):
                bd.Cylinder(radius=n_bore_r, height=n_len + 22.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

    parts.append(NamedPart("02_Upper_Cover_Head", "cobalt_glass_steel", "Static_Vessel", bp_upper.part))

    # ------------------------------------------------------------------
    # 03. FORGED BODY FLANGE C-CLAMPS & BOLTS
    # ------------------------------------------------------------------
    n_clamps = 16 if spec.d1 <= 600 else (20 if spec.d1 <= 800 else 24)
    clamp_proto = _make_c_clamp_proto(flange_pair_h=flange_thick * 2.0 + 4.0, jaw_depth=36.0)
    c_clamps = []
    clamp_outer_r = flange_od / 2.0 + 2.0
    for i in range(n_clamps):
        ang = 360.0 * i / n_clamps
        rad = math.radians(ang)
        cx, cy = clamp_outer_r * math.cos(rad), clamp_outer_r * math.sin(rad)
        c_clamps.append(clamp_proto.located(Pos(cx, cy, z_parting) * Rot(0, 0, ang)))
    parts.append(NamedPart("03_Body_Flange_C_Clamps", "forged_steel_zinc", "Static_Vessel", bd.Compound(label="C_Clamps", children=c_clamps)))

    # ------------------------------------------------------------------
    # 04 & 05. PTFE ENVELOPE GASKETS + DIN HEX BOLT FASTENERS
    # ------------------------------------------------------------------
    # Main body flange PTFE gasket
    gasket_solids.append(_make_ptfe_gasket(spec.d1 + 2.0, spec.d1 + 2 * wall_t + 36.0, 4.0).located(Location((0, 0, z_parting - 2.0))))

    # Central M flange gasket + bolts (bolting M to Drive base)
    m_fl = DIN_FLANGES[spec.dn_m]
    gasket_solids.append(_make_ptfe_gasket(spec.dn_m * 0.95, m_fl["pipe_od"] + 26.0, 3.0).located(Location((0, 0, z_drive_mount))))
    fastener_solids.extend(_make_flange_bolt_ring(spec.dn_m, z_drive_mount - m_fl["flange_t"] - 3.0, m_fl["flange_t"] + 27.0, with_nut=True))

    # Peripheral nozzle gaskets / blind flanges / fasteners
    for n_key, nspec, _, loc, n_len, _, _ in peripheral_nozzles:
        nfl = DIN_FLANGES[nspec.dn]
        face_loc = nozzle_face_locs[n_key]
        if n_key in ("N1", "N4"):
            gasket_solids.append(_make_ptfe_gasket(nspec.dn * 0.95, nfl["pipe_od"] + 24.0, 3.0).located(face_loc))
            bolt_ring = _make_flange_bolt_ring(nspec.dn, -nfl["flange_t"] - 3.0, nfl["flange_t"] + 22.0, with_nut=True)
            fastener_solids.extend([b.located(face_loc * b.location) for b in bolt_ring])
        else:
            # Free nozzles receive stainless blind shipping covers with gasket & hex bolts
            gasket_solids.append(_make_ptfe_gasket(nspec.dn * 0.95, nfl["pipe_od"] + 22.0, 3.0).located(face_loc))
            with bd.BuildPart() as bp_blind:
                bd.Cylinder(radius=nfl["flange_od"] / 2.0, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            fastener_solids.append(bp_blind.part.located(face_loc * Location((0, 0, 3.0))))
            bolt_ring = _make_flange_bolt_ring(nspec.dn, -nfl["flange_t"] - 3.0, nfl["flange_t"] + 20.0, with_nut=True)
            fastener_solids.extend([b.located(face_loc * b.location) for b in bolt_ring])

    # Bottom outlet L gasket + bolts (bolting L to bottom flush valve)
    l_fl = DIN_FLANGES[spec.dn_l]
    gasket_solids.append(_make_ptfe_gasket(spec.dn_l * 0.95, l_fl["pipe_od"] + 24.0, 3.0).located(Location((0, 0, z_l_face - 3.0))))
    fastener_solids.extend(_make_flange_bolt_ring(spec.dn_l, z_l_face - 25.0, l_fl["flange_t"] + 28.0, with_nut=True))

    # ------------------------------------------------------------------
    # 06. N1 HANDHOLE WITH HINGE, BEZEL SCREWS & BOROSILICATE SIGHT GLASS
    # ------------------------------------------------------------------
    n1 = spec.nozzles["N1"]
    n1_fl = DIN_FLANGES[n1.dn]
    n1_face = nozzle_face_locs["N1"] * Location((0, 0, 3.0))
    sight_r = n1_fl["pipe_od"] * 0.34
    with bd.BuildPart() as bp_n1_hw:
        # Cover flange plate
        bd.Cylinder(radius=n1_fl["flange_od"] / 2.0, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Sight glass bezel collar
        with bd.Locations(Location((0, 0, 16.0))):
            bd.Cylinder(radius=sight_r + 18.0, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Sight bore
        with bd.Locations(Location((0, 0, -2.0))):
            bd.Cylinder(radius=sight_r, height=38.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        # Side hinge knuckle + pin
        with bd.Locations(Location((0, n1_fl["flange_od"] / 2.0 + 8.0, 4.0))):
            bd.Box(26.0, 22.0, 20.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Pos(-18.0, n1_fl["flange_od"] / 2.0 + 12.0, 14.0) * Rot(0, 90, 0)):
            bd.Cylinder(radius=6.0, height=36.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # 6 socket-head cap screws on bezel ring
        for si in range(6):
            sang = math.radians(si * 60.0)
            sx, sy = (sight_r + 11.0) * math.cos(sang), (sight_r + 11.0) * math.sin(sang)
            with bd.Locations(Location((sx, sy, 32.0))):
                bd.Cylinder(radius=4.5, height=7.0, align=(Align.CENTER, Align.CENTER, Align.MIN))

    parts.append(NamedPart("06a_N1_Handhole_Cover", "stainless_316L", "Static_Vessel", bp_n1_hw.part.located(n1_face)))

    with bd.BuildPart() as bp_n1_lens:
        bd.Cylinder(radius=sight_r - 1.0, height=10.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("06b_N1_SightGlass_Lens", "borosilicate_glass", "Static_Vessel", bp_n1_lens.part.located(n1_face * Location((0, 0, 14.0)))))

    # ------------------------------------------------------------------
    # 07. N4 LIGHT GLASS LUMINAIRE WITH COOLING RIBS & CABLE GLAND
    # ------------------------------------------------------------------
    n4 = spec.nozzles["N4"]
    n4_fl = DIN_FLANGES[n4.dn]
    n4_face = nozzle_face_locs["N4"] * Location((0, 0, 3.0))
    lamp_r = n4_fl["pipe_od"] * 0.48
    with bd.BuildPart() as bp_n4_hw:
        bd.Cylinder(radius=n4_fl["flange_od"] / 2.0, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 14.0))):
            bd.Cylinder(radius=lamp_r, height=62.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Cooling ribs on luminaire barrel
        for rz in (26.0, 40.0, 54.0, 68.0):
            with bd.Locations(Location((0, 0, rz))):
                bd.Cylinder(radius=lamp_r + 6.0, height=4.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Top cap + push switch boss
        with bd.Locations(Location((0, 0, 76.0))):
            bd.Cylinder(radius=lamp_r * 0.78, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 94.0))):
            bd.Cylinder(radius=12.0, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("07_N4_LightGlass_Luminaire", "stainless_316L", "Static_Vessel", bp_n4_hw.part.located(n4_face)))

    # Brass cable gland on N4 luminaire
    with bd.BuildPart() as bp_n4_gland:
        with bd.BuildSketch():
            bd.RegularPolygon(radius=10.0, side_count=6)
        bd.extrude(amount=18.0)
        with bd.Locations(Location((0, 0, 18.0))):
            bd.Cylinder(radius=6.5, height=12.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    brass_solids.append(bp_n4_gland.part.located(n4_face * Pos(lamp_r - 2.0, 0, 52.0) * Rot(0, 90, 0)))

    # ------------------------------------------------------------------
    # 08. HEATING / COOLING JACKET + N11, N15, N16 + TEMP PAD PROBE + NAMEPLATE
    # ------------------------------------------------------------------
    jacket_top_z = z_parting - flange_thick - 24.0
    jacket_tan_z = z_jacket_bot + jacket_head_h
    jacket_cyl_h = max(80.0, jacket_top_z - jacket_tan_z)

    j_shell = _make_shell_body(spec.d2 - 2 * jacket_wall_t, jacket_wall_t, jacket_cyl_h, jacket_head_h - jacket_wall_t).located(
        Location((0, 0, jacket_tan_z))
    )

    jacket_cavity = _make_lower_cavity(spec.d2 - 2 * jacket_wall_t, jacket_cyl_h, jacket_head_h - jacket_wall_t, jacket_tan_z)

    n11 = spec.jacket_nozzles["N11"]
    n11_ux, n11_uy = _alpha_to_xy(n11.alpha_deg)
    n11_r = spec.d2 * 0.24
    n11_head_z = jacket_tan_z - jacket_head_h * math.sqrt(max(0.0, 1.0 - (n11_r / (spec.d2 / 2.0)) ** 2))
    n11_face_z = z_l_face + 15.0
    n11_len = max((n11_head_z + 28.0) - n11_face_z, 65.0)
    n11_loc = Pos(n11_ux * n11_r, n11_uy * n11_r, n11_face_z + n11_len) * Rot(180, 0, 0)
    n11_part = _make_din_nozzle(n11.dn, length=n11_len, add_weld_collar=False).located(n11_loc)
    n11_fl = DIN_FLANGES[n11.dn]
    n11_bolt_ring = _make_flange_bolt_ring(n11.dn, -n11_fl["flange_t"] - 3.0, n11_fl["flange_t"] + 16.0, with_nut=True)
    fastener_solids.extend([b.located(n11_loc * Location((0, 0, n11_len)) * b.location) for b in n11_bolt_ring])

    n15 = spec.jacket_nozzles["N15"]
    n15_ux, n15_uy = _alpha_to_xy(n15.alpha_deg)
    n15_phi = math.degrees(math.atan2(n15_uy, n15_ux))
    n15_z = jacket_top_z - 75.0
    n15_loc = Pos(n15_ux * (spec.d2 / 2.0 - 22.0), n15_uy * (spec.d2 / 2.0 - 22.0), n15_z) * Rot(0, 0, n15_phi) * Rot(0, 90, 0)
    n15_part = _make_din_nozzle(n15.dn, length=122.0, add_weld_collar=False).located(n15_loc)
    n15_fl = DIN_FLANGES[n15.dn]
    n15_bolt_ring = _make_flange_bolt_ring(n15.dn, -n15_fl["flange_t"] - 3.0, n15_fl["flange_t"] + 16.0, with_nut=True)
    fastener_solids.extend([b.located(n15_loc * Location((0, 0, 122.0)) * b.location) for b in n15_bolt_ring])

    n16_part = None
    n16_loc = None
    if "N16" in spec.jacket_nozzles:
        n16 = spec.jacket_nozzles["N16"]
        n16_ux, n16_uy = _alpha_to_xy(n16.alpha_deg)
        n16_phi = math.degrees(math.atan2(n16_uy, n16_ux))
        n16_z = jacket_tan_z + 60.0
        n16_loc = Pos(n16_ux * (spec.d2 / 2.0 - 22.0), n16_uy * (spec.d2 / 2.0 - 22.0), n16_z) * Rot(0, 0, n16_phi) * Rot(0, 90, 0)
        n16_part = _make_din_nozzle(n16.dn, length=122.0, add_weld_collar=False).located(n16_loc)
        n16_fl = DIN_FLANGES[n16.dn]
        n16_bolt_ring = _make_flange_bolt_ring(n16.dn, -n16_fl["flange_t"] - 3.0, n16_fl["flange_t"] + 16.0, with_nut=True)
        fastener_solids.extend([b.located(n16_loc * Location((0, 0, 122.0)) * b.location) for b in n16_bolt_ring])

    tp_part = None
    if spec.nominal_capacity_l >= 160:
        tp_ux, tp_uy = _alpha_to_xy(180.0)
        tp_loc = Pos(tp_ux * (spec.d2 * 0.30), tp_uy * (spec.d2 * 0.30), jacket_tan_z - jacket_head_h * 0.52) * Rot(0, 138, 0)
        with bd.BuildPart() as bp_tp:
            bd.Cylinder(radius=24.0, height=75.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, 75.0))):
                bd.Cylinder(radius=32.0, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        tp_part = bp_tp.part.located(tp_loc)

        # Stepped SS Pt100 thermowell gland + sensor head
        with bd.BuildPart() as bp_probe:
            with bd.BuildSketch():
                bd.RegularPolygon(radius=16.0, side_count=6)
            bd.extrude(amount=18.0)
            with bd.Locations(Location((0, 0, 18.0))):
                bd.Cylinder(radius=9.0, height=34.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, 52.0))):
                bd.Cylinder(radius=16.0, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        fastener_solids.append(bp_probe.part.located(tp_loc * Location((0, 0, 91.0))))

    with bd.BuildPart() as bp_jacket:
        bd.add(j_shell)
        # Beveled upper jacket closure ring
        with bd.Locations(Location((0, 0, jacket_top_z - 12.0))):
            bd.Cone(bottom_radius=spec.d2 / 2.0, top_radius=spec.d1 / 2.0 + wall_t + 8.0, height=20.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(radius=spec.d1 / 2.0 + wall_t - 1.0, height=24.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        bd.add(n11_part)
        bd.add(n15_part)
        if n16_part is not None:
            bd.add(n16_part)
        # Trim jacket nozzle stubs flush with inside of jacket wall & bore through
        bd.add(jacket_cavity, mode=bd.Mode.SUBTRACT)
        for jnoz, jloc, jlen in ((n11, n11_loc, n11_len), (n15, n15_loc, 122.0)) + (((n16, n16_loc, 122.0),) if n16_part is not None else ()):
            j_bore = max(jnoz.dn * 0.46, DIN_FLANGES[jnoz.dn]["pipe_od"] / 2.0 - 6.0)
            with bd.Locations(jloc * Location((0, 0, -15.0))):
                bd.Cylinder(radius=j_bore, height=jlen + 20.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        if tp_part is not None:
            bd.add(tp_part)

    parts.append(NamedPart("08_Heating_Cooling_Jacket", "jacket_steel_blue", "Static_Jacket", bp_jacket.part))

    # Stainless Nameplate on front jacket shell (-Y side)
    with bd.BuildPart() as bp_plate:
        bd.Box(110.0, 4.0, 62.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    fastener_solids.append(bp_plate.part.located(Location((0, -(spec.d2 / 2.0 + 2.0), jacket_tan_z + jacket_cyl_h * 0.65))))

    # ------------------------------------------------------------------
    # 09. SUPPORT SYSTEM:
    #     - 4 AxB SIDE LUGS WELDED SOLIDLY TO JACKET WALL (UPWARD GUSSETS)
    #     - 4 SUPPORT LEGS WELDED DIRECTLY UNDER JACKET BOTTOM HEAD (h6)
    #     - OPTIONAL FLANGED SUPPORT RING d7 (AE 250, 400, 630)
    # ------------------------------------------------------------------
    lug_shelf_z = z_parting - spec.h7_min
    lug_up_h = max(125.0, spec.lug_b * 0.92)
    jacket_r_out = spec.d2 / 2.0

    # Compute exact jacket outer radius at lug_shelf_z so the lug backing pad always meets the jacket wall solidly
    if lug_shelf_z >= jacket_tan_z:
        r_j_at_shelf = jacket_r_out
    else:
        dz = min(jacket_head_h * 0.92, jacket_tan_z - lug_shelf_z)
        r_j_at_shelf = jacket_r_out * math.sqrt(max(0.15, 1.0 - (dz / jacket_head_h) ** 2))
    lug_inner_x = r_j_at_shelf - 14.0  # Embeds 14 mm into outer jacket shell (well outside inner vessel)
    lug_outer_x = jacket_r_out + spec.lug_a

    # Lug bracket: horizontal bearing plate (AxB) at lug_shelf_z + upward backing plate & dual triangular gussets
    with bd.BuildPart() as bp_lug_proto:
        # Horizontal bearing pad extending from jacket wall out to d2/2 + lug_a
        pad_len = lug_outer_x - lug_inner_x
        with bd.Locations(Location((lug_inner_x + pad_len / 2.0, 0, lug_shelf_z))):
            bd.Box(pad_len, spec.lug_b, 16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Vertical backing plate hugging jacket cylinder above shelf
        back_x_start = jacket_r_out - 12.0
        back_x_len = max(24.0, (jacket_r_out + 10.0) - back_x_start)
        with bd.Locations(Location((back_x_start + back_x_len / 2.0, 0, lug_shelf_z))):
            bd.Box(back_x_len, spec.lug_b, lug_up_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # If shelf is below jacket_tan_z (e.g. AE 63), add sloped saddle web bridging into curved lower head
        if lug_shelf_z < jacket_tan_z:
            with bd.BuildSketch(Plane.XZ):
                with bd.BuildLine():
                    bd.Polyline([
                        (lug_inner_x, lug_shelf_z),
                        (jacket_r_out + 6.0, lug_shelf_z),
                        (jacket_r_out + 6.0, jacket_tan_z + 18.0),
                        (jacket_r_out - 10.0, jacket_tan_z + 18.0),
                    ], close=True)
                bd.make_face()
            bd.extrude(amount=spec.lug_b * 0.44, both=True)
        # Dual upward triangular gussets (matching Page 1 AxB profile)
        for gy in (-spec.lug_b * 0.30, spec.lug_b * 0.30):
            with bd.BuildSketch(Plane.XZ.offset(gy)):
                with bd.BuildLine():
                    bd.Polyline([
                        (jacket_r_out - 4.0, lug_shelf_z + 14.0),
                        (lug_outer_x - 6.0, lug_shelf_z + 14.0),
                        (jacket_r_out - 4.0, lug_shelf_z + lug_up_h),
                    ], close=True)
                bd.make_face()
            bd.extrude(amount=7.0, both=True)
    lug_proto = bp_lug_proto.part

    # 4 Support legs welded directly underneath the jacket bottom head (matching Page 1)
    r_leg = jacket_r_out * 0.68
    z_jacket_at_leg = jacket_tan_z - jacket_head_h * math.sqrt(max(0.0, 1.0 - (r_leg / jacket_r_out) ** 2))
    leg_pipe_r = 25.0 if spec.d1 <= 600 else 33.0
    col_top_z = z_jacket_at_leg - 12.0
    col_bot_z = 78.0

    with bd.BuildPart() as bp_leg_proto:
        # Welded upper socket sleeve embedded cleanly into jacket bottom head wall
        with bd.Locations(Location((0, 0, col_top_z - 36.0))):
            bd.Cylinder(radius=leg_pipe_r * 1.42, height=58.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Main vertical tubular leg column
        with bd.Locations(Location((0, 0, col_bot_z))):
            bd.Cylinder(radius=leg_pipe_r, height=max(80.0, col_top_z - 34.0 - col_bot_z), align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Threaded leveling spindle
        with bd.Locations(Location((0, 0, 22.0))):
            bd.Cylinder(radius=leg_pipe_r * 0.56, height=col_bot_z - 22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Heavy hex leveling nut (visible in Page 1 above bell foot)
        with bd.Locations(Location((0, 0, col_bot_z - 14.0))):
            with bd.BuildSketch():
                bd.RegularPolygon(radius=leg_pipe_r * 1.15, side_count=6)
            bd.extrude(amount=18.0)
        # Flared cast/machined bell-foot pedestal down to Z = 0
        with bd.Locations(Location((0, 0, 16.0))):
            bd.Cone(bottom_radius=leg_pipe_r * 2.15, top_radius=leg_pipe_r * 1.15, height=col_bot_z - 30.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Floor anchor flange with 4 anchor bolt holes
        with bd.Locations(Location((0, 0, 0.0))):
            bd.Cylinder(radius=leg_pipe_r * 2.35, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        for ai in range(4):
            a_ang = math.radians(45.0 + ai * 90.0)
            ax, ay = leg_pipe_r * 1.85 * math.cos(a_ang), leg_pipe_r * 1.85 * math.sin(a_ang)
            with bd.Locations(Location((ax, ay, -1.0))):
                bd.Cylinder(radius=7.0, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
    leg_proto = bp_leg_proto.part

    sup_parts: List[bd.Shape] = []
    for idx in range(spec.support_legs_qty):
        ang = 45.0 + idx * (360.0 / spec.support_legs_qty)
        ux, uy = _alpha_to_xy(ang)
        phi = math.degrees(math.atan2(uy, ux))
        sup_parts.append(lug_proto.located(Rot(0, 0, phi)))
        lx, ly = ux * r_leg, uy * r_leg
        sup_parts.append(leg_proto.located(Location((lx, ly, 0))))

    # Optional flanged support ring d7 (AE 250, 400, 630) with 8 radial gussets
    if spec.d7 is not None and spec.h12_min is not None:
        ring_z = z_l_face + spec.h12_min
        ring_r_out = spec.d7 / 2.0
        ring_r_in = spec.d2 / 2.0 - 4.0
        with bd.BuildPart() as bp_ring:
            with bd.Locations(Location((0, 0, ring_z))):
                bd.Cylinder(radius=ring_r_out, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
                bd.Cylinder(radius=ring_r_in, height=26.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
            # Bolt holes around support ring
            for hi in range(16):
                hang = math.radians(hi * 22.5)
                hx, hy = (ring_r_out - 35.0) * math.cos(hang), (ring_r_out - 35.0) * math.sin(hang)
                with bd.Locations(Location((hx, hy, ring_z - 2.0))):
                    bd.Cylinder(radius=9.0, height=26.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        sup_parts.append(bp_ring.part)

        with bd.BuildPart() as bp_rgus:
            with bd.BuildSketch(Plane.XZ):
                with bd.BuildLine():
                    bd.Polyline([
                        (ring_r_in + 4.0, ring_z),
                        (ring_r_out - 14.0, ring_z),
                        (ring_r_in + 4.0, ring_z - 90.0),
                    ], close=True)
                bd.make_face()
            bd.extrude(amount=6.0, both=True)
        rgus_proto = bp_rgus.part
        for gi in range(8):
            sup_parts.append(rgus_proto.located(Rot(0, 0, gi * 45.0)))

    parts.append(NamedPart("09_Support_System", "carbon_steel_dark", "Static_Support", bd.Compound(label="Support_System", children=sup_parts)))

    # ------------------------------------------------------------------
    # 10. MDL DRIVE LANTERN, DOUBLE MECHANICAL SEAL & GEARBOX REDUCER
    # ------------------------------------------------------------------
    drive_base_r = m_fl["flange_od"] / 2.0
    lantern_h = spec.h_drive * 0.42
    gearbox_h = spec.h_drive * 0.24
    z_lan_bot = z_drive_mount + 24.0
    z_lan_top = z_drive_mount + lantern_h
    z_gb = z_lan_top
    gb_r = drive_base_r * 0.88
    z_mot = z_gb + gearbox_h + 18.0
    mot_len = max(140.0, z_motor_top - z_mot)
    mot_r = gb_r * 0.88

    with bd.BuildPart() as bp_drive:
        # Mounting pedestal flange
        with bd.Locations(Location((0, 0, z_drive_mount))):
            bd.Cylinder(radius=drive_base_r, height=24.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Upper lantern flange
        with bd.Locations(Location((0, 0, z_lan_top - 24.0))):
            bd.Cylinder(radius=drive_base_r * 0.94, height=24.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # 4 chamfered structural lantern ribs
        col_r = drive_base_r * 0.76
        for i in range(4):
            ang = 45.0 + i * 90.0
            cx, cy = col_r * math.cos(math.radians(ang)), col_r * math.sin(math.radians(ang))
            with bd.Locations(Pos(cx, cy, z_lan_bot) * Rot(0, 0, ang)):
                bd.Box(28.0, 28.0, lantern_h - 24.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Helical gearbox housing with ribbed collar
        with bd.Locations(Location((0, 0, z_gb))):
            bd.Cylinder(radius=gb_r, height=gearbox_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_gb + gearbox_h * 0.5))):
            bd.Cylinder(radius=gb_r * 1.06, height=16.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        with bd.Locations(Location((0, 0, z_gb + gearbox_h))):
            bd.Cylinder(radius=gb_r * 1.04, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))

    parts.append(NamedPart("10a_MDL_Lantern_Gearbox", "drive_slate_blue", "Static_Drive", bp_drive.part))

    # Double Mechanical Seal Cartridge inside lantern + front seal pressure gauge
    seal_r = drive_base_r * 0.44
    with bd.BuildPart() as bp_seal:
        with bd.Locations(Location((0, 0, z_lan_bot))):
            bd.Cylinder(radius=drive_base_r * 0.56, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_lan_bot + 18.0))):
            bd.Cylinder(radius=seal_r, height=lantern_h * 0.44, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_lan_bot + 18.0 + lantern_h * 0.44))):
            bd.Cylinder(radius=drive_base_r * 0.52, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # 6 cap screws on seal gland
        for si in range(6):
            sang = math.radians(si * 60.0)
            sx, sy = drive_base_r * 0.48 * math.cos(sang), drive_base_r * 0.48 * math.sin(sang)
            with bd.Locations(Location((sx, sy, z_lan_bot + 18.0))):
                bd.Cylinder(radius=4.0, height=7.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Short stem protruding -Y for seal pressure gauge
        with bd.Locations(Pos(0, -seal_r + 2.0, z_lan_bot + 44.0) * Rot(90, 0, 0)):
            bd.Cylinder(radius=4.5, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("10b_Mechanical_Seal_Cartridge", "stainless_316L", "Static_Drive", bp_seal.part))

    # ------------------------------------------------------------------
    # 11. THERMOSYPHON BARRIER SYSTEM (POT, BRACKETS, SWEPT LOOPS, GAUGE DIALS)
    # ------------------------------------------------------------------
    pot_x = drive_base_r + 74.0
    pot_z = z_lan_bot + lantern_h * 0.36
    pot_h = 135.0
    pot_r = 46.0
    z_port_low = z_lan_bot + 30.0
    z_port_high = z_lan_bot + 68.0

    # Swept 3D stainless cooling lines dropping from pot bottom into seal cartridge (matching Page 1)
    loop_bot = _make_swept_tube([
        (pot_x - 14.0, 0.0, pot_z + 4.0),
        (pot_x - 14.0, 0.0, z_port_low),
        (seal_r - 2.0, 0.0, z_port_low),
    ], radius=6.0, fillet_r=14.0)

    loop_top = _make_swept_tube([
        (pot_x + 14.0, 0.0, pot_z + 4.0),
        (pot_x + 14.0, 0.0, z_port_high),
        (seal_r - 2.0, 0.0, z_port_high),
    ], radius=6.0, fillet_r=14.0)

    # Top thermosyphon pressure gauge & front mechanical seal pressure gauge (with bezel, dial, ticks, needle, lens)
    g1_case, g1_dial, g1_ticks, g1_lens = _make_pressure_gauge_parts(28.0, Pos(pot_x + 18.0, 0.0, pot_z + pot_h + 62.0) * Rot(90, 0, 0))
    g2_case, g2_dial, g2_ticks, g2_lens = _make_pressure_gauge_parts(22.0, Pos(0.0, -seal_r - 20.0, z_lan_bot + 44.0) * Rot(90, 0, 0))

    with bd.BuildPart() as bp_thermo:
        # Barrier pot vessel + top/bottom domed caps
        with bd.Locations(Location((pot_x, 0, pot_z))):
            bd.Cylinder(radius=pot_r, height=pot_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((pot_x, 0, pot_z + pot_h))):
            bd.Cylinder(radius=pot_r * 1.12, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((pot_x, 0, pot_z))):
            bd.Sphere(radius=pot_r * 0.88)
        # Mounting bracket to lantern column
        with bd.Locations(Location((drive_base_r * 0.85, 0, pot_z + pot_h * 0.5))):
            bd.Box(pot_x - drive_base_r * 0.5, 22.0, 18.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        # Gauge stem on top-right of pot
        with bd.Locations(Location((pot_x + 18.0, 0, pot_z + pot_h + 14.0))):
            bd.Cylinder(radius=5.0, height=28.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        bd.add(g1_case)
        bd.add(g2_case)
        bd.add(loop_bot)
        bd.add(loop_top)

    parts.append(NamedPart("11a_Thermosyphon_Barrier_System", "stainless_316L", "Static_Drive", bp_thermo.part))
    parts.append(NamedPart("11b_Barrier_Pressure_Gauge_Dial", "gauge_face_white", "Static_Drive", bd.Compound(label="Gauge_Dials", children=[g1_dial, g2_dial])))
    parts.append(NamedPart("11c_Pressure_Gauge_Needles", "gauge_needle_dark", "Static_Drive", bd.Compound(label="Gauge_Needles", children=[g1_ticks, g2_ticks])))
    parts.append(NamedPart("11d_Pressure_Gauge_Lenses", "borosilicate_glass", "Static_Drive", bd.Compound(label="Gauge_Lenses", children=[g1_lens, g2_lens])))

    # Brass tube union hex fittings on cooling loops & top fill plug
    with bd.BuildPart() as bp_union:
        with bd.BuildSketch():
            bd.RegularPolygon(radius=11.0, side_count=6)
        bd.extrude(amount=14.0)
    union_proto = bp_union.part
    for uz in (z_port_low, z_port_high):
        brass_solids.append(union_proto.located(Pos(seal_r + 14.0, 0, uz) * Rot(0, 90, 0)))
    brass_solids.append(union_proto.located(Location((pot_x - 14.0, 0, pot_z - 28.0))))
    brass_solids.append(union_proto.located(Location((pot_x + 14.0, 0, pot_z - 28.0))))
    brass_solids.append(union_proto.located(Location((pot_x - 16.0, 0, pot_z + pot_h + 14.0))))

    # ------------------------------------------------------------------
    # 12. TEFC ELECTRIC MOTOR (FINS, EYEBOLTS, TERMINAL BOX, CABLE GLANDS)
    # ------------------------------------------------------------------
    with bd.BuildPart() as bp_motor:
        # Drive endshield
        with bd.Locations(Location((0, 0, z_mot))):
            bd.Cylinder(radius=mot_r * 1.02, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Stator cylinder
        with bd.Locations(Location((0, 0, z_mot + 18.0))):
            bd.Cylinder(radius=mot_r, height=mot_len * 0.72, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # 20 deep radial cooling fins
        for fi in range(20):
            fang = fi * 18.0
            fx, fy = (mot_r + 5.0) * math.cos(math.radians(fang)), (mot_r + 5.0) * math.sin(math.radians(fang))
            with bd.Locations(Pos(fx, fy, z_mot + 24.0) * Rot(0, 0, fang)):
                bd.Box(12.0, 4.0, mot_len * 0.66, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Terminal box + lid
        with bd.Locations(Location((mot_r * 0.92, 0, z_mot + mot_len * 0.25))):
            bd.Box(54.0, 74.0, 82.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((mot_r * 0.92 + 28.0, 0, z_mot + mot_len * 0.25 + 41.0))):
            bd.Box(8.0, 78.0, 86.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        # Rear slotted fan cowl
        with bd.Locations(Location((0, 0, z_mot + 18.0 + mot_len * 0.72))):
            bd.Cylinder(radius=mot_r * 0.98, height=max(40.0, mot_len - 18.0 - mot_len * 0.72), align=(Align.CENTER, Align.CENTER, Align.MIN))
        # 2 top lifting eyebolts on motor shoulders
        for ey_y in (-mot_r * 0.72, mot_r * 0.72):
            with bd.Locations(Pos(0, ey_y, z_mot + mot_len * 0.55) * Rot(90, 0, 0)):
                bd.Torus(major_radius=14.0, minor_radius=4.5)

    parts.append(NamedPart("12_TEFC_Electric_Motor", "motor_cast_blue", "Static_Drive", bp_motor.part))

    # 2 Brass M20 cable glands on terminal box
    for gy in (-18.0, 18.0):
        brass_solids.append(union_proto.located(Pos(mot_r * 0.92 + 10.0, gy, z_mot + mot_len * 0.25) * Rot(180, 0, 0)))

    # ------------------------------------------------------------------
    # 13. ANIMATABLE AGITATOR ROTOR (COUPLING + SHAFT + SWEPT OPTIMIX IMPELLER)
    # ------------------------------------------------------------------
    shaft_d = 42.0 if spec.d1 <= 600 else (55.0 if spec.d1 <= 800 else 70.0)
    z_impeller = z_inner_bot_tan - inner_head_h * 0.30
    z_shaft_top = z_lan_top - 28.0
    z_coupling = z_lan_bot + lantern_h * 0.78

    blade_r_outer = spec.d4 / 2.0
    blade_r_inner = shaft_d * 0.75
    blade_h = max(36.0, spec.d4 * 0.14)
    blade_t = max(12.0, spec.d4 * 0.04)

    blade_proto = _make_curved_impeller_blade(blade_r_inner, blade_r_outer, blade_h, blade_t)
    blades = [blade_proto.located(Rot(0, 0, 60.0 + bi * 120.0)) for bi in range(3)]

    with bd.BuildPart() as bp_agitator:
        bd.Cylinder(radius=shaft_d / 2.0, height=z_shaft_top - z_impeller, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Hub clamp collar
        bd.Cylinder(radius=shaft_d * 0.98, height=shaft_d * 1.45, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        for b in blades:
            bd.add(b)
    parts.append(NamedPart("13a_Agitator_Shaft_Impeller", "cobalt_glass_steel", "Agitator_Rotor", bp_agitator.part.located(Location((0, 0, z_impeller)))))

    # Stainless split coupling hub inside open lantern window (also rotates with Agitator_Rotor!)
    with bd.BuildPart() as bp_coupling:
        bd.Cylinder(radius=shaft_d * 1.15, height=46.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        for ci in range(4):
            cang = math.radians(ci * 90.0)
            cx, cy = shaft_d * 0.85 * math.cos(cang), shaft_d * 0.85 * math.sin(cang)
            with bd.Locations(Location((cx, cy, -27.0))):
                bd.Cylinder(radius=5.0, height=54.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("13b_Shaft_Coupling_Hub", "stainless_316L", "Agitator_Rotor", bp_coupling.part.located(Location((0, 0, z_coupling)))))

    # ------------------------------------------------------------------
    # 14. BOTTOM FLUSH OUTLET VALVE (BODY + YOKE + ACTUATOR + ANIMATED PLUG)
    # ------------------------------------------------------------------
    with bd.BuildPart() as bp_vbody:
        # Top mating DIN flange
        bd.Cylinder(radius=l_fl["flange_od"] / 2.0, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        # Main valve chamber
        with bd.Locations(Location((0, 0, -22.0))):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.68, height=96.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        # 45-deg side discharge outlet branch + DIN flange
        with bd.Locations(Pos(0, 0, -68.0) * Rot(0, 120, 0)):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.44, height=110.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, 94.0))):
                bd.Cylinder(radius=l_fl["flange_od"] * 0.45, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # 4-pillar actuator yoke
        yoke_r = l_fl["pipe_od"] * 0.56
        for yi in range(4):
            yang = math.radians(45.0 + yi * 90.0)
            yx, yy = yoke_r * math.cos(yang), yoke_r * math.sin(yang)
            with bd.Locations(Location((yx, yy, -118.0))):
                bd.Cylinder(radius=7.0, height=64.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        # Pneumatic actuator cylinder (ends at Z = 500 - 254 = 246 mm above floor!)
        with bd.Locations(Location((0, 0, -182.0))):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.92, height=72.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        with bd.Locations(Location((0, 0, -254.0))):
            bd.Cylinder(radius=22.0, height=24.0, align=(Align.CENTER, Align.CENTER, Align.MAX))

    parts.append(NamedPart("14a_Bottom_Flush_Valve_Body", "stainless_316L", "Static_Vessel", bp_vbody.part.located(Location((0, 0, z_l_face)))))

    # Brass pneumatic air supply fitting on actuator
    brass_solids.append(union_proto.located(Pos(l_fl["pipe_od"] * 0.90, 0, z_l_face - 215.0) * Rot(0, 90, 0)))

    with bd.BuildPart() as bp_vplug:
        plug_r = max(spec.dn_l * 0.42, l_fl["pipe_od"] * 0.36)
        bd.Cylinder(radius=plug_r * 0.30, height=175.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        bd.Cylinder(radius=plug_r, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("14b_Bottom_Valve_Plug_PTFE", "ptfe_white", "Bottom_Valve_Plug", bp_vplug.part.located(Location((0, 0, z_l_face + 28.0)))))

    # ------------------------------------------------------------------
    # 15 & 16. COLLECTED FASTENERS, GASKETS & BRASS INSTRUMENT FITTINGS
    # ------------------------------------------------------------------
    parts.append(NamedPart("04_Nozzle_Fasteners_Hex_Bolts", "stainless_316L", "Static_Vessel", bd.Compound(label="Nozzle_Fasteners", children=fastener_solids)))
    parts.append(NamedPart("05_PTFE_Envelope_Gaskets", "ptfe_white", "Static_Vessel", bd.Compound(label="PTFE_Gaskets", children=gasket_solids)))
    parts.append(NamedPart("15_Brass_Instrument_Fittings", "brass_fittings", "Static_Drive", bd.Compound(label="Brass_Fittings", children=brass_solids)))

    return parts
