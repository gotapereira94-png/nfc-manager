-- =====================================================================
-- NFC Manager — 0007: estoque com cada vendedor (consignação)
-- O administrador registra quantas unidades entregou a cada vendedor e as
-- devoluções. O saldo "em mãos" = entregue − devolvido − vendido (vendas
-- ativas registradas pelo próprio vendedor).
-- O estoque geral (products.stock_qty) continua sendo o total da empresa:
-- entregar ao vendedor NÃO baixa o estoque; a venda é que baixa, como antes.
-- Execute no SQL Editor depois das migrações 0001 a 0006.
-- =====================================================================

create table public.seller_stock_movements (
  id          uuid primary key default gen_random_uuid(),
  seller_id   uuid not null references public.profiles(id),
  product_id  uuid not null references public.products(id),
  kind        text not null check (kind in ('entrega', 'devolucao')),
  quantity    integer not null check (quantity > 0),
  note        text,
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index seller_stock_movements_seller_product on public.seller_stock_movements (seller_id, product_id);

alter table public.seller_stock_movements enable row level security;
create policy seller_stock_movements_select on public.seller_stock_movements for select to authenticated
  using (public.is_admin() or (seller_id = auth.uid() and public.is_active_user()));
grant select on public.seller_stock_movements to authenticated;

create trigger audit_seller_stock after insert on public.seller_stock_movements
  for each row execute function public._audit();

-- Saldo em mãos de um vendedor para um produto
create or replace function public._seller_in_hand(p_seller uuid, p_product uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select
    coalesce((select sum(case when m.kind = 'entrega' then m.quantity else -m.quantity end)
              from public.seller_stock_movements m
              where m.seller_id = p_seller and m.product_id = p_product), 0)
  - coalesce((select sum(i.quantity)
              from public.sale_items i join public.sales s on s.id = i.sale_id
              where s.seller_id = p_seller and s.status = 'ativa' and i.product_id = p_product), 0)
$$;
revoke all on function public._seller_in_hand(uuid, uuid) from public, anon, authenticated;

-- Resumo por vendedor e produto. Admin vê todos; vendedor vê só o próprio.
create or replace function public.seller_stock_balances(p_seller uuid default null)
returns table (
  seller_id uuid, seller_name text, product_id uuid, product_name text, product_model text,
  product_sku text, entregue integer, devolvido integer, vendido integer, em_maos integer
)
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.require_active_user();
begin
  if not public.is_admin() then p_seller := v_uid; end if;
  return query
  with sellers as (
    select p.id, p.full_name from public.profiles p
    where p.role = 'vendedor' and (p_seller is null or p.id = p_seller)
      and (p.active or p.id = p_seller)
  ),
  mv as (
    select m.seller_id, m.product_id,
           sum(m.quantity) filter (where m.kind = 'entrega')::int   as entregue,
           sum(m.quantity) filter (where m.kind = 'devolucao')::int as devolvido
    from public.seller_stock_movements m group by 1, 2
  ),
  sold as (
    select s.seller_id, i.product_id, sum(i.quantity)::int as vendido
    from public.sale_items i join public.sales s on s.id = i.sale_id
    where s.status = 'ativa' group by 1, 2
  )
  select se.id, se.full_name, pr.id, pr.name, pr.model, pr.sku,
         coalesce(mv.entregue, 0), coalesce(mv.devolvido, 0), coalesce(sold.vendido, 0),
         coalesce(mv.entregue, 0) - coalesce(mv.devolvido, 0) - coalesce(sold.vendido, 0)
  from sellers se
  cross join public.products pr
  left join mv   on mv.seller_id = se.id and mv.product_id = pr.id
  left join sold on sold.seller_id = se.id and sold.product_id = pr.id
  where pr.active or mv.entregue is not null or sold.vendido is not null
  order by se.full_name, pr.name, pr.model;
end $$;
grant execute on function public.seller_stock_balances(uuid) to authenticated;

-- Registra entrega ao vendedor ou devolução ao escritório (somente admin)
create or replace function public.seller_stock_register(
  p_seller_id uuid, p_product_id uuid, p_kind text, p_quantity integer, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_stock integer;
  v_with_sellers integer;
  v_in_hand integer;
  v_id uuid;
begin
  if p_kind not in ('entrega', 'devolucao') then raise exception 'Tipo inválido'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantidade deve ser maior que zero'; end if;
  if not exists (select 1 from public.profiles where id = p_seller_id and role = 'vendedor' and active) then
    raise exception 'Vendedor não encontrado ou inativo';
  end if;

  -- trava o produto para evitar duas entregas simultâneas da mesma unidade
  select stock_qty into v_stock from public.products where id = p_product_id for update;
  if not found then raise exception 'Produto não encontrado'; end if;

  v_in_hand := public._seller_in_hand(p_seller_id, p_product_id);

  if p_kind = 'entrega' then
    select coalesce(sum(greatest(public._seller_in_hand(p.id, p_product_id), 0)), 0) into v_with_sellers
    from public.profiles p where p.role = 'vendedor';
    if p_quantity > v_stock - v_with_sellers then
      raise exception 'Estoque insuficiente no escritório: disponível % un. (total % un., % un. já com vendedores)',
        greatest(v_stock - v_with_sellers, 0), v_stock, v_with_sellers;
    end if;
  else
    if p_quantity > greatest(v_in_hand, 0) then
      raise exception 'O vendedor tem apenas % un. deste produto em mãos', greatest(v_in_hand, 0);
    end if;
  end if;

  insert into public.seller_stock_movements (seller_id, product_id, kind, quantity, note, created_by)
  values (p_seller_id, p_product_id, p_kind, p_quantity, nullif(trim(p_note), ''), v_uid)
  returning id into v_id;
  return v_id;
end $$;
grant execute on function public.seller_stock_register(uuid, uuid, text, integer, text) to authenticated;
