# ReactorRCP — Interactive 3D Reactor Catalog & Chemical Engineering Studio

[![Live 3D Studio](https://img.shields.io/badge/Live%20Website-GitHub%20Pages-2563eb?style=for-the-badge)](https://psgyasidenteh.github.io/ReactorRCP/)

An engineering-grade, parametric **3D CAD catalog** and **interactive Chemical Engineering learning lab** for **De Dietrich OptiMix®** glass-lined reactors—spanning **20 industrial sizes from 63 L to 40,000 L**.

> **Live Web App:** **[https://psgyasidenteh.github.io/ReactorRCP/](https://psgyasidenteh.github.io/ReactorRCP/)**  
> *(Inspect all 20 animated 3D reactors directly in your browser—no installation required.)*

---

## What You Can Do

### 1. Explore & Inspect Real Reactor Hardware in 3D
- Switch across **all 3 De Dietrich OptiMix® series (20 models)**:
  - **OPX AE 63 – 630** (`63, 100, 160, 250, 400, 630 L`) — Clamped top head, forged C-clamps, full heating/cooling jacket, side lugs & tubular support legs.
  - **OPX CE 630 / BE 1000 – 4000** (`630, 1000, 1600, 2500, 4000 L`) — Welded monobloc design with manhole/cover, half-coil / jacket ports & flanged support ring.
  - **OPX BE 6300 – 40000** (`6300, 8000, 10000, 12500, 16000, 20000, 25000, 32000, 40000 L`) — Large monobloc vessels with double-tier OptiMix® wall baffles & multi-stage impellers.
- **Interactive Controls**:
  - **Agitator Speed (`0–240 RPM`)** & **Liquid Fill Level (`0–90%`)** with dynamic vortex surface
  - **Bottom Flush Valve (`L`)** stroke animation (`0–100%` open)
  - **X-Ray Shell** & **Half-Section Cutaway Plane** (slice through the jacket & cobalt-glass shell to inspect internal OptiMix® baffles and impeller blades)
  - **Exploded Assembly** slider & **3D Nozzle Pins** (`M`, `L`, `N1`–`N16`)

### 2. Chemical Engineering Student Workbench
- **Mixing Lab**: Compute live Impeller Reynolds Number ($Re$), flow regime (Laminar / Transitional / Turbulent), shaft power ($P$), power per unit volume ($P/V$), tip speed ($\pi N d_4$), pumping capacity ($Q$), blend time ($\theta_{95}$), and toggle **OptiMix® Baffles ON/OFF** to observe axial turnover vs. swirling vortex in 3D.
- **Thermal & Reaction Lab**: Simulate 45-minute transient batch heating/cooling ($U A \Delta T_{\text{lm}}$) and exothermic reactions ($A \to B$) with live $T(t)$ and conversion $X_A(t)$ plots, 3D fluid temperature coloring, and a **"Trip Agitator (0 RPM)"** safety demo triggering MAWP (`+6 bar`) / $T_{\max}$ (`200 °C`) alarms.
- **P&ID & Nozzle Trainer**: Click nozzles on the 2D P&ID schematic to highlight them in 3D and assign plant duties (Feed, Reflux Condenser, $\text{N}_2$ Inerting, PSV, Thermowell) to `Free` ports.
- **Scale-Up Workbench**: Compare any two reactor sizes under **Constant $P/V$**, **Constant Tip Speed**, or **Constant $Re$** and see how surface-area-to-volume ratio ($A/V$) drops with scale.

### 3. Download Production CAD & 3D Files (`SuperExport/`)
Every model includes pre-built engineering files in [`SuperExport/`](./SuperExport):
- **`.STEP`** — True analytical B-Rep solid multi-body assembly (ready for **Fusion 360**, SolidWorks, Onshape, FreeCAD)
- **`.GLB`** — Animated PBR glTF 2.0 (`Agitator_Spin` + `Bottom_Valve_Cycle` keyframes)
- **`.STL`** — High-resolution mesh (`0.45 mm` tolerance) for 3D printing or visualization
- **`metadata.json`** — Complete dimensions, nozzle angles (`α`, `β`, `R`, `h13`), and BOM parts list

---

## Run Locally (Optional)

```bash
git clone https://github.com/psgyasidenteh/ReactorRCP.git
cd ReactorRCP
pip install -r requirements.txt
python server.py --port 5056
```
Open **[http://127.0.0.1:5056](http://127.0.0.1:5056)** in your browser.

### Regenerate CAD Exports from Python (`build123d` / OpenCASCADE)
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
├── docs/                     # Static GitHub Pages web studio (index.html, che_sim.js, catalog.json, vendor/)
├── SuperExport/              # Pre-built .step, .stl, .glb & metadata.json for all 20 reactor sizes
├── catalog/
│   ├── specs/                # Datasheet dimensions & DIN EN 1092-1 flange tables
│   ├── cad/                  # Parametric build123d B-Rep assembly builders
│   ├── exporter/             # STEP/STL/GLB exporters & GitHub Pages bundle generator
│   └── che_sim.py            # Python mixing, heat-transfer, reaction & scale-up engine
├── server.py                 # Local Flask server
├── requirements.txt
└── .github/workflows/pages.yml
```

## Enabling GitHub Pages (1-Time Setup)
1. Go to **Settings → Pages** in your GitHub repository (`psgyasidenteh/ReactorRCP`).
2. Under **Build and deployment → Source**, choose **GitHub Actions** *(recommended — automatically deploys via [pages.yml](./.github/workflows/pages.yml))* **or** **Deploy from a branch (`main` / `/docs`)**.
3. Once the workflow finishes, visit **[https://psgyasidenteh.github.io/ReactorRCP/](https://psgyasidenteh.github.io/ReactorRCP/)**.
