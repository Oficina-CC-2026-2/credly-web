import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../auth/auth-context-definition'
import { ApiError } from '../../auth/services/auth-errors'
import { authValueFor } from '../../../test-support/render-with-auth'
import type { TenantDetails } from '../types'
import { TenantAdminPage } from './TenantAdminPage'
import type { TenantAdminService } from './tenant-admin-service'
import { TenantStatusPage } from '../screens/TenantStatusPage'
import type { TenantService } from '../services/tenant-service'

const pending: TenantDetails = { id: 't-pend', name: 'Empresa Nova', cnpj: '11222333000181', plan: 'free', status: 'pending' }
const active: TenantDetails = { id: 't-act', name: 'Empresa Ativa', cnpj: '45723174000110', plan: 'Profissional', status: 'active' }

function makeService(overrides: Partial<TenantAdminService> = {}): TenantAdminService {
  return {
    listTenants: vi.fn().mockResolvedValue([pending, active]),
    createTenant: vi.fn(async ({ name, cnpj, plan }) => ({ id: 't-new', name, cnpj, plan, status: 'pending' as const })),
    updateTenant: vi.fn(async (id, input) => ({ ...(id === pending.id ? pending : active), ...input })),
    inviteAdmin: vi.fn().mockResolvedValue({ id: 'inv-1', tenantId: 't-pend', email: 'dono@nova.com', expiresAt: '2026-11-26T10:00:00Z' }),
    resendAdminInvite: vi.fn().mockResolvedValue({ id: 'inv-1', tenantId: 't-pend', email: 'dono@nova.com', expiresAt: '2026-11-26T10:00:00Z' }),
    ...overrides,
  }
}

