import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { authProfileConfig, authProfileFromSlug } from '../config'
import {
  passwordRecoveryService,
  requestResetErrorMessage,
  type PasswordRecoveryService,
} from '../services/password-recovery-service'
import { validateEmail } from '../validation'

const RESEND_SECONDS = 60
const RESENT_MESSAGE = 'Enviamos um novo link para o seu e-mail.'

// A recuperação é por link: não há código para digitar. Esta tela confirma o envio e
// permite pedir outro link (o token anterior deixa de valer no backend).
export function RecoveryCodeForm({ service = passwordRecoveryService }: { service?: PasswordRecoveryService }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const email = searchParams.get('email')?.trim() ?? ''
  const profile = authProfileConfig[authProfileFromSlug(searchParams.get('perfil'))]
  const hasRecoveryContext = !validateEmail(email)
  const [seconds, setSeconds] = useState(RESEND_SECONDS)
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (seconds <= 0) return
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [seconds])

  async function resendLink() {
    if (seconds > 0 || submitting || !hasRecoveryContext) return
    setSubmitting(true)
    setFeedback('')
    try {
      await service.requestReset(email)
      setSeconds(RESEND_SECONDS)
      setFeedback(RESENT_MESSAGE)
    } catch (reason) {
      setFeedback(requestResetErrorMessage(reason))
    } finally {
      setSubmitting(false)
    }
  }

  if (!hasRecoveryContext) {
    return (
      <div className="auth-form">
        <FeedbackMessage tone="error">Solicite a recuperação de senha para receber o link por e-mail.</FeedbackMessage>
        <Button
          type="button"
          variant="secondary"
          onClick={() => navigate(`/recuperar-senha?perfil=${profile.routeSlug}`, { replace: true })}
        >
          Solicitar recuperação
        </Button>
      </div>
    )
  }

  return (
    <div className="auth-form">
      <FeedbackMessage tone="success">
        {`Se ${email} estiver cadastrado, você receberá um link para redefinir a senha. O link vale por 1 hora e só pode ser usado uma vez.`}
      </FeedbackMessage>
      <p className="code-timer" aria-live="polite">
        {seconds > 0 ? `Você poderá pedir outro link em ${seconds}s.` : 'Não recebeu? Você já pode pedir outro link.'}
      </p>
      <FeedbackMessage tone={feedback === RESENT_MESSAGE ? 'success' : 'error'}>{feedback}</FeedbackMessage>
      <Button type="button" variant="secondary" loading={submitting} disabled={seconds > 0} onClick={() => void resendLink()}>
        Reenviar link
      </Button>
      <Button type="button" variant="secondary" onClick={() => navigate(`/login/${profile.routeSlug}`)}>
        Voltar para login
      </Button>
    </div>
  )
}
