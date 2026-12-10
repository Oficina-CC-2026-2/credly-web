import { beforeEach, describe, expect, it, vi } from 'vitest'

const CSRF_COOKIE = 'credly_csrf'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// Faz o papel do servidor: o cookie legível que acompanha o refresh httpOnly.
function setCsrfCookie(value: string | null) {
  document.cookie = value === null
    ? `${CSRF_COOKIE}=; Max-Age=0; Path=/`
    : `${CSRF_COOKIE}=${encodeURIComponent(value)}; Path=/`
}

// Recarregar a página: os módulos são carregados de novo e só os cookies sobrevivem.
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
  setCsrfCookie(null)
})

describe('restauração da sessão ao recarregar a página', () => {
  it('renova o access token pelo cookie de refresh antes da primeira chamada autenticada', async () => {
    setCsrfCookie('csrf-1')
    const { ApiClient, tokenStore } = await reloadPage()
    expect(tokenStore.hasSession()).toBe(true)
    expect(tokenStore.getAccessToken()).toBeNull()

    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed', token_type: 'bearer', expires_in: 300 }))
      .mockResolvedValueOnce(jsonResponse({ id: 'user-1' }))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).resolves.toEqual({ id: 'user-1' })

    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(fetcher.mock.calls[0][0]).toBe('/api/auth/browser/refresh')
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST')
    // O refresh token não passa pelo JavaScript: nem no corpo, nem em cabeçalho próprio.
    expect(fetcher.mock.calls[0][1]?.body).toBeUndefined()
    expect((fetcher.mock.calls[0][1]?.headers as Headers).get('X-CSRF-Token')).toBe('csrf-1')
    expect((fetcher.mock.calls[0][1]?.headers as Headers).has('Authorization')).toBe(false)
    expect(fetcher.mock.calls[1][0]).toBe('/api/auth/me')
    expect((fetcher.mock.calls[1][1]?.headers as Headers).get('Authorization')).toBe('Bearer renewed')
    expect(tokenStore.getAccessToken()).toBe('renewed')
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })

  it('cookie de refresh recusado encerra a sessão local', async () => {
    setCsrfCookie('csrf-1')
    const { ApiClient, tokenStore, InvalidCredentialsError } = await reloadPage()
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Refresh inválido' }, 401))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).rejects.toBeInstanceOf(InvalidCredentialsError)

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(tokenStore.hasSession()).toBe(false)
  })

  it('o servidor recusa o refresh por CSRF (403): sessão local encerrada, sem novo refresh', async () => {
    setCsrfCookie('csrf-adulterado')
    const { ApiClient, tokenStore } = await reloadPage()
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Verificação CSRF falhou' }, 403))
    const client = new ApiClient('/api', fetcher as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).rejects.toMatchObject({ name: 'SessionExpiredError' })

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(tokenStore.hasSession()).toBe(false)
  })

  it('rede fora ao restaurar a sessão mantém o indício de sessão para tentar de novo', async () => {
    setCsrfCookie('csrf-1')
    const { ApiClient, tokenStore } = await reloadPage()
    const fetcher = vi.fn().mockRejectedValue(new TypeError('offline'))
    const client = new ApiClient('/api', fetcher as unknown as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).rejects.toMatchObject({ name: 'ApiUnavailableError' })

    expect(tokenStore.hasSession()).toBe(true)
    expect((await reloadPage()).tokenStore.hasSession()).toBe(true)
  })

  it('503 do refresh ao restaurar a sessão mantém a sessão', async () => {
    setCsrfCookie('csrf-1')
    const { ApiClient, tokenStore } = await reloadPage()
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Autenticação indisponível' }, 503))
    const client = new ApiClient('/api', fetcher as unknown as typeof fetch)

    await expect(client.request('/auth/me', { authenticated: true })).rejects.toMatchObject({ status: 503 })

    expect(tokenStore.hasSession()).toBe(true)
  })

  it('chamadas simultâneas logo após recarregar compartilham um único refresh', async () => {
    setCsrfCookie('csrf-1')
    const { ApiClient } = await reloadPage()
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/auth/browser/refresh')) return jsonResponse({ access_token: 'renewed' })
      return jsonResponse({ ok: true })
    })
    const client = new ApiClient('/api', fetcher as unknown as typeof fetch)

    await Promise.all([
      client.request('/trips', { authenticated: true }),
      client.request('/categories', { authenticated: true }),
    ])

    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/auth/browser/refresh'))).toHaveLength(1)
  })

  it('enfileira o refresh no Web Locks quando o navegador o oferece (várias abas, um cookie)', async () => {
    setCsrfCookie('csrf-1')
    const held: string[] = []
    const request = vi.fn(async (name: string, task: () => Promise<unknown>) => {
      held.push(name)
      return task()
    })
    vi.stubGlobal('navigator', { ...globalThis.navigator, locks: { request } })
    try {
      const { ApiClient } = await reloadPage()
      const fetcher = vi.fn()
        .mockResolvedValueOnce(jsonResponse({ access_token: 'renewed' }))
        .mockResolvedValueOnce(jsonResponse({ ok: true }))

      await new ApiClient('/api', fetcher as unknown as typeof fetch).request('/trips', { authenticated: true })

      expect(held).toEqual(['credly:auth:refresh'])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('sem cookie de sessão não tenta renovar: a chamada autenticada falha como sessão expirada', async () => {
    const { ApiClient, tokenStore } = await reloadPage()
    expect(tokenStore.hasSession()).toBe(false)
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Não autenticado' }, 401))

    await expect(
      new ApiClient('/api', fetcher as unknown as typeof fetch).request('/trips', { authenticated: true }),
    ).rejects.toMatchObject({ name: 'SessionExpiredError' })

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('/api/trips')
  })

  it('requisição sem autenticação não dispara refresh', async () => {
    setCsrfCookie('csrf-1')
    const { ApiClient } = await reloadPage()
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))

    await new ApiClient('/api', fetcher as typeof fetch).request('/health')

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('/api/health')
  })
})
