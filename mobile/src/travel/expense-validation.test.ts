import { decimalFromDigits, formatBrlDigits, validIsoDate } from './expense-validation'
it.each([['1', '0.01', 'R$ 0,01'], ['123456', '1234.56', 'R$ 1.234,56'], ['999999999999', '9999999999.99', 'R$ 9.999.999.999,99']])('converte centavos %s sem float', (input, decimal, label) => {
  expect(decimalFromDigits(input)).toBe(decimal)
  expect(formatBrlDigits(input)).toBe(label)
})
it.each(['', '0', '0000', '-1', '1.2', '1000000000000'])('rejeita valor inválido %s', (input) => expect(decimalFromDigits(input)).toBeNull())
it('valida calendário real incluindo ano bissexto', () => {
  expect(validIsoDate('2026-02-30')).toBe(false)
  expect(validIsoDate('2026-02-29')).toBe(false)
  expect(validIsoDate('2028-02-29')).toBe(true)
})
