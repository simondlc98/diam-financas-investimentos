import { useEffect, useState } from 'react'
import { Button, Container, Spinner } from 'reactstrap'
import { formatDateTime, getForumMessages, postForumMessage } from '../api/auth'
import AppNavbar from '../components/AppNavbar'

export default function ForumPage(props) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getForumMessages()
      .then(data => {
        if (active) setMessages(data.messages)
      })
      .catch(err => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [attempt])

  async function submitMessage(event) {
    event.preventDefault()
    const message = text.trim()
    if (!message) return

    setSending(true)
    setError('')
    try {
      const created = await postForumMessage(message)
      setMessages(current => [created, ...current])
      setText('')
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  function retry() {
    setError('')
    setLoading(true)
    setAttempt(value => value + 1)
  }

  return (
    <>
      <AppNavbar {...props} />
      <Container tag="main" className="py-4 py-md-5">
        <h1 className="fintrack-headline mb-2">Fórum</h1>
        <p className="fintrack-muted mb-4">Partilha ideias e conversa com a comunidade.</p>

        <form className="fintrack-card p-3 p-md-4 mb-4" onSubmit={submitMessage}>
          <label htmlFor="forum-message" className="form-label">Nova mensagem</label>
          <textarea
            id="forum-message"
            className="form-control fintrack-input mb-3"
            rows="4"
            maxLength="2000"
            placeholder="O que gostarias de partilhar?"
            value={text}
            onChange={event => setText(event.target.value)}
            required
          />
          <div className="d-flex align-items-center justify-content-between gap-3">
            <small className="fintrack-muted">{text.length}/2000</small>
            <Button className="fintrack-btn-primary" type="submit" disabled={sending || !text.trim()}>
              {sending ? <><Spinner size="sm" className="me-2" />A publicar…</> : 'Publicar'}
            </Button>
          </div>
        </form>

        {error && (
          <div className="fintrack-card p-3 p-md-4 mb-3">
            <p role="alert" className="fintrack-red mb-3">{error}</p>
            {loading === false && messages.length === 0 && (
              <Button className="fintrack-btn-outline" onClick={retry}>Tentar novamente</Button>
            )}
          </div>
        )}

        {loading && (
          <p role="status" className="fintrack-muted">
            <Spinner size="sm" className="me-2" aria-hidden="true" />A carregar mensagens…
          </p>
        )}

        {!loading && !error && (
          messages.length === 0 ? (
            <p role="status" className="fintrack-card fintrack-muted p-4">
              Ainda não há mensagens. Sê o primeiro a participar.
            </p>
          ) : (
            <section aria-label="Mensagens do fórum" className="d-grid gap-3">
              {messages.map(item => (
                <article className="fintrack-card p-3 p-md-4" key={item.id}>
                  <header className="d-flex flex-wrap justify-content-between gap-2 mb-3">
                    <strong className="fintrack-green">{item.author}</strong>
                    <time className="fintrack-muted small" dateTime={item.created_at}>
                      {formatDateTime(item.created_at)}
                    </time>
                  </header>
                  <p className="mb-0" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {item.message}
                  </p>
                </article>
              ))}
            </section>
          )
        )}
      </Container>
    </>
  )
}
