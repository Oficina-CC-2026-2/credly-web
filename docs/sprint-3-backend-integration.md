# Sprint 3 — integração Frontend/Backend

Referência auditada: `credly-server` na ref local `origin/merge`, commit `2ba16fe`. Este documento separa contratos confirmados no código do backend, requisitos do Trello e contratos provisórios isolados no frontend.

## Estado dos contratos

| Tarefa | Funcionalidade | Situação | Serviço no frontend |
| --- | --- | --- | --- |
| S3-03 | Consultar/editar a própria empresa | Provisório; rota ausente no backend | `HttpTenantService` / `MockTenantService` |
| S3-07 | Listar e alterar status de tenants | Provisório; rotas ausentes no backend | `HttpTenantService` / `MockTenantService` |
| S3-08 | Categorias | Provisório; rotas ausentes no backend | `HttpCategoryService` / `MockCategoryService` |
| S3-08 | Convites de usuários | Provisório; rota ausente no backend | `HttpInvitationService` / `MockInvitationService` |
| S3-08 | Progresso do onboarding | Provisório; rotas ausentes no backend | `HttpOnboardingService` / `LocalOnboardingService` |
| S3-15 | Simular política | Provisório; rota e schemas ausentes no backend | `HttpPolicySimulationService` / `MockPolicySimulationService` |
| S3-17 | Políticas e regras | Confirmado e integrado | `HttpPolicyService` / `MockPolicyService` |

Todos os adaptadores usam o `ApiClient` existente, enviam `Authorization: Bearer` por meio da sessão e herdam tratamento central de 401/refresh com uma única repetição. Nenhum DTO provisório é apresentado como contrato já publicado.

## Contratos confirmados — S3-17

Somente `admin` com `tenant_id` válido é autorizado. O tenant vem do token/contexto do backend; o frontend não envia `tenant_id` nas mutações.

| Método e rota | Request | Response | Observações |
| --- | --- | --- | --- |
| `GET /policies` | — | `PolicyResponse[]` | Lista apenas o tenant autenticado |
| `GET /policies/{policy_id}/rules` | — | `RuleResponse[]` | UUID de política na rota |
| `POST /policies/{policy_id}/rules` | `{ category_id, tipo, valor, unidade: "BRL" }` | `201 RuleResponse` | `valor` é decimal positivo ou `null` apenas para categoria não reembolsável |
| `PATCH /policies/{policy_id}/rules/{rule_id}` | subconjunto não vazio do request acima | `RuleResponse` | A API atual executa a atualização publicada pelo contrato |
| `DELETE /policies/{policy_id}/rules/{rule_id}` | — | `204` | Exclusão conforme o contrato atual; exige confirmação visual |

`PolicyResponse`: `id`, `tenant_id`, `nome`, `versao`, `vigente_desde` (`YYYY-MM-DD`) e `ativa`.

`RuleResponse`: `id`, `policy_id`, `category_id`, `tipo`, `valor` decimal ou `null` e `unidade`.

Tipos confirmados: `limite_por_despesa`, `limite_por_dia`, `teto_por_viagem`, `comprovante_obrigatorio` e `categoria_nao_reembolsavel`. A única unidade confirmada é `BRL`. O frontend representa dinheiro como string decimal e não usa ponto flutuante no payload.

## Contratos provisórios aguardando backend

### S3-03 — empresa autenticada

- `GET /tenants/me`
- `PATCH /tenants/me`
- autenticação: Bearer; papel esperado: `admin`;
- isolamento: tenant exclusivamente do token, sem aceitar `tenant_id` em query, rota ou body;
- patch provisório: `{ "name": "Empresa Renomeada" }`;
- resposta provisória: `{ id, name, cnpj, plan, status }`;
- status esperados: `active` e `suspended` (confirmar enum/nomenclatura);
- erros esperados: 401, 403, 404, 409 e 422.

Arquivo de integração: `src/features/tenants/services/tenant-service.ts`. O frontend edita somente `name`; CNPJ, plano e status são sempre somente leitura.

### S3-07 — gestão global de tenants

- `GET /tenants?search={nome-ou-cnpj}`;
- `PATCH /tenants/{tenant_id}/status` com `{ "status": "active" | "suspended" }`;
- autenticação: Bearer; papel exclusivo esperado: `super_admin`;
- resposta provisória: `{ id, name, cnpj, plan, status }`;
- erros esperados: 401, 403, 404, 409 e 422;
- confirmar paginação, nome dos status e se busca é server-side;
- o backend deve definir o efeito da suspensão sobre login, sessões existentes e refresh tokens.

