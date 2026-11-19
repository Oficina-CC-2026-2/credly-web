import { ApiClient } from '../../auth/services/api-client'
import {
  BATCH_APPROVAL_LIMIT,
  batchResultFromDto,
  queuePageFromDto,
  type BatchApprovalDto,
  type BatchApprovalResult,
  type PendingTripListDto,
  type QueuePage,
  type QueueQuery,
} from './types'

export interface ApprovalQueueService {
  listQueue(query?: QueueQuery): Promise<QueuePage>
  approveBatch(tripIds: readonly string[]): Promise<BatchApprovalResult>
}

type QueueApi = Pick<ApiClient, 'request'>

// Sem fallback de demonstração: 403 (não é gestor) e 503 (trilha de auditoria fora do ar,
// nada foi aprovado) chegam à tela com o `detail` do backend.
export class HttpApprovalQueueService implements ApprovalQueueService {
  constructor(private readonly api: QueueApi = new ApiClient()) {}

  async listQueue({ compliantOnly = false, page = 1, pageSize = 20 }: QueueQuery = {}) {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
    if (compliantOnly) params.set('compliant_only', 'true')
    return queuePageFromDto(
      await this.api.request<PendingTripListDto>(`/approvals/trips?${params}`, { authenticated: true }),
    )
  }

  async approveBatch(tripIds: readonly string[]) {
    const ids = [...new Set(tripIds)]
    if (ids.length === 0) throw new Error('Selecione ao menos uma viagem.')
    if (ids.length > BATCH_APPROVAL_LIMIT) {
      throw new Error(`Selecione no máximo ${BATCH_APPROVAL_LIMIT} viagens por vez.`)
    }
    return batchResultFromDto(
      await this.api.request<BatchApprovalDto>('/approvals/trips/approve', {
        method: 'POST',
        authenticated: true,
        timeoutMs: 60_000,
        body: JSON.stringify({ trip_ids: ids }),
      }),
    )
  }
}

export const approvalQueueService: ApprovalQueueService = new HttpApprovalQueueService()
