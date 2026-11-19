import { beforeEach, describe, expect, it, vi } from 'vitest'

const REFRESH_KEY = 'credly:auth:refresh:v1'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// Recarregar a página: os módulos são carregados de novo e só o localStorage sobrevive.
async function reloadPage() {
  vi.resetModules()
  const { ApiClient } = await import('./api-client')
  const { tokenStore } = await import('./token-store')
  const { InvalidCredentialsError } = await import('./auth-errors')
  return { ApiClient, tokenStore, InvalidCredentialsError }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('restauração da sessão ao recarregar a página', () => {
  it('renova o access token com o refresh persistido antes da primeira chamada autenticada', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const { ApiClient, tokenStore } = await reloadPage()
    expect(tokenStore.hasSession()).toBe(true)
    expect(tokenStore.getAccessToken()).toBeNull()

    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed', token_type: 'bearer', expires_in: 300 }))
      .mockResolvedValueOnce(jsonResponse({ id: 'user-1' }))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).resolves.toEqual({ id: 'user-1' })

    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(fetcher.mock.calls[0][0]).toBe('/api/auth/refresh')
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ refresh_token: 'refresh-1' })
    expect(fetcher.mock.calls[1][0]).toBe('/api/auth/me')
    expect((fetcher.mock.calls[1][1]?.headers as Headers).get('Authorization')).toBe('Bearer renewed')
    expect(tokenStore.getAccessToken()).toBe('renewed')
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
  })

  it('refresh persistido recusado encerra a sessão e apaga o item do storage', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-vencido')
    const { ApiClient, tokenStore, InvalidCredentialsError } = await reloadPage()
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Refresh inválido' }, 401))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).rejects.toBeInstanceOf(InvalidCredentialsError)

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(tokenStore.hasSession()).toBe(false)
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
  })

  it('rede fora ao restaurar a sessão mantém o refresh persistido para tentar de novo', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const { ApiClient, tokenStore } = await reloadPage()
    const fetcher = vi.fn().mockRejectedValue(new TypeError('offline'))
    const client = new ApiClient('/api', fetcher as unknown as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).rejects.toMatchObject({ name: 'ApiUnavailableError' })

    expect(tokenStore.hasSession()).toBe(true)
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
    expect((await reloadPage()).tokenStore.hasSession()).toBe(true)
  })

  it('503 do /auth/refresh ao restaurar a sessão mantém o refresh persistido', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const { ApiClient, tokenStore } = await reloadPage()
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Autenticação indisponível' }, 503))
    const client = new ApiClient('/api', fetcher as unknown as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).rejects.toMatchObject({ status: 503 })

    expect(tokenStore.hasSession()).toBe(true)
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1')
  })

  it('chamadas simultâneas logo após recarregar compartilham um único refresh', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const { ApiClient } = await reloadPage()
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/auth/refresh')) return jsonResponse({ access_token: 'renewed' })
      return jsonResponse({ ok: true })
    })
    const client = new ApiClient('/api', fetcher as unknown as typeof fetch)

    await Promise.all([
      client.request('/trips', { authenticated: true }),
      client.request('/categories', { authenticated: true }),
    ])

    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/auth/refresh'))).toHaveLength(1)
  })

  it('restaura a sessão de uma aba sem "Manter-me conectado" a partir do sessionStorage', async () => {
    sessionStorage.setItem(REFRESH_KEY, 'refresh-aba')
    const { ApiClient, tokenStore } = await reloadPage()
    expect(tokenStore.hasSession()).toBe(true)
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed' }))
      .mockResolvedValueOnce(jsonResponse({ id: 'user-1' }))

    await new ApiClient('/api', fetcher as typeof fetch).request('/auth/me', { authenticated: true })

    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ refresh_token: 'refresh-aba' })
  })

  it('requisição sem autenticação não dispara refresh', async () => {
    localStorage.setItem(REFRESH_KEY, 'refresh-1')
    const { ApiClient } = await reloadPage()
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))

    await new ApiClient('/api', fetcher as typeof fetch).request('/health')

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('/api/health')
  })
})
