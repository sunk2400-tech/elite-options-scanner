import { useState, useEffect, useRef, useMemo } from 'react'
import { apiUrl } from '../api'

// ── formatters ────────────────────────────────────────────────────────────────
const fmt$M = (v) => {
  if (v == null) return '–'
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`
  if (v >= 1_000)     return `$${(v / 1_000).toFixed(0)}K`
  return `$${v}`
}

// ── row highlight classes (mirrors CheddarFlow color system) ──────────────────
// orange=$1M+  purple=unusual(vol/OI≥5)  blue=big(≥5000 contracts)
// otherwise subtle green/red tint per call/put
const ROW_STYLE = {
  whale:   'bg-orange-500/8 border-l-[3px] border-l-orange-400',
  unusual: 'bg-purple-500/8 border-l-[3px] border-l-purple-400',
  big:     'bg-blue-500/8   border-l-[3px] border-l-blue-400',
  call:    'border-l-[3px] border-l-rh-green/30',
  put:     'border-l-[3px] border-l-rh-red/30',
}

// ── COND badge map ────────────────────────────────────────────────────────────
const COND_STYLE = {
  SWEEP:   'bg-yellow-500/15 text-yellow-400 border border-yellow-500/25',
  BLOCK:   'bg-blue-500/15   text-blue-400   border border-blue-500/25',
  SPLIT:   'bg-rh-elevated   text-rh-gray    border border-rh-border',
  UNUSUAL: 'bg-purple-500/15 text-purple-400 border border-purple-500/25',
  OPENING: 'bg-rh-green/10  text-rh-green   border border-rh-green/20',
}

// ── aggressor badge ───────────────────────────────────────────────────────────
function AggressorBadge({ side }) {
  if (!side) return null
  const styles = {
    'ASK+': 'text-rh-green font-bold',
    'ASK':  'text-rh-green/70',
    'BID':  'text-rh-red/70',
    'MID':  'text-rh-gray-2',
  }
  return <span className={`text-[10px] num ${styles[side] || 'text-rh-gray-2'}`}>{side}</span>
}

// ── presets ───────────────────────────────────────────────────────────────────
const PRESETS = {
  'Top 30 Liquid': [],
  'Mega Cap':  ['AAPL','MSFT','NVDA','AMZN','META','GOOGL','TSLA','AVGO','JPM','V'],
  'High Beta': ['COIN','PLTR','RIVN','SOFI','GME','AMD','MSTR','HOOD','RBLX','SNAP'],
  'ETFs':      ['SPY','QQQ','IWM','TLT','GLD','XLF','XLE','XLK','XLV','ARKK'],
}

// ── stat card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color = 'text-white' }) {
  return (
    <div className="card px-4 py-3 flex-1 min-w-0">
      <div className={`text-lg font-bold num ${color}`}>{value}</div>
      <div className="text-xs text-rh-gray mt-0.5">{label}</div>
      {sub && <div className="text-[10px] text-rh-gray-2 mt-0.5">{sub}</div>}
    </div>
  )
}

// ── main component ────────────────────────────────────────────────────────────
export default function FlowScanner() {
  const [loading, setLoading] = useState(false)
  const [flows, setFlows] = useState([])
  const [scanned, setScanned] = useState(0)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [error, setError] = useState('')

  // filters
  const [preset, setPreset] = useState('Top 30 Liquid')
  const [minPremium, setMinPremium] = useState(25000)
  const [minVol, setMinVol] = useState(50)
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [condFilter, setCondFilter] = useState('ALL')
  const [aggressorFilter, setAggressorFilter] = useState('ALL')
  const [openingOnly, setOpeningOnly] = useState(false)
  const [sortKey, setSortKey] = useState('premium')
  const [sortDir, setSortDir] = useState('desc')
  const [autoRefresh, setAutoRefresh] = useState(false)
  const timerRef = useRef(null)

  const scan = async (silent = false) => {
    if (!silent) { setLoading(true); setError('') }
    try {
      const res = await fetch(apiUrl('/api/flow/scan'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: PRESETS[preset], min_premium: minPremium, min_volume: minVol }),
      })
      if (!res.ok) throw new Error(`Server ${res.status}`)
      const data = await res.json()
      setFlows(data.flows || [])
      setScanned(data.scanned || 0)
      setLastUpdated(new Date().toLocaleTimeString())
    } catch (e) { setError(e.message) }
    finally { if (!silent) setLoading(false) }
  }

  // auto-refresh every 90 s
  useEffect(() => {
    if (autoRefresh && flows.length > 0) {
      timerRef.current = setInterval(() => scan(true), 90_000)
    }
    return () => clearInterval(timerRef.current)
  }, [autoRefresh, flows.length, preset, minPremium, minVol])

  const handleSort = (k) => {
    if (sortKey === k) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(k); setSortDir('desc') }
  }

  const filtered = useMemo(() => {
    let rows = [...flows]
    if (typeFilter !== 'ALL')      rows = rows.filter(f => f.type === typeFilter)
    if (condFilter !== 'ALL')      rows = rows.filter(f => f.conds?.includes(condFilter))
    if (aggressorFilter !== 'ALL') rows = rows.filter(f => f.aggressor === aggressorFilter)
    if (openingOnly)               rows = rows.filter(f => f.conds?.includes('OPENING'))
    rows.sort((a, b) => {
      const av = a[sortKey] ?? 0, bv = b[sortKey] ?? 0
      return sortDir === 'desc' ? bv - av : av - bv
    })
    return rows
  }, [flows, typeFilter, condFilter, aggressorFilter, openingOnly, sortKey, sortDir])

  // ── derived stats ─────────────────────────────────────────────────────────
  const callFlows  = flows.filter(f => f.type === 'CALL')
  const putFlows   = flows.filter(f => f.type === 'PUT')
  const callPrem   = callFlows.reduce((s, f) => s + (f.premium || 0), 0)
  const putPrem    = putFlows.reduce((s, f) => s + (f.premium || 0), 0)
  const totalPrem  = callPrem + putPrem
  const pcRatio    = putFlows.length > 0 ? (putFlows.length / Math.max(callFlows.length, 1)).toFixed(2) : '–'
  const bullPct    = totalPrem > 0 ? Math.round(callPrem / totalPrem * 100) : 50
  const sentiment  = bullPct >= 60 ? 'BULLISH' : bullPct <= 40 ? 'BEARISH' : 'NEUTRAL'
  const sentColor  = sentiment === 'BULLISH' ? 'text-rh-green' : sentiment === 'BEARISH' ? 'text-rh-red' : 'text-yellow-400'

  const COND_FILTERS = ['ALL', 'SWEEP', 'BLOCK', 'UNUSUAL', 'OPENING', 'SPLIT']

  const SortTh = ({ k, label }) => (
    <th
      onClick={() => handleSort(k)}
      className="px-3 py-2.5 text-left text-rh-gray text-xs font-semibold whitespace-nowrap cursor-pointer hover:text-white select-none"
    >
      {label}
      {sortKey === k && <span className="ml-1 text-rh-green">{sortDir === 'desc' ? '↓' : '↑'}</span>}
    </th>
  )

  return (
    <div className="p-5 space-y-4 max-w-[1400px] mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Options Flow</h2>
          <p className="text-xs text-rh-gray mt-0.5">
            Unusual activity · big money prints · sweep detection
            {lastUpdated && <span className="text-rh-gray-2 ml-2">· updated {lastUpdated}</span>}
          </p>
        </div>
        {flows.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAutoRefresh(r => !r)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                autoRefresh
                  ? 'bg-rh-green/10 text-rh-green border-rh-green/25'
                  : 'text-rh-gray border-rh-border hover:text-white'
              }`}
            >
              {autoRefresh ? '● Auto' : '○ Auto'} Refresh
            </button>
            <button onClick={() => scan()} disabled={loading} className="btn-secondary text-xs px-3 py-1.5">
              {loading ? 'Scanning…' : '↻ Refresh'}
            </button>
          </div>
        )}
      </div>

      {/* Stats + sentiment — only when data loaded */}
      {flows.length > 0 && (
        <>
          <div className="flex gap-3 flex-wrap">
            <StatCard label="Flow Sentiment" value={sentiment} color={sentColor} sub={`${bullPct}% call premium`} />
            <StatCard label="Put / Call Ratio" value={pcRatio} sub={`${putFlows.length} puts · ${callFlows.length} calls`}
              color={Number(pcRatio) > 1 ? 'text-rh-red' : 'text-rh-green'} />
            <StatCard label="Call Flow" value={fmt$M(callPrem)} color="text-rh-green" sub={`${callFlows.length} prints`} />
            <StatCard label="Put Flow" value={fmt$M(putPrem)} color="text-rh-red" sub={`${putFlows.length} prints`} />
            <StatCard label="Whales" value={flows.filter(f => f.highlight === 'whale').length}
              color="text-orange-400" sub="$1M+ prints" />
            <StatCard label="Unusual" value={flows.filter(f => f.highlight === 'unusual').length}
              color="text-purple-400" sub="vol/OI ≥3×" />
          </div>

          {/* Sentiment bar + legend */}
          <div className="card px-4 py-3 space-y-2">
            <div className="flex justify-between text-xs font-semibold">
              <span className="text-rh-green">Bullish (Calls) {bullPct}%</span>
              <span className="text-rh-red">{100 - bullPct}% (Puts) Bearish</span>
            </div>
            <div className="h-2 bg-rh-elevated rounded-full overflow-hidden flex">
              <div className="bg-rh-green h-full transition-all rounded-l-full" style={{ width: `${bullPct}%` }} />
              <div className="bg-rh-red h-full transition-all rounded-r-full" style={{ width: `${100 - bullPct}%` }} />
            </div>
            <div className="flex items-center gap-5 text-[10px] text-rh-gray-2 pt-0.5 flex-wrap">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-orange-500/40 border border-orange-400/50 inline-block" />Orange = $1M+ whale print</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-purple-500/40 border border-purple-400/50 inline-block" />Purple = unusual (vol/OI ≥3×)</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-500/40 border border-blue-400/50 inline-block" />Blue = big block (≥5,000 contracts)</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rh-green/20 border border-rh-green/30 inline-block" />Green left border = call · Red = put</span>
              <span className="ml-auto">ASK+ = aggressive buyer at/above ask · BID = seller-initiated</span>
            </div>
          </div>
        </>
      )}

      {/* Scan controls */}
      <div className="card p-4 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-36">
          <label className="label-base">Universe</label>
          <select className="input-base" value={preset} onChange={e => setPreset(e.target.value)}>
            {Object.keys(PRESETS).map(k => <option key={k}>{k}</option>)}
          </select>
        </div>
        <div className="w-40">
          <label className="label-base">Min Premium</label>
          <select className="input-base" value={minPremium} onChange={e => setMinPremium(Number(e.target.value))}>
            {[10000,25000,50000,100000,250000,500000,1000000].map(v => (
              <option key={v} value={v}>{v >= 1_000_000 ? `$${v/1_000_000}M+` : `$${v/1000}K+`}</option>
            ))}
          </select>
        </div>
        <div className="w-32">
          <label className="label-base">Min Volume</label>
          <input type="number" className="input-base" value={minVol} min={10}
            onChange={e => setMinVol(Number(e.target.value))} />
        </div>
        <button onClick={() => scan()} disabled={loading} className="btn-primary px-6 h-9 flex items-center gap-2">
          {loading ? <><Spin />Scanning…</> : 'Scan Flow'}
        </button>
      </div>

      {error && (
        <div className="card p-3 text-rh-red text-sm border-rh-red/20">{error}</div>
      )}

      {loading && flows.length === 0 && (
        <div className="card p-10 flex flex-col items-center gap-3 text-rh-gray">
          <Spin size="lg" />
          <span className="text-sm">Scanning options chains for unusual activity…</span>
          <span className="text-xs text-rh-gray-2">Checking volume vs OI, aggressor side, premium size</span>
        </div>
      )}

      {/* Main tape table */}
      {flows.length > 0 && !loading && (
        <>
          {/* Filter bar */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* C/P */}
            {['ALL','CALL','PUT'].map(t => (
              <button key={t} onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  typeFilter === t
                    ? t === 'CALL' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/25'
                    : t === 'PUT' ? 'bg-orange-500/15 text-orange-400 border border-orange-500/25'
                    : 'bg-rh-elevated text-white border border-rh-line'
                    : 'text-rh-gray hover:text-white'
                }`}>{t}</button>
            ))}
            <span className="text-rh-border">|</span>
            {/* COND */}
            {COND_FILTERS.map(c => (
              <button key={c} onClick={() => setCondFilter(c)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors border ${
                  condFilter === c
                    ? c === 'SWEEP'   ? 'bg-yellow-500/15 text-yellow-400 border-yellow-500/25'
                    : c === 'BLOCK'   ? 'bg-blue-500/15 text-blue-400 border-blue-500/25'
                    : c === 'UNUSUAL' ? 'bg-purple-500/15 text-purple-400 border-purple-500/25'
                    : c === 'OPENING' ? 'bg-rh-green/10 text-rh-green border-rh-green/20'
                    : 'bg-rh-elevated text-white border-rh-line'
                    : 'text-rh-gray border-rh-border hover:text-white'
                }`}>{c}</button>
            ))}
            <span className="text-rh-border">|</span>
            {/* Aggressor */}
            {['ALL','ASK+','ASK','BID'].map(a => (
              <button key={a} onClick={() => setAggressorFilter(a)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors border ${
                  aggressorFilter === a
                    ? a === 'ASK+' ? 'bg-rh-green/15 text-rh-green border-rh-green/25'
                    : a === 'ASK'  ? 'bg-rh-green/8 text-rh-green/80 border-rh-green/15'
                    : a === 'BID'  ? 'bg-rh-red/15 text-rh-red border-rh-red/25'
                    : 'bg-rh-elevated text-white border-rh-line'
                    : 'text-rh-gray border-rh-border hover:text-white'
                }`}>{a === 'ALL' ? 'All Side' : a}</button>
            ))}
            <label className="flex items-center gap-1.5 text-xs text-rh-gray cursor-pointer ml-1">
              <input type="checkbox" checked={openingOnly} onChange={e => setOpeningOnly(e.target.checked)}
                className="accent-rh-green" />
              Opening only
            </label>
            <span className="ml-auto text-xs text-rh-gray-2">{filtered.length} of {flows.length} · {scanned} symbols</span>
          </div>

          {/* Tape table */}
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-rh-border bg-rh-elevated/60 text-[10px]">
                    <th className="px-3 py-2.5 text-left text-rh-gray font-semibold w-16">Time</th>
                    <SortTh k="symbol"      label="Ticker" />
                    <SortTh k="expiration"  label="Exp" />
                    <SortTh k="strike"      label="Strike" />
                    <th className="px-3 py-2.5 text-left text-rh-gray font-semibold">C/P</th>
                    <SortTh k="spot"        label="Spot" />
                    <SortTh k="mid"         label="Bid/Ask" />
                    <SortTh k="premium"     label="Premium" />
                    <SortTh k="volume"      label="Vol" />
                    <SortTh k="open_interest" label="OI" />
                    <SortTh k="vol_oi_ratio" label="Vol/OI" />
                    <SortTh k="iv_pct"      label="IV%" />
                    <SortTh k="dte"         label="DTE" />
                    <SortTh k="otm_pct"     label="OTM%" />
                    <th className="px-3 py-2.5 text-left text-rh-gray font-semibold">Side</th>
                    <th className="px-3 py-2.5 text-left text-rh-gray font-semibold">COND</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 150).map((f, i) => (
                    <tr
                      key={i}
                      className={`border-b border-rh-border/30 hover:brightness-125 transition-all ${ROW_STYLE[f.highlight] || ''}`}
                    >
                      <td className="px-3 py-2 text-rh-gray-2 num tabular-nums">{f.time}</td>
                      <td className="px-3 py-2 font-bold text-white">{f.symbol}</td>
                      <td className="px-3 py-2 text-rh-gray">{f.expiration}</td>
                      <td className="px-3 py-2 text-white num font-semibold">${f.strike?.toFixed(0)}</td>
                      <td className="px-3 py-2">
                        <span className={f.type === 'CALL' ? 'badge-call' : 'badge-put'}>{f.type}</span>
                      </td>
                      <td className="px-3 py-2 text-rh-gray num">${f.spot?.toFixed(2)}</td>
                      <td className="px-3 py-2 text-rh-gray num">
                        {f.bid?.toFixed(2)} / {f.ask?.toFixed(2)}
                      </td>
                      <td className={`px-3 py-2 font-bold num ${
                        (f.premium || 0) >= 1_000_000 ? 'text-orange-400' :
                        (f.premium || 0) >= 100_000   ? 'text-yellow-400' :
                        'text-rh-green'
                      }`}>{fmt$M(f.premium)}</td>
                      <td className="px-3 py-2 text-white num">{f.volume?.toLocaleString()}</td>
                      <td className="px-3 py-2 text-rh-gray num">{f.open_interest?.toLocaleString()}</td>
                      <td className={`px-3 py-2 font-semibold num ${
                        (f.vol_oi_ratio || 0) >= 5 ? 'text-purple-400' :
                        (f.vol_oi_ratio || 0) >= 2 ? 'text-yellow-400' :
                        'text-rh-gray'
                      }`}>{f.vol_oi_ratio?.toFixed(1)}×</td>
                      <td className={`px-3 py-2 num ${
                        (f.iv_pct || 0) > 80 ? 'text-orange-400' :
                        (f.iv_pct || 0) > 50 ? 'text-yellow-400' : 'text-rh-gray'
                      }`}>{f.iv_pct?.toFixed(0)}%</td>
                      <td className={`px-3 py-2 num ${(f.dte || 0) <= 7 ? 'text-orange-400' : 'text-rh-gray'}`}>
                        {f.dte}d
                      </td>
                      <td className={`px-3 py-2 num ${(f.otm_pct || 0) > 10 ? 'text-orange-400' : (f.otm_pct || 0) > 0 ? 'text-rh-gray' : 'text-rh-green'}`}>
                        {(f.otm_pct || 0) >= 0 ? '+' : ''}{f.otm_pct?.toFixed(1)}%
                      </td>
                      <td className="px-3 py-2">
                        <AggressorBadge side={f.aggressor} />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex gap-1 flex-wrap">
                          {f.conds?.map(c => (
                            <span key={c} className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${COND_STYLE[c] || 'bg-rh-elevated text-rh-gray border border-rh-border'}`}>
                              {c}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={16} className="px-4 py-10 text-center text-rh-gray-2">
                        No flow matches current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </>
      )}

      {/* Empty state */}
      {flows.length === 0 && !loading && !error && (
        <div className="card p-12 text-center space-y-4">
          <div className="w-12 h-12 bg-rh-elevated border border-rh-border rounded-2xl flex items-center justify-center mx-auto">
            <svg className="w-6 h-6 text-rh-gray" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3" />
            </svg>
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">Options Flow Scanner</h3>
            <p className="text-sm text-rh-gray mt-1.5 max-w-md mx-auto">
              Detects unusual volume, big-money prints, and sweep orders across the options market.
              Rows are color-coded: <span className="text-orange-400">orange</span> = $1M+ whale,{' '}
              <span className="text-purple-400">purple</span> = vol/OI ≥5×,{' '}
              <span className="text-blue-400">blue</span> = ≥5,000 contracts.
            </p>
            <p className="text-xs text-rh-gray-2 mt-2">
              Enable Auto Refresh after scanning to keep the tape live every 90 seconds.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

function Spin({ size = 'sm' }) {
  const s = size === 'lg' ? 'w-8 h-8' : 'w-3.5 h-3.5'
  return (
    <svg className={`${s} animate-spin text-rh-green flex-shrink-0`} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}
