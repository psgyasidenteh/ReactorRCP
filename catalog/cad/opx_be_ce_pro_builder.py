"""
Pro-grade mechanical engineering B-Rep CAD builder for De Dietrich:
  - OPX CE 630 OptiMix (welded monobloc + 500 mm top cover + half-coil + support ring)
  - OPX BE 1000 - 4000 OptiMix (welded monobloc + oval/circular manway + half-coil + support ring)
  - OPX BE 6300 - 40000 OptiMix (large monobloc + double-tier baffles + half-coil + support ring)

Coordinates: Z-up in mm, floor at Z = 0.
Never nests `with bd.BuildPart()` inside another `with bd.BuildPart()`.
"""

import math
from typing import Dict, List, Tuple

import build123d as bd
from build123d import Align, Axis, Location, Plane, Pos, Rot

from catalog.cad.opx_ae_pro_builder import (
    NamedPart,
    _alpha_to_xy,
    _make_c_clamp_proto,
    _make_capsule_baffle,
    _make_curved_impeller_blade,
    _make_nozzle_location,
    _make_pressure_gauge_parts,
    _make_ptfe_gasket,
    _make_swept_tube,
)
from catalog.specs.opx_be_ce_optimix import (
    EXTENDED_DIN_FLANGES,
    MonoblocReactorSpec,
    compute_valve_clearance_z_l_face,
)


def _head_z_at_r(r: float, diameter: float, crown_h: float) -> float:
    """Exact height above tangent line matching _make_monobloc_torispherical_pts at radius r."""
    r_max = diameter / 2.0
    ratio = min(0.995, max(0.0, r / r_max))
    return crown_h * (max(0.0, 1.0 - ratio * ratio) ** 0.47)


def _make_monobloc_torispherical_pts(
    diameter: float,
    crown_h: float,
    n_pts: int = 24,
) -> List[Tuple[float, float]]:
    r_max = diameter / 2.0
    pts: List[Tuple[float, float]] = []
    for i in range(n_pts + 1):
        theta = (math.pi / 2.0) * (i / n_pts)
        r = r_max * math.sin(theta)
        z = crown_h * (math.cos(theta) ** 0.94)
        pts.append((r, z))
    return pts


def _make_monobloc_cavity(
    inner_d: float,
    wall_t: float,
    z_bot_tan: float,
    z_top_tan: float,
    crown_h_out: float,
) -> bd.Part:
    """Solid interior volume of the monobloc vessel to trim embedded nozzle stubs flush inside."""
    crown_h_in = max(40.0, crown_h_out - wall_t)
    top_in = [(r, z_top_tan + z) for (r, z) in _make_monobloc_torispherical_pts(inner_d, crown_h_in, 24)]
    bot_in = [(r, z_bot_tan - z) for (r, z) in reversed(_make_monobloc_torispherical_pts(inner_d, crown_h_in, 24))]
    with bd.BuildPart() as bp:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                bd.Spline(top_in)
                bd.Line(top_in[-1], bot_in[0])
                bd.Spline(bot_in)
                bd.Line(bot_in[-1], top_in[0])
            bd.make_face()
        bd.revolve(axis=Axis.Z, revolution_arc=360)
    return bp.part


def _make_monobloc_shell(
    inner_d: float,
    wall_t: float,
    z_bot_tan: float,
    z_top_tan: float,
    crown_h_out: float,
) -> bd.Part:
    """Revolve a seamless one-piece monobloc pressure vessel shell with torispherical top & bottom heads."""
    r_in = inner_d / 2.0
    r_out = r_in + wall_t
    crown_h_in = max(40.0, crown_h_out - wall_t)

    top_out = [(r, z_top_tan + z) for (r, z) in _make_monobloc_torispherical_pts(inner_d + 2 * wall_t, crown_h_out, 24)]
    bot_out = [(r, z_bot_tan - z) for (r, z) in reversed(_make_monobloc_torispherical_pts(inner_d + 2 * wall_t, crown_h_out, 24))]
    top_in = [(r, z_top_tan + z) for (r, z) in _make_monobloc_torispherical_pts(inner_d, crown_h_in, 24)]
    bot_in = [(r, z_bot_tan - z) for (r, z) in reversed(_make_monobloc_torispherical_pts(inner_d, crown_h_in, 24))]

    with bd.BuildPart() as bp:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                # Outer profile: top crown -> top tan -> bot tan -> bot crown
                bd.Spline(top_out)
                bd.Line(top_out[-1], bot_out[0])
                bd.Spline(bot_out)
                # Bottom centerline thickness
                bd.Line(bot_out[-1], bot_in[-1])
                # Inner profile: bot crown -> bot tan -> top tan -> top crown
                bd.Spline(list(reversed(bot_in)))
                bd.Line(bot_in[0], top_in[-1])
                bd.Spline(list(reversed(top_in)))
                # Top centerline closure
                bd.Line(top_in[0], top_out[0])
            bd.make_face()
        bd.revolve(axis=Axis.Z, revolution_arc=360)
    return bp.part


def _make_hex_bolt_ext(bolt_m: int, grip_len: float, with_nut: bool = True) -> bd.Part:
    """DIN 933 hex bolt + washers + optional DIN 934 hex nut (supports up to M27)."""
    af_map = {16: 24.0, 20: 30.0, 24: 36.0, 27: 41.0}
    hh_map = {16: 10.0, 20: 12.5, 24: 15.0, 27: 17.0}
    nh_map = {16: 14.0, 20: 17.0, 24: 20.0, 27: 23.0}
    af = af_map.get(bolt_m, 30.0)
    head_h = hh_map.get(bolt_m, 12.5)
    nut_h = nh_map.get(bolt_m, 17.0)
    hex_r = af / math.sqrt(3.0)
    washer_r = af * 0.64
    washer_t = 3.5
    shank_len = grip_len + (nut_h + 12.0 if with_nut else 5.0)

    with bd.BuildPart() as bp:
        with bd.Locations(Location((0, 0, -head_h - washer_t))):
            with bd.BuildSketch():
                bd.RegularPolygon(radius=hex_r, side_count=6)
            bd.extrude(amount=head_h)
        with bd.Locations(Location((0, 0, -washer_t))):
            bd.Cylinder(radius=washer_r, height=washer_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
        bd.Cylinder(radius=bolt_m / 2.0, height=shank_len, align=(Align.CENTER, Align.CENTER, Align.MIN))
        if with_nut:
            with bd.Locations(Location((0, 0, grip_len))):
                bd.Cylinder(radius=washer_r, height=washer_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, grip_len + washer_t))):
                with bd.BuildSketch():
                    bd.RegularPolygon(radius=hex_r, side_count=6)
                bd.extrude(amount=nut_h)
    return bp.part


def _make_flange_bolt_ring_ext(dn: int, z_bottom: float, grip_len: float, with_nut: bool = True) -> List[bd.Part]:
    spec = EXTENDED_DIN_FLANGES[dn]
    bcd = spec["bcd"]
    n_bolts = int(spec["bolts"])
    bolt_m = int(spec["bolt_m"])
    proto = _make_hex_bolt_ext(bolt_m, grip_len, with_nut=with_nut)
    bolts = []
    for i in range(n_bolts):
        ang = 2.0 * math.pi * i / n_bolts
        bx, by = (bcd / 2.0) * math.cos(ang), (bcd / 2.0) * math.sin(ang)
        bolts.append(proto.located(Pos(bx, by, z_bottom) * Rot(0, 0, math.degrees(ang))))
    return bolts


