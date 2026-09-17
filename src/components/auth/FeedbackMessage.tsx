import type { ReactNode } from 'react'

type FeedbackMessageProps = {
  tone: 'error' | 'success' | 'info'
  children?: ReactNode
}

export function FeedbackMessage({ tone, children }: FeedbackMessageProps) {
  return (
    <div
      className={`feedback feedback--${tone}${children ? ' feedback--visible' : ''}`}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
    >
      {children ?? '\u00a0'}
    </div>
  )
}
