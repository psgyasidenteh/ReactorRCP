# ReactorRCP — Parametric 3D Reactor Catalog & ChE Studio

Engineering-grade parametric B-Rep CAD generator, animated glTF 2.0 exporter, and interactive Three.js + Flask Chemical Engineering Studio for **De Dietrich OptiMix®** glass-lined reactors:

- **OPX AE 63 – 630** (`6` sizes: clamped cover, full jacket, support legs & optional support ring)
- **OPX CE 630 / OPX BE 1000 – 4000** (`7` sizes: welded monobloc, half-coil / jacket, support ring)
- **OPX BE 6300 – 40000** (`7` sizes: large welded monobloc, double-tier baffles, half-coil)

## Repository Structure
- `catalog/specs/` — Datasheet parameters (`OPX_AE_CATALOG`, `OPX_BE_CE_CATALOG`, `ALL_REACTORS_CATALOG`) & DIN EN 1092-1 / DIN 28136 flange tables.
- `catalog/cad/` — `build123d` (OpenCASCADE) multi-body B-Rep generators (`opx_ae_pro_builder.py`, `opx_be_ce_pro_builder.py`).
- `catalog/exporter/` — `.step`, `.stl`, and animated PBR `.glb` (`Agitator_Spin`, `Bottom_Valve_Cycle`) exporters.
- `catalog/che_sim.py` — Mixing hydrodynamics, heat-transfer & exothermic batch reaction ODEs, safety limit checks, and scale-up calculations.
- `SuperExport/` — Pre-generated `.step`, `.stl`, `.glb`, and `metadata.json` for all `20` reactor models.
- `server.py` & `viewer/` — Local Flask + Three.js 3D Reactor Studio & ChE Workbench.

## Quick Start
```bash
pip install -r requirements.txt
python server.py --port 5056
```
Then open `http://127.0.0.1:5056/`.

To regenerate `SuperExport/` CAD files:
```bash
python -m catalog.exporter.export_all --out SuperExport --models ALL
```
