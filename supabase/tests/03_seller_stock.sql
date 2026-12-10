-- Testes do estoque por vendedor (0007). Rodar num banco limpo, após 00_supabase_stub.sql e as migrações.
\set ON_ERROR_STOP 1
\set admin   '''aaaaaaaa-0000-0000-0000-000000000001'''
\set seller1 '''bbbbbbbb-0000-0000-0000-000000000001'''
\set seller2 '''bbbbbbbb-0000-0000-0000-000000000002'''

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok: %', msg; end $$;
create or replace function pg_temp.expect_error(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then raise notice 'ok (erro esperado): % -> %', msg, sqlerrm; return; end;
  raise exception 'FALHOU (deveria dar erro): %', msg;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  (:admin, 'admin@teste.local', '{"full_name":"Admin"}'),
  (:seller1, 'v1@teste.local', '{"full_name":"Vendedor Um"}'),
  (:seller2, 'v2@teste.local', '{"full_name":"Vendedor Dois"}');
update profiles set role = 'admin' where id = :admin;

set role authenticated;
select set_config('request.jwt.claim.sub', :admin, false);
select set_config('t.placa', upsert_product(null, 'Placa Pix', 'Pix', 'plc-pix',
  (select id from categories where name = 'Placas NFC'), null, null, 13, 90, 2, true)::text, false);
select set_config('t.count', inventory_create('Inicial')::text, false);
select inventory_set_item(current_setting('t.count')::uuid, current_setting('t.placa')::uuid, 10);
select inventory_apply(current_setting('t.count')::uuid);

-- Entregas
select seller_stock_register(:seller1, current_setting('t.placa')::uuid, 'entrega', 6, 'Kit inicial');
select seller_stock_register(:seller2, current_setting('t.placa')::uuid, 'entrega', 3, null);
select pg_temp.expect_error($$select seller_stock_register('bbbbbbbb-0000-0000-0000-000000000002', '$$ || current_setting('t.placa') || $$', 'entrega', 2, null)$$,
  'não entrega mais que o disponível no escritório (10 - 9 = 1)');
select seller_stock_register(:admin, current_setting('t.placa')::uuid, 'entrega', 1, 'Admin também vende');
select pg_temp.assert((select em_maos from seller_stock_balances(:admin) where product_id = current_setting('t.placa')::uuid) = 1, 'admin tem o próprio estoque');
select pg_temp.assert((select stock_qty from products where id = current_setting('t.placa')::uuid) = 10, 'entrega não baixa o estoque geral');

-- Venda do vendedor 1 reduz o que ele tem em mãos
select set_config('request.jwt.claim.sub', :seller1, false);
select create_sale(jsonb_build_array(jsonb_build_object('product_id', current_setting('t.placa'), 'quantity', 2)),
  'presencial', 'pix', 180, null, null);
select pg_temp.assert((select em_maos from seller_stock_balances() where product_id = current_setting('t.placa')::uuid) = 4, 'vendedor 1: 6 entregues - 2 vendidas = 4');
select pg_temp.assert((select count(distinct seller_id) from seller_stock_balances()) = 1, 'vendedor só vê o próprio saldo');
select pg_temp.assert((select count(distinct seller_id) from seller_stock_balances(:seller2)) = 1
  and (select distinct seller_id from seller_stock_balances(:seller2)) = :seller1, 'vendedor não consegue ver outro vendedor');
select pg_temp.expect_error($$select seller_stock_register('bbbbbbbb-0000-0000-0000-000000000001', '$$ || current_setting('t.placa') || $$', 'entrega', 1, null)$$,
  'vendedor não registra entregas');
select pg_temp.assert((select count(*) from seller_stock_movements where seller_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 0, 'RLS: vendedor não lê movimentos de outro');

-- Devolução
select set_config('request.jwt.claim.sub', :admin, false);
select pg_temp.expect_error($$select seller_stock_register('bbbbbbbb-0000-0000-0000-000000000001', '$$ || current_setting('t.placa') || $$', 'devolucao', 5, null)$$,
  'não devolve mais do que tem em mãos');
select seller_stock_register(:seller1, current_setting('t.placa')::uuid, 'devolucao', 1, 'Sobrou');
select pg_temp.assert((select em_maos from seller_stock_balances(:seller1) where product_id = current_setting('t.placa')::uuid) = 3, 'após devolução: 3 em mãos');
select pg_temp.assert((select count(distinct seller_id) from seller_stock_balances()) = 3, 'admin vê todos (2 vendedores + ele)');
-- escritório: 8 no estoque geral (10 - 2 vendidas), 3 + 3 + 1 (admin) com pessoas => 1 livre
select seller_stock_register(:seller2, current_setting('t.placa')::uuid, 'entrega', 1, null);
select pg_temp.expect_error($$select seller_stock_register('bbbbbbbb-0000-0000-0000-000000000002', '$$ || current_setting('t.placa') || $$', 'entrega', 1, null)$$,
  'escritório zerado');

reset role;
\echo 'ESTOQUE POR VENDEDOR OK'
