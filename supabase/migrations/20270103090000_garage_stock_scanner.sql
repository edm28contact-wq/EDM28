-- Barcode support and atomic exits on the existing EDM28 consumables catalogue.
alter table public.consumables
  add column if not exists barcode text;

create unique index if not exists idx_consumables_barcode
  on public.consumables(barcode)
  where barcode is not null and length(trim(barcode)) > 0;

create or replace function public.register_consumable_stock_exit(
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
  consumable_id uuid;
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
      consumable_id := (item ->> 'consumable_id')::uuid;
      requested_quantity := (item ->> 'quantity')::numeric;
    exception when others then
      raise exception using errcode = '22023', message = 'Ligne de sortie invalide.';
    end;

    if requested_quantity is null or requested_quantity <= 0 then
      raise exception using errcode = '22023', message = 'La quantité doit être supérieure à zéro.';
    end if;

    select name, quantity
      into product_name, available_quantity
      from public.consumables
      where id = consumable_id and active
      for update;

    if not found then
      raise exception using errcode = '22023', message = 'Produit introuvable ou inactif.';
    end if;

    if available_quantity < requested_quantity then
      raise exception using errcode = '22023',
        message = format('Stock insuffisant pour %s : %s disponible(s).', product_name, available_quantity);
    end if;

    update public.consumables
      set quantity = quantity - requested_quantity
      where id = consumable_id;

    insert into public.stock_movements(
      consumable_id, movement_type, quantity, created_by, note
    )
    values (
      consumable_id, 'out', requested_quantity, auth.uid(), nullif(trim(p_note), '')
    );

    result := result || jsonb_build_array(jsonb_build_object(
      'consumable_id', consumable_id,
      'name', product_name,
      'quantity', requested_quantity,
      'remaining_quantity', available_quantity - requested_quantity
    ));
  end loop;

  return result;
end;
$$;

revoke all on function public.register_consumable_stock_exit(jsonb, text) from public;
grant execute on function public.register_consumable_stock_exit(jsonb, text) to authenticated;
