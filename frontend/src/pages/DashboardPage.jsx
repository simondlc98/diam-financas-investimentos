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
  income: { text: 'Receita', color: 'success' },
  expense: { text: 'Despesa', color: 'danger' },
  investment: { text: 'Investimento', color: 'primary' },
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
    balance: '0.00',
    income: '0.00',
    expenses: '0.00',
    investments: '0.00',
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
            <div className="fintrack-label mb-1">DASHBOARD PESSOAL</div>
            <h2 className="mb-1">Olá, {user.username}</h2>
            <p className="fintrack-muted small mb-0">
              Resumo financeiro privado (apenas os teus dados)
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
                    <div className="fintrack-muted small">Saldo Disponível</div>
                    <h3 className="mt-2 mb-0">{summary.balance} €</h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Receitas</div>
                    <h3 className="mt-2 mb-0 fintrack-green">
                      +{summary.income} €
                    </h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Despesas</div>
                    <h3 className="mt-2 mb-0 fintrack-red">
                      -{summary.expenses} €
                    </h3>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="fintrack-card h-100">
                  <CardBody>
                    <div className="fintrack-muted small">Investimentos</div>
                    <h3 className="mt-2 mb-0 fintrack-blue">
                      {summary.investments} €
                    </h3>
                  </CardBody>
                </Card>
              </Col>
            </Row>

            <Card className="fintrack-card">
              <CardHeader className="bg-transparent border-bottom fw-semibold py-3">
                Movimentos recentes
              </CardHeader>
              <CardBody className="p-0">
                {transactions.length === 0 ? (
                  <div className="p-4 text-center fintrack-muted">
                    Ainda não tens movimentos registados na tua conta.
                  </div>
                ) : (
                  <Table responsive hover className="fintrack-table mb-0">
                    <thead>
                      <tr>
                        <th>Descrição</th>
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
