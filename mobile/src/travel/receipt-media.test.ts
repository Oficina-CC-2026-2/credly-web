import { File } from 'expo-file-system'
import * as ImageManipulator from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import { MAX_RECEIPT_BYTES, prepareReceipt, receiptMedia } from './receipt-media'

jest.mock('expo-file-system', () => ({ File: jest.fn() }))
jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(), SaveFormat: { JPEG: 'jpeg' } }))
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}))

const image = { uri: 'file:///original.heic', type: 'image', width: 4000, height: 3000 } as ImagePicker.ImagePickerAsset

beforeEach(() => jest.clearAllMocks())

it('reduz a imagem e tenta outra compressão até caber no limite da API', async () => {
  jest.mocked(ImageManipulator.manipulateAsync)
    .mockResolvedValueOnce({ uri: 'file:///large.jpg', width: 2048, height: 1536 })
    .mockResolvedValueOnce({ uri: 'file:///small.jpg', width: 2048, height: 1536 })
  jest.mocked(File).mockImplementation((uri) => ({
    size: String(uri).includes('large') ? MAX_RECEIPT_BYTES + 1 : 2_000_000,
  }) as File)

  await expect(prepareReceipt(image)).resolves.toEqual({
    uri: 'file:///small.jpg', contentType: 'image/jpeg', sizeBytes: 2_000_000,
  })
  expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
    image.uri, [{ resize: { width: 2048 } }], expect.objectContaining({ format: 'jpeg' }),
  )
  expect(ImageManipulator.manipulateAsync).toHaveBeenCalledTimes(2)
})

it('não abre a câmera sem permissão', async () => {
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({ granted: false } as ImagePicker.CameraPermissionResponse)
  await expect(receiptMedia.capture()).resolves.toEqual({ kind: 'camera-denied' })
  expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled()
})

it('aceita cancelamento da galeria sem preparar arquivo', async () => {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: true, assets: null })
  await expect(receiptMedia.chooseFromGallery()).resolves.toEqual({ kind: 'cancelled' })
})

it('rejeita foto que permanece grande após todas as compressões', async () => {
  jest.mocked(ImageManipulator.manipulateAsync).mockResolvedValue({ uri: 'file:///large.jpg', width: 2048, height: 1536 })
  jest.mocked(File).mockImplementation(() => ({ size: MAX_RECEIPT_BYTES + 1 }) as File)
  await expect(prepareReceipt(image)).rejects.toThrow('excede o limite')
  expect(ImageManipulator.manipulateAsync).toHaveBeenCalledTimes(4)
})
it('preserva cancelamento da câmera sem preparar imagem', async () => {
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({ granted: true } as ImagePicker.CameraPermissionResponse)
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({ canceled: true, assets: null })
  await expect(receiptMedia.capture()).resolves.toEqual({ kind: 'cancelled' })
  expect(ImageManipulator.manipulateAsync).not.toHaveBeenCalled()
})
