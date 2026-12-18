import { useEffect, useState } from 'react'
import { Button, Container, Spinner } from 'reactstrap'
import { formatDateTime, getMarketNews } from '../api/auth'
import AppNavbar from '../components/AppNavbar'

export default function NewsPage(props) {
  const [news, setNews] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getMarketNews()
      .then(data => {
        if (active) setNews(data.news)
      })
      .catch(err => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [attempt])

  function retry() {
    setError('')
    setLoading(true)
    setAttempt(value => value + 1)
  }

  return (
    <>
      <AppNavbar {...props} />
      <Container tag="main" className="py-4 py-md-5">
        <h1 className="fintrack-headline mb-2">Notícias financeiras</h1>
        <p className="fintrack-muted mb-4">Acompanha as últimas notícias dos mercados financeiros.</p>

        {loading && (
          <p role="status" className="fintrack-muted">
            <Spinner size="sm" className="me-2" aria-hidden="true" />A carregar notícias…
          </p>
        )}

        {error && (
          <div className="fintrack-card p-3 p-md-4">
            <p role="alert" className="fintrack-red mb-3">{error}</p>
            <Button className="fintrack-btn-outline" onClick={retry}>Tentar novamente</Button>
          </div>
        )}

        {!loading && !error && (
          news.length === 0 ? (
            <p role="status" className="fintrack-card fintrack-muted p-4">
              Não há notícias disponíveis de momento.
            </p>
          ) : (
            <ul className="row g-3 list-unstyled mb-0">
              {news.map(article => (
                <li className="col-12 col-md-6" key={article.url}>
                  <article className="fintrack-card h-100 p-3 p-md-4 d-flex flex-column">
                    <p className="fintrack-muted small mb-2 d-flex flex-wrap gap-2">
                      <span>{article.source}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={article.published_at}>{formatDateTime(article.published_at)}</time>
                    </p>
                    <h2 className="h5 mb-0" style={{ overflowWrap: 'anywhere' }}>
                      <a className="fintrack-green" href={article.url} target="_blank" rel="noopener noreferrer">
                        {article.title}
                      </a>
                    </h2>
                  </article>
                </li>
              ))}
            </ul>
          )
        )}
      </Container>
    </>
  )
}
