# NFC Manager — Arquitetura

## Contexto
Sistema web responsivo (desktop + celular) para controlar estoque de Placas/Cartões NFC, vendas por vendedor, desempenho e financeiro, com dados persistidos no Supabase.
- **Banco**: migrations SQL versionadas em `supabase/migrations`, aplicadas pelo SQL Editor do Supabase.
- **Frontend**: React + Vite + TypeScript, Tailwind CSS, Radix (diálogos), Recharts, TanStack Query, react-router, date-fns (pt-BR), write-excel-file (exportar Excel) e CSV.
- **Taxas**: % (+ valor fixo opcional) configurável por forma de pagamento, calculada automaticamente em cada pagamento e editável.
- Sem dados fictícios: só são semeadas as categorias, os valores de referência (custo/preço padrão por categoria) e as taxas (0% até o admin configurar). Nenhum produto com quantidade; estoque começa via **inventário inicial**.

---

## 1. Arquitetura do banco de dados

### Diagrama de relações
```
auth.users 1──1 profiles (role: admin | vendedor)
                 │
categories 1──N products 1──1 product_costs (custo, só admin)
                 │
                 ├──N stock_movements N──1 profiles (responsável)
                 │        └──N──1 sales (quando a movimentação vem de venda/cancelamento)
                 │
                 ├──N inventory_count_items N──1 inventory_counts
                 │
sales N──1 profiles (vendedor = auth.uid(), imutável)
  ├──1──N sale_items N──1 products   (snapshots de nome, modelo, preço e custo)
  └──1──N payments  (pagamentos e estornos; taxa calculada por forma)
payment_method_fees (taxa por forma)          expenses N──1 expense_categories (etapa 2)
audit_log (todas as alterações importantes, via trigger genérico)
```

### Enums
- `user_role`: admin, vendedor
- `sale_channel`: online, presencial
- `payment_method`: pix, dinheiro, cartao_credito, cartao_debito, outros
- `payment_status`: pendente, pago, parcial, estornado
- `sale_status`: ativa, cancelada
- `movement_type`: inventario_inicial, entrada, saida, venda, cancelamento_venda, ajuste, perda, avaria
- `payment_kind`: recebimento, estorno

### Tabelas (todas com RLS ativado)
| Tabela | Campos principais | Regras |
|---|---|---|
| `profiles` | id (= auth.users.id), full_name, role, active, phone, created_at | Criado por trigger `on auth.users insert` como vendedor; 1º admin promovido por SQL. |
| `categories` | id, name, default_unit_cost, default_sale_price, active | Seed: Placas NFC (13,00/90,00), Cartões NFC (19,00/120,00) — preenchem o formulário de produto, editáveis por produto. |
| `products` | id, name, model, sku (unique), category_id, description, photo_path, sale_price, stock_qty int **CHECK ≥ 0**, min_stock, active, timestamps | `stock_qty` não pode ser atualizado direto (privilege revogado); só via funções. |
| `product_costs` | product_id PK/FK, unit_cost, updated_at, updated_by | Separado para vendedor nunca ler custo. |
| `stock_movements` | id, product_id, type, quantity (com sinal), balance_after, unit_cost_snapshot, reason (obrigatório), sale_id?, inventory_count_id?, created_by, created_at | Imutável (sem update/delete). Data, horário, responsável e motivo sempre gravados. |
| `inventory_counts` / `inventory_count_items` | contagem: status (rascunho/aplicada), notes, created_by, applied_at / item: product_id, counted_qty, system_qty_at_apply, difference | Aplicar gera movimentações `inventario_inicial`/`ajuste` pela diferença. |
| `sales` | id, sale_number (sequencial), seller_id, customer_name?, channel, payment_method, payment_status, status, subtotal, discount_total, total, cogs_total, notes, cancel_reason, cancelled_by, cancelled_at, created_at | Sem DELETE (trigger bloqueia). `seller_id` sempre `auth.uid()` dentro da função. |
| `sale_items` | id, sale_id, product_id, product_name, product_model, quantity >0, unit_price, discount ≥0, line_total, unit_cost_snapshot, line_cost | Colunas de custo com SELECT revogado para `authenticated`; admin lê via funções de relatório. |
| `payments` | id, sale_id, kind, method, amount, fee_amount, net_amount, paid_at, created_by | Estorno = linha `estorno` negativa. `payment_status` da venda derivado da soma vs total. |
| `payment_method_fees` | method PK, fee_percent, fee_fixed, updated_by | Admin configura. |
| `expense_categories`, `expenses` | descrição, valor, data, categoria, created_by, voided_at/void_reason | Sem exclusão física (anulação com justificativa). |
| `audit_log` | id, table_name, record_id, action, old_data jsonb, new_data jsonb, actor_id, created_at | Trigger em products, product_costs, sales, payments, profiles, fees, expenses. Somente admin lê; ninguém altera. |

