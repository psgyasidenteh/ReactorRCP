"""
Engineering specification data extracted from De Dietrich datasheets:
  1. OPX CE 630, OPX BE 1000 - 4000 OptiMix (Pages 18-19)
  2. OPX BE 6300 - 40000 OptiMix (Pages 20-21)

All linear dimensions are in millimeters (mm), angles in degrees, volumes in Litres.
"""

from dataclasses import dataclass
from typing import Dict, Optional

from catalog.specs.opx_ae_optimix import DESIGN_RATINGS, DIN_FLANGES, JacketNozzleSpec, NozzleSpec

# Extend DIN EN 1092-1 PN10/PN16 / DIN 28136 flange table for large BE nozzles & manholes
EXTENDED_DIN_FLANGES: Dict[int, Dict[str, float]] = {
    **DIN_FLANGES,
    300: {"pipe_od": 323.9, "flange_od": 445.0, "flange_t": 28.0, "bcd": 400.0, "bolts": 12, "hole_d": 22.0, "bolt_m": 20},
    400: {"pipe_od": 406.4, "flange_od": 565.0, "flange_t": 32.0, "bcd": 515.0, "bolts": 16, "hole_d": 26.0, "bolt_m": 24},
    500: {"pipe_od": 508.0, "flange_od": 670.0, "flange_t": 34.0, "bcd": 620.0, "bolts": 20, "hole_d": 26.0, "bolt_m": 24},
    600: {"pipe_od": 610.0, "flange_od": 780.0, "flange_t": 36.0, "bcd": 725.0, "bolts": 20, "hole_d": 30.0, "bolt_m": 27},
}


@dataclass(frozen=True)
class ManwaySpec:
    shape: str  # "circular" | "oval_350x450" | "ce_cover_dn200"
    dn: int
    h13: float
    radius_r: float
    alpha_deg: float
    beta_deg: float
    oval_w: Optional[float] = None
    oval_l: Optional[float] = None
    allocation: str = "Manhole with sight glass"


@dataclass(frozen=True)
class MonoblocReactorSpec:
    model_id: str
    display_name: str
    series_id: str
    series_name: str
    construction: str  # "CE_COVER_MONOBLOC" | "BE_MONOBLOC"

    nominal_capacity_l: int
    total_capacity_l: int
    half_coil_capacity_l: int
    heating_area_m2: float
    approx_weight_dan: int

    # Main dimensions (mm)
    d1: float            # Inner vessel diameter
    d2: float            # Outer diameter over half-coil
    d5: float            # Impeller diameter (datasheet label d5)
    h1: float            # Bottom head crown to upper head crown
    h1_prime: Optional[float]  # Bottom head crown to 500 mm cover parting (OPX CE 630 only)
    h2: float            # Upper head crown (or h1' on CE 630) to M mounting flange face
    h3: float            # Bottom head crown down to bottom outlet L face
    hR: float            # Upper head crown height above Datum Line
    f: float             # OptiMix integral wall baffle width
    baffle_tiers: int    # 1 for CE 630 / BE 1000-4000; 2 for BE 6300-40000

    # Support ring system (no floor legs; mounted via support ring d7)
    d7: float            # Support ring outer diameter
    h5_min: float        # Support ring bottom face up to N1 flange lip
    h6_min: float        # Datum Line down to support ring bottom face

    # Central nozzles
    dn_m: int
    dn_l: int

    # Manway / N1 and upper head nozzles
    manway_n1: ManwaySpec
    nozzles: Dict[str, NozzleSpec]
    half_coil_nozzles: Dict[str, JacketNozzleSpec]

    # Drive
    mdl_type: int
    h_drive: float


