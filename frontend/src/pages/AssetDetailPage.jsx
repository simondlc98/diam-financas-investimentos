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
  Container,
  Navbar,
  NavbarBrand,
  Row,
  Spinner,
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

function formatMarketCap(value) {
  if (!value) return 'N/D'
  if (value >= 1e12) return `${(value / 1e12).toFixed(2)} T`
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)} B`
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)} M`
  return String(value)
}

function AssetDetailPage({ user, onLogout }) {
  const { slug } = useParams()
  const [asset, setAsset] = useState(null)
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
  const saved = asset?.saved_market_data || {}
  const live = asset?.live_market_data || saved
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

              <Row className="g-4">
                <Col lg="6">
                  <Card className="fintrack-card h-100">
                    <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                      A tua posição (Portfólio)
                    </CardHeader>
                    <CardBody>
                      <Row className="g-3">
                        <Col xs="6">
                          <div className="fintrack-muted small">Quantidade</div>
                          <div className="fs-5 fw-bold">{Number(asset.quantity)}</div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">Preço de Compra</div>
                          <div className="fs-5 fw-bold">
                            {Number(asset.purchase_price).toFixed(2)}{' '}
                            {live.currency || ''}
                          </div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">Total Investido</div>
                          <div className="fs-5 fw-bold">{asset.invested_value}</div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">Valor Atual</div>
                          <div className="fs-5 fw-bold">{asset.current_value}</div>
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
                        {asset.purchase_date && (
                          <Col xs="6">
                            <div className="fintrack-muted small">Data de Compra</div>
                            <div>{asset.purchase_date}</div>
                          </Col>
                        )}
                        {asset.notes && (
                          <Col xs="12">
                            <div className="fintrack-muted small">Notas</div>
                            <div>{asset.notes}</div>
                          </Col>
                        )}
                      </Row>
                    </CardBody>
                  </Card>
                </Col>

                <Col lg="6">
                  <Card className="fintrack-card h-100">
                    <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                      Dados guardados (Yahoo Finance / yfinance)
                    </CardHeader>
                    <CardBody>
                      <Row className="g-3">
                        <Col xs="6">
                          <div className="fintrack-muted small">Setor / Tipo</div>
                          <div className="fw-semibold">{live.sector || 'N/D'}</div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">Moeda</div>
                          <div className="fw-semibold">{live.currency || 'N/D'}</div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">P/E Ratio</div>
                          <div className="fw-semibold">
                            {live.pe_ratio ? Number(live.pe_ratio).toFixed(2) : 'N/D'}
                          </div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">Capitalização</div>
                          <div className="fw-semibold">
                            {formatMarketCap(live.market_cap)}
                          </div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">52 Semanas Mín.</div>
                          <div className="fw-semibold">
                            {live.fifty_two_week_low ?? 'N/D'}
                          </div>
                        </Col>
                        <Col xs="6">
                          <div className="fintrack-muted small">52 Semanas Máx.</div>
                          <div className="fw-semibold">
                            {live.fifty_two_week_high ?? 'N/D'}
                          </div>
                        </Col>
                        {saved.fetched_at && (
                          <Col xs="12">
                            <div className="fintrack-muted small">
                              Snapshot guardado em:{' '}
                              {new Date(saved.fetched_at).toLocaleString('pt-PT')}
                            </div>
                          </Col>
                        )}
                      </Row>
                    </CardBody>
                  </Card>
                </Col>
              </Row>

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
            </>
          )
        )}
      </Container>
    </div>
  )
}

export default AssetDetailPage
