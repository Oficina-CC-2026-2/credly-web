import type { PropsWithChildren } from 'react'
import { BrandLogo } from './BrandLogo'
import './auth-components.css'

type AuthLayoutProps = PropsWithChildren<{
  announcement?: string
}>

export function AuthLayout({ children, announcement }: AuthLayoutProps) {
  return (
    <main className="auth-layout">
      <section className="auth-shell" aria-label="Acesso à plataforma Credly">
        <BrandLogo />
        {children}
        {announcement ? (
          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
        ) : null}
      </section>
    </main>
  )
}
