import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../../auth/services/api-client'
import { HttpPolicyAdminService } from './policy-admin-service'
import { auditActionLabel, describeAuditChanges, type AuditEntry } from './types'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceWith(responder: () => Response) {
  const fetcher = vi.fn<typeof fetch>(async () => responder())
  return { fetcher, service: new HttpPolicyAdminService(new ApiClient('/api', fetcher as typeof fetch)) }
}

const urlOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => String(fetcher.mock.calls[call]?.[0])
const methodOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => fetcher.mock.calls[call]?.[1]?.method
const bodyOf = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) => JSON.parse(String(fetcher.mock.calls[call]?.[1]?.body))

const policy = { id: 'p1', tenant_id: 't1', nome: 'Padrão', versao: 1, vigente_desde: '2026-01-01', ativa: true }

describe('HttpPolicyAdminService', () => {
  it('lista as políticas de GET /policies', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse([policy]))

    await expect(service.listPolicies()).resolves.toEqual([policy])

    expect(urlOf(fetcher)).toBe('/api/policies')
  })

  it('cria com POST /policies, nome aparado e versão só quando informada', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(policy, 201))

    await service.createPolicy({ nome: '  Padrão  ', vigente_desde: '2026-01-01', ativa: true })
    await service.createPolicy({ nome: 'v2', vigente_desde: '2026-06-01', ativa: false, versao: 2 })

    expect(methodOf(fetcher)).toBe('POST')
    expect(bodyOf(fetcher, 0)).toEqual({ nome: 'Padrão', vigente_desde: '2026-01-01', ativa: true })
    expect(bodyOf(fetcher, 1)).toEqual({ nome: 'v2', vigente_desde: '2026-06-01', ativa: false, versao: 2 })
  })

  it('edita com PATCH /policies/{id} e recusa PATCH vazio sem chamar a API', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(policy))

    await service.updatePolicy('p 1', { nome: ' Novo ', ativa: false })
    await expect(service.updatePolicy('p1', {})).rejects.toThrow('ao menos um campo')

    expect(urlOf(fetcher)).toBe('/api/policies/p%201')
    expect(methodOf(fetcher)).toBe('PATCH')
    expect(bodyOf(fetcher)).toEqual({ nome: 'Novo', ativa: false })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('exclui com DELETE /policies/{id}', async () => {
    const { fetcher, service } = serviceWith(() => new Response(null, { status: 204 }))

    await expect(service.deletePolicy('p1')).resolves.toBeUndefined()

    expect(urlOf(fetcher)).toBe('/api/policies/p1')
    expect(methodOf(fetcher)).toBe('DELETE')
  })

  it('consulta a política vigente por expense_date', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse(policy))

    await service.getEffectivePolicy('2026-11-17')

    expect(urlOf(fetcher)).toBe('/api/policies/effective?expense_date=2026-11-17')
  })

  it('lê a auditoria geral ou de uma política e mapeia os campos', async () => {
    const { fetcher, service } = serviceWith(() => jsonResponse([{
      user_id: 'u1', policy_id: 'p1', action: 'edicao', data: '2026-11-17T18:00:00Z',
      antes: { nome: 'A', ativa: true }, depois: { nome: 'B', ativa: true },
    }]))

    const all = await service.listAudit()
    await service.listAudit('p 1')

    expect(urlOf(fetcher, 0)).toBe('/api/policies/audit')
    expect(urlOf(fetcher, 1)).toBe('/api/policies/p%201/audit')
    expect(all[0]).toMatchObject({ action: 'edicao', userId: 'u1', policyId: 'p1', date: '2026-11-17T18:00:00Z' })
  })

  it.each([403, 404, 409, 422])('propaga o erro %s com o detail do backend', async (status) => {
    const { service } = serviceWith(() => jsonResponse({ detail: 'Versão histórica não pode ser alterada' }, status))

    const calls = [
      () => service.listPolicies(),
      () => service.createPolicy({ nome: 'A', vigente_desde: '2026-01-01', ativa: false }),
      () => service.updatePolicy('p1', { nome: 'B' }),
      () => service.deletePolicy('p1'),
      () => service.getEffectivePolicy('2026-01-01'),
      () => service.listAudit(),
    ]
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({ status, message: 'Versão histórica não pode ser alterada' })
    }
  })
})

describe('auditoria: rótulos e diferenças', () => {
  const entry = (overrides: Partial<AuditEntry>): AuditEntry => ({
    key: 'k', action: 'edicao', date: '2026-11-17T18:00:00Z', userId: null, policyId: null, before: null, after: null, ...overrides,
  })

  it('traduz as ações conhecidas e formata as desconhecidas', () => {
    expect(auditActionLabel('criacao')).toBe('Criação')
    expect(auditActionLabel('regra_edicao')).toBe('Regra editada')
    expect(auditActionLabel('reabertura_futura')).toBe('Reabertura futura')
  })

  it('mostra só os campos que mudaram numa edição', () => {
    const lines = describeAuditChanges(entry({
      before: { nome: 'A', versao: 1, ativa: true },
      after: { nome: 'B', versao: 1, ativa: false },
    }))

    expect(lines).toEqual(['Nome: A → B', 'Ativa: sim → não'])
  })

  it('ignora os identificadores do snapshot do backend (id, policy_id, tenant_id)', () => {
    const lines = describeAuditChanges(entry({
      action: 'criacao',
      after: { id: 'p1', tenant_id: 't1', policy_id: 'p1', nome: 'Padrão', versao: 1 },
    }))

    expect(lines).toEqual(['Nome: Padrão', 'Versão: 1'])
  })

  it('mostra os valores gravados na criação e os removidos na exclusão', () => {
    expect(describeAuditChanges(entry({ action: 'criacao', after: { nome: 'A', ativa: false } }))).toEqual(['Nome: A', 'Ativa: não'])
    expect(describeAuditChanges(entry({ action: 'desativacao', before: { nome: 'A' }, after: null }))).toEqual(['Nome: A'])
  })
})
