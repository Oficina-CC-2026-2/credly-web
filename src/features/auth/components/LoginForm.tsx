import { useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { FormField } from '../../../components/auth/FormField'
import { MailIcon, ShieldIcon } from '../../../components/auth/icons'
import { PasswordField } from '../../../components/auth/PasswordField'
import { useAuth } from '../use-auth'
import { authFeatureFlags, authProfileConfig } from '../config'
import {
  ApiError,
  ApiUnavailableError,
  InvalidCredentialsError,
  loginBlockedMessage,
  SESSION_EXPIRED_MESSAGE,
} from '../services/auth-errors'
import { roleHomePath, SESSION_EXPIRED_REASON } from '../role-routing'
import type { AuthProfile } from '../types/auth'
import { validateLogin, type LoginErrors } from '../validation'

type LoginFormProps = {
  profile: AuthProfile
}

export function LoginForm({ profile }: LoginFormProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const tenantCnpjRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [tenantCnpj, setTenantCnpj] = useState('')
  const [showTenantCnpj, setShowTenantCnpj] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [errors, setErrors] = useState<LoginErrors>({})
  // Uma rota protegida que perdeu a sessão manda para cá com o motivo no estado da navegação.
  const [feedback, setFeedback] = useState(() => (
    (location.state as { reason?: string } | null)?.reason === SESSION_EXPIRED_REASON ? SESSION_EXPIRED_MESSAGE : ''
  ))
  const [submitting, setSubmitting] = useState(false)

  const clearFieldError = (field: keyof LoginErrors) => {
    setErrors((current) => ({ ...current, [field]: undefined }))
    setFeedback('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    setFeedback('')
    const nextErrors = validateLogin(email, password, tenantCnpj)
    setErrors(nextErrors)

    if (nextErrors.email) {
      emailRef.current?.focus()
      return
    }

    if (nextErrors.password) {
      passwordRef.current?.focus()
      return
    }

    if (nextErrors.tenantCnpj) {
      tenantCnpjRef.current?.focus()
      return
    }

    setSubmitting(true)
    try {
      const user = await login(profile, { email, password, tenantCnpj: tenantCnpj || undefined, rememberMe })
      navigate(roleHomePath(user.role), { replace: true })
    } catch (error) {
      if (error instanceof InvalidCredentialsError) setFeedback(error.message)
      else if (error instanceof ApiError && error.status === 429) setFeedback(loginBlockedMessage(error.retryAfter))
      else if (error instanceof ApiError || error instanceof ApiUnavailableError) setFeedback(error.message)
      else setFeedback('Não foi possível entrar agora. Tente novamente.')
      emailRef.current?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="auth-form" noValidate onSubmit={handleSubmit}>
      <FormField
        ref={emailRef}
        label="E-mail corporativo"
        type="email"
        name="email"
        inputMode="email"
        autoComplete="username"
        placeholder="seu.nome@empresa.com.br"
        value={email}
        error={errors.email}
        icon={<MailIcon />}
        onChange={(event) => {
          setEmail(event.target.value)
          clearFieldError('email')
        }}
      />

      <PasswordField
        ref={passwordRef}
        label="Senha"
        name="password"
        autoComplete="current-password"
        placeholder="Digite sua senha"
        value={password}
        error={errors.password}
        onChange={(event) => {
          setPassword(event.target.value)
          clearFieldError('password')
        }}
      />

      <button
        className="company-access-toggle"
        type="button"
        aria-expanded={showTenantCnpj}
        onClick={() => {
          setShowTenantCnpj((value) => !value)
          setTenantCnpj('')
          clearFieldError('tenantCnpj')
        }}
      >
        {showTenantCnpj ? 'Não informar CNPJ' : 'Entrar em uma empresa específica'}
      </button>

      {showTenantCnpj ? (
        <FormField
          ref={tenantCnpjRef}
          label="CNPJ da empresa (opcional)"
          type="text"
          name="tenant-cnpj"
          inputMode="numeric"
          autoComplete="off"
          maxLength={14}
          placeholder="Somente 14 números"
          value={tenantCnpj}
          error={errors.tenantCnpj}
          icon={<ShieldIcon />}
          onChange={(event) => {
            setTenantCnpj(event.target.value.replace(/\D/g, '').slice(0, 14))
            clearFieldError('tenantCnpj')
          }}
        />
      ) : null}

      <div className="form-options">
        <label className="remember-control">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
          />
          <span>Manter-me conectado</span>
        </label>
        <Link
          className="inline-link"
          to={`/recuperar-senha?perfil=${authProfileConfig[profile].routeSlug}`}
        >
          Esqueci minha senha
        </Link>
      </div>

      <p className="session-note" role="status">
        {rememberMe
          ? 'A sessão será mantida neste navegador por até 7 dias. Marque só em um computador seu.'
          : 'A sessão será mantida somente até você fechar o navegador.'}
      </p>

      <FeedbackMessage tone="error">{feedback}</FeedbackMessage>

      <Button type="submit" loading={submitting}>
        Entrar
      </Button>
      <Button
        type="button"
        variant="secondary"
        icon={<ShieldIcon />}
        disabled={!authFeatureFlags.ssoEnabled}
        title="SSO será integrado em uma etapa futura"
        aria-describedby="sso-note"
      >
        Entrar com SSO
      </Button>
      <span className="sr-only" id="sso-note">
        Login por SSO ainda não disponível nesta demonstração.
      </span>
    </form>
  )
}
