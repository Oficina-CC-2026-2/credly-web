import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { useAuth } from '../../auth/use-auth'
import { PolicyReadinessSummary } from '../../policies/components/PolicyReadinessSummary'
import { policyService as defaultPolicyService, type PolicyService } from '../../policies/services/policy-service'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { TenantSettingsForm } from '../../tenants/components/TenantSettingsForm'
import { tenantService, type TenantService } from '../../tenants/services/tenant-service'
import { CategoryManager } from '../categories/CategoryManager'
import { categoryService, type CategoryService } from '../categories/category-service'
import { InvitationManager } from '../invitations/InvitationManager'
import { invitationService, type InvitationService } from '../invitations/invitation-service'
import { onboardingSteps, type OnboardingProgress } from '../onboarding-progress'
import { onboardingService, progressForStep, type OnboardingService, type OnboardingScope } from '../onboarding-service'

type Props = {
  progressService?: OnboardingService
  tenants?: TenantService
  categories?: CategoryService
  policyService?: PolicyService
  invitations?: InvitationService
}

export function OnboardingPage({ progressService = onboardingService, tenants = tenantService, categories = categoryService, policyService = defaultPolicyService, invitations = invitationService }: Props) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [progress, setProgress] = useState<OnboardingProgress | null>(null)
  const [ready, setReady] = useState([false, false, false, true])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const scope = useMemo<OnboardingScope | null>(() => user?.tenantId ? { userId: user.id, tenantId: user.tenantId } : null, [user])
  const currentStep = progress?.currentStepIndex ?? 0
  const isLast = currentStep === onboardingSteps.length - 1
  const announcement = progress?.status === 'completed'
    ? 'Onboarding concluído com sucesso.'
    : `Etapa ${currentStep + 1} de ${onboardingSteps.length}: ${onboardingSteps[currentStep].label}`
  const setCompanyReady = useCallback((value: boolean) => setReady((items) => items.map((item, index) => index === 0 ? value : item)), [])
  const setCategoriesReady = useCallback((value: boolean) => setReady((items) => items.map((item, index) => index === 1 ? value : item)), [])
  const setPolicyReady = useCallback((value: boolean) => setReady((items) => items.map((item, index) => index === 2 ? value : item)), [])

  const load = useCallback(async () => {
    if (!scope) return
    setLoading(true); setError('')
    try {
      const saved = await progressService.load(scope) ?? progressForStep('empresa', 0, [])
      setProgress(saved)
    } catch (reason) { setError(userFacingError(reason)) }
    finally { setLoading(false) }
  }, [progressService, scope])

  useEffect(() => { const timer = globalThis.setTimeout(() => { void load() }, 0); return () => globalThis.clearTimeout(timer) }, [load])
  useEffect(() => {
    if (!progress) return
    headingRef.current?.focus()
  }, [currentStep, progress])

  async function saveStep(index: number, status: OnboardingProgress['status'] = 'in_progress') {
    if (!scope || !progress) return
    const step = onboardingSteps[index]
    const completed = index > currentStep && !progress.completedSteps.includes(onboardingSteps[currentStep].id)
      ? [...progress.completedSteps, onboardingSteps[currentStep].id]
      : progress.completedSteps
    setSaving(true); setError('')
    try {
      const saved = await progressService.save(scope, progressForStep(step.id, index, completed, status))
      setProgress(saved)
    } catch (reason) { setError(userFacingError(reason)) }
    finally { setSaving(false) }
  }

  async function skip() {
    if (scope && progress) await saveStep(currentStep, 'skipped')
    navigate('/app/admin')
  }

  async function complete() {
    if (!scope) return
    setSaving(true); setError('')
    try { setProgress(await progressService.complete(scope)) }
    catch (reason) { setError(userFacingError(reason)) }
    finally { setSaving(false) }
  }

  async function restart() {
    if (!scope) return
    setSaving(true); setError('')
    try { await progressService.reset(scope); setProgress(progressForStep('empresa', 0, [])) }
    catch (reason) { setError(userFacingError(reason)) }
    finally { setSaving(false) }
  }

  return (
    <AppPageLayout eyebrow="Sprint 3 · S3-08" title="Assistente de onboarding" description="Prepare a empresa em quatro etapas e retome de onde parou." actions={<Button type="button" variant="secondary" onClick={() => void skip()} disabled={saving}>Pular por agora</Button>}>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      {loading || !progress ? <section className="panel-state" aria-busy="true"><p role="status">Restaurando seu progresso…</p>{error ? <Button type="button" onClick={() => void load()}>Tentar novamente</Button> : null}</section> : progress.status === 'completed' ? (
        <section className="completion-card" role="status"><span className="completion-card__icon" aria-hidden="true">✓</span><h2>Empresa pronta para começar</h2><p>O onboarding foi concluído. Você pode revisar as configurações ou reiniciar a demonstração.</p><div className="form-actions"><Button type="button" variant="secondary" onClick={() => navigate('/app/admin')}>Ir para o painel</Button><Button type="button" loading={saving} onClick={() => void restart()}>Reiniciar onboarding</Button></div></section>
      ) : (
        <>
          <ol className="stepper" aria-label="Etapas do onboarding">{onboardingSteps.map((step, index) => <li key={step.id} className={index === currentStep ? 'stepper__item stepper__item--active' : progress.completedSteps.includes(step.id) ? 'stepper__item stepper__item--complete' : 'stepper__item'} aria-current={index === currentStep ? 'step' : undefined}><button type="button" disabled={saving || (index > currentStep && !progress.completedSteps.includes(step.id))} onClick={() => void saveStep(index)}><span>{progress.completedSteps.includes(step.id) ? '✓' : index + 1}</span>{step.label}</button></li>)}</ol>
          {onboardingSteps.map((step, index) => (
            <section key={step.id} hidden={index !== currentStep} className="onboarding-step" aria-labelledby={`onboarding-step-${step.id}`}>
              <p className="section-eyebrow">Etapa {index + 1} de {onboardingSteps.length}</p><h2 id={`onboarding-step-${step.id}`} ref={index === currentStep ? headingRef : undefined} tabIndex={-1}>{step.label}</h2>
              {index === 0 ? <TenantSettingsForm service={tenants} onReady={setCompanyReady} /> : null}
              {index === 1 ? <CategoryManager service={categories} compact onReady={setCategoriesReady} /> : null}
              {index === 2 ? <PolicyReadinessSummary service={policyService} onReady={setPolicyReady} /> : null}
              {index === 3 ? <InvitationManager service={invitations} /> : null}
            </section>
          ))}
          <div className="wizard-actions"><Button type="button" variant="secondary" disabled={currentStep === 0 || saving} onClick={() => void saveStep(currentStep - 1)}>Voltar</Button>{isLast ? <Button type="button" loading={saving} onClick={() => void complete()}>Concluir onboarding</Button> : <Button type="button" loading={saving} disabled={!ready[currentStep]} onClick={() => void saveStep(currentStep + 1)}>Salvar e continuar</Button>}</div>
        </>
      )}
    </AppPageLayout>
  )
}
