import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { PasswordField } from '../../../components/auth/PasswordField'
import { authProfileConfig, authProfileFromSlug } from '../config'
import {
  RESET_PASSWORD_MIN,
  isInvalidResetTokenError,
  passwordRecoveryService,
  resetPasswordErrorMessage,
  type PasswordRecoveryService,
} from '../services/password-recovery-service'

const SUCCESS_MESSAGE = 'Senha redefinida. Você já pode entrar com a nova senha.'

export function ResetPasswordForm({ service = passwordRecoveryService }: { service?: PasswordRecoveryService }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''
  const profile = authProfileConfig[authProfileFromSlug(searchParams.get('perfil'))]
  const hasToken = token.length > 0
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmationRef = useRef<HTMLInputElement>(null)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirmation?: string }>({})
  const [feedback, setFeedback] = useState('')
  const [tokenRejected, setTokenRejected] = useState(false)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const redirectTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!token) return
    const url = new URL(window.location.href)
    url.searchParams.delete('token')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    return () => {
      if (redirectTimer.current !== null) {
        window.clearTimeout(redirectTimer.current)
        redirectTimer.current = null
      }
    }
  }, [token])

  const requestNewLink = () => navigate(`/recuperar-senha?perfil=${profile.routeSlug}`, { replace: true })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || done) return
    if (!hasToken) {
      setFeedback('O link de redefinição está incompleto. Solicite um novo link.')
      return
    }

    const nextErrors = {
      password: password.length < RESET_PASSWORD_MIN ? `Use pelo menos ${RESET_PASSWORD_MIN} caracteres.` : undefined,
      confirmation: confirmation !== password ? 'As senhas precisam ser iguais.' : undefined,
    }
    setErrors(nextErrors)
    if (nextErrors.password) { passwordRef.current?.focus(); return }
    if (nextErrors.confirmation) { confirmationRef.current?.focus(); return }

    setSubmitting(true)
    setFeedback('')
    try {
      await service.resetPassword(token, password)
      setDone(true)
      setFeedback(SUCCESS_MESSAGE)
      redirectTimer.current = window.setTimeout(() => {
        redirectTimer.current = null
        navigate(`/login/${profile.routeSlug}`, { replace: true })
      }, 900)
    } catch (reason) {
      setTokenRejected(isInvalidResetTokenError(reason))
      setFeedback(resetPasswordErrorMessage(reason))
    } finally {
      setSubmitting(false)
    }
  }

  const blocked = !hasToken || tokenRejected

  return (
    <form className="auth-form" noValidate onSubmit={handleSubmit}>
      <PasswordField
        ref={passwordRef}
        label="Nova senha"
        name="new-password"
        autoComplete="new-password"
        disabled={blocked || submitting || done}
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
        disabled={blocked || submitting || done}
        placeholder="Repita a nova senha"
        value={confirmation}
        error={errors.confirmation}
        onChange={(event) => { setConfirmation(event.target.value); setErrors((value) => ({ ...value, confirmation: undefined })) }}
      />
      {!hasToken && !feedback ? (
        <FeedbackMessage tone="error">O link de redefinição está incompleto. Solicite um novo link.</FeedbackMessage>
      ) : (
        <FeedbackMessage tone={feedback === SUCCESS_MESSAGE ? 'success' : 'error'}>{feedback}</FeedbackMessage>
      )}
      <Button type="submit" loading={submitting} disabled={blocked || done}>Redefinir</Button>
      {blocked ? (
        <Button type="button" variant="secondary" onClick={requestNewLink}>
          Solicitar novo link
        </Button>
      ) : null}
    </form>
  )
}
