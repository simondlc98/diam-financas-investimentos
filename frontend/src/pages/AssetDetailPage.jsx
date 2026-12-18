import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Col,
  Container,
  Input,
  Modal,
  ModalBody,
  ModalHeader,
  Row,
  Spinner,
  Table,
} from 'reactstrap'
import {
  deleteOperation,
  formatDate,
  formatDateTime,
  formatNumber,
  formatQuantity,
  formatTicker,
  getAssetDetail,
  updateOperation,
} from '../api/auth'
import AppNavbar from '../components/AppNavbar'
import OperationModal from '../components/OperationModal'
import {
  TradingViewAdvancedChart,
  TradingViewCompanyProfile,
  TradingViewFundamentalData,
  TradingViewSymbolInfo,
  TradingViewSymbolNews,
} from '../components/TradingViewWidget'
import { ASSET_TYPE_LABELS } from '../utils/constants'

function PositionEvolutionChart({ evolution, currency }) {
  if (!evolution || evolution.length < 2) return null

  const width = 640
  const height = 180
  const pad = 16
  const allValues = evolution.flatMap((pt) => [pt.market_value, pt.invested])
  const minVal = Math.min(...allValues)
  const maxVal = Math.max(...allValues)
  const span = maxVal - minVal || 1

  const toCoords = (key) =>
    evolution
      .map((pt, idx) => {
        const x = pad + (idx / (evolution.length - 1)) * (width - pad * 2)
        const y = height - pad - ((pt[key] - minVal) / span) * (height - pad * 2)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')

  const latest = evolution[evolution.length - 1]

  return (
    <Card className="fintrack-card mb-4">
      <CardHeader className="bg-transparent border-bottom px-4 py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
        <span>Evolução da Posição</span>
        <span className="fintrack-muted small">
          Mercado: <strong className="fintrack-green">{formatNumber(latest.market_value)} {currency}</strong>
          {' · '}
          Investido: <strong className="text-white">{formatNumber(latest.invested)} {currency}</strong>
        </span>
      </CardHeader>
      <CardBody className="px-4 py-3">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-100" style={{ maxHeight: '200px' }}>
          <polyline
            fill="none"
            stroke="#9298a3"
            strokeWidth="2"
            strokeDasharray="4 4"
            points={toCoords('invested')}
          />
          <polyline
            fill="none"
            stroke="#b5f86b"
            strokeWidth="2.5"
            points={toCoords('market_value')}
          />
        </svg>
        <div className="d-flex justify-content-between fintrack-muted small mt-1">
          <span>{formatDate(evolution[0].date)}</span>
          <span>Verde: Valor de mercado · Cinza tracejado: Investido</span>
          <span>{formatDate(latest.date)}</span>
        </div>
      </CardBody>
    </Card>
  )
}

function AssetDetailPage({
  user,
  onLogout,
  onUserUpdated,
  watchlistSymbols,
  onWatchlistChange,
}) {
  const { slug } = useParams()
  const navigate = useNavigate()
  const [asset, setAsset] = useState(null)
  const [operationOpen, setOperationOpen] = useState(false)
  const [showPurchases, setShowPurchases] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [editingOpId, setEditingOpId] = useState(null)
  const [editForm, setEditForm] = useState({
    operation_type: 'buy',
    quantity: '',
    unit_price: '',
    executed_at: '',
    notes: '',
  })
  const [opError, setOpError] = useState('')
  const [opBusy, setOpBusy] = useState(false)

  const reloadAsset = useCallback(() => {
    return getAssetDetail(slug).then((data) => {
      setAsset(data)
      setError('')
    })
  }, [slug])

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

  function startEdit(op) {
    setOpError('')
    setEditingOpId(op.id)
    setEditForm({
      operation_type: op.operation_type,
      quantity: op.quantity,
      unit_price: op.purchase_price,
      executed_at: op.executed_at || '',
      notes: op.notes || '',
    })
  }

  async function handleSaveEdit(opId) {
    setOpError('')
    setOpBusy(true)
    try {
      await updateOperation(opId, editForm)
      setEditingOpId(null)
      await reloadAsset()
      if (onWatchlistChange) onWatchlistChange(null)
    } catch (err) {
      setOpError(err.message)
    } finally {
      setOpBusy(false)
    }
  }

  async function handleDeleteOp(opId) {
    setOpError('')
    setOpBusy(true)
    try {
      const res = await deleteOperation(opId)
      if (onWatchlistChange) onWatchlistChange(null)
      if (Number(res.quantity) === 0) {
        setShowPurchases(false)
        navigate('/dashboard')
        return
      }
      await reloadAsset()
    } catch (err) {
      setOpError(err.message)
    } finally {
      setOpBusy(false)
    }
  }

  const badge = ASSET_TYPE_LABELS[asset?.asset_type] || {
    text: asset?.asset_type || '',
    color: 'secondary',
  }
  const pnlPositive = Number(asset?.profit_loss || 0) >= 0
  const isManual = asset?.is_manual || !asset?.ticker
  const isStock = asset?.asset_type === 'stock' && !isManual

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
                    {isManual ? asset.name : formatTicker(asset.ticker)}{' '}
                    {!isManual && <span className="fintrack-muted fs-5">— {asset.name}</span>}
                  </h2>
                </div>
                <Badge color={badge.color} pill className="px-3 py-2">
                  {badge.text}
                </Badge>
              </div>

              {!isManual && <>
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
              </>}

              <Card className="fintrack-card mb-4">
                <CardHeader className="bg-transparent border-bottom fw-semibold py-3 d-flex justify-content-between align-items-center">
                  <span>Posição aberta</span>
                  <div className="d-flex gap-2">
                  <Button size="sm" className="fintrack-btn-primary" onClick={() => setOperationOpen(true)}>
                    + Registar operação
                  </Button>
                  {asset.purchases?.length >= 1 && (
                    <Button
                      size="sm"
                      className="fintrack-btn-outline"
                      onClick={() => {
                        setOpError('')
                        setEditingOpId(null)
                        setShowPurchases(true)
                      }}
                    >
                      {asset.purchases.length >= 2 ? 'Ver todas' : 'Gerir operação'}
                    </Button>
                  )}
                  </div>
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
                        {formatNumber(asset.purchase_price)} {asset.currency || ''}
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
                    <Col xs="6" md="3">
                      <div className="fintrack-muted small">Data de compra</div>
                      <div className="fs-5 fw-bold">{formatDate(asset.purchase_date) || '—'}</div>
                    </Col>
                    <Col xs="12">
                      <div className="fintrack-muted small">Lucro / Prejuízo</div>
                      {isManual ? (
                        <div className="fintrack-muted small mt-1">Sem cotação de mercado. O valor atual corresponde ao montante investido.</div>
                      ) : asset.quote_stale && !asset.quote_updated_at ? (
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

              <PositionEvolutionChart
                evolution={asset.evolution}
                currency={asset.currency || ''}
              />

              <Modal
                isOpen={showPurchases}
                toggle={() => setShowPurchases(false)}
                centered
                size="xl"
                contentClassName="fintrack-card"
                data-bs-theme="dark"
              >
                <ModalHeader
                  toggle={() => setShowPurchases(false)}
                  className="border-bottom px-4 py-3"
                >
                  Operações registadas — {formatTicker(asset.ticker) || asset.name}
                </ModalHeader>
                <ModalBody className="p-0">
                  {opError && (
                    <Alert color="warning" className="m-3 py-2 small">
                      {opError}
                    </Alert>
                  )}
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
                        <th className="text-end">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(asset.purchases || []).map((p) => {
                        const pPositive = Number(p.profit_loss) >= 0
                        const isSell = p.operation_type === 'sell'
                        const isEditing = editingOpId === p.id
                        return (
                          <tr key={p.id}>
                            <td>
                              {isEditing ? (
                                <Input
                                  type="select"
                                  bsSize="sm"
                                  className="fintrack-input"
                                  value={editForm.operation_type}
                                  onChange={(e) =>
                                    setEditForm((f) => ({ ...f, operation_type: e.target.value }))
                                  }
                                >
                                  <option value="buy">Compra</option>
                                  <option value="sell">Venda</option>
                                </Input>
                              ) : (
                                <Badge color={isSell ? 'warning' : 'success'}>
                                  {isSell ? 'Venda' : 'Compra'}
                                </Badge>
                              )}
                            </td>
                            <td className="fintrack-muted small">
                              {isEditing ? (
                                <Input
                                  type="date"
                                  bsSize="sm"
                                  className="fintrack-input"
                                  value={editForm.executed_at}
                                  onChange={(e) =>
                                    setEditForm((f) => ({ ...f, executed_at: e.target.value }))
                                  }
                                />
                              ) : (
                                formatDate(p.executed_at) || '—'
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <Input
                                  type="number"
                                  step="any"
                                  bsSize="sm"
                                  className="fintrack-input"
                                  value={editForm.quantity}
                                  onChange={(e) =>
                                    setEditForm((f) => ({ ...f, quantity: e.target.value }))
                                  }
                                />
                              ) : (
                                formatQuantity(p.quantity)
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <Input
                                  type="number"
                                  step="any"
                                  bsSize="sm"
                                  className="fintrack-input"
                                  value={editForm.unit_price}
                                  onChange={(e) =>
                                    setEditForm((f) => ({ ...f, unit_price: e.target.value }))
                                  }
                                />
                              ) : (
                                `${formatNumber(p.purchase_price)} ${asset.currency || ''}`
                              )}
                            </td>
                            <td>
                              {formatNumber(p.invested_value)} {asset.currency || ''}
                            </td>
                            <td className="fintrack-muted small">
                              {isEditing ? (
                                <Input
                                  bsSize="sm"
                                  className="fintrack-input"
                                  value={editForm.notes}
                                  onChange={(e) =>
                                    setEditForm((f) => ({ ...f, notes: e.target.value }))
                                  }
                                />
                              ) : (
                                p.notes || '—'
                              )}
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
                              {isSell || p.profit_loss == null
                                ? '—'
                                : `${pPositive ? '+' : ''}${formatNumber(p.profit_loss)} (${pPositive ? '+' : ''}${formatNumber(p.profit_loss_pct)}%)`}
                            </td>
                            <td className="text-end text-nowrap">
                              {isEditing ? (
                                <div className="d-flex justify-content-end gap-2">
                                  <Button
                                    size="sm"
                                    className="fintrack-btn-primary"
                                    disabled={opBusy}
                                    onClick={() => handleSaveEdit(p.id)}
                                  >
                                    Guardar
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="fintrack-btn-outline"
                                    onClick={() => setEditingOpId(null)}
                                  >
                                    Cancelar
                                  </Button>
                                </div>
                              ) : (
                                <div className="d-flex justify-content-end gap-2">
                                  <Button
                                    size="sm"
                                    className="fintrack-btn-outline"
                                    onClick={() => startEdit(p)}
                                  >
                                    Editar
                                  </Button>
                                  <Button
                                    size="sm"
                                    color="link"
                                    className="fintrack-red p-0"
                                    disabled={opBusy}
                                    onClick={() => handleDeleteOp(p.id)}
                                  >
                                    Remover
                                  </Button>
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </Table>
                </ModalBody>
              </Modal>

              {!isManual && <>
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
              </>}
              <OperationModal
                isOpen={operationOpen}
                asset={asset}
                onClose={() => setOperationOpen(false)}
                onSaved={() => reloadAsset().catch(() => navigate('/dashboard'))}
              />
            </>
          )
        )}
      </Container>
    </div>
  )
}

export default AssetDetailPage
