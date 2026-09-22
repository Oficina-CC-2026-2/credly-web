import { forwardRef, useState, type InputHTMLAttributes } from 'react'
import { EyeIcon, EyeOffIcon, LockIcon } from './icons'
import { FormField } from './FormField'

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: string
  error?: string
}

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(
  function PasswordField(props, ref) {
    const [visible, setVisible] = useState(false)

    return (
      <FormField
        {...props}
        ref={ref}
        type={visible ? 'text' : 'password'}
        icon={<LockIcon />}
        trailing={
          <button
            className="password-toggle"
            type="button"
            aria-label={visible ? 'Ocultar senha' : 'Exibir senha'}
            aria-pressed={visible}
            disabled={props.disabled}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        }
      />
    )
  },
)
