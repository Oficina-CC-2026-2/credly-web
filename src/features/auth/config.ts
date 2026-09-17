import type { AuthProfile } from './types/auth'

export type AuthProfileConfig = {
  label: string
  routeSlug: string
  demoEmail: string
  demoName: string
}

export const authProfileConfig: Record<AuthProfile, AuthProfileConfig> = {
  collaborator: {
    label: 'Colaborador',
    routeSlug: 'colaborador',
    demoEmail: 'colaborador@credly.demo',
    demoName: 'Colaborador Demo',
  },
  adminFinance: {
    label: 'Admin/Financeiro',
    routeSlug: 'admin-financeiro',
    demoEmail: 'admin@credly.demo',
    demoName: 'Admin Demo',
  },
  superadmin: {
    label: 'Superadmin',
    routeSlug: 'superadmin',
    demoEmail: 'superadmin@credly.demo',
    demoName: 'Superadmin Demo',
  },
}

export const authFeatureFlags = {
  ssoEnabled: false,
} as const

export function authProfileFromSlug(slug: string | null): AuthProfile {
  const entry = (Object.entries(authProfileConfig) as Array<[AuthProfile, AuthProfileConfig]>)
    .find(([, config]) => config.routeSlug === slug)
  return entry?.[0] ?? 'collaborator'
}
