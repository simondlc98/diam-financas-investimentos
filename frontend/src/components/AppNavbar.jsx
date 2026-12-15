import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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
import { formatTicker, getDashboard, updateMe } from '../api/auth'
import { TradingViewTickerTape } from './TradingViewWidget'

const RISK_LABELS = {
  conservative: 'Conservador',
  moderate: 'Moderado',
  aggressive: 'Agressivo',
}

function AppNavbar({ user, onLogout, onUserUpdated }) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [email, setEmail] = useState(user.email || '')
  const [riskProfile, setRiskProfile] = useState(user.risk_profile || 'moderate')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [tapeSymbols, setTapeSymbols] = useState([])

  useEffect(() => {
    let active = true
    const loadWatchlist = () => {
      getDashboard()
        .then((data) => {
          if (!active) return
          const mapped = (data.assets || []).map((item) => ({
            proName: item.tradingview_symbol || item.ticker,
            title: formatTicker(item.ticker),
          }))
          setTapeSymbols(mapped)
        })
        .catch(() => {})
    }
    loadWatchlist()
    window.addEventListener('portfolio:updated', loadWatchlist)
    return () => {
      active = false
      window.removeEventListener('portfolio:updated', loadWatchlist)
    }
  }, [])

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

      {tapeSymbols.length > 0 && (
        <div className="fintrack-header">
          <TradingViewTickerTape symbols={tapeSymbols} />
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
                <option value="conservative">Conservador</option>
                <option value="moderate">Moderado</option>
                <option value="aggressive">Agressivo</option>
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
