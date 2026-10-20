import type { ButtonHTMLAttributes, PropsWithChildren, ReactNode } from 'react'

type ButtonProps = PropsWithChildren<
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary'
    loading?: boolean
    icon?: ReactNode
  }
>

export function Button({
  children,
  variant = 'primary',
  loading = false,
  icon,
  className = '',
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      className={`button button--${variant} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading}
    >
      {loading ? <span className="spinner" aria-hidden="true" /> : icon}
      <span>{loading ? 'Aguarde…' : children}</span>
    </button>
  )
}
