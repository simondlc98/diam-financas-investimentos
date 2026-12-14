import { useState } from 'react'
import {
  Alert,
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
  Nav,
  NavItem,
  NavLink,
  Navbar,
  NavbarBrand,
  Row,
  Spinner,
} from 'reactstrap'
import { login, register, setStoredToken } from '../api/auth'

function LoginPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  function switchMode(nextMode) {
    setMode(nextMode)
    setError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const data =
        mode === 'login'
          ? await login({ username, password })
          : await register({ username, email, password })

      setStoredToken(data.token)
      onAuthenticated(data.user)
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
          <span className="fintrack-muted small">Invest. Manage. Grow.</span>
        </Container>
      </Navbar>

      <Container className="flex-grow-1 d-flex align-items-center py-5">
        <Row className="w-100 g-4 align-items-stretch justify-content-center">
          <Col lg="6" className="d-none d-lg-flex">
            <div className="fintrack-visual-panel p-5 d-flex flex-column justify-content-center w-100">
              <div className="fintrack-label mb-3">GESTÃO FINANCEIRA</div>
              <h1 className="fintrack-headline mb-4">
                Controla as tuas <span className="fintrack-green">finanças</span>{' '}
                num só lugar.
              </h1>
              <p className="fintrack-muted mb-4">
                Acompanha receitas, despesas e investimentos com uma conta
                pessoal isolada e segura no Django.
              </p>
              <Row className="g-3 mt-2">
                <Col sm="6">
                  <Card className="fintrack-card p-3">
                    <div className="fintrack-muted small">Carteira</div>
                    <div className="fs-5 fw-bold fintrack-green mt-1">
                      100% Privada
                    </div>
                  </Card>
                </Col>
                <Col sm="6">
                  <Card className="fintrack-card p-3">
                    <div className="fintrack-muted small">Autenticação</div>
                    <div className="fs-5 fw-bold mt-1">Token DRF</div>
                  </Card>
                </Col>
              </Row>
            </div>
          </Col>

          <Col xs="12" sm="10" md="8" lg="6" xl="5" className="d-flex">
            <Card className="fintrack-card shadow-lg w-100 align-self-center">
              <CardHeader className="bg-transparent border-0 pt-4 px-4 pb-0">
                <Nav tabs justified className="fintrack-tabs">
                  <NavItem>
                    <NavLink
                      href="#login"
                      active={mode === 'login'}
                      onClick={(e) => {
                        e.preventDefault()
                        switchMode('login')
                      }}
                    >
                      Entrar
                    </NavLink>
                  </NavItem>
                  <NavItem>
                    <NavLink
                      href="#register"
                      active={mode === 'register'}
                      onClick={(e) => {
                        e.preventDefault()
                        switchMode('register')
                      }}
                    >
                      Criar conta
                    </NavLink>
                  </NavItem>
                </Nav>
              </CardHeader>
              <CardBody className="p-4">
                <h4 className="mb-1">
                  {mode === 'login' ? 'Iniciar sessão' : 'Criar nova conta'}
                </h4>
                <p className="fintrack-muted small mb-4">
                  {mode === 'login'
                    ? 'Acede ao teu dashboard financeiro pessoal.'
                    : 'Regista-te para começar a acompanhar o teu portfólio.'}
                </p>

                {error && (
                  <Alert color="danger" className="py-2 small">
                    {error}
                  </Alert>
                )}

                <Form onSubmit={handleSubmit}>
                  <FormGroup>
                    <Label for="username" className="small fintrack-muted">
                      Utilizador
                    </Label>
                    <Input
                      id="username"
                      type="text"
                      className="fintrack-input"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Nome de utilizador"
                      required
                      autoComplete="username"
                    />
                  </FormGroup>

                  {mode === 'register' && (
                    <FormGroup>
                      <Label for="email" className="small fintrack-muted">
                        Email (opcional)
                      </Label>
                      <Input
                        id="email"
                        type="email"
                        className="fintrack-input"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nome@exemplo.com"
                        autoComplete="email"
                      />
                    </FormGroup>
                  )}

                  <FormGroup>
                    <Label for="password" className="small fintrack-muted">
                      Palavra-passe
                    </Label>
                    <Input
                      id="password"
                      type="password"
                      className="fintrack-input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === 'register' ? 'Mínimo 6 caracteres' : '••••••••'
                      }
                      minLength={mode === 'register' ? 6 : undefined}
                      required
                      autoComplete={
                        mode === 'login' ? 'current-password' : 'new-password'
                      }
                    />
                  </FormGroup>

                  <Button
                    type="submit"
                    block
                    className="fintrack-btn-primary mt-3"
                    disabled={submitting}
                  >
                    {submitting ? (
                      <Spinner size="sm" />
                    ) : mode === 'login' ? (
                      'Entrar'
                    ) : (
                      'Criar conta'
                    )}
                  </Button>
                </Form>
              </CardBody>
            </Card>
          </Col>
        </Row>
      </Container>
    </div>
  )
}

export default LoginPage
