import { describe, expect, it } from 'vitest'
import { formatWait } from './wait'

describe('formatWait', () => {
  it.each([
    [1, '1 segundo'],
    [30, '30 segundos'],
    [59.2, '1 minuto'],
    [60, '1 minuto'],
    [61, '2 minutos'],
    [900, '15 minutos'],
    [3600, '1 hora'],
    [3601, '2 horas'],
    [0, '1 segundo'],
  ])('%s s vira "%s"', (seconds, text) => {
    expect(formatWait(seconds)).toBe(text)
  })
})
