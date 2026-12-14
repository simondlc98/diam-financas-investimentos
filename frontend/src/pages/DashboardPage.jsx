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
    <div className="min-vh-100 bg-light">
      <Navbar color="white" light className="border-bottom shadow-sm px-3">
        <Container className="d-flex justify-content-between align-items-center">
          <NavbarBrand className="fw-bold mb-0">
            Finanças &amp; Investimentos
          </NavbarBrand>
          <div className="d-flex align-items-center gap-3">
            <span className="text-muted small">
              Sessão: <strong>{user.username}</strong>
            </span>
            <Button
              color="outline-danger"
              size="sm"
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
            <h3 className="mb-1">Dashboard de {user.username}</h3>
            <p className="text-muted small mb-0">
              Resumo financeiro privado (apenas os teus dados)
            </p>
          </div>
          <Badge color="secondary" pill>
            Mockup
          </Badge>
        </div>

        {error && <Alert color="danger">{error}</Alert>}

        {loading ? (
          <div className="text-center py-5">
            <Spinner color="primary" />
          </div>
        ) : (
          <>
            <Row className="g-3 mb-4">
              <Col xs="12" sm="6" lg="3">
                <Card className="shadow-sm h-100">
                  <CardBody>
                    <div className="text-muted small">Saldo Disponível</div>
                    <h4 className="mt-2 mb-0">{summary.balance} €</h4>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="shadow-sm h-100">
                  <CardBody>
                    <div className="text-muted small">Receitas</div>
                    <h4 className="mt-2 mb-0 text-success">
                      +{summary.income} €
                    </h4>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="shadow-sm h-100">
                  <CardBody>
                    <div className="text-muted small">Despesas</div>
                    <h4 className="mt-2 mb-0 text-danger">
                      -{summary.expenses} €
                    </h4>
                  </CardBody>
                </Card>
              </Col>
              <Col xs="12" sm="6" lg="3">
                <Card className="shadow-sm h-100">
                  <CardBody>
                    <div className="text-muted small">Investimentos</div>
                    <h4 className="mt-2 mb-0 text-primary">
                      {summary.investments} €
                    </h4>
                  </CardBody>
                </Card>
              </Col>
            </Row>

            <Card className="shadow-sm">
              <CardHeader className="bg-white fw-semibold">
                Movimentos recentes
              </CardHeader>
              <CardBody className="p-0">
                {transactions.length === 0 ? (
                  <div className="p-4 text-center text-muted">
                    Ainda não tens movimentos registados na tua conta.
                  </div>
                ) : (
                  <Table responsive hover className="mb-0">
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
                            <td>{item.category}</td>
                            <td>
                              <Badge color={badge.color}>{badge.text}</Badge>
                            </td>
                            <td>{item.date}</td>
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
