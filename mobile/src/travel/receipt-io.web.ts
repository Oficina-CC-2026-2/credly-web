// Variante de `receipt-io.ts` para o navegador (`expo start --web`). Aqui a foto
// chega como blob:/data: URI e o envio usa XMLHttpRequest para ter progresso.

// O navegador recusa definir estes cabeçalhos; ele mesmo envia os valores do blob.
const FORBIDDEN_HEADERS = new Set(['content-length', 'host', 'connection'])

async function readBlob(uri: string): Promise<Blob> {
  const response = await fetch(uri)
  return response.blob()
}

export async function receiptFileSize(uri: string): Promise<number> {
  return (await readBlob(uri)).size
}

/** Envia o arquivo com PUT na URL pré-assinada e devolve o status HTTP. */
export async function putReceiptFile(
  url: string,
  uri: string,
  headers: Record<string, string>,
  onProgress: (fraction: number) => void,
): Promise<number> {
  const blob = await readBlob(uri)
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    for (const [name, value] of Object.entries(headers)) {
      if (!FORBIDDEN_HEADERS.has(name.toLowerCase())) xhr.setRequestHeader(name, value)
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.min(1, event.loaded / event.total))
    }
    xhr.onload = () => resolve(xhr.status)
    xhr.onerror = () => reject(new Error('upload failed'))
    xhr.ontimeout = () => reject(new Error('upload timed out'))
    xhr.send(blob)
  })
}
