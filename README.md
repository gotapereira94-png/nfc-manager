# NFC Manager

Sistema web da **STARTAP** para gestão de **estoque, vendas por vendedor e financeiro** de Placas NFC e Cartões NFC.
React + TypeScript no navegador, Supabase (PostgreSQL + Auth + Storage) como banco e autenticação.

- Arquitetura do banco e regras: [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md)
- Banco: [`supabase/migrations`](supabase/migrations) · Testes: [`supabase/tests`](supabase/tests)

## O que já funciona

**Etapa 1**
- Login individual (admin e vendedor) com permissões aplicadas no banco (RLS em todas as tabelas).
- Produtos: nome, modelo, SKU, categoria, descrição, foto, custo, preço, estoque mínimo, ativo/inativo.
  Categorias iniciais **Placas NFC** (R$ 13,00 / R$ 90,00) e **Cartões NFC** (R$ 19,00 / R$ 120,00) como valores de referência editáveis.
- Estoque: entrada (com atualização opcional de custo), saída, perda, avaria, ajuste, histórico com data/hora, responsável e motivo, alertas de mínimo.
- **Inventário inicial por contagem física** (nenhuma quantidade vem pré-cadastrada).
- Venda rápida pelo celular: baixa de estoque e registro da venda na mesma transação, com bloqueio de linha — dois vendedores não conseguem vender a mesma última unidade; estoque nunca fica negativo.
- A venda é sempre atribuída a quem está logado (o vendedor não consegue escolher outro nome).
- Recebimentos parciais, estorno de pagamento e cancelamento de venda com justificativa (devolve o estoque e estorna os valores). Vendas nunca são excluídas.
- Dashboard administrativo e painel "Meu desempenho" do vendedor.

**Etapa 2**
- Financeiro: faturamento × recebido × pendente, CPV, taxas por forma de pagamento, despesas operacionais, lucro bruto e lucro líquido estimado, demonstrativo mensal e contas a receber.
- Ranking e painel individual de cada vendedor.
- Relatórios por período, produto, modelo, vendedor, forma de pagamento, canal e status, exportáveis em Excel e CSV.
- Auditoria: histórico imutável de alterações (quem, quando, antes/depois).

## O vendedor NÃO pode
Editar custos ou produtos, alterar estoque manualmente, ver custos/lucros, ver o financeiro geral, ver vendas ou dados de outros vendedores, cancelar vendas. Isso é garantido pelo banco, não só pela tela.

---

## Instalação

### 1. Criar o projeto no Supabase
1. Crie um projeto em [supabase.com](https://supabase.com) (região São Paulo, se disponível).
2. Em **Authentication → Sign In / Providers → Email**, mantenha o e-mail habilitado e **desative "Allow new users to sign up"** (somente o administrador cria contas).

### 2. Criar o banco
No **SQL Editor**, abra uma nova query para cada arquivo, cole o conteúdo e execute **nesta ordem**:

1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_security.sql`
3. `supabase/migrations/0003_functions.sql`
4. `supabase/migrations/0004_audit.sql`
5. `supabase/migrations/0005_reports.sql`
6. `supabase/migrations/0006_finance_reports.sql`

> Não execute nada da pasta `supabase/tests` no Supabase — é apenas para testes locais.

### 3. Criar o primeiro administrador
1. **Authentication → Users → Add user → Create new user**: informe seu e-mail e senha e marque *Auto Confirm User*.
2. No SQL Editor, abra `supabase/migrations/bootstrap_admin.sql`, troque `SEU-EMAIL@exemplo.com` pelo seu e-mail e execute.

### 4. Publicar a função de gestão de usuários (para criar vendedores pelo sistema)
A criação de logins precisa da *service role key*, que **nunca** vai para o navegador; ela roda numa Edge Function.

- Pelo painel: **Edge Functions → Deploy a new function → Via Editor**, nome **`admin-users`**, cole o conteúdo de `supabase/functions/admin-users/index.ts` e publique.
- Ou pela CLI: `supabase functions deploy admin-users`

As variáveis `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já são fornecidas automaticamente pelo Supabase à função.
Sem a função, você ainda pode criar vendedores em **Authentication → Users → Add user** (eles entram automaticamente como vendedores).

### 5. Rodar o sistema
Requer Node.js 20+.

```bash
npm install
```

```bash
cp .env.example .env
```

Edite `.env` com os dados de **Project Settings → API**: `VITE_SUPABASE_URL` e a chave **anon/publishable** (`VITE_SUPABASE_ANON_KEY`). Essa chave é pública por design; a proteção é feita pelas políticas RLS. **Nunca use a service_role key no `.env` do frontend.**

```bash
npm run dev
```

### 6. Publicar na internet (GitHub Pages — gratuito)
A publicação é automática a cada envio para a branch `main` (`.github/workflows/deploy.yml`).
1. No repositório do GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → aba Variables → New repository variable**, crie:
   - `VITE_SUPABASE_URL` = URL do projeto (ex.: `https://abcd.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` = chave **anon/publishable** (nunca a service_role)
3. Em **Actions → Publicar no GitHub Pages → Run workflow** (ou envie qualquer alteração para `main`).
4. O link fica em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

Também funciona na Vercel ou Netlify (build `npm run build`, pasta `dist`, mesmas duas variáveis).

## Primeiros passos no sistema
1. **Configurações**: ajuste as taxas de cada forma de pagamento (começam em 0%) e as categorias de despesas.
2. **Produtos**: cadastre cada modelo (o custo e o preço da categoria são sugeridos e podem ser alterados).
3. **Inventário → Nova contagem**: faça a contagem física, digite as quantidades por modelo e clique em *Aplicar ao estoque*.
4. **Vendedores → Novo vendedor**: crie o login de cada vendedor e envie e-mail + senha provisória (ele pode trocar em *Minha conta*).
5. Os vendedores registram as vendas em **Nova venda** (pelo celular ou computador).

## Regras de cálculo
| Indicador | Cálculo |
|---|---|
| Faturamento | Soma do total das vendas ativas (preço praticado − descontos), pela data da venda |
| Recebido | Recebimentos − estornos, pela data do pagamento. Venda pendente **não** conta |
| A receber | Total das vendas ativas − valores recebidos |
| CPV | Custo unitário do produto **no momento da venda** × quantidade |
| Lucro bruto | Faturamento − CPV |
| Lucro líquido estimado | Lucro bruto − taxas de pagamento − despesas operacionais do período |

Datas são agrupadas no fuso America/São_Paulo.

## Testes do banco (desenvolvimento)
Com um PostgreSQL 15+ local:

```bash
createdb nfc_test
```

```bash
for f in supabase/tests/00_supabase_stub.sql supabase/migrations/000*.sql supabase/tests/01_integrity.sql; do psql -v ON_ERROR_STOP=1 -d nfc_test -f "$f" || break; done
```

```bash
DB=nfc_test ./supabase/tests/02_concurrency.sh
```

Os testes cobrem: baixa de estoque atômica, venda acima do estoque sem resíduos, disputa concorrente pela última unidade, isolamento entre vendedores, bloqueio de custos e financeiro para vendedores, imutabilidade de vendas/movimentações, cancelamento com devolução e estorno, cálculos de faturamento, recebido, CPV e lucros.
