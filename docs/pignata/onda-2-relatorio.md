# Onda 2 — S6-16 Web — Pedro Pignata

Revisão de 17/11/2026. Branch `codex/pignata-onda2-main`, destino `main`. Branch agregadora da sprint: `codex/pignata-sprints-5-6`.

## Escopo e base

Este é o PR Web da Onda 2; S5-06 pertence ao servidor. Onda 1 não altera o Web. A main Web `905174a` está vazia: o diff para main inclui a fundação de `merge-Sprint-4` (`241b3e5`). Foram preservados os commits existentes, sem trazer Kanban, analytics do gestor, fallbacks de demonstração ou infraestrutura de `Prototipo_Final`. Não é possível apresentar somente o componente novo em uma main que não tem a aplicação.

A entrega anterior S6-16 foi preservada a partir de `0b6b030` (PR #9). Este PR a reorganiza para main e acrescenta tratamento específico de falhas e documentação corrigida. Os PRs antigos não foram fechados nem mesclados automaticamente.

API: entrega da Onda 2 no servidor `codex/pignata-onda2-main`, dependente da Onda 1 [PR #27](https://github.com/Oficina-CC-2026-2/credly-server/pull/27). Integrar os PRs do servidor antes de publicar esta tela.

## Implementação por issue

### S6-16 — Dashboard mínimo do Super Admin

- Rota `/app/super-admin/dashboard`, links na área inicial e navegação de Super Admin.
- Consome `GET /super-admin/dashboard` pelo ApiClient autenticado existente; valida payload antes de exibir dados.
- Uma tela com tenants ativos, notas atualmente em falha de OCR e seis competências mensais de viagens. Período e significado das contagens explícitos.
- Indicadores somente após resposta válida; zero real separado de erro. Tabela mensal com caption e cabeçalhos semânticos.
- Guarda exclusiva de `super_admin`; Admin/colaborador/financeiro não chamam o serviço ao acessar a rota diretamente. A API repete essa autorização.
- Novidade desta revisão: sessão expirada oferece login Super Admin; 403 informa falta de permissão sem retry inútil; rede e indisponibilidade permitem nova tentativa. Não gera dados demonstrativos para encobrir falha.
- O parâmetro não utilizado do callback Mobile, removido na entrega anterior para liberar lint, foi preservado. Não foram alteradas funcionalidades Mobile nesta revisão.

### Documentação de sessão

A auditoria confirmou divergência do README: `src/features/auth/services/token-store.ts` persiste access/refresh em localStorage e os restaura, enquanto o documento dizia memória somente. O README agora descreve o código real. O checkbox de persistência Web não é enviado ao serviço e sua mensagem antiga não corresponde ao comportamento; registrado como pendência da frente de autenticação. Esta onda não muda armazenamento/autenticação. SecureStore Mobile é um mecanismo separado.

## Arquivos

`src/features/super-admin/SuperAdminDashboardPage.tsx`, `dashboard-service.ts`, `dashboard.css`, `dashboard.test.tsx`; rotas em `src/App.tsx`, links em `AuthenticatedHomeScreen.tsx` e `AppPageLayout.tsx`; README e docs S6-16. Os DTOs Web são manuais, não declarados como gerados do Swagger.

## Critérios

| Critério | Evidência | Status |
| --- | --- | --- |
| Três indicadores numa tela | Indicadores e série mensal recebidos da API, período e semântica visíveis | Implementado/testado |
| Acesso somente Super Admin | Testes de rota direta e HTTP da API, sem consulta para papéis indevidos | Verificado |
| Loading, zero, rede, 401, 403 e retry | Testes de componente/serviço | Verificado |
| Não simular sucesso | Payload inválido e falhas nunca exibem métricas fictícias | Verificado |
| Integração visual com API publicada | Não executada | Pendente de homologação |

## Comandos e resultados reais

- `npm ci`: passou, 16 alertas de dependências (12 moderados, 4 altos); lockfile preservado.
- `npm run lint`: passou.
- `npm run typecheck`: passou.
- `npm test -- --run`: **91 aprovados**, 10 arquivos.
- `npm run build`: passou, Vite.
- `npm --prefix mobile ci`: primeira tentativa falhou com ECONNRESET; nova tentativa `--prefer-offline` passou. Não alterado lockfile.
- `npm --prefix mobile run lint`, `run typecheck`: passaram.
- `npm --prefix mobile test -- --watch=false`: **35 aprovados**, 6 suítes da base desta branch.
- Em `mobile/`, `npx expo export --platform android --output-dir /tmp/credly-pignata-android-export`: passou.
- Instalação Mobile apontou 12 alertas (8 moderados, 4 altos). Atualização ampla não faz parte da S6-16.
- `git diff --check`: passou.
- API servidor real iniciada com Uvicorn no ambiente local isolado: 200 Super Admin; 401 sem token; 403 demais papéis. Testes de tela usam serviço sintético, não equivalem a navegador ponta a ponta conectado à API.

O workflow existente do Web cobre Mobile, não lint/testes/build Web. Não foi alterado: a credencial GitHub disponível não tem escopo workflow. Resultado remoto será vinculado no PR quando disponível. A exportação Android não comprova execução em aparelho físico.

## Dependências e próximas ondas

- S6-16 não depende de Kanban, dashboard do gestor ou seed de seis meses. API agregada e banco S4 bastam; definições de negócio das métricas devem ser ratificadas.
- S5-06 foi implementada/testada no servidor com motor real. Pipeline completo ainda requer que Lucas conecte worker S5-01 ao extrator/persistência; não assumido como resolvido.
- S6-02 depende da integração oficial S5-08 e S6-06; mantida fora desta entrega. A suíte experimental do servidor PR #24 permanece preservada.
- S6-09 aguarda achados de homologação atribuídos a Pignata.

## Checklist manual

- [ ] Publicar API/migration da Onda 2 após a Onda 1.
- [ ] Validar visualmente o dashboard com API publicada e dois tenants sintéticos.
- [ ] Conferir expiração real, indisponibilidade, zero e bloqueio de rota direta.
- [ ] Ratificar definição das métricas com o time.
- [ ] Homologação em aparelho físico, se for retestada a fundação Mobile, segue pendente.

Inventário de arquivos/branches/commits e limites de análise: `docs/pignata/auditoria-2026-11-17.md` e `inventario-web-2026-11-17.json`. Não houve alteração nos checkouts originais dos outros integrantes.
