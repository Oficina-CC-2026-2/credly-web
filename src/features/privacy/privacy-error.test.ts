import { describe, expect, it } from 'vitest'
import { ApiError, ApiUnavailableError } from '../auth/services/auth-errors'
import { privacyExportError } from './privacy-error'

describe('privacyExportError', () => {
  it('explica o 403 dos próprios dados: conta sem empresa', () => {
    expect(privacyExportError(new ApiError('Forbidden', 403), 'self')).toMatch(/não está vinculada a uma empresa/)
  })

  it('mantém o texto da API no 403 e no 404 da exportação de outra pessoa', () => {
    expect(privacyExportError(new ApiError('Apenas admin do tenant', 403), 'user')).toBe('Apenas admin do tenant')
    expect(privacyExportError(new ApiError('Usuário não encontrado', 404), 'user')).toBe('Usuário não encontrado')
  })

  it('diz que nada foi baixado quando o servidor falha (500, 503) ou não responde', () => {
    expect(privacyExportError(new ApiError('Erro interno', 500), 'self')).toBe('Erro interno. Nada foi baixado. Tente novamente em instantes.')
    expect(privacyExportError(new ApiError('Indisponível agora.', 503), 'user')).toBe('Indisponível agora. Nada foi baixado. Tente novamente em instantes.')
    expect(privacyExportError(new ApiUnavailableError(), 'self')).toContain('Nada foi baixado.')
  })

  it('usa a mensagem genérica para erro desconhecido, sem "Nada foi baixado"', () => {
    expect(privacyExportError(new Error('boom'), 'self')).toBe('Não foi possível concluir a solicitação. Tente novamente.')
  })
})
