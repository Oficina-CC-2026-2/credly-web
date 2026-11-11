import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { ReceiptPreview } from './ReceiptPreview'

it('mostra miniatura, abre a nota e renova um ticket que falhou', async () => {
  const receipts = { upload: jest.fn(), read: jest.fn().mockResolvedValue('https://storage.example/nota') }
  render(<ReceiptPreview objectKey="tenant/receipts/nota.jpg" receipts={receipts} />)
  const image = await screen.findByLabelText('Miniatura da nota fiscal')
  fireEvent.press(screen.getByRole('button', { name: 'Ampliar comprovante' }))
  expect(await screen.findByLabelText('Nota fiscal ampliada')).toBeTruthy()
  fireEvent.press(screen.getByRole('button', { name: 'Fechar comprovante' }))
  fireEvent(image, 'error')
  fireEvent.press(screen.getByRole('button', { name: 'Comprovante indisponível. Tentar novamente' }))
  await waitFor(() => expect(receipts.read).toHaveBeenCalledTimes(2))
  expect(await screen.findByLabelText('Miniatura da nota fiscal')).toBeTruthy()
})
