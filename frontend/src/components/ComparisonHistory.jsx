import { useState } from 'react'
import { formatNumber } from '../api/auth'
import { COMPARISON_COLORS } from '../utils/constants'
import { TradingViewComparisonChart } from './TradingViewWidget'

const pct = n => (n > 0 ? '+' : '') + formatNumber(n) + '%'

export default function ComparisonHistory({ stocks, history }) {

  const [period, setPeriod] = useState('12')
  if (!history) return (
    <p className="fintrack-muted">Histórico comum insuficiente para calcular o risco e o retorno. Os fundamentais estão disponíveis abaixo.</p>
  )
  const { start, correlation, metrics } = history.windows[period]
  const points = history.points.filter(row => row[0] >= start)
  const chartSymbols = stocks.map(s => s.tradingview_symbol || s.ticker)

  return (
    <section className="fintrack-card p-3 p-md-4 mb-4">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
        <div>
          <h2 className="h5 mb-1">Rentabilidade acumulada</h2>
          <small className="fintrack-muted">{points.length} fechos · Variação desde o início do período</small>
        </div>
        <div className="compare-periods" role="group" aria-label="Período">
          {Object.keys(history.windows).map(key => (
            <button type="button" key={key} aria-pressed={key === period} onClick={() => setPeriod(key)}>
              {key}M
            </button>
          ))}
        </div>
      </div>
      {history.stale && <p className="text-warning small">O último fecho comum tem mais de três dias.</p>}
      <div className="mb-3">
        <TradingViewComparisonChart symbols={chartSymbols} range={`${period}M`} />
      </div>
      <div className="row g-3 mt-2">
        {stocks.map(({ ticker, name, currency }, i) => {
          const values = metrics[ticker]
          const close = points.at(-1)[i + 1]
          return (
            <div className="col-md-6" key={ticker}>
              <div className="compare-stats">
                <div className="d-flex justify-content-between gap-2 mb-1">
                  <strong style={{ color: COMPARISON_COLORS[i] }}>{ticker}</strong>
                  <strong>{pct((close / points[0][i + 1] - 1) * 100)}</strong>
                </div>
                <small className="fintrack-muted">{name} · Fecho {formatNumber(close)} {currency}</small>
                <dl>
                  <dt>Retorno médio anualizado</dt><dd>{pct(values.annual_return)}</dd>
                  <dt>Volatilidade anualizada</dt><dd>{formatNumber(values.volatility)}%</dd>
                  <dt>Índice de Sharpe</dt><dd>{values.sharpe == null ? '—' : formatNumber(values.sharpe, 3)}</dd>
                  <dt>Queda máxima desde um pico</dt><dd>{pct(values.drawdown)}</dd>
                </dl>
              </div>
            </div>
          )
        })}
      </div>
      <p className="mt-3 mb-2">Correlação diária <strong>{correlation == null ? 'indisponível' : formatNumber(correlation, 3)}</strong></p>
      <small className="fintrack-muted">Mesmos fechos diários do otimizador, no intervalo comum às duas ações.
        O cálculo anualiza a média e a volatilidade dos retornos diários com 252 sessões e usa uma taxa sem risco de 0%.
        Os retornos são históricos, sem conversão cambial.</small>
    </section>
  )
}
