import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from './api-client'
import { ApiError, ApiUnavailableError } from './auth-errors'
import {
  HttpInviteAcceptanceService,
  inviteErrorMessage,
  isPlausibleInviteToken,
} from './invite-acceptance-service'

const token = 'a'.repeat(48)

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('HttpInviteAcceptanceService', () => {
  it('envia token, nome e senha para /invites/accept sem Authorization', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({
      user_id: 'u1', tenant_id: 't1', email: 'ana@empresa.com', role: 'colaborador', message: 'ok',
    }))
    const service = new HttpInviteAcceptanceService(new ApiClient('/api', fetcher as typeof fetch))

    const result = await service.accept({ token, name: '  Ana Silva ', password: 'senha-segura' })

    expect(fetcher).toHaveBeenCalledWith('/api/invites/accept', expect.objectContaining({ method: 'POST' }))
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      token, password: 'senha-segura', name: 'Ana Silva',
    })
    expect((fetcher.mock.calls[0][1]?.headers as Headers).has('Authorization')).toBe(false)
    expect(result).toEqual({
      userId: 'u1', tenantId: 't1', email: 'ana@empresa.com', role: 'colaborador', message: 'ok',
    })
  })

  it('omite o nome quando vazio', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({
      user_id: 'u1', tenant_id: 't1', email: 'ana@empresa.com', role: 'admin', message: 'ok',
    }))
    const service = new HttpInviteAcceptanceService(new ApiClient('/api', fetcher as typeof fetch))

    await service.accept({ token, name: '   ', password: 'senha-segura' })

    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ token, password: 'senha-segura' })
  })

  it.each([404, 409, 410, 422, 503])('propaga o erro %s sem fallback', async (status) => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'falha' }, status))
    const service = new HttpInviteAcceptanceService(new ApiClient('/api', fetcher as typeof fetch))

    await expect(service.accept({ token, password: 'senha-segura' })).rejects.toMatchObject({ status })
  })
})

describe('inviteErrorMessage', () => {
  it('orienta a pessoa conforme o status do convite', () => {
    expect(inviteErrorMessage(new ApiError('x', 404))).toMatch(/não é válido/)
    expect(inviteErrorMessage(new ApiError('x', 409))).toMatch(/já foi usado/)
    expect(inviteErrorMessage(new ApiError('x', 410))).toMatch(/expirou/)
  })

  it('mostra o detalhe do backend nos demais erros e a mensagem de rede', () => {
    expect(inviteErrorMessage(new ApiError('A senha é muito fraca', 422))).toBe('A senha é muito fraca')
    expect(inviteErrorMessage(new ApiUnavailableError())).toMatch(/conectar ao Credly/)
  })
})

describe('isPlausibleInviteToken', () => {
  it('exige de 32 a 256 caracteres', () => {
    expect(isPlausibleInviteToken('x'.repeat(31))).toBe(false)
    expect(isPlausibleInviteToken('x'.repeat(32))).toBe(true)
    expect(isPlausibleInviteToken('x'.repeat(256))).toBe(true)
    expect(isPlausibleInviteToken('x'.repeat(257))).toBe(false)
  })
})
