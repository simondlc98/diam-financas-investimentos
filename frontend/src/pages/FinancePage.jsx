import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Container, Modal, ModalBody, ModalHeader } from 'reactstrap'
import { deleteTransaction, getFinances, saveTransaction } from '../api/auth'
import AppNavbar from '../components/AppNavbar'
import { Categories, Overview, Switch } from '../components/FinanceCharts'
import { euros, isValidMonth, percent, summarize, today } from '../utils/finance'
import './finance.css'

function Editor({ row, categories, close, saved }) {
  const [kind, setKind] = useState(categories.find(c => c.id === row.category)?.kind || 'expense')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event, remove = false) {
    event.preventDefault()
    if (remove && !window.confirm('Eliminar este movimento?')) return
    setBusy(true)
    try {
      if (remove) {
        await deleteTransaction(row.id)
        saved(row.id, null)
      } else {
        const data = Object.fromEntries(new FormData(event.currentTarget))
        saved(row.id, await saveTransaction({ id: row.id, ...data }))
      }
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return <Modal isOpen centered toggle={busy ? undefined : close} contentClassName="fintrack-card">
    <ModalHeader toggle={busy ? undefined : close}>{row.id ? 'Editar movimento' : 'Novo movimento'}</ModalHeader>
    <ModalBody>
      <form className="d-grid gap-3" onSubmit={submit}>
        <Switch value={kind} change={setKind} options={{ expense: 'Despesa', income: 'Receita' }} />
        <label>Categoria
          <select className="form-select fintrack-input" key={kind} name="category" required defaultValue={row.category || ''}>
            <option value="">Escolhe uma categoria</option>
            {categories.filter(c => c.kind === kind).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Valor (€)
          <input className="form-control fintrack-input" name="amount" type="number" step="0.01" min="0.01"
            max="9999999999.99" required defaultValue={row.amount} />
        </label>
        <label>Data
          <input className="form-control fintrack-input" name="date" type="date" max={today()} required defaultValue={row.date} />
        </label>
        <label>Descrição (opcional)
          <input className="form-control fintrack-input" name="description" maxLength={180} defaultValue={row.description} />
        </label>
        {error && <span role="alert" className="fintrack-red">{error}</span>}
        <div className="d-flex gap-2 justify-content-end">
          {row.id && <Button className="me-auto" color="outline-danger" type="button" disabled={busy}
            onClick={e => submit(e, true)}>Eliminar</Button>}
          <Button className="fintrack-btn-primary" type="submit" disabled={busy}>Guardar</Button>
        </div>
      </form>
    </ModalBody>
  </Modal>
}

function Analysis({ data, setData, initialMonth }) {
  const date = today()
  const currentYear = Number(date.slice(0, 4))
  const [annual, setAnnual] = useState(false)
  const [year, setYear] = useState(Number(initialMonth.slice(0, 4)))
  const [selection, select] = useState(initialMonth)
  const [editing, edit] = useState(null)
  const { periods, lookup } = useMemo(() => summarize(data, year, annual), [data, year, annual])
  const selected = periods.find(p => p.key === selection)
  const net = selected.income - selected.expense
  const chart = { periods, selected, select, date }
  const firstYear = Math.min(year, currentYear - 4, Number(data.transactions.at(-1)?.date.slice(0, 4) || currentYear))
  const title = annual ? selection : selected.label + ' ' + year

  function changePeriod(nextYear, yearly) {
    setAnnual(yearly)
    setYear(nextYear)
    const yearKey = String(nextYear).padStart(4, '0')
    select(yearly ? yearKey : yearKey + '-' + (nextYear === currentYear ? date.slice(5, 7) : '12'))
  }

  function saved(id, row) {
    const transactions = data.transactions.filter(t => t.id !== id)
    if (row) {
      transactions.push(row)
      transactions.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      const key = row.date.slice(0, annual ? 4 : 7)
      if (!periods.some(p => p.key === key)) setYear(Number(key.slice(0, 4)))
      select(key)
    }
    setData({ ...data, transactions })
    edit(null)
  }

  return <>
    <header className="ft-between">
      <h1 className="fintrack-headline mb-0">Finanças</h1>
      <Button className="fintrack-btn-primary" onClick={() => edit({
        date: date.startsWith(selection) ? date : selection + (annual ? '-01-01' : '-01'),
      })}>+ Novo movimento</Button>
    </header>
    <div className="d-flex flex-wrap gap-2 align-items-center">
      <Switch options={{ month: 'Mensal', year: 'Anual' }} value={annual ? 'year' : 'month'}
        change={mode => changePeriod(Number(selection.slice(0, 4)), mode === 'year')} />
      <select aria-label="Intervalo" className="form-select fintrack-input w-auto" value={year}
        onChange={e => changePeriod(Number(e.target.value), annual)}>
        {Array.from({ length: currentYear - firstYear + 1 }, (_, i) => currentYear - i).map(y =>
          <option key={y} value={y}>{annual ? (y - 4) + ' – ' + y : y}</option>)}
      </select>
      <strong className="ms-auto">{title}</strong>
      {!annual && <Link className="fintrack-green" to={`/dashboard?month=${selection}`}>Orçamento no painel →</Link>}
    </div>
    <div className="ft-metrics" aria-live="polite">
      {[
        ['Receitas', euros(selected.income), 'fintrack-green'],
        ['Despesas', euros(selected.expense), 'ft-coral'],
        ['Saldo', euros(net), net < 0 ? 'ft-coral' : ''],
        ['Taxa de poupança', percent(net, selected.income), ''],
      ].map(([label, amount, color]) => <div key={label} className="fintrack-card p-3">
        <small className="fintrack-muted">{label}</small>
        <strong className={color}>{amount}</strong>
      </div>)}
    </div>
    {periods.some(p => p.rows.length) ? <>
      <Overview {...chart} />
      <Categories {...chart} lookup={lookup} />
    </> : <section className="fintrack-visual-panel p-4">
      <h2>Sem movimentos neste intervalo</h2>
      Regista uma receita ou despesa para veres a evolução e o peso de cada categoria.
    </section>}
    <section className="fintrack-card p-3 p-md-4">
      <h2 className="mb-3">Movimentos · {title}</h2>
      {!selected.rows.length && <span className="fintrack-muted">Sem movimentos neste período.</span>}
      {selected.rows.map(row => {
        const category = lookup[row.category]
        const income = category.kind === 'income'
        return <button key={row.id} className="ft-row" onClick={() => edit(row)}>
          <small>{row.date.split('-').reverse().join('/')}</small>
          <span>{category.name}<small className="d-block">{row.description}</small></span>
          <strong className={income ? 'fintrack-green' : 'ft-coral'}>
            {income ? '+' : '−'}{euros(Math.round(Number(row.amount) * 100))}
          </strong>
          <small>Editar</small>
        </button>
      })}
    </section>
    {editing && <Editor row={editing} categories={data.categories} close={() => edit(null)} saved={saved} />}
  </>
}

export default function FinancePage(props) {
  const [params] = useSearchParams()
  const month = params.get('month')
  const currentMonth = today().slice(0, 7)
  const initialMonth = isValidMonth(month, currentMonth) ? month : currentMonth
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    getFinances().then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])

  return <>
    <AppNavbar {...props} />
    <Container tag="main" className="ft-finance py-4">
      {error ? <p role="alert">{error}</p> : data
        ? <Analysis data={data} setData={setData} initialMonth={initialMonth} /> : 'A carregar movimentos…'}
    </Container>
  </>
}
