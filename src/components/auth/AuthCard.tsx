import type { PropsWithChildren } from 'react'

type AuthCardProps = PropsWithChildren<{
  labelledBy: string
}>

export function AuthCard({ labelledBy, children }: AuthCardProps) {
  return (
    <section className="auth-card" aria-labelledby={labelledBy}>
      {children}
    </section>
  )
}
