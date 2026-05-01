import { useState } from 'react'
import { apiUrl } from '../api'

function Field({ label, children }) {
  return (
    <div className="mb-3">
      <label className="label-base">{label}</label>
      {children}
    </div>
  )
}

function NumberInput({ value, onChange, min, max, step = 1, prefix, suffix }) {
  return (
    <div className="flex items-center gap-1.5">
      {prefix && <span className="text-rh-gray text-sm">{prefix}</span>}
      <input
        type="number"
        className="input-base"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={e => onChange(Number(e.target.value))}
      />
      {suffix && <span className="text-rh-gray text-sm">{suffix}</span>}
    </div>
  )
}

function RangeRow({ labelA, valueA, onChangeA, labelB, valueB, onChangeB, min, max, step = 1 }) {
  return (
    <div className="flex gap-2">
      <div className="flex-1">
        <label className="label-base">{labelA}</label>
        <input
          type="number"
          className="input-base"
          value={valueA}
          min={min}
          max={valueB}
          step={step}
          onChange={e => onChangeA(Number(e.target.value))}
        />
      </div>
      <div className="flex-1">
        <label className="label-base">{labelB}</label>
        <input
          type="number"
          className="input-base"
          value={valueB}
          min={valueA}
          max={max}
          step={step}
          onChange={e => onChangeB(Number(e.target.value))}
        />
      </div>
    </div>
  )
}

