import type { CSSProperties, ChangeEvent } from 'react'

type Props = {
  label: string
  value: string
  onChange(value: string): void
  disabled?: boolean
  maximumDate?: string
}

const inputStyle: CSSProperties = {
  minHeight: 48,
  border: '1px solid #cdd2e5',
  borderRadius: 10,
  padding: '0 12px',
  color: '#1f2340',
  background: '#fff',
  fontSize: 15,
  width: '100%',
  boxSizing: 'border-box',
}

export function DateField({ label, value, onChange, disabled = false, maximumDate }: Props) {
  return (
    <input
      aria-label={label}
      type="date"
      value={value}
      max={maximumDate}
      disabled={disabled}
      onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.value)}
      style={inputStyle}
    />
  )
}
