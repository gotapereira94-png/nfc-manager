-- =====================================================================
-- NFC Manager — 0010: comissão por venda
-- Algumas vendas têm custo de comissão. A venda guarda o percentual e o
-- valor (calculado sobre o total, já com descontos). A comissão entra como
-- custo da venda: lucro bruto = faturamento − CPV − comissões.
-- =====================================================================

alter table public.sales
  add column commission_pct    numeric(5,2)  not null default 0 check (commission_pct between 0 and 100),
  add column commission_amount numeric(12,2) not null default 0 check (commission_amount >= 0);

grant select (commission_pct, commission_amount) on public.sales to authenticated;

-- Comissão também é imutável depois de registrada
create or replace function public._guard_sale_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.seller_id is distinct from old.seller_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.subtotal is distinct from old.subtotal
     or new.discount_total is distinct from old.discount_total
     or new.total is distinct from old.total
     or new.cogs_total is distinct from old.cogs_total
     or new.commission_pct is distinct from old.commission_pct
     or new.commission_amount is distinct from old.commission_amount then
    raise exception 'Valores e vendedor de uma venda não podem ser alterados' using errcode = '42501';
  end if;
  if old.status = 'cancelada' and new.status <> 'cancelada' then
    raise exception 'Venda cancelada não pode ser reativada' using errcode = '42501';
  end if;
  return new;
end $$;

-- create_sale ganha p_commission_pct (opcional, padrão 0)
drop function if exists public.create_sale(jsonb, public.sale_channel, public.payment_method, numeric, text, text);
create or replace function public.create_sale(
  p_items jsonb,
  p_channel public.sale_channel,
  p_payment_method public.payment_method,
  p_amount_paid numeric default 0,
  p_customer_name text default null,
  p_notes text default null,
  p_commission_pct numeric default 0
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
  v_commission_pct numeric(5,2) := round(coalesce(p_commission_pct, 0), 2);
  r record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Informe ao menos um item';
  end if;
  if coalesce(p_amount_paid, 0) < 0 then raise exception 'Valor pago inválido'; end if;
  if v_commission_pct < 0 or v_commission_pct > 100 then
    raise exception 'Comissão deve ficar entre 0%% e 100%%';
  end if;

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
                            total, cogs_total, commission_pct, commission_amount, notes, created_by)
  values (v_uid, nullif(trim(p_customer_name), ''), p_channel, p_payment_method, v_subtotal, v_discount,
          v_total, v_cogs, v_commission_pct, round(v_total * v_commission_pct / 100, 2),
          nullif(trim(p_notes), ''), v_uid)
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

-- Relatórios: comissões descontadas do lucro
create or replace function public._period_financials(p_from date, p_to date, p_seller uuid default null)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select * from public.sales
     where status = 'ativa'
       and created_at >= public._ts_from(p_from) and created_at < public._ts_to(p_to)
       and (p_seller is null or seller_id = p_seller)
  ), pay as (
    select p.* from public.payments p join public.sales sa on sa.id = p.sale_id
     where p.paid_at >= public._ts_from(p_from) and p.paid_at < public._ts_to(p_to)
       and (p_seller is null or sa.seller_id = p_seller)
  ), units as (
    select coalesce(sum(i.quantity), 0) as u from public.sale_items i join s on s.id = i.sale_id
  ), open_bal as (
    select coalesce(sum(s.total - coalesce((select sum(amount) from public.payments p where p.sale_id = s.id), 0)), 0) as pend
      from s
  )
  select jsonb_build_object(
    'sales_count',    (select count(*) from s),
    'units_sold',     (select u from units),
    'revenue',        (select coalesce(sum(total), 0) from s),
    'gross_sales',    (select coalesce(sum(subtotal), 0) from s),
    'discounts',      (select coalesce(sum(discount_total), 0) from s),
    'cogs',           (select coalesce(sum(cogs_total), 0) from s),
    'commissions',    (select coalesce(sum(commission_amount), 0) from s),
    'gross_profit',   (select coalesce(sum(total - cogs_total - commission_amount), 0) from s),
    'avg_ticket',     (select coalesce(round(avg(total), 2), 0) from s),
    'received',       (select coalesce(sum(amount), 0) from pay),
    'fees',           (select coalesce(sum(fee_amount), 0) from pay),
    'received_net',   (select coalesce(sum(net_amount), 0) from pay),
    'pending_of_period_sales', (select pend from open_bal)
  )
$$;

