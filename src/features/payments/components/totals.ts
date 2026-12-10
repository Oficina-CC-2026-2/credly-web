// Soma valores decimais da API ("150.50") em centavos inteiros, para não acumular erro de ponto
// flutuante; valor que não é número entra como zero.
export function sumAmounts(values: readonly (string | null | undefined)[]): number {
  const cents = values.reduce((sum, value) => {
    const amount = Number(value)
    return sum + (Number.isFinite(amount) ? Math.round(amount * 100) : 0)
  }, 0)
  return cents / 100
}

export const pluralTrips = (count: number) => `${count} ${count === 1 ? 'viagem' : 'viagens'}`