O frontend fornece busca, estados vazio/loading/erro, confirmação de suspensão, bloqueio de clique repetido e atualização visual. Ele não implementa bloqueio de login ou invalidação de token.

### S3-08 — categorias

- `GET /categories`;
- `POST /categories` com `{ "name": "Alimentação" }`;
- `PATCH /categories/{category_id}` com `{ name? }` ou `{ active? }`;
- `DELETE /categories/{category_id}` somente se exclusão for permitida;
- autenticação: Bearer; papel esperado: `admin`; tenant derivado do token;
- resposta provisória: `{ id, name, active }`;
- confirmar se a remoção deve ser física ou somente inativação e quais categorias podem estar vinculadas a regras.

Arquivo: `src/features/onboarding/categories/category-service.ts`.

### S3-08 — convites

- `POST /users/invitations`;
- request provisório: `{ name, email, role }`;
- papéis provisórios disponíveis no formulário: `admin`, `financeiro` e `colaborador`;
- resposta provisória: `{ id, name, email, role, status: "pending" | "sent" }`;
- autenticação: Bearer; papel esperado: `admin`; tenant derivado do token;
- confirmar se a API aceita lote, se `name` é obrigatório e quais papéis o Admin pode convidar;
- erros individuais devem identificar o convite sem expor detalhes internos.

Arquivo: `src/features/onboarding/invitations/invitation-service.ts`.

### S3-08 — progresso

- `GET /onboarding/me`;
- `PATCH /onboarding/me`;
- `POST /onboarding/me/complete`;
- `DELETE /onboarding/me` para reiniciar, se permitido;
- request/response provisório: `{ currentStep, currentStepIndex, completedSteps, status, persistence }`;
- `currentStep`: `empresa`, `categorias`, `politica` ou `usuarios`;
- `status`: `in_progress`, `skipped` ou `completed`;
- autenticação: Bearer; papel esperado: `admin`; usuário e tenant derivados do token;
- confirmar se pular significa apenas pausar ou encerrar, e se reinício é permitido após conclusão.

No modo demo, somente esse progresso não sensível usa `localStorage`, na chave `credly:onboarding:v1:{tenantId}:{userId}`. Nenhum token, e-mail, convite ou formulário é armazenado. Arquivo: `src/features/onboarding/onboarding-service.ts`.

### S3-15 — simulador

- `POST /policies/{policy_id}/simulate`;
- request provisório: `{ category_id, amount, expense_date, description? }`;
- `amount` é string decimal com duas casas; `expense_date` é `YYYY-MM-DD`;
- response provisória: `{ status, reasons, warnings?, violations?, applied_rules? }`;
- status provisórios: `conforme`, `alerta`, `violacao`;
- `applied_rules[]`: `{ id, label, outcome }`;
- autenticação: Bearer; papel esperado no Trello: `admin`;
- a operação deve ser read-only e nunca persistir uma despesa;
- confirmar campos, enums, comportamento para política inativa e códigos de conflito/validação.

Arquivo: `src/features/policies/simulation/policy-simulation-service.ts`. A lógica determinística de demonstração existe apenas no mock, nunca no componente ou adaptador HTTP.

## Seleção de serviço

```env
VITE_API_BASE_URL=/api
VITE_SPRINT3_MODE=api
VITE_DEMO_SCENARIO=success
```

- `api`: adaptadores HTTP; falhas são mostradas e não há fallback automático;
- `demo`: mocks explícitos e aviso visível em todas as páginas da Sprint 3;
- `VITE_DEMO_SCENARIO=error`: força erros dos mocks para demonstrar retry e mensagens.

Para substituir um mock: confirme o contrato, ajuste apenas DTO/mapper do respectivo adaptador se necessário, execute com `VITE_SPRINT3_MODE=api` e rode testes, lint, typecheck e build.

## Checklist para o backend e integração

- [ ] Endpoint implementado
- [ ] Rota confirmada
- [ ] Método confirmado
- [ ] Autenticação confirmada
- [ ] Permissões confirmadas
- [ ] Request compatível
- [ ] Response compatível
- [ ] Erros compatíveis
- [ ] CORS configurado
- [ ] Isolamento por tenant validado
- [ ] Testes do Backend aprovados
- [ ] Mock desativado no Frontend
- [ ] Testes de integração aprovados
- [ ] Fluxo validado manualmente
