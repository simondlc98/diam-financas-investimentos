import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Container, Spinner } from 'reactstrap'
import { getMe, getStoredToken, logout, setStoredToken } from './api/auth'
import DashboardPage from './pages/DashboardPage'
import LoginPage from './pages/LoginPage'

function ProtectedRoute({ user, children }) {
  if (!user) {
    return <Navigate to="/login" replace />
  }
  return children
}

function App() {
  const [user, setUser] = useState(null)
  const [checkingSession, setCheckingSession] = useState(() =>
    Boolean(getStoredToken()),
  )

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      return
    }
    getMe()
      .then((profile) => setUser(profile))
      .catch(() => setStoredToken(null))
      .finally(() => setCheckingSession(false))
  }, [])

  async function handleLogout() {
    try {
      await logout()
    } catch {
      // Clear local session even if token was already invalidated on the server
    } finally {
      setStoredToken(null)
      setUser(null)
    }
  }

  if (checkingSession) {
    return (
      <Container className="min-vh-100 d-flex align-items-center justify-content-center">
        <Spinner color="primary" />
      </Container>
    )
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <LoginPage onAuthenticated={setUser} />
            )
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute user={user}>
              <DashboardPage user={user} onLogout={handleLogout} />
            </ProtectedRoute>
          }
        />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="*"
          element={<Navigate to="/dashboard" replace />}
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App
