import { useSearchParams } from 'react-router-dom'
import { AuthCard } from '../../../components/auth/AuthCard'
import { AuthHeader } from '../../../components/auth/AuthHeader'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { RecoveryForm } from '../components/RecoveryForm'
import { authProfileConfig, authProfileFromSlug } from '../config'

export function RecoveryScreen() {
  const [searchParams] = useSearchParams()
  const profile = authProfileFromSlug(searchParams.get('perfil'))
  const config = authProfileConfig[profile]

  return (
    <AuthLayout>
      <AuthCard labelledBy="recovery-title">
        <AuthHeader
          id="recovery-title"
          title="Recuperar senha"
          profile={config.label}
          description="Informe seu e-mail corporativo para receber um link de recuperação de senha."
        />
        <RecoveryForm
          loginRoute={`/login/${config.routeSlug}`}
          profileSlug={config.routeSlug}
        />
      </AuthCard>
    </AuthLayout>
  )
}
