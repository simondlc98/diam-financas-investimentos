import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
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
import { login, register } from '../api/auth'

function LoginPage({ onAuthenticated }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const mode = searchParams.get('mode') === 'register' ? 'register' : 'login'
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function switchMode(nextMode) {
    setSearchParams(nextMode === 'register' ? { mode: 'register' } : {})
    setError('')
    setSuccess('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setSubmitting(true)

    try {
      if (mode === 'login') {
        const data = await login({ username, password })
        onAuthenticated(data.user)
      } else {
        if (password !== confirmPassword) {
          setError('As palavras-passe não coincidem.')
          setSubmitting(false)
          return
        }
        await register({ username, email, password })
        setPassword('')
        setConfirmPassword('')
        setSearchParams({}, { replace: true })
        setSuccess('Conta criada com sucesso! Inicia sessão para continuar.')
      }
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
          <NavbarBrand tag={Link} to="/" className="fintrack-logo mb-0">
            Fin<span>Track</span>
          </NavbarBrand>
        </Container>
      </Navbar>

      <Container className="flex-grow-1 d-flex align-items-center py-5">
        <Row className="w-100 g-4 align-items-stretch justify-content-center">
          <Col lg="6" className="d-none d-lg-flex">
            <div className="fintrack-visual-panel p-5 d-flex flex-column justify-content-center w-100">
              <div className="fintrack-label mb-3">PORTFÓLIO DE ATIVOS</div>
              <h1 className="fintrack-headline mb-4">
                Acompanha os teus <span className="fintrack-green">ativos</span>{' '}
                num só lugar.
              </h1>
              <p className="fintrack-muted mb-0">
                Faz o tracking das tuas ações, criptomoedas e outros ativos de
                forma simples e organizada.
              </p>
            </div>
          </Col>

          <Col xs="12" sm="10" md="8" lg="6" xl="5" className="d-flex">
            <Card className="fintrack-card shadow-lg w-100 align-self-center">
              <CardHeader className="bg-transparent border-0 pt-4 px-4 pb-0">
                <Nav tabs justified className="fintrack-tabs" role="tablist">
                  <NavItem role="presentation">
                    <NavLink
                      href="#login"
                      role="tab"
                      aria-selected={mode === 'login'}
                      active={mode === 'login'}
                      onClick={(e) => {
                        e.preventDefault()
                        switchMode('login')
                      }}
                    >
                      Entrar
                    </NavLink>
                  </NavItem>
                  <NavItem role="presentation">
                    <NavLink
                      href="#register"
                      role="tab"
                      aria-selected={mode === 'register'}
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
                    ? 'Acede ao teu portfólio de ações, criptos e ativos.'
                    : 'Regista-te para começar a acompanhar o teu portfólio.'}
                </p>

                {success && (
                  <Alert color="success" className="py-2 small">
                    {success}
                  </Alert>
                )}

                {error && (
                  <Alert color="warning" className="py-2 small">
                    {error}
                  </Alert>
                )}

                <Form onSubmit={handleSubmit}>
                  <FormGroup className="mb-3">
                    <Label for="username" className="small fintrack-muted mb-2">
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
                    <FormGroup className="mb-3">
                      <Label for="email" className="small fintrack-muted mb-2">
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

                  <FormGroup className="mb-3">
                    <Label for="password" className="small fintrack-muted mb-2">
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

                  {mode === 'register' && (
                    <FormGroup className="mb-3">
                      <Label
                        for="confirmPassword"
                        className="small fintrack-muted mb-2"
                      >
                        Confirmar palavra-passe
                      </Label>
                      <Input
                        id="confirmPassword"
                        type="password"
                        className="fintrack-input"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repete a palavra-passe"
                        minLength={6}
                        required
                        autoComplete="new-password"
                      />
                    </FormGroup>
                  )}

                  <Button
                    type="submit"
                    block
                    className="fintrack-btn-primary mt-4"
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
