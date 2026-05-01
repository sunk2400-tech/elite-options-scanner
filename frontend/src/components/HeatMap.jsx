import { useState, useEffect } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
  ReferenceLine, ResponsiveContainer, LineChart, Line, Legend,
} from 'recharts'
import { apiUrl } from '../api'

// ── helpers ───────────────────────────────────────────────────────────────────
const fmtGex = (v, unit = 'M') => v == null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(unit === '$' ? 0 : 2)}${unit}`
const fmtPct = (v) => v == null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`
const fmtRS  = (v) => v == null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`

// ── sector tile color scale ───────────────────────────────────────────────────
function tileStyle(pct) {
  if (pct >=  3) return { bg: 'bg-rh-green/30',   text: 'text-rh-green',   border: 'border-rh-green/40' }
  if (pct >=  1) return { bg: 'bg-rh-green/15',   text: 'text-rh-green',   border: 'border-rh-green/25' }
  if (pct >=  0) return { bg: 'bg-rh-elevated',   text: 'text-white',      border: 'border-rh-border' }
  if (pct >= -1) return { bg: 'bg-rh-red/10',     text: 'text-rh-red',     border: 'border-rh-red/20' }
  if (pct >= -3) return { bg: 'bg-rh-red/20',     text: 'text-rh-red',     border: 'border-rh-red/30' }
  return               { bg: 'bg-rh-red/35',     text: 'text-rh-red',     border: 'border-rh-red/50' }
}

// ── custom chart tooltips ─────────────────────────────────────────────────────
function GexTooltip({ active, payload, unit = 'M' }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="bg-rh-surface border border-rh-border rounded-xl p-3 text-xs shadow-xl space-y-1 min-w-[160px]">
      <div className="font-bold text-white">Strike ${d.strike}</div>
      <div className={d.gex >= 0 ? 'text-rh-green' : 'text-rh-red'}>
        Net GEX: {fmtGex(d.gex, unit)}
      </div>
      {d.call_gex != null && <div className="text-blue-400">Call GEX: {fmtGex(d.call_gex, unit)}</div>}
      {d.put_gex  != null && <div className="text-rh-red">Put GEX: {fmtGex(d.put_gex, unit)}</div>}
      {d.cumulative_gex != null && (
        <div className="text-rh-gray border-t border-rh-border pt-1 mt-1">
          Cumulative: {fmtGex(d.cumulative_gex, unit)}
        </div>
      )}
    </div>
  )
}

function ExpTooltip({ active, payload, unit = 'M' }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="bg-rh-surface border border-rh-border rounded-xl p-2.5 text-xs shadow-xl">
      <div className="font-bold text-white">{d.exp} ({d.dte}d)</div>
      <div className="text-rh-green">Calls: {fmtGex(d.call_gex_m, unit)}</div>
      <div className="text-rh-red">Puts: {fmtGex(d.put_gex_m, unit)}</div>
      <div className={d.gex_m >= 0 ? 'text-white' : 'text-rh-red'}>Net: {fmtGex(d.gex_m, unit)}</div>
    </div>
  )
}

// ── regime badge ──────────────────────────────────────────────────────────────
function RegimeBadge({ regime }) {
  const isPos = regime === 'POSITIVE'
  return (
    <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
      isPos
        ? 'bg-rh-green/15 text-rh-green border-rh-green/30'
        : 'bg-rh-red/15 text-rh-red border-rh-red/30'
    }`}>
      {isPos ? '▲ Positive Gamma' : '▼ Negative Gamma'}
    </span>
  )
}

// ── key level row ─────────────────────────────────────────────────────────────
function LevelRow({ label, value, sub, color = 'text-white' }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-rh-border/40">
      <span className="text-xs text-rh-gray">{label}</span>
      <div className="text-right">
        <span className={`text-sm font-bold num ${color}`}>{value}</span>
        {sub && <div className="text-[10px] text-rh-gray-2">{sub}</div>}
      </div>
    </div>
  )
}

