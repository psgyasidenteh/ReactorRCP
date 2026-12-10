# ReactorRCP — 3D Reactor Catalog Studio

A parametric **3D CAD catalog** and interactive **WebGL Engineering Studio** for glass-lined process reactors across **20 industrial sizes (63 L to 40,000 L)**.

> **Live Web App:** **[https://psgyasidenteh.github.io/ReactorRCP/](https://psgyasidenteh.github.io/ReactorRCP/)**

---

## Features

### 1. Parametric 3D CAD Builders (`catalog/`)
- **All 3 OPX OptiMix® Series (20 Models)**:
  - **OPX AE 63 – 630** (`63, 100, 160, 250, 400, 630 L`): Clamped upper cover head, forged C-clamps, full heating/cooling jacket, side lugs & tubular support legs.
  - **OPX CE 630 / BE 1000 – 4000** (`630, 1000, 1600, 2500, 4000 L`): Welded monobloc design with manhole/cover, half-coil jacket & flanged support ring.
  - **OPX BE 6300 – 40000** (`6300, 8000, 10000, 12500, 16000, 20000, 25000, 32000, 40000 L`): Large monobloc vessels with double-tier OptiMix® wall baffles & multi-stage agitator turbines.
- **High-Fidelity Assemblies**: Welded nozzle necks flush to torispherical/dished heads, pressure gauge dials on mechanical-seal thermosyphon pots, complete flange bolting & gaskets.
- **Multi-Format Exports (`SuperExport/`)**:
  - **`.STEP`**: B-Rep solid assembly (Fusion 360, SolidWorks, Onshape, FreeCAD)
  - **`.GLB`**: Animated PBR glTF 2.0 (`Agitator_Spin` & `Bottom_Valve_Cycle` animations)
  - **`.STL`**: High-resolution triangle mesh
  - **`metadata.json`**: Dimensions, ratings, nozzle schedule (`α`, `β`, `R`, `h13`), and BOM metadata

### 2. Interactive Liquid-Glass 3D Studio (`viewer/` + `server.py`)
- Real-time Three.js WebGL inspection with **Agitator Speed (`0–240 RPM`)**, **Bottom Flush Valve Stroke (`0–100%`)**, and **Dynamic Liquid Vortex Fill (`0–90%`)**
- **X-Ray Shell**, **Half-Section Cutaway Plane**, **Organized Floor-Disassembly Exploded View**, and hover-based **3D Part Markers & Nozzle Callouts**
- Live **Engineering Datasheet** panel (design ratings, principal dimensions, and full nozzle schedule)
- Direct one-click downloads for `.STEP`, `.GLB`, and `.STL`

---

## Quick Start

```bash
git clone https://github.com/psgyasidenteh/ReactorRCP.git
cd ReactorRCP
pip install -r requirements.txt
python server.py
```

Open **[http://127.0.0.1:5055](http://127.0.0.1:5055)** in your browser.

### Regenerate CAD Exports (`build123d`)

```bash
# Export a single model
python -m catalog.exporter.export_all --out SuperExport --models OPX_AE_160

# Export all 20 models
python -m catalog.exporter.export_all --out SuperExport --models ALL
```

---

## Project Structure

```text
ReactorRCP/
├── index.html                # Root 3D Studio entrypoint (GitHub Pages & static servers)
├── catalog.json              # Prebuilt 20-model engineering catalog for static hosting
├── SuperExport/              # Production .step, .stl, .glb & metadata.json for all 20 models
├── catalog/
│   ├── specs/                # Datasheet dimensions & DIN EN 1092-1 flange schedules
│   ├── cad/                  # Parametric build123d B-Rep assembly builders
│   └── exporter/             # STEP / STL / GLB & GitHub Pages bundle exporters
├── viewer/                   # Studio UI source (Liquid-Glass Three.js UI + Google Sans + icons)
├── docs/                     # Synced static GitHub Pages bundle (index.html, catalog.json, assets)
├── .github/workflows/        # Automated GitHub Pages deployment (pages.yml)
├── server.py                 # Local Flask studio server (gzip caching & CAD download API)
└── requirements.txt
```
