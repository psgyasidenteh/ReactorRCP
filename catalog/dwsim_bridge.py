"""
Thread-safe Python bridge to DWSIM's built-in MCP server (`DWSIM.MCPServer.exe`)
for ReactorRCP v2 (Hybrid Live + Static Process Simulation Architecture).

- When DWSIM is installed locally (Windows `AppData\\Local\\DWSIM\\DWSIM.MCPServer.exe`
  or `DWSIM_MCP_EXE` env var), launches and reuses a persistent stdio MCP process
  under a lock so Flask `/api/simulate/*` endpoints and batch generators run real
  DWSIM thermodynamic solvers sequentially and safely.
- Gracefully reports `live_available = False` on static/cloud hosts without DWSIM.
"""

from __future__ import annotations

import atexit
import json
import os
import subprocess
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional


DEFAULT_DWSIM_PATHS = [
    os.environ.get("DWSIM_MCP_EXE", ""),
    os.path.expandvars(r"%LOCALAPPDATA%\DWSIM\DWSIM.MCPServer.exe"),
    r"C:\Program Files\DWSIM\DWSIM.MCPServer.exe",
    r"C:\Program Files\DWSIM9\DWSIM.MCPServer.exe",
]


def find_dwsim_mcp_exe() -> Optional[Path]:
    for candidate in DEFAULT_DWSIM_PATHS:
        if not candidate:
            continue
        p = Path(candidate)
        if p.is_file():
            return p
    return None


