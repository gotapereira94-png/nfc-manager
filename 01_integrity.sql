-- Testes de integridade e permissões (rodar localmente, após 00_supabase_stub.sql e migrations).
-- Qualquer falha aborta com ON_ERROR_STOP.
\set ON_ERROR_STOP 1
\set admin   '''aaaaaaaa-0000-0000-0000-000000000001'''
\set seller1 '''bbbbbbbb-0000-0000-0000-000000000001'''
\set seller2 '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Assertivas
create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok: %', msg; end $$;
create or replace function pg_temp.expect_error(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then raise notice 'ok (erro esperado): % -> %', msg, sqlerrm; return; end;
  raise exception 'FALHOU (deveria dar erro): %', msg;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------- Usuários ----------
insert into auth.users (id, email, raw_user_meta_data) values
  (:admin,   'admin@teste.local',  '{"full_name":"Admin"}'),
  (:seller1, 'v1@teste.local',     '{"full_name":"Vendedor Um", "role":"admin"}'),  -- tentativa de se tornar admin via metadados
  (:seller2, 'v2@teste.local',     '{"full_name":"Vendedor Dois"}');
select pg_temp.assert((select role from profiles where id = :seller1) = 'vendedor', 'metadados não concedem papel admin');
update profiles set role = 'admin' where id = :admin;

-- ---------- Admin: produtos e inventário inicial ----------
set role authenticated;
select set_config('request.jwt.claim.sub', :admin, false);

select set_config('t.placa', upsert_product(null, 'Placa NFC Google', 'PG-01', 'pg-01',
  (select id from categories where name = 'Placas NFC'), 'Placa de avaliação', null, 13, 90, 2, true)::text, false);
select set_config('t.cartao', upsert_product(null, 'Cartão NFC Preto', 'CP-01', 'cp-01',
  (select id from categories where name = 'Cartões NFC'), null, null, 19, 120, 1, true)::text, false);
select pg_temp.assert((select sku from products where id = current_setting('t.placa')::uuid) = 'PG-01', 'SKU normalizado');
select pg_temp.assert((select stock_qty from products where id = current_setting('t.placa')::uuid) = 0, 'produto nasce sem estoque');

select set_config('t.count', inventory_create('Contagem inicial')::text, false);
select inventory_set_item(current_setting('t.count')::uuid, current_setting('t.placa')::uuid, 10);
select inventory_set_item(current_setting('t.count')::uuid, current_setting('t.cartao')::uuid, 1);
select pg_temp.assert(inventory_apply(current_setting('t.count')::uuid) = 2, 'inventário aplicado em 2 produtos');
select pg_temp.assert((select stock_qty from products where id = current_setting('t.placa')::uuid) = 10, 'saldo após inventário = 10');
select pg_temp.assert((select count(*) from stock_movements where type = 'inventario_inicial') = 2, 'movimentações de inventário inicial');
select pg_temp.expect_error($$select inventory_apply('$$ || current_setting('t.count') || $$')$$, 'contagem não reaplica');

select stock_register(current_setting('t.placa')::uuid, 'entrada', 5, 'Compra fornecedor', 12.50);
select pg_temp.assert((select unit_cost from product_costs where product_id = current_setting('t.placa')::uuid) = 12.50, 'entrada atualiza custo');
select stock_register(current_setting('t.placa')::uuid, 'avaria', 1, 'Placa quebrada');
select pg_temp.assert((select stock_qty from products where id = current_setting('t.placa')::uuid) = 14, 'saldo = 10 + 5 - 1');
select pg_temp.expect_error($$select stock_register('$$ || current_setting('t.placa') || $$', 'perda', 999, 'x')$$, 'perda maior que saldo');
select pg_temp.expect_error($$select stock_register('$$ || current_setting('t.placa') || $$', 'entrada', 1, '  ')$$, 'motivo obrigatório');
update payment_method_fees set fee_percent = 4.99 where method = 'cartao_credito';

-- ---------- Vendedor 1: venda ----------
select set_config('request.jwt.claim.sub', :seller1, false);
select set_config('t.sale1', create_sale(
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.placa'), 'quantity', 3, 'discount', 20, 'unit_price', 1)),
  'presencial', 'cartao_credito', 100, 'Cliente A', null)::text, false);

select pg_temp.assert((select seller_id from sales where id = current_setting('t.sale1')::uuid) = :seller1, 'venda atribuída ao próprio vendedor');
select pg_temp.assert((select total from sales where id = current_setting('t.sale1')::uuid) = 250, 'preço do cadastro (override ignorado): 3x90-20 = 250');
select pg_temp.assert((select payment_status from sales where id = current_setting('t.sale1')::uuid) = 'parcial', 'pagamento parcial');
select pg_temp.assert((select stock_qty from products where id = current_setting('t.placa')::uuid) = 11, 'baixa automática do estoque');
select pg_temp.assert((select fee_amount from payments where sale_id = current_setting('t.sale1')::uuid) = 4.99, 'taxa calculada 4,99%');

-- Venda acima do estoque: falha sem deixar resíduos
select pg_temp.expect_error($$select create_sale('[{"product_id":"$$ || current_setting('t.placa') || $$","quantity":1},{"product_id":"$$ || current_setting('t.cartao') || $$","quantity":2}]', 'online', 'pix')$$, 'venda acima do estoque');
select pg_temp.assert((select count(*) from sales) = 1, 'nenhuma venda parcial gravada');
select pg_temp.assert((select stock_qty from products where id = current_setting('t.placa')::uuid) = 11, 'estoque intacto após falha');
select pg_temp.expect_error($$select create_sale('[{"product_id":"$$ || current_setting('t.placa') || $$","quantity":1}]', 'online', 'pix', 500)$$, 'pagamento maior que total');

-- Permissões do vendedor
select pg_temp.expect_error($$update products set stock_qty = 999$$, 'vendedor não altera estoque direto');
select pg_temp.expect_error($$update products set sale_price = 1$$, 'vendedor não altera produto');
select pg_temp.expect_error($$insert into sales (seller_id, channel, payment_method, subtotal, total, created_by) values ('bbbbbbbb-0000-0000-0000-000000000002','online','pix',1,1,'bbbbbbbb-0000-0000-0000-000000000002')$$, 'vendedor não insere venda direto');
select pg_temp.expect_error($$select line_cost from sale_items$$, 'vendedor não lê custo do item');
select pg_temp.expect_error($$select cogs_total from sales$$, 'vendedor não lê CPV');
select pg_temp.expect_error($$select stock_register('$$ || current_setting('t.placa') || $$', 'entrada', 1, 'x')$$, 'vendedor não movimenta estoque');
select pg_temp.expect_error($$select dashboard_summary()$$, 'vendedor não acessa dashboard geral');
select pg_temp.expect_error($$select cancel_sale('$$ || current_setting('t.sale1') || $$', 'x')$$, 'vendedor não cancela');
select pg_temp.expect_error($$select seller_summary('bbbbbbbb-0000-0000-0000-000000000002')$$, 'vendedor não vê outro vendedor');
select pg_temp.expect_error($$update profiles set role = 'admin' where id = 'bbbbbbbb-0000-0000-0000-000000000001'$$, 'vendedor não muda o próprio papel');
select pg_temp.assert((select count(*) from product_costs) = 0, 'vendedor não vê custos');
select pg_temp.assert((select count(*) from stock_movements) = 0, 'vendedor não vê movimentações');
select pg_temp.assert((select count(*) from profiles) = 1, 'vendedor só vê o próprio perfil');
select pg_temp.assert((select count(*) from products) = 2, 'vendedor vê produtos ativos');
select pg_temp.assert((seller_summary() -> 'period' ->> 'revenue')::numeric = 250, 'resumo do próprio vendedor');
select pg_temp.assert((seller_summary() -> 'period' ? 'gross_profit') = false, 'resumo do vendedor sem lucro');

-- Vendedor registra o restante do pagamento da própria venda
select register_payment(current_setting('t.sale1')::uuid, 150, 'pix');
select pg_temp.assert((select payment_status from sales where id = current_setting('t.sale1')::uuid) = 'pago', 'venda quitada');
select pg_temp.expect_error($$select register_payment('$$ || current_setting('t.sale1') || $$', 1, 'pix')$$, 'pagamento acima do total');

-- ---------- Vendedor 2: isolamento ----------
select set_config('request.jwt.claim.sub', :seller2, false);
select pg_temp.assert((select count(*) from sales) = 0, 'vendedor 2 não vê vendas do vendedor 1');
select pg_temp.assert((select count(*) from payments) = 0, 'vendedor 2 não vê pagamentos alheios');
select pg_temp.expect_error($$select register_payment('$$ || current_setting('t.sale1') || $$', 1, 'pix')$$, 'vendedor 2 não paga venda alheia');
select set_config('t.sale2', create_sale(
  jsonb_build_array(jsonb_build_object('product_id', current_setting('t.cartao'), 'quantity', 1)),
  'online', 'pix', 0, null, null)::text, false);
select pg_temp.assert((select payment_status from sales where id = current_setting('t.sale2')::uuid) = 'pendente', 'venda pendente');

-- ---------- Admin: indicadores, cancelamento ----------
select set_config('request.jwt.claim.sub', :admin, false);
select pg_temp.assert((dashboard_summary() -> 'period' ->> 'revenue')::numeric = 370, 'faturamento = 250 + 120');
select pg_temp.assert((dashboard_summary() -> 'period' ->> 'received')::numeric = 250, 'recebido não inclui venda pendente');
select pg_temp.assert((dashboard_summary() ->> 'pending_total')::numeric = 120, 'pendente = 120');
select pg_temp.assert((dashboard_summary() -> 'period' ->> 'cogs')::numeric = 3 * 12.50 + 19, 'CPV pelo custo snapshot');
select pg_temp.assert((dashboard_summary() -> 'period' ->> 'gross_profit')::numeric = 370 - 56.50, 'lucro bruto');
select pg_temp.assert(jsonb_array_length(dashboard_summary() -> 'low_stock') = 1, 'alerta de estoque baixo (cartão zerado)');
select expense_save(null, null, 'Embalagens', 30, (now() at time zone 'America/Sao_Paulo')::date, null);
select pg_temp.assert((dashboard_summary() -> 'period' ->> 'net_profit')::numeric = 370 - 56.50 - 4.99 - 30, 'lucro líquido = bruto - taxas - despesas');
select pg_temp.assert((select count(*) from seller_ranking()) = 2, 'ranking com 2 vendedores');

select cancel_sale(current_setting('t.sale1')::uuid, 'Cliente desistiu');
select pg_temp.assert((select status from sales where id = current_setting('t.sale1')::uuid) = 'cancelada', 'venda cancelada');
select pg_temp.assert((select payment_status from sales where id = current_setting('t.sale1')::uuid) = 'estornado', 'pagamentos estornados');
select pg_temp.assert((select coalesce(sum(amount),0) from payments where sale_id = current_setting('t.sale1')::uuid) = 0, 'estornos zeram recebido');
select pg_temp.assert((select stock_qty from products where id = current_setting('t.placa')::uuid) = 14, 'estoque devolvido');
select pg_temp.assert((select count(*) from stock_movements where type = 'cancelamento_venda') = 1, 'movimentação de cancelamento');
select pg_temp.expect_error($$select cancel_sale('$$ || current_setting('t.sale1') || $$', 'de novo')$$, 'não cancela duas vezes');
select pg_temp.assert((dashboard_summary() -> 'period' ->> 'revenue')::numeric = 120, 'cancelada sai do faturamento');
select pg_temp.expect_error($$select admin_update_user('aaaaaaaa-0000-0000-0000-000000000001', 'Admin', null, 'vendedor', true)$$, 'admin não remove o próprio acesso');

-- Vendedor desativado perde acesso
select admin_update_user(:seller2, 'Vendedor Dois', null, 'vendedor', false);
select set_config('request.jwt.claim.sub', :seller2, false);
select pg_temp.assert((select count(*) from products) = 0, 'inativo não lê produtos');
select pg_temp.expect_error($$select create_sale('[{"product_id":"$$ || current_setting('t.placa') || $$","quantity":1}]', 'online', 'pix')$$, 'inativo não vende');

-- ---------- Imutabilidade (mesmo como superusuário) ----------
reset role;
select pg_temp.expect_error($$delete from sales$$, 'vendas não podem ser excluídas');
select pg_temp.expect_error($$update sales set total = 1, subtotal = 1, discount_total = 0$$, 'valores da venda imutáveis');
select pg_temp.expect_error($$delete from stock_movements$$, 'movimentações imutáveis');
select pg_temp.expect_error($$update products set stock_qty = -1$$, 'estoque nunca negativo');
select pg_temp.assert((select count(*) from audit_log where table_name = 'sales') >= 3, 'auditoria de vendas registrada');
\echo 'TODOS OS TESTES PASSARAM'

-- ---------- Etapa 2: financeiro e relatórios ----------
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.assert((financial_summary(current_date - 1, current_date + 1) -> 'period' ->> 'refunds')::numeric = 250, 'estornos no financeiro');
select pg_temp.assert(jsonb_array_length(financial_summary(current_date - 1, current_date + 1) -> 'receivables') = 1, 'contas a receber');
select pg_temp.assert((select count(*) from sales_report(current_date - 1, current_date + 1)) = 1, 'relatório: só vendas ativas');
select pg_temp.assert((select count(*) from sales_report(current_date - 1, current_date + 1, p_include_cancelled => true)) = 2, 'relatório com canceladas');
select pg_temp.assert((select line_cost from sales_report(current_date - 1, current_date + 1)) = 19, 'admin vê custo no relatório');
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000001', false);
select pg_temp.expect_error($$select financial_summary(current_date, current_date)$$, 'vendedor não acessa financeiro');
select pg_temp.assert((select count(*) from sales_report(current_date - 1, current_date + 1, p_include_cancelled => true)) = 1, 'vendedor só vê as próprias no relatório');
select pg_temp.assert((select bool_and(line_cost is null) from sales_report(current_date - 1, current_date + 1, p_include_cancelled => true)), 'vendedor sem custo no relatório');
reset role;
\echo 'ETAPA 2 OK'
