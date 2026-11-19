import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AuthCard } from '../../../components/auth/AuthCard'
import { AuthHeader } from '../../../components/auth/AuthHeader'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { useDocumentTitle } from '../../../components/use-document-title'
import { AcceptInviteForm } from '../components/AcceptInviteForm'
import type { InviteAcceptanceService } from '../services/invite-acceptance-service'

export function AcceptInviteScreen({ service }: { service?: InviteAcceptanceService }) {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''
  useEffect(() => {
    if (!token) return
    const url = new URL(window.location.href)
    url.searchParams.delete('token')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }, [token])
  useDocumentTitle('Ativar conta')

  return (
    <AuthLayout>
      <AuthCard labelledBy="accept-invite-title">
        <AuthHeader
          id="accept-invite-title"
          title="Ative sua conta"
          profile="Convite Credly"
          description="Defina sua senha para começar a usar o Credly."
        />
        <AcceptInviteForm token={token} service={service} />
      </AuthCard>
    </AuthLayout>
  )
}
