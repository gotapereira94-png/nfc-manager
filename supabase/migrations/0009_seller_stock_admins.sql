-- =====================================================================
-- NFC Manager — 0009: estoque por pessoa também para administradores
-- Administradores (ex.: sócios que também vendem) passam a ter o próprio
-- estoque em mãos, igual aos sócios-operadores.
-- =====================================================================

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
    where (p_seller is null or p.id = p_seller)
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

-- Registra entrega ou devolução (somente admin); vale para qualquer usuário ativo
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
  if not exists (select 1 from public.profiles where id = p_seller_id and active) then
    raise exception 'Usuário não encontrado ou inativo';
  end if;

  select stock_qty into v_stock from public.products where id = p_product_id for update;
  if not found then raise exception 'Produto não encontrado'; end if;

  v_in_hand := public._seller_in_hand(p_seller_id, p_product_id);

  if p_kind = 'entrega' then
    select coalesce(sum(greatest(public._seller_in_hand(p.id, p_product_id), 0)), 0) into v_with_sellers
    from public.profiles p;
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
