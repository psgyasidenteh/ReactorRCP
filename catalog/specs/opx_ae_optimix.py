"""
Engineering specification data extracted from De Dietrich OPX AE 63 - 630 OptiMix datasheet.
All linear dimensions are in millimeters (mm), angles in degrees, volumes in Litres.
"""

from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass(frozen=True)
class NozzleSpec:
    name: str
    dn: int
    h13: float
    radius_r: float
    alpha_deg: float  # Orientation angle clockwise from N1 (left / -X) in top view
    beta_deg: float = 0.0  # Tilt angle outward from vertical
    allocation: str = "Free"


@dataclass(frozen=True)
class JacketNozzleSpec:
    name: str
    dn: int
    alpha_deg: float


@dataclass(frozen=True)
class ReactorSpec:
    model_id: str
    display_name: str
    nominal_capacity_l: int
    total_capacity_l: int
    jacket_capacity_l: int
    heating_area_m2: float
    approx_weight_dan: int

    # Main dimensions (mm)
    d1: float  # Inner vessel diameter
    h1: float  # Cylindrical shell / jacketed height
    d2: float  # Outer jacket diameter
    d4: float  # Impeller diameter
    h2: float  # Lower jacket weld to upper head crown height
    h3: float  # Upper head crown to drive mounting flange M
    h4: float  # Bottom jacket tangent to bottom outlet L face
    h5: float  # Body flange parting line to upper head crown
    f: float   # OptiMix integral wall baffle dimension

    # Support system
    support_legs_qty: int
    h6_min: float
    lug_a: float
    lug_b: float
    h7_min: float
    h8_min: float
    d7: Optional[float]
    h11_min: Optional[float]
    h12_min: Optional[float]

    # Central nozzles
    dn_m: int
    dn_l: int

    # Vessel & Jacket nozzles
    nozzles: Dict[str, NozzleSpec]
    jacket_nozzles: Dict[str, JacketNozzleSpec]

    # Drive
    mdl_type: int
    h_drive: float


# Standard DIN EN 1092-1 PN10/PN16 / DIN 28136 glass-lined nozzle flange dimensions (mm)
DIN_FLANGES: Dict[int, Dict[str, float]] = {
    40:  {"pipe_od": 48.3,  "flange_od": 150.0, "flange_t": 18.0, "bcd": 110.0, "bolts": 4,  "hole_d": 18.0, "bolt_m": 16},
    50:  {"pipe_od": 60.3,  "flange_od": 165.0, "flange_t": 20.0, "bcd": 125.0, "bolts": 4,  "hole_d": 18.0, "bolt_m": 16},
    80:  {"pipe_od": 88.9,  "flange_od": 200.0, "flange_t": 20.0, "bcd": 160.0, "bolts": 8,  "hole_d": 18.0, "bolt_m": 16},
    100: {"pipe_od": 114.3, "flange_od": 220.0, "flange_t": 22.0, "bcd": 180.0, "bolts": 8,  "hole_d": 18.0, "bolt_m": 16},
    125: {"pipe_od": 139.7, "flange_od": 250.0, "flange_t": 22.0, "bcd": 210.0, "bolts": 8,  "hole_d": 18.0, "bolt_m": 16},
    150: {"pipe_od": 168.3, "flange_od": 285.0, "flange_t": 24.0, "bcd": 240.0, "bolts": 8,  "hole_d": 22.0, "bolt_m": 20},
    200: {"pipe_od": 219.1, "flange_od": 340.0, "flange_t": 26.0, "bcd": 295.0, "bolts": 8,  "hole_d": 22.0, "bolt_m": 20},
    250: {"pipe_od": 273.0, "flange_od": 395.0, "flange_t": 28.0, "bcd": 350.0, "bolts": 12, "hole_d": 22.0, "bolt_m": 20},
}


DESIGN_RATINGS = {
    "Inside":    {"pressure_bar": "-1/+6",  "temperature_c": "-25/+200"},
    "Jacket":    {"pressure_bar": "-1/+6",  "temperature_c": "-25/+200"},
    "Half Coil": {"pressure_bar": "-1/+30", "temperature_c": "-25/+235"},
}


