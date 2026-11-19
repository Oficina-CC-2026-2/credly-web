import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { FormField } from '../../../components/auth/FormField'
import { UserIcon } from '../../../components/auth/icons'
import { PasswordField } from '../../../components/auth/PasswordField'
import { isBackendRole } from '../access-control'
import { roleLoginPath } from '../role-routing'
import {
  INVITE_PASSWORD_MIN,
  inviteAcceptanceService,
  inviteErrorMessage,
  isPlausibleInviteToken,
  type AcceptedInvitation,
  type InviteAcceptanceService,
} from '../services/invite-acceptance-service'

type AcceptInviteFormProps = {
  token: string
  service?: InviteAcceptanceService
}

export function AcceptInviteForm({ token, service = inviteAcceptanceService }: AcceptInviteFormProps) {
  const navigate = useNavigate()
  const nameRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmationRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirmation?: string }>({})
  const [feedback, setFeedback] = useState('')
  const [accepted, setAccepted] = useState<AcceptedInvitation | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const tokenIsValid = isPlausibleInviteToken(token)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !tokenIsValid) return

    const nextErrors = {
      password: password.length < INVITE_PASSWORD_MIN ? `Use pelo menos ${INVITE_PASSWORD_MIN} caracteres.` : undefined,
      confirmation: confirmation !== password ? 'As senhas precisam ser iguais.' : undefined,
    }
    setErrors(nextErrors)
    setFeedback('')
    if (nextErrors.password) { passwordRef.current?.focus(); return }
    if (nextErrors.confirmation) { confirmationRef.current?.focus(); return }

    setSubmitting(true)
    try {
      setAccepted(await service.accept({ token, name, password }))
    } catch (error) {
      setFeedback(inviteErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  if (!tokenIsValid) {
    return (
      <div className="auth-form">
        <FeedbackMessage tone="error">
          O link do convite está incompleto ou inválido. Abra novamente o link enviado por e-mail.
        </FeedbackMessage>
        <Button type="button" variant="secondary" onClick={() => navigate('/login/admin-financeiro')}>
          Ir para o login
        </Button>
      </div>
    )
  }

  if (accepted) {
    const loginPath = isBackendRole(accepted.role) ? roleLoginPath(accepted.role) : '/login/admin-financeiro'
    return (
      <div className="auth-form">
        <FeedbackMessage tone="success">
          Conta ativada para {accepted.email}. Entre com a senha que você acabou de criar.
        </FeedbackMessage>
        <Button type="button" onClick={() => navigate(loginPath, { replace: true })}>
          Ir para o login
        </Button>
      </div>
    )
  }

  return (
    <form className="auth-form" noValidate onSubmit={handleSubmit}>
      <FormField
        ref={nameRef}
        label="Nome (opcional)"
        name="name"
        autoComplete="name"
        placeholder="Como devemos chamar você"
        maxLength={200}
        value={name}
        icon={<UserIcon />}
        disabled={submitting}
        onChange={(event) => setName(event.target.value)}
      />
      <PasswordField
        ref={passwordRef}
        label="Senha"
        name="new-password"
        autoComplete="new-password"
        placeholder={`Mínimo de ${INVITE_PASSWORD_MIN} caracteres`}
        disabled={submitting}
        value={password}
        error={errors.password}
        onChange={(event) => { setPassword(event.target.value); setErrors((value) => ({ ...value, password: undefined })) }}
      />
      <PasswordField
        ref={confirmationRef}
        label="Confirmar senha"
        name="confirm-password"
        autoComplete="new-password"
        placeholder="Repita a senha"
        disabled={submitting}
        value={confirmation}
        error={errors.confirmation}
        onChange={(event) => { setConfirmation(event.target.value); setErrors((value) => ({ ...value, confirmation: undefined })) }}
      />
      <FeedbackMessage tone="error">{feedback}</FeedbackMessage>
      <Button type="submit" loading={submitting}>Ativar conta</Button>
    </form>
  )
}
