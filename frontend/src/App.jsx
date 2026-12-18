import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Container, Spinner } from 'reactstrap'
import { formatTicker, getMe, logout } from './api/auth'
import DashboardPage from './pages/DashboardPage'
import LoginPage from './pages/LoginPage'
import LandingPage from './pages/LandingPage'

const FinancePage = lazy(() => import('./pages/FinancePage'))
const ComparisonPage = lazy(() => import('./pages/ComparisonPage'))
const NewsPage = lazy(() => import('./pages/NewsPage'))
const ForumPage = lazy(() => import('./pages/ForumPage'))
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'))
const AssetDetailPage = lazy(() => import('./pages/AssetDetailPage'))

function ProtectedRoute({ user, requireOnboardingCompleted, children }) {
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (requireOnboardingCompleted && !user.onboarding_completed) {
    return <Navigate to="/onboarding" replace />
  }
  return children
}

function PageLoader() {
  return (
    <Container className="min-vh-100 d-flex align-items-center justify-content-center">
      <Spinner color="primary" />
    </Container>
  )
}

function App() {
  const [user, setUser] = useState(null)
  const [watchlistSymbols, setWatchlistSymbols] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null)
      setWatchlistSymbols(null)
    }
    window.addEventListener('auth:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized)
  }, [])

  useEffect(() => {
    localStorage.removeItem('auth_token')
    getMe()
      .then((profile) => setUser(profile))
      .catch(() => setUser(null))
      .finally(() => setCheckingSession(false))
  }, [])

  const handleWatchlistChange = useCallback((items, alreadyFormatted = false) => {
    if (alreadyFormatted) {
      setWatchlistSymbols(items || [])
      return
    }
    setWatchlistSymbols(
      (items || []).filter((item) => !item.is_manual && item.ticker).map((item) => ({
        proName: item.tradingview_symbol || item.ticker,
        title: formatTicker(item.ticker),
      })),
    )
  }, [])

  async function handleLogout() {
    try {
      await logout()
    } catch {
      // Clear local session even if cookie was already invalidated on the server
    } finally {
      setUser(null)
      setWatchlistSymbols(null)
    }
  }

  if (checkingSession) {
    return <PageLoader />
  }

  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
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
                  watchlistSymbols={watchlistSymbols}
                  onWatchlistChange={handleWatchlistChange}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/financas"
            element={
              <ProtectedRoute user={user} requireOnboardingCompleted>
                <FinancePage
                  user={user}
                  onLogout={handleLogout}
                  onUserUpdated={setUser}
                  watchlistSymbols={watchlistSymbols}
                  onWatchlistChange={handleWatchlistChange}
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
                  watchlistSymbols={watchlistSymbols}
                  onWatchlistChange={handleWatchlistChange}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/comparador"
            element={
              <ProtectedRoute user={user} requireOnboardingCompleted>
                <ComparisonPage
                  user={user}
                  onLogout={handleLogout}
                  onUserUpdated={setUser}
                  watchlistSymbols={watchlistSymbols}
                  onWatchlistChange={handleWatchlistChange}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/noticias"
            element={
              <ProtectedRoute user={user} requireOnboardingCompleted>
                <NewsPage
                  user={user}
                  onLogout={handleLogout}
                  onUserUpdated={setUser}
                  watchlistSymbols={watchlistSymbols}
                  onWatchlistChange={handleWatchlistChange}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forum"
            element={
              <ProtectedRoute user={user} requireOnboardingCompleted>
                <ForumPage
                  user={user}
                  onLogout={handleLogout}
                  onUserUpdated={setUser}
                  watchlistSymbols={watchlistSymbols}
                  onWatchlistChange={handleWatchlistChange}
                />
              </ProtectedRoute>
            }
          />
          <Route path="/" element={<LandingPage user={user} />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App
