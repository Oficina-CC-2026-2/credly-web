import type { AuthUser, BackendRole } from './types/auth'

export function roleHomePath(role: BackendRole) {
  const paths: Record<BackendRole, string> = {
    colaborador: '/app/colaborador',
    admin: '/app/admin',
    financeiro: '/app/financeiro',
    super_admin: '/app/super-admin',
  }
  return paths[role]
}

export function roleLoginPath(role: BackendRole) {
  if (role === 'super_admin') return '/login/superadmin'
  if (role === 'colaborador') return '/login/colaborador'
  return '/login/admin-financeiro'
}

export function canAccess(user: AuthUser, allowedRoles: readonly BackendRole[]) {
  return allowedRoles.includes(user.role)
}
