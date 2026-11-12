import { describe, expect, it } from 'vitest'
import { createAnalysisStore, type AnalysisStorage } from './analysis-store'

function memoryStorage(): AnalysisStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
  }
}

describe('S5-09 · marcação "em análise"', () => {
  it('começa sem viagens em análise', () => {
    expect([...createAnalysisStore(memoryStorage(), 'tenant-a', 'gestor-1').ids()]).toEqual([])
  })

  it('marca e desmarca uma viagem', () => {
    const store = createAnalysisStore(memoryStorage(), 'tenant-a', 'gestor-1')
    store.mark('t1')
    expect(store.ids().has('t1')).toBe(true)
    store.unmark('t1')
    expect(store.ids().has('t1')).toBe(false)
  })

  it('a marcação sobrevive a recarregar a página', () => {
    const storage = memoryStorage()
    createAnalysisStore(storage, 'tenant-a', 'gestor-1').mark('t1')
    expect(createAnalysisStore(storage, 'tenant-a', 'gestor-1').ids().has('t1')).toBe(true)
  })

  it('cada tenant tem as próprias marcações', () => {
    const storage = memoryStorage()
    createAnalysisStore(storage, 'tenant-a', 'gestor-1').mark('t1')
    expect(createAnalysisStore(storage, 'tenant-b', 'gestor-1').ids().has('t1')).toBe(false)
  })

  it('cada gestor tem as próprias marcações', () => {
    const storage = memoryStorage()
    createAnalysisStore(storage, 'tenant-a', 'gestor-1').mark('t1')
    expect(createAnalysisStore(storage, 'tenant-a', 'gestor-2').ids().has('t1')).toBe(false)
  })

  it('descarta marcações de viagens que não estão mais aguardando', () => {
    const storage = memoryStorage()
    const store = createAnalysisStore(storage, 'tenant-a', 'gestor-1')
    store.mark('t1'); store.mark('t2')
    store.keepOnly(['t2', 't3'])
    expect([...createAnalysisStore(storage, 'tenant-a', 'gestor-1').ids()]).toEqual(['t2'])
  })

  it('duas abas abertas não apagam a marcação uma da outra', () => {
    const storage = memoryStorage()
    const tabA = createAnalysisStore(storage, 'tenant-a', 'gestor-1')
    const tabB = createAnalysisStore(storage, 'tenant-a', 'gestor-1')
    tabA.mark('t1'); tabB.mark('t2')
    expect([...createAnalysisStore(storage, 'tenant-a', 'gestor-1').ids()].sort()).toEqual(['t1', 't2'])
  })

  it('ignora conteúdo inválido no armazenamento', () => {
    const storage = memoryStorage()
    storage.setItem('credly:s5-09:em-analise:tenant-a:gestor-1', '{não é json')
    expect([...createAnalysisStore(storage, 'tenant-a', 'gestor-1').ids()]).toEqual([])
  })

  it('segue em memória quando o navegador bloqueia o armazenamento', () => {
    const blocked: AnalysisStorage = {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('SecurityError') },
    }
    const store = createAnalysisStore(blocked, 'tenant-a', 'gestor-1')
    store.mark('t1')
    expect(store.ids().has('t1')).toBe(true)
  })

  it('segue em memória quando só a gravação falha (cota cheia)', () => {
    const full: AnalysisStorage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') } }
    const store = createAnalysisStore(full, 'tenant-a', 'gestor-1')
    store.mark('t1')
    expect(store.ids().has('t1')).toBe(true)
  })

  it('funciona sem armazenamento disponível', () => {
    const store = createAnalysisStore(null, 'tenant-a', 'gestor-1')
    store.mark('t1')
    expect(store.ids().has('t1')).toBe(true)
  })
})
