import { useEffect, useState } from 'react'
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  Col,
  Progress,
  Row,
  Spinner,
  Table,
} from 'reactstrap'
import {
  formatDate,
  formatNumber,
  formatTicker,
  getPortfolioOptimization,
} from '../api/auth'

const ACTION_COLORS = {
  'Acima do atual': 'success',
  'Abaixo do atual': 'warning',
  'Em linha': 'secondary',
  Simulado: 'info',
}

function MonteCarloPanel({ riskProfile, assetCount }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    // Backend reads the persisted risk_profile; re-fetch when riskProfile or assetCount changes
    getPortfolioOptimization()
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
  }, [riskProfile, assetCount])

  if (data && !data.available) {
    return null
  }

  if (loading) {
    return (
      <Card className="fintrack-card mt-4">
        <CardBody className="px-4 py-4 text-center">
          <Spinner size="sm" className="fintrack-green me-2" />
          <span className="fintrack-muted small">A calcular distribuição recomendada...</span>
        </CardBody>
      </Card>
    )
  }

  if (error) {
    return (
      <Alert color="warning" className="mt-4 py-2 small">
        {error}
      </Alert>
    )
  }

  if (!data?.available) {
    return null
  }

  return (
    <Card className="fintrack-card mt-4">
      <CardHeader className="bg-transparent border-bottom px-4 py-3">
        <div className="fintrack-label mb-1">SUGESTÃO DE CARTEIRA</div>
        <div className="fw-semibold">Distribuição recomendada</div>
      </CardHeader>

      <CardBody className="px-4 py-4">
        {data.history_stale && (
          <Alert color="warning" className="py-2 small mb-3">
            Os dados históricos estão desatualizados (última data:{' '}
            {formatDate(data.history_last_date)}). Clica em{' '}
            <strong>Atualizar cotações</strong> no dashboard para sincronizar o histórico.
          </Alert>
        )}
        <div className="fintrack-muted small mb-3">
          Baseado nas tuas {data.tickers_count} ações em carteira (histórico de{' '}
          {formatDate(data.history_start_date)} até {formatDate(data.history_last_date)}
          {data.history_truncated_by
            ? ` · janela limitada por ${formatTicker(data.history_truncated_by)}`
            : ''}
          ).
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
                  {formatNumber(data.recommended.expected_return_pct)}%
                </h4>
              </CardBody>
            </Card>
          </Col>
          <Col xs="12" md="4">
            <Card className="fintrack-card h-100">
              <CardBody className="px-3 py-3">
                <div className="fintrack-muted small">Oscilação Anual</div>
                <h4 className="mt-1 mb-0">
                  {formatNumber(data.recommended.volatility_pct)}%
                </h4>
              </CardBody>
            </Card>
          </Col>
          <Col xs="12" md="4">
            <Card className="fintrack-card h-100">
              <CardBody className="px-3 py-3">
                <div className="fintrack-muted small">Índice Retorno / Risco</div>
                <h4 className="mt-1 mb-0 fintrack-blue">
                  {formatNumber(data.recommended.sharpe, 3)}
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
              <th>Peso Atual</th>
              <th className="text-end">Sugestão</th>
            </tr>
          </thead>
          <tbody>
            {data.recommended.allocations.map((row) => (
              <tr key={row.ticker}>
                <td className="fw-bold">{formatTicker(row.ticker)}</td>
                <td>
                  <div className="d-flex align-items-center gap-2">
                    <Progress
                      value={row.suggested_weight_pct}
                      color="success"
                      style={{ height: '6px', flex: 1 }}
                    />
                    <span className="small fw-semibold">
                      {formatNumber(row.suggested_weight_pct)}%
                    </span>
                  </div>
                </td>
                <td className="fintrack-muted small">
                  {formatNumber(row.current_weight_pct)}%
                </td>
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
                <div className="fintrack-label">PREVISÃO PARA DAQUI A 1 ANO</div>
                <span className="fintrack-muted small">
                  Capital atual:{' '}
                  <strong className="text-white">
                    {formatNumber(data.simulation.initial_capital)}
                  </strong>
                </span>
              </div>
              <Row className="g-3">
                <Col xs="6" md="3">
                  <div className="fintrack-muted small">Cenário Pessimista</div>
                  <div className="fw-bold">{formatNumber(data.simulation.p10)}</div>
                </Col>
                <Col xs="6" md="3">
                  <div className="fintrack-muted small">Cenário Provável</div>
                  <div className="fw-bold fintrack-green">
                    {formatNumber(data.simulation.p50)}
                  </div>
                </Col>
                <Col xs="6" md="3">
                  <div className="fintrack-muted small">Cenário Otimista</div>
                  <div className="fw-bold fintrack-blue">
                    {formatNumber(data.simulation.p90)}
                  </div>
                </Col>
                <Col xs="6" md="3">
                  <div className="fintrack-muted small">Prob. de Lucro</div>
                  <div className="fw-bold">
                    {formatNumber(data.simulation.prob_profit_pct, 1)}%
                  </div>
                </Col>
              </Row>
              <div className="fintrack-muted small mt-3 mb-0">
                Simulação ilustrativa e reproduzível baseada em retornos históricos; não
                constitui aconselhamento financeiro nem garante desempenho futuro.
              </div>
            </CardBody>
          </Card>
        )}
      </CardBody>
    </Card>
  )
}

export default MonteCarloPanel
