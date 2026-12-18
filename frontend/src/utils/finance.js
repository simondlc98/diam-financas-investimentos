export const today = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon',
}).format(new Date())

export const isValidMonth = (month, currentMonth) =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= '0001-01' && month <= currentMonth

const currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' })
export const euros = cents => currency.format(cents / 100)
export const percent = (part, total) => total
  ? (part / total).toLocaleString('pt-PT', { style: 'percent', maximumFractionDigits: 1 })
  : '—'

const months = 'Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez'.split(' ')
const colors = ['#7ba7ff','#ffc075','#b598fa','#4ad9c9','#f88fb3','#b5f86b','#eee079',
  '#bf987e','#91d8ff','#f87d70','#9a9fec','#6eb783','#eb92f8','#89b4ba',
  '#ffa340','#9dc855','#dc739b','#cfb874','#58bcef','#b78de0','#9ea4b0']

export function summarize({ categories, transactions }, year, annual) {
  const lookup = {}
  for (const kind of ['expense', 'income']) {
    categories.filter(c => c.kind === kind).forEach((c, i) => {
      lookup[c.id] = { ...c, color: colors[i % colors.length] }
    })
  }
  const periods = Array.from({ length: annual ? 5 : 12 }, (_, i) => {
    const key = annual ? String(year - 4 + i).padStart(4, '0') : String(year).padStart(4, '0') + '-' + String(i + 1).padStart(2, '0')
    return { key, label: annual ? key : months[i], income: 0, expense: 0, sums: {}, rows: [] }
  })
  const index = new Map(periods.map(p => [p.key, p]))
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
