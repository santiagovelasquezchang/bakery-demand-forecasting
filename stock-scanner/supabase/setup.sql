-- Potato Scan · Supabase setup
-- Everything lives in its own schema called "potato", so it never touches your other tables.
-- Phones can only call one function, public.potato_scan(); the tables themselves are not exposed.
--
-- 1. In Supabase: SQL Editor → New query → paste this whole file.
-- 2. Change the two codes on the lines marked CHANGE ME, then click Run.
-- 3. Put your Project URL and publishable (anon) key into config.js, and the same
--    access code into ACCESS_CODE there.
-- Safe to run again: it never deletes data, and it won't overwrite codes already set.
-- To see your data: Table Editor → choose the "potato" schema at the top.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists potato;
revoke all on schema potato from public, anon, authenticated;

-- Products: one row per barcode (or NB-… id for items without a barcode)
create table if not exists potato.products (
  code        text primary key,
  name        text not null default '',
  brand       text not null default '',
  size        text not null default '',
  on_hand     integer not null default 0,
  last_change integer not null default 0,
  updated_at  timestamptz not null default now(),
  link        text not null default '',          -- QR code link
  next_expiry date,                              -- earliest expiry that hasn't passed
  thumb       text not null default '',          -- small photo for the phones' list
  no_barcode  boolean not null default false
);

-- Scans: one row per add / remove (the history)
create table if not exists potato.scans (
  id            text primary key,                -- made on the phone, so a retry is never counted twice
  scanned_at    timestamptz not null default now(),
  code          text not null,
  format        text not null default '',
  product       text not null default '',
  change        integer not null,
  on_hand_after integer not null,
  expiry        date,
  walmart_tc    text not null default '',
  device        text not null default '',
  received_at   timestamptz not null default now()
);
create index if not exists scans_code_idx on potato.scans (code);
create index if not exists scans_time_idx on potato.scans (scanned_at desc);

-- Full-size photos of items without a barcode
create table if not exists potato.product_photos (
  code       text primary key references potato.products (code) on delete cascade,
  photo      text not null,                      -- JPEG as a data URL
  updated_at timestamptz not null default now()
);

-- Shop settings from the /admin page (name, logo, color, theme, features)
create table if not exists potato.app_settings (
  id       integer primary key default 1 check (id = 1),
  settings jsonb not null default '{}'::jsonb,
  logo     text not null default ''
);
insert into potato.app_settings (id) values (1) on conflict (id) do nothing;

-- Codes. The admin code is stored hashed.
create table if not exists potato.app_secrets (
  id           integer primary key default 1 check (id = 1),
  access_code  text not null,
  admin_hash   text not null,
  admin_fails  integer not null default 0,
  locked_until timestamptz
);
insert into potato.app_secrets (id, access_code, admin_hash)
values (1,
        'change-me',                                         -- CHANGE ME: same as ACCESS_CODE in config.js
        extensions.crypt('admin1234', extensions.gen_salt('bf')))  -- CHANGE ME: first admin code (change it later on /admin)
on conflict (id) do nothing;

