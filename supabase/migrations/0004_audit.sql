-- =====================================================================
-- NFC Manager — 0004: auditoria e imutabilidade
-- =====================================================================

-- Registro genérico de alterações
create or replace function public._audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  insert into public.audit_log (table_name, record_id, action, old_data, new_data, actor_id)
  values (tg_table_name,
          coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'product_id', v_old ->> 'product_id',
                   v_new ->> 'method', v_old ->> 'method'),
          lower(tg_op), v_old, v_new, auth.uid());
  return coalesce(new, old);
end $$;

create trigger audit_profiles      after insert or update or delete on public.profiles
  for each row execute function public._audit();
create trigger audit_categories    after insert or update or delete on public.categories
  for each row execute function public._audit();
-- Em produtos, ignoramos alterações que mudam apenas o saldo (já registradas em stock_movements)
create trigger audit_products      after insert or delete on public.products
  for each row execute function public._audit();
create trigger audit_products_upd  after update on public.products
  for each row
  when ((to_jsonb(old) - 'stock_qty' - 'updated_at') is distinct from (to_jsonb(new) - 'stock_qty' - 'updated_at'))
  execute function public._audit();
create trigger audit_product_costs after insert or update or delete on public.product_costs
  for each row execute function public._audit();
create trigger audit_sales         after insert or update on public.sales
  for each row execute function public._audit();
create trigger audit_payments      after insert on public.payments
  for each row execute function public._audit();
create trigger audit_fees          after update on public.payment_method_fees
  for each row execute function public._audit();
create trigger audit_inventory     after insert or update on public.inventory_counts
  for each row execute function public._audit();

-- Bloqueios de exclusão/alteração (valem inclusive para a service role)
create or replace function public._forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Operação não permitida em %: registros são permanentes (use cancelamento/estorno)', tg_table_name
    using errcode = '42501';
end $$;

create trigger sales_no_delete           before delete on public.sales
  for each row execute function public._forbid_change();
create trigger sale_items_no_change      before update or delete on public.sale_items
  for each row execute function public._forbid_change();
create trigger payments_no_change        before update or delete on public.payments
  for each row execute function public._forbid_change();
create trigger stock_movements_no_change before update or delete on public.stock_movements
  for each row execute function public._forbid_change();
create trigger audit_log_no_change       before update or delete on public.audit_log
  for each row execute function public._forbid_change();

-- Uma venda só pode mudar status/pagamento/cancelamento; valores e vendedor são imutáveis
create or replace function public._guard_sale_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.seller_id is distinct from old.seller_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.subtotal is distinct from old.subtotal
     or new.discount_total is distinct from old.discount_total
     or new.total is distinct from old.total
     or new.cogs_total is distinct from old.cogs_total then
    raise exception 'Valores e vendedor de uma venda não podem ser alterados' using errcode = '42501';
  end if;
  if old.status = 'cancelada' and new.status <> 'cancelada' then
    raise exception 'Venda cancelada não pode ser reativada' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger sales_guard_update before update on public.sales
  for each row execute function public._guard_sale_update();

-- Produtos com histórico não podem ser excluídos (inative-os)
create trigger products_no_delete before delete on public.products
  for each row execute function public._forbid_change();

revoke execute on function public._audit(), public._forbid_change(), public._guard_sale_update()
  from public, anon, authenticated;
