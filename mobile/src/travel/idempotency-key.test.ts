import { randomUUID } from 'expo-crypto'
import { newIdempotencyKey } from './expense-service'

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }))

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('newIdempotencyKey', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')

  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'crypto', original)
    else Reflect.deleteProperty(globalThis, 'crypto')
    jest.mocked(randomUUID).mockReset()
  })

  function withWebCrypto(value: unknown) {
    Object.defineProperty(globalThis, 'crypto', { value, configurable: true, writable: true })
  }

  it('prefere crypto.randomUUID quando existe', () => {
    withWebCrypto({ randomUUID: () => '11111111-1111-4111-8111-111111111111' })

    expect(newIdempotencyKey()).toBe('11111111-1111-4111-8111-111111111111')
    expect(randomUUID).not.toHaveBeenCalled()
  })

  it('usa o módulo nativo do Expo quando a web crypto não existe', () => {
    withWebCrypto(undefined)
    jest.mocked(randomUUID).mockReturnValue('22222222-2222-4222-8222-222222222222')

    expect(newIdempotencyKey()).toBe('22222222-2222-4222-8222-222222222222')
  })

  it.each([
    ['módulo nativo sem resultado', () => jest.mocked(randomUUID).mockReturnValue(undefined as never)],
    ['módulo nativo que falha', () => jest.mocked(randomUUID).mockImplementation(() => { throw new Error('indisponível') })],
  ])('cai num UUID v4 válido e diferente a cada chamada com %s', (_name, arrange) => {
    withWebCrypto(undefined)
    arrange()

    const keys = new Set(Array.from({ length: 50 }, () => newIdempotencyKey()))

    expect(keys.size).toBe(50)
    for (const key of keys) expect(key).toMatch(UUID_V4)
  })
})
