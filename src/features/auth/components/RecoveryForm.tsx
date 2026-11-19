import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { FormField } from '../../../components/auth/FormField'
import { ArrowLeftIcon, MailIcon } from '../../../components/auth/icons'
import {
  passwordRecoveryService,
  requestResetErrorMessage,
  type PasswordRecoveryService,
} from '../services/password-recovery-service'
import { validateEmail } from '../validation'

type RecoveryFormProps = {
  loginRoute: string
  profileSlug: string
  service?: PasswordRecoveryService
}

export function RecoveryForm({ loginRoute, profileSlug, service = passwordRecoveryService }: RecoveryFormProps) {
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
      await service.requestReset(email.trim())
      navigate(`/verificar-codigo?perfil=${profileSlug}&email=${encodeURIComponent(email.trim())}`)
    } catch (reason) {
      setFeedback(requestResetErrorMessage(reason))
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

      <FeedbackMessage tone="error">{feedback}</FeedbackMessage>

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
