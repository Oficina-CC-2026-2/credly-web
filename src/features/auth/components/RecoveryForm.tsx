import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { FormField } from '../../../components/auth/FormField'
import { ArrowLeftIcon, MailIcon } from '../../../components/auth/icons'
import { authService } from '../services/auth-service'
import { UnsupportedOperationError } from '../services/auth-errors'
import { validateEmail } from '../validation'

const RECOVERY_SUCCESS =
  'Se o e-mail estiver cadastrado, você receberá as instruções de recuperação.'

type RecoveryFormProps = {
  loginRoute: string
  profileSlug: string
}

export function RecoveryForm({ loginRoute, profileSlug }: RecoveryFormProps) {
  const navigate = useNavigate()
  const emailRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string>()
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    setFeedback('')
    const nextError = validateEmail(email)
    setError(nextError)
    if (nextError) {
      emailRef.current?.focus()
      return
    }

    setSubmitting(true)
    try {
      await authService.requestPasswordRecovery(email.trim())
      setFeedback(RECOVERY_SUCCESS)
      navigate(`/verificar-codigo?perfil=${profileSlug}&email=${encodeURIComponent(email.trim())}`)
    } catch (error) {
      setFeedback(
        error instanceof UnsupportedOperationError
          ? error.message
          : 'Não foi possível solicitar a recuperação agora. Tente novamente.',
      )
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
        autoComplete="email"
        placeholder="seu.nome@empresa.com.br"
        value={email}
        error={error}
        icon={<MailIcon />}
        onChange={(event) => {
          setEmail(event.target.value)
          setError(undefined)
          setFeedback('')
        }}
      />

      <FeedbackMessage tone={feedback === RECOVERY_SUCCESS ? 'success' : 'info'}>
        {feedback}
      </FeedbackMessage>

      <Button type="submit" loading={submitting}>
        Enviar
      </Button>
      <Button
        className="recovery-back"
        type="button"
        variant="secondary"
        icon={<ArrowLeftIcon />}
        onClick={() => navigate(loginRoute)}
      >
        Voltar para login
      </Button>
    </form>
  )
}
