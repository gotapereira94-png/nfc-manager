-- =====================================================================
-- NFC Manager — 0001: esquema (tipos, tabelas, restrições, índices)
-- Execute no SQL Editor do Supabase, na ordem numérica dos arquivos.
-- =====================================================================

-- ---------- Tipos ----------
create type public.user_role      as enum ('admin', 'vendedor');
create type public.sale_channel   as enum ('online', 'presencial');
create type public.payment_method as enum ('pix', 'dinheiro', 'cartao_credito', 'cartao_debito', 'outros');
create type public.payment_status as enum ('pendente', 'pago', 'parcial', 'estornado');
create type public.sale_status    as enum ('ativa', 'cancelada');
create type public.movement_type  as enum (
  'inventario_inicial', 'entrada', 'saida', 'venda', 'cancelamento_venda', 'ajuste', 'perda', 'avaria'
);
create type public.payment_kind   as enum ('recebimento', 'estorno');
create type public.count_status   as enum ('rascunho', 'aplicada', 'descartada');

-- ---------- Usuários ----------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text,
  phone       text,
  role        public.user_role not null default 'vendedor',
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------- Catálogo ----------
create table public.categories (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null unique,
  default_unit_cost   numeric(12,2) not null default 0 check (default_unit_cost >= 0),
  default_sale_price  numeric(12,2) not null default 0 check (default_sale_price >= 0),
  active              boolean not null default true,
  created_at          timestamptz not null default now()
);

create table public.products (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(trim(name)) > 0),
  model        text not null default '',
  sku          text not null unique check (length(trim(sku)) > 0),
  category_id  uuid not null references public.categories(id),
  description  text,
  photo_path   text,
  sale_price   numeric(12,2) not null check (sale_price >= 0),
  stock_qty    integer not null default 0 check (stock_qty >= 0),   -- nunca negativo
  min_stock    integer not null default 0 check (min_stock >= 0),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index products_category_idx on public.products(category_id);

-- Custo separado: vendedores nunca leem esta tabela.
create table public.product_costs (
  product_id  uuid primary key references public.products(id) on delete cascade,
  unit_cost   numeric(12,2) not null check (unit_cost >= 0),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles(id)
);

-- ---------- Inventário (contagem física) ----------
create table public.inventory_counts (
  id          uuid primary key default gen_random_uuid(),
  status      public.count_status not null default 'rascunho',
  notes       text,
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now(),
  applied_by  uuid references public.profiles(id),
  applied_at  timestamptz
);

create table public.inventory_count_items (
  id                   uuid primary key default gen_random_uuid(),
  count_id             uuid not null references public.inventory_counts(id) on delete cascade,
  product_id           uuid not null references public.products(id),
  counted_qty          integer not null check (counted_qty >= 0),
  system_qty_at_apply  integer,
  difference           integer,
  unique (count_id, product_id)
);

-- ---------- Vendas ----------
create table public.sales (
  id              uuid primary key default gen_random_uuid(),
  sale_number     bigint generated always as identity unique,
  seller_id       uuid not null references public.profiles(id),
  customer_name   text,
  channel         public.sale_channel not null,
  payment_method  public.payment_method not null,
  payment_status  public.payment_status not null default 'pendente',
  status          public.sale_status not null default 'ativa',
  subtotal        numeric(12,2) not null check (subtotal >= 0),
  discount_total  numeric(12,2) not null default 0 check (discount_total >= 0),
  total           numeric(12,2) not null check (total >= 0),
  cogs_total      numeric(12,2) not null default 0 check (cogs_total >= 0),
  notes           text,
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  cancel_reason   text,
  cancelled_by    uuid references public.profiles(id),
  cancelled_at    timestamptz,
  check (total = subtotal - discount_total),
  check (status = 'ativa' or (cancel_reason is not null and cancelled_at is not null))
);
create index sales_seller_created_idx on public.sales(seller_id, created_at desc);
create index sales_created_idx on public.sales(created_at desc);

create table public.sale_items (
  id                  uuid primary key default gen_random_uuid(),
  sale_id             uuid not null references public.sales(id),
  product_id          uuid not null references public.products(id),
  product_name        text not null,
  product_model       text not null,
  product_sku         text not null,
  quantity            integer not null check (quantity > 0),
  unit_price          numeric(12,2) not null check (unit_price >= 0),
  discount            numeric(12,2) not null default 0 check (discount >= 0),
  line_total          numeric(12,2) not null check (line_total >= 0),
  unit_cost_snapshot  numeric(12,2) not null default 0,
  line_cost           numeric(12,2) not null default 0,
  check (line_total = quantity * unit_price - discount)
);
create index sale_items_sale_idx on public.sale_items(sale_id);
create index sale_items_product_idx on public.sale_items(product_id);

-- ---------- Pagamentos ----------
create table public.payment_method_fees (
  method      public.payment_method primary key,
  fee_percent numeric(6,3) not null default 0 check (fee_percent >= 0 and fee_percent < 100),
  fee_fixed   numeric(12,2) not null default 0 check (fee_fixed >= 0),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles(id)
);

create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales(id),
  kind        public.payment_kind not null default 'recebimento',
  method      public.payment_method not null,
  amount      numeric(12,2) not null,          -- positivo em recebimento, negativo em estorno
  fee_amount  numeric(12,2) not null default 0, -- idem
  net_amount  numeric(12,2) not null,
  paid_at     timestamptz not null default now(),
  notes       text,
  refers_to   uuid references public.payments(id),
  created_by  uuid not null references public.profiles(id),
  created_at  timestamptz not null default now(),
  check ((kind = 'recebimento' and amount > 0) or (kind = 'estorno' and amount < 0)),
  check (net_amount = amount - fee_amount)
);
create index payments_sale_idx on public.payments(sale_id);
create index payments_paid_at_idx on public.payments(paid_at);

-- ---------- Movimentações de estoque (imutáveis) ----------
create table public.stock_movements (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references public.products(id),
  type                public.movement_type not null,
  quantity            integer not null check (quantity <> 0),  -- com sinal: + entra, - sai
  balance_after       integer not null check (balance_after >= 0),
  unit_cost_snapshot  numeric(12,2),
  reason              text not null check (length(trim(reason)) > 0),
  sale_id             uuid references public.sales(id),
  inventory_count_id  uuid references public.inventory_counts(id),
  created_by          uuid not null references public.profiles(id),
  created_at          timestamptz not null default now()
);
create index stock_movements_product_idx on public.stock_movements(product_id, created_at desc);
create index stock_movements_created_idx on public.stock_movements(created_at desc);

-- ---------- Auditoria ----------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text,
  action      text not null,
  old_data    jsonb,
  new_data    jsonb,
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create index audit_log_table_idx on public.audit_log(table_name, created_at desc);
create index audit_log_actor_idx on public.audit_log(actor_id, created_at desc);

-- ---------- updated_at automático ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- ---------- Dados de referência (não são dados de operação) ----------
insert into public.categories (name, default_unit_cost, default_sale_price) values
  ('Placas NFC', 13.00, 90.00),
  ('Cartões NFC', 19.00, 120.00);

insert into public.payment_method_fees (method) values
  ('pix'), ('dinheiro'), ('cartao_credito'), ('cartao_debito'), ('outros');
