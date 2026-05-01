export default function ScanProgress({ progress, log, config }) {
  const pct = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0
  const found = log.reduce((acc, l) => acc + (l.found || 0), 0)

  // Radial progress arc geometry
  const SIZE = 256        // svg viewport
  const STROKE = 3
  const R = (SIZE / 2) - STROKE - 2
  const C = 2 * Math.PI * R
  const dashOffset = C * (1 - pct / 100)
  // Leading edge of the arc — convert pct → angle in degrees (0% = top)
  const angle = (pct / 100) * 360 - 90
  const tipX = SIZE / 2 + R * Math.cos((angle * Math.PI) / 180)
  const tipY = SIZE / 2 + R * Math.sin((angle * Math.PI) / 180)

  return (
    <div className="p-6 pt-10">
      <div className="w-full max-w-2xl mx-auto space-y-6">

        {/* Header */}
        <div className="text-center">
          <h2 className="text-2xl font-bold text-white">Scanning Universe</h2>
          <p className="text-xs text-rh-gray mt-1">
            {config.tradier_token ? 'Live data' : 'Delayed data'} · {config.scan_size} symbols · ${config.budget?.toLocaleString()} budget
          </p>
        </div>

        {/* ── Radar ────────────────────────────────────────────────── */}
        <div className="relative flex items-center justify-center">
          <div className="relative w-64 h-64">
            {/* Static concentric rings */}
            <div className="absolute inset-0 rounded-full border border-rh-green/15" />
            <div className="absolute inset-6 rounded-full border border-rh-green/20" />
            <div className="absolute inset-14 rounded-full border border-rh-green/25" />
            <div className="absolute inset-24 rounded-full border border-rh-green/30" />

            {/* Crosshairs */}
            <div className="absolute top-1/2 left-0 right-0 h-px bg-rh-green/10" />
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-rh-green/10" />

            {/* Soft pulse expansion (scan ping) */}
            <div className="absolute inset-0 rounded-full border-2 border-rh-green/30 animate-radar-ping" />
            <div className="absolute inset-0 rounded-full border-2 border-rh-green/30 animate-radar-ping"
                 style={{ animationDelay: '1s' }} />

            {/* Progress arc — driven by % complete */}
            <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox={`0 0 ${SIZE} ${SIZE}`}>
              <defs>
                <linearGradient id="progGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%"  stopColor="#00C805" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#00C805" stopOpacity="1" />
                </linearGradient>
                <filter id="progGlow">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {/* Track */}
              <circle cx={SIZE/2} cy={SIZE/2} r={R}
                fill="none" stroke="#1F1F1F" strokeWidth={STROKE} />
              {/* Progress arc */}
              <circle cx={SIZE/2} cy={SIZE/2} r={R}
                fill="none" stroke="url(#progGrad)" strokeWidth={STROKE}
                strokeDasharray={C} strokeDashoffset={dashOffset}
                strokeLinecap="round"
                filter="url(#progGlow)"
                style={{ transition: 'stroke-dashoffset 600ms ease-out' }} />
            </svg>

            {/* Pulsing tip dot at leading edge of arc */}
            {pct > 0 && pct < 100 && (
              <div className="absolute w-3 h-3 rounded-full bg-rh-green shadow-[0_0_12px_rgba(0,200,5,1)]"
                   style={{
                     left: `${(tipX / SIZE) * 100}%`,
                     top:  `${(tipY / SIZE) * 100}%`,
                     transform: 'translate(-50%, -50%)',
                     transition: 'left 600ms ease-out, top 600ms ease-out',
                     animation: 'pulse 1s ease-in-out infinite',
                   }} />
            )}

            {/* Center disc */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2
                            w-28 h-28 rounded-full bg-rh-bg border border-rh-green/40
                            flex items-center justify-center shadow-[0_0_24px_rgba(0,200,5,0.25)]">
              <div className="text-center">
                <div className="text-rh-green font-bold text-3xl num leading-none">{pct}%</div>
                <div className="text-rh-gray text-[9px] uppercase tracking-[0.2em] mt-1">
                  {progress.current}/{progress.total}
                </div>
              </div>
            </div>

            {/* Decorative blip dots */}
            <div className="absolute top-[15%] right-[20%] w-1.5 h-1.5 bg-rh-green rounded-full animate-pulse"
                 style={{ animationDelay: '0.2s' }} />
            <div className="absolute bottom-[22%] right-[14%] w-1 h-1 bg-rh-green/70 rounded-full animate-pulse"
                 style={{ animationDelay: '0.7s' }} />
            <div className="absolute top-[28%] left-[18%] w-1 h-1 bg-rh-green/60 rounded-full animate-pulse"
                 style={{ animationDelay: '1.2s' }} />
            <div className="absolute bottom-[18%] left-[24%] w-1.5 h-1.5 bg-rh-green/80 rounded-full animate-pulse"
                 style={{ animationDelay: '0.4s' }} />
          </div>
        </div>

        {/* Current symbol */}
        <div className="text-center">
          <div className="text-[10px] uppercase tracking-[0.25em] text-rh-gray-2">Now scanning</div>
          <div className="text-2xl font-bold text-white num mt-1 h-8">
            {progress.symbol || '…'}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Scanned',       value: progress.current || 0,                                      color: 'text-white' },
            { label: 'Remaining',     value: Math.max(0, (progress.total||0) - (progress.current||0)),   color: 'text-rh-gray' },
            { label: 'Opportunities', value: found,                                                       color: 'text-rh-green' },
          ].map(s => (
            <div key={s.label} className="card p-3 text-center">
              <div className={`text-2xl font-bold num ${s.color}`}>{s.value}</div>
              <div className="text-[10px] text-rh-gray-2 mt-1 uppercase tracking-wider">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Live Log */}
        {log.length > 0 && (
          <div className="card overflow-hidden">
            <div className="px-4 py-2.5 border-b border-rh-border flex items-center justify-between">
              <span className="section-title">Live Log</span>
              <span className="text-[10px] text-rh-gray-2">{log.length} scanned</span>
            </div>
            <div className="divide-y divide-rh-border/40 max-h-64 overflow-y-auto">
              {log.slice().reverse().map((entry, i) => (
                <div key={`${entry.symbol}-${i}`} className="flex items-center justify-between px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs ${entry.status === 'done' ? 'text-rh-green' : 'text-rh-red'}`}>
                      {entry.status === 'done' ? '✓' : '✗'}
                    </span>
                    <span className="text-white font-semibold text-xs w-14">{entry.symbol}</span>
                  </div>
                  <span className={`text-xs ${entry.found > 0 ? 'text-rh-green' : 'text-rh-gray-3'}`}>
                    {entry.status === 'error' ? 'error' : entry.found > 0 ? `${entry.found} found` : '–'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-center gap-2 text-xs text-rh-gray pb-6">
          <svg className="w-3 h-3 animate-spin text-rh-green" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
          Running Monte Carlo simulations in real time…
        </div>
      </div>
    </div>
  )
}
