import * as FileSystem from 'expo-file-system/legacy'
import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import type { PreparedReceipt } from './receipt-media'
import type { components } from '../api/generated'
import { MAX_RECEIPT_BYTES } from './receipt-media'

type UploadTicket = components['schemas']['ReceiptUploadResponse']

export interface ReceiptUploader {
  upload(receipt: PreparedReceipt, onProgress: (fraction: number) => void): Promise<string>
}

export class HttpReceiptUploader implements ReceiptUploader {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async upload(receipt: PreparedReceipt, onProgress: (fraction: number) => void) {
    if (receipt.contentType !== 'image/jpeg' || !receipt.uri || !Number.isInteger(receipt.sizeBytes) || receipt.sizeBytes <= 0 || receipt.sizeBytes > MAX_RECEIPT_BYTES) {
      throw new Error('Nota inválida. Selecione uma imagem de até 10 MB.')
    }
    onProgress(0)
    // Um ticket novo em cada tentativa: a URL anterior pode ter expirado.
    const ticket = await this.api.request<UploadTicket>('/uploads/receipts', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ content_type: receipt.contentType, size_bytes: receipt.sizeBytes } satisfies components['schemas']['ReceiptUploadRequest']),
    })
    if (!ticket || !/^https?:\/\//.test(ticket.upload_url) || !ticket.object_key || !ticket.required_headers) {
      throw new Error('A API não retornou os dados necessários para enviar a nota.')
    }
    let result: FileSystem.FileSystemUploadResult | null | undefined
    try {
      const task = FileSystem.createUploadTask(ticket.upload_url, receipt.uri, {
        httpMethod: 'PUT',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: ticket.required_headers,
      }, ({ totalBytesSent, totalBytesExpectedToSend }) => {
        if (totalBytesExpectedToSend > 0) onProgress(Math.max(0, Math.min(1, totalBytesSent / totalBytesExpectedToSend)))
      })
      let timeout: ReturnType<typeof setTimeout> | undefined
      try {
        result = await Promise.race([
          task.uploadAsync(),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => {
              void task.cancelAsync().catch(() => undefined)
              reject(new Error('Tempo de envio excedido'))
            }, 60_000)
          }),
        ])
      } finally {
        if (timeout) clearTimeout(timeout)
      }
    } catch {
      // Erros nativos podem conter URL pré-assinada, inclusive durante createUploadTask.
      throw new Error('Não foi possível enviar a nota. Confira a conexão e tente novamente.')
    }
    if (!result || result.status < 200 || result.status >= 300) {
      throw new Error('Não foi possível enviar a nota. Confira a conexão e tente novamente.')
    }
    onProgress(1)
    return ticket.object_key
  }
}

export const receiptUploader = new HttpReceiptUploader()
