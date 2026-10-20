import type { AuthUser, BackendRole } from './types/auth'

export function roleHomePath(role: BackendRole) {
  if (role === 'super_admin') return '/app/superadmin'
  if (role === 'colaborador') return '/app/colaborador'
  return '/app/admin-financeiro'
}

export function roleLoginPath(role: BackendRole) {
  if (role === 'super_admin') return '/login/superadmin'
  if (role === 'colaborador') return '/login/colaborador'
  return '/login/admin-financeiro'
}

export function canAccess(user: AuthUser, allowedRoles: BackendRole[]) {
  return allowedRoles.includes(user.role)
}
