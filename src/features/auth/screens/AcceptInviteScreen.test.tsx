import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { App } from '../../../App'
import { ApiError } from '../services/auth-errors'
import type { InviteAcceptanceService } from '../services/invite-acceptance-service'
import { AcceptInviteScreen } from './AcceptInviteScreen'

const token = 'b'.repeat(48)

function renderScreen(service: InviteAcceptanceService, route = `/accept-invite?token=${token}`) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/accept-invite" element={<AcceptInviteScreen service={service} />} />
        <Route path="/login/admin-financeiro" element={<h1>Login admin</h1>} />
        <Route path="/login/colaborador" element={<h1>Login colaborador</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

function makeService(accept: InviteAcceptanceService['accept']): InviteAcceptanceService {
  return { accept }
}

describe('/accept-invite', () => {
  it('está registrada como rota pública do painel', () => {
    render(
      <MemoryRouter initialEntries={[`/accept-invite?token=${token}`]}>
        <App />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Ative sua conta' })).toBeInTheDocument()
  })

  it('valida a senha e a confirmação antes de enviar', async () => {
    const accept = vi.fn()
    const user = userEvent.setup()
    renderScreen(makeService(accept))

    await user.type(screen.getByLabelText('Senha'), 'curta')
    await user.type(screen.getByLabelText('Confirmar senha'), 'curta')
    await user.click(screen.getByRole('button', { name: 'Ativar conta' }))
    expect(screen.getByText('Use pelo menos 8 caracteres.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Senha'))
    await user.type(screen.getByLabelText('Senha'), 'senha-segura')
    await user.click(screen.getByRole('button', { name: 'Ativar conta' }))
    expect(screen.getByText('As senhas precisam ser iguais.')).toBeInTheDocument()
    expect(accept).not.toHaveBeenCalled()
  })

  it('ativa a conta e leva ao login do papel recebido', async () => {
    const accept = vi.fn().mockResolvedValue({
      userId: 'u1', tenantId: 't1', email: 'ana@empresa.com', role: 'colaborador', message: 'ok',
    })
    const user = userEvent.setup()
    renderScreen(makeService(accept))

    await user.type(screen.getByLabelText('Nome (opcional)'), 'Ana Silva')
    await user.type(screen.getByLabelText('Senha'), 'senha-segura')
    await user.type(screen.getByLabelText('Confirmar senha'), 'senha-segura')
    await user.click(screen.getByRole('button', { name: 'Ativar conta' }))

    expect(await screen.findByText(/Conta ativada para ana@empresa.com/)).toBeInTheDocument()
    expect(accept).toHaveBeenCalledWith({ token, name: 'Ana Silva', password: 'senha-segura' })
    await user.click(screen.getByRole('button', { name: 'Ir para o login' }))
    expect(await screen.findByRole('heading', { name: 'Login colaborador' })).toBeInTheDocument()
  })

  it('remove o token da URL assim que a tela o lê', () => {
    const replaceState = vi.spyOn(window.history, 'replaceState')
    renderScreen(makeService(vi.fn()))

    expect(replaceState).toHaveBeenCalledWith(null, '', expect.not.stringContaining('token='))
  })

  it.each([
    [404, /não é válido/],
    [409, /já foi usado/],
    [410, /expirou/],
  ])('mostra o erro %s do convite', async (status, message) => {
    const accept = vi.fn().mockRejectedValue(new ApiError('detalhe', status))
    const user = userEvent.setup()
    renderScreen(makeService(accept))

    await user.type(screen.getByLabelText('Senha'), 'senha-segura')
    await user.type(screen.getByLabelText('Confirmar senha'), 'senha-segura')
    await user.click(screen.getByRole('button', { name: 'Ativar conta' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ativar conta' })).toBeEnabled())
  })

  it('avisa quando o link não traz um token plausível', () => {
    renderScreen(makeService(vi.fn()), '/accept-invite?token=curto')

    expect(screen.getByText(/link do convite está incompleto/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument()
  })
})
