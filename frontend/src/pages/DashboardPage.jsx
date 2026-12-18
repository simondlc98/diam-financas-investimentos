import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  ButtonGroup,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Col,
  Container,
  Row,
  Spinner,
  Table,
} from 'reactstrap'
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatQuantity,
  formatTicker,
  getDashboard,
  refreshMarketQuotes,
} from '../api/auth'
import AppNavbar from '../components/AppNavbar'
import MonteCarloPanel from '../components/MonteCarloPanel'
import MonthlyBudgetPanel from '../components/MonthlyBudgetPanel'
import OperationModal from '../components/OperationModal'
import {
  TradingViewSingleTicker,
} from '../components/TradingViewWidget'
import { ASSET_TYPE_LABELS } from '../utils/constants'

function DashboardPage({
  user,
  onLogout,
  onUserUpdated,
  watchlistSymbols,
  onWatchlistChange,
}) {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [viewMode, setViewMode] = useState(
    () => localStorage.getItem('dashboard_view_mode') || 'grid',
  )
  const [modalOpen, setModalOpen] = useState(false)
  const [refreshingQuotes, setRefreshingQuotes] = useState(false)

  const loadDashboard = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) {
        setLoading(true)
      }
      try {
        try {
          const data = await getDashboard()
          setDashboard(data)
          setError('')
          if (onWatchlistChange) {
            onWatchlistChange(data.assets || [])
          }
        } catch (err) {
          return setError(err.message)
        }
      } finally {
        if (showSpinner) {
          setLoading(false)
        }
      }
    },
    [onWatchlistChange],
  )

  useEffect(() => {
    let active = true
    getDashboard()
      .then((data) => {
        if (!active) return
        setDashboard(data)
        setError('')
        if (onWatchlistChange) {
          onWatchlistChange(data.assets || [])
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
  }, [onWatchlistChange])

  function changeViewMode(nextMode) {
    setViewMode(nextMode)
    localStorage.setItem('dashboard_view_mode', nextMode)
  }

  async function handleRefreshQuotes() {
    setRefreshingQuotes(true)
    try {
      await refreshMarketQuotes()
      await loadDashboard()
    } catch (err) {
      setError(err.message)
    } finally {
      setRefreshingQuotes(false)
    }
  }

  const summary = dashboard?.summary || {
    total_value: '0.00',
    total_invested: '0.00',
    profit_loss: '0.00',
    profit_loss_pct: '0.00',
    stocks: '0.00',
    real_estate: '0.00',
    commodities: '0.00',
    savings: '0.00',
    crypto: '0.00',
    other: '0.00',
  }
  const assets = dashboard?.assets || []
  const pnlPositive = Number(summary.profit_loss) >= 0
  const latestQuoteAt = assets
    .map((a) => a.quote_updated_at)
    .filter(Boolean)
    .sort()
    .pop()

  return (
    <div className="min-vh-100">
      <AppNavbar
        user={user}
        onLogout={onLogout}
        onUserUpdated={onUserUpdated}
        watchlistSymbols={watchlistSymbols}
        onWatchlistChange={onWatchlistChange}
      />

      <Container className="py-4 px-3 px-md-4">
        <div className="mb-4">
          <div className="fintrack-label mb-1">PORTFÓLIO DE ATIVOS</div>
          <h2 className="mb-1">Olá, {user.username}</h2>
          <p className="fintrack-muted small mb-0">
            Carteira privada de ações, commodities, cripto e outros ativos
          </p>
        </div>

        <MonthlyBudgetPanel />

        {loading ? (
          <div className="text-center py-5">
            <Spinner className="fintrack-green" />
          </div>
        ) : error && !dashboard ? (
          <Alert color="warning" className="d-flex justify-content-between align-items-center">
            <span>{error}</span>
            <Button
              size="sm"
              className="fintrack-btn-outline"
              onClick={() => loadDashboard(true)}
            >
              Tentar novamente
            </Button>
          </Alert>
        ) : (
          <>
            {error && <Alert color="warning">{error}</Alert>}

            <Row className="g-4 mb-4">
              <Col xs="12" sm="6">
                <Card className="fintrack-card h-100">
                  <CardBody className="px-4 py-3">
                    <div className="fintrack-muted small">Valor Atual</div>
                    <h3 className="mt-2 mb-0">{formatNumber(summary.total_value)}</h3>
                    <div className="fintrack-muted small mt-1">
                      Investido: {formatNumber(summary.total_invested)}
                    </div>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6">
                <Card className="fintrack-card h-100">
                  <CardBody className="px-4 py-3">
                    <div className="fintrack-muted small">Lucro / Prejuízo</div>
                    <h3
                      className={`mt-2 mb-0 ${
                        pnlPositive ? 'fintrack-green' : 'fintrack-red'
                      }`}
                    >
                      {pnlPositive ? '+' : ''}
                      {formatNumber(summary.profit_loss)}
                    </h3>
                    <div
                      className={`small mt-1 ${
                        pnlPositive ? 'fintrack-green' : 'fintrack-red'
                      }`}
                    >
                      {pnlPositive ? '+' : ''}
                      {formatNumber(summary.profit_loss_pct)}%
                    </div>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody className="px-4 py-3">
                    <div className="fintrack-muted small">Ações</div>
                    <h3 className="mt-2 mb-0 fintrack-green">
                      {formatNumber(summary.stocks)}
                    </h3>
                  </CardBody>
                </Card>
              </Col>
              {[
                ['Commodities', summary.commodities],
                ['Cripto', summary.crypto],
                ['Outros Ativos', Number(summary.other ?? 0) + Number(summary.real_estate ?? 0) + Number(summary.savings ?? 0)],
              ].map(([label, amount]) => (
                <Col xs="12" sm="6" lg="3" key={label}>
                  <Card className="fintrack-card h-100">
                    <CardBody className="px-4 py-3">
                      <div className="fintrack-muted small">{label}</div>
                      <h3 className="mt-2 mb-0">{formatNumber(amount ?? 0)}</h3>
                    </CardBody>
                  </Card>
                </Col>
              ))}
            </Row>

            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3 mt-2">
              <div>
                <h5 className="mb-0">Portfólio de ativos</h5>
                <span className="fintrack-muted small">
                  {dashboard?.has_stale_quotes
                    ? 'Existem cotações desatualizadas — clica em Atualizar cotações.'
                    : latestQuoteAt
                      ? `Última atualização: ${formatDateTime(latestQuoteAt)}`
                      : 'Valores registados em carteira'}
                </span>
              </div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <ButtonGroup size="sm">
                  <Button
                    className={
                      viewMode === 'grid'
                        ? 'fintrack-btn-primary'
                        : 'fintrack-btn-outline'
                    }
                    onClick={() => changeViewMode('grid')}
                  >
                    Grid
                  </Button>
                  <Button
                    className={
                      viewMode === 'list'
                        ? 'fintrack-btn-primary'
                        : 'fintrack-btn-outline'
                    }
                    onClick={() => changeViewMode('list')}
                  >
                    List
                  </Button>
                </ButtonGroup>
                <Button
                  size="sm"
                  className="fintrack-btn-outline"
                  onClick={handleRefreshQuotes}
                  disabled={refreshingQuotes}
                >
                  {refreshingQuotes ? <Spinner size="sm" /> : 'Atualizar cotações'}
                </Button>
                <Button
                  size="sm"
                  className="fintrack-btn-primary"
                  onClick={() => setModalOpen(true)}
                >
                  + Adicionar ativo
                </Button>
              </div>
            </div>

            {assets.length === 0 ? (
              <Card className="fintrack-card">
                <CardBody className="p-4 text-center fintrack-muted">
                  Ainda não tens ativos registados na tua conta.
                </CardBody>
              </Card>
            ) : viewMode === 'list' ? (
              <Card className="fintrack-card">
                <CardBody className="p-2">
                  <Table responsive hover className="fintrack-table mb-0">
                    <thead><tr>
                      <th>Ativo</th><th>Tipo</th><th>Quantidade</th><th>Data de compra</th>
                      <th>Investido</th><th>Valor atual</th>
                    </tr></thead>
                    <tbody>
                      {assets.map((item) => (
                        <tr key={item.id}>
                          <td><Link className="fintrack-green" to={`/ativos/${item.slug}`}>
                            {formatTicker(item.ticker) || item.name}
                          </Link></td>
                          <td>{ASSET_TYPE_LABELS[item.asset_type]?.text || item.asset_type}</td>
                          <td>{formatQuantity(item.quantity)}</td>
                          <td>{formatDate(item.purchase_date) || '—'}</td>
                          <td>{formatNumber(item.invested_value)}</td>
                          <td>{formatNumber(item.current_value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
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
                              {formatTicker(item.ticker) || item.name}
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
                        <CardBody className="px-2 py-0">
                          {item.is_manual || !item.ticker ? (
                            <div className="p-3">
                              <div className="fintrack-muted small">Valor registado · Sem cotação</div>
                              <div className="fs-4 fw-semibold">{formatNumber(item.current_value)}</div>
                              <div className="fintrack-muted small">Compra: {formatDate(item.purchase_date) || '—'}</div>
                            </div>
                          ) : (
                            <TradingViewSingleTicker symbol={item.tradingview_symbol || item.ticker} />
                          )}
                        </CardBody>
                        <CardFooter className="bg-transparent border-top px-4 py-3 d-flex justify-content-between align-items-center small">
                          <span className="fintrack-muted">
                            Qtd: <strong className="text-white">{formatQuantity(item.quantity)}</strong>
                          </span>
                          <span className="fintrack-muted">
                            Investido: <strong className="text-white">{formatNumber(item.invested_value)}</strong>
                          </span>
                          <span
                            className={`fw-semibold ${
                              item.quote_stale
                                ? 'fintrack-muted'
                                : itemPnlPositive
                                  ? 'fintrack-green'
                                  : 'fintrack-red'
                            }`}
                            title={
                              item.quote_stale
                                ? 'Sem cotação guardada — a usar preço de compra'
                                : undefined
                            }
                          >
                            {item.quote_stale
                              ? item.quote_updated_at
                                ? 'Desatualizada'
                                : 'Pendente'
                              : `${itemPnlPositive ? '+' : ''}${formatNumber(item.profit_loss_pct)}%`}
                          </span>
                        </CardFooter>
                      </Card>
                    </Col>
                  )
                })}
              </Row>
            )}

            <MonteCarloPanel
              riskProfile={user.risk_profile}
              assetCount={assets.length}
            />
          </>
        )}
      </Container>

      <OperationModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => loadDashboard()}
      />
    </div>
  )
}

export default DashboardPage
