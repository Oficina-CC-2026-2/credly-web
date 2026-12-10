import { filenameFromDisposition, type DownloadedFile } from '../../../lib/download-file'
import { formatWait } from '../../../lib/wait'
import { ApiError, ApiUnavailableError, InvalidCredentialsError, isRefreshRejection, SessionExpiredError } from './auth-errors'
import { tokenStore } from './token-store'

type RequestOptions = RequestInit & {
  authenticated?: boolean
  retryAfterRefresh?: boolean
  timeoutMs?: number
  // 'file': devolve o corpo como Blob (CSV, JSON para baixar) em vez de interpretá-lo como JSON.
  responseType?: 'json' | 'file'
}

type ErrorBody = { detail?: string | Array<{ msg?: string; loc?: Array<string | number> }>; code?: unknown }
type RefreshResponse = { access_token: string }

// Rotas do painel: o refresh token vive num cookie httpOnly (path restrito a REFRESH_PATH) que só o
// navegador envia. O servidor exige o token CSRF da sessão no cabeçalho X-CSRF-Token.
export const BROWSER_REFRESH_PATH = '/auth/browser/refresh'
const CSRF_HEADER = 'X-CSRF-Token'
const REFRESH_LOCK = 'credly:auth:refresh'

let refreshInFlight: Promise<void> | null = null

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

// Há sessão real que a API pode renovar pelo cookie; a de demonstração não existe no servidor.
function canRefresh() {
  return tokenStore.hasSession() && tokenStore.getDemoUser() === null
}

// Cada refresh token vale uma vez. Abas do mesmo navegador dividem o cookie, então duas renovações
// simultâneas (uma por aba) trocariam o mesmo token e o servidor trataria a segunda como reuso,
// derrubando a sessão. O Web Locks API as enfileira; sem ele (ou em teste) segue direto.
async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks
  // `locks.request` devolve o retorno do callback; como o callback é assíncrono, é preciso aguardá-lo.
  return locks ? await locks.request(REFRESH_LOCK, task) : task()
}

function apiMessage(status: number, body: ErrorBody, retryAfter?: number): string {
  const detail = detailText(body.detail)
  if (status === 429) {
    return retryAfter
      ? `Muitas tentativas. Aguarde ${formatWait(retryAfter)} e tente novamente.`
      : 'Muitas tentativas. Aguarde um pouco e tente novamente.'
  }
  if (detail) return detail
  if (status === 403) return 'Você não tem permissão para realizar esta ação.'
  if (status === 422) return 'Confira os dados informados e tente novamente.'
  if (status === 503) return 'O serviço está temporariamente indisponível. Tente novamente em instantes.'
  return 'Não foi possível concluir a solicitação.'
}

export class ApiClient {
  constructor(
    private readonly baseUrl = import.meta.env.VITE_API_BASE_URL || '/api',
    private readonly fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
    private readonly timeoutMs = 10_000,
  ) {}

  private async parseError(response: Response): Promise<never> {
    let body: ErrorBody = {}
    try { body = await response.json() as ErrorBody } catch { /* resposta sem JSON */ }
    if (response.status === 401) throw new InvalidCredentialsError()
    const retryAfter = Number(response.headers.get('Retry-After')) || undefined
    // Código estável do erro de negócio: no corpo (`code`) e no cabeçalho `X-Error-Code`.
    const code = (typeof body.code === 'string' && body.code) || response.headers.get('X-Error-Code') || undefined
    throw new ApiError(apiMessage(response.status, body, retryAfter), response.status, retryAfter, code)
  }

