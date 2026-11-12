import { describe, expect, it } from 'vitest'
import { formatCurrency, formatDate, formatPeriod } from './format'

// Intl usa espaço não separável depois de "R$".
const plain = (text: string) => text.replace(/\u00a0/g, ' ')

describe('S5-09 · formatação', () => {
  it('data da API (AAAA-MM-DD) vira DD/MM/AAAA sem deslocar o dia pelo fuso', () => {
    expect(formatDate('2026-10-20')).toBe('20/10/2026')
    expect(formatDate('2026-01-01')).toBe('01/01/2026')
  })

  it('período mostra início e fim, ou só o início', () => {
    expect(formatPeriod('2026-10-20', '2026-10-24')).toBe('20/10/2026 a 24/10/2026')
    expect(formatPeriod('2026-10-20', null)).toBe('desde 20/10/2026')
  })

  it('valores decimais da API viram reais', () => {
    expect(plain(formatCurrency('1450.00'))).toBe('R$ 1.450,00')
    expect(plain(formatCurrency('75.5'))).toBe('R$ 75,50')
  })
})
