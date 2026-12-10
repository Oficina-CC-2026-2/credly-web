import { ApiClient } from '../auth/services/api-client'
import type { DownloadedFile } from '../../lib/download-file'

// Motivo/protocolo do pedido do titular, gravado na auditoria de privacidade (limite da API).
export const PRIVACY_REASON_MAX = 500

export interface PrivacyService {
  // GET /privacy/me/export: os dados de quem está logado (admin, financeiro, colaborador).
  // super_admin e conta sem empresa recebem 403.
  exportMyData(): Promise<DownloadedFile>
  // GET /privacy/users/{id}/export: só admin do tenant, a pedido do titular. 404 se a pessoa não
  // é da empresa. `motivo` é opcional (até PRIVACY_REASON_MAX) e fica na auditoria.
  exportUserData(userId: string, motivo?: string): Promise<DownloadedFile>
}

type PrivacyApi = Pick<ApiClient, 'download'>

// O arquivo traz até 10 mil notificações e a API grava a auditoria antes de responder:
// o padrão de 10 s do ApiClient é curto demais.
const EXPORT_TIMEOUT_MS = 120_000

// Sem fallback de demonstração: 403, 404 e 500 (a auditoria falhou e nenhum dado saiu) chegam à
// tela com o `detail` da API.
export class HttpPrivacyService implements PrivacyService {
  constructor(private readonly api: PrivacyApi = new ApiClient()) {}

  async exportMyData() {
    return this.api.download('/privacy/me/export', { authenticated: true, timeoutMs: EXPORT_TIMEOUT_MS })
  }

  async exportUserData(userId: string, motivo = '') {
    const reason = motivo.trim()
    if (reason.length > PRIVACY_REASON_MAX) {
      throw new Error(`O motivo pode ter no máximo ${PRIVACY_REASON_MAX} caracteres.`)
    }
    const query = reason ? `?motivo=${encodeURIComponent(reason)}` : ''
    return this.api.download(`/privacy/users/${encodeURIComponent(userId)}/export${query}`, {
      authenticated: true,
      timeoutMs: EXPORT_TIMEOUT_MS,
    })
  }
}

export const privacyService: PrivacyService = new HttpPrivacyService()
