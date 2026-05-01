export default function ScanProgress({ progress, log, config }) {
  const pct = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0
  const found = log.reduce((acc, l) => acc + (l.found || 0), 0)

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-slate-100 mb-1">Scanning Universe…</h2>
        <p className="text-sm text-slate-400">
          Using {config.tradier_token ? 'Tradier (real-time)' : 'yfinance (delayed)'} · {config.scan_size} symbols · ${config.budget.toLocaleString()} budget
        </p>
      </div>

      {/* Progress bar */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-300">
            {progress.current > 0 ? (
              <><span className="text-emerald-400 font-semibold">{progress.current}</span> / {progress.total} symbols</>
            ) : (
              <span className="text-slate-500">Starting…</span>
            )}
          </span>
          <span className="text-emerald-400 font-semibold">{pct}%</span>
        </div>
        <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500 rounded-full transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        {progress.symbol && (
          <div className="text-xs text-slate-400">
            Current: <span className="text-slate-200 font-semibold">{progress.symbol}</span>
          </div>
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Scanned', value: progress.current || 0 },
          { label: 'Remaining', value: Math.max(0, (progress.total || 0) - (progress.current || 0)) },
          { label: 'Opportunities', value: found, highlight: true },
        ].map(s => (
          <div key={s.label} className="card p-3 text-center">
            <div className={`text-2xl font-bold ${s.highlight ? 'text-emerald-400' : 'text-slate-100'}`}>
              {s.value}
            </div>
            <div className="text-xs text-slate-500 mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Symbol log */}
      {log.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-4 py-2 border-b border-slate-800">
            <span className="section-title mb-0">Recent Symbols</span>
          </div>
          <div className="divide-y divide-slate-800/50 max-h-72 overflow-y-auto">
            {log.map((entry, i) => (
              <div key={i} className="flex items-center justify-between px-4 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className={entry.status === 'done' ? 'text-emerald-400' : 'text-red-400'}>
                    {entry.status === 'done' ? '✓' : '✗'}
                  </span>
                  <span className="text-slate-200 font-semibold w-14">{entry.symbol}</span>
                </div>
                <span className={entry.found > 0 ? 'text-emerald-400' : 'text-slate-600'}>
                  {entry.status === 'error' ? 'error' : entry.found > 0 ? `${entry.found} found` : '–'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Spinner row */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <svg className="w-3.5 h-3.5 animate-spin text-emerald-500" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
        Running Monte Carlo simulations in real time…
      </div>
    </div>
  )
}