class DWSIMBridge:
    """Persistent thread-safe JSON-RPC stdio client for DWSIM.MCPServer.exe."""

    def __init__(self, exe_path: Optional[Path] = None) -> None:
        self.exe_path = exe_path or find_dwsim_mcp_exe()
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen] = None
        self._req_id = 0
        self._server_info: Dict[str, Any] = {}
        atexit.register(self.close)

    @property
    def is_installed(self) -> bool:
        return self.exe_path is not None and self.exe_path.is_file()

    def status(self) -> Dict[str, Any]:
        return {
            "live_available": self.is_installed,
            "running": self._proc is not None and self._proc.poll() is None,
            "exe_path": str(self.exe_path) if self.exe_path else None,
            "engine": (
                f"{self._server_info.get('name', 'dwsim-mcp-server')} "
                f"v{self._server_info.get('version', '1.0.0')}"
                if self.is_installed
                else "Static DWSIM Thermodynamic Envelopes"
            ),
        }

    def _ensure_started(self) -> None:
        if self._proc is not None and self._proc.poll() is None:
            return
        if not self.is_installed:
            raise RuntimeError("DWSIM.MCPServer.exe not found on this host.")
        self._proc = subprocess.Popen(
            [str(self.exe_path)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
            cwd=str(self.exe_path.parent),
        )
        self._req_id = 0
        init_res = self._rpc(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "reactorrcp-bridge", "version": "2.0.0"},
            },
        )
        self._server_info = init_res.get("serverInfo", {})
        self._notify("notifications/initialized")

    def _notify(self, method: str, params: Optional[Dict[str, Any]] = None) -> None:
        assert self._proc and self._proc.stdin
        payload = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            payload["params"] = params
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()

    def _rpc(self, method: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        assert self._proc and self._proc.stdin and self._proc.stdout
        self._req_id += 1
        rid = self._req_id
        payload = {"jsonrpc": "2.0", "id": rid, "method": method, "params": params or {}}
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()
        while True:
            line = self._proc.stdout.readline()
            if not line:
                raise RuntimeError("DWSIM MCP server closed stdout unexpectedly.")
            line = line.strip()
            if not line:
                continue
            msg = json.loads(line)
            if msg.get("id") == rid:
                if "error" in msg:
                    raise RuntimeError(f"DWSIM MCP RPC error: {msg['error']}")
                return msg.get("result", {})

    def call_tool(self, tool_name: str, arguments: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        with self._lock:
            self._ensure_started()
            res = self._rpc("tools/call", {"name": tool_name, "arguments": arguments or {}})
            if res.get("isError"):
                err_txt = res.get("content", [{}])[0].get("text", str(res))
                raise RuntimeError(f"DWSIM tool '{tool_name}' failed: {err_txt}")
            text = res.get("content", [{}])[0].get("text", "{}")
            try:
                return json.loads(text)
            except json.JSONDecodeError:
                return {"raw": text}

    def close(self) -> None:
        with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                try:
                    self._proc.terminate()
                    self._proc.wait(timeout=4)
                except Exception:
                    try:
                        self._proc.kill()
                    except Exception:
                        pass
            self._proc = None

    # ------------------------------------------------------------------
    # High-level engineering simulation runners (Pump & ConversionReactor)
    # ------------------------------------------------------------------

    def simulate_pump(
        self,
        compound: str = "Water",
        property_package: str = "Steam Tables (IAPWS-IF97)",
        temperature_c: float = 25.0,
        suction_pressure_bar_abs: float = 1.01325,
        mass_flow_kg_s: float = 8.0,
        delta_p_bar: float = 3.5,
        efficiency_pct: float = 72.0,
        save_dwxmz: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run a full headless DWSIM centrifugal pump simulation and return solved data."""
        fs_id = self.call_tool("dwsim_flowsheet_create")["flowsheet_id"]
        try:
            self.call_tool("dwsim_thermo_add_compounds", {"flowsheet_id": fs_id, "names": [compound]})
            self.call_tool("dwsim_thermo_set_property_package", {"flowsheet_id": fs_id, "name": property_package})
            self.call_tool(
                "dwsim_stream_add_material",
                {
                    "flowsheet_id": fs_id,
                    "name": "DN1_Suction",
                    "temperature_K": temperature_c + 273.15,
                    "pressure_Pa": suction_pressure_bar_abs * 1e5,
                    "mass_flow_kg_s": mass_flow_kg_s,
                    "composition": {compound: 1.0},
                },
            )
            self.call_tool("dwsim_stream_add_material", {"flowsheet_id": fs_id, "name": "DN2_Discharge"})
            self.call_tool("dwsim_stream_add_energy", {"flowsheet_id": fs_id, "name": "Motor_Drive"})
            self.call_tool("dwsim_unitop_add", {"flowsheet_id": fs_id, "name": "EBARA_TH50_200", "type": "Pump"})
            self.call_tool(
                "dwsim_unitop_connect",
                {
                    "flowsheet_id": fs_id,
                    "unitop": "EBARA_TH50_200",
                    "feed_stream": "DN1_Suction",
                    "product_stream": "DN2_Discharge",
                    "energy_feed": "Motor_Drive",
                },
            )
            self.call_tool(
                "dwsim_unitop_set",
                {
                    "flowsheet_id": fs_id,
                    "name": "EBARA_TH50_200",
                    "properties": {"DeltaP": delta_p_bar * 1e5, "Efficiency": efficiency_pct},
                },
            )
            solve = self.call_tool("dwsim_solve_run", {"flowsheet_id": fs_id, "timeout_s": 30})
            if not solve.get("ok"):
                raise RuntimeError(f"DWSIM pump solve failed: {solve.get('errors')}")

            suct = self.call_tool("dwsim_stream_get_results", {"flowsheet_id": fs_id, "name": "DN1_Suction"})
            disch = self.call_tool("dwsim_stream_get_results", {"flowsheet_id": fs_id, "name": "DN2_Discharge"})
            pump = self.call_tool("dwsim_unitop_get_results", {"flowsheet_id": fs_id, "name": "EBARA_TH50_200"})

            if save_dwxmz:
                Path(save_dwxmz).parent.mkdir(parents=True, exist_ok=True)
                self.call_tool(
                    "dwsim_flowsheet_save",
                    {"flowsheet_id": fs_id, "filepath": str(Path(save_dwxmz).resolve()), "compressed": True},
                )

            props = pump.get("properties", {})
            def _num(key: str, default: float = 0.0) -> float:
                try:
                    return float(props.get(key, {}).get("value", default))
                except (TypeError, ValueError):
                    return default

            mix_in = next((ph for ph in suct.get("phases", []) if ph.get("name") == "Mixture"), {})
            liq_in = next((ph for ph in suct.get("phases", []) if ph.get("name") == "OverallLiquid"), mix_in)
            mix_out = next((ph for ph in disch.get("phases", []) if ph.get("name") == "Mixture"), {})
            liq_out = next((ph for ph in disch.get("phases", []) if ph.get("name") == "OverallLiquid"), mix_out)
            density = float(liq_in.get("density_kg_m3") or mix_in.get("density_kg_m3") or 997.0)
            density_out = float(liq_out.get("density_kg_m3") or mix_out.get("density_kg_m3") or density)
            vol_flow_m3_h = (mass_flow_kg_s / density) * 3600.0 if density > 0 else 0.0
            power_kw = _num("Power Required")
            head_m = _num("Head")
            npsha_m = _num("Available NPSH")
            delta_t_c = _num("Temperature Difference")
            out_p_bar = float(disch.get("pressure_Pa", 0.0)) / 1e5
            # Derive effective vapor pressure from NPSHa = (P1 - Pv)/(rho*g)
            g = 9.80665
            pv_pa = max(0.0, suction_pressure_bar_abs * 1e5 - npsha_m * density * g)
            vap_frac_in = float(next((ph.get("fraction", 0.0) for ph in suct.get("phases", []) if ph.get("name") == "Vapor"), 0.0))

            return {
                "engine": "DWSIM Live Solver",
                "compound": compound,
                "property_package": property_package,
                "suction_T_C": round(float(suct.get("temperature_K", 298.15)) - 273.15, 3),
                "suction_P_bar_abs": round(suction_pressure_bar_abs, 4),
                "discharge_T_C": round(float(disch.get("temperature_K", 298.15)) - 273.15, 3),
                "discharge_P_bar_abs": round(out_p_bar, 4),
                "delta_T_C": round(delta_t_c, 4),
                "density_kg_m3": round(density, 2),
                "discharge_density_kg_m3": round(density_out, 2),
                "vapor_pressure_kPa": round(pv_pa / 1000.0, 3),
                "mass_flow_kg_s": round(mass_flow_kg_s, 4),
                "vol_flow_m3_h": round(vol_flow_m3_h, 3),
                "head_m": round(head_m, 3),
                "npsha_m": round(npsha_m, 3),
                "power_kW": round(power_kw, 3),
                "power_HP": round(power_kw * 1.341022, 3),
                "efficiency_pct": round(efficiency_pct, 2),
                "vapor_fraction_in": round(vap_frac_in, 4),
                "liquid_fraction_mol": round(max(0.0, 1.0 - vap_frac_in), 4),
                "enthalpy_in_kJ_kg": round(float(mix_in.get("enthalpy_kJ_kg", 0.0)), 3),
                "enthalpy_out_kJ_kg": round(float(mix_out.get("enthalpy_kJ_kg", 0.0)), 3),
                "entropy_in_kJ_kgK": round(float(mix_in.get("entropy_kJ_kgK", 0.0)), 4),
            }
        finally:
            try:
                self.call_tool("dwsim_flowsheet_close", {"flowsheet_id": fs_id})
            except Exception:
                pass

    def simulate_reactor(
        self,
        compounds: List[str],
        property_package: str,
        feed_mass_fractions: Dict[str, float],
        stoichiometry: Dict[str, float],
        base_compound: str,
        conversion_pct: float,
        reacting_phase: str = "Liquid",
        feed_T_C: float = 25.0,
        reactor_T_C: float = 70.0,
        pressure_bar_abs: float = 1.5,
        mass_flow_kg_s: float = 0.5,
        reaction_name: str = "Main_Reaction",
        save_dwxmz: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run a headless DWSIM ConversionReactor isothermal simulation."""
        fs_id = self.call_tool("dwsim_flowsheet_create")["flowsheet_id"]
        try:
            self.call_tool("dwsim_thermo_add_compounds", {"flowsheet_id": fs_id, "names": compounds})
            self.call_tool("dwsim_thermo_set_property_package", {"flowsheet_id": fs_id, "name": property_package})
            self.call_tool(
                "dwsim_stream_add_material",
                {
                    "flowsheet_id": fs_id,
                    "name": "Feed_Stream",
                    "temperature_K": feed_T_C + 273.15,
                    "pressure_Pa": pressure_bar_abs * 1e5,
                    "mass_flow_kg_s": mass_flow_kg_s,
                    "composition": feed_mass_fractions,
                },
            )
            self.call_tool("dwsim_stream_add_material", {"flowsheet_id": fs_id, "name": "Vapor_Vent"})
            self.call_tool("dwsim_stream_add_material", {"flowsheet_id": fs_id, "name": "Liquid_Product"})
            self.call_tool("dwsim_stream_add_energy", {"flowsheet_id": fs_id, "name": "Jacket_Heat"})
            self.call_tool(
                "dwsim_reaction_add_conversion",
                {
                    "flowsheet_id": fs_id,
                    "name": reaction_name,
                    "stoichiometry": stoichiometry,
                    "base_compound": base_compound,
                    "conversion": str(conversion_pct),
                    "phase": reacting_phase,
                },
            )
            self.call_tool("dwsim_unitop_add", {"flowsheet_id": fs_id, "name": "OPX_Reactor", "type": "ConversionReactor"})
            self.call_tool(
                "dwsim_unitop_connect",
                {
                    "flowsheet_id": fs_id,
                    "unitop": "OPX_Reactor",
                    "feed_stream": "Feed_Stream",
                    "feed_port": 0,
                    "product_stream": "Vapor_Vent",
                    "product_port": 0,
                    "energy_feed": "Jacket_Heat",
                },
            )
            self.call_tool(
                "dwsim_unitop_connect",
                {
                    "flowsheet_id": fs_id,
                    "unitop": "OPX_Reactor",
                    "product_stream": "Liquid_Product",
                    "product_port": 1,
                },
            )
            self.call_tool(
                "dwsim_unitop_set",
                {
                    "flowsheet_id": fs_id,
                    "name": "OPX_Reactor",
                    "properties": {
                        "ReactorOperationMode": "OutletTemperature",
                        "OutletTemperature": reactor_T_C + 273.15,
                    },
                },
            )
            solve = self.call_tool("dwsim_solve_run", {"flowsheet_id": fs_id, "timeout_s": 30})
            if not solve.get("ok"):
                raise RuntimeError(f"DWSIM reactor solve failed: {solve.get('errors')}")

            feed_res = self.call_tool("dwsim_stream_get_results", {"flowsheet_id": fs_id, "name": "Feed_Stream"})
            liq_res = self.call_tool("dwsim_stream_get_results", {"flowsheet_id": fs_id, "name": "Liquid_Product"})
            vap_res = self.call_tool("dwsim_stream_get_results", {"flowsheet_id": fs_id, "name": "Vapor_Vent"})
            rxr_res = self.call_tool("dwsim_unitop_get_results", {"flowsheet_id": fs_id, "name": "OPX_Reactor"})
            eng_res = self.call_tool("dwsim_unitop_get_results", {"flowsheet_id": fs_id, "name": "Jacket_Heat"})

            if save_dwxmz:
                Path(save_dwxmz).parent.mkdir(parents=True, exist_ok=True)
                self.call_tool(
                    "dwsim_flowsheet_save",
                    {"flowsheet_id": fs_id, "filepath": str(Path(save_dwxmz).resolve()), "compressed": True},
                )

            props = rxr_res.get("properties", {})
            eng_props = eng_res.get("properties", {})
            heat_load_kw = 0.0
            for v in eng_props.values():
                if isinstance(v, dict) and "value" in v:
                    try:
                        heat_load_kw = float(v["value"])
                        break
                    except (TypeError, ValueError):
                        pass

            mix_feed = next((ph for ph in feed_res.get("phases", []) if ph.get("name") == "Mixture"), {})
            liq_feed = next((ph for ph in feed_res.get("phases", []) if ph.get("name") == "OverallLiquid"), {})
            mix_liq = next((ph for ph in liq_res.get("phases", []) if ph.get("name") == "Mixture"), {})
            liq_prod = next((ph for ph in liq_res.get("phases", []) if ph.get("name") == "OverallLiquid"), {})

            feed_density = float(liq_feed.get("density_kg_m3") or mix_feed.get("density_kg_m3") or 950.0)
            liq_density = float(liq_prod.get("density_kg_m3") or mix_liq.get("density_kg_m3") or feed_density)
            vol_flow_l_s = (mass_flow_kg_s / feed_density) * 1000.0 if feed_density > 0 else 0.0

            liq_comp = {
                k: round(float(v.get("mass_fraction", 0.0)), 4)
                for k, v in (mix_liq.get("compounds") or {}).items()
            }

            return {
                "engine": "DWSIM Live Solver",
                "property_package": property_package,
                "feed_T_C": round(feed_T_C, 2),
                "reactor_T_C": round(reactor_T_C, 2),
                "pressure_bar_abs": round(pressure_bar_abs, 3),
                "conversion_pct": round(conversion_pct, 2),
                "mass_flow_kg_s": round(mass_flow_kg_s, 4),
                "feed_density_kg_m3": round(feed_density, 2),
                "product_density_kg_m3": round(liq_density, 2),
                "vol_flow_L_s": round(vol_flow_l_s, 4),
                "heat_duty_kW": round(heat_load_kw, 3),
                "duty_kW_per_kg_s": round(heat_load_kw / mass_flow_kg_s, 3) if mass_flow_kg_s > 0 else 0.0,
                "liquid_flow_kg_s": round(float(liq_res.get("mass_flow_kg_s", 0.0)), 4),
                "vapor_flow_kg_s": round(float(vap_res.get("mass_flow_kg_s", 0.0)), 4),
                "liquid_product_mass_frac": liq_comp,
                "raw_reactor_properties": {
                    k: {"value": v.get("value"), "units": v.get("units")}
                    for k, v in props.items()
                },
            }
        finally:
            try:
                self.call_tool("dwsim_flowsheet_close", {"flowsheet_id": fs_id})
            except Exception:
                pass


_SHARED_BRIDGE: Optional[DWSIMBridge] = None
_SHARED_LOCK = threading.Lock()


def get_shared_bridge() -> DWSIMBridge:
    global _SHARED_BRIDGE
    with _SHARED_LOCK:
        if _SHARED_BRIDGE is None:
            _SHARED_BRIDGE = DWSIMBridge()
        return _SHARED_BRIDGE
