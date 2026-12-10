import AsyncStorage from '@react-native-async-storage/async-storage'
import { offlineReferenceCache } from './reference-cache'

const owner = { userId: 'user-1', tenantId: 'tenant-1' }
const trips = [{ id: 'trip-1', origin_city: 'Curitiba', start_date: '2026-10-20', status: 'aberta' as const }]
const categories = [{ id: 'cat-1', name: 'Transporte', active: true }]

beforeEach(async () => { await AsyncStorage.clear() })

describe('offlineReferenceCache', () => {
  it('guarda viagens e categorias por tenant e pessoa', async () => {
    await offlineReferenceCache.saveTrips(owner, trips)
    await offlineReferenceCache.saveCategories(owner, categories)

    expect(await offlineReferenceCache.trips(owner)).toEqual(trips)
    expect(await offlineReferenceCache.categories(owner)).toEqual(categories)
    expect(await offlineReferenceCache.trips({ userId: 'user-2', tenantId: 'tenant-1' })).toEqual([])
    expect(await offlineReferenceCache.categories({ userId: 'user-1', tenantId: 'tenant-2' })).toEqual([])
  })

  it('devolve lista vazia quando não há cópia ou ela está corrompida', async () => {
    expect(await offlineReferenceCache.trips(owner)).toEqual([])
    await AsyncStorage.setItem('@credly/references/v1/tenant-1/user-1/trips', '{quebrado')
    expect(await offlineReferenceCache.trips(owner)).toEqual([])
    await AsyncStorage.setItem('@credly/references/v1/tenant-1/user-1/trips', '{"não":"lista"}')
    expect(await offlineReferenceCache.trips(owner)).toEqual([])
  })
})
