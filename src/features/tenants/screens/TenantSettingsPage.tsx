import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { TenantSettingsForm } from '../components/TenantSettingsForm'
import type { TenantService } from '../services/tenant-service'

export function TenantSettingsPage({ service }: { service?: TenantService }) {
  return (
    <AppPageLayout
      eyebrow="Sprint 3 · S3-03"
      title="Configurações da empresa"
      description="Atualize o nome da empresa sem alterar CNPJ, plano ou tenant da sessão."
    >
      <TenantSettingsForm service={service} />
    </AppPageLayout>
  )
}