-- API keys for other apps and websites (created on the /admin page). Only a hash is stored.
create table if not exists potato.api_keys (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  scope        text not null default 'read' check (scope in ('read', 'write')),
  prefix       text not null,                   -- first characters, to recognise a key in the list
  key_hash     text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

-- 079400523334, 0079400523334 and 00079400523334 are the same product → 079400523334 (same rule as the app)
create or replace function potato.norm_code(c text) returns text
language sql immutable as $$
  select case
    when trim(coalesce(c, '')) ~ '^\d{12,14}$' then
      case when length(ltrim(trim(c), '0')) <= 12 then lpad(ltrim(trim(c), '0'), 12, '0')
           else lpad(ltrim(trim(c), '0'), 13, '0') end
    else trim(coalesce(c, ''))
  end
$$;

-- Phones never read or write these tables directly; everything goes through potato_scan() below.
alter table potato.products       enable row level security;
alter table potato.scans          enable row level security;
alter table potato.product_photos enable row level security;
alter table potato.app_settings   enable row level security;
alter table potato.app_secrets    enable row level security;
alter table potato.api_keys       enable row level security;
revoke all on potato.products, potato.scans, potato.product_photos, potato.app_settings, potato.app_secrets, potato.api_keys from anon, authenticated;

-- The one entry point the app uses.
create or replace function public.potato_scan(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = potato, extensions
as $$
declare
  act    text := coalesce(payload->>'action', '');
  sec    potato.app_secrets%rowtype;
  v_code text;
  v_name text;
  v_size text;
  v_link text;
  v_thumb text;
  v_photo text;
  v_delta integer;
  v_exp  date;
  v_new  text;
  p      potato.products%rowtype;
  s      potato.scans%rowtype;
  v_items jsonb;
begin
  select * into sec from potato.app_secrets where id = 1;
  if coalesce(payload->>'accessCode', '') <> sec.access_code then
    return jsonb_build_object('ok', false, 'error', 'Wrong access code');
  end if;

  if act = 'ping' then
    return jsonb_build_object('ok', true, 'sheet', 'Supabase database');
  end if;

  if act = 'settings' then
    return (select jsonb_build_object('ok', true, 'settings', settings, 'logo', logo) from potato.app_settings where id = 1);
  end if;

  if act = 'catalog' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'code', code,
             'name', trim(case when brand <> '' then brand || ' ' else '' end || name),
             'size', size, 'link', link, 'thumb', thumb)), '[]'::jsonb)
      into v_items from potato.products;
    return jsonb_build_object('ok', true, 'items', v_items);
  end if;

  v_code  := trim(coalesce(payload->>'code', ''));
  v_name  := trim(coalesce(payload->>'name', ''));
  v_size  := trim(coalesce(payload->>'size', ''));
  v_link  := trim(coalesce(payload->>'link', ''));
  v_thumb := coalesce(payload->>'thumb', '');
  v_photo := coalesce(payload->>'photo', '');
  if length(v_thumb) > 60000 then v_thumb := ''; end if;
  if length(v_photo) > 600000 then v_photo := ''; end if;

  if act = 'scan' then
    if v_code = '' then return jsonb_build_object('ok', false, 'error', 'Missing barcode'); end if;
    v_delta := coalesce((payload->>'delta')::integer, 0);
    v_exp := case when coalesce(payload->>'expiry', '') ~ '^\d{4}-\d{2}-\d{2}$' then (payload->>'expiry')::date end;

    -- already received (the phone retried after a dropped connection)
    if coalesce(payload->>'id', '') <> '' then
      select * into s from potato.scans where id = payload->>'id';
      if found then
        return jsonb_build_object('ok', true, 'duplicate', true, 'product', s.product, 'onHand', s.on_hand_after,
          'photoId', case when exists (select 1 from potato.product_photos where code = v_code) then v_code else '' end);
      end if;
    end if;

    insert into potato.products (code, name, size, link, thumb, no_barcode)
    values (v_code, v_name, v_size, v_link, v_thumb, v_code like 'NB-%')
    on conflict (code) do nothing;

    update potato.products set
      name        = case when name  = '' then v_name  else name  end,
      size        = case when size  = '' then v_size  else size  end,
      link        = case when link  = '' then v_link  else link  end,
      thumb       = case when thumb = '' then v_thumb else thumb end,
      on_hand     = on_hand + v_delta,
      last_change = v_delta,
      updated_at  = now(),
      next_expiry = case when v_delta > 0 and v_exp is not null
                          and (next_expiry is null or next_expiry < current_date or v_exp < next_expiry)
                         then v_exp else next_expiry end
    where code = v_code
    returning * into p;

    if v_photo <> '' then
      insert into potato.product_photos (code, photo) values (v_code, v_photo) on conflict (code) do nothing;
    end if;

    insert into potato.scans (id, scanned_at, code, format, product, change, on_hand_after, expiry, walmart_tc, device)
    values (coalesce(nullif(payload->>'id', ''), gen_random_uuid()::text),
            coalesce((payload->>'scannedAt')::timestamptz, now()),
            v_code, coalesce(payload->>'format', ''),
            trim(case when p.brand <> '' then p.brand || ' ' else '' end || p.name),
            v_delta, p.on_hand, v_exp, coalesce(payload->>'tc', ''), coalesce(payload->>'device', ''));

    return jsonb_build_object('ok', true, 'product', p.name, 'onHand', p.on_hand,
      'photoId', case when exists (select 1 from potato.product_photos where code = v_code) then v_code else '' end);
  end if;

  if act in ('product', 'rename') then
    if v_code = '' then return jsonb_build_object('ok', false, 'error', 'Missing barcode'); end if;
    insert into potato.products (code, name, size, link, thumb, no_barcode)
    values (v_code, v_name, v_size, v_link, v_thumb, v_code like 'NB-%')
    on conflict (code) do update set
      name       = case when excluded.name  <> '' then excluded.name  else products.name  end,
      brand      = case when excluded.name  <> '' then ''             else products.brand end,  -- phone sends the full name
      size       = case when excluded.size  <> '' then excluded.size  else products.size  end,
      link       = excluded.link,
      thumb      = case when excluded.thumb <> '' then excluded.thumb else products.thumb end,
      updated_at = now();
    if v_photo <> '' then
      insert into potato.product_photos (code, photo) values (v_code, v_photo)
      on conflict (code) do update set photo = excluded.photo, updated_at = now();
    end if;
    if v_name <> '' then
      update potato.scans set product = v_name where code = v_code and product = '';
    end if;
    return jsonb_build_object('ok', true,
      'photoId', case when exists (select 1 from potato.product_photos where code = v_code) then v_code else '' end);
  end if;

  if act in ('adminLogin', 'saveSettings', 'changeAdminCode', 'apiKeys', 'createApiKey', 'revokeApiKey') then
    if sec.locked_until is not null and sec.locked_until > now() then
      return jsonb_build_object('ok', false, 'error', 'Too many wrong codes. Try again in 15 minutes.');
    end if;
    if crypt(coalesce(payload->>'adminCode', ''), sec.admin_hash) <> sec.admin_hash then
      -- 8 wrong codes in a row lock admin login for 15 minutes
      update potato.app_secrets set
        admin_fails  = case when admin_fails + 1 >= 8 then 0 else admin_fails + 1 end,
        locked_until = case when admin_fails + 1 >= 8 then now() + interval '15 minutes' else locked_until end
      where id = 1;
      return jsonb_build_object('ok', false, 'error', 'Wrong admin code');
    end if;
    update potato.app_secrets set admin_fails = 0, locked_until = null where id = 1;

    if act = 'adminLogin' then
      return (select jsonb_build_object('ok', true, 'settings', settings, 'logo', logo,
                'firstCode', crypt('admin1234', sec.admin_hash) = sec.admin_hash)
              from potato.app_settings where id = 1);
    end if;

    if act = 'changeAdminCode' then
      v_new := trim(coalesce(payload->>'newCode', ''));
      if length(v_new) < 6 then return jsonb_build_object('ok', false, 'error', 'Use at least 6 characters'); end if;
      update potato.app_secrets set admin_hash = crypt(v_new, gen_salt('bf')) where id = 1;
      return jsonb_build_object('ok', true);
    end if;

    if act = 'apiKeys' then
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'scope', scope, 'prefix', prefix,
               'createdAt', created_at, 'lastUsedAt', last_used_at, 'revoked', revoked_at is not null)
               order by (revoked_at is not null), created_at desc), '[]'::jsonb)
        into v_items from potato.api_keys;
      return jsonb_build_object('ok', true, 'keys', v_items);
    end if;

    if act = 'createApiKey' then
      v_new := 'psk_' || encode(gen_random_bytes(24), 'hex');
      insert into potato.api_keys (name, scope, prefix, key_hash)
      values (coalesce(nullif(left(trim(coalesce(payload->>'name', '')), 60), ''), 'API key'),
              case when payload->>'scope' = 'write' then 'write' else 'read' end,
              left(v_new, 12), encode(digest(v_new, 'sha256'), 'hex'));
      return jsonb_build_object('ok', true, 'key', v_new);
    end if;

    if act = 'revokeApiKey' then
      update potato.api_keys set revoked_at = now() where id::text = coalesce(payload->>'id', '') and revoked_at is null;
      return jsonb_build_object('ok', true);
    end if;

    -- saveSettings
    if jsonb_typeof(payload->'settings') <> 'object' or length((payload->'settings')::text) > 5000 then
      return jsonb_build_object('ok', false, 'error', 'Settings not valid');
    end if;
    update potato.app_settings set settings = payload->'settings' where id = 1;
    if payload ? 'logo' then
      if coalesce(payload->>'logo', '') <> ''
         and ((payload->>'logo') !~ '^data:image/(png|jpeg|webp);base64,' or length(payload->>'logo') > 200000) then
        return jsonb_build_object('ok', false, 'error', 'Logo is too big');
      end if;
      update potato.app_settings set logo = coalesce(payload->>'logo', '') where id = 1;
    end if;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'error', 'Unknown action');
