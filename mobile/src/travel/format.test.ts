import { shortDate, shortInstant } from './format'

describe('datas', () => {
  it('shortDate lê o texto de um campo de data sem depender do fuso', () => {
    expect(shortDate('2026-10-20')).toBe('20/10/2026')
  })

  // Regressão (revisão M4): cortar o texto do instante mostrava o dia seguinte à noite no Brasil.
  it('shortInstant mostra o dia no fuso do aparelho, não o dia em UTC', () => {
    const instant = '2026-11-20T01:30:00Z'
    const local = new Date(instant)
    const expected = `${String(local.getDate()).padStart(2, '0')}/${String(local.getMonth() + 1).padStart(2, '0')}/${local.getFullYear()}`

    expect(shortInstant(instant)).toBe(expected)
  })
})
