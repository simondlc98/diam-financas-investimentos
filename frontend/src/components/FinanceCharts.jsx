import { useState } from 'react'
import { euros, percent } from '../utils/finance'

export function Switch({ options, value, change }) {
  return <div className="ft-switch">
    {Object.entries(options).map(([id, label]) =>
      <button type="button" key={id} aria-pressed={id === value} onClick={() => change(id)}>{label}</button>)}
  </div>
}

export function Overview({ periods, selected, select, date }) {

  const [mode, setMode] = useState('compare')
  const balance = mode === 'balance'
  const peak = Math.max(...periods.map(p => balance
    ? Math.abs(p.income - p.expense) : Math.max(p.income, p.expense)))
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(peak || 1)) - 1)
  const max = Math.max(2 * unit, Math.ceil(peak / (2 * unit)) * 2 * unit)

  return <section className="fintrack-card p-3 p-md-4">
    <div className="ft-between">
      <h2>Fluxo de caixa</h2>
      <Switch options={{ compare: 'Receitas e despesas', balance: 'Saldo' }} value={mode} change={setMode} />
    </div>
    <div className="small my-3">
      <span className="fintrack-green me-3">● {balance ? 'Excedente' : 'Receitas'}</span>
      <span className="ft-coral">● {balance ? 'Défice' : 'Despesas'}</span>
    </div>
    <div className="ft-scroll">
      <div className="ft-plot">
        <div className="ft-axis">
          <span>{euros(max)}</span>
          <span>{balance ? '0 €' : euros(max / 2)}</span>
          <span>{balance ? euros(-max) : '0 €'}</span>
        </div>
        {periods.map(p => {
          const net = p.income - p.expense
          const tip = p.label + ' · Receitas ' + euros(p.income) + ' · Despesas ' + euros(p.expense) + ' · Saldo ' + euros(net)
          return <button key={p.key} title={tip} aria-label={tip} disabled={p.key > date}
            aria-pressed={p === selected} onClick={() => select(p.key)}>
            <span className="ft-bars">
              {balance ? <i style={{ bottom: net >= 0 ? '50%' : 'auto', top: net < 0 ? '50%' : 'auto',
                height: Math.abs(net) * 50 / max + '%', background: net >= 0 ? 'var(--ft-green)' : 'salmon' }} />
                : <>
                  <i style={{ height: p.income * 100 / max + '%' }} />
                  <i style={{ height: p.expense * 100 / max + '%' }} />
                </>}
            </span>
            {p.label}
          </button>
        })}
      </div>
    </div>
    <small className="fintrack-muted">Seleciona um período para consultar o detalhe. Os períodos sem registos ficam em branco.</small>
  </section>
}

export function Categories({ periods, selected, select, lookup, date }) {

  const [kind, setKind] = useState('expense')
  const [mode, setMode] = useState('share')
  const active = Object.values(lookup).filter(c => c.kind === kind && periods.some(p => p.sums[c.id]))
  const max = Math.max(...periods.map(p => p[kind]), 1)
  const peak = Math.max(1, ...active.flatMap(c => periods.map(p => p.sums[c.id] || 0)))
  const share = mode === 'share'

  return <section className="fintrack-card p-3 p-md-4">
    <div className="ft-between mb-3">
      <h2>Por categoria</h2>
      <Switch options={{ expense: 'Despesas', income: 'Receitas' }} value={kind} change={setKind} />
      <Switch options={{ share: 'Peso (%)', amount: 'Valor (€)', trend: 'Evolução' }} value={mode} change={setMode} />
    </div>
    {!active.length ? <p className="fintrack-muted mb-0">Sem {kind === 'expense' ? 'despesas' : 'receitas'} neste intervalo.</p>
      : mode === 'trend' ? <>
        <p className="small fintrack-muted">Escala comum até {euros(peak)} · {periods[0].label} a {periods.at(-1).label} · Valores de {selected.label}</p>
        <div className="ft-trends">
          {active.map(c => {
            const points = periods.filter(p => p.key <= date).map((p, i) => ({
              p, x: 6 + i * 288 / (periods.length - 1), y: 74 - 68 * (p.sums[c.id] || 0) / peak,
            }))
            return <div key={c.id}>
              <div className="ft-between small">{c.name} <strong>{euros(selected.sums[c.id] || 0)}</strong></div>
              <svg viewBox="0 0 300 90" aria-label={c.name}>
                <path d="M6 74H294" stroke="var(--ft-border)" />
                <polyline fill="none" stroke={c.color} strokeWidth="2.5" points={points.map(({ x, y }) => x + ',' + y).join(' ')} />
                {points.map(({ p, x, y }) => <circle key={p.key} cx={x} cy={y} r={selected === p ? 5 : 3}
                  fill={c.color} onClick={() => select(p.key)}>
                  <title>{p.label} · {euros(p.sums[c.id] || 0)}</title>
                </circle>)}
              </svg>
            </div>
          })}
        </div>
      </> : <div className="ft-composition">
        <div>
          {periods.map(p => <button key={p.key} className="ft-stack" aria-pressed={p === selected}
            disabled={p.key > date} onClick={() => select(p.key)}>
            {p.label}
            <span>{active.map(c => {
              const amount = p.sums[c.id]
              return amount ? <i key={c.id} title={c.name + ' · ' + euros(amount) + ' · ' + percent(amount, p[kind])}
                style={{ background: c.color, width: 100 * amount / (share ? p[kind] : max) + '%' }} /> : null
            })}</span>
            <span>{p[kind] ? euros(p[kind]) : '—'}</span>
          </button>)}
        </div>
        <div>
          <strong>{selected.label} · {euros(selected[kind])}</strong>
          {active.map(c => <div key={c.id} className="ft-legend">
            <i style={{ background: c.color }} />{c.name}
            <span>{euros(selected.sums[c.id] || 0)}</span>
            <span>{percent(selected.sums[c.id] || 0, selected[kind])}</span>
          </div>)}
        </div>
      </div>}
  </section>
}
