import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/auth'
import App from '../App'

const user = { username: 'investidor', risk_profile: 'moderate', onboarding_completed: true }

describe('Stock comparison', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
  })

  it('redirects an anonymous visitor to login', async () => {
    vi.spyOn(api, 'getMe').mockRejectedValue(new Error('Unauthorized'))
    window.history.replaceState({}, '', '/comparador')
    render(<App />)
    expect(await screen.findByRole('tab', { name: 'Entrar' })).toBeVisible()
  })

  it('compares valid symbols and distinguishes zero from unavailable metrics', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue(user)
    vi.spyOn(api, 'getPortfolioSymbols').mockResolvedValue({ symbols: [] })
    vi.spyOn(api, 'getMarketSuggestions').mockResolvedValue({ suggestions: [] })
    const compare = vi.spyOn(api, 'compareStocks')
      .mockResolvedValueOnce({
        history: {
          points: [['2026-01-02', 100, 100], ['2026-02-02', 110, 75], ['2026-03-02', 121, 90]],
          windows: Object.fromEntries(['1', '12'].map(period => [period, {
            start: period === '1' ? '2026-02-02' : '2026-01-02',
            correlation: null,
            metrics: {
              AAPL: { annual_return: 42, volatility: 20, sharpe: 2.1, drawdown: 0 },
              MSFT: { annual_return: -5, volatility: 30, sharpe: -0.167, drawdown: -25 },
            },
          }])),
        },
        stocks: [
          { ticker: 'AAPL', name: 'Apple', currency: 'USD', pe_ratio: 0, market_cap: 10, ebitda: null, enterprise_value: 20 },
          { ticker: 'MSFT', name: 'Microsoft', currency: 'USD', pe_ratio: 30, market_cap: 40, ebitda: 0, enterprise_value: null },
        ],
      })
      .mockRejectedValueOnce(new Error("Não foi encontrada uma ação com o símbolo 'INVALID'."))
    window.history.replaceState({}, '', '/comparador')
    render(<App />)

    const first = await screen.findByLabelText('Primeira ação')
    const second = screen.getByLabelText('Segunda ação')
    const button = screen.getByRole('button', { name: 'Comparar' })
    expect(screen.getByRole('link', { name: 'Comparador' })).toHaveAttribute('aria-current', 'page')

    fireEvent.change(first, { target: { value: 'aapl' } })
    fireEvent.change(second, { target: { value: 'AAPL' } })
    fireEvent.click(button)
    expect(screen.getByRole('alert')).toHaveTextContent('Seleciona duas ações diferentes.')
    expect(compare).not.toHaveBeenCalled()

    fireEvent.change(second, { target: { value: 'msft' } })
    fireEvent.click(button)
    const table = await screen.findByRole('table')
    expect(compare).toHaveBeenCalledWith('AAPL', 'MSFT')
    expect(within(table).getByRole('columnheader', { name: /AAPL/ })).toBeVisible()
    expect(within(table).getByRole('columnheader', { name: /MSFT/ })).toBeVisible()
    expect(screen.getByText('AAPL +21,00%')).toBeVisible()
    expect(screen.getByText('2,100')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '1M' }))
    expect(screen.getByText('AAPL +10,00%')).toBeVisible()
    expect(screen.getByText('MSFT +20,00%')).toBeVisible()
    expect(compare).toHaveBeenCalledTimes(1)
    const peRow = within(table).getByRole('row', { name: /P\/E/ })
    expect(within(peRow).getByText('0,00')).toBeVisible()
    const ebitdaRow = within(table).getByRole('row', { name: /EBITDA/ })
    expect(within(ebitdaRow).getByText('Indisponível')).toBeVisible()
    expect(within(ebitdaRow).getByText('0')).toBeVisible()

    fireEvent.change(second, { target: { value: 'INVALID' } })
    fireEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('INVALID')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
