import AsyncStorage from '@react-native-async-storage/async-storage'
import type { AuthUser, UserProfileCache } from './types'

const STORAGE_KEY = '@credly/auth/user/v1'

function isCachedUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== 'object') return false
  const user = value as Partial<AuthUser>
  return typeof user.id === 'string'
    && typeof user.name === 'string'
    && typeof user.email === 'string'
    && typeof user.role === 'string'
    && (user.tenantId === null || typeof user.tenantId === 'string')
}

/**
 * Última identidade validada pela API. Não guarda credenciais (os tokens ficam no SecureStore):
 * serve só para abrir o app sem rede com a sessão que já existia; o servidor continua
 * decidindo o acesso a cada requisição.
 */
export const asyncUserCache: UserProfileCache = {
  async load() {
    const stored = await AsyncStorage.getItem(STORAGE_KEY)
    if (!stored) return null
    try {
      const parsed: unknown = JSON.parse(stored)
      return isCachedUser(parsed) ? parsed : null
    } catch {
      return null
    }
  },
  async save(user) {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(user))
  },
  async clear() {
    await AsyncStorage.removeItem(STORAGE_KEY)
  },
}
