import { ApiClient } from '../auth/services/api-client'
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
  save(scope: OnboardingScope, progress: OnboardingProgress) { void scope; return this.api.request<OnboardingProgress>('/onboarding/me', { method: 'PATCH', authenticated: true, body: JSON.stringify(progress) }) }
  complete(scope: OnboardingScope) { void scope; return this.api.request<OnboardingProgress>('/onboarding/me/complete', { method: 'POST', authenticated: true }) }
  async reset(scope: OnboardingScope) { void scope; await this.api.request<void>('/onboarding/me', { method: 'DELETE', authenticated: true }) }
}

export function progressForStep(step: OnboardingStepId, index: number, completedSteps: readonly OnboardingStepId[], status: OnboardingProgress['status'] = 'in_progress'): OnboardingProgress { return { currentStep: step, currentStepIndex: index, completedSteps, status, persistence: 'api' } }
export const onboardingService: OnboardingService = new HttpOnboardingService()
