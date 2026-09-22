import { useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { PasswordField } from '../../../components/auth/PasswordField'
import { authProfileConfig, authProfileFromSlug } from '../config'
import { authService } from '../services/auth-service'
import { UnsupportedOperationError } from '../services/auth-errors'
import { validateEmail } from '../validation'

export function ResetPasswordForm() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const email = searchParams.get('email')?.trim() ?? ''
  const profile = authProfileConfig[authProfileFromSlug(searchParams.get('perfil'))]
  const hasRecoveryContext = !validateEmail(email)
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmationRef = useRef<HTMLInputElement>(null)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirmation?: string }>({})
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!hasRecoveryContext) {
      setFeedback('Solicite a recuperação e valide o código antes de redefinir a senha.')
      return
    }

    const nextErrors = {
      password: password.length < 8 ? 'Use pelo menos 8 caracteres.' : undefined,
      confirmation: confirmation !== password ? 'As senhas precisam ser iguais.' : undefined,
    }
    setErrors(nextErrors)
    if (nextErrors.password) { passwordRef.current?.focus(); return }
    if (nextErrors.confirmation) { confirmationRef.current?.focus(); return }

    setSubmitting(true)
    try {
      await authService.resetPassword(email, password)
      setFeedback('Senha redefinida. Você já pode entrar com a nova senha.')
      window.setTimeout(() => navigate(`/login/${profile.routeSlug}`, { replace: true }), 900)
    } catch (error) {
      setFeedback(error instanceof UnsupportedOperationError ? error.message : 'Não foi possível redefinir a senha agora. Solicite um novo código.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="auth-form" noValidate onSubmit={handleSubmit}>
      <PasswordField
        ref={passwordRef}
        label="Nova senha"
        name="new-password"
        autoComplete="new-password"
        disabled={!hasRecoveryContext || submitting}
        placeholder="Digite a nova senha"
        value={password}
        error={errors.password}
        onChange={(event) => { setPassword(event.target.value); setErrors((value) => ({ ...value, password: undefined })) }}
      />
      <PasswordField
        ref={confirmationRef}
        label="Confirmar nova senha"
        name="confirm-password"
        autoComplete="new-password"
        disabled={!hasRecoveryContext || submitting}
        placeholder="Repita a nova senha"
        value={confirmation}
        error={errors.confirmation}
        onChange={(event) => { setConfirmation(event.target.value); setErrors((value) => ({ ...value, confirmation: undefined })) }}
      />
      <FeedbackMessage tone={feedback.startsWith('Senha redefinida') ? 'success' : 'error'}>{feedback}</FeedbackMessage>
      <Button type="submit" loading={submitting} disabled={!hasRecoveryContext}>Redefinir</Button>
      {!hasRecoveryContext ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => navigate(`/recuperar-senha?perfil=${profile.routeSlug}`, { replace: true })}
        >
          Solicitar recuperação
        </Button>
      ) : null}
    </form>
  )
}
