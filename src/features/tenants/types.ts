// Valores aceitos por PATCH /tenants/{id}/status (suspender e reativar).
export type TenantStatus = 'active' | 'suspended'
// Status que a API devolve: `pending` é a empresa criada cujo primeiro admin ainda não aceitou o convite.
export type TenantLifecycleStatus = TenantStatus | 'pending'

export const tenantStatusLabels: Record<TenantLifecycleStatus, string> = {
  active: 'Ativa',
  suspended: 'Suspensa',
  pending: 'Pendente',
}

export type TenantDetails = { id: string; name: string; cnpj: string; plan: string; status: TenantLifecycleStatus }
export type TenantUpdate = { name: string }
export type TenantListQuery = { search?: string }
export type TenantDto = { id: string; name: string; cnpj: string; plan: string; status: TenantLifecycleStatus }
export type TenantUpdateDto = { name: string }

export function tenantFromDto(dto: TenantDto): TenantDetails { return { ...dto } }
export function tenantUpdateToDto(update: TenantUpdate): TenantUpdateDto { return { name: update.name.trim() } }
