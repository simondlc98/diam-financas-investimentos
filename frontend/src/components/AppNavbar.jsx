import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import {
  Alert,
  Badge,
  Button,
  Container,
  DropdownItem,
  DropdownMenu,
  DropdownToggle,
  Form,
  FormGroup,
  Input,
  Label,
  Modal,
  ModalBody,
  ModalHeader,
  Navbar,
  NavbarBrand,
  Spinner,
  UncontrolledDropdown,
} from 'reactstrap'
import { getPortfolioSymbols, updateMe } from '../api/auth'
import { RISK_LABELS, RISK_OPTIONS } from '../utils/constants'
import { TradingViewTickerTape } from './TradingViewWidget'

function AppNavbar({
  user,
  onLogout,
  onUserUpdated,
  watchlistSymbols,
  onWatchlistChange,
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [email, setEmail] = useState(user.email || '')
  const [riskProfile, setRiskProfile] = useState(user.risk_profile || 'moderate')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Only fetch lightweight symbols when landing directly on a secondary page (e.g. /ativos/:slug)
    if (watchlistSymbols !== null) {
      return
    }
    let active = true
    getPortfolioSymbols()
      .then((data) => {
        if (active && onWatchlistChange) {
          onWatchlistChange(data.symbols || [], true)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [watchlistSymbols, onWatchlistChange])

  function openSettings() {
    setEmail(user.email || '')
    setRiskProfile(user.risk_profile || 'moderate')
    setError('')
    setSettingsOpen(true)
  }

  async function handleSaveSettings(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const updated = await updateMe({ email, risk_profile: riskProfile })
      if (onUserUpdated) {
        onUserUpdated(updated)
      }
      setSettingsOpen(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Navbar className="fintrack-header py-3">
        <Container className="d-flex justify-content-between align-items-center">
          <NavbarBrand tag={Link} to="/dashboard" className="fintrack-logo mb-0">
            Fin<span>Track</span>
          </NavbarBrand>

          <nav className="d-flex flex-wrap justify-content-center gap-2 gap-sm-3 mx-auto order-3 order-md-0 mt-2 mt-md-0" aria-label="Secções">
            <NavLink className="ft-section" to="/dashboard">Carteira</NavLink>
            <NavLink className="ft-section" to="/financas">Finanças</NavLink>
            <NavLink className="ft-section" to="/comparador">Comparador</NavLink>
            <NavLink className="ft-section" to="/noticias">Notícias</NavLink>
            <NavLink className="ft-section" to="/forum">Fórum</NavLink>
          </nav>
          <UncontrolledDropdown>
            <DropdownToggle
              caret
              size="sm"
              className="fintrack-btn-outline d-flex align-items-center gap-2 px-3 py-2"
            >
              <span className="fw-semibold">{user.username}</span>
              <Badge color="success" pill>
                {RISK_LABELS[user.risk_profile] || user.risk_profile}
              </Badge>
            </DropdownToggle>
            <DropdownMenu end dark className="fintrack-card mt-2">
              <DropdownItem header className="fintrack-muted small">
                Conta: {user.username}
              </DropdownItem>
              <DropdownItem onClick={openSettings}>
                Definições
              </DropdownItem>
              <DropdownItem divider />
              <DropdownItem className="fintrack-red" onClick={onLogout}>
                Terminar sessão
              </DropdownItem>
            </DropdownMenu>
          </UncontrolledDropdown>
        </Container>
      </Navbar>

      {watchlistSymbols && watchlistSymbols.length > 0 && (
        <div className="fintrack-header">
          <TradingViewTickerTape symbols={watchlistSymbols} />
        </div>
      )}

      <Modal
        isOpen={settingsOpen}
        toggle={() => setSettingsOpen(false)}
        centered
        contentClassName="fintrack-card"
        data-bs-theme="dark"
      >
        <ModalHeader
          toggle={() => setSettingsOpen(false)}
          className="border-bottom px-4 py-3"
        >
          Definições da conta
        </ModalHeader>
        <ModalBody className="p-4">
          {error && (
            <Alert color="warning" className="py-2 small">
              {error}
            </Alert>
          )}
          <Form onSubmit={handleSaveSettings}>
            <FormGroup className="mb-3">
              <Label className="small fintrack-muted mb-2">Utilizador</Label>
              <Input className="fintrack-input" value={user.username} disabled />
            </FormGroup>
            <FormGroup className="mb-3">
              <Label for="settingsEmail" className="small fintrack-muted mb-2">
                Email
              </Label>
              <Input
                id="settingsEmail"
                type="email"
                className="fintrack-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@exemplo.com"
              />
            </FormGroup>
            <FormGroup className="mb-4">
              <Label for="settingsRisk" className="small fintrack-muted mb-2">
                Perfil de risco
              </Label>
              <Input
                id="settingsRisk"
                type="select"
                className="fintrack-input"
                value={riskProfile}
                onChange={(e) => setRiskProfile(e.target.value)}
              >
                {RISK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.title}
                  </option>
                ))}
              </Input>
            </FormGroup>
            <div className="d-flex justify-content-end gap-2">
              <Button
                type="button"
                className="fintrack-btn-outline"
                onClick={() => setSettingsOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="fintrack-btn-primary"
                disabled={saving}
              >
                {saving ? <Spinner size="sm" /> : 'Guardar'}
              </Button>
            </div>
          </Form>
        </ModalBody>
      </Modal>
    </>
  )
}

export default AppNavbar