function renderAdmin(service: TenantAdminService) {
  return render(
    <AuthContext.Provider value={authValueFor('super_admin')}>
      <MemoryRouter><TenantAdminPage service={service} /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('/app/super-admin/empresas', () => {
  it('lista as empresas e mostra a pendente como Pendente, sem Suspensa/Reativar', async () => {
    renderAdmin(makeService())

    const row = (await screen.findByText('Empresa Nova')).closest('article') as HTMLElement
    expect(within(row).getByText('Pendente')).toBeInTheDocument()
    expect(within(row).getByText(/11\.222\.333\/0001-81/)).toBeInTheDocument()
    expect(screen.queryByText('Suspensa')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reativar' })).not.toBeInTheDocument()
  })

  it('mostra o erro ao listar em vez de uma lista vazia', async () => {
    renderAdmin(makeService({ listTenants: vi.fn().mockRejectedValue(new ApiError('Apenas super admin', 403)) }))

    expect(await screen.findByText('Apenas super admin')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma empresa cadastrada')).not.toBeInTheDocument()
  })

  it('valida nome e CNPJ antes de criar', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderAdmin(service)

    await screen.findByText('Empresa Nova')
    await user.type(screen.getByLabelText('Nome da empresa'), 'A')
    await user.type(screen.getByLabelText('CNPJ'), '11222333000182')
    await user.click(screen.getByRole('button', { name: 'Criar empresa' }))

    expect(screen.getByText('O nome deve ter pelo menos 2 caracteres.')).toBeInTheDocument()
    expect(screen.getByText('Informe um CNPJ válido com 14 números.')).toBeInTheDocument()
    expect(service.createTenant).not.toHaveBeenCalled()
  })

  it('cria a empresa como pendente e a mostra na lista', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderAdmin(service)

    await screen.findByText('Empresa Nova')
    await user.type(screen.getByLabelText('Nome da empresa'), 'Acme Ltda')
    await user.type(screen.getByLabelText('CNPJ'), '11.222.333/0001-81')
    await user.click(screen.getByRole('button', { name: 'Criar empresa' }))

    await waitFor(() => expect(service.createTenant).toHaveBeenCalledWith({ name: 'Acme Ltda', cnpj: '11.222.333/0001-81', plan: 'free' }))
    expect(await screen.findByText(/Acme Ltda foi cadastrada com status pendente/)).toBeInTheDocument()
    expect(screen.getAllByText('Acme Ltda').length).toBeGreaterThan(0)
  })

  it('mostra o 409 de CNPJ duplicado ao criar', async () => {
    const service = makeService({ createTenant: vi.fn().mockRejectedValue(new ApiError('Já existe uma empresa com este CNPJ', 409)) })
    const user = userEvent.setup()
    renderAdmin(service)

    await screen.findByText('Empresa Nova')
    await user.type(screen.getByLabelText('Nome da empresa'), 'Acme Ltda')
    await user.type(screen.getByLabelText('CNPJ'), '11222333000181')
    await user.click(screen.getByRole('button', { name: 'Criar empresa' }))

    expect(await screen.findByText('Já existe uma empresa com este CNPJ')).toBeInTheDocument()
  })

  it('edita enviando só os campos alterados', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderAdmin(service)

    await user.click(await screen.findByRole('button', { name: 'Editar Empresa Ativa' }))
    const dialog = screen.getByRole('dialog', { name: 'Editar Empresa Ativa' })
    await user.clear(within(dialog).getByLabelText('Plano'))
    await user.type(within(dialog).getByLabelText('Plano'), 'Corporativo')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(service.updateTenant).toHaveBeenCalledWith('t-act', { plan: 'Corporativo' }))
    expect(await screen.findByText('Dados de Empresa Ativa atualizados.')).toBeInTheDocument()
  })

  it('convida o primeiro administrador e confirma com a validade', async () => {
    const service = makeService()
    const user = userEvent.setup()
    renderAdmin(service)

    await user.click(await screen.findByRole('button', { name: 'Convidar administrador de Empresa Nova' }))
    const dialog = screen.getByRole('dialog', { name: 'Administrador de Empresa Nova' })
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }))
    expect(within(dialog).getByText('Informe um e-mail válido.')).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('E-mail do administrador'), 'dono@nova.com')
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }))

    await waitFor(() => expect(service.inviteAdmin).toHaveBeenCalledWith('t-pend', 'dono@nova.com'))
    expect(await screen.findByText(/Convite enviado para dono@nova.com, válido até 26\/11\/2026/)).toBeInTheDocument()
  })

  it('reenvia o convite expirado e mostra o 409 quando já foi aceito', async () => {
    const resendAdminInvite = vi.fn()
      .mockRejectedValueOnce(new ApiError('Convite já aceito', 409))
      .mockResolvedValue({ id: 'inv-1', tenantId: 't-pend', email: 'dono@nova.com', expiresAt: '2026-11-26T10:00:00Z' })
    const user = userEvent.setup()
    renderAdmin(makeService({ resendAdminInvite }))

    await user.click(await screen.findByRole('button', { name: 'Convidar administrador de Empresa Nova' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('E-mail do administrador'), 'dono@nova.com')
    await user.click(within(dialog).getByRole('button', { name: 'Reenviar convite' }))
    expect(await within(dialog).findByText('Convite já aceito')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Reenviar convite' }))
    expect(await screen.findByText(/Convite reenviado para dono@nova.com/)).toBeInTheDocument()
  })
})

describe('TenantStatusPage com empresa pendente', () => {
  it('não oferece suspender nem reativar uma empresa pendente', async () => {
    const service: TenantService = {
      getCurrentTenant: vi.fn(),
      updateCurrentTenant: vi.fn(),
      listTenants: vi.fn().mockResolvedValue([pending, active]),
      updateTenantStatus: vi.fn(),
    }
    render(
      <AuthContext.Provider value={authValueFor('super_admin')}>
        <MemoryRouter><TenantStatusPage service={service} /></MemoryRouter>
      </AuthContext.Provider>,
    )

    const row = (await screen.findByText('Empresa Nova')).closest('article') as HTMLElement
    expect(within(row).getByText('Pendente')).toBeInTheDocument()
    expect(within(row).getByText(/Aguardando o aceite do convite/)).toBeInTheDocument()
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
    const activeRow = screen.getByText('Empresa Ativa').closest('article') as HTMLElement
    expect(within(activeRow).getByRole('button', { name: 'Suspender' })).toBeInTheDocument()
  })
})
