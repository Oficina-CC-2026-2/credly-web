import { ApiClient } from '../auth/services/api-client'
import { assertDemoSuccess, demoDelay, isSprint3Demo } from '../sprint3/service-mode'
import type { OnboardingProgress, OnboardingStepId } from './onboarding-progress'

export type OnboardingScope = { userId: string; tenantId: string }
export interface OnboardingService {
  load(scope: OnboardingScope): Promise<OnboardingProgress | null>
  save(scope: OnboardingScope, progress: OnboardingProgress): Promise<OnboardingProgress>
  complete(scope: OnboardingScope): Promise<OnboardingProgress>
  reset(scope: OnboardingScope): Promise<void>
}

type OnboardingApi = Pick<ApiClient, 'request'>
export class HttpOnboardingService implements OnboardingService {
  constructor(private readonly api: OnboardingApi = new ApiClient()) {}
  load(scope: OnboardingScope) { void scope; return this.api.request<OnboardingProgress | null>('/onboarding/me', { authenticated: true }) }
  save(_scope: OnboardingScope, progress: OnboardingProgress) { return this.api.request<OnboardingProgress>('/onboarding/me', { method: 'PATCH', authenticated: true, body: JSON.stringify(progress) }) }
  complete(scope: OnboardingScope) { void scope; return this.api.request<OnboardingProgress>('/onboarding/me/complete', { method: 'POST', authenticated: true }) }
  async reset(scope: OnboardingScope) { void scope; await this.api.request<void>('/onboarding/me', { method: 'DELETE', authenticated: true }) }
}

const storagePrefix = 'credly:onboarding:v1'
function key(scope: OnboardingScope) { return `${storagePrefix}:${scope.tenantId}:${scope.userId}` }
function initialProgress(): OnboardingProgress { return { currentStep: 'empresa', currentStepIndex: 0, completedSteps: [], status: 'in_progress', persistence: 'local_demo' } }
export class LocalOnboardingService implements OnboardingService {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = globalThis.localStorage) {}
  async load(scope: OnboardingScope) { await demoDelay(); assertDemoSuccess(); const stored = this.storage.getItem(key(scope)); return stored ? JSON.parse(stored) as OnboardingProgress : initialProgress() }
  async save(scope: OnboardingScope, progress: OnboardingProgress) { await demoDelay(); assertDemoSuccess(); const saved = { ...progress, persistence: 'local_demo' as const }; this.storage.setItem(key(scope), JSON.stringify(saved)); return saved }
  async complete(scope: OnboardingScope) { const current = await this.load(scope) ?? initialProgress(); return this.save(scope, { ...current, status: 'completed', completedSteps: ['empresa', 'categorias', 'politica', 'usuarios'] }) }
  async reset(scope: OnboardingScope) { await demoDelay(); this.storage.removeItem(key(scope)) }
}

export function progressForStep(step: OnboardingStepId, index: number, completedSteps: readonly OnboardingStepId[], status: OnboardingProgress['status'] = 'in_progress'): OnboardingProgress { return { currentStep: step, currentStepIndex: index, completedSteps, status, persistence: 'local_demo' } }
export const onboardingService: OnboardingService = isSprint3Demo ? new LocalOnboardingService() : new HttpOnboardingService()
