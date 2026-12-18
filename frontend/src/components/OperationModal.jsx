import { useEffect, useState } from 'react'
import {
  Alert,
  Button,
  Col,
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
  formatNumber,
  formatTicker,
  getMarketQuote,
  getMarketSuggestions,
} from '../api/auth'
import { ASSET_TYPE_OPTIONS } from '../utils/constants'

function OperationModal({ isOpen, onClose, onSaved, asset }) {
  const [suggestions, setSuggestions] = useState([])
  const [manual, setManual] = useState(false)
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
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen || asset || manual || suggestions.length > 0) return
    getMarketSuggestions()
      .then((res) => setSuggestions(res.suggestions || []))
      .catch(() => {})
  }, [isOpen, asset, manual, suggestions.length])

  async function lookupTicker(rawTicker, defaultType) {
    const clean = rawTicker.trim().toUpperCase()
    if (!clean) {
      setError('Introduz o código do ativo para obter a cotação.')
      return
    }
    setTicker(clean)
    if (defaultType) setAssetType(defaultType)
    setError('')
    setLoadingQuote(true)
    setQuote(null)
    try {
      const data = await getMarketQuote(clean)
      setQuote(data)
      if (data.name) setAssetName(data.name)
      if (data.current_price != null) setPurchasePrice(String(data.current_price))
    } catch (err) {
      setPurchasePrice('')
      setError(err.message)
    } finally {
      setLoadingQuote(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if ((!asset && !manual && !ticker.trim()) || !quantity || !purchasePrice) {
      setError('Preenche o código do ativo, a quantidade e o preço unitário.')
      return
    }
    if (!asset && manual && !assetName.trim()) {
      setError('Indica o nome do ativo manual.')
      return
    }
    if (Number(quantity) <= 0 || Number(purchasePrice) <= 0) {
      setError('A quantidade e o preço unitário devem ser positivos.')
      return
    }
    setError('')
    setSaving(true)
    try {
      await createAsset({
        ...(asset ? { asset_id: asset.id } : {
          ticker: manual ? '' : ticker.trim().toUpperCase(),
          name: assetName.trim(),
          asset_type: assetType,
        }),
        operation_type: operationType,
        quantity,
        purchase_price: purchasePrice,
        executed_at: executedAt || null,
        notes: notes.trim(),
      })
      setManual(false)
      setTicker('')
      setAssetName('')
      setAssetType('stock')
      setOperationType('buy')
      setQuantity('')
      setPurchasePrice('')
      setExecutedAt('')
      setNotes('')
      setQuote(null)
      onClose()
      await onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      toggle={onClose}
      centered
      size="lg"
      contentClassName="fintrack-card"
      data-bs-theme="dark"
    >
      <ModalHeader toggle={onClose} className="border-bottom px-4 py-3">
        Registar operação{asset ? ` — ${asset.name}` : ''}
      </ModalHeader>
      <ModalBody className="p-4">
        {error && (
          <Alert color="warning" className="py-2 small">
            {error}
          </Alert>
        )}

        {!asset && !manual && suggestions.length > 0 && (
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

        <Form onSubmit={handleSubmit} noValidate>
          {!asset && (
            <FormGroup check className="mb-3">
              <Input id="newAssetManual" type="checkbox" checked={manual} disabled={loadingQuote}
                onChange={(e) => {
                  setManual(e.target.checked)
                  setTicker('')
                  setAssetName('')
                  setQuote(null)
                  setPurchasePrice('')
                  setOperationType('buy')
                  setError('')
                }}
              />
              <Label for="newAssetManual" check>Registar manualmente (sem cotação)</Label>
            </FormGroup>
          )}
          {!asset && manual && (
            <FormGroup>
              <Label for="newAssetName" className="small fintrack-muted">Nome do ativo</Label>
              <Input id="newAssetName" className="fintrack-input" value={assetName}
                onChange={(e) => setAssetName(e.target.value)} maxLength={120} required />
            </FormGroup>
          )}
          {!asset && !manual && <FormGroup className="mb-3">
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
          </FormGroup>}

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
                  {(asset || !manual) && <option value="sell">Venda</option>}
                </Input>
              </FormGroup>
            </Col>
            {!asset && <Col md="3">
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
            </Col>}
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
            <Button type="button" className="fintrack-btn-outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" className="fintrack-btn-primary" disabled={saving}>
              {saving ? <Spinner size="sm" /> : 'Guardar operação'}
            </Button>
          </div>
        </Form>
      </ModalBody>
    </Modal>
  )
}

export default OperationModal
