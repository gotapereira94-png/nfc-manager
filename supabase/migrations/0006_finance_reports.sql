-- =====================================================================
-- NFC Manager — 0006 (Etapa 2): financeiro completo e relatórios
-- =====================================================================

-- ---------- Resumo financeiro (admin) ----------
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
               'gross_profit', coalesce(s.revenue, 0) - coalesce(s.cogs, 0),
               'received', coalesce(p.received, 0), 'fees', coalesce(p.fees, 0),
               'expenses', coalesce(e.amount, 0),
               'net_profit', coalesce(s.revenue, 0) - coalesce(s.cogs, 0) - coalesce(p.fees, 0) - coalesce(e.amount, 0))
             order by m)
        from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') m
        left join (select date_trunc('month', created_at at time zone 'America/Sao_Paulo') as mm,
                          sum(total) as revenue, sum(cogs_total) as cogs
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

-- ---------- Relatório de vendas por item (com filtros) ----------
-- Admin: todas as vendas, com custo e lucro. Vendedor: apenas as próprias, sem custo.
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
         case when v_admin then i.line_total - i.line_cost end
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
grant execute on function
  public.financial_summary(date, date),
  public.sales_report(date, date, uuid, text, uuid, public.payment_method, public.sale_channel, public.payment_status, boolean)
to authenticated;
