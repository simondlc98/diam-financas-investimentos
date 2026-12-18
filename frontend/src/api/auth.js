function translateStatusFallback(statusCode) {
  if (statusCode === 401) {
    return 'Sessão inválida ou expirada. Inicia sessão novamente.'
  }
  if (statusCode === 429) {
    return 'Demasiados pedidos seguidos. Aguarda um momento antes de tentar novamente.'
  }
  if (statusCode >= 500) {
    return 'Erro interno do servidor. Tenta novamente mais tarde.'
  }
  return 'Não foi possível concluir o pedido.'
}

function extractErrorMessage(data, statusCode) {
  if (!data) {
    return translateStatusFallback(statusCode)
  }
  if (statusCode === 429) {
    return translateStatusFallback(429)
  }
  if (typeof data === 'string') {
    return data
  }
  if (Array.isArray(data)) {
    for (const item of data) {
      const msg = extractErrorMessage(item, statusCode)
      if (msg && msg !== translateStatusFallback(statusCode)) {
        return msg
      }
    }
    return translateStatusFallback(statusCode)
  }
  if (typeof data === 'object') {
    if (typeof data.detail === 'string') {
      if (
        statusCode === 401 &&
        data.detail.toLowerCase().includes('authentication credentials')
      ) {
        return translateStatusFallback(401)
      }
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
        const nested = extractErrorMessage(val, statusCode)
        if (nested && nested !== translateStatusFallback(statusCode)) {
          return nested
        }
      } else if (val && typeof val === 'object') {
        const nested = extractErrorMessage(val, statusCode)
        if (nested && nested !== translateStatusFallback(statusCode)) {
          return nested
        }
      }
    }
  }
  return translateStatusFallback(statusCode)
}

function getCookie(name) {
  const prefix = `${name}=`
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return null
}

async function request(path, options = {}) {
  const { includeAuth = true, ...fetchOptions } = options
  const method = (fetchOptions.method || 'GET').toUpperCase()
  const headers = {
    'Content-Type': 'application/json',
    ...fetchOptions.headers,
  }
  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method)) {
    const csrfToken = getCookie('csrftoken')
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken
    }
  }

  let response
  try {
    response = await fetch(`/api${path}`, {
      ...fetchOptions,
      credentials: 'same-origin',
      headers,
    })
  } catch {
    throw new Error('Não foi possível ligar ao servidor. Verifica a tua ligação.')
  }

  const data = await response.json().catch(() => null)
  if (response.status === 401 && includeAuth) {
    window.dispatchEvent(new Event('auth:unauthorized'))
  }
  if (!response.ok) {
    throw new Error(extractErrorMessage(data, response.status))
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

export function getMarketNews() {
  return request('/market/news/')
}

export function getForumMessages() {
  return request('/forum/messages/')
}

export function postForumMessage(text) {
  return request('/forum/messages/', {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
}

export function getMarketQuote(ticker) {
  return request(`/market/quote/?ticker=${encodeURIComponent(ticker)}`)
}

export function compareStocks(tickerA, tickerB) {
  return request('/market/compare/', {
    method: 'POST',
    body: JSON.stringify({ ticker_a: tickerA, ticker_b: tickerB }),
  })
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

export function deleteAsset(slug) {
  return request(`/assets/${encodeURIComponent(slug)}/`, {
    method: 'DELETE',
  })
}

export function createAsset(payload) {
  return request('/assets/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getPortfolioSymbols() {
  return request('/portfolio/symbols/')
}

export function getPortfolioOptimization() {
  return request('/portfolio/optimize/')
}

export function refreshMarketQuotes() {
  return request('/market/refresh/', {
    method: 'POST',
  })
}

export function updateOperation(opId, payload) {
  return request(`/operations/${opId}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteOperation(opId) {
  return request(`/operations/${opId}/`, {
    method: 'DELETE',
  })
}

export function formatTicker(ticker) {
  return String(ticker || '').replaceAll('-', '.')
}

const NUMBER_FORMATTERS = new Map()
const QUANTITY_FORMATTER = new Intl.NumberFormat('pt-PT', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 8,
})
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('pt-PT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const DATE_FORMATTER = new Intl.DateTimeFormat('pt-PT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export function formatNumber(value, decimals = 2) {
  const num = Number(value)
  if (Number.isNaN(num)) return String(value ?? '0')
  let fmt = NUMBER_FORMATTERS.get(decimals)
  if (!fmt) {
    fmt = new Intl.NumberFormat('pt-PT', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
    NUMBER_FORMATTERS.set(decimals, fmt)
  }
  return fmt.format(num)
}

export function formatQuantity(value) {
  const num = Number(value)
  if (Number.isNaN(num)) return String(value ?? '0')
  return QUANTITY_FORMATTER.format(num)
}

export function formatDateTime(isoString) {
  if (!isoString) return null
  const dt = new Date(isoString)
  if (Number.isNaN(dt.getTime())) return null
  return DATE_TIME_FORMATTER.format(dt)
}

export function formatDate(isoDate) {
  if (!isoDate) return null
  const dt = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(dt.getTime())) return isoDate
  return DATE_FORMATTER.format(dt)
}

export function logout() {
  return request('/auth/logout/', {
    method: 'POST',
  })
}

export const getFinances = () => request('/transactions/')

export const getMonthlySummary = (year, month) => request(`/transactions/summary/?year=${year}&month=${month}`)

export function saveTransaction({ id, ...data }) {
  return request(id ? `/transactions/${id}/` : '/transactions/', {
    method: id ? 'PATCH' : 'POST',
    body: JSON.stringify(data),
  })
}

export const deleteTransaction = id => request(`/transactions/${id}/`, { method: 'DELETE' })
