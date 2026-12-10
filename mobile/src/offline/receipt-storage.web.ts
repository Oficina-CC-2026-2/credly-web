import type { PreparedReceipt } from '../travel/receipt-media'

function asDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Falha ao guardar a nota.'))
    reader.onerror = () => reject(new Error('Falha ao guardar a nota.'))
    reader.readAsDataURL(blob)
  })
}

export async function persistReceipt(_localId: string, receipt: PreparedReceipt): Promise<PreparedReceipt> {
  if (receipt.uri.startsWith('data:')) return receipt
  const blob = await (await fetch(receipt.uri)).blob()
  return { ...receipt, uri: await asDataUrl(blob), sizeBytes: blob.size }
}

export async function resolveReceiptUri(uri: string): Promise<string | null> {
  return uri
}

// Sem parâmetro: a versão nativa recebe a uri para apagar o arquivo; aqui não há arquivo.
export async function removePersistedReceipt() {
  // A data URL está apenas no item do AsyncStorage; remover o item libera a referência.
}