end;
$$;

revoke all on function public.potato_scan(jsonb) from public;
grant execute on function public.potato_scan(jsonb) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Developer API: public.potato_api(payload). See README, section "API".
-- Needs an API key from the /admin page in payload.key.
create or replace function public.potato_api(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = potato, extensions
as $$
declare
  k       potato.api_keys%rowtype;
  act     text := coalesce(payload->>'action', '');
  lim     integer;
  off     integer;
  v_code  text;
  v_items jsonb;
  v_total bigint;
  v_low   integer;
  v_days  integer;
  sec     potato.app_secrets%rowtype;
begin
  select * into k from potato.api_keys
   where key_hash = encode(digest(coalesce(payload->>'key', ''), 'sha256'), 'hex') and revoked_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Invalid or revoked API key');
  end if;
  update potato.api_keys set last_used_at = now() where id = k.id;

  lim := least(greatest(coalesce((payload->>'limit')::integer, 100), 1), 500);
  off := greatest(coalesce((payload->>'offset')::integer, 0), 0);

  -- products: list, with optional search / in_stock / updated_since
  if act = 'products' then
    with f as (
      select * from potato.products p
       where (coalesce(payload->>'search', '') = ''
              or p.name  ilike '%' || (payload->>'search') || '%'
              or p.brand ilike '%' || (payload->>'search') || '%'
              or p.code = potato.norm_code(payload->>'search'))
         and (coalesce((payload->>'in_stock')::boolean, false) = false or p.on_hand > 0)
         and (payload->>'updated_since' is null or p.updated_at >= (payload->>'updated_since')::timestamptz)
    )
    select (select count(*) from f),
           coalesce((select jsonb_agg(x) from (
             select jsonb_build_object(
               'barcode', code, 'name', trim(case when brand <> '' then brand || ' ' else '' end || name),
               'size', size, 'on_hand', on_hand, 'last_change', last_change, 'next_expiry', next_expiry,
               'qr_link', nullif(link, ''), 'no_barcode', no_barcode, 'updated_at', updated_at,
               'thumbnail', case when coalesce((payload->>'include_thumbnails')::boolean, false) then nullif(thumb, '') end
             ) as x
             from f order by name, code limit lim offset off) t), '[]'::jsonb)
      into v_total, v_items;
    return jsonb_build_object('ok', true, 'total', v_total, 'limit', lim, 'offset', off, 'items', v_items);
  end if;

  -- product: one product by barcode (any 12/13/14-digit form) or NB- id
  if act = 'product' then
    v_code := potato.norm_code(payload->>'barcode');
    select jsonb_build_object(
             'barcode', code, 'name', trim(case when brand <> '' then brand || ' ' else '' end || name),
             'size', size, 'on_hand', on_hand, 'last_change', last_change, 'next_expiry', next_expiry,
             'qr_link', nullif(link, ''), 'no_barcode', no_barcode, 'updated_at', updated_at, 'thumbnail', nullif(thumb, ''))
      into v_items from potato.products where code = v_code;
    if v_items is null then return jsonb_build_object('ok', false, 'error', 'Product not found'); end if;
    return jsonb_build_object('ok', true, 'item', v_items);
  end if;

  -- scans: history, newest first, optional barcode / since / until
  if act = 'scans' then
    with f as (
      select * from potato.scans s
       where (payload->>'barcode' is null or s.code = potato.norm_code(payload->>'barcode'))
         and (payload->>'since' is null or s.scanned_at >= (payload->>'since')::timestamptz)
         and (payload->>'until' is null or s.scanned_at <  (payload->>'until')::timestamptz)
    )
    select (select count(*) from f),
           coalesce((select jsonb_agg(x) from (
             select jsonb_build_object(
               'id', id, 'scanned_at', scanned_at, 'barcode', code, 'product', product, 'format', format,
               'change', change, 'on_hand_after', on_hand_after, 'expiry', expiry,
               'walmart_tc', nullif(walmart_tc, ''), 'device', nullif(device, '')) as x
             from f order by scanned_at desc, received_at desc limit lim offset off) t), '[]'::jsonb)
      into v_total, v_items;
    return jsonb_build_object('ok', true, 'total', v_total, 'limit', lim, 'offset', off, 'items', v_items);
  end if;

  -- summary: totals, low stock, out of stock, expiring soon
  if act = 'summary' then
    v_low  := greatest(coalesce((payload->>'low_stock_below')::integer, 5), 0);
    v_days := greatest(coalesce((payload->>'expiring_within_days')::integer, 30), 0);
    return jsonb_build_object('ok', true,
      'products',      (select count(*) from potato.products),
      'units_on_hand', (select coalesce(sum(greatest(on_hand, 0)), 0) from potato.products),
      'out_of_stock',  (select count(*) from potato.products where on_hand <= 0),
      'low_stock', coalesce((select jsonb_agg(jsonb_build_object('barcode', code, 'name', name, 'on_hand', on_hand) order by on_hand, name)
                             from potato.products where on_hand > 0 and on_hand < v_low), '[]'::jsonb),
      'expiring_soon', coalesce((select jsonb_agg(jsonb_build_object('barcode', code, 'name', name, 'next_expiry', next_expiry, 'on_hand', on_hand) order by next_expiry)
                                 from potato.products
                                 where next_expiry is not null and on_hand > 0 and next_expiry <= current_date + v_days), '[]'::jsonb),
      'last_scan_at', (select max(scanned_at) from potato.scans));
  end if;

  -- adjust: change stock from another system (needs a write key)
  if act = 'adjust' then
    if k.scope <> 'write' then return jsonb_build_object('ok', false, 'error', 'This API key is read-only'); end if;
    if coalesce(payload->>'barcode', '') = '' then return jsonb_build_object('ok', false, 'error', 'Missing barcode'); end if;
    if coalesce((payload->>'change')::integer, 0) = 0 then return jsonb_build_object('ok', false, 'error', 'change must be a non-zero whole number'); end if;
    select * into sec from potato.app_secrets where id = 1;
    v_items := public.potato_scan(jsonb_build_object(
      'action', 'scan', 'accessCode', sec.access_code,
      'id', coalesce(nullif(payload->>'id', ''), 'api-' || gen_random_uuid()::text),   -- send your own id to make retries safe
      'code', potato.norm_code(payload->>'barcode'), 'format', 'API',
      'delta', (payload->>'change')::integer,
      'name', coalesce(payload->>'name', ''), 'expiry', coalesce(payload->>'expiry', ''),
      'device', 'API · ' || k.name, 'scannedAt', coalesce(payload->>'at', now()::text)));
    return jsonb_strip_nulls(jsonb_build_object('ok', v_items->'ok', 'error', v_items->'error',
      'barcode', potato.norm_code(payload->>'barcode'), 'product', v_items->'product',
      'on_hand', v_items->'onHand', 'duplicate', coalesce(v_items->'duplicate', 'false'::jsonb)));
  end if;

  return jsonb_build_object('ok', false, 'error', 'Unknown action. Use products, product, scans, summary or adjust.');
end;
$$;

revoke all on function public.potato_api(jsonb) from public;
grant execute on function public.potato_api(jsonb) to anon, authenticated;
revoke all on function potato.norm_code(text) from public;
