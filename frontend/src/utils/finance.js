import { FINANCE_CHART_COLORS, MONTH_LABELS } from './constants'

// Data de hoje no formato YYYY-MM-DD
export const today = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon',
}).format(new Date())

// Valida se o mês tem formato YYYY-MM e não ultrapassa o mês atual
export const isValidMonth = (month, currentMonth) =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= '0001-01' && month <= currentMonth

// Converte cêntimos para string formatada em euros
const currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' })
export const euros = cents => currency.format(cents / 100)

// Calcula e formata a percentagem
export const percent = (part, total) => total
  ? (part / total).toLocaleString('pt-PT', { style: 'percent', maximumFractionDigits: 1 })
  : '—'

// Agrupa transações por mês ou por ano
export function summarize({ categories, transactions }, year, annual) {
  // Atribui uma cor fixa a cada categoria, separando despesas e receitas
  const lookup = {}
  for (const kind of ['expense', 'income']) {
    categories.filter(c => c.kind === kind).forEach((c, i) => {
      lookup[c.id] = { ...c, color: FINANCE_CHART_COLORS[i % FINANCE_CHART_COLORS.length] }
    })
  }

  // Cria a lista de períodos vazios
  const periods = Array.from({ length: annual ? 5 : 12 }, (_, i) => {
    const key = annual ? String(year - 4 + i).padStart(4, '0') : String(year).padStart(4, '0') + '-' + String(i + 1).padStart(2, '0')
    return { key, label: annual ? key : MONTH_LABELS[i], income: 0, expense: 0, sums: {}, rows: [] }
  })
  const index = new Map(periods.map(p => [p.key, p]))

  // Soma cada transação no período e categoria respetivos
  for (const row of transactions) {
    const period = index.get(row.date.slice(0, annual ? 4 : 7))
    if (!period) continue
    const amount = Math.round(Number(row.amount) * 100)
    period[lookup[row.category].kind] += amount
    period.sums[row.category] = (period.sums[row.category] || 0) + amount
    period.rows.push(row)
  }

  return { periods, lookup }
}
