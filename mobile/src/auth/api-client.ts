import type { ApiAccessTokenResponse, ApiErrorBody, ApiRefreshRequest } from '../api/contract'
import { ApiError, ApiUnavailableError, InvalidCredentialsError, isRefreshRejection, SessionExpiredError } from './errors'
import { secureTokenStore } from './secure-token-store'
import type { SessionTokens, TokenStorage } from './types'

type RequestOptions = RequestInit & {
  authenticated?: boolean
  retryAfterRefresh?: boolean
  timeoutMs?: number
}

type ErrorBody = ApiErrorBody

/**
 * Fora do desenvolvimento (`__DEV__` falso) só HTTPS é aceito, e a URL precisa vir do build:
 * o padrão `http://10.0.2.2:8000` existe apenas para o emulador Android em desenvolvimento.
 */
export function validateApiBaseUrl(value: string | undefined, development = __DEV__) {
  const candidate = value?.trim() || (development ? 'http://10.0.2.2:8000' : '')
  if (!candidate) throw new Error('EXPO_PUBLIC_API_BASE_URL é obrigatória em builds de release.')
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new Error('EXPO_PUBLIC_API_BASE_URL deve ser uma URL válida.')
  }
  if (!development && parsed.protocol !== 'https:') {
    throw new Error('Builds de release exigem EXPO_PUBLIC_API_BASE_URL com HTTPS.')
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL deve usar HTTP ou HTTPS.')
  }
  return candidate.replace(/\/+$/, '')
}

// `detail` é texto simples na maioria dos erros e uma lista `{loc, msg}` no 422.
function detailText(detail: ErrorBody['detail']): string | null {
  if (typeof detail === 'string') return detail.trim() || null
  if (!Array.isArray(detail)) return null
  const parts = detail.flatMap((item) => {
    if (!item?.msg) return []
    const field = (item.loc ?? []).filter((part) => part !== 'body' && part !== 'query').join('.')
    return [field ? `${field}: ${item.msg}` : item.msg]
  })
  return parts.length ? parts.join('; ') : null
}

