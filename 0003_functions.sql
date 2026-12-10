-- =====================================================================
-- NFC Manager — 0003: regras de negócio (funções atômicas / RPC)
-- Cada função roda em uma única transação: ou tudo é gravado, ou nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Núcleo de estoque (interno; não exposto ao navegador)
-- Trava a linha do produto, valida saldo, grava movimentação e saldo.
-- ---------------------------------------------------------------------
create or replace function public._apply_stock_movement(
  p_product_id uuid, p_delta integer, p_type public.movement_type, p_reason text,
  p_actor uuid, p_sale_id uuid default null, p_count_id uuid default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_qty integer;
  v_cost numeric(12,2);
  v_name text;
begin
  if p_delta = 0 then
    raise exception 'Quantidade da movimentação não pode ser zero';
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'Informe o motivo da movimentação';
  end if;

  select stock_qty, name into v_qty, v_name
    from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Produto não encontrado';
  end if;

  if v_qty + p_delta < 0 then
    raise exception 'Estoque insuficiente para "%": disponível %, solicitado %', v_name, v_qty, -p_delta
      using errcode = 'P0001';
  end if;

  select unit_cost into v_cost from public.product_costs where product_id = p_product_id;

  update public.products set stock_qty = v_qty + p_delta where id = p_product_id;

  insert into public.stock_movements
    (product_id, type, quantity, balance_after, unit_cost_snapshot, reason, sale_id, inventory_count_id, created_by)
  values
    (p_product_id, p_type, p_delta, v_qty + p_delta, v_cost, trim(p_reason), p_sale_id, p_count_id, p_actor);

  return v_qty + p_delta;
end $$;

-- ---------------------------------------------------------------------
-- Produtos
-- ---------------------------------------------------------------------
create or replace function public.upsert_product(
  p_id uuid, p_name text, p_model text, p_sku text, p_category_id uuid,
  p_description text, p_photo_path text, p_unit_cost numeric, p_sale_price numeric,
  p_min_stock integer, p_active boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_id uuid;
begin
  if p_unit_cost is null or p_unit_cost < 0 then raise exception 'Custo unitário inválido'; end if;
  if p_sale_price is null or p_sale_price < 0 then raise exception 'Preço de venda inválido'; end if;

  if p_id is null then
    insert into public.products (name, model, sku, category_id, description, photo_path, sale_price, min_stock, active)
    values (trim(p_name), coalesce(trim(p_model), ''), upper(trim(p_sku)), p_category_id, p_description,
            p_photo_path, p_sale_price, coalesce(p_min_stock, 0), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.products set
      name = trim(p_name), model = coalesce(trim(p_model), ''), sku = upper(trim(p_sku)),
      category_id = p_category_id, description = p_description, photo_path = p_photo_path,
      sale_price = p_sale_price, min_stock = coalesce(p_min_stock, 0), active = coalesce(p_active, true)
    where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'Produto não encontrado'; end if;
  end if;

  insert into public.product_costs (product_id, unit_cost, updated_by)
  values (v_id, p_unit_cost, v_uid)
  on conflict (product_id) do update
    set unit_cost = excluded.unit_cost, updated_at = now(), updated_by = excluded.updated_by
    where public.product_costs.unit_cost is distinct from excluded.unit_cost;

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Movimentações manuais de estoque (admin)
-- p_type: entrada (+), saida (-), perda (-), avaria (-)
-- ---------------------------------------------------------------------
create or replace function public.stock_register(
  p_product_id uuid, p_type public.movement_type, p_quantity integer, p_reason text,
  p_new_unit_cost numeric default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_delta integer;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantidade deve ser maior que zero';
  end if;
  v_delta := case p_type
    when 'entrada' then p_quantity
    when 'saida'   then -p_quantity
    when 'perda'   then -p_quantity
    when 'avaria'  then -p_quantity
    else null end;
  if v_delta is null then
    raise exception 'Tipo de movimentação inválido para registro manual: %', p_type;
  end if;

  -- Entrada pode atualizar o custo de aquisição (antes de gravar o snapshot)
  if p_type = 'entrada' and p_new_unit_cost is not null then
    if p_new_unit_cost < 0 then raise exception 'Custo inválido'; end if;
    insert into public.product_costs (product_id, unit_cost, updated_by)
    values (p_product_id, p_new_unit_cost, v_uid)
    on conflict (product_id) do update
      set unit_cost = excluded.unit_cost, updated_at = now(), updated_by = excluded.updated_by;
  end if;

  return public._apply_stock_movement(p_product_id, v_delta, p_type, p_reason, v_uid);
end $$;

-- Ajuste manual para uma quantidade exata (admin)
create or replace function public.stock_adjust(p_product_id uuid, p_new_qty integer, p_reason text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_cur integer;
begin
  if p_new_qty is null or p_new_qty < 0 then raise exception 'Quantidade inválida'; end if;
  select stock_qty into v_cur from public.products where id = p_product_id for update;
  if not found then raise exception 'Produto não encontrado'; end if;
  if p_new_qty = v_cur then raise exception 'A quantidade informada é igual ao saldo atual'; end if;
  return public._apply_stock_movement(p_product_id, p_new_qty - v_cur, 'ajuste', p_reason, v_uid);
end $$;

-- ---------------------------------------------------------------------
-- Inventário (contagem física por modelo)
-- ---------------------------------------------------------------------
create or replace function public.inventory_create(p_notes text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_admin(); v_id uuid;
begin
  insert into public.inventory_counts (notes, created_by) values (p_notes, v_uid) returning id into v_id;
  return v_id;
end $$;

-- p_counted_qty nulo remove o item da contagem
create or replace function public.inventory_set_item(p_count_id uuid, p_product_id uuid, p_counted_qty integer)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_admin(); v_status public.count_status;
begin
  select status into v_status from public.inventory_counts where id = p_count_id for update;
  if v_status is null then raise exception 'Contagem não encontrada'; end if;
  if v_status <> 'rascunho' then raise exception 'Contagem já finalizada'; end if;

  if p_counted_qty is null then
    delete from public.inventory_count_items where count_id = p_count_id and product_id = p_product_id;
  else
    if p_counted_qty < 0 then raise exception 'Quantidade contada inválida'; end if;
    insert into public.inventory_count_items (count_id, product_id, counted_qty)
    values (p_count_id, p_product_id, p_counted_qty)
    on conflict (count_id, product_id) do update set counted_qty = excluded.counted_qty;
  end if;
end $$;

create or replace function public.inventory_apply(p_count_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_status public.count_status;
  r record;
  v_cur integer;
  v_has_history boolean;
  v_changed integer := 0;
begin
  select status into v_status from public.inventory_counts where id = p_count_id for update;
  if v_status is null then raise exception 'Contagem não encontrada'; end if;
  if v_status <> 'rascunho' then raise exception 'Contagem já finalizada'; end if;
  if not exists (select 1 from public.inventory_count_items where count_id = p_count_id) then
    raise exception 'A contagem não possui itens';
  end if;

  for r in select i.id, i.product_id, i.counted_qty
             from public.inventory_count_items i
            where i.count_id = p_count_id
            order by i.product_id
  loop
    select stock_qty into v_cur from public.products where id = r.product_id for update;
    v_has_history := exists (select 1 from public.stock_movements m where m.product_id = r.product_id);

    update public.inventory_count_items
       set system_qty_at_apply = v_cur, difference = r.counted_qty - v_cur
     where id = r.id;

    if r.counted_qty <> v_cur then
      perform public._apply_stock_movement(
        r.product_id, r.counted_qty - v_cur,
        case when v_has_history then 'ajuste'::public.movement_type else 'inventario_inicial'::public.movement_type end,
        case when v_has_history then 'Ajuste por contagem de inventário' else 'Inventário inicial (contagem física)' end,
        v_uid, null, p_count_id);
      v_changed := v_changed + 1;
    end if;
  end loop;

  update public.inventory_counts set status = 'aplicada', applied_by = v_uid, applied_at = now()
   where id = p_count_id;
  return v_changed;
end $$;

create or replace function public.inventory_discard(p_count_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_admin();
begin
  update public.inventory_counts set status = 'descartada'
   where id = p_count_id and status = 'rascunho';
  if not found then raise exception 'Contagem não encontrada ou já finalizada'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Pagamentos (núcleo)
-- ---------------------------------------------------------------------
create or replace function public._calc_fee(p_method public.payment_method, p_amount numeric)
returns numeric
language sql stable security definer set search_path = '' as $$
  select least(p_amount, round(p_amount * coalesce(f.fee_percent, 0) / 100 + coalesce(f.fee_fixed, 0), 2))
    from (select 1) x
    left join public.payment_method_fees f on f.method = p_method
$$;

-- Recalcula o status de pagamento a partir dos lançamentos
create or replace function public._refresh_payment_status(p_sale_id uuid) returns public.payment_status
language plpgsql security definer set search_path = '' as $$
declare
  v_total numeric; v_sale_status public.sale_status;
  v_received numeric; v_has_refund boolean; v_status public.payment_status;
begin
  select total, status into v_total, v_sale_status from public.sales where id = p_sale_id;
  select coalesce(sum(amount), 0), bool_or(kind = 'estorno')
    into v_received, v_has_refund
    from public.payments where sale_id = p_sale_id;
  v_has_refund := coalesce(v_has_refund, false);

  v_status := case
    when v_received <= 0 and v_has_refund then 'estornado'
    when v_sale_status = 'cancelada' and v_has_refund then 'estornado'
    when v_total = 0 and v_sale_status = 'ativa' then 'pago'
    when v_received <= 0 then 'pendente'
    when v_received >= v_total then 'pago'
    else 'parcial' end;

  update public.sales set payment_status = v_status where id = p_sale_id;
  return v_status;
end $$;

create or replace function public._insert_payment(
  p_sale_id uuid, p_method public.payment_method, p_amount numeric, p_fee numeric,
  p_paid_at timestamptz, p_notes text, p_actor uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_fee numeric(12,2); v_id uuid;
begin
  v_fee := coalesce(p_fee, public._calc_fee(p_method, p_amount));
  if v_fee < 0 or v_fee > p_amount then raise exception 'Taxa inválida'; end if;
  insert into public.payments (sale_id, kind, method, amount, fee_amount, net_amount, paid_at, notes, created_by)
  values (p_sale_id, 'recebimento', p_method, p_amount, v_fee, p_amount - v_fee,
          coalesce(p_paid_at, now()), p_notes, p_actor)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Registro de venda (vendedor ou admin) — atômico
-- p_items: [{"product_id": "...", "quantity": 2, "discount": 10.00, "unit_price": 90.00}]
--   unit_price só é aceito de administradores; vendedores usam o preço do cadastro.
-- O vendedor da venda é SEMPRE o usuário autenticado.
-- ---------------------------------------------------------------------
create or replace function public.create_sale(
  p_items jsonb,
  p_channel public.sale_channel,
  p_payment_method public.payment_method,
  p_amount_paid numeric default 0,
  p_customer_name text default null,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active_user();
  v_admin boolean := public.is_admin();
  v_sale_id uuid;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_cogs numeric(12,2) := 0;
  v_total numeric(12,2);
  r record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Informe ao menos um item';
  end if;
  if coalesce(p_amount_paid, 0) < 0 then raise exception 'Valor pago inválido'; end if;

  -- Itens normalizados (produtos repetidos são somados)
  create temporary table _sale_lines on commit drop as
  select (e->>'product_id')::uuid                         as product_id,
         sum((e->>'quantity')::integer)::integer           as quantity,
         sum(coalesce((e->>'discount')::numeric, 0))       as discount,
         max((e->>'unit_price')::numeric)                  as unit_price_override
    from jsonb_array_elements(p_items) e
   group by 1;

  if exists (select 1 from _sale_lines where product_id is null or quantity is null or quantity <= 0) then
    raise exception 'Itens inválidos: produto e quantidade (> 0) são obrigatórios';
  end if;
  if exists (select 1 from _sale_lines where discount < 0) then
    raise exception 'Desconto não pode ser negativo';
  end if;

  -- Trava os produtos em ordem determinística: impede venda simultânea do mesmo saldo
  perform 1 from public.products p
    where p.id in (select product_id from _sale_lines)
    order by p.id for update;

  create temporary table _sale_calc on commit drop as
  select l.product_id, l.quantity, l.discount,
         p.name, p.model, p.sku, p.active, p.stock_qty,
         round(case when v_admin and l.unit_price_override is not null
                    then l.unit_price_override else p.sale_price end, 2) as unit_price,
         coalesce(c.unit_cost, 0) as unit_cost
    from _sale_lines l
    left join public.products p on p.id = l.product_id
    left join public.product_costs c on c.product_id = l.product_id;

  for r in select * from _sale_calc loop
    if r.name is null then raise exception 'Produto não encontrado'; end if;
    if not r.active then raise exception 'Produto "%" está inativo', r.name; end if;
    if r.unit_price < 0 then raise exception 'Preço inválido para "%"', r.name; end if;
    if r.stock_qty < r.quantity then
      raise exception 'Estoque insuficiente para "%": disponível %, solicitado %', r.name, r.stock_qty, r.quantity;
    end if;
    if r.discount > r.quantity * r.unit_price then
      raise exception 'Desconto maior que o valor do item "%"', r.name;
    end if;
    v_subtotal := v_subtotal + r.quantity * r.unit_price;
    v_discount := v_discount + r.discount;
    v_cogs := v_cogs + r.quantity * r.unit_cost;
  end loop;

  v_total := v_subtotal - v_discount;
  if coalesce(p_amount_paid, 0) > v_total then
    raise exception 'Valor pago (%) maior que o total da venda (%)', p_amount_paid, v_total;
  end if;

  insert into public.sales (seller_id, customer_name, channel, payment_method, subtotal, discount_total,
                            total, cogs_total, notes, created_by)
  values (v_uid, nullif(trim(p_customer_name), ''), p_channel, p_payment_method, v_subtotal, v_discount,
          v_total, v_cogs, nullif(trim(p_notes), ''), v_uid)
  returning id into v_sale_id;

  for r in select * from _sale_calc order by product_id loop
    insert into public.sale_items (sale_id, product_id, product_name, product_model, product_sku, quantity,
                                   unit_price, discount, line_total, unit_cost_snapshot, line_cost)
    values (v_sale_id, r.product_id, r.name, r.model, r.sku, r.quantity, r.unit_price, r.discount,
            r.quantity * r.unit_price - r.discount, r.unit_cost, r.quantity * r.unit_cost);

    perform public._apply_stock_movement(r.product_id, -r.quantity, 'venda',
      'Venda registrada', v_uid, v_sale_id);
  end loop;

  if coalesce(p_amount_paid, 0) > 0 then
    perform public._insert_payment(v_sale_id, p_payment_method, p_amount_paid, null, now(), null, v_uid);
  end if;
  perform public._refresh_payment_status(v_sale_id);

  drop table _sale_calc;
  drop table _sale_lines;
  return v_sale_id;
end $$;

-- ---------------------------------------------------------------------
-- Registrar recebimento de uma venda (admin ou vendedor dono da venda)
-- p_fee_amount: apenas admin pode informar taxa manual; senão é calculada.
-- ---------------------------------------------------------------------
create or replace function public.register_payment(
  p_sale_id uuid, p_amount numeric, p_method public.payment_method,
  p_paid_at timestamptz default null, p_notes text default null, p_fee_amount numeric default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active_user();
  v_admin boolean := public.is_admin();
  s record;
  v_received numeric;
  v_id uuid;
begin
  select id, seller_id, status, total into s from public.sales where id = p_sale_id for update;
  if s.id is null then raise exception 'Venda não encontrada'; end if;
  if not v_admin and s.seller_id <> v_uid then raise exception 'Acesso negado' using errcode = '42501'; end if;
  if s.status <> 'ativa' then raise exception 'Venda cancelada não recebe pagamentos'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Valor deve ser maior que zero'; end if;

  select coalesce(sum(amount), 0) into v_received from public.payments where sale_id = p_sale_id;
  if v_received + p_amount > s.total then
    raise exception 'Valor excede o saldo pendente (%)', s.total - v_received;
  end if;

  v_id := public._insert_payment(p_sale_id, p_method, p_amount,
            case when v_admin then p_fee_amount else null end, p_paid_at, p_notes, v_uid);
  perform public._refresh_payment_status(p_sale_id);
  return v_id;
end $$;

-- Estorno de um recebimento específico (admin, com justificativa)
create or replace function public.refund_payment(p_payment_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  p record;
  v_id uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Informe a justificativa do estorno'; end if;
  select * into p from public.payments where id = p_payment_id;
  if p.id is null or p.kind <> 'recebimento' then raise exception 'Pagamento não encontrado'; end if;
  perform 1 from public.sales where id = p.sale_id for update;
  if exists (select 1 from public.payments where refers_to = p_payment_id) then
    raise exception 'Pagamento já estornado';
  end if;

  insert into public.payments (sale_id, kind, method, amount, fee_amount, net_amount, paid_at, notes, refers_to, created_by)
  values (p.sale_id, 'estorno', p.method, -p.amount, -p.fee_amount, -p.net_amount, now(), trim(p_reason), p.id, v_uid)
  returning id into v_id;
  perform public._refresh_payment_status(p.sale_id);
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Cancelamento de venda (admin, com justificativa):
-- devolve o estoque, estorna os recebimentos e marca a venda como cancelada.
-- ---------------------------------------------------------------------
create or replace function public.cancel_sale(p_sale_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  s record;
  i record;
  p record;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Informe a justificativa do cancelamento'; end if;
  select id, status, sale_number into s from public.sales where id = p_sale_id for update;
  if s.id is null then raise exception 'Venda não encontrada'; end if;
  if s.status = 'cancelada' then raise exception 'Venda já cancelada'; end if;

  for i in select product_id, quantity from public.sale_items where sale_id = p_sale_id order by product_id loop
    perform public._apply_stock_movement(i.product_id, i.quantity, 'cancelamento_venda',
      'Cancelamento da venda #' || s.sale_number || ': ' || trim(p_reason), v_uid, p_sale_id);
  end loop;

  for p in select * from public.payments pay
            where pay.sale_id = p_sale_id and pay.kind = 'recebimento'
              and not exists (select 1 from public.payments r where r.refers_to = pay.id)
  loop
    insert into public.payments (sale_id, kind, method, amount, fee_amount, net_amount, paid_at, notes, refers_to, created_by)
    values (p_sale_id, 'estorno', p.method, -p.amount, -p.fee_amount, -p.net_amount, now(),
            'Estorno por cancelamento: ' || trim(p_reason), p.id, v_uid);
  end loop;

  update public.sales set status = 'cancelada', cancel_reason = trim(p_reason),
         cancelled_by = v_uid, cancelled_at = now()
   where id = p_sale_id;
  perform public._refresh_payment_status(p_sale_id);
end $$;

-- ---------------------------------------------------------------------
-- Gestão de usuários (admin). A criação de login é feita pela Edge Function.
-- ---------------------------------------------------------------------
create or replace function public.admin_update_user(
  p_user_id uuid, p_full_name text, p_phone text, p_role public.user_role, p_active boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_admin();
begin
  if p_user_id = v_uid and (p_role <> 'admin' or not p_active) then
    raise exception 'Você não pode remover o próprio acesso de administrador';
  end if;
  update public.profiles
     set full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
         phone = nullif(trim(p_phone), ''), role = p_role, active = p_active
   where id = p_user_id;
  if not found then raise exception 'Usuário não encontrado'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on function
  public._apply_stock_movement(uuid, integer, public.movement_type, text, uuid, uuid, uuid),
  public._calc_fee(public.payment_method, numeric),
  public._refresh_payment_status(uuid),
  public._insert_payment(uuid, public.payment_method, numeric, numeric, timestamptz, text, uuid),
  public.handle_new_user(),
  public.touch_updated_at()
from authenticated;
grant execute on function
  public.is_admin(), public.is_active_user(),
  public.upsert_product(uuid, text, text, text, uuid, text, text, numeric, numeric, integer, boolean),
  public.stock_register(uuid, public.movement_type, integer, text, numeric),
  public.stock_adjust(uuid, integer, text),
  public.inventory_create(text),
  public.inventory_set_item(uuid, uuid, integer),
  public.inventory_apply(uuid),
  public.inventory_discard(uuid),
  public.create_sale(jsonb, public.sale_channel, public.payment_method, numeric, text, text),
  public.register_payment(uuid, numeric, public.payment_method, timestamptz, text, numeric),
  public.refund_payment(uuid, text),
  public.cancel_sale(uuid, text),
  public.admin_update_user(uuid, text, text, public.user_role, boolean)
to authenticated;