### Segurança (RLS + privilégios)
- Helpers `is_admin()` e `current_role()` `SECURITY DEFINER`, `search_path` fixo; usuário inativo = sem acesso.
- **Admin**: leitura total; escrita via funções. **Vendedor**: lê produtos ativos (sem custo) e estoque disponível; lê apenas as próprias `sales`/`sale_items`/`payments`; não lê `profiles` de outros (só o próprio nome), `product_costs`, `stock_movements`, `expenses`, `audit_log`.
- `REVOKE INSERT/UPDATE/DELETE` direto em tabelas de movimento/venda/pagamento para `authenticated`: toda escrita passa por RPCs `SECURITY DEFINER` que validam o papel.
- Frontend só usa `VITE_SUPABASE_URL` + chave anon/publishable (pública por design). Service role só dentro da Edge Function.
- Fotos: bucket Storage `product-photos` (leitura autenticada, escrita só admin via policy).

### Funções RPC (atômicas, uma transação cada)
- `create_sale(items jsonb, customer_name, channel, payment_method, amount_paid, notes)`: trava produtos com `SELECT … FOR UPDATE` em ordem de id (evita deadlock e venda dupla do mesmo item), valida ativo/estoque, usa preço do cadastro (vendedor só informa desconto; admin pode alterar preço), grava venda + itens com snapshots de custo + movimentações `venda` + baixa de estoque + pagamento inicial (se houver) com taxa calculada; deriva `payment_status`. Qualquer falha → rollback total. `CHECK stock_qty ≥ 0` é a última barreira.
- `register_payment(sale_id, amount, method, paid_at)`: admin ou o vendedor dono da venda; não permite exceder o total.
- `cancel_sale(sale_id, reason)` (admin, justificativa obrigatória): devolve estoque (`cancelamento_venda`), gera estornos dos pagamentos, status `cancelada`/`estornado`, audita.
- `stock_entry`, `stock_exit`, `stock_adjust`, `stock_loss` (admin, motivo obrigatório; perda/avaria com custo snapshot).
- `inventory_apply(count_id)` (admin).
- `upsert_product(...)` / `set_product_cost(...)` (admin).
- Relatórios: `dashboard_summary(period)`, `seller_performance(from,to,seller?)`, `financial_summary(from,to)`, `sales_report(filtros…)` — admin vê tudo; vendedor recebe só os próprios números e sem custo/lucro.

### Regras financeiras
- **Faturamento bruto** = Σ total de vendas ativas (preço praticado – descontos).
- **Recebido** = Σ pagamentos líquidos de estornos; **pendente** = faturamento – recebido (venda pendente nunca conta como recebida).
- **CPV** = Σ `line_cost` (custo snapshot no momento da venda).
- **Lucro bruto** = faturamento – CPV. **Lucro líquido estimado** = lucro bruto – taxas – despesas do período.

### Cadastro de vendedores
- Trigger cria `profiles` ao criar usuário no Auth.
- Edge Function `admin-users` (criar vendedor com e-mail/senha provisória, ativar/desativar), verifica JWT de admin e usa service role apenas no servidor. Deploy pelo editor de Edge Functions do Dashboard (instruções no README). Desativar = `active=false` + ban no Auth (vendas preservadas).

---

