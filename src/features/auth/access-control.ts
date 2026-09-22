import type {
  AuthUser,
  BackendRole,
  PermissionsSource,
} from './types/auth'

export const backendRoles = [
  'super_admin',
  'admin',
  'financeiro',
  'colaborador',
] as const satisfies readonly BackendRole[]

export type TenantRequirement = 'required' | 'forbidden'

export type AccessArea = {
  id: string
  label: string
  description: string
}

export type RoleAccessDefinition = {
  label: string
  scope: string
  summary: string
  tenantRequirement: TenantRequirement
  allowedAreas: readonly AccessArea[]
  blockedAreas: readonly AccessArea[]
  fallbackPermissions: readonly string[]
}

const areas = {
  ownTrips: {
    id: 'own-trips',
    label: 'Viagens próprias',
    description: 'Organizar viagens e consultar somente os próprios registros.',
  },
  ownExpenses: {
    id: 'own-expenses',
    label: 'Despesas próprias',
    description: 'Criar e acompanhar apenas as próprias solicitações de despesa.',
  },
  ownReceipts: {
    id: 'own-receipts',
    label: 'Comprovantes',
    description: 'Anexar e consultar comprovantes vinculados às próprias despesas.',
  },
  ownReimbursements: {
    id: 'own-reimbursements',
    label: 'Status de reembolsos',
    description: 'Acompanhar o andamento dos próprios pedidos de reembolso.',
  },
  ownProfile: {
    id: 'own-profile',
    label: 'Perfil pessoal e PIX',
    description: 'Consultar os próprios dados cadastrais, chave PIX e notificações.',
  },
  tenantApprovals: {
    id: 'tenant-approvals',
    label: 'Aprovações do tenant',
    description: 'Analisar solicitações da empresa seguindo o fluxo de aprovação.',
  },
  tenantUsers: {
    id: 'tenant-users',
    label: 'Usuários do tenant',
    description: 'Visualizar a equipe e administrar os papéis do tenant.',
  },
  tenantDepartments: {
    id: 'tenant-departments',
    label: 'Departamentos',
    description: 'Organizar a estrutura interna somente da empresa atual.',
  },
  tenantPolicies: {
    id: 'tenant-policies',
    label: 'Políticas de despesas',
    description: 'Configurar regras demonstrativas de despesas no próprio tenant.',
  },
  tenantReports: {
    id: 'tenant-reports',
    label: 'Relatórios administrativos',
    description: 'Consultar indicadores operacionais limitados ao tenant atual.',
  },
  tenantSettings: {
    id: 'tenant-settings',
    label: 'Configurações da empresa',
    description: 'Visualizar configurações administrativas do próprio tenant.',
  },
  financialOperations: {
    id: 'financial-operations',
    label: 'Operações financeiras',
    description: 'Processar pagamentos e reembolsos já aprovados.',
  },
  secondApproval: {
    id: 'second-approval',
    label: 'Segunda aprovação financeira',
    description: 'Revisar a etapa financeira posterior à aprovação administrativa.',
  },
  paymentStatus: {
    id: 'payment-status',
    label: 'Status de pagamentos',
    description: 'Acompanhar pendências e liquidações financeiras da empresa atual.',
  },
  financialReports: {
    id: 'financial-reports',
    label: 'Relatórios financeiros',
    description: 'Consultar a visão financeira consolidada da empresa atual.',
  },
  platformTenants: {
    id: 'platform-tenants',
    label: 'Tenants da plataforma',
    description: 'Administrar as empresas clientes no escopo global do Credly.',
  },
  platformMetrics: {
    id: 'platform-metrics',
    label: 'Métricas globais',
    description: 'Consultar indicadores agregados entre tenants da plataforma.',
  },
  platformHealth: {
    id: 'platform-health',
    label: 'Saúde da plataforma',
    description: 'Consultar a visão demonstrativa de disponibilidade global.',
  },
  platformAdmins: {
    id: 'platform-admins',
    label: 'Administradores globais',
    description: 'Visualizar a administração global sem assumir papéis de tenant.',
  },
  platformAudit: {
    id: 'platform-audit',
    label: 'Auditoria global',
    description: 'Consultar eventos demonstrativos de auditoria entre tenants.',
  },
  platformSettings: {
    id: 'platform-settings',
    label: 'Configurações globais',
    description: 'Visualizar configurações de plataforma fora do escopo dos tenants.',
  },
} as const satisfies Record<string, AccessArea>