  private async rawRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { authenticated, retryAfterRefresh, timeoutMs, responseType, ...requestInit } = options
    const headers = new Headers(options.headers)
    let requestAccessToken: string | null = null
    // FormData (upload de CSV) define o Content-Type com o boundary; só o JSON recebe o cabeçalho manual.
    if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json')
    }
    if (authenticated) {
      // Após recarregar a página só o cookie de refresh sobrevive: renova antes de chamar.
      if (!tokenStore.getAccessToken() && retryAfterRefresh !== false && canRefresh()) {
        await this.refreshAccessToken()
      }
      requestAccessToken = tokenStore.getAccessToken()
      if (requestAccessToken) headers.set('Authorization', `Bearer ${requestAccessToken}`)
    }

    const controller = new AbortController()
    const abortFromCaller = () => controller.abort(options.signal?.reason)
    options.signal?.addEventListener('abort', abortFromCaller, { once: true })
    const timeout = globalThis.setTimeout(() => controller.abort('timeout'), timeoutMs ?? this.timeoutMs)
    let response: Response
    try {
      response = await this.fetcher(`${this.baseUrl}${path}`, {
        ...requestInit,
        headers,
        signal: controller.signal,
      })
    } catch {
      throw new ApiUnavailableError()
    } finally {
      globalThis.clearTimeout(timeout)
      options.signal?.removeEventListener('abort', abortFromCaller)
    }

    if (
      response.status === 401 &&
      authenticated &&
      retryAfterRefresh !== false &&
      canRefresh()
    ) {
      const latestAccessToken = tokenStore.getAccessToken()
      if (requestAccessToken && latestAccessToken && latestAccessToken !== requestAccessToken) {
        return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
      }
      await this.refreshAccessToken()
      return this.rawRequest<T>(path, { ...options, retryAfterRefresh: false })
    }

    // 401 numa chamada autenticada que não pode (mais) ser renovada: o servidor recusou a
    // sessão mesmo com o token novo (usuário desativado, sessão revogada, tenant suspenso).
    // Não é "E-mail ou senha inválidos": encerra a sessão local, o que leva ao login do perfil.
    if (response.status === 401 && authenticated) {
      tokenStore.clear('expired')
      throw new SessionExpiredError()
    }

    if (!response.ok) return this.parseError(response)
    if (responseType === 'file') {
      try {
        const blob = await response.blob()
        return {
          blob,
          filename: filenameFromDisposition(response.headers.get('Content-Disposition')),
          contentType: response.headers.get('Content-Type') ?? blob.type,
        } as T
      } catch {
        throw new ApiError('Não foi possível receber o arquivo. Tente novamente.', 502)
      }
    }
    if (response.status === 204) return undefined as T
    try {
      const text = await response.text()
      // 202/200 sem corpo (ex.: POST /auth/password/forgot) é sucesso sem conteúdo.
      if (!text.trim()) return undefined as T
      return JSON.parse(text) as T
    } catch {
      throw new ApiError('A API retornou uma resposta inesperada.', 502)
    }
  }

  private async refreshAccessToken(): Promise<void> {
    if (refreshInFlight) return refreshInFlight
    if (!tokenStore.hasSession()) throw new SessionExpiredError()

    refreshInFlight = withRefreshLock(async () => {
      try {
        // O corpo é vazio: o refresh token segue no cookie. O token CSRF é lido só agora, já
        // dentro da fila entre abas.
        const csrfToken = tokenStore.getCsrfToken()
        const response = await this.rawRequest<RefreshResponse>(BROWSER_REFRESH_PATH, {
          method: 'POST',
          headers: csrfToken ? { [CSRF_HEADER]: csrfToken } : undefined,
          retryAfterRefresh: false,
        })
        tokenStore.setAccessToken(response.access_token)
      } catch (error) {
        // Rede fora, timeout ou 5xx não invalidam o cookie de refresh (7 dias): só o apaga
        // quando o servidor o recusa de forma definitiva.
        if (isRefreshRejection(error)) {
          tokenStore.clear('expired')
          throw new SessionExpiredError()
        }
        throw error
      } finally {
        refreshInFlight = null
      }
    })

    return refreshInFlight
  }

  request<T>(path: string, options: RequestOptions = {}) {
    return this.rawRequest<T>(path, options)
  }

  // Baixa um arquivo (exportações). Mesma autenticação e renovação de sessão de `request`.
  download(path: string, options: Omit<RequestOptions, 'responseType'> = {}) {
    return this.rawRequest<DownloadedFile>(path, { ...options, responseType: 'file' })
  }
}
