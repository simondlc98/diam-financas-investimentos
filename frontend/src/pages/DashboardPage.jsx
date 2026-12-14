import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Col,
  Container,
  Navbar,
  NavbarBrand,
  Row,
  Spinner,
  Table,
} from 'reactstrap'
import { getDashboard } from '../api/auth'

const ASSET_TYPE_LABELS = {
  stock: { text: 'Ações', color: 'success' },
  crypto: { text: 'Cripto', color: 'warning' },
  other: { text: 'Outros Ativos', color: 'primary' },
}

const RISK_LABELS = {
  conservative: 'Conservador',
  moderate: 'Moderado',
  aggressive: 'Agressivo',
}

function DashboardPage({ user, onLogout }) {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loggingOut, setLoggingOut] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getDashboard()
      .then((data) => {
        if (active) setDashboard(data)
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
  }, [])

  async function handleLogoutClick() {
    setLoggingOut(true)
    await onLogout()
    setLoggingOut(false)
  }

  const summary = dashboard?.summary || {
    total_value: '0.00',
    total_invested: '0.00',
    profit_loss: '0.00',
    profit_loss_pct: '0.00',
    stocks: '0.00',
    crypto: '0.00',
    other: '0.00',
  }
  const assets = dashboard?.assets || []
  const pnlPositive = Number(summary.profit_loss) >= 0

  return (
    <div className="min-vh-100">
      <Navbar className="fintrack-header py-3">
        <Container className="d-flex justify-content-between align-items-center">
          <NavbarBrand tag={Link} to="/dashboard" className="fintrack-logo mb-0">
            Fin<span>Track</span>
          </NavbarBrand>
          <div className="d-flex align-items-center gap-3">
            <span className="fintrack-muted small">
              Sessão:{' '}
              <strong className="text-white">{user.username}</strong>
            </span>
            <Button
              size="sm"
              className="fintrack-btn-outline"
              onClick={handleLogoutClick}
              disabled={loggingOut}
            >
              {loggingOut ? <Spinner size="sm" /> : 'Terminar sessão'}
            </Button>
          </div>
        </Container>
      </Navbar>

      <Container className="py-4">
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
          <div>
            <div className="fintrack-label mb-1">PORTFÓLIO DE ATIVOS</div>
            <h2 className="mb-1">Olá, {user.username}</h2>
            <p className="fintrack-muted small mb-0">
              Tracking privado de ações, criptos e outros ativos (dados via Yahoo Finance)
            </p>
          </div>
          <Badge pill className="fintrack-badge-mockup px-3 py-2">
            Perfil: {RISK_LABELS[user.risk_profile] || user.risk_profile}
          </Badge>
        </div>

        {error && <Alert color="danger">{error}</Alert>}

        {loading ? (
          <div className="text-center py-5">
            <Spinner className="fintrack-green" />
          </div>
        ) : (
          <>
            {dashboard?.decision_insight && (
              <Card className="fintrack-card mb-4" style={{ borderColor: 'rgba(181, 248, 107, 0.35)' }}>
                <CardBody className="py-3">
                  <div className="fintrack-label mb-1">APOIO À DECISÃO</div>
                  <div className="small">{dashboard.decision_insight}</div>
                </CardBody>
              </Card>
            )}

            <Row className="g-3 mb-4">
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Valor Atual</div>
                    <h3 className="mt-2 mb-0">{summary.total_value}</h3>
                    <div className="fintrack-muted small mt-1">
                      Investido: {summary.total_invested}
                    </div>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Lucro / Prejuízo</div>
                    <h3 className={`mt-2 mb-0 ${pnlPositive ? 'fintrack-green' : 'fintrack-red'}`}>
                      {pnlPositive ? '+' : ''}
                      {summary.profit_loss}
                    </h3>
                    <div className={`small mt-1 ${pnlPositive ? 'fintrack-green' : 'fintrack-red'}`}>
                      {pnlPositive ? '+' : ''}
                      {summary.profit_loss_pct}%
                    </div>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Ações</div>
                    <h3 className="mt-2 mb-0 fintrack-green">{summary.stocks}</h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Cripto &amp; Outros</div>
                    <h3 className="mt-2 mb-0 fintrack-blue">
                      {(Number(summary.crypto) + Number(summary.other)).toFixed(2)}
                    </h3>
                  </CardBody>
                </Card>
              </Col>
            </Row>

            <Card className="fintrack-card">
              <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                Portfólio de ativos
              </CardHeader>
              <CardBody className="p-0">
                {assets.length === 0 ? (
                  <div className="p-4 text-center fintrack-muted">
                    Ainda não tens ações, criptos ou ativos registados na tua conta.
                  </div>
                ) : (
                  <Table responsive hover className="fintrack-table mb-0">
                    <thead>
                      <tr>
                        <th>Ativo</th>
                        <th>Tipo</th>
                        <th>Qtd</th>
                        <th>Compra</th>
                        <th>Atual (yfinance)</th>
                        <th>P/E · Setor</th>
                        <th className="text-end">P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assets.map((item) => {
                        const badge = ASSET_TYPE_LABELS[item.asset_type] || {
                          text: item.asset_type,
                          color: 'secondary',
                        }
                        const itemPnlPositive = Number(item.profit_loss) >= 0
                        return (
                          <tr key={item.id}>
                            <td>
                              <Link
                                to={`/ativos/${item.slug}`}
                                className="fw-bold fintrack-green text-decoration-none"
                              >
                                {item.ticker}
                              </Link>
                              <div className="fintrack-muted small">{item.name}</div>
                            </td>
                            <td>
                              <Badge color={badge.color}>{badge.text}</Badge>
                            </td>
                            <td>{Number(item.quantity)}</td>
                            <td>{Number(item.purchase_price).toFixed(2)}</td>
                            <td>
                              <div>{Number(item.current_price).toFixed(2)}</div>
                              {item.market?.day_change_pct !== null &&
                                item.market?.day_change_pct !== undefined && (
                                  <div
                                    className={`small ${
                                      item.market.day_change_pct >= 0
                                        ? 'fintrack-green'
                                        : 'fintrack-red'
                                    }`}
                                  >
                                    Dia: {item.market.day_change_pct >= 0 ? '+' : ''}
                                    {item.market.day_change_pct}%
                                  </div>
                                )}
                            </td>
                            <td className="fintrack-muted small">
                              {item.market?.pe_ratio
                                ? `P/E ${item.market.pe_ratio.toFixed(1)}`
                                : 'P/E N/D'}{' '}
                              · {item.market?.sector || 'N/D'}
                            </td>
                            <td
                              className={`text-end fw-semibold ${
                                itemPnlPositive ? 'fintrack-green' : 'fintrack-red'
                              }`}
                            >
                              {itemPnlPositive ? '+' : ''}
                              {item.profit_loss} ({itemPnlPositive ? '+' : ''}
                              {item.profit_loss_pct}%)
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </Table>
                )}
              </CardBody>
            </Card>
          </>
        )}
      </Container>
    </div>
  )
}

export default DashboardPage