OPX_CE_BE_MID_CATALOG: Dict[str, MonoblocReactorSpec] = {
    "OPX_CE_630": MonoblocReactorSpec(
        model_id="OPX_CE_630",
        display_name="OPX CE 630 OptiMix",
        series_id="OPX_CE_BE_MID",
        series_name="OPX CE 630 / BE 1000–4000",
        construction="CE_COVER_MONOBLOC",
        nominal_capacity_l=630,
        total_capacity_l=847,
        half_coil_capacity_l=33,
        heating_area_m2=3.0,
        approx_weight_dan=2000,
        d1=1000, d2=1100, d5=450,
        h1=1300, h1_prime=1455, h2=100, h3=75, hR=165, f=88,
        baffle_tiers=1,
        d7=1470, h5_min=325, h6_min=120,
        dn_m=125, dn_l=100,
        manway_n1=ManwaySpec(
            shape="ce_cover_dn200", dn=200, h13=135, radius_r=275,
            alpha_deg=0.0, beta_deg=22.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N3": NozzleSpec("N3", 100, 215, 400, 95.0,  0.0, "Free"),
            "N5": NozzleSpec("N5", 100, 215, 380, 135.0, 0.0, "Light glass"),
            "N6": NozzleSpec("N6", 150, 215, 380, 180.0, 0.0, "Free"),
            "N7": NozzleSpec("N7", 100, 215, 380, 225.0, 0.0, "Free"),
            "N9": NozzleSpec("N9", 100, 215, 400, 265.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 40, 180.0),
            "N11": JacketNozzleSpec("N11", 40, 225.0),
            "N13": JacketNozzleSpec("N13", 40, 225.0),
            "N14": JacketNozzleSpec("N14", 40, 225.0),
        },
        mdl_type=60, h_drive=1505,
    ),
    "OPX_BE_1000": MonoblocReactorSpec(
        model_id="OPX_BE_1000",
        display_name="OPX BE 1000 OptiMix",
        series_id="OPX_CE_BE_MID",
        series_name="OPX CE 630 / BE 1000–4000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=1000,
        total_capacity_l=1458,
        half_coil_capacity_l=45,
        heating_area_m2=4.1,
        approx_weight_dan=2400,
        d1=1200, d2=1300, d5=660,
        h1=1550, h1_prime=None, h2=100, h3=70, hR=225, f=131,
        baffle_tiers=1,
        d7=1670, h5_min=300, h6_min=110,
        dn_m=200, dn_l=100,
        manway_n1=ManwaySpec(
            shape="oval_350x450", dn=400, h13=150, radius_r=450,
            alpha_deg=0.0, beta_deg=30.0, oval_w=350, oval_l=450,
            allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  100, 280, 500, 67.5,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  100, 280, 500, 95.0,  0.0, "Free"),
            "N5":  NozzleSpec("N5",  200, 310, 450, 137.5, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  100, 280, 500, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  200, 310, 450, 222.5, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  100, 280, 500, 265.0, 0.0, "Free"),
            "N10": NozzleSpec("N10", 100, 280, 500, 292.5, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 40, 180.0),
            "N11": JacketNozzleSpec("N11", 40, 225.0),
            "N13": JacketNozzleSpec("N13", 40, 225.0),
            "N14": JacketNozzleSpec("N14", 40, 225.0),
        },
        mdl_type=80, h_drive=1940,
    ),
    "OPX_BE_1600": MonoblocReactorSpec(
        model_id="OPX_BE_1600",
        display_name="OPX BE 1600 OptiMix",
        series_id="OPX_CE_BE_MID",
        series_name="OPX CE 630 / BE 1000–4000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=1600,
        total_capacity_l=2310,
        half_coil_capacity_l=65,
        heating_area_m2=5.9,
        approx_weight_dan=3200,
        d1=1400, d2=1500, d5=660,
        h1=1800, h1_prime=None, h2=95, h3=70, hR=255, f=131,
        baffle_tiers=1,
        d7=1890, h5_min=305, h6_min=110,
        dn_m=200, dn_l=100,
        manway_n1=ManwaySpec(
            shape="oval_350x450", dn=400, h13=125, radius_r=500,
            alpha_deg=0.0, beta_deg=25.0, oval_w=350, oval_l=450,
            allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  100, 280, 575, 60.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  100, 280, 575, 95.0,  0.0, "Free"),
            "N5":  NozzleSpec("N5",  200, 305, 550, 135.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  100, 280, 575, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  200, 305, 550, 225.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  100, 280, 575, 265.0, 0.0, "Free"),
            "N10": NozzleSpec("N10", 100, 280, 575, 300.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 40, 180.0),
            "N11": JacketNozzleSpec("N11", 40, 225.0),
            "N13": JacketNozzleSpec("N13", 40, 225.0),
            "N14": JacketNozzleSpec("N14", 40, 225.0),
        },
        mdl_type=80, h_drive=1940,
    ),
    "OPX_BE_2500": MonoblocReactorSpec(
        model_id="OPX_BE_2500",
        display_name="OPX BE 2500 OptiMix",
        series_id="OPX_CE_BE_MID",
        series_name="OPX CE 630 / BE 1000–4000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=2500,
        total_capacity_l=3463,
        half_coil_capacity_l=157,
        heating_area_m2=8.0,
        approx_weight_dan=4200,
        d1=1600, d2=1700, d5=750,
        h1=2060, h1_prime=None, h2=95, h3=70, hR=295, f=148,
        baffle_tiers=1,
        d7=2090, h5_min=335, h6_min=120,
        dn_m=200, dn_l=100,
        manway_n1=ManwaySpec(
            shape="circular", dn=500, h13=150, radius_r=570,
            alpha_deg=0.0, beta_deg=25.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  100, 305, 675, 65.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  100, 305, 675, 95.0,  0.0, "Free"),
            "N5":  NozzleSpec("N5",  200, 345, 625, 135.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  100, 305, 675, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  200, 345, 625, 225.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  100, 305, 675, 265.0, 0.0, "Free"),
            "N10": NozzleSpec("N10", 100, 305, 675, 295.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 50, 180.0),
            "N11": JacketNozzleSpec("N11", 50, 225.0),
            "N13": JacketNozzleSpec("N13", 50, 225.0),
            "N14": JacketNozzleSpec("N14", 50, 225.0),
        },
        mdl_type=80, h_drive=1940,
    ),
    "OPX_BE_4000": MonoblocReactorSpec(
        model_id="OPX_BE_4000",
        display_name="OPX BE 4000 OptiMix",
        series_id="OPX_CE_BE_MID",
        series_name="OPX CE 630 / BE 1000–4000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=4000,
        total_capacity_l=5381,
        half_coil_capacity_l=228,
        heating_area_m2=11.6,
        approx_weight_dan=6200,
        d1=1800, d2=1900, d5=750,
        h1=2500, h1_prime=None, h2=125, h3=70, hR=330, f=148,
        baffle_tiers=1,
        d7=2290, h5_min=375, h6_min=135,
        dn_m=200, dn_l=100,
        manway_n1=ManwaySpec(
            shape="circular", dn=500, h13=150, radius_r=630,
            alpha_deg=0.0, beta_deg=25.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  150, 330, 725, 65.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  150, 330, 725, 95.0,  0.0, "Free"),
            "N5":  NozzleSpec("N5",  250, 355, 675, 135.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  150, 330, 725, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  250, 355, 675, 225.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  150, 330, 725, 265.0, 0.0, "Free"),
            "N10": NozzleSpec("N10", 150, 330, 725, 295.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 50, 180.0),
            "N11": JacketNozzleSpec("N11", 50, 225.0),
            "N13": JacketNozzleSpec("N13", 50, 225.0),
            "N14": JacketNozzleSpec("N14", 50, 225.0),
        },
        mdl_type=100, h_drive=2155,
    ),
}