OPX_AE_CATALOG: Dict[str, ReactorSpec] = {
    "OPX_AE_63": ReactorSpec(
        model_id="OPX_AE_63",
        display_name="OPX AE 63 OptiMix",
        nominal_capacity_l=63,
        total_capacity_l=90,
        jacket_capacity_l=24,
        heating_area_m2=0.56,
        approx_weight_dan=480,
        d1=508, h1=400, d2=600, d4=250, h2=590, h3=70, h4=70, h5=180, f=44,
        support_legs_qty=4, h6_min=500, lug_a=100, lug_b=140, h7_min=370, h8_min=570,
        d7=None, h11_min=None, h12_min=None,
        dn_m=50, dn_l=80,
        nozzles={
            "N1":  NozzleSpec("N1",  100, 100, 210, 0,   30, "Handhole with sight glass"),
            "N2":  NozzleSpec("N2",  40,  230, 210, 65,  0,  "Free"),
            "N4":  NozzleSpec("N4",  80,  90,  210, 120, 20, "Light glass"),
            "N6":  NozzleSpec("N6",  80,  90,  210, 180, 20, "Free"),
            "N8":  NozzleSpec("N8",  50,  230, 210, 240, 0,  "Free"),
            "N10": NozzleSpec("N10", 40,  230, 210, 295, 0,  "Free"),
        },
        jacket_nozzles={
            "N11": JacketNozzleSpec("N11", 40, 90),
            "N15": JacketNozzleSpec("N15", 40, 208),
        },
        mdl_type=40, h_drive=1040,
    ),
    "OPX_AE_100": ReactorSpec(
        model_id="OPX_AE_100",
        display_name="OPX AE 100 OptiMix",
        nominal_capacity_l=100,
        total_capacity_l=127,
        jacket_capacity_l=38,
        heating_area_m2=0.88,
        approx_weight_dan=530,
        d1=508, h1=600, d2=600, d4=250, h2=790, h3=70, h4=70, h5=180, f=44,
        support_legs_qty=4, h6_min=500, lug_a=100, lug_b=140, h7_min=370, h8_min=570,
        d7=None, h11_min=None, h12_min=None,
        dn_m=50, dn_l=80,
        nozzles={
            "N1":  NozzleSpec("N1",  100, 100, 210, 0,   30, "Handhole with sight glass"),
            "N2":  NozzleSpec("N2",  40,  230, 210, 65,  0,  "Free"),
            "N4":  NozzleSpec("N4",  80,  90,  210, 120, 20, "Light glass"),
            "N6":  NozzleSpec("N6",  80,  90,  210, 180, 20, "Free"),
            "N8":  NozzleSpec("N8",  50,  230, 210, 240, 0,  "Free"),
            "N10": NozzleSpec("N10", 40,  230, 210, 295, 0,  "Free"),
        },
        jacket_nozzles={
            "N11": JacketNozzleSpec("N11", 40, 90),
            "N15": JacketNozzleSpec("N15", 40, 208),
        },
        mdl_type=40, h_drive=1040,
    ),
    "OPX_AE_160": ReactorSpec(
        model_id="OPX_AE_160",
        display_name="OPX AE 160 OptiMix",
        nominal_capacity_l=160,
        total_capacity_l=210,
        jacket_capacity_l=55,
        heating_area_m2=1.25,
        approx_weight_dan=640,
        d1=600, h1=700, d2=700, d4=300, h2=910, h3=70, h4=70, h5=200, f=63,
        support_legs_qty=4, h6_min=500, lug_a=100, lug_b=140, h7_min=370, h8_min=590,
        d7=None, h11_min=None, h12_min=None,
        dn_m=50, dn_l=80,
        nozzles={
            "N1":  NozzleSpec("N1",  100, 100, 240, 0,   30, "Handhole with sight glass"),
            "N2":  NozzleSpec("N2",  50,  250, 240, 65,  0,  "Free"),
            "N4":  NozzleSpec("N4",  80,  90,  240, 120, 12, "Light glass"),
            "N6":  NozzleSpec("N6",  80,  250, 240, 180, 0,  "Free"),
            "N8":  NozzleSpec("N8",  80,  250, 240, 240, 0,  "Free"),
            "N10": NozzleSpec("N10", 50,  250, 240, 295, 0,  "Free"),
        },
        jacket_nozzles={
            "N11": JacketNozzleSpec("N11", 40, 90),
            "N15": JacketNozzleSpec("N15", 40, 208),
        },
        mdl_type=40, h_drive=1040,
    ),
    "OPX_AE_250": ReactorSpec(
        model_id="OPX_AE_250",
        display_name="OPX AE 250 OptiMix",
        nominal_capacity_l=250,
        total_capacity_l=327,
        jacket_capacity_l=77,
        heating_area_m2=1.7,
        approx_weight_dan=850,
        d1=700, h1=800, d2=800, d4=380, h2=1030, h3=80, h4=70, h5=220, f=63,
        support_legs_qty=4, h6_min=500, lug_a=100, lug_b=140, h7_min=380, h8_min=600,
        d7=1170, h11_min=290, h12_min=510,
        dn_m=80, dn_l=80,
        nozzles={
            "N1":  NozzleSpec("N1",  150, 100, 280, 0,   30, "Handhole with sight glass"),
            "N2":  NozzleSpec("N2",  50,  270, 280, 65,  0,  "Free"),
            "N4":  NozzleSpec("N4",  80,  90,  280, 120, 12, "Light glass"),
            "N6":  NozzleSpec("N6",  80,  270, 280, 180, 0,  "Free"),
            "N8":  NozzleSpec("N8",  80,  270, 280, 240, 0,  "Free"),
            "N10": NozzleSpec("N10", 50,  270, 280, 295, 0,  "Free"),
        },
        jacket_nozzles={
            "N11": JacketNozzleSpec("N11", 40, 90),
            "N15": JacketNozzleSpec("N15", 40, 208),
            "N16": JacketNozzleSpec("N16", 40, 208),
        },
        mdl_type=50, h_drive=1115,
    ),
    "OPX_AE_400": ReactorSpec(
        model_id="OPX_AE_400",
        display_name="OPX AE 400 OptiMix",
        nominal_capacity_l=400,
        total_capacity_l=533,
        jacket_capacity_l=120,
        heating_area_m2=2.5,
        approx_weight_dan=1040,
        d1=800, h1=1000, d2=900, d4=420, h2=1260, h3=80, h4=80, h5=250, f=88,
        support_legs_qty=4, h6_min=500, lug_a=100, lug_b=140, h7_min=380, h8_min=630,
        d7=1270, h11_min=290, h12_min=540,
        dn_m=80, dn_l=100,
        nozzles={
            "N1":  NozzleSpec("N1",  200, 115, 300, 0,   30, "Handhole with sight glass"),
            "N2":  NozzleSpec("N2",  80,  300, 310, 65,  0,  "Free"),
            "N4":  NozzleSpec("N4",  80,  90,  310, 120, 12, "Light glass"),
            "N6":  NozzleSpec("N6",  100, 300, 310, 180, 0,  "Free"),
            "N8":  NozzleSpec("N8",  80,  300, 310, 240, 0,  "Free"),
            "N10": NozzleSpec("N10", 80,  300, 310, 295, 0,  "Free"),
        },
        jacket_nozzles={
            "N11": JacketNozzleSpec("N11", 40, 90),
            "N15": JacketNozzleSpec("N15", 40, 208),
            "N16": JacketNozzleSpec("N16", 40, 208),
        },
        mdl_type=50, h_drive=1115,
    ),
    "OPX_AE_630": ReactorSpec(
        model_id="OPX_AE_630",
        display_name="OPX AE 630 OptiMix",
        nominal_capacity_l=630,
        total_capacity_l=847,
        jacket_capacity_l=152,
        heating_area_m2=3.1,
        approx_weight_dan=1500,
        d1=1000, h1=1000, d2=1100, d4=550, h2=1310, h3=90, h4=75, h5=300, f=88,
        support_legs_qty=4, h6_min=500, lug_a=160, lug_b=160, h7_min=405, h8_min=680,
        d7=1470, h11_min=320, h12_min=595,
        dn_m=125, dn_l=100,
        nozzles={
            "N1":  NozzleSpec("N1",  250, 115, 370, 0,   30, "Handhole with sight glass"),
            "N2":  NozzleSpec("N2",  100, 350, 380, 65,  0,  "Free"),
            "N4":  NozzleSpec("N4",  100, 90,  380, 120, 14, "Light glass"),
            "N6":  NozzleSpec("N6",  150, 350, 380, 180, 0,  "Free"),
            "N8":  NozzleSpec("N8",  100, 350, 380, 240, 0,  "Free"),
            "N10": NozzleSpec("N10", 100, 350, 380, 295, 0,  "Free"),
        },
        jacket_nozzles={
            "N11": JacketNozzleSpec("N11", 50, 90),
            "N15": JacketNozzleSpec("N15", 40, 208),
            "N16": JacketNozzleSpec("N16", 50, 208),
        },
        mdl_type=60, h_drive=1505,
    ),
}


