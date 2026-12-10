import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  APP_TIME_ZONE, formatDate, formatInstant, formatMonth, formatPeriod, parseInstant, todayIsoDate,
} from './datetime'

// Estes testes valem em qualquer fuso do processo. O vite.config.ts roda este arquivo também com
// TZ=UTC, TZ=Pacific/Kiritimati (UTC+14) e TZ=Pacific/Pago_Pago (UTC-11): se alguma função ler o
// fuso do navegador/CI em vez de America/Sao_Paulo, uma dessas execuções quebra.

afterEach(() => {
  vi.useRealTimers()
})

describe('fuso do painel', () => {
  it('é America/Sao_Paulo', () => {
    expect(APP_TIME_ZONE).toBe('America/Sao_Paulo')
  })
})

describe('formatDate · data pura (sem hora)', () => {
  it('lê o texto e não desloca o dia, em qualquer fuso', () => {
    // new Date('2026-11-20') é meia-noite UTC: em Brasília (ou a oeste de UTC) seria 19/11.
    expect(formatDate('2026-11-20')).toBe('20/11/2026')
    expect(formatDate('2026-01-01')).toBe('01/01/2026')
    expect(formatDate('2026-12-31')).toBe('31/12/2026')
    expect(formatDate('2027-03-01')).toBe('01/03/2027')
  })

  it('devolve o texto original quando não é data', () => {
    expect(formatDate('')).toBe('')
    expect(formatDate('amanhã')).toBe('amanhã')
    expect(formatDate('2026-1-5')).toBe('2026-1-5')
  })
})

describe('formatDate · instante', () => {
  it('um instante vira o dia de Brasília, não o dia UTC nem o do navegador', () => {
    // 01:30Z é 22:30 do dia anterior em Brasília.
    expect(formatDate('2026-11-20T01:30:00Z')).toBe('19/11/2026')
    // 03:00Z é meia-noite em Brasília: já é o dia novo.
    expect(formatDate('2026-11-20T03:00:00Z')).toBe('20/11/2026')
    expect(formatDate('2026-11-20T02:59:59Z')).toBe('19/11/2026')
  })

  it('respeita o offset do texto', () => {
    expect(formatDate('2026-11-20T23:30:00-03:00')).toBe('20/11/2026')
    expect(formatDate('2026-11-21T01:30:00+03:00')).toBe('20/11/2026')
  })
})

describe('formatInstant', () => {
  it('mostra data e hora de Brasília', () => {
    expect(formatInstant('2026-11-05T03:00:00Z')).toMatch(/^05\/11\/2026,? 00:00$/)
    expect(formatInstant('2026-11-30T23:30:00Z')).toMatch(/^30\/11\/2026,? 20:30$/)
    expect(formatInstant('2026-11-20T01:30:00Z')).toMatch(/^19\/11\/2026,? 22:30$/)
  })

  it('aceita fração de segundo e offset', () => {
    expect(formatInstant('2026-11-17T18:30:00.123456+00:00')).toMatch(/^17\/11\/2026,? 15:30$/)
    expect(formatInstant('2026-11-17T15:30:00-03:00')).toMatch(/^17\/11\/2026,? 15:30$/)
  })

  it('trata instante sem offset como UTC, e não como hora do navegador', () => {
    // new Date('2026-11-17T18:30:00') seria lido no fuso local do processo.
    expect(formatInstant('2026-11-17T18:30:00')).toMatch(/^17\/11\/2026,? 15:30$/)
    expect(formatInstant('2026-11-17 18:30:00')).toMatch(/^17\/11\/2026,? 15:30$/)
  })

  it('devolve o texto original quando não é um instante', () => {
    expect(formatInstant('')).toBe('')
    expect(formatInstant('ontem')).toBe('ontem')
    expect(formatInstant('2026-13-45T99:99:00Z')).toBe('2026-13-45T99:99:00Z')
    // Data pura não é instante: não ganha hora inventada.
    expect(formatInstant('2026-11-20')).toBe('2026-11-20')
  })
})

describe('parseInstant', () => {
  it('lê o texto sem offset como UTC', () => {
    expect(parseInstant('2026-11-05T10:00:00')?.toISOString()).toBe('2026-11-05T10:00:00.000Z')
    expect(parseInstant('2026-11-05T10:00:00Z')?.toISOString()).toBe('2026-11-05T10:00:00.000Z')
    expect(parseInstant('2026-11-05T10:00:00-03:00')?.toISOString()).toBe('2026-11-05T13:00:00.000Z')
  })

  it('devolve null para o que não é instante', () => {
    expect(parseInstant('2026-11-05')).toBeNull()
    expect(parseInstant('nada')).toBeNull()
    expect(parseInstant('')).toBeNull()
  })
})

describe('todayIsoDate', () => {
  it('é o dia de Brasília: às 22:30 de 19/11 em Brasília ainda é 19/11, mesmo já sendo 20/11 em UTC', () => {
    expect(todayIsoDate(new Date('2026-11-20T01:30:00Z'))).toBe('2026-11-19')
  })

  it('vira o dia à meia-noite de Brasília, não à de UTC nem à do navegador', () => {
    expect(todayIsoDate(new Date('2026-11-20T02:59:59Z'))).toBe('2026-11-19')
    expect(todayIsoDate(new Date('2026-11-20T03:00:00Z'))).toBe('2026-11-20')
  })

  it('usa o relógio atual por padrão', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'))
    expect(todayIsoDate()).toBe('2026-12-31')
    vi.setSystemTime(new Date('2027-01-01T02:59:00Z'))
    expect(todayIsoDate()).toBe('2026-12-31')
    vi.setSystemTime(new Date('2027-01-01T03:00:00Z'))
    expect(todayIsoDate()).toBe('2027-01-01')
  })
})

describe('formatMonth e formatPeriod', () => {
  it('competência AAAA-MM vira MM/AAAA', () => {
    expect(formatMonth('2026-11')).toBe('11/2026')
    expect(formatMonth('2026-01')).toBe('01/2026')
  })

  it('não confunde outro formato com competência', () => {
    expect(formatMonth('2026-11-20')).toBe('2026-11-20')
    expect(formatMonth('novembro')).toBe('novembro')
  })

  it('período mostra início e fim, ou só o início', () => {
    expect(formatPeriod('2026-10-20', '2026-10-24')).toBe('20/10/2026 a 24/10/2026')
    expect(formatPeriod('2026-10-20', null)).toBe('desde 20/10/2026')
  })
})
