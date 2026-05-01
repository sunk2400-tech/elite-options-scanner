import { useState, useRef, useCallback } from 'react'
import FilterPanel from './components/FilterPanel'
import ScanProgress from './components/ScanProgress'
import ResultsTable from './components/ResultsTable'
import OpportunityModal from './components/OpportunityModal'
import FlowScanner from './components/FlowScanner'
import HeatMap from './components/HeatMap'
import { apiUrl } from './api'

const DEFAULT_CONFIG = {
  budget: 2500, scan_size: 50, top_n: 15,
  min_dte: 7, max_dte: 60, expirations_to_check: 6,
  max_spread_pct: 0.08, min_oi: 200, min_vol: 20,
  max_moneyness: 0.08, tp: 0.25, sl: 0.50,
  mc_paths: 1500, universe: '', tradier_token: '',
}

const TABS = [
  { id: 'scanner', label: 'Scanner' },
  { id: 'flow',    label: 'Flow' },
  { id: 'heatmap', label: 'Heat Map' },
]

export default function App() {
  const [tab, setTab] = useState('scanner')
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [scanState, setScanState] = useState('idle')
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
    setScanLog([]); setResults([]); setTotalFound(0); setErrorMsg('')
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
        if (msg.type === 'progress') setProgress({ current: msg.current, total: msg.total, symbol: msg.symbol })
        else if (msg.type === 'symbol_done') setScanLog(p => [{ symbol: msg.symbol, found: msg.found, status: 'done' }, ...p.slice(0, 49)])
        else if (msg.type === 'symbol_error') setScanLog(p => [{ symbol: msg.symbol, found: 0, status: 'error' }, ...p.slice(0, 49)])
        else if (msg.type === 'done') { setResults(msg.results); setTotalFound(msg.total_found); setScanState('done'); es.close() }
        else if (msg.type === 'error') { setErrorMsg(msg.message); setScanState('error'); es.close() }
      }
      es.onerror = () => { setScanState('error'); setErrorMsg('Connection to backend lost.'); es.close() }
    } catch (err) { setScanState('error'); setErrorMsg(err.message) }
  }, [config])

  const reset = () => { if (esRef.current) esRef.current.close(); setScanState('idle') }

  return (
    <div className="h-screen flex flex-col bg-rh-bg overflow-hidden">
      {/* Header */}
      <header className="flex-none border-b border-rh-border px-6 h-14 flex items-center justify-between bg-rh-bg">
        <div className="flex items-center gap-6">
          {/* Logo */}
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-rh-green rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4 text-black" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            </div>
            <span className="text-sm font-bold text-white tracking-tight">Elite Scanner</span>
          </div>

          {/* Tabs */}
          <nav className="flex items-center gap-1">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all duration-150 ${
                  tab === t.id
                    ? 'bg-rh-elevated text-white border border-rh-line'
                    : 'text-rh-gray hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Status */}
        <div className="flex items-center gap-4 text-xs">
          {tab === 'scanner' && scanState === 'done' && (
            <span className="text-rh-green font-semibold">{totalFound} opportunities</span>
          )}
          <div className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${config.tradier_token ? 'bg-rh-green' : 'bg-yellow-500'}`} />
            <span className="text-rh-gray">{config.tradier_token ? 'Live data' : 'Delayed data'}</span>
          </div>
        </div>
      </header>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {tab === 'scanner' && (
          <FilterPanel config={config} setConfig={setConfig} onScan={startScan}
            scanning={scanState === 'scanning'} onReset={scanState !== 'idle' ? reset : undefined} />
        )}

        <main className="flex-1 overflow-auto">
          {tab === 'scanner' && (
            <>
              {scanState === 'idle'     && <IdleScreen onScan={startScan} />}
              {scanState === 'scanning' && <ScanProgress progress={progress} log={scanLog} config={config} />}
              {scanState === 'done'     && <ResultsTable results={results} totalFound={totalFound} topN={config.top_n} onSelect={setSelectedOpp} onRescan={reset} />}
              {scanState === 'error'    && (
                <div className="flex flex-col items-center justify-center h-full gap-4 text-center p-8">
                  <div className="w-12 h-12 bg-rh-red/10 rounded-2xl flex items-center justify-center mx-auto">
                    <svg className="w-6 h-6 text-rh-red" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                    </svg>
                  </div>
                  <h2 className="text-base font-semibold text-white">Scan Failed</h2>
                  <p className="text-rh-gray text-sm max-w-sm">{errorMsg}</p>
                  <button onClick={reset} className="btn-secondary mt-2">Try Again</button>
                </div>
              )}
            </>
          )}
          {tab === 'flow'    && <FlowScanner />}
          {tab === 'heatmap' && <HeatMap />}
        </main>
      </div>

      {selectedOpp && <OpportunityModal opp={selectedOpp} onClose={() => setSelectedOpp(null)} config={config} />}
    </div>
  )
}

function IdleScreen({ onScan }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-10 p-10 text-center">
      <div className="space-y-5">
        <div className="w-14 h-14 bg-rh-elevated border border-rh-border rounded-2xl flex items-center justify-center mx-auto">
          <svg className="w-7 h-7 text-rh-green" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 15.803 7.5 7.5 0 0016.803 15.803z" />
          </svg>
        </div>
        <div>
          <h2 className="text-2xl font-bold text-white">Ready to Scan</h2>
          <p className="text-rh-gray text-sm mt-2 max-w-xs mx-auto">Configure your filters and run the scanner to find EV-positive options setups.</p>
        </div>
        <button onClick={onScan} className="btn-primary px-8">Start Scan</button>
      </div>

      <div className="grid grid-cols-3 gap-3 max-w-2xl w-full">
        {[
          { title: 'Monte Carlo EV', desc: 'Simulates 1,500+ price paths to estimate expected value under your TP/SL policy.' },
          { title: 'Regime Filter', desc: 'Multi-factor technical scoring ensures directional alignment before ranking.' },
          { title: 'Liquidity Gate', desc: 'Hard filters on spread, OI, and volume — only tradable contracts make the cut.' },
        ].map(c => (
          <div key={c.title} className="card p-4 text-left">
            <div className="text-sm font-semibold text-white mb-1.5">{c.title}</div>
            <div className="text-xs text-rh-gray leading-relaxed">{c.desc}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-rh-gray-2">Research only · Not financial advice · Run during market hours for best results</p>
    </div>
  )
}