create or replace function public.dashboard_summary(p_from date default null, p_to date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_today date := public._today();
  v_from date := coalesce(p_from, date_trunc('month', v_today)::date);
  v_to date := coalesce(p_to, v_today);
  v_period jsonb;
  v_expenses numeric;
begin
  v_period := public._period_financials(v_from, v_to);
  select coalesce(sum(amount), 0) into v_expenses from public.expenses
   where voided_at is null and expense_date between v_from and v_to;

  return jsonb_build_object(
    'from', v_from, 'to', v_to,
    'stock', (
      select jsonb_build_object(
        'units',            coalesce(sum(p.stock_qty), 0),
        'cost_value',       coalesce(sum(p.stock_qty * coalesce(c.unit_cost, 0)), 0),
        'potential_value',  coalesce(sum(p.stock_qty * p.sale_price), 0),
        'active_products',  count(*),
        'products_without_cost', count(*) filter (where c.unit_cost is null)
      ) from public.products p left join public.product_costs c on c.product_id = p.id
      where p.active),
    'low_stock', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'model', model, 'sku', sku,
                                          'stock_qty', stock_qty, 'min_stock', min_stock) order by stock_qty, name)
        from public.products where active and stock_qty <= min_stock), '[]'::jsonb),
    'today', public._period_financials(v_today, v_today),
    'week',  public._period_financials((date_trunc('week', v_today))::date, v_today),
    'month', public._period_financials((date_trunc('month', v_today))::date, v_today),
    'period', v_period || jsonb_build_object(
        'expenses', v_expenses,
        'net_profit', (v_period ->> 'gross_profit')::numeric - (v_period ->> 'fees')::numeric - v_expenses),
    'pending_total', (
      select coalesce(sum(s.total - coalesce((select sum(amount) from public.payments p where p.sale_id = s.id), 0)), 0)
        from public.sales s where s.status = 'ativa'),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', d::date, 'revenue', coalesce(x.revenue, 0),
                                          'gross_profit', coalesce(x.gp, 0), 'sales_count', coalesce(x.cnt, 0))
                       order by d)
        from generate_series(v_from, v_to, interval '1 day') d
        left join (
          select (created_at at time zone 'America/Sao_Paulo')::date as day,
                 sum(total) as revenue, sum(total - cogs_total - commission_amount) as gp, count(*) as cnt
            from public.sales
           where status = 'ativa' and created_at >= public._ts_from(v_from) and created_at < public._ts_to(v_to)
           group by 1) x on x.day = d::date), '[]'::jsonb),
    'top_products', coalesce((
      select jsonb_agg(t order by t.units desc, t.revenue desc) from (
        select i.product_id, max(i.product_name) as name, max(i.product_model) as model,
               sum(i.quantity) as units, sum(i.line_total) as revenue
          from public.sale_items i join public.sales s on s.id = i.sale_id
         where s.status = 'ativa' and s.created_at >= public._ts_from(v_from) and s.created_at < public._ts_to(v_to)
         group by i.product_id order by units desc, revenue desc limit 5) t), '[]'::jsonb),
    'top_sellers', coalesce((
      select jsonb_agg(t order by t.revenue desc) from (
        select s.seller_id, max(pr.full_name) as name, count(*) as sales_count, sum(s.total) as revenue,
               sum(s.total - s.cogs_total - s.commission_amount) as gross_profit
          from public.sales s join public.profiles pr on pr.id = s.seller_id
         where s.status = 'ativa' and s.created_at >= public._ts_from(v_from) and s.created_at < public._ts_to(v_to)
         group by s.seller_id order by revenue desc limit 5) t), '[]'::jsonb),
    'recent_sales', coalesce((
      select jsonb_agg(t order by t.created_at desc) from (
        select s.id, s.sale_number, s.created_at, s.total, s.status, s.payment_status, s.channel,
               s.customer_name, pr.full_name as seller_name
          from public.sales s join public.profiles pr on pr.id = s.seller_id
         order by s.created_at desc limit 10) t), '[]'::jsonb)
  );
end $$;

