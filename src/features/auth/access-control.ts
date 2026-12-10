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
    label: 'Status das viagens',
    description: 'Acompanhar se as próprias viagens foram aprovadas ou rejeitadas.',
  },
  ownProfile: {
    id: 'own-profile',
    label: 'Notificações',
    description: 'Receber o aviso da decisão sobre as próprias viagens.',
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
    description: 'Configurar as regras de despesas por categoria da empresa atual.',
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
  tenantTrips: {
    id: 'tenant-trips',
    label: 'Viagens do tenant (leitura)',
    description: 'Consultar as viagens da empresa atual e a decisão do gestor, sem aprovar.',
  },
  payments: {
    id: 'payments',
    label: 'Pagamentos',
    description: 'Montar lotes de viagens aprovadas, marcar como pago ou falho e acompanhar o histórico.',
  },
  accountingExport: {
    id: 'accounting-export',
    label: 'Exportação contábil',
    description: 'Baixar as despesas aprovadas por período, em CSV ou JSON, para o ERP.',
  },
  paymentsView: {
    id: 'payments-view',
    label: 'Pagamentos (leitura)',
    description: 'Ver a situação de pagamento das viagens aprovadas, os lotes e a exportação contábil.',
  },
  ownPrivacy: {
    id: 'own-privacy',
    label: 'Meus dados (LGPD)',
    description: 'Baixar uma cópia dos próprios dados pessoais guardados pelo Credly.',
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
    description: 'Acompanhar a disponibilidade global da plataforma.',
  },
  platformAdmins: {
    id: 'platform-admins',
    label: 'Administradores globais',
    description: 'Visualizar a administração global sem assumir papéis de tenant.',
  },
  platformAudit: {
    id: 'platform-audit',
    label: 'Auditoria global',
    description: 'Consultar eventos de auditoria entre tenants.',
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
      areas.ownPrivacy,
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
      areas.paymentsView,
      areas.ownPrivacy,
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
    scope: 'Empresa atual · pagamentos e relatórios',
    summary: 'Paga as viagens aprovadas em lote, exporta para a contabilidade e consulta os relatórios financeiros do próprio tenant.',
    tenantRequirement: 'required',
    allowedAreas: [
      areas.tenantTrips,
      areas.payments,
      areas.accountingExport,
      areas.financialReports,
      areas.ownPrivacy,
    ],
    fallbackPermissions: [
      'demo:trips:view-tenant',
      'demo:payments:manage-tenant',
      'demo:accounting:export-tenant',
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
