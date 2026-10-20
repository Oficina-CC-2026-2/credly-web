# Credly Mobile — S4-11, S4-13 e S4-14

App Expo 57 / React Native 0.86, exclusivo para colaboradores. Usa API real: não há dados locais de demonstração nem avaliação de política inventada em produção.

## Configuração

Node 22.12+ / npm 10+. Na pasta `mobile/`:

```bash
npm ci
cp .env.example .env
npm start
```

Defina `EXPO_PUBLIC_API_BASE_URL` para a API disponibilizada pela equipe. Android Emulator: `http://10.0.2.2:8000`; iOS Simulator: `http://127.0.0.1:8000`; celular: IP LAN alcançável. A URL pré-assinada emitida pelo backend também precisa apontar para storage alcançável pelo aparelho. Não use credenciais ou dados de produção para validação.

## S4-11 — sessão e navegação

Login reaproveita os contratos `/auth/*`. A sessão consulta `/auth/me` antes de liberar conteúdo. Somente `colaborador` entra no workspace; Admin, Financeiro e Super Admin recebem orientação para o painel Web.

“Manter-me conectado” vem ativado: access/refresh vão para SecureStore, com `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. Desativado, os tokens ficam em memória e não reaparecem ao recriar o app. Logout limpa o armazenamento local antes de solicitar revogação no backend.

Um 401 compartilha um único refresh entre requisições concorrentes. A requisição original é repetida no máximo uma vez. Refresh inválido ou novo 401 após renovação encerra a sessão. Falhas temporárias de rede/5xx preservam os tokens; na reabertura, a interface oferece tentar restaurar sem liberar área protegida. O usuário não recebe acesso offline apenas por ter tokens guardados.

## OpenAPI e geração dos tipos

`openapi/credly-server.json` foi exportado do FastAPI real da branch `merge-Sprint-4`, commit `5cea05352d9fc137b4ad1e8f3f081924797fae6f`, em cópia temporária sem iniciar lifespan, banco ou serviços. A origem e o SHA-256 estão em `openapi/provenance.json`.

```bash
npm --prefix tools/openapi ci --ignore-scripts
npm run api:generate
npm run api:check
```

O CLI `openapi-typescript` 7.13.0 gera `src/api/generated.ts`. O snapshot usa JSON compacto; após o CLI, o printer TypeScript remove apenas os comentários JSDoc para reduzir o tamanho versionado, preservando a AST dos tipos. Não edite esse arquivo manualmente. Os serviços de autenticação, categorias, viagens, upload e criação de despesa usam os tipos gerados nas respostas e nos corpos enviados.

O gerador fica em pacote de ferramentas separado porque requer TypeScript 5; o app mantém seu TypeScript 7 existente. Os dois lockfiles são versionados. Referência: [CLI oficial](https://openapi-ts.dev/cli).

Para atualizar explicitamente a partir de uma API de desenvolvimento autorizada:

```bash
npm run api:generate -- --source=http://127.0.0.1:8000/openapi.json
npm run api:check
npm run typecheck
```

Esse comando atualiza snapshot, origem/hash e tipos; revise o diff e registre o commit do servidor correspondente. Um download com falha não substitui o snapshot. A geração offline não exige servidor executando.

## S4-13 — nota fiscal

1. O app explica o uso da câmera antes de pedir permissão. Negada, a galeria continua disponível; bloqueada, há atalho para configurações.
2. Cancelar a captura/seleção preserva a foto já escolhida. A galeria usa o seletor nativo de imagens; as permissões seguem o provedor do sistema.
3. Converte imagem para JPEG, reduz o lado maior a 2048 px e comprime progressivamente. Rejeita arquivo vazio ou que continue acima de 10 MiB (limite do contrato S4-03).
4. `POST /uploads/receipts` emite ticket; o arquivo segue por PUT direto, com os `required_headers` retornados, incluindo tamanho/tipo assinados. Tokens da API não são enviados ao storage.
5. Mostra percentual real de bytes enviados e sucesso somente após resposta 2xx. Bloqueia toques duplicados e navegação durante a operação; após 60 segundos sem concluir, cancela o envio e permite tentar novamente.
6. Cada retry solicita novo ticket. A foto é preservada na tela; só depois do upload bem-sucedido a `object_key` pode ser associada à despesa. Voltar entre nota/formulário preserva o rascunho em memória.

JPEG, PNG e PDF são formatos aceitos pelo servidor. O fluxo mobile desta história captura/seleciona imagens e normaliza para JPEG; não há seletor de documentos PDF. Não existe fila persistente de despesas/fotos nesta entrega: fechar o processo descarta o rascunho (S4-17 é outro escopo).

## S4-14 — despesa e política

`GET /trips?page=N&page_size=100` consome `{ items, page, page_size, total }`, busca páginas posteriores, remove repetições e seleciona viagens abertas. Paginação inválida gera erro, nunca sucesso vazio. A lista é um seletor mínimo; abertura/detalhe/encerramento continuam nas S4-12/S4-15.

`GET /categories` usa o token para escopo do tenant e exibe apenas categorias ativas. Um 403 é apresentado como acesso não autorizado, sem fallback fictício. O formulário valida categoria existente, valor positivo, calendário real e data a partir do início da viagem. A máscara BRL usa centavos e produz string decimal sem arredondamento em ponto flutuante.

`POST /trips/{id}/expenses` envia categoria, valor, data e, se houver upload concluído, `object_key`/`has_receipt`. O resultado mostra **Conforme**, **Alerta** ou **Violação**, com os motivos reais da API. Não bloqueia uma violação já registrada pelo servidor.

O contrato atual não oferece ao colaborador a regra aplicável de comprovante: `/policies` é restrito a Admin e `/categories` só informa id/nome/ativo. Portanto, antes de salvar existe aviso geral de possível obrigatoriedade; depois, os motivos reais da API indicam a exigência. Não inferimos limites ou regras no cliente. Antecipação específica depende de contrato adicional do backend.

Erros 403/422/429 são exibidos sem limpar os campos. Falhas de rede, 5xx ou resposta de criação inválida deixam o resultado **sem confirmação**: a API não oferece idempotência, então o botão de salvar fica bloqueado nesse rascunho. Confira o registro com o responsável; depois use “Já conferi o registro: voltar às viagens”. Esse botão não presume sucesso nem repete o POST. Não há retry automático desse POST nem promessa de deduplicação entre reinícios do app. Um resultado confirmado remove o formulário da pilha de retorno.

## Integração e pendências

Na `merge-Sprint-4` do servidor, categorias para colaboradores, viagens, despesas, upload e Swagger já existem; não são mais listados como endpoints ausentes. Isso não comprova sua publicação na branch padrão ou em ambiente integrado.

Permanecem dependências: regra antecipada acessível ao colaborador; idempotência/reconciliação de envio ambíguo; verificação de existência/autorização do comprovante no servidor. Veja as evidências e o checklist no [relatório](../docs/sprint-4-s4-11-13-14.md).

## Verificar

```bash
npm run api:check
npm run lint
npm run typecheck
npm test -- --watch=false
npm run export:android
```

Câmera, permissões, Keychain/Keystore e PUT real ao storage exigem validação manual em aparelho. O relatório distingue esses testes dos automatizados.
