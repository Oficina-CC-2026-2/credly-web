export const onboardingSteps = [
  { id: 'empresa', label: 'Dados da empresa' },
  { id: 'categorias', label: 'Categorias' },
  { id: 'politica', label: 'Política de reembolso' },
  { id: 'usuarios', label: 'Convite de usuários' },
] as const

export type OnboardingStepId = typeof onboardingSteps[number]['id']

export type OnboardingProgress = {
  currentStep: OnboardingStepId
  currentStepIndex: number
  completedSteps: readonly OnboardingStepId[]
  status: 'in_progress' | 'skipped' | 'completed'
  persistence: 'local_demo' | 'api'
}
