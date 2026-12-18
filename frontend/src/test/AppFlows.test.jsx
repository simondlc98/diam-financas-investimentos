import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/auth'
import OperationModal from '../components/OperationModal'
import LoginPage from '../pages/LoginPage'
import OnboardingPage from '../pages/OnboardingPage'

describe('Frontend auth, operation and onboarding flows', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('validates password confirmation on registration and authenticates on login', async () => {
    const onAuthenticated = vi.fn()
    vi.spyOn(api, 'login').mockResolvedValue({
      user: { id: 1, username: 'andre', onboarding_completed: true },
    })

    render(
      <MemoryRouter>
        <LoginPage onAuthenticated={onAuthenticated} />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Criar conta' }))
    fireEvent.change(screen.getByLabelText('Utilizador'), { target: { value: 'andre' } })
    fireEvent.change(screen.getByLabelText('Palavra-passe'), { target: { value: 'Str0ng!Pass1' } })
    fireEvent.change(screen.getByLabelText('Confirmar palavra-passe'), {
      target: { value: 'Different!1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))

    expect(await screen.findByText('As palavras-passe não coincidem.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Entrar' }))
    fireEvent.change(screen.getByLabelText('Palavra-passe'), { target: { value: 'Str0ng!Pass1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledWith({
        id: 1,
        username: 'andre',
        onboarding_completed: true,
      })
    })
  })

  it('shows validation feedback and submits a new operation in OperationModal', async () => {
    vi.spyOn(api, 'getMarketSuggestions').mockResolvedValue({
      suggestions: [{ ticker: 'AAPL', name: 'Apple Inc.', asset_type: 'stock' }],
    })
    vi.spyOn(api, 'getMarketQuote').mockResolvedValue({
      ticker: 'AAPL',
      name: 'Apple Inc.',
      current_price: 200,
      currency: 'USD',
    })
    const createSpy = vi.spyOn(api, 'createAsset').mockResolvedValue({ id: 1 })
    const onSaved = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()

    render(<OperationModal isOpen onClose={onClose} onSaved={onSaved} />)

    fireEvent.click(screen.getByRole('button', { name: 'Guardar operação' }))
    expect(
      await screen.findByText('Preenche o código do ativo, a quantidade e o preço unitário.'),
    ).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'AAPL' }))
    await waitFor(() => {
      expect(screen.getByLabelText('Preço unitário')).toHaveValue(200)
    })

    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar operação' }))

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          ticker: 'AAPL',
          operation_type: 'buy',
          quantity: '3',
          purchase_price: '200',
        }),
      )
      expect(onSaved).toHaveBeenCalled()
    })
  })

  it('registers a manual asset and records later operations by position ID', async () => {
    vi.spyOn(api, 'getMarketSuggestions').mockResolvedValue({ suggestions: [] })
    const quoteSpy = vi.spyOn(api, 'getMarketQuote')
    const createSpy = vi.spyOn(api, 'createAsset').mockResolvedValue({ id: 8 })
    const onSaved = vi.fn()
    const onClose = vi.fn()
    const { rerender } = render(<OperationModal isOpen onClose={onClose} onSaved={onSaved} />)

    fireEvent.click(screen.getByLabelText('Registar manualmente (sem cotação)'))
    fireEvent.change(screen.getByLabelText('Nome do ativo'), { target: { value: 'Apartamento' } })
    const type = screen.getByLabelText('Tipo')
    expect(Array.from(type.options, option => option.text)).toEqual([
      'Ações', 'Commodities', 'Cripto', 'Outros Ativos',
    ])
    fireEvent.change(type, { target: { value: 'other' } })
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Preço unitário'), { target: { value: '120000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar operação' }))
    await waitFor(() => expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Apartamento', ticker: '', asset_type: 'other', quantity: '1',
      purchase_price: '120000',
    })))
    expect(quoteSpy).not.toHaveBeenCalled()

    rerender(<OperationModal isOpen onClose={onClose} onSaved={onSaved}
      asset={{ id: 8, name: 'Apartamento', ticker: '', asset_type: 'other' }} />)
    fireEvent.change(screen.getByLabelText('Operação'), { target: { value: 'sell' } })
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Preço unitário'), { target: { value: '125000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar operação' }))
    await waitFor(() => expect(createSpy).toHaveBeenLastCalledWith({
      asset_id: 8, operation_type: 'sell', quantity: '1', purchase_price: '125000',
      executed_at: null, notes: '',
    }))
  })

  it('supports keyboard risk selection and completing onboarding', async () => {
    vi.spyOn(api, 'getMarketSuggestions').mockResolvedValue({ suggestions: [] })
    const completeSpy = vi.spyOn(api, 'completeOnboarding').mockResolvedValue({
      user: { id: 1, username: 'sofia', onboarding_completed: true, risk_profile: 'aggressive' },
    })
    const onCompleted = vi.fn()

    render(
      <OnboardingPage
        user={{ username: 'sofia', risk_profile: 'moderate' }}
        onCompleted={onCompleted}
        onLogout={vi.fn()}
      />,
    )

    const aggressiveCard = screen.getByText('Agressivo').closest('[role="button"]')
    fireEvent.keyDown(aggressiveCard, { key: 'Enter' })

    fireEvent.click(screen.getByRole('button', { name: 'Continuar para ativos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rever e concluir' }))

    expect(
      await screen.findByText(/Não adicionaste nenhum ativo/i),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Concluir e abrir Dashboard' }))

    await waitFor(() => {
      expect(completeSpy).toHaveBeenCalledWith({
        risk_profile: 'aggressive',
        assets: [],
      })
      expect(onCompleted).toHaveBeenCalled()
    })
  })
})
