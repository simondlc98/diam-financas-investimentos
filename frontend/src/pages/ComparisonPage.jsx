import { useEffect, useState } from 'react'
import { Button, Container, Spinner } from 'reactstrap'
import { compareStocks, formatNumber, getMarketSuggestions } from '../api/auth'
import AppNavbar from '../components/AppNavbar'
import ComparisonHistory from '../components/ComparisonHistory'
import './comparison.css'

const METRICS = [
  { key: 'pe_ratio', label: 'P/E', description: 'Preço por ação / lucro por ação' },
  { key: 'market_cap', label: 'Capitalização bolsista', description: 'Valor de mercado das ações' },
  { key: 'ebitda', label: 'EBITDA', description: 'Resultado antes de juros, impostos, depreciações e amortizações' },
  { key: 'enterprise_value', label: 'Enterprise Value', description: 'Valor total da empresa' },
]
const SYMBOL_PATTERN = /^[A-Z0-9.\-^=]{1,20}$/

function metricValue(stock, key) {
  const value = stock[key]
  if (value == null) return <span className="fintrack-muted">Indisponível</span>
  if (key === 'pe_ratio') return formatNumber(value)
  return <>{formatNumber(value, 0)} {stock.currency && <small>{stock.currency}</small>}</>
}

export default function ComparisonPage(props) {
  const [tickerA, setTickerA] = useState('')
  const [tickerB, setTickerB] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [comparison, setComparison] = useState(null)
  const stocks = comparison?.stocks
  const [portfolio, setPortfolio] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getMarketSuggestions()
      .then(data => {
        if (!active) return
        const own = data.portfolio_stocks || []
        setPortfolio(own)
        setSuggestions([...own, ...(data.suggestions || []).filter(item =>
          item.asset_type === 'stock' && !own.some(stock => stock.ticker === item.ticker)
        )])
      })
      .catch(() => {})
    return () => { active = false }
  }, [])

  async function submit(event) {
    event.preventDefault()
    const first = tickerA.trim().toUpperCase()
    const second = tickerB.trim().toUpperCase()
    setError('')
    setComparison(null)
    if (!SYMBOL_PATTERN.test(first) || !SYMBOL_PATTERN.test(second)) {
      setError('Indica dois símbolos de ações válidos.')
      return
    }
    if (first === second) {
      setError('Seleciona duas ações diferentes.')
      return
    }

    setLoading(true)
    try {
      const result = await compareStocks(first, second)
      setComparison(result)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <AppNavbar {...props} />
      <Container tag="main" className="py-4 py-md-5">
        <h1 className="fintrack-headline mb-2">Comparador de ações</h1>
        <p className="fintrack-muted mb-4">Compara a evolução, o risco e os indicadores fundamentais de duas ações.</p>
        <form className="fintrack-card p-3 p-md-4 mb-4" onSubmit={submit}>
          <div className="row g-3 align-items-end">
            <div className="col-12 col-md">
              <label htmlFor="ticker-a" className="form-label">Primeira ação</label>
              <input id="ticker-a" list="stock-suggestions" className="form-control fintrack-input"
                placeholder="Ex.: AAPL" value={tickerA} onChange={event => { setTickerA(event.target.value); setComparison(null) }}
                maxLength={20} autoComplete="off" disabled={loading} />
            </div>
            <div className="col-12 col-md">
              <label htmlFor="ticker-b" className="form-label">Segunda ação</label>
              <input id="ticker-b" list="stock-suggestions" className="form-control fintrack-input"
                placeholder="Ex.: MSFT" value={tickerB} onChange={event => { setTickerB(event.target.value); setComparison(null) }}
                maxLength={20} autoComplete="off" disabled={loading} />
            </div>
            <datalist id="stock-suggestions">
              {suggestions.map(item => <option key={item.ticker} value={item.ticker}>{item.name}</option>)}
            </datalist>
            <div className="col-12 col-md-auto d-grid">
              <Button type="submit" className="fintrack-btn-primary" disabled={loading}>Comparar</Button>
            </div>
          </div>
          <div className="d-flex align-items-center flex-wrap gap-2 mt-3">
            <small className="fintrack-muted">{portfolio.length ? 'Na tua carteira' : 'Sugestões'}</small>
            {(portfolio.length ? portfolio : suggestions.slice(0, 5)).map(({ ticker }) => (
              <button type="button" className="btn btn-sm fintrack-btn-outline" key={ticker}
                disabled={loading} onClick={() => {
                  if (!tickerA || tickerB) {
                    setTickerA(ticker)
                    setTickerB('')
                  } else if (ticker !== tickerA.toUpperCase()) setTickerB(ticker)
                  setComparison(null)
                  setError('')
                }}>{ticker}</button>
            ))}
          </div>
        </form>

        {loading && <p role="status"><Spinner size="sm" className="me-2" />A consultar dados de mercado…</p>}
        {error && <p role="alert" className="fintrack-card fintrack-red p-3">{error}</p>}

        {stocks && <ComparisonHistory stocks={stocks} history={comparison.history} />}
        {stocks && (
          <section className="fintrack-card p-3 p-md-4">
            <h2 className="h5 mb-3">Indicadores fundamentais</h2>
            <div className="table-responsive">
              <table className="comparison-table">
                <thead>
                  <tr>
                    <th scope="col">Indicador</th>
                    {stocks.map(stock => (
                      <th scope="col" key={stock.ticker}>
                        <strong className="fintrack-green d-block">{stock.ticker}</strong>
                        <small className="fintrack-muted fw-normal">{stock.name}</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {METRICS.map(metric => (
                    <tr key={metric.key}>
                      <th scope="row">
                        {metric.label}
                        <small className="fintrack-muted fw-normal d-block">{metric.description}</small>
                      </th>
                      {stocks.map(stock => <td key={stock.ticker}>{metricValue(stock, metric.key)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small className="fintrack-muted d-block mt-3">Os valores monetários são apresentados na moeda indicada pelo fornecedor de dados.</small>
          </section>
        )}
      </Container>
    </>
  )
}
