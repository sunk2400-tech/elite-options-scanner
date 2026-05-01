import { useState, useMemo } from 'react'

const fmt$ = (v) => v == null || isNaN(v) ? '–' : `$${Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmt$0 = (v) => v == null || isNaN(v) ? '–' : `$${Math.round(v).toLocaleString()}`
const fmtPct = (v) => v == null || isNaN(v) ? '–' : `${(v * 100).toFixed(1)}%`
const fmtNum = (v) => v == null || isNaN(v) ? '–' : Number(v).toLocaleString()

function evColor(pct) {
  if (pct > 0.10) return 'text-emerald-400'
  if (pct > 0.04) return 'text-emerald-300'
  if (pct > 0) return 'text-yellow-400'
  return 'text-red-400'
}

function popColor(pop) {
  if (pop > 0.4) return 'text-emerald-400'
  if (pop > 0.25) return 'text-yellow-400'
  return 'text-slate-400'
}

function TypeBadge({ type }) {
  return (
    <span className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
      type === 'CALL' ? 'bg-blue-900/50 text-blue-300' : 'bg-orange-900/50 text-orange-300'
    }`}>
      {type}
    </span>
  )
}

function RegimeDots({ bull, bear }) {
  return (
    <div className="flex gap-0.5 items-center">
      {Array.from({ length: Math.min(bull, 5) }).map((_, i) => (
        <span key={`b${i}`} className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
      ))}
      {Array.from({ length: Math.min(bear, 5) }).map((_, i) => (
        <span key={`r${i}`} className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
      ))}
    </div>
  )
}

const COLS = [
  { key: 'score', label: 'Score', sortable: true },
  { key: 'symbol', label: 'Symbol', sortable: true },
  { key: 'type', label: 'Type', sortable: true },
  { key: 'strike', label: 'Strike', sortable: true },
  { key: 'expiration', label: 'Exp / DTE', sortable: true },
  { key: 'total_cost', label: 'Cost', sortable: true },
  { key: 'ev_dollars', label: 'EV $', sortable: true },
  { key: 'ev_return', label: 'EV %', sortable: true },
  { key: 'pop_tp', label: 'POP', sortable: true },
  { key: 'spread_pct', label: 'Spread', sortable: true },
  { key: 'mid', label: 'Mid', sortable: true },
  { key: 'open_interest', label: 'OI', sortable: true },
  { key: 'regime_bull', label: 'Regime', sortable: false },
]

export default function ResultsTable({ results, totalFound, topN, onSelect, onRescan }) {
  const [sortKey, setSortKey] = useState('score')
  const [sortDir, setSortDir] = useState('desc')
  const [filter, setFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('ALL')

  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const filtered = useMemo(() => {
    let rows = [...results]
    if (filter) {
      const q = filter.toUpperCase()
      rows = rows.filter(r => r.symbol?.toUpperCase().includes(q))
    }
    if (typeFilter !== 'ALL') {
      rows = rows.filter(r => r.type === typeFilter)
    }
    rows.sort((a, b) => {
      const av = a[sortKey] ?? -Infinity
      const bv = b[sortKey] ?? -Infinity
      const cmp = typeof av === 'string' ? av.localeCompare(bv) : av - bv
      return sortDir === 'desc' ? -cmp : cmp
    })
    return rows
  }, [results, filter, typeFilter, sortKey, sortDir])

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
      {/* Summary bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            {totalFound} EV-positive opportunities
          </h2>
          <p className="text-xs text-slate-500">
            Ranked by composite score · showing {filtered.length} of {results.length}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportCSV} className="btn-ghost text-xs">
            ↓ CSV
          </button>
          <button onClick={onRescan} className="btn-ghost text-xs">
            ← New Scan
          </button>
        </div>
      </div>

      {/* Filters row */}
      <div className="flex items-center gap-3 flex-wrap">
        <input
          className="input-base w-44 text-xs"
          placeholder="Filter by symbol…"
          value={filter}
          onChange={e => setFilter(e.target.value)}
        />
        {['ALL', 'CALL', 'PUT'].map(t => (
          <button
            key={t}
            onClick={() => setTypeFilter(t)}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
              typeFilter === t
                ? t === 'CALL' ? 'bg-blue-700 text-blue-100' : t === 'PUT' ? 'bg-orange-700 text-orange-100' : 'bg-slate-700 text-slate-100'
                : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-700 bg-slate-800/50">
                {COLS.map(col => (
                  <th
                    key={col.key}
                    className={`px-3 py-2.5 text-left text-slate-400 font-semibold whitespace-nowrap ${col.sortable ? 'cursor-pointer hover:text-slate-200 select-none' : ''}`}
                    onClick={() => col.sortable && handleSort(col.key)}
                  >
                    {col.label}
                    {col.sortable && sortKey === col.key && (
                      <span className="ml-1 text-emerald-400">{sortDir === 'desc' ? '↓' : '↑'}</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, topN * 3).map((row, i) => (
                <tr
                  key={i}
                  className="border-b border-slate-800/50 hover:bg-slate-800/40 cursor-pointer transition-colors"
                  onClick={() => onSelect(row)}
                >
                  <td className="px-3 py-2.5 text-slate-300 font-semibold">
                    {row.score?.toFixed(1)}
                  </td>
                  <td className="px-3 py-2.5 text-slate-100 font-bold">{row.symbol}</td>
                  <td className="px-3 py-2.5"><TypeBadge type={row.type} /></td>
                  <td className="px-3 py-2.5 text-slate-300">${row.strike?.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-slate-400">
                    <span>{row.expiration}</span>
                    <span className="ml-1 text-slate-500">({row.dte}d)</span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-300">{fmt$0(row.total_cost)}</td>
                  <td className={`px-3 py-2.5 font-semibold ${evColor(row.ev_return)}`}>
                    {fmt$0(row.ev_dollars)}
                  </td>
                  <td className={`px-3 py-2.5 font-semibold ${evColor(row.ev_return)}`}>
                    {fmtPct(row.ev_return)}
                  </td>
                  <td className={`px-3 py-2.5 ${popColor(row.pop_tp)}`}>
                    {fmtPct(row.pop_tp)}
                  </td>
                  <td className={`px-3 py-2.5 ${row.spread_pct > 0.06 ? 'text-yellow-400' : 'text-slate-400'}`}>
                    {fmtPct(row.spread_pct)}
                  </td>
                  <td className="px-3 py-2.5 text-slate-400">{fmt$(row.mid)}</td>
                  <td className="px-3 py-2.5 text-slate-400">{fmtNum(row.open_interest)}</td>
                  <td className="px-3 py-2.5">
                    <RegimeDots bull={row.regime_bull} bear={row.regime_bear} />
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={COLS.length} className="px-4 py-8 text-center text-slate-500">
                    No results match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-slate-600">
        Click any row to see the full trade plan and model output. For research only — not trading advice.
      </p>
    </div>
  )
}
