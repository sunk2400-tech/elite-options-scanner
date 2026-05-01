import { useState, useMemo } from 'react'

const fmt$ = (v) => v == null || isNaN(v) ? '–' : `$${Number(v).toFixed(2)}`
const fmt$0 = (v) => v == null || isNaN(v) ? '–' : `$${Math.round(v).toLocaleString()}`
const fmtPct = (v) => v == null || isNaN(v) ? '–' : `${(v * 100).toFixed(1)}%`

function evColor(pct) {
  if (pct > 0.10) return 'text-rh-green'
  if (pct > 0.04) return 'text-rh-green-dim'
  if (pct > 0)    return 'text-yellow-400'
  return 'text-rh-red'
}

function ScoreBar({ score, max = 40 }) {
  const pct = Math.min(100, (score / max) * 100)
  return (
    <div className="flex items-center gap-1.5">
      <div className="w-14 h-1.5 bg-rh-elevated rounded-full overflow-hidden">
        <div className="h-full bg-rh-green rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-rh-gray text-[10px] num">{score?.toFixed(1)}</span>
    </div>
  )
}

const COLS = [
  { key: 'score',         label: 'Score' },
  { key: 'symbol',        label: 'Symbol' },
  { key: 'type',          label: 'Type' },
  { key: 'strike',        label: 'Strike' },
  { key: 'expiration',    label: 'Exp / DTE' },
  { key: 'total_cost',    label: 'Cost' },
  { key: 'ev_dollars',    label: 'EV $' },
  { key: 'ev_return',     label: 'EV %' },
  { key: 'pop_tp',        label: 'POP' },
  { key: 'spread_pct',    label: 'Spread' },
  { key: 'mid',           label: 'Mid' },
  { key: 'open_interest', label: 'OI' },
  { key: 'regime_bull',   label: 'Regime', noSort: true },
]

export default function ResultsTable({ results, totalFound, topN, onSelect, onRescan }) {
  const [sortKey, setSortKey] = useState('score')
  const [sortDir, setSortDir] = useState('desc')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('ALL')

  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const filtered = useMemo(() => {
    let rows = [...results]
    if (search) rows = rows.filter(r => r.symbol?.toUpperCase().includes(search.toUpperCase()))
    if (typeFilter !== 'ALL') rows = rows.filter(r => r.type === typeFilter)
    rows.sort((a, b) => {
      const av = a[sortKey] ?? -Infinity, bv = b[sortKey] ?? -Infinity
      const cmp = typeof av === 'string' ? av.localeCompare(bv) : av - bv
      return sortDir === 'desc' ? -cmp : cmp
    })
    return rows
  }, [results, search, typeFilter, sortKey, sortDir])

  const exportCSV = () => {
    if (!results.length) return
    const keys = Object.keys(results[0])
    const csv = [keys.join(','), ...results.map(r => keys.map(k => JSON.stringify(r[k] ?? '')).join(','))].join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `elite-scan-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <div className="p-5 space-y-4">
      {/* Summary */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">
            <span className="text-rh-green">{totalFound}</span> EV-positive opportunities
          </h2>
          <p className="text-xs text-rh-gray mt-0.5">Ranked by composite score · showing {Math.min(filtered.length, topN * 3)}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportCSV} className="btn-ghost">Export CSV</button>
          <button onClick={onRescan} className="btn-secondary">New Scan</button>
        </div>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Top EV%', value: results.length ? fmtPct(Math.max(...results.map(r => r.ev_return || 0))) : '–', color: 'text-rh-green' },
          { label: 'Avg POP', value: results.length ? fmtPct(results.slice(0,10).reduce((s,r) => s + (r.pop_tp||0), 0) / Math.min(10, results.length)) : '–', color: 'text-blue-400' },
          { label: 'Calls / Puts', value: results.length ? `${results.filter(r=>r.type==='CALL').length} / ${results.filter(r=>r.type==='PUT').length}` : '–', color: 'text-white' },
        ].map(s => (
          <div key={s.label} className="card p-3 text-center">
            <div className={`text-lg font-bold num ${s.color}`}>{s.value}</div>
            <div className="text-[10px] text-rh-gray mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <input className="input-base w-40 text-xs" placeholder="Search symbol…" value={search} onChange={e => setSearch(e.target.value)} />
        {['ALL','CALL','PUT'].map(t => (
          <button key={t} onClick={() => setTypeFilter(t)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              typeFilter === t
                ? t==='CALL' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/25'
                : t==='PUT' ? 'bg-orange-500/15 text-orange-400 border border-orange-500/25'
                : 'bg-rh-elevated text-white border border-rh-line'
                : 'text-rh-gray hover:text-white'
            }`}>{t}</button>
        ))}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-rh-border bg-rh-elevated/50">
                {COLS.map(col => (
                  <th key={col.key} onClick={() => !col.noSort && handleSort(col.key)}
                    className={`px-3 py-2.5 text-left text-rh-gray font-semibold whitespace-nowrap ${!col.noSort ? 'cursor-pointer hover:text-white select-none' : ''}`}>
                    {col.label}
                    {!col.noSort && sortKey === col.key && <span className="ml-1 text-rh-green">{sortDir==='desc'?'↓':'↑'}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, topN * 3).map((row, i) => (
                <tr key={i} onClick={() => onSelect(row)}
                  className="border-b border-rh-border/40 hover:bg-rh-elevated/60 cursor-pointer transition-colors group">
                  <td className="px-3 py-2.5"><ScoreBar score={row.score} /></td>
                  <td className="px-3 py-2.5 font-bold text-white group-hover:text-rh-green transition-colors">{row.symbol}</td>
                  <td className="px-3 py-2.5">
                    <span className={row.type === 'CALL' ? 'badge-call' : 'badge-put'}>{row.type}</span>
                  </td>
                  <td className="px-3 py-2.5 text-white num">${row.strike?.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-rh-gray">{row.expiration} <span className="text-rh-gray-2">({row.dte}d)</span></td>
                  <td className="px-3 py-2.5 text-rh-gray num">{fmt$0(row.total_cost)}</td>
                  <td className={`px-3 py-2.5 font-semibold num ${evColor(row.ev_return)}`}>{fmt$0(row.ev_dollars)}</td>
                  <td className={`px-3 py-2.5 font-bold num ${evColor(row.ev_return)}`}>{fmtPct(row.ev_return)}</td>
                  <td className={`px-3 py-2.5 num ${(row.pop_tp||0) > 0.35 ? 'text-rh-green' : 'text-rh-gray'}`}>{fmtPct(row.pop_tp)}</td>
                  <td className={`px-3 py-2.5 num ${(row.spread_pct||0) > 0.06 ? 'text-yellow-400' : 'text-rh-gray-2'}`}>{fmtPct(row.spread_pct)}</td>
                  <td className="px-3 py-2.5 text-rh-gray num">{fmt$(row.mid)}</td>
                  <td className="px-3 py-2.5 text-rh-gray num">{row.open_interest?.toLocaleString()}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex gap-0.5">
                      {Array.from({ length: Math.min(row.regime_bull || 0, 5) }).map((_, i) => <span key={`b${i}`} className="w-1.5 h-1.5 rounded-full bg-rh-green inline-block" />)}
                      {Array.from({ length: Math.min(row.regime_bear || 0, 5) }).map((_, i) => <span key={`r${i}`} className="w-1.5 h-1.5 rounded-full bg-rh-red inline-block" />)}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={COLS.length} className="px-4 py-10 text-center text-rh-gray-2">No results match your filter.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-rh-gray-2">Click any row for full trade plan · Research only — not trading advice</p>
    </div>
  )
}
