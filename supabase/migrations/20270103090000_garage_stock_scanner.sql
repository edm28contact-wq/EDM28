-- Garage stock scanner: products, atomic exits and admin-only access.
create table if not exists public.garage_stock_products (
  id uuid primary key default gen_random_uuid(),
  barcode text not null unique,
  reference text,
  name text not null,
  unit text not null default 'unité',
  quantity numeric(12,3) not null default 0 check (quantity >= 0),
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_garage_stock_products_reference
  on public.garage_stock_products(reference);

create index if not exists idx_garage_stock_products_active
  on public.garage_stock_products(active);

create table if not exists public.garage_stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.garage_stock_products(id) on delete restrict,
  movement_type text not null check (movement_type in ('in', 'out')),
  quantity numeric(12,3) not null check (quantity > 0),
  created_by uuid references public.profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_garage_stock_movements_product_created
  on public.garage_stock_movements(product_id, created_at desc);

create index if not exists idx_garage_stock_movements_created_by
  on public.garage_stock_movements(created_by);

drop trigger if exists garage_stock_products_updated_at on public.garage_stock_products;
create trigger garage_stock_products_updated_at
before update on public.garage_stock_products
for each row execute function public.set_updated_at();

alter table public.garage_stock_products enable row level security;
alter table public.garage_stock_movements enable row level security;

drop policy if exists garage_stock_products_admin_all on public.garage_stock_products;
create policy garage_stock_products_admin_all
on public.garage_stock_products
for all to authenticated
using (private.is_admin())
with check (private.is_admin());

drop policy if exists garage_stock_movements_admin_all on public.garage_stock_movements;
create policy garage_stock_movements_admin_all
on public.garage_stock_movements
for all to authenticated
using (private.is_admin())
with check (private.is_admin());

create or replace function public.register_garage_stock_exit(
  p_lines jsonb,
  p_note text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  item jsonb;
  product_id uuid;
  requested_quantity numeric;
  product_name text;
  available_quantity numeric;
  result jsonb := '[]'::jsonb;
begin
  if not private.is_admin() then
    raise exception using errcode = '42501', message = 'Accès administrateur requis.';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = '22023', message = 'La sortie doit contenir au moins un produit.';
  end if;

  for item in select value from jsonb_array_elements(p_lines) loop
    begin
      product_id := (item ->> 'product_id')::uuid;
      requested_quantity := (item ->> 'quantity')::numeric;
    exception when others then
      raise exception using errcode = '22023', message = 'Ligne de sortie invalide.';
    end;

    if requested_quantity is null or requested_quantity <= 0 then
      raise exception using errcode = '22023', message = 'La quantité doit être supérieure à zéro.';
    end if;

    select name, quantity
      into product_name, available_quantity
      from public.garage_stock_products
      where id = product_id and active
      for update;

    if not found then
      raise exception using errcode = '22023', message = 'Produit introuvable ou inactif.';
    end if;

    if available_quantity < requested_quantity then
      raise exception using errcode = '22023',
        message = format('Stock insuffisant pour %s : %s disponible(s).', product_name, available_quantity);
    end if;

    update public.garage_stock_products
      set quantity = quantity - requested_quantity
      where id = product_id;

    insert into public.garage_stock_movements(
      product_id, movement_type, quantity, created_by, note
    )
    values (
      product_id, 'out', requested_quantity, auth.uid(), nullif(trim(p_note), '')
    );

    result := result || jsonb_build_array(jsonb_build_object(
      'product_id', product_id,
      'name', product_name,
      'quantity', requested_quantity,
      'remaining_quantity', available_quantity - requested_quantity
    ));
  end loop;

  return result;
end;
$$;

revoke all on function public.register_garage_stock_exit(jsonb, text) from public;
grant execute on function public.register_garage_stock_exit(jsonb, text) to authenticated;