OPX_BE_LARGE_CATALOG: Dict[str, MonoblocReactorSpec] = {
    "OPX_BE_6300": MonoblocReactorSpec(
        model_id="OPX_BE_6300",
        display_name="OPX BE 6300 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=6300,
        total_capacity_l=8204,
        half_coil_capacity_l=311,
        heating_area_m2=15.9,
        approx_weight_dan=7700,
        d1=2000, d2=2100, d5=850,
        h1=3050, h1_prime=None, h2=125, h3=85, hR=365, f=180,
        baffle_tiers=2,
        d7=2510, h5_min=405, h6_min=140,
        dn_m=200, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=500, h13=150, radius_r=700,
            alpha_deg=0.0, beta_deg=25.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  150, 365, 800, 60.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  150, 365, 800, 95.0,  0.0, "Free"),
            "N5":  NozzleSpec("N5",  250, 390, 750, 135.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  150, 365, 800, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  250, 390, 750, 225.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  150, 365, 800, 265.0, 0.0, "Free"),
            "N10": NozzleSpec("N10", 150, 365, 800, 300.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 50, 180.0),
            "N11": JacketNozzleSpec("N11", 50, 225.0),
            "N13": JacketNozzleSpec("N13", 50, 225.0),
            "N14": JacketNozzleSpec("N14", 50, 225.0),
        },
        mdl_type=100, h_drive=2200,
    ),
    "OPX_BE_8000": MonoblocReactorSpec(
        model_id="OPX_BE_8000",
        display_name="OPX BE 8000 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=8000,
        total_capacity_l=9353,
        half_coil_capacity_l=322,
        heating_area_m2=16.4,
        approx_weight_dan=8600,
        d1=2200, d2=2300, d5=850,
        h1=3000, h1_prime=None, h2=130, h3=85, hR=520, f=180,
        baffle_tiers=2,
        d7=2710, h5_min=475, h6_min=145,
        dn_m=200, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=800,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  150, 480, 840, 50.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  150, 480, 840, 77.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  150, 480, 840, 110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  300, 530, 800, 145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  150, 480, 840, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  300, 530, 800, 215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  150, 480, 840, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  150, 480, 840, 282.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 150, 480, 840, 310.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 50, 180.0),
            "N11": JacketNozzleSpec("N11", 50, 225.0),
            "N13": JacketNozzleSpec("N13", 50, 225.0),
            "N14": JacketNozzleSpec("N14", 50, 225.0),
        },
        mdl_type=100, h_drive=2200,
    ),
    "OPX_BE_10000": MonoblocReactorSpec(
        model_id="OPX_BE_10000",
        display_name="OPX BE 10000 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=10000,
        total_capacity_l=11749,
        half_coil_capacity_l=363,
        heating_area_m2=18.6,
        approx_weight_dan=11600,
        d1=2400, d2=2500, d5=1050,
        h1=3180, h1_prime=None, h2=135, h3=85, hR=570, f=185,
        baffle_tiers=2,
        d7=2910, h5_min=500, h6_min=145,
        dn_m=250, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=850,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  200, 480, 925, 50.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  200, 480, 925, 77.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  250, 555, 900, 110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  300, 555, 900, 145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  200, 480, 925, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  300, 555, 900, 215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  200, 480, 925, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  250, 555, 900, 282.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 200, 480, 925, 310.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 50, 180.0),
            "N11": JacketNozzleSpec("N11", 50, 225.0),
            "N13": JacketNozzleSpec("N13", 50, 225.0),
            "N14": JacketNozzleSpec("N14", 50, 225.0),
        },
        mdl_type=125, h_drive=2500,
    ),
    "OPX_BE_12500": MonoblocReactorSpec(
        model_id="OPX_BE_12500",
        display_name="OPX BE 12500 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=12500,
        total_capacity_l=14340,
        half_coil_capacity_l=455,
        heating_area_m2=23.3,
        approx_weight_dan=13100,
        d1=2400, d2=2500, d5=1050,
        h1=3780, h1_prime=None, h2=130, h3=85, hR=570, f=185,
        baffle_tiers=2,
        d7=2910, h5_min=500, h6_min=145,
        dn_m=250, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=850,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  200, 480, 925, 50.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  200, 480, 925, 77.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  250, 555, 900, 110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  300, 555, 900, 145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  200, 480, 925, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  300, 555, 900, 215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  200, 480, 925, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  250, 555, 900, 282.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 200, 480, 925, 310.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 50, 180.0),
            "N11": JacketNozzleSpec("N11", 50, 225.0),
            "N13": JacketNozzleSpec("N13", 50, 225.0),
            "N14": JacketNozzleSpec("N14", 50, 225.0),
        },
        mdl_type=125, h_drive=2500,
    ),
    "OPX_BE_16000": MonoblocReactorSpec(
        model_id="OPX_BE_16000",
        display_name="OPX BE 16000 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=16000,
        total_capacity_l=18169,
        half_coil_capacity_l=763,
        heating_area_m2=26.8,
        approx_weight_dan=16100,
        d1=2600, d2=2700, d5=1050,
        h1=4080, h1_prime=None, h2=130, h3=80, hR=620, f=185,
        baffle_tiers=2,
        d7=3120, h5_min=575, h6_min=165,
        dn_m=250, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=900,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  200, 555, 1025, 55.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  200, 555, 1025, 82.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  250, 600, 950,  110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  300, 600, 950,  145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  200, 555, 1025, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  300, 600, 950,  215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  200, 555, 1025, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  250, 600, 950,  277.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 200, 555, 1025, 305.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 80, 180.0),
            "N11": JacketNozzleSpec("N11", 80, 225.0),
            "N13": JacketNozzleSpec("N13", 80, 225.0),
            "N14": JacketNozzleSpec("N14", 80, 225.0),
        },
        mdl_type=125, h_drive=2500,
    ),
    "OPX_BE_20000": MonoblocReactorSpec(
        model_id="OPX_BE_20000",
        display_name="OPX BE 20000 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=20000,
        total_capacity_l=22649,
        half_coil_capacity_l=922,
        heating_area_m2=32.4,
        approx_weight_dan=18900,
        d1=2800, d2=2900, d5=1200,
        h1=4385, h1_prime=None, h2=135, h3=80, hR=670, f=210,
        baffle_tiers=2,
        d7=3350, h5_min=535, h6_min=175,
        dn_m=300, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=1000,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  200, 595, 1100, 50.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  200, 595, 1100, 77.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  300, 665, 1000, 110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  400, 665, 1000, 145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  200, 595, 1100, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  400, 665, 1000, 215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  200, 595, 1100, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  300, 665, 1000, 282.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 200, 595, 1100, 310.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 80, 180.0),
            "N11": JacketNozzleSpec("N11", 80, 225.0),
            "N13": JacketNozzleSpec("N13", 80, 225.0),
            "N14": JacketNozzleSpec("N14", 80, 225.0),
        },
        mdl_type=140, h_drive=2680,
    ),
    "OPX_BE_25000": MonoblocReactorSpec(
        model_id="OPX_BE_25000",
        display_name="OPX BE 25000 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=25000,
        total_capacity_l=28309,
        half_coil_capacity_l=942,
        heating_area_m2=33.1,
        approx_weight_dan=22000,
        d1=3000, d2=3100, d5=1200,
        h1=4755, h1_prime=None, h2=135, h3=80, hR=720, f=210,
        baffle_tiers=2,
        d7=3550, h5_min=560, h6_min=180,
        dn_m=300, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=1100,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  200, 630, 1175, 50.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  200, 630, 1175, 77.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  300, 690, 1075, 110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  400, 690, 1075, 145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  200, 630, 1175, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  400, 690, 1075, 215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  200, 630, 1175, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  300, 690, 1075, 282.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 200, 630, 1175, 310.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 80, 180.0),
            "N11": JacketNozzleSpec("N11", 80, 225.0),
            "N13": JacketNozzleSpec("N13", 80, 225.0),
            "N14": JacketNozzleSpec("N14", 80, 225.0),
        },
        mdl_type=140, h_drive=2680,
    ),
    "OPX_BE_32000": MonoblocReactorSpec(
        model_id="OPX_BE_32000",
        display_name="OPX BE 32000 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=32000,
        total_capacity_l=36690,
        half_coil_capacity_l=1100,
        heating_area_m2=38.6,
        approx_weight_dan=30100,
        d1=3400, d2=3550, d5=1372,
        h1=4875, h1_prime=None, h2=135, h3=70, hR=835, f=265,
        baffle_tiers=2,
        d7=4000, h5_min=715, h6_min=205,
        dn_m=300, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=1250,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  200, 745, 1300, 50.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  200, 745, 1300, 77.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  400, 805, 1200, 110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  400, 805, 1200, 145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  200, 745, 1300, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  400, 805, 1200, 215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  200, 745, 1300, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  400, 805, 1200, 282.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 200, 745, 1300, 310.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 80, 180.0),
            "N11": JacketNozzleSpec("N11", 80, 225.0),
            "N13": JacketNozzleSpec("N13", 80, 225.0),
            "N14": JacketNozzleSpec("N14", 80, 225.0),
        },
        mdl_type=160, h_drive=3100,
    ),
    "OPX_BE_40000": MonoblocReactorSpec(
        model_id="OPX_BE_40000",
        display_name="OPX BE 40000 OptiMix",
        series_id="OPX_BE_LARGE",
        series_name="OPX BE 6300–40000",
        construction="BE_MONOBLOC",
        nominal_capacity_l=40000,
        total_capacity_l=44700,
        half_coil_capacity_l=1522,
        heating_area_m2=53.4,
        approx_weight_dan=34500,
        d1=3400, d2=3550, d5=1372,
        h1=5795, h1_prime=None, h2=135, h3=80, hR=835, f=265,
        baffle_tiers=2,
        d7=4000, h5_min=725, h6_min=215,
        dn_m=300, dn_l=150,
        manway_n1=ManwaySpec(
            shape="circular", dn=600, h13=150, radius_r=1250,
            alpha_deg=0.0, beta_deg=30.0, allocation="Manhole with sight glass",
        ),
        nozzles={
            "N2":  NozzleSpec("N2",  200, 745, 1300, 50.0,  0.0, "Free"),
            "N3":  NozzleSpec("N3",  200, 745, 1300, 77.5,  0.0, "Free"),
            "N4":  NozzleSpec("N4",  400, 805, 1200, 110.0, 0.0, "Free"),
            "N5":  NozzleSpec("N5",  400, 805, 1200, 145.0, 0.0, "Free"),
            "N6":  NozzleSpec("N6",  200, 745, 1300, 180.0, 0.0, "Light glass"),
            "N7":  NozzleSpec("N7",  400, 805, 1200, 215.0, 0.0, "Free"),
            "N8":  NozzleSpec("N8",  200, 745, 1300, 250.0, 0.0, "Free"),
            "N9":  NozzleSpec("N9",  400, 805, 1200, 282.5, 0.0, "Free"),
            "N10": NozzleSpec("N10", 200, 745, 1300, 310.0, 0.0, "Free"),
        },
        half_coil_nozzles={
            "N12": JacketNozzleSpec("N12", 80, 180.0),
            "N11": JacketNozzleSpec("N11", 80, 225.0),
            "N13": JacketNozzleSpec("N13", 80, 225.0),
            "N14": JacketNozzleSpec("N14", 80, 225.0),
        },
        mdl_type=160, h_drive=3100,
    ),
}

