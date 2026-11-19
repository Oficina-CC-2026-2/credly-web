import { describe, expect, it } from 'vitest'
import { formatCnpj, isValidCnpj, onlyDigits } from './cnpj'

describe('cnpj', () => {
  it('valida os dígitos verificadores, com ou sem máscara', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true)
    expect(isValidCnpj('11222333000181')).toBe(true)
    expect(isValidCnpj('11222333000182')).toBe(false)
  })

  it('recusa tamanho errado e dígitos repetidos', () => {
    expect(isValidCnpj('1122233300018')).toBe(false)
    expect(isValidCnpj('11111111111111')).toBe(false)
    expect(isValidCnpj('')).toBe(false)
  })

  it('formata para exibição e extrai só os dígitos', () => {
    expect(formatCnpj('11222333000181')).toBe('11.222.333/0001-81')
    expect(formatCnpj('123')).toBe('123')
    expect(onlyDigits('11.222.333/0001-81')).toBe('11222333000181')
  })
})
