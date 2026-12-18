import { Link } from 'react-router-dom'
import './landing.css'

function LandingPage({ user }) {
  const accountDestination = user?.onboarding_completed ? '/dashboard' : '/onboarding'
  const startDestination = user ? accountDestination : '/login?mode=register'
  const startLabel = user ? 'Ir para a minha área' : 'Criar conta'

  return (
    <div className="landing-page">
      <header className="fintrack-header">
        <div className="container landing-nav">
          <Link to="/" className="fintrack-logo">Fin<span>Track</span></Link>
          <nav className="landing-nav-links" aria-label="Navegação pública">
            <a href="#funcionalidades">Funcionalidades</a>
            <a href="#literacia">Literacia financeira</a>
          </nav>
          <div className="landing-actions">
            {!user && <Link to="/login" className="btn fintrack-btn-outline">Entrar</Link>}
            <Link to={startDestination} className="btn fintrack-btn-primary">{startLabel}</Link>
          </div>
        </div>
      </header>

      <main className="container">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div>
            <p className="fintrack-label mb-3">Finanças e investimentos pessoais</p>
            <h1 id="landing-title">O teu dinheiro. <span>Uma visão mais clara.</span></h1>
            <p className="landing-lead">O FinTrack reúne o controlo das finanças pessoais e da carteira de investimentos num único espaço, para que possas compreender melhor as tuas decisões financeiras.</p>
            <Link to={startDestination} className="btn fintrack-btn-primary">{user ? startLabel : 'Começar agora'} <span aria-hidden="true">→</span></Link>
          </div>

          <div className="landing-preview fintrack-visual-panel" aria-label="Exemplo ilustrativo de um resumo mensal">
            <div className="landing-preview-header">
              <span>Resumo mensal</span>
              <span className="fintrack-badge-mockup badge">Exemplo</span>
            </div>
            <div className="landing-balance">
              <span className="fintrack-muted">Saldo disponível</span>
              <strong>650,00 €</strong>
            </div>
            <div className="landing-preview-totals">
              <div><span className="fintrack-muted">Receitas</span><strong className="fintrack-green">1 500,00 €</strong></div>
              <div><span className="fintrack-muted">Despesas</span><strong>850,00 €</strong></div>
            </div>
            <div className="landing-preview-chart" aria-hidden="true">
              <div><span>Habitação</span><span className="landing-bar"><i style={{ width: '83%' }} /></span></div>
              <div><span>Alimentação</span><span className="landing-bar"><i style={{ width: '48%' }} /></span></div>
              <div><span>Transportes</span><span className="landing-bar"><i style={{ width: '27%' }} /></span></div>
            </div>
          </div>
        </section>

        <section id="funcionalidades" className="landing-section" aria-labelledby="features-title">
          <h2 id="features-title">Como o FinTrack te pode ajudar</h2>
          <div className="landing-feature-grid">
            <article className="fintrack-card landing-feature">
              <span className="landing-icon" aria-hidden="true">€</span>
              <h3>Finanças pessoais</h3>
              <p>Regista receitas e despesas, acompanha o saldo mensal e percebe como se distribuem os teus gastos.</p>
            </article>
            <article className="fintrack-card landing-feature">
              <span className="landing-icon" aria-hidden="true">↗</span>
              <h3>Carteira de investimentos</h3>
              <p>Organiza os teus investimentos e acompanha a evolução dos ativos e das operações da tua carteira.</p>
            </article>
            <article className="fintrack-card landing-feature">
              <span className="landing-icon" aria-hidden="true">≋</span>
              <h3>Mercados financeiros</h3>
              <p>Consulta informação sobre os ativos e aprofunda o teu conhecimento dos mercados financeiros.</p>
            </article>
          </div>
        </section>

        <section id="literacia" className="landing-section landing-literacy" aria-labelledby="literacy-title">
          <div>
            <p className="fintrack-label mb-3">Literacia financeira</p>
            <h2 id="literacy-title">Conhecer para decidir melhor</h2>
            <p>Compreender estes conceitos ajuda a interpretar os dados apresentados na plataforma.</p>
          </div>
          <dl>
            <div><dt>Orçamento pessoal</dt><dd>É a organização das receitas e despesas ao longo de um período. O saldo resulta da diferença entre o dinheiro que entra e o que sai.</dd></div>
            <div><dt>Diversificação</dt><dd>Consiste em distribuir investimentos por diferentes ativos, setores ou classes para reduzir a concentração do risco.</dd></div>
            <div><dt>Rentabilidade</dt><dd>Mede o ganho ou a perda de um investimento relativamente ao montante investido num determinado período.</dd></div>
          </dl>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="container">
          <Link to="/" className="fintrack-logo">Fin<span>Track</span></Link>
          <p>Projeto académico DIAM · Finanças e investimentos</p>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
