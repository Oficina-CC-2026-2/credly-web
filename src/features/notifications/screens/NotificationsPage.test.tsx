import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../auth/auth-context-definition'
import { tokenStore } from '../../auth/services/token-store'
import { ApiError } from '../../auth/services/auth-errors'
import { authValueFor, renderWithAuth } from '../../../test-support/render-with-auth'
import { NotificationBell } from '../components/NotificationBell'
import type { NotificationService } from '../services/notification-service'
import type { AppNotification, NotificationPage } from '../types'
import { NotificationsPage } from './NotificationsPage'

function notification(id: string, overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id, kind: 'viagem_enviada', title: `Aviso ${id}`, body: `Corpo ${id}`, data: {}, read: false,
    createdAt: '2026-11-17T18:30:00Z', ...overrides,
  }
}

function pageOf(items: AppNotification[], overrides: Partial<NotificationPage> = {}): NotificationPage {
  return { items, page: 1, pageSize: 20, total: items.length, unreadCount: items.filter((item) => !item.read).length, ...overrides }
}

function makeService(overrides: Partial<NotificationService> = {}): NotificationService {
  return {
    list: vi.fn().mockResolvedValue(pageOf([
      notification('n1', { data: { trip_id: 'trip-9' } }),
      notification('n2', { read: true, title: 'Viagem aprovada' }),
    ])),
    markRead: vi.fn().mockResolvedValue(undefined),
    markAllRead: vi.fn().mockResolvedValue(2),
    ...overrides,
  }
}

afterEach(() => {
  tokenStore.clear()
})

describe('/app/notificacoes', () => {
  it('lista as notificações com a contagem de não lidas e o estado de cada uma', async () => {
    renderWithAuth(<NotificationsPage service={makeService()} />)

    expect(await screen.findByText('Aviso n1')).toBeInTheDocument()
    expect(screen.getByText('Viagem aprovada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Não lidas \(1\)/ })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Marcar como lida' })).toHaveLength(1)
    expect(screen.getByText('Nova')).toBeInTheDocument()
  })

  it('marca uma notificação como lida e recarrega a lista', async () => {
    const list = vi.fn()
      .mockResolvedValueOnce(pageOf([notification('n1')]))
      .mockResolvedValueOnce(pageOf([notification('n1', { read: true })]))
    const service = makeService({ list })
    const user = userEvent.setup()
    renderWithAuth(<NotificationsPage service={service} />)

    await user.click(await screen.findByRole('button', { name: 'Marcar como lida' }))

    await waitFor(() => expect(service.markRead).toHaveBeenCalledWith('n1'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Marcar como lida' })).not.toBeInTheDocument())
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('marca todas como lidas e informa a quantidade', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderWithAuth(<NotificationsPage service={service} />)

    await screen.findByText('Aviso n1')
    await user.click(screen.getByRole('button', { name: 'Marcar todas como lidas' }))

    expect(await screen.findByText('2 notificações marcadas como lidas.')).toBeInTheDocument()
    expect(service.markAllRead).toHaveBeenCalledOnce()
  })

  it('filtra as não lidas pedindo unread_only ao serviço', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderWithAuth(<NotificationsPage service={service} />)

    await screen.findByText('Aviso n1')
    await user.click(screen.getByRole('button', { name: /Não lidas/ }))

    await waitFor(() => expect(service.list).toHaveBeenLastCalledWith({ unreadOnly: true, page: 1, pageSize: 20 }))
  })

  it('mostra o erro da API em vez de uma lista vazia', async () => {
    const service = makeService({ list: vi.fn().mockRejectedValue(new ApiError('Notificações exigem um tenant', 403)) })
    renderWithAuth(<NotificationsPage service={service} />)

    expect(await screen.findByText('Notificações exigem um tenant')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma notificação por aqui')).not.toBeInTheDocument()
  })

  it('mostra o erro quando marcar como lida falha', async () => {
    const service = makeService({
      list: vi.fn().mockResolvedValue(pageOf([notification('n1')])),
      markRead: vi.fn().mockRejectedValue(new ApiError('Notificação não encontrada', 404)),
    })
    const user = userEvent.setup()
    renderWithAuth(<NotificationsPage service={service} />)

    await user.click(await screen.findByRole('button', { name: 'Marcar como lida' }))

    expect(await screen.findByText('Notificação não encontrada')).toBeInTheDocument()
  })

  it('oferece o link da viagem só ao gestor', async () => {
    const { unmount } = renderWithAuth(<NotificationsPage service={makeService()} />, 'admin')
    expect(await screen.findByRole('link', { name: 'Abrir viagem' })).toHaveAttribute('href', '/app/admin/aprovacoes/trip-9')
    unmount()

    renderWithAuth(<NotificationsPage service={makeService()} />, 'colaborador')
    await screen.findByText('Aviso n1')
    expect(screen.queryByRole('link', { name: 'Abrir viagem' })).not.toBeInTheDocument()
  })

  it('o subtítulo fala das viagens da equipe para o gestor e das suas viagens para o colaborador', async () => {
    const { unmount } = renderWithAuth(<NotificationsPage service={makeService()} />, 'admin')
    expect(await screen.findByText('Acompanhe o envio e a decisão das viagens da sua equipe.')).toBeInTheDocument()
    unmount()

    renderWithAuth(<NotificationsPage service={makeService()} />, 'colaborador')
    expect(await screen.findByText('Acompanhe o envio e a decisão das suas viagens.')).toBeInTheDocument()
    expect(screen.queryByText(/da sua equipe/)).not.toBeInTheDocument()
  })

  it('mostra o estado vazio', async () => {
    renderWithAuth(<NotificationsPage service={makeService({ list: vi.fn().mockResolvedValue(pageOf([])) })} />)

    expect(await screen.findByText('Nenhuma notificação por aqui')).toBeInTheDocument()
  })

  it('pagina quando há mais notificações que o tamanho da página', async () => {
    const list = vi.fn().mockResolvedValue(pageOf([notification('n1')], { total: 45 }))
    const user = userEvent.setup()
    renderWithAuth(<NotificationsPage service={makeService({ list })} />)

    await screen.findByText('Página 1 de 3')
    await user.click(screen.getByRole('button', { name: 'Próxima' }))

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ unreadOnly: false, page: 2, pageSize: 20 }))
  })
})

