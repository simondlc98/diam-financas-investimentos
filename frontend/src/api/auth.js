const TOKEN_KEY = 'auth_token'

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

function extractErrorMessage(data) {
  if (!data) {
    return 'Ocorreu um erro inesperado.'
  }
  if (typeof data === 'string') {
    return data
  }
  if (Array.isArray(data)) {
    for (const item of data) {
      const msg = extractErrorMessage(item)
      if (msg && msg !== 'Não foi possível concluir o pedido.') {
        return msg
      }
    }
    return 'Não foi possível concluir o pedido.'
  }
  if (typeof data === 'object') {
    if (typeof data.detail === 'string') {
      return data.detail
    }
    if (Array.isArray(data.non_field_errors) && data.non_field_errors.length > 0) {
      return String(data.non_field_errors[0])
    }
    for (const key of Object.keys(data)) {
      const val = data[key]
      if (typeof val === 'string') {
        return `${key}: ${val}`
      }
      if (Array.isArray(val) && val.length > 0) {
        const nested = extractErrorMessage(val)
        if (nested && nested !== 'Não foi possível concluir o pedido.') {
          return nested
        }
      } else if (val && typeof val === 'object') {
        const nested = extractErrorMessage(val)
        if (nested && nested !== 'Não foi possível concluir o pedido.') {
          return nested
        }
      }
    }
  }
  return 'Não foi possível concluir o pedido.'
}

async function request(path, options = {}) {
  const { includeAuth = true, ...fetchOptions } = options
  const token = includeAuth ? getStoredToken() : null
  const headers = {
    'Content-Type': 'application/json',
    ...fetchOptions.headers,
  }
  if (token) {
    headers.Authorization = `Token ${token}`
  }

  const response = await fetch(`/api${path}`, {
    ...fetchOptions,
    headers,
  })

  const data = await response.json().catch(() => null)
  if (response.status === 401 && includeAuth) {
    setStoredToken(null)
    window.dispatchEvent(new Event('auth:unauthorized'))
  }
  if (!response.ok) {
    throw new Error(extractErrorMessage(data))
  }
  return data
}

export function login(credentials) {
  return request('/auth/login/', {
    method: 'POST',
    includeAuth: false,
    body: JSON.stringify(credentials),
  })
}

export function register(payload) {
  return request('/auth/register/', {
    method: 'POST',
    includeAuth: false,
    body: JSON.stringify(payload),
  })
}

export function getMe() {
  return request('/auth/me/')
}

export function updateMe(payload) {
  return request('/auth/me/', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function getMarketSuggestions() {
  return request('/market/suggestions/')
}

export function getMarketQuote(ticker) {
  return request(`/market/quote/?ticker=${encodeURIComponent(ticker)}`)
}

export function completeOnboarding(payload) {
  return request('/onboarding/complete/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getDashboard() {
  return request('/dashboard/')
}

export function getAssetDetail(slug) {
  return request(`/assets/${encodeURIComponent(slug)}/`)
}

export function createAsset(payload) {
  return request('/assets/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getPortfolioOptimization() {
  return request('/portfolio/optimize/')
}

export function refreshMarketQuotes() {
  return request('/market/refresh/', {
    method: 'POST',
  })
}

export function formatTicker(ticker) {
  return String(ticker || '').replaceAll('-', '.')
}

export function formatNumber(value, decimals = 2) {
  const num = Number(value)
  if (Number.isNaN(num)) return String(value ?? '0')
  return new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num)
}

export function formatQuantity(value) {
  const num = Number(value)
  if (Number.isNaN(num)) return String(value ?? '0')
  return new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  }).format(num)
}

export function formatDateTime(isoString) {
  if (!isoString) return null
  const dt = new Date(isoString)
  if (Number.isNaN(dt.getTime())) return null
  return dt.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function logout() {
  return request('/auth/logout/', {
    method: 'POST',
  })
}
