import { useSearchParams } from 'react-router-dom'
import { AuthCard } from '../../../components/auth/AuthCard'
import { AuthHeader } from '../../../components/auth/AuthHeader'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { RecoveryCodeForm } from '../components/RecoveryCodeForm'
import { authProfileConfig, authProfileFromSlug } from '../config'

export function RecoveryCodeScreen() {
  const [searchParams] = useSearchParams()
  const profile = authProfileConfig[authProfileFromSlug(searchParams.get('perfil'))].label

  return (
    <AuthLayout>
      <AuthCard labelledBy="code-title">
        <AuthHeader id="code-title" title="Confira seu e-mail" profile={`Acesso ${profile}`} description="Enviamos o link de redefinição de senha para o seu e-mail." />
        <RecoveryCodeForm />
      </AuthCard>
    </AuthLayout>
  )
}
