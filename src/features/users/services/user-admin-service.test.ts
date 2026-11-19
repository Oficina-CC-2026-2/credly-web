import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../../auth/services/api-client'
import { CSV_MAX_BYTES, HttpUserAdminService } from './user-admin-service'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceWith(responder: () => Response) {
  const fetcher = vi.fn<typeof fetch>(async () => responder())
  return { fetcher, service: new HttpUserAdminService(new ApiClient('/api', fetcher as typeof fetch)) }
}

const bodyOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => JSON.parse(String(fetcher.mock.calls[call]?.[1]?.body))
const urlOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => String(fetcher.mock.calls[call]?.[0])
const methodOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => fetcher.mock.calls[call]?.[1]?.method

const userDto = (overrides: Record<string, unknown> = {}) => ({
  id: 'u1', name: 'Ana', email: 'ana@empresa.com', tenant_id: 't1', role: 'colaborador', is_active: true, ...overrides,
})

describe('HttpUserAdminService', () => {
  it('lista os usuários mapeando o papel real e o status', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse([
      userDto(), userDto({ id: 'u2', role: 'financeiro' }), userDto({ id: 'u3', role: 'user', is_active: false }), userDto({ id: 'u4', role: 'admin' }),
    ]))

    const users = await service.listUsers()

    expect(urlOf(fetcher)).toBe('/api/users')
    expect(users.map((user) => [user.role, user.active])).toEqual([
      ['colaborador', true], ['financeiro', true], ['colaborador', false], ['admin', true],
    ])
  })

  it('convida enviando só e-mail e papel da API (colaborador vira user)', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({
      invitation_id: 'inv-1', email: 'ana@empresa.com', role: 'user', expires_at: '2026-11-26T12:00:00Z', message: 'ok',
    }, 201))

    const result = await service.inviteUser({ email: ' Ana@Empresa.com ', role: 'colaborador' })
    await service.inviteUser({ email: 'fin@empresa.com', role: 'financeiro' })

    expect(urlOf(fetcher)).toBe('/api/users')
    expect(methodOf(fetcher)).toBe('POST')
    expect(bodyOf(fetcher, 0)).toEqual({ email: 'ana@empresa.com', role: 'user' })
    expect(bodyOf(fetcher, 1)).toEqual({ email: 'fin@empresa.com', role: 'financeiro' })
    expect(result).toEqual({ invitationId: 'inv-1', email: 'ana@empresa.com', role: 'colaborador', expiresAt: '2026-11-26T12:00:00Z' })
  })

  it('edita só os campos informados e recusa PATCH vazio sem chamar a API', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(userDto({ name: 'Ana Maria', role: 'admin' })))

    const updated = await service.updateUser('u 1', { name: ' Ana Maria ', role: 'admin' })
    await service.updateUser('u1', { role: 'colaborador' })
    await expect(service.updateUser('u1', {})).rejects.toThrow('Informe o nome ou o perfil')

    expect(urlOf(fetcher)).toBe('/api/users/u%201')
    expect(methodOf(fetcher)).toBe('PATCH')
    expect(bodyOf(fetcher, 0)).toEqual({ name: 'Ana Maria', role: 'admin' })
    expect(bodyOf(fetcher, 1)).toEqual({ role: 'user' })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(updated).toMatchObject({ name: 'Ana Maria', role: 'admin' })
  })

  it('desativa com DELETE /users/{id}/deactivate', async () => {
    const { fetcher, service } = serviceWith(() => new Response(null, { status: 204 }))

    await expect(service.deactivateUser('u1')).resolves.toBeUndefined()

    expect(urlOf(fetcher)).toBe('/api/users/u1/deactivate')
    expect(methodOf(fetcher)).toBe('DELETE')
  })

  it('anonimiza com o motivo opcional e limita a 500 caracteres', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(userDto({ name: 'Usuário anonimizado', is_active: false })))

    await service.anonymizeUser('u1', '  Pedido do titular  ')
    await service.anonymizeUser('u1')
    await expect(service.anonymizeUser('u1', 'x'.repeat(501))).rejects.toThrow('no máximo 500')

    expect(urlOf(fetcher)).toBe('/api/users/u1/anonymize')
    expect(bodyOf(fetcher, 0)).toEqual({ motivo: 'Pedido do titular' })
    expect(bodyOf(fetcher, 1)).toEqual({})
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('importa o CSV como multipart no campo file e mapeia aceitas e rejeitadas', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({
      total_rows: 2, accepted_count: 1, rejected_count: 1,
      accepted: [{ line: 2, name: 'Ana', email: 'ana@empresa.com', role: 'user', invitation_id: 'inv-1' }],
      rejected: [{ line: 3, name: 'Bia', email: 'bia', role: 'user', reasons: ['e-mail inválido'] }],
    }))
    const file = new File(['nome,email,role\nAna,ana@empresa.com,user'], 'usuarios.csv', { type: 'text/csv' })

    const result = await service.importCsv(file)

    expect(urlOf(fetcher)).toBe('/api/users/import')
    const init = fetcher.mock.calls[0]?.[1]
    expect(init?.body).toBeInstanceOf(FormData)
    expect((init?.body as FormData).get('file')).toBeInstanceOf(File)
    expect((init?.headers as Headers).has('Content-Type')).toBe(false)
    expect(result.acceptedCount).toBe(1)
    expect(result.accepted[0]).toMatchObject({ line: 2, role: 'colaborador' })
    expect(result.rejected[0]).toMatchObject({ line: 3, reasons: ['e-mail inválido'] })
  })

  it('solicita 60 segundos para a importação do CSV', async () => {
    const request = vi.fn().mockResolvedValue({ total_rows: 0, accepted_count: 0, rejected_count: 0, accepted: [], rejected: [] })
    const service = new HttpUserAdminService({ request })
    const file = new File(['nome,email,role'], 'usuarios.csv', { type: 'text/csv' })

    await service.importCsv(file)

    expect(request).toHaveBeenCalledWith('/users/import', expect.objectContaining({ timeoutMs: 60_000 }))
  })

  it('recusa um CSV acima de 2 MB sem enviar', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse({}))
    const big = new File([new Uint8Array(CSV_MAX_BYTES + 1)], 'grande.csv', { type: 'text/csv' })

    await expect(service.importCsv(big)).rejects.toThrow('2 MB')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('lista os convites (lista simples ou {items}) e reenvia por id', async () => {
    const entry = { id: 'inv-1', email: 'ana@empresa.com', role: 'user', status: 'expired', created_at: '2026-11-01T10:00:00Z', expires_at: '2026-11-08T10:00:00Z' }
    const plain = serviceWith(() => jsonResponse([entry]))
    const wrapped = serviceWith(() => jsonResponse({ items: [entry] }))

    expect((await plain.service.listInvites())[0]).toMatchObject({ id: 'inv-1', role: 'colaborador', status: 'expired', expiresAt: '2026-11-08T10:00:00Z' })
    expect(await wrapped.service.listInvites()).toHaveLength(1)
    expect(urlOf(plain.fetcher)).toBe('/api/invites')

    const resend = serviceWith(() => new Response(null, { status: 202 }))
    await expect(resend.service.resendInvite('inv 1')).resolves.toBeUndefined()
    expect(urlOf(resend.fetcher)).toBe('/api/invites/inv%201/resend')
    expect(methodOf(resend.fetcher)).toBe('POST')
  })

  it.each([403, 409, 413, 422, 503])('propaga o erro %s com o detail do backend', async (status) => {
    const { service } = serviceWith(() => jsonResponse({ detail: 'Falha do backend' }, status))
    const file = new File(['a'], 'a.csv', { type: 'text/csv' })

    const calls = [
      () => service.listUsers(),
      () => service.inviteUser({ email: 'a@b.com', role: 'admin' }),
      () => service.updateUser('u1', { name: 'X' }),
      () => service.deactivateUser('u1'),
      () => service.anonymizeUser('u1'),
      () => service.importCsv(file),
      () => service.listInvites(),
      () => service.resendInvite('inv-1'),
    ]
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({ status, message: 'Falha do backend' })
    }
  })
})