describe('NotificationBell', () => {
  function renderBell(service: NotificationService, role: 'admin' | 'super_admin' = 'admin') {
    return render(
      <AuthContext.Provider value={authValueFor(role)}>
        <MemoryRouter><NotificationBell service={service} pollMs={30} /></MemoryRouter>
      </AuthContext.Provider>,
    )
  }

  it('mostra a contagem de não lidas e consulta de novo a cada ciclo', async () => {
    tokenStore.set({ accessToken: 'a', refreshToken: 'r' })
    const list = vi.fn()
      .mockResolvedValueOnce(pageOf([], { unreadCount: 3 }))
      .mockResolvedValue(pageOf([], { unreadCount: 5 }))
    renderBell(makeService({ list }))

    const link = await screen.findByRole('link', { name: 'Notificações, 3 não lidas' })
    expect(link).toHaveAttribute('href', '/app/notificacoes')
    expect(await screen.findByRole('link', { name: 'Notificações, 5 não lidas' })).toBeInTheDocument()
    expect(list.mock.calls[0][0]).toEqual({ unreadOnly: true, page: 1, pageSize: 1 })
  })

  it('sinaliza a falha da consulta em vez de esconder o erro', async () => {
    tokenStore.set({ accessToken: 'a', refreshToken: 'r' })
    renderBell(makeService({ list: vi.fn().mockRejectedValue(new ApiError('indisponível', 503)) }))

    expect(await screen.findByRole('link', { name: /não foi possível atualizar/ })).toBeInTheDocument()
  })

  it('não aparece para o super admin nem sem sessão', async () => {
    tokenStore.set({ accessToken: 'a', refreshToken: 'r' })
    const service = makeService()
    const { unmount } = renderBell(service, 'super_admin')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)) })
    expect(screen.queryByRole('link', { name: /Notificações/ })).not.toBeInTheDocument()
    expect(service.list).not.toHaveBeenCalled()
    unmount()

    tokenStore.clear()
    renderBell(service)
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)) })
    expect(within(document.body).queryByRole('link', { name: /Notificações/ })).not.toBeInTheDocument()
    expect(service.list).not.toHaveBeenCalled()
  })
})