def _make_din_nozzle_ext(dn: int, length: float, add_weld_collar: bool = False) -> bd.Part:
    """Create DIN 28136 glass-lined nozzle up to DN 600 extending along +Z from 0 to length."""
    spec = EXTENDED_DIN_FLANGES[dn]
    pipe_od = spec["pipe_od"]
    wall = max(5.0, pipe_od * 0.055)
    pipe_id = max(pipe_od - 2.0 * wall, dn * 0.90)
    fl_od = spec["flange_od"]
    fl_t = spec["flange_t"]
    bcd = spec["bcd"]
    n_bolts = int(spec["bolts"])
    rf_od = (pipe_od + fl_od) * 0.49

    with bd.BuildPart() as bp:
        bd.Cylinder(radius=pipe_od / 2.0, height=length, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, length - fl_t - 4.0))):
            bd.Cylinder(radius=fl_od / 2.0, height=fl_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, length - 4.0))):
            bd.Cylinder(radius=rf_od / 2.0, height=4.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        bd.Cylinder(radius=pipe_id / 2.0, height=length + 4.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        for i in range(n_bolts):
            ang = 2.0 * math.pi * i / n_bolts
            bx, by = (bcd / 2.0) * math.cos(ang), (bcd / 2.0) * math.sin(ang)
            with bd.Locations(Location((bx, by, length - fl_t - 6.0))):
                bd.Cylinder(radius=spec["hole_d"] / 2.0, height=fl_t + 8.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
    return bp.part


def _make_oval_manway_neck(oval_w: float, oval_l: float, length: float) -> bd.Part:
    """Create a 350x450 mm oval/obround manway neck + bolted flange extending along +Z."""
    wall = 16.0
    fl_w = oval_w + 130.0
    fl_l = oval_l + 130.0
    fl_t = 32.0
    with bd.BuildPart() as bp:
        # Neck obround
        with bd.BuildSketch():
            bd.SlotOverall(width=oval_l + 2 * wall, height=oval_w + 2 * wall, rotation=90)
        bd.extrude(amount=length)
        # Flange ring at top
        with bd.Locations(Location((0, 0, length - fl_t - 4.0))):
            with bd.BuildSketch():
                bd.SlotOverall(width=fl_l, height=fl_w, rotation=90)
            bd.extrude(amount=fl_t)
        # Raised sealing rim
        with bd.Locations(Location((0, 0, length - 4.0))):
            with bd.BuildSketch():
                bd.SlotOverall(width=oval_l + 54.0, height=oval_w + 54.0, rotation=90)
            bd.extrude(amount=4.0)
        # Bore
        with bd.Locations(Location((0, 0, -2.0))):
            with bd.BuildSketch():
                bd.SlotOverall(width=oval_l, height=oval_w, rotation=90)
            bd.extrude(amount=length + 6.0, mode=bd.Mode.SUBTRACT)
    return bp.part


def _make_wall_baffle_unit(f_width: float, baffle_h: float, r_inner: float) -> bd.Part:
    """Single OptiMix integral wall baffle capsule + horizontal mounting neck welded to inner wall."""
    baffle_w = f_width * 0.62
    r_center = r_inner - f_width + baffle_w / 2.0
    neck_len = max(28.0, r_inner - r_center + 18.0)
    cap = _make_capsule_baffle(baffle_w, baffle_h)
    with bd.BuildPart() as bp:
        bd.add(cap.located(Location((r_center, 0, 0))))
        with bd.Locations(Pos(r_center, 0, 0) * Rot(0, 90, 0)):
            bd.Cylinder(radius=baffle_w * 0.42, height=neck_len, align=(Align.CENTER, Align.CENTER, Align.MIN))
    return bp.part


def build_opx_be_ce_pro_reactor(spec: MonoblocReactorSpec) -> List[NamedPart]:
    """
    Build all pro-grade sub-assemblies for a De Dietrich OPX CE 630 or OPX BE 1000-40000 reactor.
    Coordinates: Z-up in mm, floor at Z = 0.
    """
    parts: List[NamedPart] = []

    if spec.d1 <= 1400:
        wall_t = 14.0
    elif spec.d1 <= 2000:
        wall_t = 16.0
    elif spec.d1 <= 2600:
        wall_t = 20.0
    else:
        wall_t = 24.0

    # Vertical datums from floor Z = 0
    z_l_face = compute_valve_clearance_z_l_face(spec)
    z_bot_crown = z_l_face + spec.h3
    z_top_crown = z_bot_crown + spec.h1
    z_datum = z_top_crown - spec.hR
    z_bot_tan = z_bot_crown + spec.hR
    cyl_h = max(200.0, z_datum - z_bot_tan)

    if spec.construction == "CE_COVER_MONOBLOC":
        z_cover_parting = z_bot_crown + (spec.h1_prime or spec.h1 + 155.0) - 24.0
        z_drive_mount = z_bot_crown + (spec.h1_prime or spec.h1 + 155.0) + spec.h2
    else:
        z_cover_parting = None
        z_drive_mount = z_top_crown + spec.h2
    z_motor_top = z_drive_mount + spec.h_drive

    fastener_solids: List[bd.Shape] = []
    gasket_solids: List[bd.Shape] = []
    brass_solids: List[bd.Shape] = []

    # ------------------------------------------------------------------
    # 01. MONOBLOC VESSEL BODY + BAFFLES + L + M (for BE) + N2..N10 + N1 NECK
    # ------------------------------------------------------------------
    vessel_shell = _make_monobloc_shell(spec.d1, wall_t, z_bot_tan, z_datum, spec.hR)
    vessel_cavity = _make_monobloc_cavity(spec.d1, wall_t, z_bot_tan, z_datum, spec.hR)
    d_head_out = spec.d1 + 2.0 * wall_t
    r_head_out = d_head_out / 2.0

    # Integral OptiMix wall baffles (3 azimuths clear of nozzles/manway)
    baffle_azimuths = (42.0, 162.0, 282.0)
    baffles: List[bd.Shape] = []
    if spec.baffle_tiers == 1:
        baf_h = min(cyl_h * 0.72, max(500.0, cyl_h - 240.0))
        baf_proto = _make_wall_baffle_unit(spec.f, baf_h, spec.d1 / 2.0)
        baf_z = z_bot_tan + cyl_h * 0.48
        for b_ang in baffle_azimuths:
            ux, uy = _alpha_to_xy(b_ang)
            phi = math.degrees(math.atan2(uy, ux))
            baffles.append(baf_proto.located(Pos(0, 0, baf_z) * Rot(0, 0, phi)))
    else:
        # Two stacked baffle tiers on BE 6300 - 40000 (matching Page 1 drawing!)
        tier_h = min(cyl_h * 0.36, (cyl_h - 360.0) * 0.44)
        baf_proto = _make_wall_baffle_unit(spec.f, max(520.0, tier_h), spec.d1 / 2.0)
        for frac in (0.30, 0.70):
            baf_z = z_bot_tan + cyl_h * frac
            for b_ang in baffle_azimuths:
                ux, uy = _alpha_to_xy(b_ang)
                phi = math.degrees(math.atan2(uy, ux))
                baffles.append(baf_proto.located(Pos(0, 0, baf_z) * Rot(0, 0, phi)))

    # Bottom outlet nozzle L (embedded deep into bottom head, cavity trimmed flush)
    l_fl = EXTENDED_DIN_FLANGES[spec.dn_l]
    l_embed = 65.0
    l_len = z_bot_crown + wall_t + l_embed - z_l_face
    l_loc = Pos(0, 0, z_l_face + l_len) * Rot(180, 0, 0)
    l_noz = _make_din_nozzle_ext(spec.dn_l, length=l_len, add_weld_collar=False).located(l_loc)
    l_bore_r = max(spec.dn_l * 0.46, l_fl["pipe_od"] / 2.0 - 8.0)

    # Upper head vertical nozzles N2..N10 (exact dome drop embed so zero base lip overhangs)
    peripheral_nozzles = []
    nozzle_face_locs: Dict[str, Location] = {}
    for n_key, nspec in spec.nozzles.items():
        nfl = EXTENDED_DIN_FLANGES[nspec.dn]
        r_pipe = nfl["pipe_od"] / 2.0
        head_z = z_datum + _head_z_at_r(nspec.radius_r, d_head_out, spec.hR)
        r_outer_edge = min(r_head_out - 2.0, nspec.radius_r + r_pipe * math.cos(math.radians(abs(nspec.beta_deg))))
        edge_z = z_datum + _head_z_at_r(r_outer_edge, d_head_out, spec.hR)
        drop_dz = max(0.0, head_z - edge_z)
        embed_d = drop_dz + r_pipe * math.sin(math.radians(abs(nspec.beta_deg))) + 45.0

        z_face = z_datum + nspec.h13
        z_base = head_z - embed_d
        n_len = max(z_face - z_base, embed_d + 35.0)
        loc = _make_nozzle_location(nspec.alpha_deg, nspec.radius_r, nspec.beta_deg, z_base)
        noz_part = _make_din_nozzle_ext(nspec.dn, length=n_len, add_weld_collar=False).located(loc)
        n_bore_r = max(nspec.dn * 0.46, nfl["pipe_od"] / 2.0 - 8.0)
        peripheral_nozzles.append((n_key, nspec, noz_part, loc, n_len, n_bore_r))
        nozzle_face_locs[n_key] = loc * Location((0, 0, n_len))

    # Central M or 500 mm CE cover neck + N1 Manway neck
    m_fl = EXTENDED_DIN_FLANGES[spec.dn_m]
    m_bore_r = max(spec.dn_m * 0.46, m_fl["pipe_od"] / 2.0 - 8.0)

    ce_cover_center_x = -115.0
    ce_flange_od = 620.0
    ce_flange_t = 32.0

    n1 = spec.manway_n1
    n1_face_loc: Location = Location((0, 0, 0))
    n1_part = None
    n1_bore_solids: List[bd.Shape] = []
    m_embed = 60.0

    if spec.construction == "BE_MONOBLOC":
        m_len = z_drive_mount - (z_top_crown - m_embed)
        m_loc = Location((0, 0, z_top_crown - m_embed))
        m_noz = _make_din_nozzle_ext(spec.dn_m, length=m_len, add_weld_collar=False).located(m_loc)

        # Tilted N1 manway on upper head with curvature-aware embed depth
        head_z_n1 = z_datum + _head_z_at_r(n1.radius_r, d_head_out, spec.hR)
        if n1.shape == "oval_350x450":
            r_n1_half = (n1.oval_l or 450.0) / 2.0 + 18.0
        else:
            r_n1_half = EXTENDED_DIN_FLANGES[n1.dn]["pipe_od"] / 2.0
        r_n1_edge = min(r_head_out - 2.0, n1.radius_r + r_n1_half * math.cos(math.radians(abs(n1.beta_deg))))
        edge_z_n1 = z_datum + _head_z_at_r(r_n1_edge, d_head_out, spec.hR)
        embed_d = max(0.0, head_z_n1 - edge_z_n1) + r_n1_half * math.sin(math.radians(abs(n1.beta_deg))) + 55.0

        n1_base_loc = _make_nozzle_location(n1.alpha_deg, n1.radius_r, n1.beta_deg, head_z_n1) * Location((0, 0, -embed_d))
        n1_total_len = embed_d + n1.h13
        n1_face_loc = n1_base_loc * Location((0, 0, n1_total_len))

        if n1.shape == "oval_350x450":
            n1_part = _make_oval_manway_neck(n1.oval_w or 350.0, n1.oval_l or 450.0, n1_total_len).located(n1_base_loc)
            with bd.BuildPart() as bp_n1_bore:
                with bd.BuildSketch():
                    bd.SlotOverall(width=n1.oval_l or 450.0, height=n1.oval_w or 350.0, rotation=90)
                bd.extrude(amount=n1_total_len + 80.0)
            n1_bore_solids.append(bp_n1_bore.part.located(n1_base_loc * Location((0, 0, -40.0))))
        else:
            n1_part = _make_din_nozzle_ext(n1.dn, length=n1_total_len, add_weld_collar=False).located(n1_base_loc)
            n1_fl = EXTENDED_DIN_FLANGES[n1.dn]
            n1_bore_r = max(n1.dn * 0.46, n1_fl["pipe_od"] / 2.0 - 10.0)
            with bd.BuildPart() as bp_n1_bore:
                bd.Cylinder(radius=n1_bore_r, height=n1_total_len + 80.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            n1_bore_solids.append(bp_n1_bore.part.located(n1_base_loc * Location((0, 0, -40.0))))

    with bd.BuildPart() as bp_vessel:
        bd.add(vessel_shell)
        for baf in baffles:
            bd.add(baf)
        bd.add(l_noz)

        if spec.construction == "BE_MONOBLOC":
            bd.add(m_noz)
            if n1_part is not None:
                bd.add(n1_part)
        else:
            # OPX CE 630: 500 mm neck & lower body flange at z_cover_parting
            neck_bot_z = z_top_crown - 95.0
            neck_h = z_cover_parting - neck_bot_z
            with bd.Locations(Location((ce_cover_center_x, 0, neck_bot_z))):
                bd.Cylinder(radius=264.0, height=neck_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((ce_cover_center_x, 0, z_cover_parting - ce_flange_t))):
                bd.Cylinder(radius=ce_flange_od / 2.0, height=ce_flange_t, align=(Align.CENTER, Align.CENTER, Align.MIN))

        for _, _, noz_part, loc, n_len, n_bore_r in peripheral_nozzles:
            bd.add(noz_part)

        # Trim ALL embedded nozzle stubs flush with the smooth inner monobloc glass-lined cavity
        bd.add(vessel_cavity, mode=bd.Mode.SUBTRACT)

        # Bore clean through-passages after cavity trim
        with bd.Locations(Location((0, 0, z_l_face - 4.0))):
            bd.Cylinder(radius=l_bore_r, height=z_bot_crown + wall_t + l_embed + 10.0 - z_l_face, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

        if spec.construction == "BE_MONOBLOC":
            with bd.Locations(Location((0, 0, z_top_crown - m_embed - 15.0))):
                bd.Cylinder(radius=m_bore_r, height=m_len + 22.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
            for nb in n1_bore_solids:
                bd.add(nb, mode=bd.Mode.SUBTRACT)
        else:
            with bd.Locations(Location((ce_cover_center_x, 0, neck_bot_z - 35.0))):
                bd.Cylinder(radius=250.0, height=neck_h + 45.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

        for _, _, _, loc, n_len, n_bore_r in peripheral_nozzles:
            with bd.Locations(loc * Location((0, 0, -15.0))):
                bd.Cylinder(radius=n_bore_r, height=n_len + 22.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

    parts.append(NamedPart("01_Monobloc_Vessel_Body", "cobalt_glass_steel", "Static_Vessel", bp_vessel.part))

    # ------------------------------------------------------------------
    # 02 & 03. OPX CE 630: 500 mm DOMED COVER + M + N1 + C-CLAMPS
    # ------------------------------------------------------------------
    if spec.construction == "CE_COVER_MONOBLOC":
        cover_top_z = z_cover_parting + 32.0
        m_ce_embed = 26.0
        m_len = z_drive_mount - (cover_top_z - m_ce_embed)
        m_loc = Location((0, 0, cover_top_z - m_ce_embed))
        m_noz = _make_din_nozzle_ext(spec.dn_m, length=m_len, add_weld_collar=False).located(m_loc)

        n1_ce_embed = 32.0
        n1_base_loc = _make_nozzle_location(n1.alpha_deg, n1.radius_r, n1.beta_deg, cover_top_z - 8.0) * Location((0, 0, -n1_ce_embed))
        n1_part = _make_din_nozzle_ext(n1.dn, length=n1_ce_embed + n1.h13, add_weld_collar=False).located(n1_base_loc)
        n1_face_loc = n1_base_loc * Location((0, 0, n1_ce_embed + n1.h13))
        n1_fl = EXTENDED_DIN_FLANGES[n1.dn]
        n1_bore_r = max(n1.dn * 0.46, n1_fl["pipe_od"] / 2.0 - 8.0)

        with bd.BuildPart() as bp_ce_cov:
            with bd.Locations(Location((ce_cover_center_x, 0, z_cover_parting + 4.0))):
                bd.Cylinder(radius=ce_flange_od / 2.0, height=ce_flange_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((ce_cover_center_x, 0, z_cover_parting + ce_flange_t))):
                bd.Cone(bottom_radius=264.0, top_radius=232.0, height=24.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.add(m_noz)
            bd.add(n1_part)
            # Trim underside flush below cover parting plane z_cover_parting + 4.0
            with bd.Locations(Location((ce_cover_center_x, 0, z_cover_parting - 120.0))):
                bd.Cylinder(radius=ce_flange_od, height=124.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
            with bd.Locations(Location((0, 0, z_cover_parting - 10.0))):
                bd.Cylinder(radius=m_bore_r, height=m_len + 46.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
            with bd.Locations(n1_base_loc * Location((0, 0, -24.0))):
                bd.Cylinder(radius=n1_bore_r, height=n1_ce_embed + n1.h13 + 30.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        parts.append(NamedPart("02_CE_500mm_Cover_Head", "cobalt_glass_steel", "Static_Vessel", bp_ce_cov.part))

        # C-clamps around 500 mm cover flange (skip +X sector adjacent to central M flange)
        clamp_proto = _make_c_clamp_proto(flange_pair_h=ce_flange_t * 2.0 + 4.0, jaw_depth=36.0)
        c_clamps: List[bd.Shape] = []
        n_clamps = 14
        for ci in range(n_clamps):
            ang = 360.0 * ci / n_clamps
            if ang < 38.0 or ang > 322.0:
                continue
            rad = math.radians(ang)
            cx = ce_cover_center_x + (ce_flange_od / 2.0 + 2.0) * math.cos(rad)
            cy = (ce_flange_od / 2.0 + 2.0) * math.sin(rad)
            c_clamps.append(clamp_proto.located(Pos(cx, cy, z_cover_parting + 2.0) * Rot(0, 0, ang)))
        parts.append(NamedPart("03_Cover_Flange_C_Clamps", "forged_steel_zinc", "Static_Vessel", bd.Compound(label="Cover_Clamps", children=c_clamps)))

        gasket_solids.append(_make_ptfe_gasket(502.0, 548.0, 4.0).located(Location((ce_cover_center_x, 0, z_cover_parting))))

    # ------------------------------------------------------------------
    # 04 & 05. PTFE GASKETS, BLIND COVERS & DIN HEX BOLT FASTENERS
    # ------------------------------------------------------------------
    gasket_solids.append(_make_ptfe_gasket(spec.dn_m * 0.95, m_fl["pipe_od"] + 32.0, 4.0).located(Location((0, 0, z_drive_mount))))
    fastener_solids.extend(_make_flange_bolt_ring_ext(spec.dn_m, z_drive_mount - m_fl["flange_t"] - 4.0, m_fl["flange_t"] + 30.0, with_nut=True))

    gasket_solids.append(_make_ptfe_gasket(spec.dn_l * 0.95, l_fl["pipe_od"] + 26.0, 3.5).located(Location((0, 0, z_l_face - 3.5))))
    fastener_solids.extend(_make_flange_bolt_ring_ext(spec.dn_l, z_l_face - 28.0, l_fl["flange_t"] + 30.0, with_nut=True))

    light_nozzle_key = "N5" if spec.construction == "CE_COVER_MONOBLOC" else "N6"
    for n_key, nspec, _, loc, n_len, _ in peripheral_nozzles:
        nfl = EXTENDED_DIN_FLANGES[nspec.dn]
        face_loc = nozzle_face_locs[n_key]
        gasket_solids.append(_make_ptfe_gasket(nspec.dn * 0.95, nfl["pipe_od"] + 28.0, 3.5).located(face_loc))
        if n_key == light_nozzle_key:
            bolt_ring = _make_flange_bolt_ring_ext(nspec.dn, -nfl["flange_t"] - 4.0, nfl["flange_t"] + 24.0, with_nut=True)
            fastener_solids.extend([b.located(face_loc * b.location) for b in bolt_ring])
        else:
            blind_t = 16.0 if nspec.dn <= 200 else 22.0
            with bd.BuildPart() as bp_blind:
                bd.Cylinder(radius=nfl["flange_od"] / 2.0, height=blind_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
            fastener_solids.append(bp_blind.part.located(face_loc * Location((0, 0, 3.5))))
            bolt_ring = _make_flange_bolt_ring_ext(nspec.dn, -nfl["flange_t"] - 4.0, nfl["flange_t"] + blind_t + 6.0, with_nut=True)
            fastener_solids.extend([b.located(face_loc * b.location) for b in bolt_ring])

    # ------------------------------------------------------------------
    # 06. N1 MANHOLE / HANDHOLE WITH DAVIT HINGE & BOROSILICATE SIGHT GLASS
    # ------------------------------------------------------------------
    n1_face_g = n1_face_loc * Location((0, 0, 3.5))
    if n1.shape == "oval_350x450":
        ow = n1.oval_w or 350.0
        ol = n1.oval_l or 450.0
        sight_r = 72.0
        with bd.BuildPart() as bp_n1_g:
            with bd.BuildSketch():
                bd.SlotOverall(width=ol + 54.0, height=ow + 54.0, rotation=90)
            bd.extrude(amount=3.5)
            with bd.Locations(Location((0, 0, -1.0))):
                with bd.BuildSketch():
                    bd.SlotOverall(width=ol, height=ow, rotation=90)
                bd.extrude(amount=6.0, mode=bd.Mode.SUBTRACT)
        gasket_solids.append(bp_n1_g.part.located(n1_face_loc))

        with bd.BuildPart() as bp_n1_cov:
            with bd.BuildSketch():
                bd.SlotOverall(width=ol + 130.0, height=ow + 130.0, rotation=90)
            bd.extrude(amount=22.0)
            # Sight glass turret bezel
            with bd.Locations(Location((0, 0, 22.0))):
                bd.Cylinder(radius=sight_r + 22.0, height=20.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, -2.0))):
                bd.Cylinder(radius=sight_r, height=48.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
            # Davit hinge arm
            with bd.Locations(Location((0, ol / 2.0 + 55.0, 6.0))):
                bd.Box(38.0, 44.0, 28.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Pos(-26.0, ol / 2.0 + 62.0, 20.0) * Rot(0, 90, 0)):
                bd.Cylinder(radius=9.0, height=52.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            for si in range(8):
                sang = math.radians(si * 45.0)
                sx, sy = (sight_r + 13.0) * math.cos(sang), (sight_r + 13.0) * math.sin(sang)
                with bd.Locations(Location((sx, sy, 42.0))):
                    bd.Cylinder(radius=5.0, height=8.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        parts.append(NamedPart("06a_N1_Manhole_Cover", "stainless_316L", "Static_Vessel", bp_n1_cov.part.located(n1_face_g)))

        # Perimeter bolts around oval flange
        bolt_p = _make_hex_bolt_ext(20, 58.0, with_nut=True)
        for bi in range(14):
            tang = 2.0 * math.pi * bi / 14
            bx = (ow / 2.0 + 38.0) * math.cos(tang)
            by = (ol / 2.0 + 38.0) * math.sin(tang)
            fastener_solids.append(bolt_p.located(n1_face_loc * Location((bx, by, -36.0))))

        with bd.BuildPart() as bp_lens:
            bd.Cylinder(radius=sight_r - 1.0, height=12.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        parts.append(NamedPart("06b_N1_SightGlass_Lens", "borosilicate_glass", "Static_Vessel", bp_lens.part.located(n1_face_g * Location((0, 0, 20.0)))))
    else:
        n1_fl = EXTENDED_DIN_FLANGES[n1.dn]
        gasket_solids.append(_make_ptfe_gasket(n1.dn * 0.95, n1_fl["pipe_od"] + 34.0, 4.0).located(n1_face_loc))
        bolt_ring = _make_flange_bolt_ring_ext(n1.dn, -n1_fl["flange_t"] - 4.0, n1_fl["flange_t"] + 32.0, with_nut=True)
        fastener_solids.extend([b.located(n1_face_loc * b.location) for b in bolt_ring])

        sight_r = min(105.0, n1_fl["pipe_od"] * 0.24)
        cov_t = 20.0 if n1.dn <= 200 else 28.0
        with bd.BuildPart() as bp_n1_cov:
            bd.Cylinder(radius=n1_fl["flange_od"] / 2.0, height=cov_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, cov_t))):
                bd.Cylinder(radius=sight_r + 22.0, height=20.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, -2.0))):
                bd.Cylinder(radius=sight_r, height=cov_t + 26.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
            # Davit hinge arm on side
            with bd.Locations(Location((0, n1_fl["flange_od"] / 2.0 + 12.0, 6.0))):
                bd.Box(42.0, 40.0, cov_t + 10.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Pos(-28.0, n1_fl["flange_od"] / 2.0 + 16.0, cov_t * 0.65) * Rot(0, 90, 0)):
                bd.Cylinder(radius=9.5, height=56.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
            for si in range(8):
                sang = math.radians(si * 45.0)
                sx, sy = (sight_r + 13.0) * math.cos(sang), (sight_r + 13.0) * math.sin(sang)
                with bd.Locations(Location((sx, sy, cov_t + 20.0))):
                    bd.Cylinder(radius=5.0, height=8.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        parts.append(NamedPart("06a_N1_Manhole_Cover", "stainless_316L", "Static_Vessel", bp_n1_cov.part.located(n1_face_g)))

        with bd.BuildPart() as bp_lens:
            bd.Cylinder(radius=sight_r - 1.0, height=12.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        parts.append(NamedPart("06b_N1_SightGlass_Lens", "borosilicate_glass", "Static_Vessel", bp_lens.part.located(n1_face_g * Location((0, 0, cov_t - 2.0)))))

    # ------------------------------------------------------------------
    # 07. LIGHT GLASS LUMINAIRE (N5 on CE 630, N6 on BE 1000-40000)
    # ------------------------------------------------------------------
    lg_spec = spec.nozzles[light_nozzle_key]
    lg_fl = EXTENDED_DIN_FLANGES[lg_spec.dn]
    lg_face = nozzle_face_locs[light_nozzle_key] * Location((0, 0, 3.5))
    lamp_r = min(82.0, lg_fl["pipe_od"] * 0.44)
    with bd.BuildPart() as bp_lg:
        bd.Cylinder(radius=lg_fl["flange_od"] / 2.0, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 18.0))):
            bd.Cylinder(radius=lamp_r, height=78.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        for rz in (32.0, 48.0, 64.0, 80.0):
            with bd.Locations(Location((0, 0, rz))):
                bd.Cylinder(radius=lamp_r + 8.0, height=5.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 96.0))):
            bd.Cylinder(radius=lamp_r * 0.78, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 118.0))):
            bd.Cylinder(radius=15.0, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("07_LightGlass_Luminaire", "stainless_316L", "Static_Vessel", bp_lg.part.located(lg_face)))

    with bd.BuildPart() as bp_lg_gland:
        with bd.BuildSketch():
            bd.RegularPolygon(radius=12.0, side_count=6)
        bd.extrude(amount=20.0)
        with bd.Locations(Location((0, 0, 20.0))):
            bd.Cylinder(radius=8.0, height=14.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    brass_solids.append(bp_lg_gland.part.located(lg_face * Pos(lamp_r - 2.0, 0, 66.0) * Rot(0, 90, 0)))

    # ------------------------------------------------------------------
    # 08. HALF-COIL JACKET (CYLINDRICAL + LOWER HEAD COILS + N11..N14 + TEMP PAD)
    # ------------------------------------------------------------------
    r_vessel_out = spec.d1 / 2.0 + wall_t
    coil_rad = max(28.0, (spec.d2 / 2.0) - r_vessel_out + 2.0)
    ring_thick = max(24.0, min(36.0, 20.0 + spec.d1 * 0.0045))
    z_ring_bot = z_datum - spec.h6_min

    z_coil_top = z_ring_bot - coil_rad - 36.0
    z_coil_bot = z_bot_tan + coil_rad * 0.65
    coil_span = max(120.0, z_coil_top - z_coil_bot)
    # Keep turn count visually authentic and fast to tessellate (12 to 28 turns)
    n_cyl_turns = max(10, min(28, int(round(coil_span / (coil_rad * 2.55)))))
    cyl_pitch = coil_span / max(1, n_cyl_turns - 1)

    # Half-coil nozzles N11 (top, 225°), N13 & N14 (bottom dual, 225°), N12 (bottom drain, 180°)
    n11 = spec.half_coil_nozzles["N11"]
    n13 = spec.half_coil_nozzles["N13"]
    n14 = spec.half_coil_nozzles["N14"]
    n12 = spec.half_coil_nozzles["N12"]

    hc_noz_len = 140.0 if spec.d1 <= 2000 else 175.0
    n11_ux, n11_uy = _alpha_to_xy(n11.alpha_deg)
    n11_phi = math.degrees(math.atan2(n11_uy, n11_ux))
    n11_loc = Pos(n11_ux * (r_vessel_out + coil_rad * 0.25), n11_uy * (r_vessel_out + coil_rad * 0.25), z_coil_top) * Rot(0, 0, n11_phi) * Rot(0, 90, 0)
    n11_part = _make_din_nozzle_ext(n11.dn, length=hc_noz_len, add_weld_collar=False).located(n11_loc)

    # N13 & N14 side-by-side at bottom of cylinder around 225°
    n13_ux, n13_uy = _alpha_to_xy(217.0)
    n13_phi = math.degrees(math.atan2(n13_uy, n13_ux))
    n13_loc = Pos(n13_ux * (r_vessel_out + coil_rad * 0.25), n13_uy * (r_vessel_out + coil_rad * 0.25), z_coil_bot + cyl_pitch * 0.5) * Rot(0, 0, n13_phi) * Rot(0, 90, 0)
    n13_part = _make_din_nozzle_ext(n13.dn, length=hc_noz_len, add_weld_collar=False).located(n13_loc)

    n14_ux, n14_uy = _alpha_to_xy(233.0)
    n14_phi = math.degrees(math.atan2(n14_uy, n14_ux))
    n14_loc = Pos(n14_ux * (r_vessel_out + coil_rad * 0.25), n14_uy * (r_vessel_out + coil_rad * 0.25), z_coil_bot + cyl_pitch * 0.5) * Rot(0, 0, n14_phi) * Rot(0, 90, 0)
    n14_part = _make_din_nozzle_ext(n14.dn, length=hc_noz_len, add_weld_collar=False).located(n14_loc)

    # N12 downward half-coil drain at alpha=180°, R ≈ 0.30*d1
    n12_ux, n12_uy = _alpha_to_xy(n12.alpha_deg)
    n12_r = spec.d1 * 0.30
    n12_head_z = z_bot_tan - _head_z_at_r(n12_r, spec.d1 + 2 * wall_t, spec.hR) - coil_rad * 0.55
    n12_face_z = z_l_face - 35.0
    n12_len = max((n12_head_z + 28.0) - n12_face_z, 85.0)
    n12_loc = Pos(n12_ux * n12_r, n12_uy * n12_r, n12_face_z + n12_len) * Rot(180, 0, 0)
    n12_part = _make_din_nozzle_ext(n12.dn, length=n12_len, add_weld_collar=False).located(n12_loc)

    for jspec, jloc, jlen in ((n11, n11_loc, hc_noz_len), (n13, n13_loc, hc_noz_len), (n14, n14_loc, hc_noz_len), (n12, n12_loc, n12_len)):
        jfl = EXTENDED_DIN_FLANGES[jspec.dn]
        jbolts = _make_flange_bolt_ring_ext(jspec.dn, -jfl["flange_t"] - 4.0, jfl["flange_t"] + 18.0, with_nut=True)
        fastener_solids.extend([b.located(jloc * Location((0, 0, jlen)) * b.location) for b in jbolts])

    # Temperature Pad / Pt100 thermowell on lower head at alpha=145° (clear of N12 & N11/13/14)
    tp_ux, tp_uy = _alpha_to_xy(145.0)
    tp_phi = math.degrees(math.atan2(tp_uy, tp_ux))
    tp_r = spec.d1 * 0.35
    tp_z = z_bot_tan - _head_z_at_r(tp_r, spec.d1 + 2 * wall_t, spec.hR)
    tp_loc = Pos(tp_ux * tp_r, tp_uy * tp_r, tp_z + 18.0) * Rot(0, 0, tp_phi) * Rot(0, 142, 0)
    with bd.BuildPart() as bp_tp:
        bd.Cylinder(radius=30.0, height=88.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 88.0))):
            bd.Cylinder(radius=38.0, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    tp_part = bp_tp.part.located(tp_loc)

    with bd.BuildPart() as bp_probe:
        with bd.BuildSketch():
            bd.RegularPolygon(radius=20.0, side_count=6)
        bd.extrude(amount=20.0)
        with bd.Locations(Location((0, 0, 20.0))):
            bd.Cylinder(radius=11.0, height=40.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, 60.0))):
            bd.Cylinder(radius=20.0, height=28.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    fastener_solids.append(bp_probe.part.located(tp_loc * Location((0, 0, 106.0))))

    # Build ALL half-coil rings (cylinder + lower head) in one fast Sketch revolve!
    n_head_turns = max(3, min(6, int(round((spec.d1 * 0.35) / (coil_rad * 2.4)))))
    with bd.BuildPart() as bp_hc:
        with bd.BuildSketch(Plane.XZ):
            for i in range(n_cyl_turns):
                zc = z_coil_bot + i * cyl_pitch
                with bd.BuildLine():
                    bd.Line((r_vessel_out - 3.0, zc - coil_rad), (r_vessel_out - 3.0, zc + coil_rad))
                    bd.ThreePointArc(
                        (r_vessel_out - 3.0, zc + coil_rad),
                        (r_vessel_out + coil_rad, zc),
                        (r_vessel_out - 3.0, zc - coil_rad),
                    )
                bd.make_face()
            # Lower torispherical head half-coil rings (outside L collar up to bot_tan)
            r_min_hc = max(l_fl["flange_od"] * 0.55 + coil_rad, spec.d1 * 0.20)
            r_max_hc = r_vessel_out * 0.88
            for hi in range(n_head_turns):
                frac = hi / max(1, n_head_turns - 1)
                rc = r_min_hc + frac * (r_max_hc - r_min_hc)
                zc_surf = z_bot_tan - _head_z_at_r(rc, spec.d1 + 2 * wall_t, spec.hR)
                # Normal outward vector on lower head
                dr = 4.0
                dz = _head_z_at_r(rc + dr, spec.d1 + 2 * wall_t, spec.hR) - _head_z_at_r(max(0.0, rc - dr), spec.d1 + 2 * wall_t, spec.hR)
                nx, nz = dz, -(2 * dr)
                nlen = math.hypot(nx, nz)
                nx, nz = nx / nlen, nz / nlen
                tx, tz = -nz, nx
                p1 = (rc - tx * coil_rad * 0.88 - nx * 4.0, zc_surf - tz * coil_rad * 0.88 - nz * 4.0)
                p2 = (rc + tx * coil_rad * 0.88 - nx * 4.0, zc_surf + tz * coil_rad * 0.88 - nz * 4.0)
                pmid = (rc + nx * coil_rad * 0.92, zc_surf + nz * coil_rad * 0.92)
                with bd.BuildLine():
                    bd.Line(p1, p2)
                    bd.ThreePointArc(p2, pmid, p1)
                bd.make_face()
        bd.revolve(axis=Axis.Z, revolution_arc=360)

    hc_children = [bp_hc.part, n11_part, n13_part, n14_part, n12_part, tp_part]
    parts.append(NamedPart("08_Half_Coil_Jacket", "jacket_steel_blue", "Static_Jacket", bd.Compound(label="Half_Coil_Jacket", children=hc_children)))

    # Front Stainless Nameplate on cylindrical wall (above top half-coil or on upper collar)
    with bd.BuildPart() as bp_plate:
        bd.Box(150.0, 5.0, 80.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    fastener_solids.append(bp_plate.part.located(Location((0, -(r_vessel_out + 2.5), z_ring_bot - 22.0))))

    # ------------------------------------------------------------------
    # 09. SUPPORT RING SYSTEM (d7, h6_min BELOW DATUM LINE + RADIAL GUSSETS)
    # ------------------------------------------------------------------
    ring_r_out = spec.d7 / 2.0
    ring_r_in = r_vessel_out - 6.0  # Embedded 6 mm solidly into vessel outer wall
    n_ring_holes = 16 if spec.d7 <= 2000 else (24 if spec.d7 <= 3200 else 32)
    n_gussets = 12 if spec.d7 <= 2200 else (16 if spec.d7 <= 3200 else 20)
    gus_h = max(85.0, min(145.0, spec.h6_min * 0.72))

    with bd.BuildPart() as bp_ring:
        with bd.Locations(Location((0, 0, z_ring_bot))):
            bd.Cylinder(radius=ring_r_out, height=ring_thick, align=(Align.CENTER, Align.CENTER, Align.MIN))
            bd.Cylinder(radius=ring_r_in, height=ring_thick + 4.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)
        for hi in range(n_ring_holes):
            hang = math.radians(hi * (360.0 / n_ring_holes))
            hx, hy = (ring_r_out - 38.0) * math.cos(hang), (ring_r_out - 38.0) * math.sin(hang)
            with bd.Locations(Location((hx, hy, z_ring_bot - 2.0))):
                bd.Cylinder(radius=11.0, height=ring_thick + 6.0, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=bd.Mode.SUBTRACT)

    with bd.BuildPart() as bp_rgus:
        with bd.BuildSketch(Plane.XZ):
            with bd.BuildLine():
                bd.Polyline([
                    (r_vessel_out - 4.0, z_ring_bot + ring_thick - 2.0),
                    (ring_r_out - 62.0, z_ring_bot + ring_thick - 2.0),
                    (r_vessel_out - 4.0, z_ring_bot + ring_thick + gus_h),
                ], close=True)
            bd.make_face()
        bd.extrude(amount=9.0, both=True)
    rgus_proto = bp_rgus.part

    sup_children: List[bd.Shape] = [bp_ring.part]
    for gi in range(n_gussets):
        sup_children.append(rgus_proto.located(Rot(0, 0, gi * (360.0 / n_gussets))))

    parts.append(NamedPart("09_Support_Ring_System", "carbon_steel_dark", "Static_Support", bd.Compound(label="Support_Ring_System", children=sup_children)))

    # ------------------------------------------------------------------
    # 10. MDL DRIVE LANTERN, DOUBLE MECHANICAL SEAL & GEARBOX REDUCER
    # ------------------------------------------------------------------
    drive_base_r = max(m_fl["flange_od"] / 2.0, 140.0 + spec.mdl_type * 1.15)
    lantern_h = spec.h_drive * 0.44
    gearbox_h = spec.h_drive * 0.24
    z_lan_bot = z_drive_mount + 28.0
    z_lan_top = z_drive_mount + lantern_h
    z_gb = z_lan_top
    gb_r = drive_base_r * 0.85
    z_mot = z_gb + gearbox_h + 22.0
    mot_len = max(220.0, z_motor_top - z_mot)
    mot_r = gb_r * 0.84

    with bd.BuildPart() as bp_drive:
        with bd.Locations(Location((0, 0, z_drive_mount))):
            bd.Cylinder(radius=drive_base_r, height=28.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_lan_top - 28.0))):
            bd.Cylinder(radius=drive_base_r * 0.92, height=28.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        col_r = drive_base_r * 0.76
        col_w = max(28.0, drive_base_r * 0.16)
        for i in range(4):
            ang = 45.0 + i * 90.0
            cx, cy = col_r * math.cos(math.radians(ang)), col_r * math.sin(math.radians(ang))
            with bd.Locations(Pos(cx, cy, z_lan_bot) * Rot(0, 0, ang)):
                bd.Box(col_w, col_w, lantern_h - 28.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Tapered gearbox base & ribbed housing
        with bd.Locations(Location((0, 0, z_gb))):
            bd.Cylinder(radius=gb_r, height=gearbox_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_gb + gearbox_h * 0.5))):
            bd.Cylinder(radius=gb_r * 1.07, height=22.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        with bd.Locations(Location((0, 0, z_gb + gearbox_h))):
            bd.Cylinder(radius=gb_r * 1.04, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))

    parts.append(NamedPart("10a_MDL_Lantern_Gearbox", "drive_slate_blue", "Static_Drive", bp_drive.part))

    # Double Mechanical Seal Cartridge + front pressure indicator
    seal_r = drive_base_r * 0.44
    with bd.BuildPart() as bp_seal:
        with bd.Locations(Location((0, 0, z_lan_bot))):
            bd.Cylinder(radius=drive_base_r * 0.56, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_lan_bot + 22.0))):
            bd.Cylinder(radius=seal_r, height=lantern_h * 0.42, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_lan_bot + 22.0 + lantern_h * 0.42))):
            bd.Cylinder(radius=drive_base_r * 0.52, height=16.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        for si in range(8):
            sang = math.radians(si * 45.0)
            sx, sy = drive_base_r * 0.48 * math.cos(sang), drive_base_r * 0.48 * math.sin(sang)
            with bd.Locations(Location((sx, sy, z_lan_bot + 22.0))):
                bd.Cylinder(radius=5.0, height=9.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # Front seal pressure gauge mounting stem
        with bd.Locations(Pos(0, -seal_r + 2.0, z_lan_bot + 55.0) * Rot(90, 0, 0)):
            bd.Cylinder(radius=5.5, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("10b_Mechanical_Seal_Cartridge", "stainless_316L", "Static_Drive", bp_seal.part))

    # ------------------------------------------------------------------
    # 11. THERMOSYPHON BARRIER SYSTEM (POT, BRACKET, SWEPT COOLING PIPES, DIALS)
    # ------------------------------------------------------------------
    pot_x = drive_base_r + max(88.0, drive_base_r * 0.45)
    pot_z = z_lan_bot + lantern_h * 0.36
    pot_h = max(180.0, lantern_h * 0.34)
    pot_r = max(56.0, drive_base_r * 0.25)
    z_port_low = z_lan_bot + 40.0
    z_port_high = z_lan_bot + 95.0

    loop_bot = _make_swept_tube([
        (pot_x - pot_r * 0.32, 0.0, pot_z + 6.0),
        (pot_x - pot_r * 0.32, 0.0, z_port_low),
        (seal_r - 3.0, 0.0, z_port_low),
    ], radius=8.0, fillet_r=18.0)

    loop_top = _make_swept_tube([
        (pot_x + pot_r * 0.32, 0.0, pot_z + 6.0),
        (pot_x + pot_r * 0.32, 0.0, z_port_high),
        (seal_r - 3.0, 0.0, z_port_high),
    ], radius=8.0, fillet_r=18.0)

    g1_case, g1_dial, g1_ticks, g1_lens = _make_pressure_gauge_parts(34.0, Pos(pot_x + pot_r * 0.38, 0.0, pot_z + pot_h + 74.0) * Rot(90, 0, 0))
    g2_case, g2_dial, g2_ticks, g2_lens = _make_pressure_gauge_parts(26.0, Pos(0.0, -seal_r - 22.0, z_lan_bot + 55.0) * Rot(90, 0, 0))

    with bd.BuildPart() as bp_thermo:
        with bd.Locations(Location((pot_x, 0, pot_z))):
            bd.Cylinder(radius=pot_r, height=pot_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((pot_x, 0, pot_z + pot_h))):
            bd.Cylinder(radius=pot_r * 1.12, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((pot_x, 0, pot_z))):
            bd.Sphere(radius=pot_r * 0.88)
        with bd.Locations(Location((drive_base_r * 0.85, 0, pot_z + pot_h * 0.5))):
            bd.Box(pot_x - drive_base_r * 0.45, 28.0, 24.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        with bd.Locations(Location((pot_x + pot_r * 0.38, 0, pot_z + pot_h + 18.0))):
            bd.Cylinder(radius=6.5, height=34.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        bd.add(g1_case)
        bd.add(g2_case)
        bd.add(loop_bot)
        bd.add(loop_top)

    parts.append(NamedPart("11a_Thermosyphon_Barrier_System", "stainless_316L", "Static_Drive", bp_thermo.part))
    parts.append(NamedPart("11b_Barrier_Pressure_Gauge_Dial", "gauge_face_white", "Static_Drive", bd.Compound(label="Gauge_Dials", children=[g1_dial, g2_dial])))
    parts.append(NamedPart("11c_Pressure_Gauge_Needles", "gauge_needle_dark", "Static_Drive", bd.Compound(label="Gauge_Needles", children=[g1_ticks, g2_ticks])))
    parts.append(NamedPart("11d_Pressure_Gauge_Lenses", "borosilicate_glass", "Static_Drive", bd.Compound(label="Gauge_Lenses", children=[g1_lens, g2_lens])))

    with bd.BuildPart() as bp_union:
        with bd.BuildSketch():
            bd.RegularPolygon(radius=14.0, side_count=6)
        bd.extrude(amount=18.0)
    union_proto = bp_union.part
    for uz in (z_port_low, z_port_high):
        brass_solids.append(union_proto.located(Pos(seal_r + 18.0, 0, uz) * Rot(0, 90, 0)))
    brass_solids.append(union_proto.located(Location((pot_x - pot_r * 0.32, 0, pot_z - 32.0))))
    brass_solids.append(union_proto.located(Location((pot_x + pot_r * 0.32, 0, pot_z - 32.0))))
    brass_solids.append(union_proto.located(Location((pot_x - pot_r * 0.35, 0, pot_z + pot_h + 18.0))))

    # ------------------------------------------------------------------
    # 12. TEFC ELECTRIC MOTOR (FINS, TERMINAL BOX, CABLE GLANDS, EYEBOLTS)
    # ------------------------------------------------------------------
    with bd.BuildPart() as bp_motor:
        with bd.Locations(Location((0, 0, z_mot))):
            bd.Cylinder(radius=mot_r * 1.02, height=22.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((0, 0, z_mot + 22.0))):
            bd.Cylinder(radius=mot_r, height=mot_len * 0.72, align=(Align.CENTER, Align.CENTER, Align.MIN))
        for fi in range(20):
            fang = fi * 18.0
            fx, fy = (mot_r + 6.0) * math.cos(math.radians(fang)), (mot_r + 6.0) * math.sin(math.radians(fang))
            with bd.Locations(Pos(fx, fy, z_mot + 28.0) * Rot(0, 0, fang)):
                bd.Box(15.0, 5.0, mot_len * 0.66, align=(Align.CENTER, Align.CENTER, Align.MIN))
        tbox_w = max(65.0, mot_r * 0.42)
        with bd.Locations(Location((mot_r * 0.92, 0, z_mot + mot_len * 0.25))):
            bd.Box(tbox_w, tbox_w * 1.35, tbox_w * 1.5, align=(Align.CENTER, Align.CENTER, Align.MIN))
        with bd.Locations(Location((mot_r * 0.92 + tbox_w * 0.52, 0, z_mot + mot_len * 0.25 + tbox_w * 0.75))):
            bd.Box(10.0, tbox_w * 1.42, tbox_w * 1.58, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        with bd.Locations(Location((0, 0, z_mot + 22.0 + mot_len * 0.72))):
            bd.Cylinder(radius=mot_r * 0.98, height=max(50.0, mot_len - 22.0 - mot_len * 0.72), align=(Align.CENTER, Align.CENTER, Align.MIN))
        for ey_y in (-mot_r * 0.72, mot_r * 0.72):
            with bd.Locations(Pos(0, ey_y, z_mot + mot_len * 0.56) * Rot(90, 0, 0)):
                bd.Torus(major_radius=18.0, minor_radius=6.0)

    parts.append(NamedPart("12_TEFC_Electric_Motor", "motor_cast_blue", "Static_Drive", bp_motor.part))

    for gy in (-tbox_w * 0.30, tbox_w * 0.30):
        brass_solids.append(union_proto.located(Pos(mot_r * 0.92 + 12.0, gy, z_mot + mot_len * 0.25) * Rot(180, 0, 0)))

    # ------------------------------------------------------------------
    # 13. ANIMATABLE AGITATOR ROTOR (SHAFT + HUB + SWEPT OPTIMIX IMPELLER d5)
    # ------------------------------------------------------------------
    shaft_d = max(65.0, min(120.0, 48.0 + spec.mdl_type * 0.45))
    z_impeller = z_bot_crown + wall_t + spec.hR * 0.48
    z_shaft_top = z_lan_top - 32.0
    z_coupling = z_lan_bot + lantern_h * 0.78

    blade_r_outer = spec.d5 / 2.0
    blade_r_inner = shaft_d * 0.78
    blade_h = max(65.0, spec.d5 * 0.14)
    blade_t = max(18.0, spec.d5 * 0.036)

    blade_proto = _make_curved_impeller_blade(blade_r_inner, blade_r_outer, blade_h, blade_t)
    blades = [blade_proto.located(Rot(0, 0, 60.0 + bi * 120.0)) for bi in range(3)]

    with bd.BuildPart() as bp_agitator:
        bd.Cylinder(radius=shaft_d / 2.0, height=z_shaft_top - z_impeller, align=(Align.CENTER, Align.CENTER, Align.MIN))
        bd.Cylinder(radius=shaft_d * 0.98, height=shaft_d * 1.45, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        for b in blades:
            bd.add(b)
    parts.append(NamedPart("13a_Agitator_Shaft_Impeller", "cobalt_glass_steel", "Agitator_Rotor", bp_agitator.part.located(Location((0, 0, z_impeller)))))

    with bd.BuildPart() as bp_coupling:
        bd.Cylinder(radius=shaft_d * 1.15, height=58.0, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        for ci in range(4):
            cang = math.radians(ci * 90.0)
            cx, cy = shaft_d * 0.85 * math.cos(cang), shaft_d * 0.85 * math.sin(cang)
            with bd.Locations(Location((cx, cy, -32.0))):
                bd.Cylinder(radius=6.5, height=64.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("13b_Shaft_Coupling_Hub", "stainless_316L", "Agitator_Rotor", bp_coupling.part.located(Location((0, 0, z_coupling)))))

    # ------------------------------------------------------------------
    # 14. BOTTOM FLUSH OUTLET VALVE (BODY + YOKE + ACTUATOR + ANIMATED PLUG)
    # ------------------------------------------------------------------
    v_scale = 1.0 if spec.dn_l <= 100 else 1.28
    with bd.BuildPart() as bp_vbody:
        bd.Cylinder(radius=l_fl["flange_od"] / 2.0, height=26.0, align=(Align.CENTER, Align.CENTER, Align.MAX))
        with bd.Locations(Location((0, 0, -26.0))):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.68, height=106.0 * v_scale, align=(Align.CENTER, Align.CENTER, Align.MAX))
        with bd.Locations(Pos(0, 0, -76.0 * v_scale) * Rot(0, 120, 0)):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.44, height=125.0 * v_scale, align=(Align.CENTER, Align.CENTER, Align.MIN))
            with bd.Locations(Location((0, 0, 106.0 * v_scale))):
                bd.Cylinder(radius=l_fl["flange_od"] * 0.46, height=18.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
        yoke_r = l_fl["pipe_od"] * 0.56
        yoke_top = -26.0 - 106.0 * v_scale
        for yi in range(4):
            yang = math.radians(45.0 + yi * 90.0)
            yx, yy = yoke_r * math.cos(yang), yoke_r * math.sin(yang)
            with bd.Locations(Location((yx, yy, yoke_top))):
                bd.Cylinder(radius=8.5, height=70.0 * v_scale, align=(Align.CENTER, Align.CENTER, Align.MAX))
        act_top = yoke_top - 70.0 * v_scale
        with bd.Locations(Location((0, 0, act_top))):
            bd.Cylinder(radius=l_fl["pipe_od"] * 0.90, height=78.0 * v_scale, align=(Align.CENTER, Align.CENTER, Align.MAX))
        with bd.Locations(Location((0, 0, act_top - 78.0 * v_scale))):
            bd.Cylinder(radius=26.0, height=26.0, align=(Align.CENTER, Align.CENTER, Align.MAX))

    parts.append(NamedPart("14a_Bottom_Flush_Valve_Body", "stainless_316L", "Static_Vessel", bp_vbody.part.located(Location((0, 0, z_l_face)))))

    brass_solids.append(union_proto.located(Pos(l_fl["pipe_od"] * 0.88, 0, z_l_face - 235.0 * v_scale) * Rot(0, 90, 0)))

    with bd.BuildPart() as bp_vplug:
        plug_r = max(spec.dn_l * 0.42, l_fl["pipe_od"] * 0.36)
        bd.Cylinder(radius=plug_r * 0.30, height=195.0 * v_scale, align=(Align.CENTER, Align.CENTER, Align.MAX))
        bd.Cylinder(radius=plug_r, height=20.0, align=(Align.CENTER, Align.CENTER, Align.MIN))
    parts.append(NamedPart("14b_Bottom_Valve_Plug_PTFE", "ptfe_white", "Bottom_Valve_Plug", bp_vplug.part.located(Location((0, 0, z_l_face + 30.0)))))

    # ------------------------------------------------------------------
    # 15. COLLECTED FASTENERS, GASKETS & BRASS INSTRUMENT FITTINGS
    # ------------------------------------------------------------------
    parts.append(NamedPart("04_Nozzle_Fasteners_Hex_Bolts", "stainless_316L", "Static_Vessel", bd.Compound(label="Nozzle_Fasteners", children=fastener_solids)))
    parts.append(NamedPart("05_PTFE_Envelope_Gaskets", "ptfe_white", "Static_Vessel", bd.Compound(label="PTFE_Gaskets", children=gasket_solids)))
    parts.append(NamedPart("15_Brass_Instrument_Fittings", "brass_fittings", "Static_Drive", bd.Compound(label="Brass_Fittings", children=brass_solids)))

    return parts
