import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/auth'
import App from '../App'
import TransactionsPage from '../pages/TransactionsPage'

const categories = [
  { id: 1, name: 'Alimentação', type: 'expense' },
  { id: 2, name: 'Salário', type: 'income' },
]
const initialTransaction = {
  id: 5, category: 1, date: '2026-03-01', amount: '15.00', description: 'Almoço',
}

describe('Gestão de movimentos', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
  })

  it('lists, creates and edits movements, with validation and API error feedback', async () => {
    vi.spyOn(api, 'getTransactionCategories').mockResolvedValue(categories)
    vi.spyOn(api, 'getTransactions').mockResolvedValue([initialTransaction])
    const created = {
      id: 6, category: 2, date: '2026-03-02', amount: '500.00', description: 'Março',
    }
    const create = vi.spyOn(api, 'createTransaction')
      .mockRejectedValueOnce(new Error('Data inválida.'))
      .mockResolvedValue(created)
    const update = vi.spyOn(api, 'updateTransaction')
      .mockResolvedValue({ ...created, category: 1, amount: '20.00' })

    render(
      <MemoryRouter>
        <TransactionsPage user={{ id: 1, username: 'sofia' }} watchlistSymbols={[]} onLogout={vi.fn()} />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Almoço')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Movimentos' })).toHaveAttribute('href', '/movimentos')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar movimento' }))
    expect(screen.getByText('Seleciona uma categoria para o tipo de movimento.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'income' } })
    expect(screen.queryByRole('option', { name: 'Alimentação' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-03-02' } })
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '500.00' } })
    fireEvent.change(screen.getByLabelText('Descrição (opcional)'), { target: { value: 'Março' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar movimento' }))
    expect(await screen.findByText('Data inválida.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar movimento' }))
    expect(await screen.findByText('Movimento criado com sucesso.')).toBeInTheDocument()
    expect(create).toHaveBeenLastCalledWith({
      category: 2, date: '2026-03-02', amount: '500.00', description: 'Março',
    })

    const row = screen.getByText('Março').closest('tr')
    fireEvent.click(row.querySelector('button'))
    expect(screen.getByLabelText('Tipo')).toHaveValue('income')
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'expense' } })
    expect(screen.getByLabelText('Categoria')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '20.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar movimento' }))
    expect(await screen.findByText('Movimento atualizado com sucesso.')).toBeInTheDocument()
    expect(update).toHaveBeenCalledWith(6, {
      category: 1, date: '2026-03-02', amount: '20.00', description: 'Março',
    })
    expect(screen.getByText('Março').closest('tr')).toHaveTextContent('Despesa')
  })

  it('keeps future dates out of history and allows correcting them to today', async () => {
    vi.spyOn(api, 'getTransactionCategories').mockResolvedValue(categories)
    vi.spyOn(api, 'getTransactions').mockResolvedValue([{ ...initialTransaction, date: '2099-12-19' }])
    const update = vi.spyOn(api, 'updateTransaction').mockResolvedValue(initialTransaction)
    render(
      <MemoryRouter>
        <TransactionsPage user={{ id: 1, username: 'sofia' }} watchlistSymbols={[]} onLogout={vi.fn()} />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Corrigir data' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const date = screen.getByLabelText('Data')
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
    expect(date).toHaveAttribute('max', today)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar movimento' }))
    expect(screen.getByText('A data do movimento não pode ser posterior a hoje.')).toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()
    fireEvent.change(date, { target: { value: today } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar movimento' }))
    expect(await screen.findByRole('table')).toHaveTextContent('Almoço')
    expect(update).toHaveBeenCalledWith(5, expect.objectContaining({ date: today }))
  })

  it('redirects an unauthenticated visitor without requesting private movements', async () => {
    window.history.replaceState({}, '', '/movimentos')
    vi.spyOn(api, 'getMe').mockRejectedValue(new Error('Sessão inválida'))
    const list = vi.spyOn(api, 'getTransactions')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(list).not.toHaveBeenCalled()
  })
})
