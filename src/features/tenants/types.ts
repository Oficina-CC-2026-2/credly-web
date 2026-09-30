export type TenantStatus = 'active' | 'suspended'

export type TenantDetails = { id: string; name: string; cnpj: string; plan: string; status: TenantStatus }
export type TenantUpdate = { name: string }
export type TenantListQuery = { search?: string }
export type TenantDto = { id: string; name: string; cnpj: string; plan: string; status: TenantStatus }
export type TenantUpdateDto = { name: string }

export function tenantFromDto(dto: TenantDto): TenantDetails { return { ...dto } }
export function tenantUpdateToDto(update: TenantUpdate): TenantUpdateDto { return { name: update.name.trim() } }
