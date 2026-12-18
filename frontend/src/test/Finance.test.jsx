import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../api/auth'
import MonthlyBudgetPanel from '../components/MonthlyBudgetPanel'
import FinancePage from '../pages/FinancePage'
import { summarize, today } from '../utils/finance'

vi.mock('../components/AppNavbar', () => ({ default: () => null }))
afterEach(() => vi.restoreAllMocks())

const year = Number(today().slice(0, 4))
const data = {
  categories: [{ id: 1, kind: 'income', name: 'Salário' }, { id: 2, kind: 'expense', name: 'Lazer' }],
  transactions: [
    { id: 3, category: 2, date: today(), amount: '10.05' },
    { id: 2, category: 2, date: year + '-01-01', amount: '0.10' },
    { id: 1, category: 1, date: (year - 1) + '-01-01', amount: '500.50' },
  ],
}

it('groups cents by category and keeps calendar years separate', () => {
  const annual = summarize(data, year, true).periods
  expect(annual.at(-1)).toMatchObject({ expense: 1015, income: 0, sums: { 2: 1015 } })
  expect(annual.at(-2).income).toBe(50050)
  const monthly = summarize(data, year - 1, false).periods
  expect(monthly).toHaveLength(12)
  expect(monthly[0].income).toBe(50050)
  expect(monthly[1].rows).toHaveLength(0)
})

it('updates the annual chart after editing and lets users inspect trends', async () => {
  vi.spyOn(api, 'getFinances').mockResolvedValue(data)
  vi.spyOn(api, 'saveTransaction').mockResolvedValue({ ...data.transactions[0], amount: '20.00' })
  render(<MemoryRouter><FinancePage /></MemoryRouter>)
  fireEvent.click(await screen.findByText('Anual'))
  fireEvent.click(screen.getAllByText('Editar')[0])
  fireEvent.change(await screen.findByLabelText('Valor (€)'), { target: { value: '20' } })
  fireEvent.click(screen.getByText('Guardar'))
  expect(await screen.findByRole('button', { name: /Despesas 20,10/ })).toBeInTheDocument()
  fireEvent.click(screen.getByText('Evolução'))
  expect(document.querySelectorAll('svg circle')).toHaveLength(5)
})

it('validates a new movement and lists it after saving', async () => {
  vi.spyOn(api, 'getFinances').mockResolvedValue(data)
  const movement = { id: 4, category: 1, date: today(), amount: '25.00', description: 'Prémio' }
  const save = vi.spyOn(api, 'saveTransaction').mockResolvedValue(movement)
  render(<MemoryRouter><FinancePage /></MemoryRouter>)

  fireEvent.click(await screen.findByRole('button', { name: /Novo movimento/ }))
  const category = await screen.findByLabelText('Categoria')
  const amount = screen.getByLabelText('Valor (€)')
  expect(category).toBeInvalid()
  expect(amount).toBeInvalid()

  fireEvent.click(screen.getByRole('button', { name: 'Receita' }))
  fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '1' } })
  fireEvent.change(amount, { target: { value: '0' } })
  expect(amount).toBeInvalid()
  fireEvent.click(screen.getByText('Guardar'))
  expect(save).not.toHaveBeenCalled()

  fireEvent.change(amount, { target: { value: '25.00' } })
  fireEvent.change(screen.getByLabelText('Descrição (opcional)'), { target: { value: 'Prémio' } })
  expect(amount).toBeValid()
  fireEvent.click(screen.getByText('Guardar'))

  expect(await screen.findByText('Prémio')).toBeInTheDocument()
  expect(save).toHaveBeenCalledWith({ id: undefined, category: '1', date: today(), amount: '25.00', description: 'Prémio' })
})

it('loads the chosen monthly budget and refreshes it after editing a movement', async () => {
  let movement = { id: 5, category: 2, date: '2025-03-10', amount: '10.05' }
  vi.spyOn(api, 'getFinances').mockImplementation(async () => ({ ...data, transactions: [movement] }))
  vi.spyOn(api, 'saveTransaction').mockImplementation(async ({ amount }) => {
    movement = { ...movement, amount }
    return movement
  })
  const getSummary = vi.spyOn(api, 'getMonthlySummary').mockImplementation(async (year, month) => {
    const matches = year === 2025 && month === 3
    return {
      income: '0.00', expense: matches ? movement.amount : '0.00',
      balance: matches ? `-${movement.amount}` : '0.00',
      categories: matches ? [{ id: 2, name: 'Lazer', amount: movement.amount, percentage: '100.00' }] : [],
    }
  })

  render(<MemoryRouter initialEntries={['/dashboard?month=2025-02']}>
    <Routes>
      <Route path="/dashboard" element={<MonthlyBudgetPanel />} />
      <Route path="/financas" element={<FinancePage />} />
    </Routes>
  </MemoryRouter>)
  expect(await screen.findByText('Sem despesas neste mês.')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2025-03' } })
  expect(await screen.findByText('Lazer')).toBeInTheDocument()
  expect(screen.getByText(/10,05.*100%/)).toBeInTheDocument()

  fireEvent.click(screen.getByRole('link', { name: /Gerir movimentos/ }))
  fireEvent.click(await screen.findByText('Editar'))
  fireEvent.change(await screen.findByLabelText('Valor (€)'), { target: { value: '20.00' } })
  fireEvent.click(screen.getByText('Guardar'))
  expect(await screen.findByRole('button', { name: /Despesas 20,00/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: /Orçamento no painel/ }))
  expect(await screen.findByText(/20,00.*100%/)).toBeInTheDocument()
  expect(getSummary.mock.calls.filter(([year, month]) => year === 2025 && month === 3)).toHaveLength(2)
})