function Section({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-rh-border pb-4 mb-4">
      <button
        className="flex items-center justify-between w-full text-left mb-3"
        onClick={() => setOpen(o => !o)}
      >
        <span className="section-title">{title}</span>
        <svg
          className={`w-3.5 h-3.5 text-rh-gray-2 transition-transform ${open ? '' : '-rotate-90'}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && children}
    </div>
  )
}

export default function FilterPanel({ config, setConfig, onScan, scanning, onReset }) {
  const set = (key) => (val) => setConfig(prev => ({ ...prev, [key]: val }))

  const [checking, setChecking] = useState(false)
  const [rtResult, setRtResult] = useState(null)

  const checkRealtime = async () => {
    setChecking(true)
    setRtResult(null)
    try {
      const params = new URLSearchParams({ tradier_token: config.tradier_token })
      const res = await fetch(apiUrl(`/api/check-realtime?${params}`))
      const data = await res.json()
      setRtResult(data)
    } catch {
      setRtResult({ error: 'Request failed' })
    } finally {
      setChecking(false)
    }
  }

  return (
    <aside className="w-72 flex-none border-r border-rh-border flex flex-col overflow-hidden bg-rh-bg">
      <div className="flex-1 overflow-y-auto p-4">

        <Section title="Data Source">
          <Field label="Tradier Token (optional)">
            <input
              type="password"
              className="input-base"
              placeholder="Bearer token for real-time"
              value={config.tradier_token}
              onChange={e => set('tradier_token')(e.target.value)}
            />
          </Field>
          <button
            onClick={checkRealtime}
            disabled={checking}
            className="btn-ghost text-xs w-full mb-2"
          >
            {checking ? 'Checking…' : 'Test Quote Freshness'}
          </button>
          {rtResult && (
            <div className={`text-xs rounded-xl p-2.5 mt-1 border ${
              rtResult.error
                ? 'bg-rh-red/10 text-rh-red border-rh-red/20'
                : 'bg-rh-elevated text-white border-rh-border'
            }`}>
              {rtResult.error ? (
                rtResult.error
              ) : (
                <div className="space-y-0.5">
                  <div><span className="text-rh-gray">Symbol:</span> {rtResult.symbol}</div>
                  <div><span className="text-rh-gray">Last:</span> ${rtResult.last}</div>
                  <div><span className="text-rh-gray">Verdict:</span>{' '}
                    <span className={
                      rtResult.verdict === 'REAL-TIME' ? 'text-rh-green' :
                      rtResult.verdict === 'DELAYED' ? 'text-yellow-400' :
                      rtResult.verdict === 'YFINANCE_FALLBACK' ? 'text-yellow-500' :
                      'text-rh-gray'
                    }>{rtResult.verdict}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </Section>

        <Section title="Position Sizing">
          <Field label="Budget">
            <NumberInput value={config.budget} onChange={set('budget')} min={100} max={1000000} step={100} prefix="$" />
          </Field>
          <Field label="Scan Size (symbols)">
            <NumberInput value={config.scan_size} onChange={set('scan_size')} min={5} max={500} />
          </Field>
          <Field label="Show Top N Results">
            <NumberInput value={config.top_n} onChange={set('top_n')} min={5} max={50} />
          </Field>
        </Section>

        <Section title="Expiration">
          <RangeRow
            labelA="Min DTE" valueA={config.min_dte} onChangeA={set('min_dte')}
            labelB="Max DTE" valueB={config.max_dte} onChangeB={set('max_dte')}
            min={1} max={365}
          />
          <div className="mt-3">
            <Field label="Expirations per Symbol">
              <NumberInput value={config.expirations_to_check} onChange={set('expirations_to_check')} min={1} max={12} />
            </Field>
          </div>
        </Section>

        <Section title="Risk Policy">
          <Field label="Take Profit %">
            <NumberInput value={Math.round(config.tp * 100)} onChange={v => set('tp')(v / 100)} min={5} max={200} suffix="%" />
          </Field>
          <Field label="Stop Loss %">
            <NumberInput value={Math.round(config.sl * 100)} onChange={v => set('sl')(v / 100)} min={10} max={200} suffix="%" />
          </Field>
        </Section>

        <Section title="Liquidity Filters">
          <Field label="Max Bid-Ask Spread">
            <NumberInput value={Math.round(config.max_spread_pct * 100)} onChange={v => set('max_spread_pct')(v / 100)} min={1} max={50} suffix="%" />
          </Field>
          <Field label="Min Open Interest">
            <NumberInput value={config.min_oi} onChange={set('min_oi')} min={0} max={10000} />
          </Field>
          <Field label="Min Volume">
            <NumberInput value={config.min_vol} onChange={set('min_vol')} min={0} max={5000} />
          </Field>
          <Field label="Max Moneyness (ATM ±)">
            <NumberInput value={Math.round(config.max_moneyness * 100)} onChange={v => set('max_moneyness')(v / 100)} min={1} max={30} suffix="%" />
          </Field>
        </Section>

        <Section title="Monte Carlo" defaultOpen={false}>
          <Field label="Simulation Paths">
            <NumberInput value={config.mc_paths} onChange={set('mc_paths')} min={500} max={10000} step={500} />
          </Field>
          <p className="text-xs text-rh-gray">Higher = more accurate but slower. 1500 is a good balance.</p>
        </Section>

        <Section title="Universe" defaultOpen={false}>
          <Field label="Custom Tickers (optional)">
            <textarea
              className="input-base resize-none text-xs"
              rows={3}
              placeholder="AAPL,MSFT,NVDA,SPY&#10;(leave blank for default ~80 liquid names)"
              value={config.universe}
              onChange={e => set('universe')(e.target.value)}
            />
          </Field>
          <p className="text-xs text-rh-gray">Comma-separated. Blank uses the built-in liquid universe.</p>
        </Section>

      </div>

      {/* Sticky action bar */}
      <div className="flex-none border-t border-rh-border p-4 space-y-2">
        {!scanning ? (
          <button onClick={onScan} className="btn-primary w-full text-sm">
            Start Scan
          </button>
        ) : (
          <button onClick={onReset} className="w-full px-5 py-2.5 rounded-full text-sm font-medium border border-rh-red/30 text-rh-red hover:bg-rh-red/10 transition-all duration-150">
            Stop Scan
          </button>
        )}
        {onReset && !scanning && (
          <button onClick={onReset} className="btn-ghost w-full text-xs">
            Reset
          </button>
        )}
      </div>
    </aside>
  )
}