def spec_to_dict(spec: ReactorSpec) -> dict:
    """Serialize a ReactorSpec for JSON / UI consumption."""
    return {
        "model_id": spec.model_id,
        "display_name": spec.display_name,
        "nominal_capacity_l": spec.nominal_capacity_l,
        "total_capacity_l": spec.total_capacity_l,
        "jacket_capacity_l": spec.jacket_capacity_l,
        "heating_area_m2": spec.heating_area_m2,
        "approx_weight_dan": spec.approx_weight_dan,
        "design_ratings": DESIGN_RATINGS,
        "dimensions_mm": {
            "d1": spec.d1, "h1": spec.h1, "d2": spec.d2, "d4": spec.d4,
            "h2": spec.h2, "h3": spec.h3, "h4": spec.h4, "h5": spec.h5,
            "f": spec.f, "h6_min": spec.h6_min,
            "lug_A": spec.lug_a, "lug_B": spec.lug_b,
            "h7_min": spec.h7_min, "h8_min": spec.h8_min,
            "d7": spec.d7, "h11_min": spec.h11_min, "h12_min": spec.h12_min,
            "dn_M": spec.dn_m, "dn_L": spec.dn_l,
            "mdl_type": spec.mdl_type, "h_drive": spec.h_drive,
        },
        "nozzles": {
            k: {
                "dn": v.dn, "h13": v.h13, "R": v.radius_r,
                "alpha_deg": v.alpha_deg, "beta_deg": v.beta_deg,
                "allocation": v.allocation,
            }
            for k, v in spec.nozzles.items()
        },
        "jacket_nozzles": {
            k: {"dn": v.dn, "alpha_deg": v.alpha_deg}
            for k, v in spec.jacket_nozzles.items()
        },
    }
