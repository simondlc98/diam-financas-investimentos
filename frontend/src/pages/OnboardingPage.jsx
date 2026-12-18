import { useEffect, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Col,
  Container,
  Form,
  FormGroup,
  Input,
  Label,
  Navbar,
  NavbarBrand,
  Progress,
  Row,
  Spinner,
  Table,
} from 'reactstrap'
import {
  completeOnboarding,
  formatNumber,
  formatQuantity,
  formatTicker,
  getMarketQuote,
  getMarketSuggestions,
} from '../api/auth'
import { ASSET_TYPE_OPTIONS, RISK_OPTIONS } from '../utils/constants'

function OnboardingPage({ user, onCompleted, onLogout }) {
  const [step, setStep] = useState(1)
  const [riskProfile, setRiskProfile] = useState(user.risk_profile || 'moderate')
  const [suggestions, setSuggestions] = useState([])
  const [manual, setManual] = useState(false)
  const [manualName, setManualName] = useState('')
  const [selectedTicker, setSelectedTicker] = useState('')
  const [customTicker, setCustomTicker] = useState('')
  const [quote, setQuote] = useState(null)
  const [loadingQuote, setLoadingQuote] = useState(false)
  const [assetType, setAssetType] = useState('stock')
  const [quantity, setQuantity] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [executedAt, setExecutedAt] = useState('')
  const [notes, setNotes] = useState('')
  const [assets, setAssets] = useState([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getMarketSuggestions()
      .then((res) => setSuggestions(res.suggestions || []))
      .catch(() => {})
  }, [])

  async function loadTickerQuote(ticker, defaultType = 'stock') {
    const clean = ticker.trim().toUpperCase()
    if (!clean) {
      setError('Introduz o código de um ativo para pesquisar.')
      return
    }
    setError('')
    setManual(false)
    setManualName('')
    setSelectedTicker('')
    setPurchasePrice('')
    setAssetType(defaultType)
    setLoadingQuote(true)
    setQuote(null)
    try {
      const data = await getMarketQuote(clean)
      setSelectedTicker(clean)
      setQuote(data)
      if (data.current_price != null) {
        setPurchasePrice(String(data.current_price))
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingQuote(false)
    }
  }

  function handleAddAsset(e) {
    e.preventDefault()
    if ((!manual && !selectedTicker) || (manual && !manualName.trim()) || !quantity || !purchasePrice) {
      setError('Preenche a quantidade e o preço de compra.')
      return
    }
    setError('')
    setAssets((prev) => [
      ...prev,
      {
        ticker: manual ? '' : selectedTicker,
        name: manual ? manualName.trim() : quote?.name || selectedTicker,
        asset_type: assetType,
        quantity,
        purchase_price: purchasePrice,
        executed_at: executedAt || null,
        notes,
        currency: manual ? 'EUR' : quote?.currency || 'USD',
      },
    ])
    setManual(false)
    setManualName('')
    setSelectedTicker('')
    setCustomTicker('')
    setQuote(null)
    setQuantity('')
    setPurchasePrice('')
    setExecutedAt('')
    setNotes('')
  }

  function handleRemoveAsset(index) {
    setAssets((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleFinish() {
    setError('')
    setSubmitting(true)
    try {
      const payload = {
        risk_profile: riskProfile,
        assets: assets.map(({ currency: _c, ...rest }) => rest),
      }
      const data = await completeOnboarding(payload)
      onCompleted(data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-vh-100 d-flex flex-column">
      <Navbar className="fintrack-header py-3">
        <Container className="d-flex justify-content-between align-items-center">
          <NavbarBrand tag="span" className="fintrack-logo mb-0">
            Fin<span>Track</span>
          </NavbarBrand>
          <Button size="sm" className="fintrack-btn-outline" onClick={onLogout}>
            Terminar sessão
          </Button>
        </Container>
      </Navbar>

      <Container className="py-4 flex-grow-1" style={{ maxWidth: '920px' }}>
        <div className="mb-4">
          <div className="fintrack-label mb-1">CONFIGURAÇÃO INICIAL (ÚNICA)</div>
          <h2 className="mb-2">Bem-vindo, {user.username}</h2>
          <Progress value={(step / 3) * 100} color="success" style={{ height: '6px' }} />
        </div>

        {error && (
          <Alert color="warning" className="py-2 small">
            {error}
          </Alert>
        )}

        {step === 1 && (
          <Card className="fintrack-card">
            <CardHeader className="bg-transparent border-bottom py-3 fw-semibold">
              1. Define o teu perfil de risco
            </CardHeader>
            <CardBody className="p-4">
              <Row className="g-3 mb-4">
                {RISK_OPTIONS.map((opt) => {
                  const active = riskProfile === opt.value
                  return (
                    <Col md="4" key={opt.value}>
                      <Card
                        role="button"
                        tabIndex={0}
                        aria-pressed={active}
                        onClick={() => setRiskProfile(opt.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setRiskProfile(opt.value)
                          }
                        }}
                        className="fintrack-card h-100 p-3"
                        style={{
                          borderColor: active ? 'var(--ft-green)' : 'var(--ft-border)',
                          cursor: 'pointer',
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <strong>{opt.title}</strong>
                          {active && <Badge color="success">Selecionado</Badge>}
                        </div>
                        <p className="fintrack-muted small mb-0">{opt.description}</p>
                      </Card>
                    </Col>
                  )
                })}
              </Row>
              <div className="d-flex justify-content-end">
                <Button className="fintrack-btn-primary" onClick={() => setStep(2)}>
                  Continuar para ativos
                </Button>
              </div>
            </CardBody>
          </Card>
        )}

        {step === 2 && (
          <Card className="fintrack-card">
            <CardHeader className="bg-transparent border-bottom py-3 fw-semibold">
              2. Adiciona os teus primeiros ativos
            </CardHeader>
            <CardBody className="p-4">
              <div className="fintrack-muted small mb-2">Sugestões populares:</div>
              <div className="d-flex flex-wrap gap-2 mb-4">
                {suggestions.map((item) => (
                  <Button
                    key={item.ticker}
                    size="sm"
                    color={selectedTicker === item.ticker ? 'success' : 'secondary'}
                    outline={selectedTicker !== item.ticker}
                    onClick={() => loadTickerQuote(item.ticker, item.asset_type)}
                  >
                    {formatTicker(item.ticker)} — {item.name}
                  </Button>
                ))}
              </div>

              <Form
                onSubmit={(e) => {
                  e.preventDefault()
                  loadTickerQuote(customTicker, assetType)
                }}
                className="mb-4"
              >
                <Label for="customTicker" className="small fintrack-muted mb-2">
                  Ou pesquisa outro ativo (ex: TSLA, AMZN, GALP.LS, SOL-USD)
                </Label>
                <div className="d-flex gap-2">
                  <Input
                    id="customTicker"
                    className="fintrack-input"
                    value={customTicker}
                    onChange={(e) => setCustomTicker(e.target.value)}
                    placeholder="Código do ativo (ex: TSLA)"
                  />
                  <Button type="submit" className="fintrack-btn-primary" disabled={loadingQuote}>
                    {loadingQuote ? <Spinner size="sm" /> : 'Pesquisar'}
                  </Button>
                </div>
              </Form>

              <Button className="fintrack-btn-outline mb-3" disabled={loadingQuote}
                onClick={() => {
                  setManual(true)
                  setQuote(null)
                  setSelectedTicker('')
                  setPurchasePrice('')
                  setError('')
                }}>
                Registar manualmente (sem cotação)
              </Button>
              {(quote || manual) && (
                <Card className="fintrack-card p-3 mb-4" style={{ borderColor: 'var(--ft-green)' }}>
                  {quote && <>
                  <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
                    <div>
                      <h5 className="mb-0">
                        {formatTicker(quote.ticker)}{' '}
                        <span className="fintrack-muted fs-6">— {quote.name}</span>
                      </h5>
                      <div className="fintrack-muted small">Setor: {quote.sector}</div>
                    </div>
                    <div className="text-end">
                      <div className="fs-5 fw-bold fintrack-green">
                        {formatNumber(quote.current_price)} {quote.currency}
                      </div>
                      {quote.day_change_pct !== null && (
                        <div className={`small ${quote.day_change_pct >= 0 ? 'fintrack-green' : 'fintrack-red'}`}>
                          Dia: {quote.day_change_pct >= 0 ? '+' : ''}
                          {formatNumber(quote.day_change_pct)}%
                        </div>
                      )}
                    </div>
                  </div>
                  <Row className="g-2 small fintrack-muted mb-3">
                    <Col sm="4">
                      P/E: {quote.pe_ratio ? formatNumber(quote.pe_ratio) : 'N/D'}
                    </Col>
                    <Col sm="4">
                      52s Mín:{' '}
                      {quote.fifty_two_week_low != null
                        ? formatNumber(quote.fifty_two_week_low)
                        : 'N/D'}
                    </Col>
                    <Col sm="4">
                      52s Máx:{' '}
                      {quote.fifty_two_week_high != null
                        ? formatNumber(quote.fifty_two_week_high)
                        : 'N/D'}
                    </Col>
                  </Row>
                  </>}

                  <Form onSubmit={handleAddAsset}>
                    {manual && (
                      <FormGroup>
                        <Label for="manualAssetName" className="small fintrack-muted">Nome do ativo</Label>
                        <Input id="manualAssetName" className="fintrack-input" value={manualName}
                          onChange={(e) => setManualName(e.target.value)} maxLength={120} required />
                      </FormGroup>
                    )}
                    <Row className="g-3">
                      <Col md="3">
                        <FormGroup className="mb-2">
                          <Label className="small fintrack-muted">Tipo</Label>
                          <Input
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
                        <FormGroup className="mb-2">
                          <Label className="small fintrack-muted">Quantidade</Label>
                          <Input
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
                        <FormGroup className="mb-2">
                          <Label className="small fintrack-muted">Preço de compra</Label>
                          <Input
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
                      <Col md="3">
                        <FormGroup className="mb-2">
                          <Label className="small fintrack-muted">Data (opcional)</Label>
                          <Input
                            type="date"
                            className="fintrack-input"
                            value={executedAt}
                            onChange={(e) => setExecutedAt(e.target.value)}
                          />
                        </FormGroup>
                      </Col>
                    </Row>
                    <FormGroup className="mb-3">
                      <Label className="small fintrack-muted">Notas (opcional)</Label>
                      <Input
                        className="fintrack-input"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ex: Posição de longo prazo"
                      />
                    </FormGroup>
                    <Button type="submit" className="fintrack-btn-primary" size="sm">
                      + Adicionar ao portfólio
                    </Button>
                  </Form>
                </Card>
              )}

              {assets.length > 0 && (
                <Table responsive hover className="fintrack-table mb-4">
                  <thead>
                    <tr>
                      <th>Ativo</th>
                      <th>Nome</th>
                      <th>Qtd</th>
                      <th>Preço Compra</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {assets.map((a, idx) => (
                      <tr key={`${a.ticker}-${idx}`}>
                        <td className="fw-bold">{formatTicker(a.ticker) || "Manual"}</td>
                        <td>{a.name}</td>
                        <td>{formatQuantity(a.quantity)}</td>
                        <td>
                          {formatNumber(a.purchase_price)} {a.currency}
                        </td>
                        <td className="text-end">
                          <Button
                            size="sm"
                            color="link"
                            className="fintrack-red p-0"
                            onClick={() => handleRemoveAsset(idx)}
                          >
                            Remover
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}

              <div className="d-flex justify-content-between">
                <Button className="fintrack-btn-outline" onClick={() => setStep(1)}>
                  Voltar
                </Button>
                <Button className="fintrack-btn-primary" onClick={() => setStep(3)}>
                  Rever e concluir
                </Button>
              </div>
            </CardBody>
          </Card>
        )}

        {step === 3 && (
          <Card className="fintrack-card">
            <CardHeader className="bg-transparent border-bottom py-3 fw-semibold">
              3. Confirmar configuração inicial
            </CardHeader>
            <CardBody className="p-4">
              <p className="mb-2">
                <strong>Perfil de risco:</strong>{' '}
                <Badge color="success">
                  {RISK_OPTIONS.find((r) => r.value === riskProfile)?.title}
                </Badge>
              </p>
              {assets.length === 0 ? (
                <Alert color="warning" className="py-2 small my-3">
                  Não adicionaste nenhum ativo. Podes concluir agora e adicionar ativos mais
                  tarde no dashboard.
                </Alert>
              ) : (
                <p className="fintrack-muted small mb-4">
                  Ativos a registar: <strong>{assets.length}</strong>. Este onboarding só
                  corre uma vez e os dados ficam guardados na tua conta.
                </p>
              )}
              <div className="d-flex justify-content-between">
                <Button className="fintrack-btn-outline" onClick={() => setStep(2)}>
                  Voltar
                </Button>
                <Button
                  className="fintrack-btn-primary"
                  onClick={handleFinish}
                  disabled={submitting}
                >
                  {submitting ? <Spinner size="sm" /> : 'Concluir e abrir Dashboard'}
                </Button>
              </div>
            </CardBody>
          </Card>
        )}
      </Container>
    </div>
  )
}

export default OnboardingPage
