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
  Modal,
  ModalBody,
  ModalHeader,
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
  getAssetDetail,
} from '../api/auth'
import AppNavbar from '../components/AppNavbar'
import {
  TradingViewAdvancedChart,
  TradingViewCompanyProfile,
  TradingViewFundamentalData,
  TradingViewSymbolInfo,
  TradingViewSymbolNews,
} from '../components/TradingViewWidget'
import { ASSET_TYPE_LABELS } from '../utils/constants'

function AssetDetailPage({
  user,
  onLogout,
  onUserUpdated,
  watchlistSymbols,
  onWatchlistChange,
}) {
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
      <AppNavbar
        user={user}
        onLogout={onLogout}
        onUserUpdated={onUserUpdated}
        watchlistSymbols={watchlistSymbols}
        onWatchlistChange={onWatchlistChange}
      />

      <Container className="py-4">
        <div className="mb-3">
          <Link to="/dashboard" className="fintrack-green small text-decoration-none">
            ← Voltar ao portfólio
          </Link>
        </div>

        {error && <Alert color="warning">{error}</Alert>}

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
                    {formatTicker(asset.ticker)}{' '}
                    <span className="fintrack-muted fs-5">— {asset.name}</span>
                  </h2>
                </div>
                <Badge color={badge.color} pill className="px-3 py-2">
                  {badge.text}
                </Badge>
              </div>

              <Card className="fintrack-card mb-4">
                <CardHeader className="bg-transparent border-bottom fw-semibold py-2 small fintrack-muted">
                  Cotação em Tempo Real
                </CardHeader>
                <CardBody className="p-2">
                  <TradingViewSymbolInfo symbol={asset.tradingview_symbol} />
                </CardBody>
              </Card>

              <Card className="fintrack-card mb-4">
                <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                  Gráfico Interativo
                </CardHeader>
                <CardBody className="p-2">
                  <TradingViewAdvancedChart symbol={asset.tradingview_symbol} />
                </CardBody>
              </Card>

              <Card className="fintrack-card mb-4">
                <CardHeader className="bg-transparent border-bottom fw-semibold py-3 d-flex justify-content-between align-items-center">
                  <span>Posição aberta</span>
                  {asset.purchases?.length >= 2 && (
                    <Button
                      size="sm"
                      className="fintrack-btn-outline"
                      onClick={() => setShowPurchases(true)}
                    >
                      Ver todas
                    </Button>
                  )}
                </CardHeader>
                <CardBody>
                  <Row className="g-3">
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Quantidade</div>
                      <div className="fs-5 fw-bold">{formatQuantity(asset.quantity)}</div>
                    </Col>
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Preço Médio de Compra</div>
                      <div className="fs-5 fw-bold">
                        {formatNumber(asset.purchase_price)}{' '}
                        {asset.currency || ''}
                      </div>
                    </Col>
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Total Investido</div>
                      <div className="fs-5 fw-bold">
                        {formatNumber(asset.invested_value)} {asset.currency || ''}
                      </div>
                    </Col>
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Valor Atual</div>
                      <div className="fs-5 fw-bold">
                        {formatNumber(asset.current_value)} {asset.currency || ''}
                      </div>
                    </Col>
                    <Col xs="12">
                      <div className="fintrack-muted small">Lucro / Prejuízo</div>
                      {asset.quote_stale && !asset.quote_updated_at ? (
                        <div className="fintrack-muted small mt-1">
                          Sem cotação guardada ainda (a usar preço de compra). Atualiza as
                          cotações no dashboard para calcular o valor atual.
                        </div>
                      ) : (
                        <>
                          <div
                            className={`fs-4 fw-bold ${
                              pnlPositive ? 'fintrack-green' : 'fintrack-red'
                            }`}
                          >
                            {pnlPositive ? '+' : ''}
                            {formatNumber(asset.profit_loss)} ({pnlPositive ? '+' : ''}
                            {formatNumber(asset.profit_loss_pct)}%)
                          </div>
                          {asset.quote_updated_at && (
                            <div className="fintrack-muted small mt-1">
                              Cotação guardada em: {formatDateTime(asset.quote_updated_at)}
                              {asset.quote_stale && ' (desatualizada — atualiza no dashboard)'}
                            </div>
                          )}
                        </>
                      )}
                    </Col>
                  </Row>
                </CardBody>
              </Card>

              <Modal
                isOpen={showPurchases}
                toggle={() => setShowPurchases(false)}
                centered
                size="lg"
                contentClassName="fintrack-card"
                data-bs-theme="dark"
              >
                <ModalHeader
                  toggle={() => setShowPurchases(false)}
                  className="border-bottom px-4 py-3"
                >
                  Compras registadas — {formatTicker(asset.ticker)}
                </ModalHeader>
                <ModalBody className="p-0">
                  <Table responsive hover className="fintrack-table mb-0">
                    <thead>
                      <tr>
                        <th>Operação</th>
                        <th>Data</th>
                        <th>Quantidade</th>
                        <th>Preço Unitário</th>
                        <th>Valor</th>
                        <th>Notas</th>
                        <th className="text-end">P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(asset.purchases || []).map((p) => {
                        const pPositive = Number(p.profit_loss) >= 0
                        const isSell = p.operation_type === 'sell'
                        return (
                          <tr key={p.id}>
                            <td>
                              <Badge color={isSell ? 'warning' : 'success'}>
                                {isSell ? 'Venda' : 'Compra'}
                              </Badge>
                            </td>
                            <td className="fintrack-muted small">
                              {formatDate(p.executed_at) || '—'}
                            </td>
                            <td>{formatQuantity(p.quantity)}</td>
                            <td>
                              {formatNumber(p.purchase_price)} {asset.currency || ''}
                            </td>
                            <td>
                              {formatNumber(p.invested_value)} {asset.currency || ''}
                            </td>
                            <td className="fintrack-muted small">
                              {p.notes || '—'}
                            </td>
                            <td
                              className={`text-end fw-semibold ${
                                isSell
                                  ? 'fintrack-muted'
                                  : pPositive
                                    ? 'fintrack-green'
                                    : 'fintrack-red'
                              }`}
                            >
                              {isSell
                                ? '—'
                                : `${pPositive ? '+' : ''}${formatNumber(p.profit_loss)} (${pPositive ? '+' : ''}${formatNumber(p.profit_loss_pct)}%)`}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </Table>
                </ModalBody>
              </Modal>

              <Row className="g-4 mt-1">
                {isStock && (
                  <Col lg="6">
                    <Card className="fintrack-card h-100">
                      <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                        Sobre a Empresa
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
                        Indicadores Financeiros
                      </CardHeader>
                      <CardBody className="p-2">
                        <TradingViewFundamentalData symbol={asset.tradingview_symbol} />
                      </CardBody>
                    </Card>
                  </Col>
                )}
                <Col lg="12">
                  <Card className="fintrack-card h-100">
                    <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                      Notícias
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
                    ? `Última atualização dos dados históricos (${formatTicker(asset.ticker)}): ${formatDate(asset.last_synced_date)}.`
                    : `Dados históricos (${formatTicker(asset.ticker)}) ainda não atualizados.`
                  : `Ativos do tipo ${badge.text} não guardam histórico diário.`}
              </p>
            </>
          )
        )}
      </Container>
    </div>
  )
}

export default AssetDetailPage
