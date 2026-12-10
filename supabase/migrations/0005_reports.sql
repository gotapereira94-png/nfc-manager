-- =====================================================================
-- NFC Manager — 0005: despesas e indicadores (dashboard / desempenho)
-- Datas agrupadas no fuso America/Sao_Paulo. Períodos: datas inclusivas.
-- =====================================================================

-- ---------- Despesas operacionais (usadas no lucro líquido) ----------
create table public.expense_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.expenses (
  id            uuid primary key default gen_random_uuid(),
  category_id   uuid references public.expense_categories(id),
  description   text not null check (length(trim(description)) > 0),
  amount        numeric(12,2) not null check (amount > 0),
  expense_date  date not null,
  notes         text,
  created_by    uuid not null references public.profiles(id),
  created_at    timestamptz not null default now(),
  voided_at     timestamptz,
  voided_by     uuid references public.profiles(id),
  void_reason   text,
  check (voided_at is null or void_reason is not null)
);
create index expenses_date_idx on public.expenses(expense_date);

revoke all on public.expense_categories, public.expenses from anon, authenticated;
grant select on public.expense_categories, public.expenses to authenticated;
grant insert, update on public.expense_categories to authenticated;
alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;
create policy expense_categories_admin_select on public.expense_categories for select to authenticated using (public.is_admin());
create policy expense_categories_admin_insert on public.expense_categories for insert to authenticated with check (public.is_admin());
create policy expense_categories_admin_update on public.expense_categories for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy expenses_admin_select on public.expenses for select to authenticated using (public.is_admin());

create trigger audit_expenses after insert or update on public.expenses
  for each row execute function public._audit();
create trigger expenses_no_delete before delete on public.expenses
  for each row execute function public._forbid_change();

create or replace function public.expense_save(
  p_id uuid, p_category_id uuid, p_description text, p_amount numeric, p_expense_date date, p_notes text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_admin(); v_id uuid;
begin
  if p_id is null then
    insert into public.expenses (category_id, description, amount, expense_date, notes, created_by)
    values (p_category_id, trim(p_description), p_amount, p_expense_date, p_notes, v_uid)
    returning id into v_id;
  else
    update public.expenses set category_id = p_category_id, description = trim(p_description),
           amount = p_amount, expense_date = p_expense_date, notes = p_notes
     where id = p_id and voided_at is null
    returning id into v_id;
    if v_id is null then raise exception 'Despesa não encontrada ou anulada'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.expense_void(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_admin();
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Informe a justificativa'; end if;
  update public.expenses set voided_at = now(), voided_by = v_uid, void_reason = trim(p_reason)
   where id = p_id and voided_at is null;
  if not found then raise exception 'Despesa não encontrada ou já anulada'; end if;
end $$;

-- ---------- Auxiliares de período ----------
create or replace function public._ts_from(p_date date) returns timestamptz
language sql immutable set search_path = '' as $$
  select (p_date::timestamp) at time zone 'America/Sao_Paulo'
$$;
create or replace function public._ts_to(p_date date) returns timestamptz
language sql immutable set search_path = '' as $$
  select ((p_date + 1)::timestamp) at time zone 'America/Sao_Paulo'
$$;
create or replace function public._today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- Resumo financeiro de um período (vendas por data da venda; recebimentos por data do pagamento)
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
    'gross_profit',   (select coalesce(sum(total - cogs_total), 0) from s),
    'avg_ticket',     (select coalesce(round(avg(total), 2), 0) from s),
    'received',       (select coalesce(sum(amount), 0) from pay),
    'fees',           (select coalesce(sum(fee_amount), 0) from pay),
    'received_net',   (select coalesce(sum(net_amount), 0) from pay),
    'pending_of_period_sales', (select pend from open_bal)
  )
$$;

-- ---------- Dashboard administrativo ----------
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
                 sum(total) as revenue, sum(total - cogs_total) as gp, count(*) as cnt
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
               sum(s.total - s.cogs_total) as gross_profit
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

-- ---------- Desempenho de um vendedor ----------
-- Vendedor: apenas o próprio, sem custo/lucro. Admin: qualquer vendedor, com lucro.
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
                 sum(total) as revenue, count(*) as cnt, sum(total - cogs_total) as gp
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

-- ---------- Ranking de vendedores (admin) ----------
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
         coalesce(sum(s.total - s.cogs_total), 0),
         coalesce((select sum(p.amount) from public.payments p join public.sales sa on sa.id = p.sale_id
                    where sa.seller_id = pr.id and p.paid_at >= public._ts_from(v_from)
                      and p.paid_at < public._ts_to(v_to)), 0)
    from public.profiles pr
    left join s on s.seller_id = pr.id
   where pr.role = 'vendedor' or exists (select 1 from public.sales x where x.seller_id = pr.id)
   group by pr.id, pr.full_name, pr.active
   order by 6 desc, 4 desc;
end $$;

-- ---------- Detalhe de custo de uma venda (admin) ----------
create or replace function public.sale_costs(p_sale_id uuid)
returns table (item_id uuid, unit_cost_snapshot numeric, line_cost numeric)
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.require_admin();
begin
  return query select i.id, i.unit_cost_snapshot, i.line_cost from public.sale_items i where i.sale_id = p_sale_id;
end $$;

-- ---------- Permissões ----------
revoke execute on all functions in schema public from public, anon;
revoke execute on function public._period_financials(date, date, uuid), public._ts_from(date),
  public._ts_to(date), public._today() from authenticated;
grant execute on function
  public.expense_save(uuid, uuid, text, numeric, date, text),
  public.expense_void(uuid, text),
  public.dashboard_summary(date, date),
  public.seller_summary(uuid, date, date),
  public.seller_ranking(date, date),
  public.sale_costs(uuid)
to authenticated;
