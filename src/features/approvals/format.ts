const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

// Lê "AAAA-MM-DD" como texto: new Date() trataria como UTC e mostraria o dia
// anterior no fuso de Brasília.
export function formatDate(isoDate: string) {
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year}`
}

export function formatPeriod(start: string, end: string | null) {
  return end ? `${formatDate(start)} a ${formatDate(end)}` : `desde ${formatDate(start)}`
}

// A API devolve Decimal como texto ("120.00").
export function formatCurrency(value: string) {
  return currency.format(Number(value))
}
