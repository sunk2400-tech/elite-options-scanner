import { useState, useRef, useCallback } from 'react'
import FilterPanel from './components/FilterPanel'
import ScanProgress from './components/ScanProgress'
import ResultsTable from './components/ResultsTable'
import OpportunityModal from './components/OpportunityModal'
import { apiUrl } from './api'

const DEFAULT_CONFIG = {
  budget: 2500,
  scan_size: 50,
  top_n: 15,
  min_dte: 7,
  max_dte: 60,
  expirations_to_check: 6,
  max_spread_pct: 0.08,
  min_oi: 200,
  min_vol: 20,
  max_moneyness: 0.08,
  tp: 0.25,
  sl: 0.50,
  mc_paths: 1500,
  universe: '',
  tradier_token: '',
}

export default function App() {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [scanState, setScanState] = useState('idle') // idle | scanning | done | error
  const [progress, setProgress] = useState({ current: 0, total: 0, symbol: '' })
  const [scanLog, setScanLog] = useState([])
  const [results, setResults] = useState([])
  const [totalFound, setTotalFound] = useState(0)
  const [errorMsg, setErrorMsg] = useState('')
  const [selectedOpp, setSelectedOpp] = useState(null)
  const esRef = useRef(null)

  const startScan = useCallback(async () => {
    if (esRef.current) esRef.current.close()

    setScanState('scanning')
    setProgress({ current: 0, total: 0, symbol: '' })
    setScanLog([])
    setResults([])
    setTotalFound(0)
    setErrorMsg('')

    try {
      const res = await fetch(apiUrl('/api/scan/start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      })
      if (!res.ok) throw new Error(`Server error: ${res.status}`)
      const { scan_id } = await res.json()

      const es = new EventSource(apiUrl(`/api/scan/${scan_id}/stream`))
      esRef.current = es

      es.onmessage = (e) => {
        const msg = JSON.parse(e.data)
        if (msg.type === 'progress') {
          setProgress({ current: msg.current, total: msg.total, symbol: msg.symbol })
        } else if (msg.type === 'symbol_done') {
          setScanLog(prev => [{ symbol: msg.symbol, found: msg.found, status: 'done' }, ...prev.slice(0, 49)])
        } else if (msg.type === 'symbol_error') {
          setScanLog(prev => [{ symbol: msg.symbol, found: 0, status: 'error' }, ...prev.slice(0, 49)])
        } else if (msg.type === 'done') {
          setResults(msg.results)
          setTotalFound(msg.total_found)
          setScanState('done')
          es.close()
        } else if (msg.type === 'error') {
          setErrorMsg(msg.message)
          setScanState('error')
          es.close()
        }
      }

      es.onerror = () => {
        if (scanState !== 'done') {
          setScanState('error')
          setErrorMsg('Connection to backend lost. Is the API server running?')
        }
        es.close()
      }
    } catch (err) {
      setScanState('error')
      setErrorMsg(err.message)
    }
  }, [config])

  const reset = () => {
    if (esRef.current) esRef.current.close()
    setScanState('idle')
  }

  return (
    <div className="h-screen flex flex-col bg-slate-950 overflow-hidden">
      {/* Header */}
      <header className="flex-none border-b border-slate-800 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 bg-emerald-500 rounded flex items-center justify-center flex-none">
            <svg className="w-4 h-4 text-slate-950" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </div>
          <span className="font-semibold text-slate-100 tracking-tight">ELITE SCANNER</span>
          <span className="text-slate-600 text-xs hidden sm:inline">EV-positive options intelligence</span>
        </div>
        <div className="flex items-center gap-4 text-xs">
          {config.tradier_token ? (
            <span className="text-emerald-400">● Tradier (real-time)</span>
          ) : (
            <span className="text-yellow-500">● yfinance (delayed)</span>
          )}
          {scanState === 'done' && (
            <span className="text-slate-400">
              {totalFound} opportunities found
            </span>
          )}
        </div>
      </header>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        <FilterPanel
          config={config}
          setConfig={setConfig}
          onScan={startScan}
          scanning={scanState === 'scanning'}
          onReset={scanState !== 'idle' ? reset : undefined}
        />

        <main className="flex-1 overflow-auto">
          {scanState === 'idle' && <IdleScreen />}
          {scanState === 'scanning' && (
            <ScanProgress progress={progress} log={scanLog} config={config} />
          )}
          {scanState === 'done' && (
            <ResultsTable
              results={results}
              totalFound={totalFound}
              topN={config.top_n}
              onSelect={setSelectedOpp}
              onRescan={reset}
            />
          )}
          {scanState === 'error' && (
            <div className="flex flex-col items-center justify-center h-full gap-4 p-8 text-center">
              <div className="text-3xl">⚠️</div>
              <h2 className="text-lg font-semibold text-red-400">Scan Failed</h2>
              <p className="text-slate-400 text-sm max-w-md">{errorMsg}</p>
              <button onClick={reset} className="btn-ghost mt-2">Try Again</button>
            </div>
          )}
        </main>
      </div>

      {selectedOpp && (
        <OpportunityModal opp={selectedOpp} onClose={() => setSelectedOpp(null)} config={config} />
      )}
    </div>
  )
}

function IdleScreen() {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-10 p-10 text-center">
      <div className="space-y-3">
        <div className="w-14 h-14 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center justify-center mx-auto">
          <svg className="w-7 h-7 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 15.803 7.5 7.5 0 0016.803 15.803z" />
          </svg>
        </div>
        <h2 className="text-xl font-semibold text-slate-100">Ready to Scan</h2>
        <p className="text-slate-400 text-sm max-w-sm">
          Configure your parameters in the sidebar, then click <strong className="text-slate-300">Start Scan</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl w-full">
        {[
          { icon: '📊', title: 'Monte Carlo EV', desc: 'Simulates price paths to estimate expected value under your TP/SL policy.' },
          { icon: '📈', title: 'Regime Alignment', desc: 'Multi-factor technical scoring ensures directional alignment before ranking.' },
          { icon: '💧', title: 'Liquidity Filters', desc: 'Hard filters on spread, OI, and volume ensure only tradable contracts appear.' },
        ].map(c => (
          <div key={c.title} className="card p-4 text-left">
            <div className="text-xl mb-2">{c.icon}</div>
            <div className="text-sm font-semibold text-slate-200 mb-1">{c.title}</div>
            <div className="text-xs text-slate-500 leading-relaxed">{c.desc}</div>
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-600">
        For research only. Not financial advice. Run during market hours for best results.
      </p>
    </div>
  )
}
