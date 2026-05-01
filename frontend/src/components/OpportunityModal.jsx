import { useEffect } from 'react'

const fmt$ = (v) => v == null || isNaN(v) ? 'N/A' : `$${Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmt$0 = (v) => v == null || isNaN(v) ? 'N/A' : `$${Math.round(v).toLocaleString()}`
const fmtPct = (v) => v == null || isNaN(v) ? 'N/A' : `${(v * 100).toFixed(1)}%`
const fmtF = (v, d = 3) => v == null || isNaN(v) ? 'N/A' : Number(v).toFixed(d)
const fmtNum = (v) => v == null || isNaN(v) ? 'N/A' : Number(v).toLocaleString()

function Row({ label, value, highlight }) {
  return (
    <div className="flex justify-between items-center py-1.5 border-b border-rh-border/50">
      <span className="text-rh-gray text-xs">{label}</span>
      <span className={`text-xs font-semibold num ${highlight || 'text-white'}`}>{value}</span>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <div>
      <h4 className="section-title pt-3 pb-1">{title}</h4>
      <div>{children}</div>
    </div>
  )
}

function evColor(pct) {
  if (pct > 0.10) return 'text-rh-green'
  if (pct > 0.04) return 'text-rh-green-dim'
  if (pct > 0) return 'text-yellow-400'
  return 'text-rh-red'
}

export default function OpportunityModal({ opp, onClose, config }) {
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const copyTicket = () => {
    const text = [
      `BUY ${opp.contracts} contract(s)`,
      `${opp.symbol} ${opp.type} ${opp.expiration} $${opp.strike}`,
      `Limit: ${fmt$(opp.mid)} (mid)`,
      `TP: ${fmt$(opp.tp_price)} | SL: ${fmt$(opp.sl_price)}`,
      `EV: ${fmt$0(opp.ev_dollars)} (${fmtPct(opp.ev_return)}) | POP: ${fmtPct(opp.pop_tp)}`,
    ].join('\n')
    navigator.clipboard.writeText(text).catch(() => {})
  }

  const ev_color = evColor(opp.ev_return)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-rh-surface border border-rh-border rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-rh-border">
          <div className="flex items-center gap-3">
            <span className={`px-2.5 py-0.5 rounded-full text-sm font-semibold ${
              opp.type === 'CALL' ? 'badge-call' : 'badge-put'
            }`}>{opp.type}</span>
            <div>
              <span className="text-xl font-bold text-white">{opp.symbol}</span>
              <span className="text-rh-gray ml-2 text-sm num">${opp.strike?.toFixed(2)} · {opp.expiration} · {opp.dte}d</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={copyTicket} className="btn-secondary text-xs px-3 py-1.5">
              Copy Ticket
            </button>
            <button onClick={onClose} className="text-rh-gray hover:text-white text-lg leading-none ml-1 w-7 h-7 flex items-center justify-center rounded-full hover:bg-rh-elevated transition-colors">✕</button>
          </div>
        </div>

        {/* Modal body */}
        <div className="overflow-y-auto flex-1 p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

            {/* Left column */}
            <div className="space-y-4">
              <Section title="Contract">
                <Row label="Spot Price" value={fmt$(opp.spot)} />
                <Row label="Bid / Ask" value={`${fmt$(opp.bid)} / ${fmt$(opp.ask)}`} />
                <Row label="Mid" value={fmt$(opp.mid)} />
                <Row label="Spread" value={fmtPct(opp.spread_pct)} highlight={opp.spread_pct > 0.06 ? 'text-yellow-400' : undefined} />
                <Row label="Open Interest" value={fmtNum(opp.open_interest)} />
                <Row label="Volume" value={fmtNum(opp.volume)} />
                <Row label="Moneyness" value={fmtPct(opp.moneyness_abs)} />
              </Section>

              <Section title="Greeks">
                <Row label="IV" value={fmtPct(opp.iv)} />
                <Row label="Delta (Δ)" value={fmtF(opp.delta, 3)} />
                <Row label="Gamma (Γ)" value={fmtF(opp.gamma, 4)} />
                <Row label="Theta (Θ)" value={fmtF(opp.theta, 4)} highlight={opp.theta < -0.05 ? 'text-rh-red' : undefined} />
                <Row label="Vega (ν)" value={fmtF(opp.vega, 4)} />
              </Section>

              <Section title="Regime">
                <Row label="Bull Score" value={opp.regime_bull} highlight={opp.regime_bull >= 3 ? 'text-rh-green' : undefined} />
                <Row label="Bear Score" value={opp.regime_bear} highlight={opp.regime_bear >= 3 ? 'text-rh-red' : undefined} />
                <Row label="Vol Regime" value={opp.regime_vol} />
                {opp.regime_summary && (
                  <div className="mt-2 text-xs text-rh-gray leading-relaxed">
                    {opp.regime_summary.split(' | ').map((s, i) => (
                      <div key={i} className="flex gap-1.5 py-0.5">
                        <span className="text-rh-gray-2">·</span>
                        <span>{s}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            </div>

            {/* Right column */}
            <div className="space-y-4">
              <Section title="Trade Plan">
                <div className="bg-rh-elevated border border-rh-border rounded-xl p-3 mb-3">
                  <div className="text-xs text-rh-gray mb-0.5">Buy</div>
                  <div className="text-lg font-bold text-white">
                    {opp.contracts} contract{opp.contracts !== 1 ? 's' : ''} @ <span className="num">{fmt$(opp.mid)}</span>
                  </div>
                  <div className="text-xs text-rh-gray">Total cost: <span className="text-white num">{fmt$0(opp.total_cost)}</span></div>
                </div>
                <Row label="Take Profit Target" value={fmt$(opp.tp_price)} highlight="text-rh-green" />
                <Row label="TP Profit" value={`${fmt$0(opp.tp_profit)} (${fmtPct(opp.tp_return)})`} highlight="text-rh-green" />
                <Row label="Stop Loss Target" value={fmt$(opp.sl_price)} highlight="text-rh-red" />
                <Row label="Eval Horizon" value={`${opp.exit_days} days`} />
                <Row label="Est. Exit Date" value={opp.exit_date} />
              </Section>

              <Section title="Monte Carlo Model">
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {[
                    { label: 'POP(TP)', value: fmtPct(opp.pop_tp), color: opp.pop_tp > 0.35 ? 'text-rh-green' : 'text-yellow-400' },
                    { label: 'POP(SL)', value: fmtPct(opp.pop_sl), color: 'text-rh-red' },
                    { label: 'No-Hit', value: fmtPct(opp.pop_no_hit), color: 'text-rh-gray' },
                  ].map(s => (
                    <div key={s.label} className="bg-rh-elevated border border-rh-border rounded-xl p-2 text-center">
                      <div className={`text-sm font-bold num ${s.color}`}>{s.value}</div>
                      <div className="text-xs text-rh-gray">{s.label}</div>
                    </div>
                  ))}
                </div>
                <Row label="Expected Value $" value={fmt$0(opp.ev_dollars)} highlight={ev_color} />
                <Row label="Expected Value %" value={fmtPct(opp.ev_return)} highlight={ev_color} />
                <Row label="Score" value={fmtF(opp.score, 1)} />
              </Section>

              <Section title="BS Exit Price Distribution">
                <Row label="Mean" value={fmt$(opp.bs_mean)} />
                <Row label="P10 (low case)" value={fmt$(opp.bs_p10)} highlight="text-rh-red" />
                <Row label="P90 (high case)" value={fmt$(opp.bs_p90)} highlight="text-rh-green" />
                <Row label="MC Drift (μ)" value={fmtF(opp.mc_mu, 3)} />
                <Row label="MC Sigma (σ)" value={fmtF(opp.mc_sigma, 3)} />
              </Section>

              {opp.flags && opp.flags.length > 0 && (
                <Section title="Flags">
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {opp.flags.split(',').filter(Boolean).map(f => (
                      <span key={f} className="bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-2 py-0.5 rounded-full text-xs">
                        {f}
                      </span>
                    ))}
                  </div>
                </Section>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-rh-border">
          <p className="text-xs text-rh-gray-2">
            Model estimates only · Not financial advice · Validate quotes before placing orders
          </p>
        </div>
      </div>
    </div>
  )
}
