import * as FileSystem from 'expo-file-system/legacy'
import { MobileApiClient, mobileApiClient } from '../auth/api-client'
import type { PreparedReceipt } from './receipt-media'

type UploadTicket = {
  upload_url: string
  object_key: string
  expires_in: number
  required_headers: Record<string, string>
}

export interface ReceiptUploader {
  upload(receipt: PreparedReceipt, onProgress: (fraction: number) => void): Promise<string>
  read(objectKey: string): Promise<string>
}

export class HttpReceiptUploader implements ReceiptUploader {
  constructor(private readonly api: MobileApiClient = mobileApiClient) {}

  async read(objectKey: string): Promise<string> {
    const ticket = await this.api.request<{ read_url: string }>('/uploads/receipts/read', {
      method: 'POST', authenticated: true, body: JSON.stringify({ object_key: objectKey }),
    })
    if (!ticket.read_url || !/^https?:\/\//.test(ticket.read_url)) {
      throw new Error('Não foi possível abrir o comprovante. Tente novamente.')
    }
    return ticket.read_url
  }

  async upload(receipt: PreparedReceipt, onProgress: (fraction: number) => void) {
    // Um ticket novo em cada tentativa: a URL anterior pode ter expirado.
    const ticket = await this.api.request<UploadTicket>('/uploads/receipts', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({ content_type: receipt.contentType, size_bytes: receipt.sizeBytes }),
    })
    if (!ticket.upload_url || !ticket.object_key || !ticket.required_headers) {
      throw new Error('A API não retornou os dados necessários para enviar a nota.')
    }
    const task = FileSystem.createUploadTask(ticket.upload_url, receipt.uri, {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: ticket.required_headers,
    }, ({ totalBytesSent, totalBytesExpectedToSend }) => {
      if (totalBytesExpectedToSend > 0) {
        onProgress(Math.min(1, totalBytesSent / totalBytesExpectedToSend))
      }
    })
    let result: Awaited<ReturnType<typeof task.uploadAsync>>
    try {
      result = await task.uploadAsync()
    } catch {
      // Erros nativos podem conter a URL pré-assinada; nunca a exibimos nem registramos.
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
