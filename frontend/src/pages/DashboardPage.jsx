import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Col,
  Container,
  Navbar,
  NavbarBrand,
  Row,
  Spinner,
} from 'reactstrap'
import { getDashboard } from '../api/auth'
import { TradingViewSingleTicker } from '../components/TradingViewWidget'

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

      <Container className="py-4 px-3 px-md-4">
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
          <div>
            <div className="fintrack-label mb-1">PORTFÓLIO DE ATIVOS</div>
            <h2 className="mb-1">Olá, {user.username}</h2>
            <p className="fintrack-muted small mb-0">
              Tracking privado de ações, criptos e outros ativos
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
              <Card
                className="fintrack-card mb-4"
                style={{ borderColor: 'rgba(181, 248, 107, 0.35)' }}
              >
                <CardBody className="px-4 py-3">
                  <div className="fintrack-label mb-1">APOIO À DECISÃO</div>
                  <div className="small">{dashboard.decision_insight}</div>
                </CardBody>
              </Card>
            )}

            <Row className="g-4 mb-4">
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody className="px-4 py-3">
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
                  <CardBody className="px-4 py-3">
                    <div className="fintrack-muted small">Lucro / Prejuízo</div>
                    <h3
                      className={`mt-2 mb-0 ${
                        pnlPositive ? 'fintrack-green' : 'fintrack-red'
                      }`}
                    >
                      {pnlPositive ? '+' : ''}
                      {summary.profit_loss}
                    </h3>
                    <div
                      className={`small mt-1 ${
                        pnlPositive ? 'fintrack-green' : 'fintrack-red'
                      }`}
                    >
                      {pnlPositive ? '+' : ''}
                      {summary.profit_loss_pct}%
                    </div>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody className="px-4 py-3">
                    <div className="fintrack-muted small">Ações</div>
                    <h3 className="mt-2 mb-0 fintrack-green">{summary.stocks}</h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody className="px-4 py-3">
                    <div className="fintrack-muted small">Cripto &amp; Outros</div>
                    <h3 className="mt-2 mb-0 fintrack-blue">
                      {(Number(summary.crypto) + Number(summary.other)).toFixed(2)}
                    </h3>
                  </CardBody>
                </Card>
              </Col>
            </Row>

            <div className="d-flex justify-content-between align-items-center mb-3 mt-2">
              <h5 className="mb-0">Portfólio de ativos</h5>
              <span className="fintrack-muted small">
                Cotações em tempo real via TradingView
              </span>
            </div>

            {assets.length === 0 ? (
              <Card className="fintrack-card">
                <CardBody className="p-4 text-center fintrack-muted">
                  Ainda não tens ações, criptos ou ativos registados na tua conta.
                </CardBody>
              </Card>
            ) : (
              <Row className="g-4">
                {assets.map((item) => {
                  const badge = ASSET_TYPE_LABELS[item.asset_type] || {
                    text: item.asset_type,
                    color: 'secondary',
                  }
                  const itemPnlPositive = Number(item.profit_loss) >= 0
                  return (
                    <Col xs="12" md="6" xl="4" key={item.id}>
                      <Card className="fintrack-card h-100 overflow-hidden">
                        <CardHeader className="bg-transparent border-bottom px-4 py-3 d-flex justify-content-between align-items-center">
                          <div className="d-flex align-items-center gap-2">
                            <Link
                              to={`/ativos/${item.slug}`}
                              className="fw-bold fintrack-green text-decoration-none"
                            >
                              {item.ticker}
                            </Link>
                            <Badge color={badge.color}>{badge.text}</Badge>
                          </div>
                          <Link
                            to={`/ativos/${item.slug}`}
                            className="fintrack-muted small text-decoration-none"
                          >
                            Ver detalhe →
                          </Link>
                        </CardHeader>
                        <CardBody className="px-2 py-1 d-flex align-items-center">
                          <div className="w-100">
                            <TradingViewSingleTicker
                              symbol={item.tradingview_symbol || item.ticker}
                            />
                          </div>
                        </CardBody>
                        <CardFooter className="bg-transparent border-top px-4 py-3 d-flex justify-content-between align-items-center small">
                          <span className="fintrack-muted">
                            Qtd: <strong className="text-white">{Number(item.quantity)}</strong>
                          </span>
                          <span className="fintrack-muted">
                            Investido: <strong className="text-white">{item.invested_value}</strong>
                          </span>
                          <span
                            className={`fw-semibold ${
                              itemPnlPositive ? 'fintrack-green' : 'fintrack-red'
                            }`}
                          >
                            {itemPnlPositive ? '+' : ''}
                            {item.profit_loss_pct}%
                          </span>
                        </CardFooter>
                      </Card>
                    </Col>
                  )
                })}
              </Row>
            )}
          </>
        )}
      </Container>
    </div>
  )
}

export default DashboardPage
