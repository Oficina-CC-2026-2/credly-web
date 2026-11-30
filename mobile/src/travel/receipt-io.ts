import { File } from 'expo-file-system'
import * as FileSystem from 'expo-file-system/legacy'

// Operações de arquivo da nota no Android/iOS. A variante `receipt-io.web.ts`
// cobre o navegador, onde expo-file-system não existe.

export async function receiptFileSize(uri: string): Promise<number> {
  return new File(uri).size
}

/** Envia o arquivo com PUT na URL pré-assinada e devolve o status HTTP. */
export async function putReceiptFile(
  url: string,
  uri: string,
  headers: Record<string, string>,
  onProgress: (fraction: number) => void,
): Promise<number> {
  const task = FileSystem.createUploadTask(url, uri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers,
  }, ({ totalBytesSent, totalBytesExpectedToSend }) => {
    if (totalBytesExpectedToSend > 0) {
      onProgress(Math.min(1, totalBytesSent / totalBytesExpectedToSend))
    }
  })
  const result = await task.uploadAsync()
  return result?.status ?? 0
}
