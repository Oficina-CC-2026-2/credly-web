import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react'

type FormFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string
  error?: string
  icon: ReactNode
  trailing?: ReactNode
}

export const FormField = forwardRef<HTMLInputElement, FormFieldProps>(
  function FormField({ label, error, icon, trailing, className = '', ...inputProps }, ref) {
    const id = useId()
    const errorId = `${id}-error`

    return (
      <div className={`form-field ${className}`.trim()}>
        <label htmlFor={id}>{label}</label>
        <div className={`input-shell${error ? ' input-shell--invalid' : ''}`}>
          <span className="input-icon">{icon}</span>
          <input
            {...inputProps}
            id={id}
            ref={ref}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : inputProps['aria-describedby']}
          />
          {trailing}
        </div>
        <p
          className={`field-message${error ? ' field-message--visible' : ''}`}
          id={errorId}
          role={error ? 'alert' : undefined}
        >
          {error ?? '\u00a0'}
        </p>
      </div>
    )
  },
)
