# S5-09 — Painel web: Kanban de aprovação

Tela do Admin em `/app/admin/aprovacoes` com as viagens do tenant do token em quatro colunas: aguardando, em análise, aprovado e rejeitado. Consome a API de aprovação e rejeição da S5-08 do credly-server (`feat/s5-08-api-aprovacao`), que depende da S5-07.

## Estrutura

A feature segue o padrão de `src/features/*`: tipos com conversão de DTO, serviço HTTP sobre o `ApiClient`, página com o serviço injetável e testes ao lado do código.

```text
src/features/approvals/
  types.ts                         # DTOs do credly-server e modelo da tela
  approval-board.ts                # colunas, quem pode decidir, motivo da rejeição
  analysis-store.ts                # marcação "em análise" no navegador
  format.ts                        # datas e valores em reais
  services/approval-service.ts     # HttpApprovalService: único serviço de aprovações
  components/TripExpensesTable.tsx
  components/TripDecisionActions.tsx
  screens/ApprovalBoardPage.tsx    # Kanban em /app/admin/aprovacoes
  ApprovalDetail.tsx               # revisão da viagem em /app/admin/aprovacoes/:tripId
  approvals.css
```

`HttpApprovalService` atende o quadro e a tela de revisão (fotos das notas, leitura do OCR e decisão por despesa). Os indicadores do gestor (`GET /analytics/dashboard`) saíram daqui: ficam em `src/features/analytics`, numa tela única em `/app/admin/dashboard` e `/app/financeiro/dashboard` (a rota antiga `/app/admin/dashboard/indicadores` redireciona para ela). O Kanban antigo da Sprint 5 (`ApprovalBoard` e o `service.ts` próprio) foi removido; o detalhe do quadro leva a `ApprovalDetail` pelo link "Ver fotos das notas e dados lidos".

Fora da pasta da feature, só três registros, como nas telas da Sprint 3: a rota em `src/App.tsx`, o link "Aprovações" no menu de `AppPageLayout` e o atalho na home do Admin (`AuthenticatedHomeScreen`).

## Contratos confirmados

| Método e rota | Request | Response | Uso no painel |
| --- | --- | --- | --- |
| `GET /trips?status=&from=&to=&limit=200&offset=0` | — | `{ items, page, page_size, total }` | Uma consulta por status do quadro (`aguardando_aprovacao`, `aprovada`, `rejeitada`), em paralelo, só as 200 mais recentes de cada; `from` e `to` (data de início da viagem) vêm do filtro de período |
| `GET /trips/{trip_id}` | — | `TripDetailResponse` | Despesas, política e total no detalhe |
| `GET /users` | — | `UserResponse[]` | Nome do colaborador no card |
| `POST /trips/{trip_id}/approve` | — | `TripResponse` | Aprovar |
| `POST /trips/{trip_id}/reject` | `{ reason }` (1 a 500 caracteres) | `TripResponse` | Rejeitar |

As chamadas usam o `ApiClient` com `authenticated: true`, que já renova o access token em `POST /auth/browser/refresh` (refresh por cookie `httpOnly`) quando recebe 401.

## Colunas

| Coluna | Viagens |
| --- | --- |
| Aguardando | `aguardando_aprovacao` que o Admin ainda não abriu neste navegador |
| Em análise | `aguardando_aprovacao` que o Admin abriu para revisar |
| Aprovado | `aprovada` |
| Rejeitado | `rejeitada` |

Viagens `aberta` ficam fora do quadro. A migração da S5-07 converte as antigas `encerrada` em `aguardando_aprovacao`.

O credly-server não tem status "em análise". Quando o Admin abre uma viagem aguardando que pode decidir e o detalhe carrega, ela passa para em análise. A marcação fica no navegador (`localStorage`), separada por tenant e por gestor, então outro gestor não a vê. Ela some quando a viagem é decidida, e "Voltar para aguardando" a desfaz. A decisão, ao contrário, é sempre gravada na API.

O `GET /trips` já devolve só as viagens do tenant do token. O quadro confere de novo o `tenant_id` de cada viagem.

O quadro não varre mais o histórico: cada status é uma consulta com `limit=200`, e viagens `aberta` e `encerrada` nem são pedidas. Acima do quadro há um filtro de período ("Início a partir de" e "Início até", validado para a data inicial não passar da final). Se algum status volta com a janela cheia, a tela avisa que mostra as 200 viagens mais recentes e sugere o período para ver as demais. "Atualizar" e a recarga depois de uma decisão mantêm o período escolhido.

## Regras

A tela repete as regras da S5-08 para não oferecer ação que a API recusaria: só `admin` decide, ninguém decide a própria viagem, só viagens aguardando podem ser decididas e a rejeição exige motivo. A API continua sendo quem decide:

- 409 ou 404 (por exemplo, outro gestor decidiu antes) aparece como aviso e o quadro é recarregado;
- quando a renovação da sessão falha, a tela mostra "Sua sessão expirou. Entre novamente para continuar.";
- sem os nomes da equipe (`GET /users` indisponível), o card mostra "Colaborador".

A resposta do detalhe que chega depois de o Admin fechar a viagem ou abrir outra é descartada, e a decisão em andamento de uma viagem não fecha o detalhe de outra nem pode ser enviada duas vezes. Assim, "Aprovar viagem" sempre age sobre a viagem cujo nome está na tela.

O detalhe é mais recente que a lista: se outro gestor já decidiu a viagem, o detalhe mostra a decisão sem oferecer botões e o card muda de coluna. A viagem devolvida pela aprovação ou rejeição é aplicada no quadro na hora, mesmo que a recarga seguinte falhe, e uma lista antiga nunca sobrescreve a mais recente. O diálogo não fecha com clique fora, e Esc não descarta um motivo de rejeição já digitado.

## Como testar

```bash
npm run test:run -- src/features/approvals
```

Com o credly-server da S5-08 em `http://127.0.0.1:8000` e `npm run dev`, entre em `/login/admin-financeiro` com `admin@empresaa.com` e abra "Aprovações" no menu.

## Fora desta história

- Aprovar ou rejeitar despesa por despesa (`POST /expenses/{id}/approve|reject`, da S5-08). O quadro decide a viagem inteira.