function errorMessage(status: number, body: ErrorBody) {
  const detail = detailText(body.detail)
  if (status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  if (detail) return detail
  if (status === 422) return 'Confira os dados informados e tente novamente.'
  if (status === 503) return 'O serviço está temporariamente indisponível. Tente novamente em instantes.'
  return 'Não foi possível concluir a solicitação.'
}

export class MobileApiClient {
  private refreshInFlight: Promise<void> | null = null
  private resolvedBaseUrl: string | null = null

  constructor(
    private readonly configuredBaseUrl: string | undefined = process.env.EXPO_PUBLIC_API_BASE_URL,
    private readonly storage: TokenStorage = secureTokenStore,
    // Wrapper, not `fetch` itself: on the web, calling it as `this.fetcher()` throws
    // "Illegal invocation" because fetch must be invoked on the global object.
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly timeoutMs = 10_000,
    private readonly development: boolean = __DEV__,
  ) {}

  // Validada no primeiro uso, não no import: um build de release mal configurado mostra
  // o erro na tela de login em vez de fechar o app na abertura.
  private get baseUrl() {
    this.resolvedBaseUrl ??= validateApiBaseUrl(this.configuredBaseUrl, this.development)
    return this.resolvedBaseUrl
  }

  private async parseError(response: Response): Promise<never> {
    let body: ErrorBody = {}
    try {
      body = await response.json() as ErrorBody
    } catch {
      // Responses without JSON receive a safe generic message.
    }
    if (response.status === 401) throw new InvalidCredentialsError()
    throw new ApiError(errorMessage(response.status, body), response.status)
  }

  private async rawRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { authenticated, retryAfterRefresh, timeoutMs, ...requestInit } = options
    const headers = new Headers(options.headers)
    let requestAccessToken: string | null = null
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    if (authenticated) {
      requestAccessToken = await this.storage.getAccessToken()
      if (requestAccessToken) headers.set('Authorization', `Bearer ${requestAccessToken}`)
    }

    // Fora do `try`: endereço inválido é erro de configuração, não "sem conexão".
    const url = `${this.baseUrl}${path}`
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs ?? this.timeoutMs)
    let response: Response
    try {
      response = await this.fetcher(url, {
        ...requestInit,
        headers,
        signal: controller.signal,
      })
    } catch {
      throw new ApiUnavailableError()
    } finally {
      clearTimeout(timeout)
    }

    if (
      response.status === 401 &&
      authenticated &&
      retryAfterRefresh !== false &&
      await this.storage.getRefreshToken()
    ) {
      const latestAccessToken = await this.storage.getAccessToken()
      if (requestAccessToken && latestAccessToken && latestAccessToken !== requestAccessToken) {
        return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
      }
      await this.refreshAccessToken(requestAccessToken)
      return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
    }

    if (response.status === 401 && authenticated && retryAfterRefresh === false) {
      await this.storage.clear()
      throw new SessionExpiredError()
    }

    if (!response.ok) return this.parseError(response)
    if (response.status === 204) return undefined as T
    try {
      return await response.json() as T
    } catch {
      throw new ApiError('A API retornou uma resposta inesperada.', 502)
    }
  }

  /**
   * O servidor rotaciona o refresh token: cada chamada devolve um par novo e reapresentar um
   * refresh já trocado derruba a sessão inteira. Por isso toda renovação passa por aqui, uma de
   * cada vez: 401s simultâneos (telas e fila offline compartilham este cliente) esperam a mesma
   * promessa em vez de disparar vários refreshes com o mesmo token.
   *
   * `staleAccessToken` é o access que acabou de levar 401. Se, ao chegar a vez desta renovação,
   * o access já for outro, alguém renovou no intervalo e o par atual vale: renovar de novo
   * gastaria um refresh à toa.
   */
  private async refreshAccessToken(staleAccessToken: string | null = null) {
    if (this.refreshInFlight) return this.refreshInFlight

    const operation = (async () => {
      const refreshToken = await this.storage.getRefreshToken()
      if (!refreshToken) throw new InvalidCredentialsError()
      const currentAccessToken = await this.storage.getAccessToken()
      if (staleAccessToken && currentAccessToken && currentAccessToken !== staleAccessToken) return

      try {
        const refreshBody: ApiRefreshRequest = { refresh_token: refreshToken }
        const response = await this.rawRequest<ApiAccessTokenResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify(refreshBody),
          retryAfterRefresh: false,
        })
        if (!response?.access_token) throw new ApiError('A API retornou uma resposta inesperada.', 502)
        // Par gravado junto: access novo com refresh antigo deixaria o app, na renovação
        // seguinte, apresentando um refresh já trocado (sessão derrubada pelo servidor).
        // `refresh_token` é obrigatório no contrato; o `||` só protege contra um servidor antigo
        // sem rotação, que o contrato novo não descreve: nele o refresh atual continua valendo.
        await this.storeRotatedTokens({
          accessToken: response.access_token,
          refreshToken: response.refresh_token || refreshToken,
        })
      } catch (error) {
        // Rede fora, timeout ou 5xx não invalidam o refresh token: sem conexão o app não
        // pode perder a sessão. Só a recusa definitiva do servidor apaga os tokens.
        if (isRefreshRejection(error)) await this.storage.clear()
        throw error
      }
    })()

    // Register the operation before the asynchronous secure-storage read so
    // simultaneous 401 responses share one refresh request.
    this.refreshInFlight = operation

    try {
      await operation
    } finally {
      if (this.refreshInFlight === operation) this.refreshInFlight = null
    }
  }

  private async storeRotatedTokens(tokens: SessionTokens) {
    try {
      await this.storage.rotate(tokens)
    } catch {
      // O par novo já está na memória do storage e o antigo morreu no servidor: derrubar a
      // requisição (e itens da fila offline) por uma falha do keystore só pioraria. A sessão
      // segue até o app fechar; na próxima abertura o login será pedido de novo.
    }
  }

  request<T>(path: string, options: RequestOptions = {}) {
    return this.rawRequest<T>(path, options)
  }
}

// Uma única instância coordena o refresh de requisições simultâneas do app.
export const mobileApiClient = new MobileApiClient()
