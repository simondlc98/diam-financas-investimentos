import { useState } from 'react'
import { formatNumber } from '../api/auth'

const dateLabel = iso => iso.split('-').reverse().join('/')
const pct = n => (n > 0 ? '+' : '') + formatNumber(n) + '%'
const colors = ['var(--ft-green)', '#82b8ff']

function PriceChart({ points, stocks }) {
  const [cursor, setCursor] = useState(null)
  const last = points.length - 1
  const index = cursor ?? last
  const lines = stocks.map((_, i) => points.map(row => (row[i + 1] / points[0][i + 1] - 1) * 100))
  const low = Math.min(-0.1, ...lines.flat())
  const high = Math.max(0.1, ...lines.flat())
  const x = i => i / last * 1000
  const y = value => 220 * (high - value) / (high - low)
  return (
    <div className="compare-plot">
      <div className="d-flex flex-wrap gap-3 align-items-center mb-3">
        {stocks.map(({ ticker }, i) => (
          <strong key={ticker} style={{ color: colors[i] }}>{ticker} {pct(lines[i][index])}</strong>
        ))}
        <small className="fintrack-muted ms-auto">{dateLabel(points[index][0])}</small>
      </div>
      <div className="compare-track">
        {[high, 0, low].map(value => (
          <span key={value} style={{ top: y(value) / 2.2 + '%' }}>{formatNumber(value, 1)}%</span>
        ))}
        <svg viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true">
          {[0, 55, 110, 165, 220].map(row => (
            <path key={row} d={'M0 ' + row + 'H1000'} stroke="var(--ft-border)" />
          ))}
          <path d={'M0 ' + y(0) + 'H1000'} stroke="var(--ft-gray)" strokeDasharray="5 6" />
          {lines.map((line, i) => (
            <polyline key={i} points={line.map((value, j) => x(j) + ',' + y(value)).join(' ')}
              fill="none" stroke={colors[i]} strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={'M' + x(index) + ' 0v220'} stroke="var(--ft-white)" opacity=".6" />
        </svg>
        <input type="range" min="0" max={last} value={index} aria-label="Explorar fechos diários"
          aria-valuetext={dateLabel(points[index][0]) + ' · ' + stocks.map((s, i) => s.ticker + ' ' + pct(lines[i][index])).join(', ')}
          onChange={event => setCursor(Number(event.target.value))}
          onPointerMove={event => {
            const rect = event.currentTarget.getBoundingClientRect()
            setCursor(Math.max(0, Math.min(last, Math.round(last * (event.clientX - rect.left) / rect.width))))
          }}
          onPointerLeave={() => setCursor(null)} onBlur={() => setCursor(null)} />
      </div>
      <div className="d-flex justify-content-between small fintrack-muted">
        <span>{dateLabel(points[0][0])}</span><span>{dateLabel(points[last][0])}</span>
      </div>
    </div>
  )
}

export default function ComparisonHistory({ stocks, history }) {
  const [period, setPeriod] = useState('12')
  if (!history) return (
    <p className="fintrack-muted">Histórico comum insuficiente para calcular o risco e o retorno. Os fundamentais estão disponíveis abaixo.</p>
  )
  const { start, correlation, metrics } = history.windows[period]
  const points = history.points.filter(row => row[0] >= start)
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
      <PriceChart key={period} points={points} stocks={stocks} />
      <div className="row g-3 mt-2">
        {stocks.map(({ ticker, name, currency }, i) => {
          const values = metrics[ticker]
          const close = points.at(-1)[i + 1]
          return (
            <div className="col-md-6" key={ticker}>
              <div className="compare-stats">
                <div className="d-flex justify-content-between gap-2 mb-1">
                  <strong style={{ color: colors[i] }}>{ticker}</strong>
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