create or replace function public.seller_summary(p_seller_id uuid default null, p_from date default null, p_to date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active_user();
  v_admin boolean := public.is_admin();
  v_seller uuid := coalesce(p_seller_id, v_uid);
  v_today date := public._today();
  v_from date := coalesce(p_from, date_trunc('month', v_today)::date);
  v_to date := coalesce(p_to, v_today);
  v_result jsonb;
  v_private text[] := array['cogs', 'gross_profit', 'fees', 'received_net'];
begin
  if not v_admin and v_seller <> v_uid then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;

  v_result := jsonb_build_object(
    'seller_id', v_seller,
    'seller_name', (select full_name from public.profiles where id = v_seller),
    'from', v_from, 'to', v_to,
    'today',  public._period_financials(v_today, v_today, v_seller),
    'week',   public._period_financials(date_trunc('week', v_today)::date, v_today, v_seller),
    'month',  public._period_financials(date_trunc('month', v_today)::date, v_today, v_seller),
    'period', public._period_financials(v_from, v_to, v_seller),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', d::date, 'revenue', coalesce(x.revenue, 0),
                                          'sales_count', coalesce(x.cnt, 0), 'gross_profit', coalesce(x.gp, 0))
                       order by d)
        from generate_series(v_from, v_to, interval '1 day') d
        left join (
          select (created_at at time zone 'America/Sao_Paulo')::date as day,
                 sum(total) as revenue, count(*) as cnt, sum(total - cogs_total - commission_amount) as gp
            from public.sales
           where status = 'ativa' and seller_id = v_seller
             and created_at >= public._ts_from(v_from) and created_at < public._ts_to(v_to)
           group by 1) x on x.day = d::date), '[]'::jsonb),
    'top_products', coalesce((
      select jsonb_agg(t order by t.units desc) from (
        select max(i.product_name) as name, max(i.product_model) as model, sum(i.quantity) as units,
               sum(i.line_total) as revenue
          from public.sale_items i join public.sales s on s.id = i.sale_id
         where s.status = 'ativa' and s.seller_id = v_seller
           and s.created_at >= public._ts_from(v_from) and s.created_at < public._ts_to(v_to)
         group by i.product_id order by units desc limit 5) t), '[]'::jsonb)
  );

  if not v_admin then
    -- Remove indicadores de custo/lucro do retorno do vendedor
    v_result := v_result
      || jsonb_build_object('today',  (v_result -> 'today')  - v_private,
                            'week',   (v_result -> 'week')   - v_private,
                            'month',  (v_result -> 'month')  - v_private,
                            'period', (v_result -> 'period') - v_private,
                            'daily', coalesce((select jsonb_agg(e - 'gross_profit') from jsonb_array_elements(v_result -> 'daily') e), '[]'::jsonb));
  end if;
  return v_result;
end $$;

