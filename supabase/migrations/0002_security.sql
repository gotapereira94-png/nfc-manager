-- =====================================================================
-- NFC Manager — 0002: autenticação, papéis, RLS e privilégios
-- Princípio: o navegador só LÊ (filtrado por RLS). Toda escrita relevante
-- passa por funções SECURITY DEFINER que validam o papel do usuário.
-- =====================================================================

-- ---------- Funções auxiliares de papel ----------
create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.active and p.role = 'admin')
$$;

-- Retorna o id do usuário ativo ou aborta.
create or replace function public.require_active_user() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Acesso negado: usuário não autenticado ou inativo' using errcode = '42501';
  end if;
  return v_uid;
end $$;

create or replace function public.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.require_active_user();
begin
  if not public.is_admin() then
    raise exception 'Acesso negado: apenas administradores' using errcode = '42501';
  end if;
  return v_uid;
end $$;

-- ---------- Perfil criado automaticamente para cada usuário do Auth ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    new.email,
    'vendedor'   -- papel nunca vem de metadados enviados pelo cliente
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Privilégios: começa fechando tudo ----------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Leituras permitidas (linhas filtradas pelas policies abaixo)
grant select on public.profiles, public.categories, public.products, public.product_costs,
  public.inventory_counts, public.inventory_count_items, public.sales, public.payments,
  public.payment_method_fees, public.stock_movements, public.audit_log
  to authenticated;

-- sale_items: colunas de custo nunca são lidas diretamente (admin usa funções de relatório)
grant select (id, sale_id, product_id, product_name, product_model, product_sku,
              quantity, unit_price, discount, line_total)
  on public.sale_items to authenticated;
-- sales.cogs_total também fica fora da leitura direta
revoke select on public.sales from authenticated;
grant select (id, sale_number, seller_id, customer_name, channel, payment_method, payment_status,
              status, subtotal, discount_total, total, notes, created_by, created_at,
              cancel_reason, cancelled_by, cancelled_at)
  on public.sales to authenticated;

-- Escritas diretas pontuais (restritas por policy)
grant update (full_name, phone) on public.profiles to authenticated;
grant insert, update on public.categories to authenticated;
grant update (fee_percent, fee_fixed) on public.payment_method_fees to authenticated;

-- ---------- RLS em todas as tabelas ----------
alter table public.profiles              enable row level security;
alter table public.categories            enable row level security;
alter table public.products              enable row level security;
alter table public.product_costs         enable row level security;
alter table public.inventory_counts      enable row level security;
alter table public.inventory_count_items enable row level security;
alter table public.sales                 enable row level security;
alter table public.sale_items            enable row level security;
alter table public.payment_method_fees   enable row level security;
alter table public.payments              enable row level security;
alter table public.stock_movements       enable row level security;
alter table public.audit_log             enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_self on public.profiles for update to authenticated
  using ((id = auth.uid() and active) or public.is_admin())
  with check ((id = auth.uid() and active) or public.is_admin());

-- categories
create policy categories_select on public.categories for select to authenticated
  using (public.is_active_user());
create policy categories_insert on public.categories for insert to authenticated
  with check (public.is_admin());
create policy categories_update on public.categories for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- products: vendedor vê só ativos; admin vê todos
create policy products_select on public.products for select to authenticated
  using (public.is_admin() or (active and public.is_active_user()));

-- product_costs: somente admin
create policy product_costs_select on public.product_costs for select to authenticated
  using (public.is_admin());

-- inventário: somente admin
create policy inventory_counts_select on public.inventory_counts for select to authenticated
  using (public.is_admin());
create policy inventory_items_select on public.inventory_count_items for select to authenticated
  using (public.is_admin());

-- vendas: vendedor vê as próprias; admin vê todas
create policy sales_select on public.sales for select to authenticated
  using (public.is_admin() or (seller_id = auth.uid() and public.is_active_user()));
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id
                 and (public.is_admin() or (s.seller_id = auth.uid() and public.is_active_user()))));
create policy payments_select on public.payments for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id
                 and (public.is_admin() or (s.seller_id = auth.uid() and public.is_active_user()))));

-- taxas, movimentações e auditoria: somente admin
create policy fees_select on public.payment_method_fees for select to authenticated
  using (public.is_admin());
create policy fees_update on public.payment_method_fees for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (public.is_admin());
create policy audit_log_select on public.audit_log for select to authenticated
  using (public.is_admin());

-- ---------- Storage: fotos de produtos ----------
insert into storage.buckets (id, name, public) values ('product-photos', 'product-photos', false)
  on conflict (id) do nothing;

create policy product_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'product-photos' and public.is_active_user());
create policy product_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-photos' and public.is_admin());
create policy product_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'product-photos' and public.is_admin());
create policy product_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-photos' and public.is_admin());
