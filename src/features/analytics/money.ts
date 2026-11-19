// Valores monetários chegam como Decimal em texto ("1385.00"). Somar em centavos inteiros
// (BigInt) mantém o resultado exato, sem passar por ponto flutuante.
export function toCents(value: string | number): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(typeof value === 'number' ? value.toFixed(2) : value.trim())
  if (!match) return null
  const [, sign, whole, fraction = ''] = match
  const cents = BigInt(whole + `${fraction}00`.slice(0, 2))
  return sign ? -cents : cents
}

export function sumMoney(values: Array<string | number>): string | null {
  let total = 0n
  for (const value of values) {
    const cents = toCents(value)
    if (cents === null) return null
    total += cents
  }
  const digits = (total < 0n ? -total : total).toString().padStart(3, '0')
  return `${total < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`
}
