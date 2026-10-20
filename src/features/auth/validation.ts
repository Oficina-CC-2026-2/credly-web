const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type LoginErrors = {
  email?: string
  password?: string
  tenantCnpj?: string
}

export function validateEmail(email: string): string | undefined {
  if (!email.trim()) return 'Informe o e-mail corporativo.'
  if (!EMAIL_PATTERN.test(email.trim())) return 'Informe um e-mail válido.'
  return undefined
}

export function validateLogin(email: string, password: string, tenantCnpj = ''): LoginErrors {
  return {
    email: validateEmail(email),
    password: password ? undefined : 'Informe a senha.',
    tenantCnpj:
      tenantCnpj && !/^\d{14}$/.test(tenantCnpj)
        ? 'Informe os 14 números do CNPJ.'
        : undefined,
  }
}
