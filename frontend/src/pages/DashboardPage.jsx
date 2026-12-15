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
  Form,
  FormGroup,
  Input,
  Label,
  Modal,
  ModalBody,
  ModalHeader,
  Row,
  Spinner,
} from 'reactstrap'
import {
  createAsset,
  formatDateTime,
  formatNumber,
  formatQuantity,
  formatTicker,
  getDashboard,
  getMarketQuote,
  getMarketSuggestions,
  refreshMarketQuotes,
} from '../api/auth'
import AppNavbar from '../components/AppNavbar'
import MonteCarloPanel from '../components/MonteCarloPanel'
import {
  TradingViewMarketOverview,
  TradingViewSingleTicker,
} from '../components/TradingViewWidget'
import { ASSET_TYPE_LABELS, ASSET_TYPE_OPTIONS } from '../utils/constants'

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
  const [suggestions, setSuggestions] = useState([])
  const [ticker, setTicker] = useState('')
  const [assetName, setAssetName] = useState('')
  const [assetType, setAssetType] = useState('stock')
  const [operationType, setOperationType] = useState('buy')
  const [quantity, setQuantity] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [executedAt, setExecutedAt] = useState('')
  const [notes, setNotes] = useState('')
  const [quote, setQuote] = useState(null)
  const [loadingQuote, setLoadingQuote] = useState(false)
  const [savingAsset, setSavingAsset] = useState(false)
  const [refreshingQuotes, setRefreshingQuotes] = useState(false)
  const [modalError, setModalError] = useState('')

  const loadDashboard = useCallback(
    (showSpinner = false) => {
      if (showSpinner) {
        setLoading(true)
      }
      return getDashboard()
        .then((data) => {
          setDashboard(data)
          setError('')
          if (onWatchlistChange) {
            onWatchlistChange(data.assets || [])
          }
        })
        .catch((err) => setError(err.message))
        .finally(() => {
          if (showSpinner) {
            setLoading(false)
          }
        })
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

  function openAddModal() {
    setModalOpen(true)
    setModalError('')
    setQuote(null)
    if (suggestions.length === 0) {
      getMarketSuggestions()
        .then((res) => setSuggestions(res.suggestions || []))
        .catch(() => {})
    }
  }

  function closeAddModal() {
    setModalOpen(false)
    setModalError('')
  }

  async function lookupTicker(rawTicker, defaultType) {
    const clean = rawTicker.trim().toUpperCase()
    if (!clean) {
      setModalError('Introduz o código do ativo para obter a cotação.')
      return
    }
    setTicker(clean)
    if (defaultType) setAssetType(defaultType)
    setModalError('')
    setLoadingQuote(true)
    setQuote(null)
    try {
      const data = await getMarketQuote(clean)
      setQuote(data)
      if (data.name) setAssetName(data.name)
      if (data.current_price != null) setPurchasePrice(String(data.current_price))
    } catch (err) {
      setPurchasePrice('')
      setModalError(err.message)
    } finally {
      setLoadingQuote(false)
    }
  }

  async function handleCreateAsset(e) {
    e.preventDefault()
    if (!ticker.trim() || !quantity || !purchasePrice) {
      setModalError('Preenche o código do ativo, a quantidade e o preço unitário.')
      return
    }
    setModalError('')
    setSavingAsset(true)
    try {
      await createAsset({
        ticker: ticker.trim().toUpperCase(),
        name: assetName.trim(),
        asset_type: assetType,
        operation_type: operationType,
        quantity,
        purchase_price: purchasePrice,
        executed_at: executedAt || null,
        notes: notes.trim(),
      })
      setTicker('')
      setAssetName('')
      setAssetType('stock')
      setOperationType('buy')
      setQuantity('')
      setPurchasePrice('')
      setExecutedAt('')
      setNotes('')
      setQuote(null)
      closeAddModal()
      await loadDashboard()
    } catch (err) {
      setModalError(err.message)
    } finally {
      setSavingAsset(false)
    }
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
            Tracking privado de ações, criptos e outros ativos
          </p>
        </div>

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
              <Col xs="12" sm="6" lg="3">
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
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody className="px-4 py-3">
                    <div className="fintrack-muted small">Cripto &amp; Outros</div>
                    <h3 className="mt-2 mb-0 fintrack-blue">
                      {formatNumber(Number(summary.crypto) + Number(summary.other))}
                    </h3>
                  </CardBody>
                </Card>
              </Col>
            </Row>

            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3 mt-2">
              <div>
                <h5 className="mb-0">Portfólio de ativos</h5>
                <span className="fintrack-muted small">
                  {dashboard?.has_stale_quotes
                    ? 'Existem cotações desatualizadas — clica em Atualizar cotações.'
                    : latestQuoteAt
                      ? `Última atualização: ${formatDateTime(latestQuoteAt)}`
                      : 'Cotações em tempo real'}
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
                  onClick={openAddModal}
                >
                  + Adicionar ativo
                </Button>
              </div>
            </div>

            {assets.length === 0 ? (
              <Card className="fintrack-card">
                <CardBody className="p-4 text-center fintrack-muted">
                  Ainda não tens ações, criptos ou ativos registados na tua conta.
                </CardBody>
              </Card>
            ) : viewMode === 'list' ? (
              <Card className="fintrack-card">
                <CardBody className="p-2">
                  <TradingViewMarketOverview assets={assets} />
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
                              {formatTicker(item.ticker)}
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
                          <TradingViewSingleTicker
                            symbol={item.tradingview_symbol || item.ticker}
                          />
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

      <Modal
        isOpen={modalOpen}
        toggle={closeAddModal}
        centered
        size="lg"
        contentClassName="fintrack-card"
        data-bs-theme="dark"
      >
        <ModalHeader toggle={closeAddModal} className="border-bottom px-4 py-3">
          Registar operação
        </ModalHeader>
        <ModalBody className="p-4">
          {modalError && (
            <Alert color="warning" className="py-2 small">
              {modalError}
            </Alert>
          )}

          {suggestions.length > 0 && (
            <div className="mb-3">
              <div className="fintrack-muted small mb-2">Sugestões rápidas:</div>
              <div className="d-flex flex-wrap gap-2">
                {suggestions.map((item) => (
                  <Button
                    key={item.ticker}
                    size="sm"
                    color={ticker === item.ticker ? 'success' : 'secondary'}
                    outline={ticker !== item.ticker}
                    onClick={() => lookupTicker(item.ticker, item.asset_type)}
                  >
                    {formatTicker(item.ticker)}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <Form onSubmit={handleCreateAsset} noValidate>
            <FormGroup className="mb-3">
              <Label for="newAssetTicker" className="small fintrack-muted mb-2">
                Código do ativo
              </Label>
              <div className="d-flex gap-2">
                <Input
                  id="newAssetTicker"
                  className="fintrack-input"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      lookupTicker(ticker)
                    }
                  }}
                  placeholder="Ex: AAPL, NVDA, BTC-USD, VWCE.DE"
                  required
                />
                <Button
                  type="button"
                  className="fintrack-btn-outline px-3"
                  onClick={() => lookupTicker(ticker)}
                  disabled={loadingQuote || !ticker.trim()}
                >
                  {loadingQuote ? <Spinner size="sm" /> : 'Obter cotação'}
                </Button>
              </div>
              {quote && (
                <div className="small fintrack-green mt-2">
                  {quote.name} — Preço atual: {formatNumber(quote.current_price)}{' '}
                  {quote.currency}
                </div>
              )}
            </FormGroup>

            <Row className="g-3">
              <Col md="3">
                <FormGroup className="mb-3">
                  <Label for="newOpType" className="small fintrack-muted mb-2">
                    Operação
                  </Label>
                  <Input
                    id="newOpType"
                    type="select"
                    className="fintrack-input"
                    value={operationType}
                    onChange={(e) => setOperationType(e.target.value)}
                  >
                    <option value="buy">Compra</option>
                    <option value="sell">Venda</option>
                  </Input>
                </FormGroup>
              </Col>
              <Col md="3">
                <FormGroup className="mb-3">
                  <Label for="newAssetType" className="small fintrack-muted mb-2">
                    Tipo
                  </Label>
                  <Input
                    id="newAssetType"
                    type="select"
                    className="fintrack-input"
                    value={assetType}
                    onChange={(e) => setAssetType(e.target.value)}
                  >
                    {ASSET_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Input>
                </FormGroup>
              </Col>
              <Col md="3">
                <FormGroup className="mb-3">
                  <Label for="newAssetQty" className="small fintrack-muted mb-2">
                    Quantidade
                  </Label>
                  <Input
                    id="newAssetQty"
                    type="number"
                    step="any"
                    min="0.00000001"
                    max="1000000000"
                    className="fintrack-input"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                  />
                </FormGroup>
              </Col>
              <Col md="3">
                <FormGroup className="mb-3">
                  <Label for="newAssetPrice" className="small fintrack-muted mb-2">
                    Preço unitário
                  </Label>
                  <Input
                    id="newAssetPrice"
                    type="number"
                    step="any"
                    min="0.00000001"
                    max="1000000000"
                    className="fintrack-input"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    required
                  />
                </FormGroup>
              </Col>
            </Row>

            <Row className="g-3">
              <Col md="4">
                <FormGroup className="mb-4">
                  <Label for="newOpDate" className="small fintrack-muted mb-2">
                    Data (opcional)
                  </Label>
                  <Input
                    id="newOpDate"
                    type="date"
                    className="fintrack-input"
                    value={executedAt}
                    onChange={(e) => setExecutedAt(e.target.value)}
                  />
                </FormGroup>
              </Col>
              <Col md="8">
                <FormGroup className="mb-4">
                  <Label for="newAssetNotes" className="small fintrack-muted mb-2">
                    Notas (opcional)
                  </Label>
                  <Input
                    id="newAssetNotes"
                    className="fintrack-input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex: Reforço de posição"
                  />
                </FormGroup>
              </Col>
            </Row>

            <div className="d-flex justify-content-end gap-2">
              <Button
                type="button"
                className="fintrack-btn-outline"
                onClick={closeAddModal}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="fintrack-btn-primary"
                disabled={savingAsset}
              >
                {savingAsset ? <Spinner size="sm" /> : 'Guardar operação'}
              </Button>
            </div>
          </Form>
        </ModalBody>
      </Modal>
    </div>
  )
}

export default DashboardPage
