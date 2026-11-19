import { ApiClient } from '../auth/services/api-client'
import { demoFallback, isDemoSession } from '../auth/services/demo-mode'
import type { OnboardingProgress, OnboardingStepId } from './onboarding-progress'

export type OnboardingScope = { userId: string; tenantId: string }
export interface OnboardingService {
  load(scope: OnboardingScope): Promise<OnboardingProgress | null>
  save(scope: OnboardingScope, progress: OnboardingProgress): Promise<OnboardingProgress>
  complete(scope: OnboardingScope): Promise<OnboardingProgress>
  reset(scope: OnboardingScope): Promise<void>
}

type OnboardingApi = Pick<ApiClient, 'request'>

let demoProgress: OnboardingProgress = {
  currentStep: 'empresa',
  currentStepIndex: 0,
  completedSteps: [],
  status: 'in_progress',
  persistence: 'api',
}

export class HttpOnboardingService implements OnboardingService {
  constructor(private readonly api: OnboardingApi = new ApiClient()) {}

  async load(scope: OnboardingScope) {
    void scope
    if (isDemoSession()) {
      return { ...demoProgress }
    }
    try {
      return await this.api.request<OnboardingProgress | null>('/onboarding/me', { authenticated: true })
    } catch (error) {
      return demoFallback(error, () => {
        return { ...demoProgress }
      })
    }
  }

  async save(scope: OnboardingScope, progress: OnboardingProgress) {
    void scope
    if (isDemoSession()) {
      demoProgress = { ...progress }
      return { ...demoProgress }
    }
    try {
      return await this.api.request<OnboardingProgress>('/onboarding/me', { method: 'PATCH', authenticated: true, body: JSON.stringify(progress) })
    } catch (error) {
      return demoFallback(error, () => {
        demoProgress = { ...progress }
        return { ...demoProgress }
      })
    }
  }

  async complete(scope: OnboardingScope) {
    void scope
    if (isDemoSession()) {
      demoProgress = {
        ...demoProgress,
        currentStep: 'usuarios',
        currentStepIndex: 3,
        completedSteps: ['empresa', 'categorias', 'politica', 'usuarios'],
        status: 'completed',
      }
      return { ...demoProgress }
    }
    try {
      return await this.api.request<OnboardingProgress>('/onboarding/me/complete', { method: 'POST', authenticated: true })
    } catch (error) {
      return demoFallback(error, () => {
        demoProgress = {
          ...demoProgress,
          currentStep: 'usuarios',
          currentStepIndex: 3,
          completedSteps: ['empresa', 'categorias', 'politica', 'usuarios'],
          status: 'completed',
        }
        return { ...demoProgress }
      })
    }
  }

  async reset(scope: OnboardingScope) {
    void scope
    if (isDemoSession()) {
      demoProgress = {
        currentStep: 'empresa',
        currentStepIndex: 0,
        completedSteps: [],
        status: 'in_progress',
        persistence: 'api',
      }
      return
    }
    try {
      await this.api.request<void>('/onboarding/me', { method: 'DELETE', authenticated: true })
    } catch (error) {
      return demoFallback(error, () => {
        demoProgress = {
          currentStep: 'empresa',
          currentStepIndex: 0,
          completedSteps: [],
          status: 'in_progress',
          persistence: 'api',
        }
      })
    }
  }
}

export function progressForStep(step: OnboardingStepId, index: number, completedSteps: readonly OnboardingStepId[], status: OnboardingProgress['status'] = 'in_progress'): OnboardingProgress { return { currentStep: step, currentStepIndex: index, completedSteps, status, persistence: 'api' } }
export const onboardingService: OnboardingService = new HttpOnboardingService()