OPX_BE_CE_CATALOG: Dict[str, MonoblocReactorSpec] = {
    **OPX_CE_BE_MID_CATALOG,
    **OPX_BE_LARGE_CATALOG,
}


def compute_valve_clearance_z_l_face(spec: MonoblocReactorSpec) -> float:
    """
    Choose the floor elevation (mm above Z=0) of the bottom outlet L mating flange
    so the flush-bottom valve actuator & N12 drain nozzle clear Z=0 cleanly.
    """
    # Bottom flush valve actuator extends ~260 mm (DN100) to ~340 mm (DN150) below L face.
    return 420.0 if spec.dn_l <= 100 else 500.0


def monobloc_spec_to_dict(spec: MonoblocReactorSpec) -> dict:
    """Serialize a MonoblocReactorSpec into the Studio JSON contract."""
    z_l_face = compute_valve_clearance_z_l_face(spec)
    z_bot_crown = z_l_face + spec.h3
    z_top_crown = z_bot_crown + spec.h1
    z_datum = z_top_crown - spec.hR
    z_cover_top = (z_bot_crown + spec.h1_prime) if spec.h1_prime else z_top_crown
    z_drive = z_cover_top + spec.h2

    nozzles_dict = {
        "N1": {
            "dn": spec.manway_n1.dn,
            "shape": spec.manway_n1.shape,
            "oval_w": spec.manway_n1.oval_w,
            "oval_l": spec.manway_n1.oval_l,
            "h13": spec.manway_n1.h13,
            "R": spec.manway_n1.radius_r,
            "alpha_deg": spec.manway_n1.alpha_deg,
            "beta_deg": spec.manway_n1.beta_deg,
            "allocation": spec.manway_n1.allocation,
        }
    }
    for k, v in spec.nozzles.items():
        nozzles_dict[k] = {
            "dn": v.dn,
            "h13": v.h13,
            "R": v.radius_r,
            "alpha_deg": v.alpha_deg,
            "beta_deg": v.beta_deg,
            "allocation": v.allocation,
        }

    return {
        "model_id": spec.model_id,
        "display_name": spec.display_name,
        "series_id": spec.series_id,
        "series_name": spec.series_name,
        "construction": spec.construction,
        "nominal_capacity_l": spec.nominal_capacity_l,
        "total_capacity_l": spec.total_capacity_l,
        "jacket_capacity_l": spec.half_coil_capacity_l,
        "half_coil_capacity_l": spec.half_coil_capacity_l,
        "heating_area_m2": spec.heating_area_m2,
        "approx_weight_dan": spec.approx_weight_dan,
        "design_ratings": DESIGN_RATINGS,
        "dimensions_mm": {
            "d1": spec.d1,
            "d2": spec.d2,
            "d4": spec.d5,  # Alias for viewer compatibility
            "d5": spec.d5,
            "h1": spec.h1,
            "h1_prime": spec.h1_prime,
            "h2": spec.h2,
            "h3": spec.h3,
            "hR": spec.hR,
            "f": spec.f,
            "baffle_tiers": spec.baffle_tiers,
            "d7": spec.d7,
            "h5_min": spec.h5_min,
            "h6_min": spec.h6_min,
            "dn_M": spec.dn_m,
            "dn_L": spec.dn_l,
            "mdl_type": spec.mdl_type,
            "h_drive": spec.h_drive,
            # Computed Z elevations for UI pins & fluid mesh
            "z_l_face": z_l_face,
            "z_bot_crown": z_bot_crown,
            "z_datum": z_datum,
            "z_top_crown": z_top_crown,
            "z_drive": z_drive,
        },
        "nozzles": nozzles_dict,
        "jacket_nozzles": {
            k: {"dn": v.dn, "alpha_deg": v.alpha_deg}
            for k, v in spec.half_coil_nozzles.items()
        },
    }
