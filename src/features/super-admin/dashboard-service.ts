import { ApiClient } from '../auth/services/api-client'

export type DashboardMetrics = {
  active_tenants: number
  failed_receipts: number
  trips_by_month: { month: string; count: number }[]
  generated_at: string
}

export interface DashboardService {
  load(): Promise<DashboardMetrics>
}

export class HttpDashboardService implements DashboardService {
  constructor(private readonly api: Pick<ApiClient, 'request'> = new ApiClient()) {}

  async load(): Promise<DashboardMetrics> {
    const data = await this.api.request<DashboardMetrics>('/super-admin/dashboard', { authenticated: true })
    const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0
    if (
      !data || !count(data.active_tenants) || !count(data.failed_receipts) ||
      !Array.isArray(data.trips_by_month) || data.trips_by_month.length !== 6 ||
      !data.trips_by_month.every((item, index, items) =>
        item && /^\d{4}-(0[1-9]|1[0-2])$/.test(item.month) &&
        count(item.count) && (index === 0 || items[index - 1].month < item.month)) ||
      typeof data.generated_at !== 'string' || !Number.isFinite(Date.parse(data.generated_at))
    ) {
      throw new Error('Não foi possível interpretar as métricas da plataforma.')
    }
    return data
  }
}

export const dashboardService = new HttpDashboardService()