// ── main component ────────────────────────────────────────────────────────────
export default function HeatMap() {
  // sector state
  const [timeframe, setTimeframe]       = useState('change_1d')
  const [showRS, setShowRS]             = useState(false)
  const [sectorData, setSectorData]     = useState([])
  const [sectorLoading, setSectorLoading] = useState(false)

  // GEX state
  const [gexSymbol, setGexSymbol]   = useState('SPY')
  const [gexInput, setGexInput]     = useState('SPY')
  const [gexData, setGexData]       = useState(null)
  const [gexLoading, setGexLoading] = useState(false)
  const [gexError, setGexError]     = useState('')

  const TF_LABELS = {
    change_1d: '1D', change_1w: '1W',
    change_1m: '1M', change_ytd: 'YTD',
  }
  const RS_KEY = {
    change_1d: 'rs_1d', change_1w: 'rs_1w',
    change_1m: 'rs_1m', change_ytd: 'rs_ytd',
  }

  const loadSectors = async () => {
    setSectorLoading(true)
    try {
      const res = await fetch(apiUrl('/api/sector-heat'))
      setSectorData(await res.json())
    } catch {}
    setSectorLoading(false)
  }

  const loadGex = async (sym) => {
    setGexLoading(true); setGexError(''); setGexSymbol(sym)
    try {
      const res = await fetch(apiUrl(`/api/gex/${sym}`))
      const d = await res.json()
      if (d.error) { setGexError(d.error); setGexData(null) }
      else setGexData(d)
    } catch (e) { setGexError(e.message) }
    setGexLoading(false)
  }

  useEffect(() => { loadSectors(); loadGex('SPY') }, [])

  const activeKey = showRS ? RS_KEY[timeframe] : timeframe
  const sorted = [...sectorData].sort((a, b) => (b[activeKey] ?? 0) - (a[activeKey] ?? 0))

  return (
    <div className="p-5 space-y-5 max-w-[1400px] mx-auto">

      {/* Page header */}
      <div>
        <h2 className="text-xl font-bold text-white">Market Intelligence</h2>
        <p className="text-xs text-rh-gray mt-0.5">
          Sector performance · Gamma Exposure · Key levels · Dealer positioning
        </p>
      </div>

      {/* ── GEX Regime Banner ── */}
      {gexData && (
        <div className={`card px-4 py-3 flex items-center gap-6 flex-wrap border ${
          gexData.regime === 'POSITIVE' ? 'border-rh-green/20' : 'border-rh-red/20'
        }`}>
          <RegimeBadge regime={gexData.regime} />
          <div className="text-xs text-rh-gray leading-relaxed">
            {gexData.regime === 'POSITIVE'
              ? `${gexData.symbol} is above the GEX flip ($${gexData.flip_level}). Dealers are net long gamma — they buy dips and sell rallies, suppressing volatility.`
              : `${gexData.symbol} is below the GEX flip ($${gexData.flip_level}). Dealers are net short gamma — they sell into declines and chase rallies, amplifying moves.`
            }
          </div>
          {gexData.implied_move?.pct && (
            <div className="ml-auto text-right">
              <div className="text-sm font-bold text-yellow-400 num">±{gexData.implied_move.pct}%</div>
              <div className="text-[10px] text-rh-gray">Implied move ({gexData.implied_move.dte}d straddle)</div>
            </div>
          )}
        </div>
      )}

      {/* ── SECTION 1: Sector Heat Map ── */}
      <div className="card p-4 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <span className="section-title">Sector Performance</span>
            <span className="text-[10px] text-rh-gray-2 ml-3">
              {showRS ? 'Relative to SPY' : 'Absolute return'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {/* Timeframe */}
            <div className="flex gap-1">
              {Object.entries(TF_LABELS).map(([k, l]) => (
                <button key={k} onClick={() => setTimeframe(k)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                    timeframe === k
                      ? 'bg-rh-elevated text-white border border-rh-line'
                      : 'text-rh-gray hover:text-white'
                  }`}>{l}</button>
              ))}
            </div>
            {/* RS toggle */}
            <button onClick={() => setShowRS(r => !r)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors border ${
                showRS
                  ? 'bg-rh-green/10 text-rh-green border-rh-green/25'
                  : 'text-rh-gray border-rh-border hover:text-white'
              }`}>vs SPY</button>
            <button onClick={loadSectors} className="btn-ghost px-2 py-1 text-sm">↻</button>
          </div>
        </div>

        {sectorLoading && (
          <div className="flex justify-center py-8"><Spin size="lg" /></div>
        )}

        {!sectorLoading && sectorData.length > 0 && (
          <>
            {/* Sector tiles grid */}
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
              {sorted.map(row => {
                const pct = row[activeKey] ?? 0
                const c = tileStyle(showRS ? pct : pct)
                const volHot = row.vol_ratio >= 1.5
                return (
                  <div key={row.etf}
                    className={`${c.bg} border ${c.border} rounded-xl p-3 text-center hover:scale-105 transition-transform cursor-default relative`}>
                    {volHot && (
                      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-yellow-400" title="High volume" />
                    )}
                    <div className="text-xs font-bold text-white truncate">{row.sector}</div>
                    <div className="text-[10px] text-rh-gray">{row.etf}</div>
                    <div className={`text-base font-bold mt-1 num ${c.text}`}>
                      {pct >= 0 ? '+' : ''}{pct?.toFixed(2)}%
                    </div>
                    <div className="text-[10px] text-rh-gray-2 num">${row.price?.toFixed(2)}</div>
                    {showRS && (
                      <div className={`text-[9px] mt-0.5 num ${pct >= 0 ? 'text-rh-green/70' : 'text-rh-red/70'}`}>
                        vs SPY
                      </div>
                    )}
                    {row.vol_ratio >= 1.2 && (
                      <div className="text-[9px] text-yellow-400/80 num">
                        {row.vol_ratio?.toFixed(1)}× vol
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Sector bar chart */}
            <ResponsiveContainer width="100%" height={80}>
              <BarChart data={sorted} margin={{ top: 2, right: 4, left: 4, bottom: 2 }}>
                <XAxis dataKey="etf" tick={{ fontSize: 10, fill: '#888888' }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip content={({ active, payload }) => active && payload?.length ? (
                  <div className="bg-rh-surface border border-rh-border rounded-xl p-2 text-xs shadow-xl">
                    <div className="font-bold text-white">{payload[0].payload.sector}</div>
                    <div className={payload[0].value >= 0 ? 'text-rh-green' : 'text-rh-red'}>
                      {payload[0].value >= 0 ? '+' : ''}{payload[0].value?.toFixed(2)}%
                    </div>
                    {!showRS && (
                      <div className="text-rh-gray-2">
                        vs SPY: {fmtRS(payload[0].payload[RS_KEY[timeframe]])}
                      </div>
                    )}
                    <div className="text-rh-gray-2">Vol ratio: {payload[0].payload.vol_ratio?.toFixed(1)}×</div>
                  </div>
                ) : null} />
                <ReferenceLine y={0} stroke="#1F1F1F" />
                <Bar dataKey={activeKey} radius={[3, 3, 0, 0]}>
                  {sorted.map(row => (
                    <Cell key={row.etf}
                      fill={(row[activeKey] ?? 0) >= 0 ? '#00C805' : '#FF5000'}
                      opacity={0.8} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>

            {/* Legend */}
            <div className="flex items-center gap-4 text-[10px] text-rh-gray-2">
              <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-yellow-400 inline-block" />Yellow dot = above-avg volume (≥1.5× 20-day)</span>
              <span>Number beneath tile = vol ratio vs 20-day avg</span>
            </div>
          </>
        )}
      </div>

      {/* ── SECTION 2: GEX Analysis ── */}
      <div className="card p-4 space-y-5">
        {/* GEX header + symbol input */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <span className="section-title">Gamma Exposure (GEX)</span>
            <p className="text-[10px] text-rh-gray-2 mt-0.5">
              Dealer net gamma by strike · <span className="text-rh-green">green = call GEX</span> ·{' '}
              <span className="text-rh-red">red = put GEX</span> · OI = prev-close snapshot
            </p>
          </div>
          <div className="flex items-center gap-2">
            {['SPY','QQQ','IWM','NVDA','AAPL','TSLA'].map(s => (
              <button key={s} onClick={() => { setGexInput(s); loadGex(s) }}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors border ${
                  gexSymbol === s && gexData
                    ? 'bg-rh-elevated text-white border-rh-line'
                    : 'text-rh-gray border-rh-border hover:text-white'
                }`}>{s}</button>
            ))}
            <input
              className="input-base w-24 text-xs"
              value={gexInput}
              onChange={e => setGexInput(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && loadGex(gexInput)}
              placeholder="Ticker"
            />
            <button onClick={() => loadGex(gexInput)} className="btn-primary px-4 h-9 text-xs">
              Load GEX
            </button>
          </div>
        </div>

        {gexLoading && <div className="flex justify-center py-8"><Spin size="lg" /></div>}
        {gexError && <div className="text-rh-red text-sm py-4 text-center">{gexError}</div>}

        {gexData && !gexLoading && (
          <>
            {/* Key levels panel */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="card p-3 space-y-0.5">
                <LevelRow label="Spot"        value={`$${gexData.spot}`}           color="text-white" />
                <LevelRow label="Net GEX"     value={fmtGex(gexData.total_gex, gexData.gex_unit)}
                  color={gexData.total_gex >= 0 ? 'text-rh-green' : 'text-rh-red'}
                  sub="total dealer gamma" />
                <LevelRow label="Regime"      value={gexData.regime}
                  color={gexData.regime === 'POSITIVE' ? 'text-rh-green' : 'text-rh-red'}
                  sub={gexData.regime === 'POSITIVE' ? 'Stabilizing' : 'Amplifying'} />
              </div>
              <div className="card p-3 space-y-0.5">
                <LevelRow label="GEX Flip"    value={gexData.flip_level ? `$${gexData.flip_level}` : '–'}
                  color="text-yellow-400" sub="regime boundary" />
                <LevelRow label="Call Wall"   value={gexData.call_wall ? `$${gexData.call_wall}` : '–'}
                  color="text-rh-green"
                  sub={gexData.call_wall_gex != null ? `${fmtGex(gexData.call_wall_gex, gexData.gex_unit)} resistance` : 'resistance'} />
                <LevelRow label="Put Wall"    value={gexData.put_wall ? `$${gexData.put_wall}` : '–'}
                  color="text-rh-red"
                  sub={gexData.put_wall_gex != null ? `${fmtGex(gexData.put_wall_gex, gexData.gex_unit)} support` : 'support'} />
              </div>
              <div className="card p-3 space-y-0.5">
                {gexData.implied_move?.pct ? (
                  <>
                    <LevelRow label="Implied Move" value={`±${gexData.implied_move.pct}%`} color="text-yellow-400"
                      sub={`±$${gexData.implied_move.dollar} ATM straddle`} />
                    <LevelRow label="Straddle Exp" value={gexData.implied_move.exp}
                      sub={`${gexData.implied_move.dte}d · strike $${gexData.implied_move.strike}`} />
                  </>
                ) : <div className="text-xs text-rh-gray-2 py-2">Implied move unavailable</div>}
                {gexData.div_yield > 0 && (
                  <LevelRow label="Div Yield" value={`${gexData.div_yield}%`}
                    color="text-rh-gray" sub="applied to gamma" />
                )}
              </div>
              <div className="card p-3 space-y-1">
                <div className="text-[10px] text-rh-gray-2 pb-1">How to read</div>
                <div className="text-[10px] text-rh-gray leading-relaxed space-y-1">
                  <p><span className="text-rh-green font-semibold">Call Wall</span> = strongest resistance. Dealers sell here.</p>
                  <p><span className="text-rh-red font-semibold">Put Wall</span> = strongest support. Dealers buy here.</p>
                  <p><span className="text-yellow-400 font-semibold">GEX Flip</span> = volatility regime line. Above = calm. Below = chaotic.</p>
                </div>
              </div>
            </div>

            {/* Main GEX bar chart */}
            <div>
              <div className="text-[10px] text-rh-gray-2 mb-2">
                Net GEX per strike ({gexData.gex_unit || 'M'}) · {gexData.levels?.length} strikes within ±15% of spot
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={gexData.levels} margin={{ top: 10, right: 12, left: 12, bottom: 8 }}>
                  <XAxis dataKey="strike" tick={{ fontSize: 9, fill: '#888888' }}
                    axisLine={false} tickLine={false}
                    tickFormatter={v => `$${v}`}
                    interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 9, fill: '#888888' }} axisLine={false} tickLine={false}
                    tickFormatter={v => `${v}${gexData.gex_unit || 'M'}`} />
                  <Tooltip content={<GexTooltip unit={gexData.gex_unit} />} />
                  <ReferenceLine y={0} stroke="#2A2A2A" strokeWidth={1} />
                  {/* Spot price */}
                  {gexData.spot && (
                    <ReferenceLine x={gexData.spot} stroke="#00C805" strokeDasharray="4 3" strokeWidth={1.5}
                      label={{ value: 'Spot', fill: '#00C805', fontSize: 9, position: 'top' }} />
                  )}
                  {/* GEX Flip */}
                  {gexData.flip_level && (
                    <ReferenceLine x={gexData.flip_level} stroke="#facc15" strokeDasharray="4 3" strokeWidth={1.5}
                      label={{ value: 'Flip', fill: '#facc15', fontSize: 9, position: 'insideTopLeft' }} />
                  )}
                  {/* Call Wall */}
                  {gexData.call_wall && (
                    <ReferenceLine x={gexData.call_wall} stroke="#00C80560" strokeDasharray="2 4" strokeWidth={1}
                      label={{ value: 'C-Wall', fill: '#00C805', fontSize: 8, position: 'top' }} />
                  )}
                  {/* Put Wall */}
                  {gexData.put_wall && (
                    <ReferenceLine x={gexData.put_wall} stroke="#FF500060" strokeDasharray="2 4" strokeWidth={1}
                      label={{ value: 'P-Wall', fill: '#FF5000', fontSize: 8, position: 'top' }} />
                  )}
                  <Bar dataKey="gex" radius={[2, 2, 0, 0]}>
                    {gexData.levels?.map((entry, i) => (
                      <Cell key={i}
                        fill={entry.gex >= 0 ? '#00C805' : '#FF5000'}
                        opacity={entry.strike === gexData.call_wall || entry.strike === gexData.put_wall ? 1 : 0.8} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Cumulative GEX line chart */}
            <div>
              <div className="text-[10px] text-rh-gray-2 mb-2">
                Cumulative GEX — zero crossing = GEX flip level
              </div>
              <ResponsiveContainer width="100%" height={100}>
                <LineChart data={gexData.levels} margin={{ top: 4, right: 12, left: 12, bottom: 4 }}>
                  <XAxis dataKey="strike" tick={{ fontSize: 8, fill: '#555555' }}
                    axisLine={false} tickLine={false} tickFormatter={v => `$${v}`}
                    interval="preserveStartEnd" />
                  <YAxis hide />
                  <Tooltip content={({ active, payload }) => active && payload?.length ? (
                    <div className="bg-rh-surface border border-rh-border rounded-lg p-2 text-xs">
                      <div className="text-white">Strike ${payload[0].payload.strike}</div>
                      <div className={payload[0].value >= 0 ? 'text-rh-green' : 'text-rh-red'}>
                        Cumulative: {fmtGex(payload[0].value, gexData.gex_unit)}
                      </div>
                    </div>
                  ) : null} />
                  <ReferenceLine y={0} stroke="#2A2A2A" strokeWidth={1} />
                  {gexData.flip_level && (
                    <ReferenceLine x={gexData.flip_level} stroke="#facc15" strokeDasharray="3 3" strokeWidth={1} />
                  )}
                  <Line type="monotone" dataKey="cumulative_gex" dot={false} strokeWidth={1.5}
                    stroke="#888888"
                    strokeLinecap="round" />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* GEX by expiration */}
            {gexData.by_expiration?.length > 0 && (
              <div>
                <div className="text-[10px] text-rh-gray-2 mb-2">
                  GEX by expiration — which cycle has the most pinning effect
                </div>
                <ResponsiveContainer width="100%" height={100}>
                  <BarChart data={gexData.by_expiration} margin={{ top: 4, right: 12, left: 12, bottom: 4 }}>
                    <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#888888' }}
                      axisLine={false} tickLine={false} />
                    <YAxis hide />
                    <Tooltip content={<ExpTooltip unit={gexData.gex_unit} />} />
                    <ReferenceLine y={0} stroke="#2A2A2A" />
                    <Bar dataKey="gex_m" radius={[3, 3, 0, 0]}>
                      {gexData.by_expiration?.map((entry, i) => (
                        <Cell key={i} fill={entry.gex_m >= 0 ? '#00C805' : '#FF5000'} opacity={0.8} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Data note */}
            <p className="text-[10px] text-rh-gray-2">{gexData.data_note}</p>
          </>
        )}
      </div>
    </div>
  )
}

function Spin({ size = 'sm' }) {
  const s = size === 'lg' ? 'w-8 h-8' : 'w-3.5 h-3.5'
  return (
    <svg className={`${s} animate-spin text-rh-green`} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}