export const roleAccess: Record<BackendRole, RoleAccessDefinition> = {
  colaborador: {
    label: 'Colaborador',
    scope: 'Empresa atual · dados próprios',
    summary: 'Acesso operacional restrito aos próprios dados, viagens e despesas.',
    tenantRequirement: 'required',
    allowedAreas: [
      areas.ownTrips,
      areas.ownExpenses,
      areas.ownReceipts,
      areas.ownReimbursements,
      areas.ownProfile,
    ],
    blockedAreas: [
      areas.tenantApprovals,
      areas.tenantUsers,
      areas.tenantDepartments,
      areas.tenantPolicies,
      areas.financialOperations,
      areas.financialReports,
      areas.platformTenants,
      areas.platformMetrics,
    ],
    fallbackPermissions: [
      'demo:expenses:create-own',
      'demo:expenses:view-own',
      'demo:trips:view-own',
      'demo:receipts:manage-own',
      'demo:reimbursements:view-own',
      'demo:profile:manage-own',
      'demo:pix:manage-own',
      'demo:notifications:view-own',
    ],
  },
  admin: {
    label: 'Admin / Gestor',
    scope: 'Empresa atual · administração e aprovação',
    summary: 'Administra usuários e aprovações somente dentro do próprio tenant.',
    tenantRequirement: 'required',
    allowedAreas: [
      areas.tenantUsers,
      areas.tenantDepartments,
      areas.tenantPolicies,
      areas.tenantApprovals,
      areas.tenantReports,
      areas.tenantSettings,
    ],
    blockedAreas: [
      areas.ownExpenses,
      areas.financialOperations,
      areas.financialReports,
      areas.platformTenants,
      areas.platformMetrics,
    ],
    fallbackPermissions: [
      'demo:expenses:approve-tenant',
      'demo:users:view-tenant',
      'demo:users:manage-role-tenant',
      'demo:departments:manage-tenant',
      'demo:policies:manage-tenant',
      'demo:reports:view-tenant',
      'demo:settings:manage-tenant',
    ],
  },
  financeiro: {
    label: 'Financeiro',
    scope: 'Empresa atual · liquidação e relatórios',
    summary: 'Opera reembolsos aprovados e consulta relatórios do próprio tenant.',
    tenantRequirement: 'required',
    allowedAreas: [
      areas.financialOperations,
      areas.secondApproval,
      areas.paymentStatus,
      areas.financialReports,
    ],
    blockedAreas: [
      areas.ownExpenses,
      areas.tenantApprovals,
      areas.tenantUsers,
      areas.platformTenants,
      areas.platformMetrics,
    ],
    fallbackPermissions: [
      'demo:reimbursements:process-tenant',
      'demo:payments:manage-tenant',
      'demo:approvals:second-step-tenant',
      'demo:reports:view-financial-tenant',
    ],
  },
  super_admin: {
    label: 'Super Admin',
    scope: 'Plataforma Credly · visão global',
    summary: 'Administra tenants e métricas globais sem assumir papéis operacionais.',
    tenantRequirement: 'forbidden',
    allowedAreas: [
      areas.platformTenants,
      areas.platformMetrics,
      areas.platformHealth,
      areas.platformAdmins,
      areas.platformAudit,
      areas.platformSettings,
    ],
    blockedAreas: [
      areas.ownExpenses,
      areas.tenantApprovals,
      areas.tenantUsers,
      areas.financialOperations,
      areas.financialReports,
    ],
    fallbackPermissions: [
      'demo:tenants:view-all',
      'demo:tenants:manage',
      'demo:platform:view-global-metrics',
      'demo:platform:view-health',
      'demo:platform:manage-admins',
      'demo:platform:view-audit',
      'demo:platform:manage-settings',
    ],
  },
}

export function isBackendRole(role: string): role is BackendRole {
  return backendRoles.includes(role as BackendRole)
}

export function resolvePermissions(
  role: BackendRole,
  apiPermissions?: readonly string[],
): { permissions: string[]; source: PermissionsSource } {
  if (apiPermissions !== undefined) {
    return { permissions: [...apiPermissions], source: 'api' }
  }

  return {
    permissions: [...roleAccess[role].fallbackPermissions],
    source: 'demo-role-fallback',
  }
}

export function hasValidTenantInvariant(user: AuthUser): boolean {
  const requirement = roleAccess[user.role].tenantRequirement
  return requirement === 'forbidden' ? user.tenantId === null : user.tenantId !== null
}

export function tenantInvariantMessage(user: AuthUser): string {
  return roleAccess[user.role].tenantRequirement === 'forbidden'
    ? 'O perfil Super Admin deve operar sem vínculo com um tenant.'
    : 'Este perfil precisa estar vinculado a um tenant válido.'
}
