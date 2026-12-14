import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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
  Table,
} from 'reactstrap'
import { getDashboard } from '../api/auth'

const ENTRY_TYPE_LABELS = {
  stock: { text: 'Ações', color: 'success' },
  crypto: { text: 'Cripto', color: 'warning' },
  other: { text: 'Outros Ativos', color: 'primary' },
}

function DashboardPage({ user, onLogout }) {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loggingOut, setLoggingOut] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getDashboard()
      .then((data) => {
        if (active) setDashboard(data)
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
  }, [])

  async function handleLogoutClick() {
    setLoggingOut(true)
    await onLogout()
    setLoggingOut(false)
  }

  const summary = dashboard?.summary || {
    total_value: '0.00',
    stocks: '0.00',
    crypto: '0.00',
    other: '0.00',
  }
  const transactions = dashboard?.recent_transactions || []

  return (
    <div className="min-vh-100">
      <Navbar className="fintrack-header py-3">
        <Container className="d-flex justify-content-between align-items-center">
          <NavbarBrand tag={Link} to="/dashboard" className="fintrack-logo mb-0">
            Fin<span>Track</span>
          </NavbarBrand>
          <div className="d-flex align-items-center gap-3">
            <span className="fintrack-muted small">
              Sessão:{' '}
              <strong className="text-white">{user.username}</strong>
            </span>
            <Button
              size="sm"
              className="fintrack-btn-outline"
              onClick={handleLogoutClick}
              disabled={loggingOut}
            >
              {loggingOut ? <Spinner size="sm" /> : 'Terminar sessão'}
            </Button>
          </div>
        </Container>
      </Navbar>

      <Container className="py-4">
        <div className="d-flex justify-content-between align-items-center mb-4">
          <div>
            <div className="fintrack-label mb-1">PORTFÓLIO DE ATIVOS</div>
            <h2 className="mb-1">Olá, {user.username}</h2>
            <p className="fintrack-muted small mb-0">
              Tracking privado de ações, criptos e outros ativos
            </p>
          </div>
          <Badge pill className="fintrack-badge-mockup px-3 py-2">
            Mockup
          </Badge>
        </div>

        {error && <Alert color="danger">{error}</Alert>}

        {loading ? (
          <div className="text-center py-5">
            <Spinner className="fintrack-green" />
          </div>
        ) : (
          <>
            <Row className="g-3 mb-4">
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Valor Total</div>
                    <h3 className="mt-2 mb-0">{summary.total_value} €</h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Ações</div>
                    <h3 className="mt-2 mb-0 fintrack-green">
                      {summary.stocks} €
                    </h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Cripto</div>
                    <h3 className="mt-2 mb-0" style={{ color: 'var(--ft-yellow)' }}>
                      {summary.crypto} €
                    </h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Outros Ativos</div>
                    <h3 className="mt-2 mb-0 fintrack-blue">
                      {summary.other} €
                    </h3>
                  </CardBody>
                </Card>
              </Col>
            </Row>

            <Card className="fintrack-card">
              <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                Ativos recentes
              </CardHeader>
              <CardBody className="p-0">
                {transactions.length === 0 ? (
                  <div className="p-4 text-center fintrack-muted">
                    Ainda não tens ações, criptos ou ativos registados na tua conta.
                  </div>
                ) : (
                  <Table responsive hover className="fintrack-table mb-0">
                    <thead>
                      <tr>
                        <th>Ativo</th>
                        <th>Categoria</th>
                        <th>Tipo</th>
                        <th>Data</th>
                        <th className="text-end">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((item) => {
                        const badge = ENTRY_TYPE_LABELS[item.entry_type] || {
                          text: item.entry_type,
                          color: 'secondary',
                        }
                        return (
                          <tr key={item.id}>
                            <td>{item.title}</td>
                            <td className="fintrack-muted">{item.category}</td>
                            <td>
                              <Badge color={badge.color}>{badge.text}</Badge>
                            </td>
                            <td className="fintrack-muted">{item.date}</td>
                            <td className="text-end fw-semibold">
                              {item.amount} €
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </Table>
                )}
              </CardBody>
            </Card>
          </>
        )}
      </Container>
    </div>
  )
}

export default DashboardPage
