import type { BackendRole } from '../auth/types/auth'

// Quem pode o quê em /payments (credly-server). O painel esconde o que a API recusa com 403:
// o usuário não pode descobrir pelo erro.
// - financeiro: cria lote, marca como pago ou falho; lê tudo.
// - admin: leitura (fila, lotes, exportação); não opera pagamento.
// - colaborador: só a situação das próprias viagens (GET /payments/trips), sem lotes nem exportação.
// - super_admin: sem tenant, 403 em tudo.
export const canOperatePayments = (role: BackendRole | null | undefined) => role === 'financeiro'
export const canReadPayments = (role: BackendRole | null | undefined) => role === 'financeiro' || role === 'admin'
