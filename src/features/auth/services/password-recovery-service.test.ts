import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from './api-client'
import { ApiError } from './auth-errors'
import {
  HttpPasswordRecoveryService,
  isInvalidResetTokenError,
  requestResetErrorMessage,
  resetPasswordErrorMessage,
} from './password-recovery-service'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceWith(response: Response) {
  const fetcher = vi.fn().mockResolvedValue(response)
  return { fetcher, service: new HttpPasswordRecoveryService(new ApiClient('/api', fetcher as typeof fetch)) }
}

describe('HttpPasswordRecoveryService', () => {
  it('pede o link em POST /auth/password/forgot e aceita 202 sem corpo', async () => {
    const { fetcher, service } = serviceWith(new Response(null, { status: 202 }))

    await expect(service.requestReset(' Pessoa@Empresa.com.br ')).resolves.toBeUndefined()

    expect(fetcher).toHaveBeenCalledWith('/api/auth/password/forgot', expect.objectContaining({ method: 'POST' }))
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ email: 'pessoa@empresa.com.br' })
    expect((fetcher.mock.calls[0][1]?.headers as Headers).has('Authorization')).toBe(false)
  })

  it('aceita 202 com corpo JSON', async () => {
    const { service } = serviceWith(jsonResponse({ status: 'ok' }, 202))
    await expect(service.requestReset('pessoa@empresa.com.br')).resolves.toBeUndefined()
  })

  it('redefine a senha em POST /auth/password/reset com token e new_password', async () => {
    const { fetcher, service } = serviceWith(new Response(null, { status: 204 }))

    await expect(service.resetPassword('tok-123', 'NovaSenha123!')).resolves.toBeUndefined()

    expect(fetcher).toHaveBeenCalledWith('/api/auth/password/reset', expect.objectContaining({ method: 'POST' }))
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      token: 'tok-123', new_password: 'NovaSenha123!',
    })
  })

  it.each([400, 422, 429, 503])('propaga o erro %s em vez de simular sucesso', async (status) => {
    const { service } = serviceWith(jsonResponse({ detail: 'falha' }, status))

    await expect(service.resetPassword('tok', 'NovaSenha123!')).rejects.toMatchObject({ status })
    await expect(service.requestReset('pessoa@empresa.com.br')).rejects.toMatchObject({ status })
  })
})

describe('mensagens da recuperação de senha', () => {
  it('trata 400 como link inválido ou expirado', () => {
    expect(isInvalidResetTokenError(new ApiError('x', 400))).toBe(true)
    expect(isInvalidResetTokenError(new ApiError('x', 422))).toBe(false)
    expect(resetPasswordErrorMessage(new ApiError('x', 400))).toMatch(/inválido ou expirou/)
  })

  it('preserva o detalhe do backend nos demais casos', () => {
    expect(resetPasswordErrorMessage(new ApiError('new_password: muito curta', 422))).toBe('new_password: muito curta')
    expect(requestResetErrorMessage(new ApiError('Muitas tentativas.', 429))).toBe('Muitas tentativas.')
  })
})
