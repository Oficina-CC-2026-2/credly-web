import type { AuthUser, BackendRole } from './types'

export type MobileAccessProfile = {
  label: string
  statement(user: AuthUser): string
  scope(user: AuthUser): string
  demoPermissions: string[]
  allowedAreas: string[]
  blockedAreas: string[]
}

const tenantLabel = (user: AuthUser) => user.tenantName ?? 'tenant não identificado'

export const mobileAccessProfiles: Record<BackendRole, MobileAccessProfile> = {
  colaborador: {
    label: 'Colaborador',
    statement: (user) => `Você está logado como Colaborador da empresa ${tenantLabel(user)}.`,
    scope: (user) => `Somente seus próprios dados dentro de ${tenantLabel(user)}.`,
    demoPermissions: [
      'demo:trips:own',
      'demo:expenses:own',
      'demo:receipts:own',
      'demo:reimbursements:own',
      'demo:profile:own',
      'demo:pix:own',
      'demo:notifications:own',
    ],
    allowedAreas: ['Minhas viagens', 'Minhas despesas', 'Meus reembolsos', 'Meu perfil'],
    blockedAreas: ['Administração de usuários', 'Políticas da empresa', 'Outros tenants', 'Configurações globais'],
  },
  financeiro: {
    label: 'Financeiro',
    statement: (user) => `Você está logado como Financeiro da empresa ${tenantLabel(user)}.`,
    scope: (user) => `Operações financeiras exclusivas de ${tenantLabel(user)}.`,
    demoPermissions: [
      'demo:reimbursements:tenant',
      'demo:payments:tenant',
      'demo:second-approval:tenant',
      'demo:finance-summary:tenant',
    ],
    allowedAreas: ['Fila de pagamentos', 'Segunda aprovação', 'Status financeiro', 'Resumo do tenant'],
    blockedAreas: ['Outros tenants', 'Administração global', 'Configurações da plataforma', 'Dados pessoais sem relação financeira'],
  },
  admin: {
    label: 'Admin / Gestor',
    statement: (user) => `Você está logado como Admin da empresa ${tenantLabel(user)}.`,
    scope: (user) => `Administração restrita ao tenant ${tenantLabel(user)}.`,
    demoPermissions: [
      'demo:users:tenant',
      'demo:departments:tenant',
      'demo:policies:tenant',
      'demo:approvals:tenant',
      'demo:reports:tenant',
      'demo:settings:tenant',
    ],
    allowedAreas: ['Usuários', 'Departamentos', 'Políticas', 'Relatórios do tenant'],
    blockedAreas: ['Outros tenants', 'Saúde global da plataforma', 'Configurações globais', 'Auditoria cross-tenant'],
  },
  super_admin: {
    label: 'Super Admin',
    statement: () => 'Você está logado como Super Admin da plataforma.',
    scope: () => 'Visão global da plataforma, sem vínculo com um tenant específico.',
    demoPermissions: [
      'demo:tenants:global',
      'demo:metrics:global',
      'demo:health:global',
      'demo:admins:global',
      'demo:audit:global',
      'demo:settings:global',
    ],
    allowedAreas: ['Tenants', 'Saúde da plataforma', 'Auditoria', 'Administração global'],
    blockedAreas: ['Operações pessoais de colaborador', 'Pagamentos sem contexto de tenant'],
  },
}

export function accessProfileFor(user: AuthUser) {
  const profile = mobileAccessProfiles[user.role]
  const apiPermissions = user.permissions === undefined
    ? undefined
    : [...new Set(user.permissions.map((permission) => permission.trim()).filter(Boolean))]

  return {
    ...profile,
    permissions: apiPermissions ?? profile.demoPermissions,
    usesRoleFallback: apiPermissions === undefined,
  }
}

export function hasValidTenantInvariant(user: AuthUser) {
  return user.role === 'super_admin' ? user.tenantId === null : user.tenantId !== null
}
