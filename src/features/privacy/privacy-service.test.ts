import { describe, expect, it, vi } from 'vitest'
import type { DownloadedFile } from '../../lib/download-file'
import { ApiError } from '../auth/services/auth-errors'
import { HttpPrivacyService, PRIVACY_REASON_MAX } from './privacy-service'

const file: DownloadedFile = {
  blob: new Blob(['{}'], { type: 'application/json' }),
  filename: 'credly-dados-u1.json',
  contentType: 'application/json',
}

function makeService(download = vi.fn().mockResolvedValue(file)) {
  return { service: new HttpPrivacyService({ download } as never), download }
}

describe('HttpPrivacyService', () => {
  it('baixa os dados de quem está logado em /privacy/me/export, autenticado e com tempo de sobra', async () => {
    const { service, download } = makeService()

    expect(await service.exportMyData()).toBe(file)
    expect(download).toHaveBeenCalledWith('/privacy/me/export', { authenticated: true, timeoutMs: 120_000 })
  })

  it('exporta os dados de outra pessoa pelo id, sem motivo quando o campo está vazio', async () => {
    const { service, download } = makeService()

    expect(await service.exportUserData('u-ana')).toBe(file)
    await service.exportUserData('u-ana', '')
    await service.exportUserData('u-ana', '   ')

    expect(download.mock.calls.map((call) => call[0])).toEqual([
      '/privacy/users/u-ana/export',
      '/privacy/users/u-ana/export',
      '/privacy/users/u-ana/export',
    ])
    expect(download.mock.calls[0][1]).toEqual({ authenticated: true, timeoutMs: 120_000 })
  })

  it('apara e codifica o motivo e o id na URL', async () => {
    const { service, download } = makeService()

    await service.exportUserData('id/com espaço', '  protocolo 12/3 & pedido: açúcar?  ')

    expect(download.mock.calls[0][0]).toBe(
      '/privacy/users/id%2Fcom%20espa%C3%A7o/export?motivo=protocolo%2012%2F3%20%26%20pedido%3A%20a%C3%A7%C3%BAcar%3F',
    )
  })

  it('aceita o motivo de 500 caracteres e recusa o de 501 sem chamar a API', async () => {
    const { service, download } = makeService()

    await service.exportUserData('u1', 'a'.repeat(PRIVACY_REASON_MAX))
    expect(download).toHaveBeenCalledTimes(1)

    await expect(service.exportUserData('u1', 'a'.repeat(PRIVACY_REASON_MAX + 1))).rejects.toThrow('O motivo pode ter no máximo 500 caracteres.')
    expect(download).toHaveBeenCalledTimes(1)
    // Espaços nas pontas não contam: o que vai para a API é o texto aparado.
    await service.exportUserData('u1', `  ${'a'.repeat(PRIVACY_REASON_MAX)}  `)
    expect(download).toHaveBeenCalledTimes(2)
  })

  it('repassa o erro da API (404 fora da empresa, 403, 500) sem entregar arquivo', async () => {
    const { service } = makeService(vi.fn().mockRejectedValue(new ApiError('Usuário não encontrado', 404)))

    await expect(service.exportUserData('de-outra-empresa')).rejects.toMatchObject({ message: 'Usuário não encontrado', status: 404 })
    await expect(service.exportMyData()).rejects.toMatchObject({ status: 404 })
  })
})
