import { useEffect, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  ButtonGroup,
  Card,
  CardBody,
  CardHeader,
  Col,
  Progress,
  Row,
  Spinner,
  Table,
} from 'reactstrap'
import { getPortfolioOptimization } from '../api/auth'

const ACTION_COLORS = {
  Reforçar: 'success',
  Reduzir: 'warning',
  Manter: 'secondary',
  Sugerido: 'info',
}

function MonteCarloPanel({ riskProfile, assetCount }) {
  const [mode, setMode] = useState('auto')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getPortfolioOptimization(mode)
      .then((res) => {
        if (active) {
          setData(res)
          setError('')
        }
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [riskProfile, mode, assetCount])

  function handleModeChange(nextMode) {
    if (nextMode === mode) return
    setLoading(true)
    setMode(nextMode)
  }

  return (
    <Card className="fintrack-card mt-4">
      <CardHeader className="bg-transparent border-bottom px-4 py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div>
          <div className="fintrack-label mb-1">OTIMIZAÇÃO MONTE CARLO (AÇÕES)</div>
          <div className="fw-semibold">
            {data ? data.risk_label : 'Sugestões alinhadas ao teu perfil de risco'}
          </div>
        </div>
        <ButtonGroup size="sm">
          <Button
            className={mode === 'auto' ? 'fintrack-btn-primary' : 'fintrack-btn-outline'}
            onClick={() => handleModeChange('auto')}
          >
            Auto
          </Button>
          <Button
            className={mode === 'suggestions' ? 'fintrack-btn-primary' : 'fintrack-btn-outline'}
            onClick={() => handleModeChange('suggestions')}
          >
            Sugestões de mercado
          </Button>
        </ButtonGroup>
      </CardHeader>

      <CardBody className="px-4 py-4">
        {error && <Alert color="warning" className="py-2 small">{error}</Alert>}

        {loading ? (
          <div className="text-center py-4">
            <Spinner className="fintrack-green" />
            <div className="fintrack-muted small mt-2">
              A correr simulação de Monte Carlo (3000 portfólios + t-Student)...
            </div>
          </div>
        ) : (
          data && (
            <>
              <div className="fintrack-muted small mb-3">
                {data.source === 'portfolio'
                  ? `Baseado nas tuas ${data.tickers_count} ações em portfólio (${data.num_portfolios} simulações).`
                  : `Tens ${data.user_stock_count} ação(ões) no portfólio — a mostrar alocação sugerida com ${data.tickers_count} ações diversificadas (${data.num_portfolios} simulações).`}
              </div>

              <Row className="g-3 mb-4">
                <Col xs="12" md="4">
                  <Card className="fintrack-card h-100">
                    <CardBody className="px-3 py-3">
                      <div className="fintrack-muted small">Retorno Esperado (Ano)</div>
                      <h4
                        className={`mt-1 mb-0 ${
                          data.recommended.expected_return_pct >= 0
                            ? 'fintrack-green'
                            : 'fintrack-red'
                        }`}
                      >
                        {data.recommended.expected_return_pct >= 0 ? '+' : ''}
                        {data.recommended.expected_return_pct}%
                      </h4>
                    </CardBody>
                  </Card>
                </Col>
                <Col xs="12" md="4">
                  <Card className="fintrack-card h-100">
                    <CardBody className="px-3 py-3">
                      <div className="fintrack-muted small">Volatilidade Anual</div>
                      <h4 className="mt-1 mb-0">
                        {data.recommended.volatility_pct}%
                      </h4>
                    </CardBody>
                  </Card>
                </Col>
                <Col xs="12" md="4">
                  <Card className="fintrack-card h-100">
                    <CardBody className="px-3 py-3">
                      <div className="fintrack-muted small">Sharpe Ratio</div>
                      <h4 className="mt-1 mb-0 fintrack-blue">
                        {data.recommended.sharpe}
                      </h4>
                    </CardBody>
                  </Card>
                </Col>
              </Row>

              <Table responsive hover className="fintrack-table mb-4">
                <thead>
                  <tr>
                    <th>Ação</th>
                    <th style={{ width: '40%' }}>Peso Sugerido</th>
                    {data.source === 'portfolio' && <th>Peso Atual</th>}
                    <th className="text-end">Sugestão</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recommended.allocations.map((row) => (
                    <tr key={row.ticker}>
                      <td className="fw-bold">{row.ticker}</td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <Progress
                            value={row.suggested_weight_pct}
                            color="success"
                            style={{ height: '6px', flex: 1 }}
                          />
                          <span className="small fw-semibold">
                            {row.suggested_weight_pct}%
                          </span>
                        </div>
                      </td>
                      {data.source === 'portfolio' && (
                        <td className="fintrack-muted small">
                          {row.current_weight_pct}%
                        </td>
                      )}
                      <td className="text-end">
                        <Badge color={ACTION_COLORS[row.action] || 'secondary'}>
                          {row.action}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>

              {data.simulation && (
                <Card
                  className="fintrack-card"
                  style={{ borderColor: 'rgba(181, 248, 107, 0.25)' }}
                >
                  <CardBody className="px-3 py-3">
                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                      <div className="fintrack-label">
                        PROJEÇÃO A 1 ANO (T-STUDENT · {data.simulation.simulations} CENÁRIOS)
                      </div>
                      <span className="fintrack-muted small">
                        Capital base: <strong className="text-white">{data.simulation.initial_capital}</strong>
                      </span>
                    </div>
                    <Row className="g-3">
                      <Col xs="6" md="3">
                        <div className="fintrack-muted small">Pessimista (P10)</div>
                        <div className="fw-bold">{data.simulation.p10}</div>
                      </Col>
                      <Col xs="6" md="3">
                        <div className="fintrack-muted small">Mediana (P50)</div>
                        <div className="fw-bold fintrack-green">{data.simulation.p50}</div>
                      </Col>
                      <Col xs="6" md="3">
                        <div className="fintrack-muted small">Otimista (P90)</div>
                        <div className="fw-bold fintrack-blue">{data.simulation.p90}</div>
                      </Col>
                      <Col xs="6" md="3">
                        <div className="fintrack-muted small">Prob. de Lucro</div>
                        <div className="fw-bold">{data.simulation.prob_profit_pct}%</div>
                      </Col>
                    </Row>
                  </CardBody>
                </Card>
              )}
            </>
          )
        )}
      </CardBody>
    </Card>
  )
}

export default MonteCarloPanel
