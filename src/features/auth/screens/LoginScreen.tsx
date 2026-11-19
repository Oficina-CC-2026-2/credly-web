import { AuthCard } from '../../../components/auth/AuthCard'
import { AuthHeader } from '../../../components/auth/AuthHeader'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { useDocumentTitle } from '../../../components/use-document-title'
import { LoginForm } from '../components/LoginForm'
import { authProfileConfig } from '../config'
import type { AuthProfile } from '../types/auth'

type LoginScreenProps = {
  profile: AuthProfile
}

export function LoginScreen({ profile }: LoginScreenProps) {
  const config = authProfileConfig[profile]
  useDocumentTitle(`Entrar como ${config.label}`)

  return (
    <AuthLayout>
      <AuthCard labelledBy="login-title">
        <AuthHeader
          id="login-title"
          title="Acesse sua conta"
          mobileTitle="Entrar"
          desktopProfilePrefix="Entrar como"
          profile={config.label}
        />
        <LoginForm profile={profile} />
      </AuthCard>
    </AuthLayout>
  )
}
