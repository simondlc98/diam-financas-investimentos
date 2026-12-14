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
  if (!data || typeof data !== 'object') {
    return 'Ocorreu um erro inesperado.'
  }
  if (typeof data.detail === 'string') {
    return data.detail
  }
  if (Array.isArray(data.non_field_errors) && data.non_field_errors.length > 0) {
    return data.non_field_errors[0]
  }
  const firstKey = Object.keys(data)[0]
  if (firstKey) {
    const value = data[firstKey]
    if (Array.isArray(value) && value.length > 0) {
      return `${firstKey}: ${value[0]}`
    }
    if (typeof value === 'string') {
      return value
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

export function logout() {
  return request('/auth/logout/', {
    method: 'POST',
  })
}
