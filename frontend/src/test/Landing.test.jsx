import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import * as api from '../api/auth'
import App from '../App'

describe('Public institutional page', () => {
  it('is accessible anonymously and opens the registration form directly', async () => {
    vi.spyOn(api, 'getMe').mockRejectedValue(new Error('Unauthorized'))
    window.history.replaceState({}, '', '/')

    render(<App />)

    expect(await screen.findByRole('heading', { name: /O teu dinheiro/ })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login')
    fireEvent.click(screen.getByRole('link', { name: 'Criar conta' }))

    expect(await screen.findByRole('tab', { name: 'Criar conta' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Confirmar palavra-passe')).toBeVisible()
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
  })
})
