import { describe, expect, it } from 'vitest'
import { sumMoney, toCents } from './money'

describe('soma de valores monetários', () => {
  it('soma Decimal em texto sem erro de ponto flutuante', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(sumMoney(['0.10', '0.20'])).toBe('0.30')
    expect(sumMoney(['1385.00', '1075.00'])).toBe('2460.00')
    expect(sumMoney(['9007199254740993.01', '0.01'])).toBe('9007199254740993.02')
  })

  it('aceita número, valor sem casas e lista vazia', () => {
    expect(sumMoney([12.5, '7', '0.5'])).toBe('20.00')
    expect(sumMoney([])).toBe('0.00')
  })

  it('trata valor negativo e rejeita texto que não é número', () => {
    expect(sumMoney(['-5.25', '2.00'])).toBe('-3.25')
    expect(toCents('abc')).toBeNull()
    expect(sumMoney(['abc', '1.00'])).toBeNull()
    expect(sumMoney(['1e3'])).toBeNull()
  })
})
