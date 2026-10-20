import { useSearchParams } from 'react-router-dom'
import { AuthCard } from '../../../components/auth/AuthCard'
import { AuthHeader } from '../../../components/auth/AuthHeader'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { ResetPasswordForm } from '../components/ResetPasswordForm'
import { authProfileConfig, authProfileFromSlug } from '../config'

export function ResetPasswordScreen() {
  const [searchParams] = useSearchParams()
  const profile = authProfileConfig[authProfileFromSlug(searchParams.get('perfil'))].label

  return (
    <AuthLayout>
      <AuthCard labelledBy="reset-title">
        <AuthHeader id="reset-title" title="Redefinir senha" profile={`Entrar como ${profile}`} />
        <ResetPasswordForm />
      </AuthCard>
    </AuthLayout>
  )
}
