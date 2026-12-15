import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Container, Spinner } from 'reactstrap'
import { getMe, getStoredToken, logout, setStoredToken } from './api/auth'
import AssetDetailPage from './pages/AssetDetailPage'
import DashboardPage from './pages/DashboardPage'
import LoginPage from './pages/LoginPage'
import OnboardingPage from './pages/OnboardingPage'

function ProtectedRoute({ user, requireOnboardingCompleted, children }) {
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (requireOnboardingCompleted && !user.onboarding_completed) {
    return <Navigate to="/onboarding" replace />
  }
  return children
}

function App() {
  const [user, setUser] = useState(null)
  const [checkingSession, setCheckingSession] = useState(() =>
    Boolean(getStoredToken()),
  )

  useEffect(() => {
    const handleUnauthorized = () => setUser(null)
    window.addEventListener('auth:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized)
  }, [])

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
              <Navigate
                to={user.onboarding_completed ? '/dashboard' : '/onboarding'}
                replace
              />
            ) : (
              <LoginPage onAuthenticated={setUser} />
            )
          }
        />
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute user={user} requireOnboardingCompleted={false}>
              {user?.onboarding_completed ? (
                <Navigate to="/dashboard" replace />
              ) : (
                <OnboardingPage
                  user={user}
                  onCompleted={setUser}
                  onLogout={handleLogout}
                />
              )}
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute user={user} requireOnboardingCompleted>
              <DashboardPage
                user={user}
                onLogout={handleLogout}
                onUserUpdated={setUser}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ativos/:slug"
          element={
            <ProtectedRoute user={user} requireOnboardingCompleted>
              <AssetDetailPage
                user={user}
                onLogout={handleLogout}
                onUserUpdated={setUser}
              />
            </ProtectedRoute>
          }
        />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
