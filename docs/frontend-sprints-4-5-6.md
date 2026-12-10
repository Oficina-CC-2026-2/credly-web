# Frontend — continuidade das Sprints 4, 5 e 6

## Base de integração

Esta entrega parte de `merge-Sprint-4` (`241b3e5`). As alterações ficam somente no
`credly-web`; o `credly-server` foi consultado para conferir os contratos. Não é
necessário recomeçar o projeto ou migrar de framework.

- Web: React, TypeScript, Vite e React Router, na raiz.
- App do colaborador: React Native e Expo, em `mobile/`, com instalação própria.
- Identidade: marca existente, azul `#394dce`, azul profundo `#101d6e`, superfícies
  claras, campos arredondados e estados de política com texto e cor.
- Referência visual: [protótipo Credly](https://www.figma.com/design/rWI0qZg6X8Igx2OQvK4hfC/Prot%C3%B3tipo).
  As páginas disponíveis concentram a marca, landing e autenticação. Os fluxos
  novos estendem essa identidade com os critérios do backlog.

## Sprint 4 — tarefas do Lucas

| História | Implementação nesta branch | Validação externa que permanece |
| --- | --- | --- |
| S4-10 | Direção das telas aplicada diretamente ao aplicativo, por orientação do responsável. Marca, espaçamento, contraste, valores em BRL e estados com texto. | Validar o fluxo com o Tech Lead. Não foi criado um novo protótipo navegável no Figma. |
| S4-12 | Viagens abertas primeiro, datas brasileiras, total parcial consultado no detalhe, todas as páginas da API, apresentação de dez cartões por vez, abertura de viagem e estado vazio. | Testar com contas e dados do ambiente de homologação. |
| S4-15 | Miniatura, ampliação e renovação de acesso às notas, abertura de PDF, total geral e por categoria, confirmação com resumo, encerramento e modo de leitura. | Verificar URLs assinadas e PDF no aparelho. |
| S4-16 | Edição pré-preenchida, categoria ativa, valor/data validados, política atualizada pela resposta da API e exclusão confirmada. Ações indisponíveis fora de uma viagem aberta. | Aceite em aparelho físico com o backend integrado. |

O resultado de uma despesa retorna ao detalhe da viagem. Depois de uma gravação,
o botão Voltar do aparelho não retorna ao formulário salvo, evitando reenvio
acidental. Uma exclusão confirmada invalida o detalhe antes de buscar os novos
totais; uma falha dessa leitura não mantém a despesa excluída disponível para
nova exclusão.

O catálogo de categorias vem do tenant da sessão. O frontend não fornece
`tenant_id` nem `user_id` nos corpos de criação/edição. A API continua responsável
pela autorização e pelo isolamento.

## Sprint 5 — painel do gestor

Rotas protegidas para o papel real `admin`:

| Rota | Função |
| --- | --- |
| `/app/admin/aprovacoes` | Kanban com aguardando, em análise, aprovada e rejeitada; filtro por cidade/colaborador e data inicial da viagem. |
| `/app/admin/aprovacoes/:tripId` | Detalhe com despesas, notas privadas, OCR, alertas e decisões por viagem/despesa. |
| `/app/admin/dashboard` | Visão de gastos por categoria e por mês, por data da despesa. |

O painel consulta `/trips`, todas as páginas, e os detalhes em grupos de no máximo
quatro requisições simultâneas. Nomes vêm de `/users`; se essa consulta falhar,
o código do colaborador aparece com um aviso. Não são inventados nomes, totais
ou decisões. A falha de um detalhe impede apresentar um consolidado incompleto
como se estivesse completo.

As decisões usam os contratos do [PR backend #13](https://github.com/Oficina-CC-2026-2/credly-server/pull/13):

- `POST /trips/{id}/approve` e `/reject`;
- `POST /expenses/{id}/approve` e `/reject`;
- rejeição com `{ "reason": "..." }`, de 1 a 500 caracteres;
- confirmação antes de enviar e sucesso apenas depois da resposta da API;
- autoaprovação indisponível no front e sujeita também à autorização do servidor.

**Dependências ainda abertas no servidor:**

1. [PR #12](https://github.com/Oficina-CC-2026-2/credly-server/pull/12) envia a viagem
   encerrada para `aguardando_aprovacao`. A integração atual ainda pode retornar
   `encerrada`; o app aceita ambos os retornos.
2. PR #13 fornece aprovação/rejeição. Sem esses endpoints publicados, a interface
   informa a indisponibilidade e não simula uma decisão.
3. Não foi encontrado um endpoint para transição a `em_analise`. A coluna existe,
   mas só recebe cartões se o servidor retornar esse estado. Não há arraste que
   altere apenas a interface.
4. O OCR consultado em `GET /expenses/{id}/ocr` devolve valor, categoria, data e
   confiança. O contrato atual não fornece o CNPJ do emissor nessa resposta.

Leitura privada de comprovante: `POST /uploads/receipts/read` com `object_key`
no corpo. A URL fica apenas no estado do componente, sem persistência nem logs.
Se expirar ou falhar, uma ação permite pedir outro ticket.

## Sprint 6 — dashboard e acessibilidade

O dashboard soma valores em centavos e agrupa por categoria e mês. O filtro se
aplica à data das despesas; a fila pendente é identificada como fila atual de
todos os períodos. Os gráficos também são tabelas com cabeçalhos e valores,
acessíveis sem depender da cor ou do comprimento das barras.

**S6-06 permanece parcial:** a API não retorna os horários de envio/decisão ou
uma métrica pronta de tempo médio. O campo permanece indisponível até o contrato
existir. Não usar `end_date` como data de aprovação. Para grandes volumes, o
backend deverá fornecer agregações paginadas próprias, em vez de o cliente
consultar os detalhes de todas as viagens.

A S6-14 inclui rótulos, foco visível, confirmação alcançável pelo teclado, retorno
de foco ao cancelar e foco na mensagem de sucesso. Login, Kanban e dashboard têm
testes axe e os pares de cores principais têm testes de contraste. A verificação
local não substitui o aceite com usuários de tecnologias assistivas.

A auditoria WCAG 2.1 AA dessas três telas no Chrome (axe-core em 1280, 640 e
320 px, mais teclado e contraste conferidos à mão) completou a S6-14 com:

- título da aba por tela (`useDocumentTitle`), que volta ao anterior ao sair;
- atalho "Pular para o conteúdo" (`skip-link`) e cabeçalho e menu fora do
  `<main>` em `AppPageLayout`; o logo se anuncia como "Credly, ir para a área
  inicial";
- borda dos campos com 3,35:1 (`--border-input`) e contorno sólido no campo do
  login quando o input está focado;
- "Atualizar" no Kanban e "Atualizar dados" no dashboard usam `aria-disabled`
  durante a recarga, então o foco não se perde.

O Web mantém o access token em memória e o refresh token num cookie `httpOnly`
gravado pelo servidor (`/auth/browser/*`), fora do alcance do JavaScript. Tokens
persistidos por versões antigas em `localStorage` e `sessionStorage` são removidos.
Recarregar a página renova a sessão pelo cookie. O app mantém o armazenamento
seguro já existente e, desde a rotação do refresh token, grava o par novo a cada
renovação.

Financeiro, PIX, integrações bancárias e folha continuam na fase 2. Notificações
in-app, previsão, anonimização e dashboard global não foram declarados entregues
por esta branch.

## Execução e revisão

Web:

```bash
npm ci
npm run dev
npm run typecheck
npm run lint
npm run build
npm run test:run
```

O proxy de desenvolvimento encaminha `/api` para `http://127.0.0.1:8000`.
Use `.env.example` para configurar outro ambiente.

Mobile:

```bash
cd mobile
npm ci
npm run typecheck
npm run lint
npm test -- --watch=false
npx expo export --platform android --output-dir dist
npm start
```

No Windows com inicialização lenta do React Native, a validação local também pode
usar `npm test -- --watch=false --testTimeout=30000`. A dependência explícita do
binário Linux do oxlint foi removida; o pacote escolhe seu binário por plataforma.

O export Android valida o bundle e **não gera um APK instalável**. Ainda é preciso
rodar o app em aparelho e validar câmera/galeria, URLs assinadas, teclado/leitor
de tela e as contas de dois tenants no ambiente integrado.

Os workflows Web e Mobile verificam suas respectivas alterações. Antes do merge,
conferir os checks e executar o roteiro com dados reais autorizados.
