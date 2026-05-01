from __future__ import annotations

import importlib.util
import json
import math
import os
import queue
import sys
import threading
import uuid
from typing import Any, Dict, List

import yfinance as yf


def sanitize(obj: Any) -> Any:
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

app = FastAPI(title="Elite Options Scanner API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

_scans: Dict[str, Dict[str, Any]] = {}

SECTOR_ETFS = {
    "Technology": "XLK",
    "Financials": "XLF",
    "Energy": "XLE",
    "Health Care": "XLV",
    "Industrials": "XLI",
    "Cons. Disc.": "XLY",
    "Cons. Staples": "XLP",
    "Utilities": "XLU",
    "Materials": "XLB",
    "Real Estate": "XLRE",
    "Comm. Services": "XLC",
}

FLOW_UNIVERSE = [
    "SPY","QQQ","IWM","AAPL","MSFT","NVDA","AMZN","META","GOOGL","TSLA",
    "AMD","COIN","PLTR","JPM","GS","BAC","XLF","XLE","TLT","GLD",
    "AVGO","CRM","NFLX","DIS","SOFI","RIVN","GME","BABA","UBER","SHOP",
]


def _ncdf(x: float) -> float:
    return (1.0 + math.erf(x / math.sqrt(2.0))) / 2.0

def _npdf(x: float) -> float:
    return math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)


def bs_gamma(s: float, k: float, t: float, sigma: float, r: float = 0.05, q: float = 0.0) -> float:
    """Black-Scholes gamma including continuous dividend yield q."""
    if t <= 0 or sigma <= 0 or s <= 0 or k <= 0:
        return 0.0
    try:
        d1 = (math.log(s / k) + (r - q + 0.5 * sigma ** 2) * t) / (sigma * math.sqrt(t))
        return math.exp(-q * t) * _npdf(d1) / (s * sigma * math.sqrt(t))
    except Exception:
        return 0.0


def compute_iv(price: float, s: float, k: float, t: float, r: float = 0.05,
               q: float = 0.0, is_call: bool = True) -> float:
    """Newton-Raphson Black-Scholes IV solver. Returns decimal IV (e.g. 0.20 = 20%).
    Falls back to 0.0 if unsolvable."""
    if price <= 0 or s <= 0 or k <= 0 or t <= 0:
        return 0.0
    try:
        sigma = 0.3   # initial guess: 30%
        for _ in range(200):
            d1 = (math.log(s / k) + (r - q + 0.5 * sigma ** 2) * t) / (sigma * math.sqrt(t))
            d2 = d1 - sigma * math.sqrt(t)
            if is_call:
                bs = s * math.exp(-q * t) * _ncdf(d1) - k * math.exp(-r * t) * _ncdf(d2)
            else:
                bs = k * math.exp(-r * t) * _ncdf(-d2) - s * math.exp(-q * t) * _ncdf(-d1)
            vega = s * math.exp(-q * t) * _npdf(d1) * math.sqrt(t)
            if vega < 1e-10:
                break
            diff = bs - price
            if abs(diff) < 1e-5:
                break
            sigma -= diff / vega
            if sigma <= 0:
                sigma = 1e-4
        return max(0.01, min(sigma, 5.0))  # clamp to [1%, 500%]
    except Exception:
        return 0.0


def get_spot(ticker_obj) -> float:
    try:
        fi = ticker_obj.fast_info
        for attr in ("last_price", "regular_market_price", "previous_close"):
            v = getattr(fi, attr, None)
            if v and float(v) > 0:
                return float(v)
    except Exception:
        pass
    return 0.0


