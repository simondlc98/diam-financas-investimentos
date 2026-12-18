import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/auth'
import App from '../App'

const user = { username: 'investidor', risk_profile: 'moderate', onboarding_completed: true }

describe('Market news', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
  })

  function renderNews() {
    vi.spyOn(api, 'getMe').mockResolvedValue(user)
    vi.spyOn(api, 'getPortfolioSymbols').mockResolvedValue({ symbols: [] })
    window.history.replaceState({}, '', '/noticias')
    render(<App />)
  }

  it('redirects anonymous visitors without fetching news', async () => {
    vi.spyOn(api, 'getMe').mockRejectedValue(new Error('Unauthorized'))
    const fetchNews = vi.spyOn(api, 'getMarketNews')
    window.history.replaceState({}, '', '/noticias')
    render(<App />)
    expect(await screen.findByRole('tab', { name: 'Entrar' })).toBeVisible()
    expect(fetchNews).not.toHaveBeenCalled()
  })

  it('shows loading and renders articles with source, date and external link', async () => {
    let resolveNews
    vi.spyOn(api, 'getMarketNews').mockReturnValue(new Promise(resolve => { resolveNews = resolve }))
    renderNews()

    expect(await screen.findByText('A carregar notícias…')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Notícias' })).toHaveAttribute('aria-current', 'page')

    const publishedAt = '2026-12-17T10:00:00Z'
    resolveNews({ news: [{
      title: 'Mercados em destaque',
      source: 'Yahoo Finance',
      published_at: publishedAt,
      url: 'https://example.org/market-news',
    }] })

    const article = await screen.findByRole('link', { name: 'Mercados em destaque' })
    expect(article).toHaveAttribute('href', 'https://example.org/market-news')
    expect(article).toHaveAttribute('target', '_blank')
    expect(article).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText('Yahoo Finance')).toBeVisible()
    expect(screen.getByText(api.formatDateTime(publishedAt))).toHaveAttribute('datetime', publishedAt)
    expect(screen.queryByText('A carregar notícias…')).not.toBeInTheDocument()
  })

  it('shows the provider error and lets the visitor retry to an empty feed', async () => {
    const fetchNews = vi.spyOn(api, 'getMarketNews')
      .mockRejectedValueOnce(new Error('Não foi possível consultar as notícias financeiras.'))
      .mockResolvedValueOnce({ news: [] })
    renderNews()

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível consultar as notícias financeiras.')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Não há notícias disponíveis de momento.')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(fetchNews).toHaveBeenCalledTimes(2)
  })
})
