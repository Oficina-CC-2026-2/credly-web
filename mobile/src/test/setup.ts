jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}))

// Armazenamento em memória: a fila offline e o cache de referência gravam aqui nos testes.
jest.mock('@react-native-async-storage/async-storage', () => {
  const memory = new Map<string, string>()
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => memory.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => { memory.set(key, value) }),
      removeItem: jest.fn(async (key: string) => { memory.delete(key) }),
      clear: jest.fn(async () => { memory.clear() }),
    },
  }
})

// Aparelho sem rede por padrão: nenhum teste dispara sincronização sem pedir.
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn(() => jest.fn()),
    fetch: jest.fn(async () => ({ isConnected: false, isInternetReachable: false })),
  },
}))

// O seletor nativo não renderiza no Jest; o mock expõe as props e permite acionar `onChange`.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual('react-native')
  const { createElement } = jest.requireActual('react')
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => createElement(View, { testID: 'datetimepicker', ...props }),
  }
})
