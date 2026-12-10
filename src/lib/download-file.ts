// Entrega ao usuário um arquivo que a API devolveu (exportação contábil, exportação de dados do
// titular). O nome vem do Content-Disposition; sem ele, o chamador informa um padrão.
export type DownloadedFile = {
  blob: Blob
  filename: string | null
  contentType: string
}

// Content-Disposition: attachment; filename="despesas.csv" (ou filename*=UTF-8''despesas%20a.csv).
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null
  const encoded = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header)
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim())
    } catch { /* cai para o filename simples */ }
  }
  const plain = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/.exec(header)
  const name = (plain?.[1] ?? plain?.[2] ?? '').trim()
  return name || null
}

// Nome seguro para gravar: sem separadores de caminho nem caracteres de controle.
export function safeFilename(name: string | null | undefined, fallback: string): string {
  let cleaned = ''
  let lastWasSeparator = false
  // Percorre caractere a caractere em vez de usar uma regex com faixa de controle (\u0000-\u001f),
  // que o ESLint (no-control-regex) recusa e que esconde a intenção.
  for (const char of name ?? '') {
    const isSeparator = char === '/' || char === '\\' || char.charCodeAt(0) < 32
    if (isSeparator) {
      if (!lastWasSeparator) cleaned += '_'
    } else {
      cleaned += char
    }
    lastWasSeparator = isSeparator
  }
  cleaned = cleaned.trim()
  return cleaned || fallback
}

export function saveFile(file: DownloadedFile, fallbackName: string): string {
  const filename = safeFilename(file.filename, fallbackName)
  const url = URL.createObjectURL(file.blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 0)
  return filename
}
