import { File } from 'expo-file-system'
import * as ImageManipulator from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024

export type PreparedReceipt = {
  uri: string
  contentType: 'image/jpeg'
  sizeBytes: number
}

export type CaptureResult =
  | { kind: 'ready'; receipt: PreparedReceipt }
  | { kind: 'cancelled' }
  | { kind: 'camera-denied'; canAskAgain?: boolean }

export interface ReceiptMedia {
  capture(): Promise<CaptureResult>
  chooseFromGallery(): Promise<CaptureResult>
}

export async function prepareReceipt(asset: ImagePicker.ImagePickerAsset): Promise<PreparedReceipt> {
  if (!asset.uri || asset.type === 'video' || asset.type === 'livePhoto' || !Number.isFinite(asset.width) || !Number.isFinite(asset.height) || asset.width <= 0 || asset.height <= 0) {
    throw new Error('Selecione uma imagem da nota fiscal.')
  }

  const maxDimension = Math.max(asset.width, asset.height)
  const actions: ImageManipulator.Action[] = maxDimension > 2048
    ? [{ resize: asset.width >= asset.height ? { width: 2048 } : { height: 2048 } }]
    : []

  for (const quality of [0.82, 0.65, 0.45, 0.3]) {
    const result = await ImageManipulator.manipulateAsync(asset.uri, actions, {
      compress: quality,
      format: ImageManipulator.SaveFormat.JPEG,
    })
    const sizeBytes = new File(result.uri).size
    if (sizeBytes > 0 && sizeBytes <= MAX_RECEIPT_BYTES) {
      return { uri: result.uri, contentType: 'image/jpeg', sizeBytes }
    }
  }

  throw new Error('A imagem ainda excede o limite de 10 MB. Escolha outra foto.')
}

async function resolveSelection(result: ImagePicker.ImagePickerResult): Promise<CaptureResult> {
  if (result.canceled || !result.assets?.[0]) return { kind: 'cancelled' }
  return { kind: 'ready', receipt: await prepareReceipt(result.assets[0]) }
}

export const receiptMedia: ReceiptMedia = {
  async capture() {
    const permission = await ImagePicker.requestCameraPermissionsAsync()
    if (!permission.granted) return { kind: 'camera-denied', canAskAgain: permission.canAskAgain }
    return resolveSelection(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 }))
  },
  async chooseFromGallery() {
    return resolveSelection(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 }))
  },
}
