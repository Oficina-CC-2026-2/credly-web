export function validIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}
export function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
// Até 12 dígitos em centavos: todas as operações permanecem exatas (sem float).
export function decimalFromDigits(digits: string) {
  if (!/^\d{1,12}$/.test(digits) || !/[1-9]/.test(digits)) return null
  const padded = digits.replace(/^0+/, '').padStart(3, '0')
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`
}
export function formatBrlDigits(digits: string) {
  const decimal = decimalFromDigits(digits) ?? '0.00'
  const [whole, cents] = decimal.split('.')
  return `R$ ${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${cents}`
}
