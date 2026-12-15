import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Col,
  Collapse,
  Container,
  Navbar,
  NavbarBrand,
  Row,
  Spinner,
  Table,
} from 'reactstrap'
import { getAssetDetail } from '../api/auth'
import {
  TradingViewAdvancedChart,
  TradingViewCompanyProfile,
  TradingViewFundamentalData,
  TradingViewSymbolInfo,
  TradingViewSymbolNews,
  TradingViewTechnicalAnalysis,
} from '../components/TradingViewWidget'

const ASSET_TYPE_LABELS = {
  stock: { text: 'Ações', color: 'success' },
  crypto: { text: 'Cripto', color: 'warning' },
  other: { text: 'Outros Ativos', color: 'primary' },
}

function AssetDetailPage({ user, onLogout }) {
  const { slug } = useParams()
  const [asset, setAsset] = useState(null)
  const [showPurchases, setShowPurchases] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getAssetDetail(slug)
      .then((data) => {
        if (active) {
          setAsset(data)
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
  }, [slug])

  const badge = ASSET_TYPE_LABELS[asset?.asset_type] || {
    text: asset?.asset_type || '',
    color: 'secondary',
  }
  const pnlPositive = Number(asset?.profit_loss || 0) >= 0
  const isStock = asset?.asset_type === 'stock'

  return (
    <div className="min-vh-100">
      <Navbar className="fintrack-header py-3">
        <Container className="d-flex justify-content-between align-items-center">
          <NavbarBrand tag={Link} to="/dashboard" className="fintrack-logo mb-0">
            Fin<span>Track</span>
          </NavbarBrand>
          <div className="d-flex align-items-center gap-3">
            <span className="fintrack-muted small">
              Sessão: <strong className="text-white">{user.username}</strong>
            </span>
            <Button size="sm" className="fintrack-btn-outline" onClick={onLogout}>
              Terminar sessão
            </Button>
          </div>
        </Container>
      </Navbar>

      <Container className="py-4">
        <div className="mb-3">
          <Link to="/dashboard" className="fintrack-green small text-decoration-none">
            ← Voltar ao portfólio
          </Link>
        </div>

        {error && <Alert color="danger">{error}</Alert>}

        {loading ? (
          <div className="text-center py-5">
            <Spinner className="fintrack-green" />
          </div>
        ) : (
          asset && (
            <>
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
                <div>
                  <div className="fintrack-label mb-1">DETALHE DO ATIVO</div>
                  <h2 className="mb-1">
                    {asset.ticker}{' '}
                    <span className="fintrack-muted fs-5">— {asset.name}</span>
                  </h2>
                </div>
                <Badge color={badge.color} pill className="px-3 py-2">
                  {badge.text}
                </Badge>
              </div>

              <Card className="fintrack-card mb-4">
                <CardHeader className="bg-transparent border-bottom fw-semibold py-2 small fintrack-muted">
                  Cotação em Tempo Real (TradingView)
                </CardHeader>
                <CardBody className="p-2">
                  <TradingViewSymbolInfo symbol={asset.tradingview_symbol} />
                </CardBody>
              </Card>

              <Card className="fintrack-card mb-4">
                <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                  Gráfico Interativo em Tempo Real (TradingView)
                </CardHeader>
                <CardBody className="p-2">
                  <TradingViewAdvancedChart symbol={asset.tradingview_symbol} />
                </CardBody>
              </Card>

              <Card className="fintrack-card mb-4">
                <CardHeader className="bg-transparent border-bottom fw-semibold py-3 d-flex justify-content-between align-items-center">
                  <span>Posição aberta</span>
                  {asset.purchases?.length > 0 && (
                    <Button
                      size="sm"
                      className="fintrack-btn-outline"
                      onClick={() => setShowPurchases((prev) => !prev)}
                    >
                      {showPurchases
                        ? 'Ocultar compras'
                        : `Discriminar compras (${asset.purchases.length})`}
                    </Button>
                  )}
                </CardHeader>
                <CardBody>
                  <Row className="g-3">
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Quantidade</div>
                      <div className="fs-5 fw-bold">{Number(asset.quantity)}</div>
                    </Col>
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Preço Médio de Compra</div>
                      <div className="fs-5 fw-bold">
                        {Number(asset.purchase_price).toFixed(2)}{' '}
                        {asset.currency || ''}
                      </div>
                    </Col>
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Total Investido</div>
                      <div className="fs-5 fw-bold">
                        {asset.invested_value} {asset.currency || ''}
                      </div>
                    </Col>
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Valor Atual</div>
                      <div className="fs-5 fw-bold">
                        {asset.current_value} {asset.currency || ''}
                      </div>
                    </Col>
                    <Col xs="12">
                      <div className="fintrack-muted small">Lucro / Prejuízo</div>
                      <div
                        className={`fs-4 fw-bold ${
                          pnlPositive ? 'fintrack-green' : 'fintrack-red'
                        }`}
                      >
                        {pnlPositive ? '+' : ''}
                        {asset.profit_loss} ({pnlPositive ? '+' : ''}
                        {asset.profit_loss_pct}%)
                      </div>
                    </Col>
                  </Row>

                  <Collapse isOpen={showPurchases}>
                    <hr className="my-4" style={{ borderColor: 'var(--ft-border)' }} />
                    <div className="fintrack-muted small mb-2 fw-semibold">
                      Compras registadas neste ativo
                    </div>
                    <Table responsive hover className="fintrack-table mb-0">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Quantidade</th>
                          <th>Preço Compra</th>
                          <th>Investido</th>
                          <th>Valor Atual</th>
                          <th>Notas</th>
                          <th className="text-end">P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(asset.purchases || []).map((p, idx) => {
                          const pPositive = Number(p.profit_loss) >= 0
                          return (
                            <tr key={p.id}>
                              <td className="fintrack-muted">{idx + 1}</td>
                              <td>{Number(p.quantity)}</td>
                              <td>
                                {Number(p.purchase_price).toFixed(2)} {asset.currency || ''}
                              </td>
                              <td>
                                {p.invested_value} {asset.currency || ''}
                              </td>
                              <td>
                                {p.current_value} {asset.currency || ''}
                              </td>
                              <td className="fintrack-muted small">
                                {p.notes || '—'}
                              </td>
                              <td
                                className={`text-end fw-semibold ${
                                  pPositive ? 'fintrack-green' : 'fintrack-red'
                                }`}
                              >
                                {pPositive ? '+' : ''}
                                {p.profit_loss} ({pPositive ? '+' : ''}
                                {p.profit_loss_pct}%)
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </Table>
                  </Collapse>
                </CardBody>
              </Card>

              <Row className="g-4 mt-1">
                <Col lg="6">
                  <Card className="fintrack-card h-100">
                    <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                      Technical Analysis
                    </CardHeader>
                    <CardBody className="p-2">
                      <TradingViewTechnicalAnalysis symbol={asset.tradingview_symbol} />
                    </CardBody>
                  </Card>
                </Col>
                {isStock && (
                  <Col lg="6">
                    <Card className="fintrack-card h-100">
                      <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                        Company Profile
                      </CardHeader>
                      <CardBody className="p-2">
                        <TradingViewCompanyProfile symbol={asset.tradingview_symbol} />
                      </CardBody>
                    </Card>
                  </Col>
                )}
                {isStock && (
                  <Col lg="6">
                    <Card className="fintrack-card h-100">
                      <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                        Fundamental Data
                      </CardHeader>
                      <CardBody className="p-2">
                        <TradingViewFundamentalData symbol={asset.tradingview_symbol} />
                      </CardBody>
                    </Card>
                  </Col>
                )}
                <Col lg="6">
                  <Card className="fintrack-card h-100">
                    <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                      Notícias do Symbol
                    </CardHeader>
                    <CardBody className="p-2">
                      <TradingViewSymbolNews symbol={asset.tradingview_symbol} />
                    </CardBody>
                  </Card>
                </Col>
              </Row>

              <p className="fintrack-muted small text-end mt-4 mb-0">
                {isStock
                  ? asset.last_synced_date
                    ? `Último dia de sincronização dos dados históricos (${asset.ticker}) via yfinance: ${asset.last_synced_date}.`
                    : `Dados históricos (${asset.ticker}) via yfinance ainda não sincronizados.`
                  : `Ativos do tipo ${badge.text} não armazenam histórico diário no yfinance.`}
              </p>
            </>
          )
        )}
      </Container>
    </div>
  )
}

export default AssetDetailPage
