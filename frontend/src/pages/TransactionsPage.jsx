import { useEffect, useState } from 'react'
import {
  Alert, Button, Card, CardBody, Col, Container, Form, FormGroup,
  Input, Label, Row, Spinner, Table,
} from 'reactstrap'
import {
  createTransaction, formatDate, formatNumber, getTransactionCategories,
  getTransactions, updateTransaction,
} from '../api/auth'
import AppNavbar from '../components/AppNavbar'

const lisbonDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' })
const TYPE_LABELS = { income: 'Receita', expense: 'Despesa' }
const EMPTY_FORM = { type: 'expense', category: '', date: '', amount: '', description: '' }

function TransactionsPage(navbarProps) {
  const [today, setToday] = useState(() => lisbonDate.format(new Date()))
  useEffect(() => {
    const refresh = () => setToday(lisbonDate.format(new Date()))
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([getTransactionCategories(), getTransactions()])
      .then(([loadedCategories, loadedTransactions]) => {
        if (!active) return
        setCategories(loadedCategories)
        setTransactions(loadedTransactions)
      })
      .catch((err) => {
        if (active) setLoadError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [attempt])

  function retryLoad() {
    setLoading(true)
    setLoadError('')
    setAttempt((previous) => previous + 1)
  }

  function changeField(e) {
    const { name, value } = e.target
    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === 'type' ? { category: '' } : {}),
    }))
  }

  function resetForm() {
    setForm(EMPTY_FORM)
    setEditingId(null)
    setFormError('')
  }

  function beginEdit(transaction, category) {
    setEditingId(transaction.id)
    setForm({
      type: category.type,
      category: String(category.id),
      date: transaction.date,
      amount: transaction.amount,
      description: transaction.description || '',
    })
    setFormError('')
    setSuccess('')
    document.getElementById('transaction-type')?.focus()
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setFormError('')
    setSuccess('')
    if (!categories.some((category) => String(category.id) === form.category && category.type === form.type)) {
      setFormError('Seleciona uma categoria para o tipo de movimento.')
      return
    }
    const amount = form.amount.trim()
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setFormError('Introduz um valor positivo com até 10 algarismos inteiros e 2 casas decimais.')
      return
    }
    if (!form.date) {
      setFormError('Seleciona a data do movimento.')
      return
    }
    if (form.date > lisbonDate.format(new Date())) {
      setFormError('A data do movimento não pode ser posterior a hoje.')
      return
    }
    if (form.description.length > 255) {
      setFormError('A descrição deve ter no máximo 255 caracteres.')
      return
    }

    const payload = {
      category: Number(form.category),
      date: form.date,
      amount,
      description: form.description.trim(),
    }
    setSaving(true)
    try {
      const saved = editingId === null
        ? await createTransaction(payload)
        : await updateTransaction(editingId, payload)
      setTransactions((previous) => [
        ...previous.filter((transaction) => transaction.id !== saved.id),
        saved,
      ])
      setSuccess(editingId === null ? 'Movimento criado com sucesso.' : 'Movimento atualizado com sucesso.')
      resetForm()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const categoryById = new Map(categories.map((category) => [category.id, category]))
  const filteredCategories = categories.filter((category) => category.type === form.type)

  const futureTransactions = transactions.filter((item) => item.date > today)
  const sortedTransactions = transactions.filter((item) => item.date <= today).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)

  return (
    <div className="min-vh-100">
      <AppNavbar {...navbarProps} />
      <Container tag="main" className="py-4 px-3 px-md-4">
        <h1 className="h2 mb-1">Movimentos</h1>
        <p className="fintrack-muted small mb-4">Gere as tuas receitas e despesas pessoais.</p>
        {loading ? (
          <div className="text-center py-5"><Spinner className="fintrack-green" aria-label="A carregar movimentos" /></div>
        ) : loadError ? (
          <Alert color="warning">
            <p>{loadError}</p>
            <Button className="fintrack-btn-outline" onClick={retryLoad}>Tentar novamente</Button>
          </Alert>
        ) : (
          <Row className="g-4">
            <Col xs="12" lg="4">
              <Card className="fintrack-card">
                <CardBody className="p-4">
                  <h2 className="h5 mb-4">{editingId === null ? 'Novo movimento' : 'Editar movimento'}</h2>
                  {formError && <Alert color="warning">{formError}</Alert>}
                  {success && <Alert color="success" role="status">{success}</Alert>}
                  <Form onSubmit={handleSubmit} noValidate>
                    <fieldset disabled={saving}>
                      <FormGroup>
                        <Label for="transaction-type">Tipo</Label>
                        <Input id="transaction-type" name="type" type="select" className="fintrack-input" value={form.type} onChange={changeField}>
                          {Object.entries(TYPE_LABELS).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                        </Input>
                      </FormGroup>
                      <FormGroup>
                        <Label for="transaction-category">Categoria</Label>
                        <Input id="transaction-category" name="category" type="select" className="fintrack-input" value={form.category} onChange={changeField} required>
                          <option value="">Seleciona uma categoria</option>
                          {filteredCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                        </Input>
                      </FormGroup>
                      <FormGroup>
                        <Label for="transaction-date">Data</Label>
                        <Input id="transaction-date" name="date" type="date" max={today} className="fintrack-input" value={form.date} onChange={changeField} required />
                      </FormGroup>
                      <FormGroup>
                        <Label for="transaction-amount">Valor</Label>
                        <Input id="transaction-amount" name="amount" type="number" min="0.01" max="9999999999.99" step="0.01" className="fintrack-input" value={form.amount} onChange={changeField} required />
                      </FormGroup>
                      <FormGroup>
                        <Label for="transaction-description">Descrição (opcional)</Label>
                        <Input id="transaction-description" name="description" type="textarea" maxLength={255} className="fintrack-input" value={form.description} onChange={changeField} />
                      </FormGroup>
                      <div className="d-flex flex-wrap gap-2">
                        <Button type="submit" className="fintrack-btn-primary">{saving ? 'A guardar…' : 'Guardar movimento'}</Button>
                        {editingId !== null && <Button type="button" className="fintrack-btn-outline" onClick={resetForm}>Cancelar</Button>}
                      </div>
                    </fieldset>
                  </Form>
                </CardBody>
              </Card>
            </Col>
            <Col xs="12" lg="8">
              {futureTransactions.length > 0 && (
                <Alert color="warning">
                  <strong>Movimentos com data futura</strong>
                  <p>Corrige a data para incluir estes movimentos no histórico.</p>
                  {futureTransactions.map((item) => (
                    <div key={item.id} className="d-flex flex-wrap gap-2 align-items-center justify-content-between mb-1">
                      <span>{formatDate(item.date)} · {item.description || categoryById.get(item.category)?.name} · {formatNumber(item.amount)} €</span>
                      <Button size="sm" color="dark" disabled={saving || !categoryById.has(item.category)}
                        onClick={() => beginEdit(item, categoryById.get(item.category))}>
                        Corrigir data
                      </Button>
                    </div>
                  ))}
                </Alert>
              )}
              <Card className="fintrack-card">
                <CardBody className="p-4">
                  <h2 className="h5 mb-4">Histórico de movimentos</h2>
                  {sortedTransactions.length === 0 ? (
                    <p className="fintrack-muted mb-0">Ainda não tens movimentos registados.</p>
                  ) : (
                    <Table responsive className="fintrack-table align-middle mb-0">
                      <thead>
                        <tr>
                          <th scope="col">Data</th>
                          <th scope="col">Tipo</th>
                          <th scope="col">Categoria</th>
                          <th scope="col">Descrição</th>
                          <th scope="col" className="text-end">Valor</th>
                          <th scope="col"><span className="visually-hidden">Ações</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedTransactions.map((transaction) => {
                          const category = categoryById.get(transaction.category)
                          return (
                            <tr key={transaction.id}>
                              <td className="text-nowrap">{formatDate(transaction.date)}</td>
                              <td>{TYPE_LABELS[category?.type] || '—'}</td>
                              <td>{category?.name || '—'}</td>
                              <td>{transaction.description || '—'}</td>
                              <td className={'text-end text-nowrap ' + (category?.type === 'income' ? 'fintrack-green' : 'fintrack-red')}>
                                {category?.type === 'income' ? '+' : '−'}{formatNumber(transaction.amount)}
                              </td>
                              <td className="text-end">
                                <Button size="sm" className="fintrack-btn-outline" disabled={saving || !category} onClick={() => beginEdit(transaction, category)}>Editar</Button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </Table>
                  )}
                </CardBody>
              </Card>
            </Col>
          </Row>
        )}
      </Container>
    </div>
  )
}

export default TransactionsPage
