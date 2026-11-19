import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../../auth/services/api-client'
import { HttpTenantAdminService } from './tenant-admin-service'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceWith(responder: () => Response) {
  const fetcher = vi.fn<typeof fetch>(async () => responder())
  return { fetcher, service: new HttpTenantAdminService(new ApiClient('/api', fetcher as typeof fetch)) }
}

const urlOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => String(fetcher.mock.calls[call]?.[0])
const methodOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => fetcher.mock.calls[call]?.[1]?.method
const bodyOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => JSON.parse(String(fetcher.mock.calls[call]?.[1]?.body))

const tenantDto = (overrides: Record<string, unknown> = {}) => ({
  id: 't1', name: 'Acme', cnpj: '11222333000181', plan: 'free', status: 'pending', ...overrides,
})

describe('HttpTenantAdminService', () => {
  it('lista as empresas com busca e preserva o status pending', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse([tenantDto(), tenantDto({ id: 't2', status: 'active' })]))

    const tenants = await service.listTenants(' acme ')

    expect(urlOf(fetcher)).toBe('/api/tenants?search=acme')
    expect(tenants.map((tenant) => tenant.status)).toEqual(['pending', 'active'])
  })

  it('cria a empresa enviando o CNPJ só com dígitos e o plano padrão', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(tenantDto(), 201))

    const created = await service.createTenant({ name: ' Acme ', cnpj: '11.222.333/0001-81', plan: '  ' })

    expect(urlOf(fetcher)).toBe('/api/tenants')
    expect(methodOf(fetcher)).toBe('POST')
    expect(bodyOf(fetcher)).toEqual({ name: 'Acme', cnpj: '11222333000181', plan: 'free' })
    expect(created.status).toBe('pending')
  })

  it('edita só os campos alterados com PATCH /tenants/{id} e recusa PATCH vazio', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(tenantDto({ name: 'Acme SA' })))

    await service.updateTenant('t 1', { name: ' Acme SA ', cnpj: '11.222.333/0001-81' })
    await expect(service.updateTenant('t1', {})).rejects.toThrow('ao menos um campo')

    expect(urlOf(fetcher)).toBe('/api/tenants/t%201')
    expect(methodOf(fetcher)).toBe('PATCH')
    expect(bodyOf(fetcher)).toEqual({ name: 'Acme SA', cnpj: '11222333000181' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('convida e reenvia o convite do primeiro admin pelos endpoints de /invites', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({
      id: 'inv-1', tenant_id: 't1', email: 'dono@acme.com', expires_at: '2026-11-26T10:00:00Z', message: 'ok',
    }))

    const sent = await service.inviteAdmin('t1', ' Dono@Acme.com ')
    await service.resendAdminInvite('t1', 'dono@acme.com')

    expect(urlOf(fetcher, 0)).toBe('/api/invites')
    expect(urlOf(fetcher, 1)).toBe('/api/invites/resend')
    expect(bodyOf(fetcher, 0)).toEqual({ tenant_id: 't1', email: 'dono@acme.com' })
    expect(sent).toEqual({ id: 'inv-1', tenantId: 't1', email: 'dono@acme.com', expiresAt: '2026-11-26T10:00:00Z' })
  })

  it.each([403, 409, 422])('propaga o erro %s com o detail do backend', async (status) => {
    const { service } = serviceWith(() => jsonResponse({ detail: 'Já existe empresa com este CNPJ' }, status))

    const calls = [
      () => service.listTenants(),
      () => service.createTenant({ name: 'Acme', cnpj: '11222333000181', plan: 'free' }),
      () => service.updateTenant('t1', { plan: 'pro' }),
      () => service.inviteAdmin('t1', 'a@b.com'),
      () => service.resendAdminInvite('t1', 'a@b.com'),
    ]
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({ status, message: 'Já existe empresa com este CNPJ' })
    }
  })
})
