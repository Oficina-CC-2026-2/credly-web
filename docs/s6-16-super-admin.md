# S6-16 | Dashboard mínimo do Super Admin

A rota `/app/super-admin/dashboard` consome `GET /super-admin/dashboard` pelo ApiClient autenticado. Requer papel `super_admin` no Web e na API. A tela exibe empresas ativas, notas atualmente em falha e viagens por mês.

O contrato é descrito no Swagger da API da Onda 2. O serviço Web usa tipos manuais e valida a estrutura básica da resposta. Falha de rede, autorização ou resposta inválida produz uma mensagem de indisponibilidade e permite nova tentativa.

| Campo | Definição |
| --- | --- |
| active_tenants | Empresas com status ativo no instante da consulta. |
| failed_receipts | Notas atualmente em falhou/erro, uma vez por nota, todo o histórico. |
| trips_by_month | Seis competências incluindo a atual em UTC, pela data de início da viagem, com zeros nos meses vazios. |
| generated_at | Data e hora UTC da consulta. |

Configure `VITE_API_BASE_URL` conforme o README e use uma versão da API que contenha o endpoint e a migration de leitura global `o6f52a98c3d7`. A configuração mantém o fluxo de autenticação da branch Web de integração. Os valores zero só são exibidos quando a API confirma a resposta.

Na verificação de 13/11/2026, instalação limpa, lint, typecheck, 87 testes e build Web passaram. A única correção fora do componente foi remover o argumento não usado do callback Mobile `onSaved`, que bloqueava o lint da base. A instalação reportou avisos de dependências já fixadas no lockfile. O aceite visual e o teste com API publicada permanecem pendentes.

O workflow Web novo foi preservado no patch local output/credly/onda2-web-ci.patch, pois a credencial OAuth conectada não permite publicar workflows. A publicação do código usa o workflow original da base. Os resultados de lint, tipagem, testes e build acima são locais.

## Revisão de 17/11/2026

Consolidada a entrega para main. UI diferencia sessão expirada (login), 403 (sem permissão) e rede/indisponibilidade (retry). Web: 91 testes, lint, tipagem e build aprovados; Mobile da base: 35 testes e exportação Android aprovados. Veja [relatório atualizado](pignata/onda-2-relatorio.md) para dependências e limites de integração/CI. Os números anteriores são históricos.