create or replace function public.seller_ranking(p_from date default null, p_to date default null)
returns table (
  seller_id uuid, seller_name text, active boolean, sales_count bigint, units_sold bigint,
  revenue numeric, avg_ticket numeric, gross_profit numeric, received numeric
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_from date := coalesce(p_from, date_trunc('month', public._today())::date);
  v_to date := coalesce(p_to, public._today());
begin
  return query
  with s as (
    select * from public.sales
     where status = 'ativa' and created_at >= public._ts_from(v_from) and created_at < public._ts_to(v_to)
  )
  select pr.id, pr.full_name, pr.active,
         count(s.id),
         coalesce((select sum(i.quantity) from public.sale_items i join s s2 on s2.id = i.sale_id
                    where s2.seller_id = pr.id), 0)::bigint,
         coalesce(sum(s.total), 0),
         coalesce(round(avg(s.total), 2), 0),
         coalesce(sum(s.total - s.cogs_total - s.commission_amount), 0),
         coalesce((select sum(p.amount) from public.payments p join public.sales sa on sa.id = p.sale_id
                    where sa.seller_id = pr.id and p.paid_at >= public._ts_from(v_from)
                      and p.paid_at < public._ts_to(v_to)), 0)
    from public.profiles pr
    left join s on s.seller_id = pr.id
   where pr.role = 'vendedor' or exists (select 1 from public.sales x where x.seller_id = pr.id)
   group by pr.id, pr.full_name, pr.active
   order by 6 desc, 4 desc;
end $$;

create or replace function public.financial_summary(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
  v_period jsonb := public._period_financials(p_from, p_to);
  v_expenses numeric;
begin
  select coalesce(sum(amount), 0) into v_expenses from public.expenses
   where voided_at is null and expense_date between p_from and p_to;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'period', v_period || jsonb_build_object(
      'expenses', v_expenses,
      'net_profit', (v_period ->> 'gross_profit')::numeric - (v_period ->> 'fees')::numeric - v_expenses,
      'refunds', (select coalesce(sum(-amount), 0) from public.payments
                   where kind = 'estorno' and paid_at >= public._ts_from(p_from) and paid_at < public._ts_to(p_to))),
    'pending_total', (
      select coalesce(sum(s.total - coalesce((select sum(amount) from public.payments p where p.sale_id = s.id), 0)), 0)
        from public.sales s where s.status = 'ativa'),
    'by_method', coalesce((
      select jsonb_agg(t order by t.received desc) from (
        select method, sum(amount) as received, sum(fee_amount) as fees, sum(net_amount) as net, count(*) as count
          from public.payments
         where paid_at >= public._ts_from(p_from) and paid_at < public._ts_to(p_to)
         group by method) t), '[]'::jsonb),
    'expenses_by_category', coalesce((
      select jsonb_agg(t order by t.amount desc) from (
        select coalesce(c.name, 'Sem categoria') as category, sum(e.amount) as amount
          from public.expenses e left join public.expense_categories c on c.id = e.category_id
         where e.voided_at is null and e.expense_date between p_from and p_to
         group by 1) t), '[]'::jsonb),
    'monthly', coalesce((
      select jsonb_agg(jsonb_build_object(
               'month', to_char(m, 'YYYY-MM'),
               'revenue', coalesce(s.revenue, 0), 'cogs', coalesce(s.cogs, 0),
               'commissions', coalesce(s.comm, 0),
               'gross_profit', coalesce(s.revenue, 0) - coalesce(s.cogs, 0) - coalesce(s.comm, 0),
               'received', coalesce(p.received, 0), 'fees', coalesce(p.fees, 0),
               'expenses', coalesce(e.amount, 0),
               'net_profit', coalesce(s.revenue, 0) - coalesce(s.cogs, 0) - coalesce(s.comm, 0) - coalesce(p.fees, 0) - coalesce(e.amount, 0))
             order by m)
        from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') m
        left join (select date_trunc('month', created_at at time zone 'America/Sao_Paulo') as mm,
                          sum(total) as revenue, sum(cogs_total) as cogs, sum(commission_amount) as comm
                     from public.sales where status = 'ativa'
                      and created_at >= public._ts_from(p_from) and created_at < public._ts_to(p_to)
                    group by 1) s on s.mm = m
        left join (select date_trunc('month', paid_at at time zone 'America/Sao_Paulo') as mm,
                          sum(amount) as received, sum(fee_amount) as fees
                     from public.payments
                    where paid_at >= public._ts_from(p_from) and paid_at < public._ts_to(p_to)
                    group by 1) p on p.mm = m
        left join (select date_trunc('month', expense_date) as mm, sum(amount) as amount
                     from public.expenses where voided_at is null and expense_date between p_from and p_to
                    group by 1) e on e.mm = m), '[]'::jsonb),
    'receivables', coalesce((
      select jsonb_agg(t order by t.created_at) from (
        select s.id, s.sale_number, s.created_at, s.customer_name, pr.full_name as seller_name, s.total,
               s.total - coalesce((select sum(amount) from public.payments p where p.sale_id = s.id), 0) as pending
          from public.sales s join public.profiles pr on pr.id = s.seller_id
         where s.status = 'ativa' and s.payment_status in ('pendente', 'parcial')
         order by s.created_at limit 200) t), '[]'::jsonb)
  );
end $$;

create or replace function public.sales_report(
  p_from date, p_to date,
  p_product_id uuid default null, p_model text default null, p_seller_id uuid default null,
  p_payment_method public.payment_method default null, p_channel public.sale_channel default null,
  p_payment_status public.payment_status default null, p_include_cancelled boolean default false
) returns table (
  sale_id uuid, sale_number bigint, created_at timestamptz, seller_id uuid, seller_name text, customer_name text,
  channel public.sale_channel, payment_method public.payment_method, payment_status public.payment_status,
  sale_status public.sale_status, product_id uuid, product_name text, product_model text, product_sku text,
  category_name text, quantity integer, unit_price numeric, discount numeric, line_total numeric,
  line_cost numeric, gross_profit numeric
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active_user();
  v_admin boolean := public.is_admin();
begin
  return query
  select s.id, s.sale_number, s.created_at, s.seller_id, pr.full_name, s.customer_name,
         s.channel, s.payment_method, s.payment_status, s.status,
         i.product_id, i.product_name, i.product_model, i.product_sku, c.name,
         i.quantity, i.unit_price, i.discount, i.line_total,
         case when v_admin then i.line_cost end,
         case when v_admin then i.line_total - i.line_cost - round(i.line_total * s.commission_pct / 100, 2) end
    from public.sale_items i
    join public.sales s on s.id = i.sale_id
    join public.profiles pr on pr.id = s.seller_id
    left join public.products p on p.id = i.product_id
    left join public.categories c on c.id = p.category_id
   where s.created_at >= public._ts_from(p_from) and s.created_at < public._ts_to(p_to)
     and (v_admin or s.seller_id = v_uid)
     and (p_include_cancelled or s.status = 'ativa')
     and (p_product_id is null or i.product_id = p_product_id)
     and (p_model is null or i.product_model ilike '%' || p_model || '%')
     and (p_seller_id is null or s.seller_id = p_seller_id)
     and (p_payment_method is null or s.payment_method = p_payment_method)
     and (p_channel is null or s.channel = p_channel)
     and (p_payment_status is null or s.payment_status = p_payment_status)
   order by s.created_at desc, i.product_name
   limit 20000;
end $$;

revoke execute on all functions in schema public from public, anon;
revoke execute on function public._period_financials(date, date, uuid), public._guard_sale_update()
  from authenticated;
grant execute on function
  public.create_sale(jsonb, public.sale_channel, public.payment_method, numeric, text, text, numeric)
to authenticated;
