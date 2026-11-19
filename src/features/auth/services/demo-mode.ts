import { tokenStore } from './token-store'

export const DEMO_ACCESS_TOKEN = 'demo-access-token'
export const DEMO_REFRESH_TOKEN = 'demo-refresh-token'

// Modo demonstração: dados fictícios no lugar da API. Desligado por padrão;
// só VITE_DEMO_MODE=true liga. Com ele desligado, nenhum serviço devolve dado
// de demonstração e os erros da API chegam às telas.
export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO_MODE === 'true'
}

// Sessão criada pelo login de demonstração (só existe com o modo ligado).
export function isDemoSession(): boolean {
  return isDemoMode() && (
    tokenStore.getAccessToken() === DEMO_ACCESS_TOKEN ||
    Boolean(tokenStore.getDemoUser())
  )
}

// Usado nos `catch` dos serviços: com o modo demonstração ligado devolve os dados
// fictícios; desligado, repropaga o erro original.
export function demoFallback<T>(error: unknown, demo: () => T): T {
  if (isDemoMode()) return demo()
  throw error
}
