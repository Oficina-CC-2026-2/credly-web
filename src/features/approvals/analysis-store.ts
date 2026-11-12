// Marcação "em análise" (S5-09): viagens aguardando_aprovacao que o gestor abriu
// para revisar. Fica só no navegador, separada por tenant e por gestor; a decisão
// em si é sempre gravada na API (S5-08).

export type AnalysisStorage = Pick<Storage, 'getItem' | 'setItem'>

export type AnalysisStore = {
  ids(): Set<string>
  mark(tripId: string): void
  unmark(tripId: string): void
  keepOnly(waitingTripIds: readonly string[]): void
}

export function browserAnalysisStorage(): AnalysisStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null // acesso ao localStorage bloqueado pelo navegador
  }
}

export function createAnalysisStore(storage: AnalysisStorage | null, tenantId: string, userId: string): AnalysisStore {
  const key = `credly:s5-09:em-analise:${tenantId}:${userId}`
  let memory = new Set<string>()
  let memoryOnly = storage === null // gravação indisponível: para de reler o armazenamento

  // Relê o armazenamento a cada operação: outra aba pode ter mudado as marcações.
  function current(): Set<string> {
    if (memoryOnly || !storage) return new Set(memory)
    let raw: string | null
    try {
      raw = storage.getItem(key)
    } catch {
      return new Set(memory)
    }
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : []
      memory = new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [])
    } catch {
      memory = new Set() // conteúdo inválido
    }
    return new Set(memory)
  }

  function save(ids: Set<string>) {
    memory = ids
    if (memoryOnly || !storage) return
    try {
      storage.setItem(key, JSON.stringify([...ids]))
    } catch {
      memoryOnly = true // segue em memória enquanto a página estiver aberta
    }
  }

  return {
    ids: current,
    mark(tripId) {
      const ids = current()
      ids.add(tripId)
      save(ids)
    },
    unmark(tripId) {
      const ids = current()
      ids.delete(tripId)
      save(ids)
    },
    keepOnly(waitingTripIds) {
      const valid = new Set(waitingTripIds)
      save(new Set([...current()].filter((id) => valid.has(id))))
    },
  }
}
