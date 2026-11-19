# Guia do Usuário — Credly

Este guia foi elaborado para que **clientes, colaboradores, gestores e administradores** consigam utilizar todas as funcionalidades do sistema Credly de ponta a ponta, sem depender da equipe de desenvolvimento.

---

## 1. Contas de Desenvolvimento (Seed do Backend)

Para subir a API com os dados de exemplo, siga o README do `credly-server`:

```bash
cp .env.example .env && docker compose up -d --build && docker compose --profile seed run --rm seed
```

Depois, rode o painel com `npm run dev` (<http://localhost:5173>). Todas as contas abaixo usam a senha `123456`:

| Papel | E-mail | Onde Acessar | O que pode fazer |
| :--- | :--- | :--- | :--- |
| **Colaborador** | `colaborador@empresaa.com` | App Mobile (viagens e despesas) ou `/login/colaborador` (notificações) | Criar viagens, registrar despesas, tirar foto de notas, enviar para aprovação e ver a decisão. |
| **Gestor / Admin** | `admin@empresaa.com` | Web: `/login/admin-financeiro` | Aprovar ou rejeitar viagens, gerir usuários, políticas e empresa, ver o dashboard de gastos. |
| **Financeiro** | `financeiro@empresaa.com` | Web: `/login/admin-financeiro` | Somente leitura: consultar as viagens da empresa, a decisão do gestor e o dashboard. Não aprova e não há pagamentos. |
| **Super Admin** | `admin@credly.com` | Web: `/login/superadmin` | Cadastrar empresas, convidar o primeiro admin, suspender ou reativar empresas e ver métricas globais. |

A Empresa B (`admin@`, `financeiro@` e `colaborador@empresab.com`) existe para conferir que uma empresa não enxerga os dados da outra.

---

## 2. Guia do Colaborador (Viagens e Prestação de Contas)

O colaborador faz a jornada de viagens e despesas pelo aplicativo mobile. No painel web (`/app/colaborador`) ele só vê a página inicial e as notificações (`/app/notificacoes`), com o aviso de aprovação ou rejeição de cada viagem.

```mermaid
flowchart LR
    A[1. Abrir Viagem] --> B[2. Registrar Despesas]
    B --> C[3. Foto / QR Code]
    C --> D[4. Leitura OCR]
    D --> E{Nota Conforme?}
    E -- Sim --> F[5. Encerrar Viagem]
    E -- Revisar --> G[Correção Manual] --> F
    F --> H[6. Submeter para Aprovação]
```

### Passo 1: Abrir uma nova viagem
1. Faça login com sua conta de colaborador.
2. Na tela inicial de viagens, toque em **"Nova Viagem"**.
3. Preencha a **Cidade de Origem** (ex: *Recife, PE*) e a **Data de Início**.
4. Toque em **"Abrir viagem"**. Sua viagem agora está com status **Aberta** e pronta para receber despesas.

### Passo 2: Registrar uma despesa durante a viagem
1. Toque na viagem aberta para visualizar seus detalhes.
2. Toque no botão **"Registrar despesa nesta viagem"**.
3. Você pode anexar o comprovante de duas formas:
   - **Tirar foto da Nota Fiscal impressa**: use a câmera ou galeria do aparelho.
   - **Ler QR Code da NFC-e**: aponte a câmera para o QR Code da nota fiscal de consumidor. O sistema consulta diretamente a SEFAZ para preencher dados fiscais autênticos.
4. Selecione a **Categoria** (ex: *Alimentação, Transporte, Hospedagem*), informe o **Valor em R$** e a **Data**.
5. Toque em **"Salvar despesa"**.

### Passo 3: Entendendo os Selos de Leitura da Nota (OCR)
Após salvar uma despesa com nota fiscal anexada:
- 🟡 **Processando**: O sistema está lendo o texto da imagem em segundo plano.
- 🟢 **Validado**: A leitura foi concluída com alta confiança e os dados batem com a nota.
- 🟠 **Revisar**: A imagem estava cortada, borrada ou o valor digitado difere do lido pelo OCR.

### Passo 4: Como fazer a Correção Manual de uma Nota
1. Se a nota estiver com o selo **Revisar**, toque no botão **"Conferir dados da nota"**.
2. A tela exibirá a imagem da nota fiscal lado a lado com os dados digitados e a sugestão do OCR.
3. Ajuste os campos necessários (Valor, Categoria ou Data).
4. Toque em **"Confirmar dados"**.
5. O status passará para **Validado** e as políticas da empresa serão reavaliadas instantaneamente.

### Passo 5: Encerrar e Submeter a Viagem
1. Ao final de todos os compromissos da viagem, confira a lista de despesas e os totais acumulados.
2. Toque em **"Encerrar viagem"** e confirme.
3. A viagem passará para o status **Aguardando Aprovação** (somente leitura) e entrará imediatamente na fila do seu gestor.
> *Nota: Não é permitido encerrar viagens caso existam despesas com leitura pendente de conferência.*

---

## 3. Guia do Gestor / Admin (Aprovações e Métricas)

O gestor acessa o painel web em `http://localhost:5173/login/admin-financeiro`.

### 3.1. Painel Kanban de Aprovações (`/app/admin/aprovacoes`)

O Kanban organiza as viagens do seu time em 4 colunas. Cada coluna carrega só o seu status, e as 200 viagens mais recentes de cada um:

1. **Aguardando:** Viagens enviadas pelos colaboradores aguardando primeira análise.
2. **Em análise:** Viagens abertas pelo gestor para conferência detalhada (marcação feita neste navegador).
3. **Aprovadas:** Viagens aprovadas pelo gestor.
4. **Rejeitadas:** Viagens reprovadas com apontamento de motivo.

Use o **filtro de período** acima do quadro ("Início a partir de" e "Início até", pela data de início da viagem) para ver viagens mais antigas ou restringir o quadro a um mês. Quando uma coluna chega ao limite de 200, a tela avisa. **Limpar** volta ao quadro completo.

#### Como avaliar uma viagem:
1. Clique no card da viagem para abrir o **Detalhe da Prestação de Contas**.
2. O sistema exibe:
   - Resumo geral da viagem (colaborador, destino, período e total solicitado).
   - Tabela detalhada de cada despesa com data, categoria, valor e comprovante.
   - **Alertas de Política:** indicação clara se a despesa está *Conforme*, em *Alerta* (ex: valor próximo do teto) ou *Violação* (ex: categoria não reembolsável ou sem comprovante).
   - **Visualização da Nota Fiscal:** clique na nota para abrir a imagem real através de link seguro pré-assinado (S3/MinIO).
3. **Decisão:**
   - **Para Aprovar:** clique em **"Aprovar viagem"** (ação de 1 clique). O card se moverá para a coluna *Aprovadas* e o colaborador receberá uma notificação.
   - **Para Rejeitar:** clique em **"Rejeitar viagem"**. O sistema abrirá um campo obrigatório para você redigir a **Justificativa da Rejeição** (até 500 caracteres). Essa justificativa fica gravada na trilha de auditoria e é enviada ao colaborador.

#### Aprovação em Lote (`/app/admin/aprovacoes/fila`):
Para gestores com alto volume de viagens, a **Fila de aprovação** lista as viagens aguardando, das mais antigas para as mais novas:
- Viagens 100% conformes (sem nenhuma violação de política) exibem uma caixa de seleção.
- Selecione as viagens desejadas e clique em **"Aprovar selecionadas"**; as ignoradas aparecem com o motivo.

---

### 3.2. Dashboard Gerencial e Previsão de Gastos (`/app/admin/dashboard`)

O Dashboard oferece visão analítica consolidada das finanças da sua empresa:

1. **Indicadores de Topo:**
   - **Total Gasto:** soma das despesas aprovadas no período selecionado.
   - **Viagens Aguardando:** volume de processos pendentes de decisão.
   - **Tempo Médio de Aprovação:** métrica calculada entre o envio pelo colaborador e a decisão do gestor.
2. **Gastos por Categoria:**
   - Gráfico de barras e tabela acessível discriminando os custos por Hospedagem, Alimentação, Transporte, Combustível, etc.
3. **Evolução Histórica Mensal:**
   - Comparativo mês a mês dos últimos 6 meses.
4. **Módulo Preditivo com IA / WMA (Média Móvel Ponderada):**
   - Projeção inteligente de despesas para os próximos 3 meses.
   - Utiliza pesos lineares ($1..N$) atribuindo maior relevância aos meses mais recentes, permitindo planejamento orçamentário seguro e antecipação de custos.

---

### 3.3. Simulador de Política (`/app/admin/policies/simulador`)

Testa uma despesa hipotética contra a política, sem registrar nada:

1. Escolha a **política**, a **categoria**, o **valor** e a **data** da despesa.
2. Marque **"Despesa com comprovante anexado"** para testar as regras que exigem comprovante (desmarcado, a despesa é avaliada sem nota).
3. Clique em **"Executar simulação"**. O resultado mostra o status (*Conforme*, *Alerta* ou *Violação*), as **violações** e os **alertas** encontrados e o veredito de cada regra da categoria: **Aprovada**, **Alerta** ou **Violada**. Se a categoria não tem regras na política, a tela avisa.

---

## 4. Guia do Financeiro (somente leitura)

O Financeiro entra em `/login/admin-financeiro` e acompanha os gastos da empresa sem alterar nada:

1. **Viagens da empresa (`/app/financeiro/viagens`):** todas as viagens da empresa, com filtro por status e por período, o gestor que decidiu, a data da decisão e o motivo das rejeições.
2. **Dashboard (`/app/financeiro/dashboard`):** gastos por categoria, evolução mensal e previsão, os mesmos indicadores do gestor.

O Financeiro não aprova nem rejeita viagens (a decisão é do gestor), e o Credly não processa pagamentos nem reembolsos.

---

## 5. Guia do Super Admin (`/app/super-admin/dashboard`)

Destinado aos administradores globais da plataforma Credly (`/login/superadmin`):

1. **Empresas (`/app/super-admin/empresas`):**
   - Cadastro de empresas, edição dos dados e convite do primeiro administrador.
2. **Gestão de Tenants (`/app/super-admin/tenants`):**
   - Consulta de empresas cadastradas.
   - Ações de suspensão temporária e reativação de empresas com auditoria.
3. **Dashboard da Plataforma:**
   - Contagem de empresas ativas vs suspensas.
   - Volume global de viagens criadas por mês.
   - Monitoramento de notas com falha de OCR em toda a infraestrutura.

---

## 6. Dúvidas Frequentes (FAQ)

### Posso aprovar minha própria viagem como gestor?
**Não.** A regra de governança da API impede autoaprovação (`403 Forbidden`). O botão é desabilitado no painel e rejeitado pelo backend para garantir conformidade e integridade contábil.

### O que acontece se o colaborador perder a conexão durante o registro?
O aplicativo mobile não guarda despesas offline: se a conexão cair, a despesa não é registrada e o app mostra o erro. Tente salvar de novo quando a conexão voltar; o login continua guardado de forma segura no aparelho.

### Como garantir que uma empresa não veja dados da outra?
O Credly utiliza isolamento no nível do banco de dados através de **Row Level Security (RLS)** do PostgreSQL. Todas as consultas SQL injetam automaticamente o `tenant_id` derivado do token JWT assinado, impedindo vazamento de dados entre empresas.
