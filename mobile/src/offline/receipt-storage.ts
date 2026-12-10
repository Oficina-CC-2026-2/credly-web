import { Directory, File, Paths } from 'expo-file-system'
import type { PreparedReceipt } from '../travel/receipt-media'

const RECEIPT_DIRECTORY = 'offline-receipts'

/** Copia a foto para o armazenamento do app: o arquivo do seletor/câmera é temporário e pode sumir antes da rede voltar. */
export async function persistReceipt(localId: string, receipt: PreparedReceipt): Promise<PreparedReceipt> {
  const directory = new Directory(Paths.document, RECEIPT_DIRECTORY)
  directory.create({ idempotent: true, intermediates: true })
  const destination = new File(directory, `${localId}.jpg`)
  const source = new File(receipt.uri)
  source.copy(destination)
  return { ...receipt, uri: destination.uri, sizeBytes: destination.size }
}

/**
 * No iOS o caminho absoluto da pasta de documentos muda quando o app é atualizado ou restaurado.
 * Se o arquivo não está mais onde foi gravado, procura pelo mesmo nome na pasta atual;
 * devolve `null` quando a foto não está mais no aparelho.
 */
export async function resolveReceiptUri(uri: string): Promise<string | null> {
  if (new File(uri).exists) return uri
  const name = uri.split('/').pop()
  if (!name) return null
  const moved = new File(new Directory(Paths.document, RECEIPT_DIRECTORY), name)
  return moved.exists ? moved.uri : null
}

export async function removePersistedReceipt(uri: string) {
  const file = new File(uri)
  if (file.exists) file.delete()
}
