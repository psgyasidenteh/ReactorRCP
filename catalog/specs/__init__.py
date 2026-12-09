"""
Unified specification catalog across all De Dietrich OptiMix reactor series:
  1. OPX AE 63 - 630 OptiMix (Clamped body + full jacket)
  2. OPX CE 630 / OPX BE 1000 - 4000 OptiMix (Monobloc + half-coil)
  3. OPX BE 6300 - 40000 OptiMix (Large monobloc + half-coil)
"""

from typing import Dict, List, Union

from catalog.specs.opx_ae_optimix import OPX_AE_CATALOG, ReactorSpec, spec_to_dict as ae_spec_to_dict
from catalog.specs.opx_be_ce_optimix import (
    OPX_BE_CE_CATALOG,
    OPX_BE_LARGE_CATALOG,
    OPX_CE_BE_MID_CATALOG,
    MonoblocReactorSpec,
    monobloc_spec_to_dict,
)

AnyReactorSpec = Union[ReactorSpec, MonoblocReactorSpec]

SERIES_INFO: List[dict] = [
    {
        "series_id": "OPX_AE",
        "series_name": "OPX AE 63–630",
        "subtitle": "Clamped Cover · Full Jacket · Support Legs",
        "model_ids": list(OPX_AE_CATALOG.keys()),
    },
    {
        "series_id": "OPX_CE_BE_MID",
        "series_name": "OPX CE 630 / BE 1000–4000",
        "subtitle": "Welded Monobloc · Half-Coil · Support Ring",
        "model_ids": list(OPX_CE_BE_MID_CATALOG.keys()),
    },
    {
        "series_id": "OPX_BE_LARGE",
        "series_name": "OPX BE 6300–40000",
        "subtitle": "Large Monobloc · Double-Tier Baffles · Half-Coil",
        "model_ids": list(OPX_BE_LARGE_CATALOG.keys()),
    },
]

ALL_REACTORS_CATALOG: Dict[str, AnyReactorSpec] = {
    **OPX_AE_CATALOG,
    **OPX_BE_CE_CATALOG,
}


def any_spec_to_dict(spec: AnyReactorSpec) -> dict:
    if isinstance(spec, ReactorSpec):
        d = ae_spec_to_dict(spec)
        d["series_id"] = "OPX_AE"
        d["series_name"] = "OPX AE 63–630"
        d["construction"] = "AE_CLAMPED_JACKET"
        return d
    return monobloc_spec_to_dict(spec)