# ── Scan (existing) ──────────────────────────────────────────────────────────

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
        tc = TradierClient(token=token if token else "", fallback=not bool(token))
        cfg = Config(budget=req.budget, scan_size=req.scan_size, top_n=req.top_n,
                     min_dte=req.min_dte, max_dte=req.max_dte,
                     expirations_to_check=req.expirations_to_check)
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
        q.put({"type": "done", "results": [sanitize(opportunity_to_dict(o)) for o in all_opps],
               "total_found": len(all_opps)})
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

    return StreamingResponse(generate(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/check-realtime")
def check_realtime(symbol: str = "AAPL", tradier_token: str = ""):
    token = tradier_token or os.getenv("TRADIER_TOKEN", "")
    tc = TradierClient(token=token if token else "", fallback=not bool(token))
    return sanitize(tc.check_realtime(symbol.upper()))


# ── Sector Heat Map ──────────────────────────────────────────────────────────

@app.get("/api/sector-heat")
def sector_heat():
    """Sector ETF performance with 1D/1W/1M/YTD changes and relative strength vs SPY."""
    from datetime import datetime as dt_cls
    results = []

    # Fetch SPY for relative-strength baseline
    spy_1d = spy_1w = spy_1m = spy_ytd = 0.0
    try:
        spy_hist = yf.Ticker("SPY").history(period="1y", interval="1d")["Close"].dropna()
        if len(spy_hist) >= 2:
            sl = float(spy_hist.iloc[-1])
            spy_1d  = (sl - float(spy_hist.iloc[-2])) / float(spy_hist.iloc[-2]) * 100
            spy_1w  = (sl - float(spy_hist.iloc[-6])) / float(spy_hist.iloc[-6]) * 100 if len(spy_hist) >= 6 else 0
            spy_1m  = (sl - float(spy_hist.iloc[-22])) / float(spy_hist.iloc[-22]) * 100 if len(spy_hist) >= 22 else 0
            ytd_start = spy_hist[spy_hist.index.year == dt_cls.now().year]
            spy_ytd = (sl - float(ytd_start.iloc[0])) / float(ytd_start.iloc[0]) * 100 if not ytd_start.empty else 0
    except Exception:
        pass

    for sector, etf in SECTOR_ETFS.items():
        try:
            ticker = yf.Ticker(etf)
            hist = ticker.history(period="1y", interval="1d")
            if hist.empty or len(hist) < 2:
                continue
            close = hist["Close"].dropna()
            vol   = hist["Volume"].dropna()
            last  = float(close.iloc[-1])
            d1    = float(close.iloc[-2])
            d5    = float(close.iloc[-6])  if len(close) >= 6  else float(close.iloc[0])
            d22   = float(close.iloc[-22]) if len(close) >= 22 else float(close.iloc[0])

            # YTD: first close of current calendar year
            ytd_series = close[close.index.year == dt_cls.now().year]
            d_ytd = float(ytd_series.iloc[0]) if not ytd_series.empty else float(close.iloc[0])

            # Volume ratio: today vs 20-day avg
            vol_today  = float(vol.iloc[-1]) if len(vol) >= 1 else 0
            vol_avg20  = float(vol.iloc[-21:-1].mean()) if len(vol) >= 21 else 0
            vol_ratio  = round(vol_today / vol_avg20, 2) if vol_avg20 > 0 else 1.0

            ch_1d  = round((last - d1)   / d1   * 100, 2)
            ch_1w  = round((last - d5)   / d5   * 100, 2)
            ch_1m  = round((last - d22)  / d22  * 100, 2)
            ch_ytd = round((last - d_ytd)/ d_ytd* 100, 2)

            results.append(sanitize({
                "sector": sector, "etf": etf, "price": round(last, 2),
                "change_1d":  ch_1d,
                "change_1w":  ch_1w,
                "change_1m":  ch_1m,
                "change_ytd": ch_ytd,
                # Relative strength = sector return minus SPY return
                "rs_1d":  round(ch_1d  - spy_1d,  2),
                "rs_1w":  round(ch_1w  - spy_1w,  2),
                "rs_1m":  round(ch_1m  - spy_1m,  2),
                "rs_ytd": round(ch_ytd - spy_ytd, 2),
                "vol_ratio": vol_ratio,   # today vol vs 20-day avg (>1 = above avg flow)
            }))
        except Exception:
            continue
    return results


# ── GEX ──────────────────────────────────────────────────────────────────────

def _find_gex_flip(levels: List[Dict]) -> float | None:
    """Strike where cumulative GEX transitions from negative to positive (or vice versa)."""
    if not levels:
        return None
    sorted_levels = sorted(levels, key=lambda x: x["strike"])
    cum = 0.0
    prev_cum = None
    for lvl in sorted_levels:
        gex_val = lvl.get("gex") or 0.0      # guard against None after sanitize
        prev_cum = cum
        cum += gex_val
        if prev_cum is not None and prev_cum * cum < 0:
            return lvl["strike"]
    return None


@app.get("/api/gex/{symbol}")
def get_gex(symbol: str):
    """
    Full GEX analysis:
    - Net GEX per strike (call positive, put negative) using BS gamma + div yield
    - Call Wall (max positive GEX strike = resistance)
    - Put Wall (max negative GEX strike = support)
    - GEX flip level (regime boundary)
    - Regime: POSITIVE (stabilizing) vs NEGATIVE (amplifying)
    - GEX by expiration (which cycle dominates)
    - Cumulative GEX curve
    - Implied move from ATM straddle (nearest expiry)

    Data limitation: OI is previous-close snapshot from yfinance (not real-time CBOE feed).
    """
    from datetime import datetime as dt_cls
    symbol = symbol.upper()
    try:
        ticker = yf.Ticker(symbol)
        spot = get_spot(ticker)
        if spot <= 0:
            return {"error": "Could not get spot price", "symbol": symbol}

        # Dividend yield for accurate gamma (reduces gamma for dividend payers like SPY ~1.3%)
        # yfinance sometimes returns percent-form (1.14 instead of 0.0114); detect and normalize.
        try:
            raw_dy = float(ticker.info.get("dividendYield") or 0.0)
            if raw_dy > 0.5:          # clearly percent-form, e.g. 1.14 → 0.0114
                raw_dy /= 100.0
            div_yield = min(max(raw_dy, 0.0), 0.15)   # hard-cap at 15%
        except Exception:
            div_yield = 0.0

        exps = ticker.options
        if not exps:
            return {"error": "No options data", "symbol": symbol}

        today = dt_cls.now()
        # strike -> {call_gex_raw, put_gex_raw}
        gex_map: Dict[float, Dict[str, float]] = {}
        gex_by_exp_raw: List[Dict] = []   # raw dollar values; scaled after max is known

        # Scan all expirations ≤90 DTE for comprehensive GEX coverage
        for exp in exps:
            try:
                dte_days = (dt_cls.strptime(exp, "%Y-%m-%d") - today).days
                if dte_days <= 0 or dte_days > 90:
                    continue
                t = dte_days / 365.0
                chain = ticker.option_chain(exp)
                exp_call_gex = exp_put_gex = 0.0

                for df, sign, field in [
                    (chain.calls,  1, "call_gex"),
                    (chain.puts,  -1, "put_gex"),
                ]:
                    is_call = sign == 1
                    for _, row in df.iterrows():
                        strike = float(row.get("strike", 0) or 0)
                        if strike <= 0:
                            continue
                        # Keep only strikes within ±15% of spot
                        if abs(strike - spot) / spot > 0.15:
                            continue

                        # Position: prefer OI, fall back to volume when OI unavailable
                        raw_oi  = row.get("openInterest", 0)
                        raw_vol = row.get("volume", 0)
                        oi  = float(raw_oi)  if (raw_oi  is not None and raw_oi  == raw_oi)  else 0.0
                        vol = float(raw_vol) if (raw_vol is not None and raw_vol == raw_vol) else 0.0
                        position = oi if oi > 0 else vol
                        if position <= 0:
                            continue

                        # IV: prefer yfinance value; recompute from lastPrice if < 1% (stale/bad)
                        raw_iv = row.get("impliedVolatility", 0)
                        iv = float(raw_iv) if (raw_iv is not None and raw_iv == raw_iv) else 0.0
                        if iv < 0.01:
                            last_p = float(row.get("lastPrice", 0) or 0)
                            if last_p > 0:
                                iv = compute_iv(last_p, spot, strike, t, q=div_yield, is_call=is_call)
                        if iv <= 0:
                            continue

                        g = bs_gamma(spot, strike, t, iv, q=div_yield)
                        gex_val = sign * g * position * spot * 100

                        if strike not in gex_map:
                            gex_map[strike] = {"call_gex": 0.0, "put_gex": 0.0}
                        gex_map[strike][field] += gex_val

                        if sign == 1:
                            exp_call_gex += gex_val
                        else:
                            exp_put_gex += gex_val
            except Exception:
                continue

            net_exp = exp_call_gex + exp_put_gex
            gex_by_exp_raw.append({
                "exp": exp, "dte": dte_days, "label": f"{dte_days}d",
                "raw_net": net_exp, "raw_call": exp_call_gex, "raw_put": exp_put_gex,
            })

        if not gex_map:
            return {"error": "No GEX data computed", "symbol": symbol}

        # Auto-scale: pick unit (B/M/K/$) so chart values aren't all zeros
        raw_abs_vals = [abs(v) for d in gex_map.values() for v in [d["call_gex"], d["put_gex"]]]
        max_abs_raw  = max(raw_abs_vals) if raw_abs_vals else 0.0
        if max_abs_raw >= 1e9:
            gex_scale, gex_unit = 1e9, "B"
        elif max_abs_raw >= 1e6:
            gex_scale, gex_unit = 1e6, "M"
        elif max_abs_raw >= 1e3:
            gex_scale, gex_unit = 1e3, "K"
        else:
            gex_scale, gex_unit = 1.0, "$"

        # Build sorted strike levels with cumulative GEX.
        # IMPORTANT: do NOT call sanitize() here — arithmetic below needs real floats.
        # sanitize() is called once on the entire response at the very end.
        levels: List[Dict] = []
        cum = 0.0
        for strike in sorted(gex_map.keys()):
            d = gex_map[strike]
            call_g = d["call_gex"] if math.isfinite(d["call_gex"]) else 0.0
            put_g  = d["put_gex"]  if math.isfinite(d["put_gex"])  else 0.0
            net = call_g + put_g
            cum += net
            levels.append({
                "strike":         round(strike, 2),
                "gex":            round(net      / gex_scale, 4),
                "call_gex":       round(call_g   / gex_scale, 4),
                "put_gex":        round(put_g    / gex_scale, 4),
                "cumulative_gex": round(cum      / gex_scale, 4),
            })

        # Scale by_expiration now that we know the unit
        gex_by_exp = [
            {
                "exp":        e["exp"],
                "dte":        e["dte"],
                "label":      e["label"],
                "gex_m":      round(e["raw_net"]  / gex_scale, 4),
                "call_gex_m": round(e["raw_call"] / gex_scale, 4),
                "put_gex_m":  round(e["raw_put"]  / gex_scale, 4),
            }
            for e in gex_by_exp_raw
        ]

        total_gex  = sum(l["gex"] for l in levels)          # all floats now, safe
        flip_level = _find_gex_flip(levels)

        # Call Wall = strike with highest positive net GEX (key resistance)
        pos_levels    = [l for l in levels if (l["gex"] or 0) > 0]
        neg_levels    = [l for l in levels if (l["gex"] or 0) < 0]
        call_wall     = max(pos_levels, key=lambda x: x["gex"])["strike"] if pos_levels else None
        call_wall_gex = max(pos_levels, key=lambda x: x["gex"])["gex"]    if pos_levels else None
        put_wall      = min(neg_levels, key=lambda x: x["gex"])["strike"] if neg_levels else None
        put_wall_gex  = min(neg_levels, key=lambda x: x["gex"])["gex"]    if neg_levels else None

        # Regime: above flip = positive gamma (dealers stabilize), below = negative (amplify)
        if flip_level is not None:
            regime = "POSITIVE" if spot >= flip_level else "NEGATIVE"
        else:
            regime = "POSITIVE" if total_gex >= 0 else "NEGATIVE"

        # Implied move: ATM straddle on nearest expiration
        implied_move: Dict = {}
        try:
            chain0 = ticker.option_chain(exps[0])
            dte0 = max(1, (dt_cls.strptime(exps[0], "%Y-%m-%d") - today).days)
            # Find ATM strike
            all_strikes = sorted(set(chain0.calls["strike"].tolist()))
            atm = min(all_strikes, key=lambda k: abs(k - spot))
            c_row = chain0.calls[abs(chain0.calls["strike"] - atm) < 0.01]
            p_row = chain0.puts[abs(chain0.puts["strike"]   - atm) < 0.01]
            if not c_row.empty and not p_row.empty:
                c_bid, c_ask = float(c_row.iloc[0]["bid"]), float(c_row.iloc[0]["ask"])
                p_bid, p_ask = float(p_row.iloc[0]["bid"]), float(p_row.iloc[0]["ask"])
                c_mid = (c_bid + c_ask) / 2 if c_bid > 0 and c_ask > 0 else float(c_row.iloc[0]["lastPrice"])
                p_mid = (p_bid + p_ask) / 2 if p_bid > 0 and p_ask > 0 else float(p_row.iloc[0]["lastPrice"])
                straddle = c_mid + p_mid
                implied_move = {
                    "straddle": round(straddle, 2),
                    "pct":      round(straddle / spot * 100, 2),
                    "dollar":   round(straddle, 2),
                    "exp":      exps[0],
                    "dte":      dte0,
                    "strike":   atm,
                }
        except Exception:
            pass

        return sanitize({
            "symbol":        symbol,
            "spot":          round(spot, 2),
            "div_yield":     round(div_yield * 100, 2),
            "total_gex":     round(total_gex, 4),
            "gex_unit":      gex_unit,      # "B", "M", "K", or "$"
            "regime":        regime,
            "flip_level":    flip_level,
            "call_wall":     call_wall,
            "call_wall_gex": call_wall_gex,
            "put_wall":      put_wall,
            "put_wall_gex":  put_wall_gex,
            "levels":        levels,
            "by_expiration": gex_by_exp,
            "implied_move":  implied_move,
            "data_note":     "OI = prev-close snapshot · yfinance delayed · includes div yield in gamma",
        })
    except Exception as e:
        return {"error": str(e), "symbol": symbol}


# ── Unusual Flow ─────────────────────────────────────────────────────────────

class FlowRequest(BaseModel):
    symbols: List[str] = []
    min_premium: int = 25000
    min_volume: int = 50


def _classify_flow(volume: int, oi: int, mid: float, bid: float, ask: float,
                   last_price: float, premium: int, iv: float,
                   strike: float, spot: float, opt_type: str, dte: int) -> Dict:
    """Return conds list, highlight, aggressor, and vol_avg_ratio for one options print."""
    # When OI is unavailable (yfinance after-hours), vol/OI is meaningless.
    # Treat ratio as 0 so we don't fire UNUSUAL/SWEEP on bogus data.
    vol_oi = round(volume / oi, 2) if oi > 0 else 0.0

    # Aggressor side: where did the last trade execute relative to the spread?
    spread = ask - bid if ask > bid else 0
    if spread > 0 and last_price > 0:
        if last_price >= ask - spread * 0.1:
            aggressor = "ASK+"  # very aggressive buyer — paid full ask or above
        elif last_price >= (bid + ask) / 2 + spread * 0.1:
            aggressor = "ASK"   # leaning ask — likely buyer-initiated
        elif last_price <= bid + spread * 0.1:
            aggressor = "BID"   # leaning bid — seller-initiated
        else:
            aggressor = "MID"
    else:
        aggressor = "MID"

    # COND badges — multiple can apply to the same print
    # NOTE: yfinance lastPrice is often stale, so aggressor alone can't gate SWEEP.
    # We approximate using vol/OI ratios which are reliable from yfinance snapshots.
    conds = []

    # Only fire OI-dependent signals when OI is real (yfinance returns 0 after hours)
    if oi > 0:
        if volume > oi:
            conds.append("OPENING")  # today's volume exceeds existing OI
        if vol_oi >= 3:
            conds.append("UNUSUAL")  # vol ≥3× OI — statistically rare
        if vol_oi >= 2 and volume >= 50:
            conds.append("SWEEP")
        elif volume >= 200 and vol_oi < 1.0:
            conds.append("BLOCK")    # large single print with low vol/OI
        elif 1.0 <= vol_oi < 2.0 and volume >= 50:
            conds.append("SPLIT")

    # OTM %
    otm_pct = round(((strike - spot) / spot if opt_type == "CALL" else (spot - strike) / spot) * 100, 1)

    # Row highlight priority (mirrors CheddarFlow color system)
    if premium >= 1_000_000:
        highlight = "whale"
    elif oi > 0 and vol_oi >= 3:
        highlight = "unusual"
    elif volume >= 5000:
        highlight = "big"
    elif opt_type == "CALL":
        highlight = "call"
    else:
        highlight = "put"

    return {
        "vol_oi_ratio": vol_oi,
        "otm_pct": otm_pct,
        "aggressor": aggressor,
        "conds": conds,
        "highlight": highlight,
    }


def _fetch_avg_volume(sym: str, strike: float, exp: str, opt_type: str) -> int:
    """Estimate 5-day average option volume using yfinance history (best-effort)."""
    try:
        ticker = yf.Ticker(sym)
        chain = ticker.option_chain(exp)
        df = chain.calls if opt_type == "CALL" else chain.puts
        row = df[abs(df["strike"] - strike) < 0.01]
        if row.empty:
            return 0
        return int(row.iloc[0].get("volume") or 0)
    except Exception:
        return 0


@app.post("/api/flow/scan")
def scan_flow(req: FlowRequest):
    from datetime import datetime as dt_cls
    symbols = req.symbols if req.symbols else FLOW_UNIVERSE
    symbols = symbols[:40]
    results = []

    scan_time = dt_cls.now().strftime("%H:%M:%S")
    today = dt_cls.now().date()

    for sym in symbols:
        try:
            ticker = yf.Ticker(sym)
            spot = get_spot(ticker)
            if spot <= 0:
                continue
            exps = ticker.options
            if not exps:
                continue

            for exp in exps[:3]:
                try:
                    try:
                        dte = (dt_cls.strptime(exp, "%Y-%m-%d").date() - today).days
                    except Exception:
                        dte = 0

                    chain = ticker.option_chain(exp)
                    for opt_type, df in [("CALL", chain.calls), ("PUT", chain.puts)]:
                        for _, row in df.iterrows():
                            volume = int(row.get("volume") or 0)
                            oi = int(row.get("openInterest") or 0)
                            bid = float(row.get("bid") or 0)
                            ask = float(row.get("ask") or 0)
                            last_price = float(row.get("lastPrice") or 0)
                            strike = float(row.get("strike") or 0)
                            if strike <= 0 or volume < req.min_volume:
                                continue

                            # Pricing: prefer real bid/ask. After hours synthesize from lastPrice
                            # but cap at intrinsic + reasonable extrinsic to reject stale prints.
                            if bid > 0 and ask > 0 and ask >= bid:
                                mid = (bid + ask) / 2
                            elif last_price > 0:
                                intrinsic = max(0.0, (spot - strike) if opt_type == "CALL"
                                                else (strike - spot))
                                # Reject lastPrice that's clearly stale (e.g. > 1.5× intrinsic + 30% spot)
                                upper_bound = intrinsic + spot * 0.30
                                if last_price > upper_bound:
                                    continue
                                mid = last_price
                                half = max(0.01, mid * 0.015)
                                bid = max(0.01, mid - half)
                                ask = mid + half
                            else:
                                continue

                            if mid <= 0:
                                continue
                            premium = int(volume * mid * 100)
                            if premium < req.min_premium:
                                continue

                            iv = float(row.get("impliedVolatility") or 0)

                            meta = _classify_flow(
                                volume, oi, mid, bid, ask, last_price,
                                premium, iv, strike, spot, opt_type, dte
                            )

                            results.append(sanitize({
                                "time": scan_time,
                                "symbol": sym,
                                "type": opt_type,
                                "strike": strike,
                                "expiration": exp,
                                "dte": dte,
                                "spot": round(spot, 2),
                                "otm_pct": meta["otm_pct"],
                                "volume": volume,
                                "open_interest": oi,
                                "vol_oi_ratio": meta["vol_oi_ratio"],
                                "mid": round(mid, 2),
                                "bid": round(bid, 2),
                                "ask": round(ask, 2),
                                "iv_pct": round(iv * 100, 1),
                                "premium": premium,
                                "aggressor": meta["aggressor"],
                                "conds": meta["conds"],
                                "highlight": meta["highlight"],
                            }))
                except Exception:
                    continue
        except Exception:
            continue

    results.sort(key=lambda x: x["premium"], reverse=True)
    return {"flows": results[:200], "scanned": len(symbols)}
