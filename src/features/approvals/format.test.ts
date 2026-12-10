import { describe, expect, it } from 'vitest'
import { formatCurrency, formatDate, formatDuration, formatInstant, formatMonth, formatPeriod } from './format'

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

  it('mostra traço para valor ausente ou inválido', () => {
    expect(formatCurrency(null)).toBe('—')
    expect(formatCurrency('abc')).toBe('—')
    expect(formatCurrency('1e3')).toBe('—')
  })

  it('timestamp ISO usa só a data e o mês vira MM/AAAA', () => {
    expect(formatDate('2026-11-03T10:00:00Z')).toBe('03/11/2026')
    expect(formatMonth('2026-11')).toBe('11/2026')
  })

  it('instante ISO em UTC vira data e hora no fuso de Brasília', () => {
    expect(formatInstant('2026-11-05T03:00:00Z')).toMatch(/^05\/11\/2026,? 00:00$/)
    expect(formatInstant('2026-11-30T23:30:00Z')).toMatch(/^30\/11\/2026,? 20:30$/)
  })

  // Regressão (revisão M4 e avaliação técnica, "fuso horário inconsistente"): formatDate cortava o
  // texto e, aplicada a um instante, mostrava o dia UTC, que à noite em Brasília é o dia seguinte.
  // Agora um instante vira o dia de Brasília nas duas funções (o conjunto das datas e horas está
  // em src/lib/datetime.test.ts, que roda também em outros fusos).
  it('um instante de 22:30 em Brasília mostra o dia de Brasília, não o dia UTC', () => {
    const instant = '2026-11-20T01:30:00Z'

    expect(formatDate(instant)).toBe('19/11/2026')
    expect(formatInstant(instant)).toMatch(/^19\/11\/2026,? 22:30$/)
  })

  it('formata o tempo de aprovação em minutos, horas ou dias', () => {
    expect(formatDuration(30)).toBe('1 min')
    expect(formatDuration(1800)).toBe('30 min')
    expect(formatDuration(5400)).toBe('1,5 h')
    expect(formatDuration(42000)).toBe('11,7 h')
    expect(formatDuration(3 * 86400)).toBe('3 dias')
  })
})
