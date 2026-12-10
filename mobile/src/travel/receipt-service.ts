import type {
  ApiReceiptConfirmRequest, ApiReceiptConfirmResponse, ApiReceiptReadRequest, ApiReceiptReadTicket,
  ApiReceiptUploadRequest, ApiReceiptUploadTicket,
} from '../api/contract'
import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import { ApiError, ApiUnavailableError, InvalidReceiptError, isApiError } from '../auth/errors'
import { putReceiptFile } from './receipt-io'
import type { PreparedReceipt } from './receipt-media'

export interface ReceiptUploader {
  upload(receipt: PreparedReceipt, onProgress: (fraction: number) => void): Promise<string>
  read(objectKey: string): Promise<string>
}

export class HttpReceiptUploader implements ReceiptUploader {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async read(objectKey: string): Promise<string> {
    const body: ApiReceiptReadRequest = { object_key: objectKey }
    const ticket = await this.api.request<ApiReceiptReadTicket>('/uploads/receipts/read', {
      method: 'POST', authenticated: true, body: JSON.stringify(body),
    })
    if (!ticket.read_url || !/^https?:\/\//.test(ticket.read_url)) {
      throw new Error('Não foi possível abrir o comprovante. Tente novamente.')
    }
    return ticket.read_url
  }

  async upload(receipt: PreparedReceipt, onProgress: (fraction: number) => void) {
    // Um ticket novo em cada tentativa: a URL anterior pode ter expirado.
    // O backend assina `content-length` e `content-type`: os valores precisam ser os do arquivo enviado.
    const body: ApiReceiptUploadRequest = { content_type: receipt.contentType, size_bytes: receipt.sizeBytes }
    const ticket = await this.api.request<ApiReceiptUploadTicket>('/uploads/receipts', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify(body),
    })
    if (!ticket.upload_url || !ticket.object_key || !ticket.required_headers) {
      throw new Error('A API não retornou os dados necessários para enviar a nota.')
    }
    let status: number
    try {
      status = await putReceiptFile(ticket.upload_url, receipt.uri, ticket.required_headers, onProgress)
    } catch {
      // Erros nativos podem conter a URL pré-assinada; nunca a exibimos nem registramos.
      throw new ApiUnavailableError('Não foi possível enviar a nota. Confira a conexão e tente novamente.')
    }
    if (status < 200 || status >= 300) {
      throw new ApiUnavailableError('Não foi possível enviar a nota. Confira a conexão e tente novamente.')
    }
    await this.confirm(ticket.object_key)
    onProgress(1)
    return ticket.object_key
  }

  /**
   * A URL pré-assinada só garante tipo e tamanho declarados. A confirmação faz o servidor ler o
   * arquivo e conferir o conteúdo; se não bater, ele o apaga e responde 422. Só depois disso a
   * chave pode ser usada na despesa.
   */
  private async confirm(objectKey: string) {
    const body: ApiReceiptConfirmRequest = { object_key: objectKey }
    try {
      await this.api.request<ApiReceiptConfirmResponse>('/uploads/receipts/confirm', {
        method: 'POST', authenticated: true, body: JSON.stringify(body),
      })
    } catch (error) {
      if (isApiError(error) && error.status === 422) throw new InvalidReceiptError(error.message)
      // O objeto não está no armazenamento depois de um PUT 2xx: o envio não valeu. Não é falha
      // de rede (a fila não deve reenviar a foto a cada minuto), mas a pessoa pode tentar de novo.
      if (isApiError(error) && error.status === 404) {
        throw new ApiError('Não foi possível confirmar o envio da nota. Tente enviar novamente.', 404)
      }
      throw error
    }
  }
}

export const receiptUploader = new HttpReceiptUploader()
