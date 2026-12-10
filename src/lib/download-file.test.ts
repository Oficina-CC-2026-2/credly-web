import { afterEach, describe, expect, it, vi } from 'vitest'
import { filenameFromDisposition, safeFilename, saveFile } from './download-file'

describe('filenameFromDisposition', () => {
  it.each([
    ['attachment; filename="despesas-aprovadas-2026-11-01-2026-11-30.csv"', 'despesas-aprovadas-2026-11-01-2026-11-30.csv'],
    ['attachment; filename=credly-dados-1.json', 'credly-dados-1.json'],
    ["attachment; filename*=UTF-8''relat%C3%B3rio.csv", 'relatório.csv'],
    [null, null],
    ['inline', null],
  ])('%s', (header, expected) => {
    expect(filenameFromDisposition(header)).toBe(expected)
  })
})

describe('safeFilename', () => {
  it('tira separadores de caminho e usa o padrão quando fica vazio', () => {
    expect(safeFilename('../../etc/passwd', 'x.csv')).toBe('.._.._etc_passwd')
    expect(safeFilename('   ', 'x.csv')).toBe('x.csv')
    expect(safeFilename(null, 'x.csv')).toBe('x.csv')
  })
})

describe('saveFile', () => {
  afterEach(() => vi.restoreAllMocks())

  it('cria um link temporário com o nome do arquivo e o libera depois', async () => {
    const createObjectURL = vi.fn(() => 'blob:credly/1')
    const revokeObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const name = saveFile({ blob: new Blob(['a;b']), filename: null, contentType: 'text/csv' }, 'padrao.csv')

    expect(name).toBe('padrao.csv')
    expect(click).toHaveBeenCalledTimes(1)
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:credly/1')
    expect(document.querySelector('a[download]')).toBeNull()
  })
})
