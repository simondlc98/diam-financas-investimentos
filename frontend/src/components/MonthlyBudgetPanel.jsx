import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Card, CardBody, Col, Row } from 'reactstrap'
import { getMonthlySummary } from '../api/auth'
import { euros, isValidMonth, today } from '../utils/finance'

const money = amount => euros(Math.round(Number(amount) * 100))

export default function MonthlyBudgetPanel() {
  const [params, setParams] = useSearchParams()
  const currentMonth = today().slice(0, 7)
  const requestedMonth = params.get('month')
  const month = isValidMonth(requestedMonth, currentMonth) ? requestedMonth : currentMonth
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  const summary = result?.month === month && result.retry === retry ? result.summary : null
  const error = result?.month === month && result.retry === retry ? result.error : ''

  useEffect(() => {
    let active = true
    const [year, selectedMonth] = month.split('-').map(Number)
    getMonthlySummary(year, selectedMonth)
      .then(summary => { if (active) setResult({ month, retry, summary }) })
      .catch(err => { if (active) setResult({ month, retry, error: err.message }) })
    return () => { active = false }
  }, [month, retry])

  return <section className="mb-4" aria-labelledby="budget-title">
    <Card className="fintrack-card">
      <CardBody className="p-3 p-md-4">
        <div className="d-flex flex-wrap gap-3 justify-content-between align-items-center mb-3">
          <h2 id="budget-title" className="h5 mb-0">Orçamento mensal</h2>
          <div className="d-flex gap-2 flex-wrap align-items-center">
            <label htmlFor="budget-month" className="fintrack-muted small">Mês</label>
            <input id="budget-month" className="form-control fintrack-input w-auto" type="month"
              min="0001-01" max={currentMonth} value={month} onChange={event => {
                const nextMonth = event.target.value
                if (!isValidMonth(nextMonth, currentMonth)) return
                setParams(previous => {
                  const next = new URLSearchParams(previous)
                  next.set('month', nextMonth)
                  return next
                }, { replace: true })
              }} />
            <Link to={`/financas?month=${month}`} className="fintrack-green">Gerir movimentos →</Link>
          </div>
        </div>
        {error ? <div role="alert" className="d-flex gap-3 align-items-center">
          {error}
          <Button size="sm" className="fintrack-btn-outline" onClick={() => setRetry(value => value + 1)}>Tentar novamente</Button>
        </div> : !summary ? <p role="status" className="fintrack-muted mb-0">A carregar orçamento…</p> : <div aria-live="polite">
          <Row className="g-3 mb-4">
            {[
              ['Receitas', summary.income, 'fintrack-green'],
              ['Despesas', summary.expense, 'fintrack-red'],
              ['Saldo', summary.balance, Number(summary.balance) < 0 ? 'fintrack-red' : 'fintrack-green'],
            ].map(([label, amount, color]) => <Col key={label} xs="12" sm="4">
              <div className="fintrack-muted small">{label}</div>
              <strong className={`fs-4 ${color}`}>{money(amount)}</strong>
            </Col>)}
          </Row>
          <h3 className="h6">Distribuição das despesas</h3>
          {summary.categories.length === 0 ? <p className="fintrack-muted mb-0">Sem despesas neste mês.</p> :
            summary.categories.map(category => <div key={category.id} className="mb-3">
              <div className="d-flex gap-2 justify-content-between align-items-center small mb-1">
                <span>{category.name}</span>
                <span>{money(category.amount)} · {Number(category.percentage).toLocaleString('pt-PT', {
                  maximumFractionDigits: 2,
                })}%</span>
              </div>
              <div className="progress" style={{ height: '6px' }}>
                <div className="progress-bar bg-success" style={{ width: `${category.percentage}%` }} />
              </div>
            </div>)}
        </div>}
      </CardBody>
    </Card>
  </section>
}
