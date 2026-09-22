import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { authProfileConfig, authProfileFromSlug } from '../config'
import { authService } from '../services/auth-service'
import { UnsupportedOperationError } from '../services/auth-errors'
import { validateEmail } from '../validation'

const CODE_SIZE = 4

export function RecoveryCodeForm() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const email = searchParams.get('email')?.trim() ?? ''
  const profile = authProfileConfig[authProfileFromSlug(searchParams.get('perfil'))]
  const hasRecoveryContext = !validateEmail(email)
  const refs = useRef<Array<HTMLInputElement | null>>([])
  const [digits, setDigits] = useState(() => Array<string>(CODE_SIZE).fill(''))
  const [seconds, setSeconds] = useState(60)
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (seconds <= 0) return
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [seconds])

  const updateDigits = (start: number, rawValue: string) => {
    const values = rawValue.replace(/\D/g, '').slice(0, CODE_SIZE - start).split('')
    if (!values.length) return
    setDigits((current) => {
      const next = [...current]
      values.forEach((value, offset) => { next[start + offset] = value })
      return next
    })
    refs.current[Math.min(start + values.length, CODE_SIZE - 1)]?.focus()
    setFeedback('')
  }

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    updateDigits(0, event.clipboardData.getData('text'))
  }

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus()
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!hasRecoveryContext) {
      setFeedback('Solicite a recuperação de senha antes de informar o código.')
      return
    }
    const code = digits.join('')
    if (code.length !== CODE_SIZE) {
      setFeedback('Digite os quatro números do código.')
      refs.current[digits.findIndex((digit) => !digit)]?.focus()
      return
    }

    setSubmitting(true)
    setFeedback('')
    try {
      await authService.verifyRecoveryCode(email, code)
      navigate(`/redefinir-senha?perfil=${profile.routeSlug}&email=${encodeURIComponent(email)}`)
    } catch (error) {
      setFeedback(error instanceof UnsupportedOperationError ? error.message : 'Código inválido ou expirado. Confira e tente novamente.')
      refs.current[0]?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  async function resendCode() {
    if (seconds > 0 || submitting) return
    if (!hasRecoveryContext) {
      setFeedback('Solicite a recuperação de senha para receber um código.')
      return
    }
    setSubmitting(true)
    try {
      await authService.requestPasswordRecovery(email)
      setDigits(Array<string>(CODE_SIZE).fill(''))
      setSeconds(60)
      setFeedback('Um novo código foi solicitado.')
      refs.current[0]?.focus()
    } catch (error) {
      setFeedback(
        error instanceof UnsupportedOperationError
          ? error.message
          : 'Não foi possível solicitar outro código agora. Tente novamente.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="auth-form" noValidate onSubmit={handleSubmit}>
      <fieldset className="code-fieldset">
        <legend className="sr-only">Código de verificação com quatro números</legend>
        <div className="code-inputs">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(element) => { refs.current[index] = element }}
              aria-label={`Número ${index + 1} do código`}
              disabled={!hasRecoveryContext || submitting}
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              inputMode="numeric"
              maxLength={1}
              pattern="[0-9]*"
              value={digit}
              onChange={(event) => {
                const value = event.target.value.replace(/\D/g, '').slice(-1)
                setDigits((current) => current.map((item, itemIndex) => itemIndex === index ? value : item))
                if (value && index < CODE_SIZE - 1) refs.current[index + 1]?.focus()
                setFeedback('')
              }}
              onKeyDown={(event) => handleKeyDown(index, event)}
              onPaste={handlePaste}
            />
          ))}
        </div>
      </fieldset>

      <p className="code-timer" aria-live="polite">
        {seconds > 0 ? `Expira em 00:${String(seconds).padStart(2, '0')}` : 'Você já pode gerar um novo código.'}
      </p>
      <FeedbackMessage tone={feedback === 'Um novo código foi solicitado.' ? 'success' : 'error'}>{feedback}</FeedbackMessage>
      <Button type="submit" loading={submitting} disabled={!hasRecoveryContext}>Verificar código</Button>
      <Button type="button" variant="secondary" disabled={!hasRecoveryContext || seconds > 0 || submitting} onClick={resendCode}>
        Gerar novo código
      </Button>
      {!hasRecoveryContext ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => navigate(`/recuperar-senha?perfil=${profile.routeSlug}`, { replace: true })}
        >
          Solicitar recuperação
        </Button>
      ) : null}
      <p className="demo-note">Disponível assim que o backend publicar os endpoints de recuperação.</p>
    </form>
  )
}
