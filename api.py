from __future__ import annotations

import importlib.util
import json
import math
import os
import queue
import sys
import threading
import uuid
from typing import Any, Dict


def sanitize(obj: Any) -> Any:
    """Recursively replace nan/inf with None so JSON serialization works."""
    if isinstance(obj, float):
        return None if not math.isfinite(obj) else obj
    if isinstance(obj, dict):
        return {k: sanitize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize(v) for v in obj]
    return obj

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

# ---------------------------------------------------------------------------
# Load elite-scanner by file path (hyphen in name prevents normal import)
# ---------------------------------------------------------------------------
_scanner_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "elite-scanner.py")
_spec = importlib.util.spec_from_file_location("elite_scanner", _scanner_path)
_mod = importlib.util.module_from_spec(_spec)
sys.modules["elite_scanner"] = _mod
_spec.loader.exec_module(_mod)

Config = _mod.Config
TradierClient = _mod.TradierClient
build_universe = _mod.build_universe
scan_symbol = _mod.scan_symbol
opportunity_to_dict = _mod.opportunity_to_dict

# ---------------------------------------------------------------------------
app = FastAPI(title="Elite Options Scanner API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# {scan_id: {"queue": Queue}}
_scans: Dict[str, Dict[str, Any]] = {}


class ScanRequest(BaseModel):
    budget: float = 2500.0
    scan_size: int = 50
    top_n: int = 15
    min_dte: int = 7
    max_dte: int = 60
    expirations_to_check: int = 6
    max_spread_pct: float = 0.08
    min_oi: int = 200
    min_vol: int = 20
    max_moneyness: float = 0.08
    tp: float = 0.25
    sl: float = 0.50
    mc_paths: int = 1500
    universe: str = ""
    tradier_token: str = ""


def _run_scan(scan_id: str, req: ScanRequest) -> None:
    q = _scans[scan_id]["queue"]
    try:
        token = req.tradier_token or os.getenv("TRADIER_TOKEN", "")
        use_fallback = not bool(token)
        tc = TradierClient(token=token if token else "", fallback=use_fallback)

        cfg = Config(
            budget=req.budget,
            scan_size=req.scan_size,
            top_n=req.top_n,
            min_dte=req.min_dte,
            max_dte=req.max_dte,
            expirations_to_check=req.expirations_to_check,
        )
        cfg.qf.max_spread_pct = req.max_spread_pct
        cfg.qf.min_open_interest = req.min_oi
        cfg.qf.min_volume = req.min_vol
        cfg.qf.max_moneyness_abs = req.max_moneyness
        cfg.risk.take_profit_pct = req.tp
        cfg.risk.stop_loss_pct = req.sl
        cfg.mc.n_paths = req.mc_paths

        universe = build_universe(cfg, req.universe)
        all_opps = []

        for i, sym in enumerate(universe, 1):
            q.put({"type": "progress", "current": i, "total": len(universe), "symbol": sym})
            try:
                opps = scan_symbol(tc, sym, cfg)
                all_opps.extend(opps)
                q.put({"type": "symbol_done", "symbol": sym, "found": len(opps)})
            except Exception as exc:
                q.put({"type": "symbol_error", "symbol": sym, "error": str(exc)})

        all_opps.sort(key=lambda o: o.eval.score, reverse=True)
        results = [sanitize(opportunity_to_dict(o)) for o in all_opps]

        q.put({"type": "done", "results": results, "total_found": len(all_opps)})
    except Exception as exc:
        q.put({"type": "error", "message": str(exc)})


@app.post("/api/scan/start")
def start_scan(req: ScanRequest):
    scan_id = str(uuid.uuid4())
    _scans[scan_id] = {"queue": queue.Queue()}
    threading.Thread(target=_run_scan, args=(scan_id, req), daemon=True).start()
    return {"scan_id": scan_id}


@app.get("/api/scan/{scan_id}/stream")
def stream_scan(scan_id: str):
    if scan_id not in _scans:
        return JSONResponse({"error": "Scan not found"}, status_code=404)

    def generate():
        q = _scans[scan_id]["queue"]
        while True:
            try:
                msg = q.get(timeout=60)
                yield f"data: {json.dumps(msg)}\n\n"
                if msg["type"] in ("done", "error"):
                    _scans.pop(scan_id, None)
                    break
            except queue.Empty:
                yield 'data: {"type":"heartbeat"}\n\n'

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/check-realtime")
def check_realtime(symbol: str = "AAPL", tradier_token: str = ""):
    token = tradier_token or os.getenv("TRADIER_TOKEN", "")
    tc = TradierClient(token=token if token else "", fallback=not bool(token))
    return sanitize(tc.check_realtime(symbol.upper()))
