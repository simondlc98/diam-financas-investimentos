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
    <Container className="min-vh-100 d-flex align-items-center justify-content-center py-5">
      <Row className="w-100 justify-content-center">
        <Col xs="12" sm="10" md="6" lg="5" xl="4">
          <Card className="shadow-sm">
            <CardHeader className="bg-white pt-4 pb-0">
              <h4 className="text-center mb-3">Finanças &amp; Investimentos</h4>
              <Nav tabs justified>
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
                    Registar
                  </NavLink>
                </NavItem>
              </Nav>
            </CardHeader>
            <CardBody className="p-4">
              {error && (
                <Alert color="danger" className="py-2 small">
                  {error}
                </Alert>
              )}

              <Form onSubmit={handleSubmit}>
                <FormGroup>
                  <Label for="username">Utilizador</Label>
                  <Input
                    id="username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nome de utilizador"
                    required
                    autoComplete="username"
                  />
                </FormGroup>

                {mode === 'register' && (
                  <FormGroup>
                    <Label for="email">Email (opcional)</Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nome@exemplo.com"
                      autoComplete="email"
                    />
                  </FormGroup>
                )}

                <FormGroup>
                  <Label for="password">Palavra-passe</Label>
                  <Input
                    id="password"
                    type="password"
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
                  color="primary"
                  type="submit"
                  block
                  className="mt-3"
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
  )
}

export default LoginPage
