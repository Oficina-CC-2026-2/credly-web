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
        <AuthHeader id="code-title" title="Verificar código" profile={`Acesso ${profile}`} description="Digite o código enviado por e-mail para verificação." />
        <RecoveryCodeForm />
      </AuthCard>
    </AuthLayout>
  )
}
