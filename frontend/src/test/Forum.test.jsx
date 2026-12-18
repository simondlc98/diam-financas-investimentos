import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/auth'
import App from '../App'

const user = { username: 'investidor', risk_profile: 'moderate', onboarding_completed: true }

describe('Forum', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
  })

  function renderForum() {
    vi.spyOn(api, 'getMe').mockResolvedValue(user)
    vi.spyOn(api, 'getPortfolioSymbols').mockResolvedValue({ symbols: [] })
    window.history.replaceState({}, '', '/forum')
    render(<App />)
  }

  it('redirects anonymous visitors without fetching forum messages', async () => {
    vi.spyOn(api, 'getMe').mockRejectedValue(new Error('Unauthorized'))
    const fetchMessages = vi.spyOn(api, 'getForumMessages')
    window.history.replaceState({}, '', '/forum')
    render(<App />)
    expect(await screen.findByRole('tab', { name: 'Entrar' })).toBeVisible()
    expect(fetchMessages).not.toHaveBeenCalled()
  })

  it('loads the shared forum and publishes a new message', async () => {
    vi.spyOn(api, 'getForumMessages').mockResolvedValue({
      messages: [{ id: 1, author: 'ana', message: 'Olá a todos', created_at: '2026-12-17T10:00:00Z' }],
    })
    const publish = vi.spyOn(api, 'postForumMessage').mockResolvedValue({
      id: 2, author: user.username, message: 'Nova ideia', created_at: '2026-12-18T10:00:00Z',
    })
    renderForum()

    expect(await screen.findByText('Olá a todos')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Fórum' })).toHaveAttribute('aria-current', 'page')
    fireEvent.change(screen.getByLabelText('Nova mensagem'), { target: { value: 'Nova ideia' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }))

    expect(await screen.findByText('Nova ideia')).toBeVisible()
    expect(screen.getByText(user.username)).toBeVisible()
    expect(publish).toHaveBeenCalledWith('Nova ideia')
    await waitFor(() => expect(screen.getByLabelText('Nova mensagem')).toHaveValue(''))
  })
})
