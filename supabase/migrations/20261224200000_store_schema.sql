-- Angels store: document tables mirroring the app's collections, protected by Row Level Security.
-- Reads: RLS select policies per role/permission. Writes: ONLY through public.commit_ops() (next migration),
-- which checks permissions op by op. No table has insert/update/delete policies, so direct writes are refused.

create extension if not exists pgcrypto;

-- Owner email(s). Not readable by anyone through the API.
create table if not exists public.app_owner (email text primary key check (email = lower(email)));
alter table public.app_owner enable row level security;

-- Document tables
do $$
declare t text;
begin
  foreach t in array array['products','product_costs','sales','stock_moves','expenses','rate_history','activity','approvals'] loop
    execute format($f$
      create table if not exists public.%I (
        id text primary key check (length(id) between 1 and 80),
        data jsonb not null check (jsonb_typeof(data) = 'object'),
        date text generated always as (data->>'date') stored,
        created_by text generated always as (lower(data->>'createdBy')) stored,
        updated_at timestamptz not null default now()
      )$f$, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create index if not exists %I on public.%I (date)', t || '_date_idx', t);
  end loop;
end $$;
create index if not exists sales_created_by_idx on public.sales (created_by);

create table if not exists public.members (
  id text primary key check (id = lower(id) and id ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.members enable row level security;

create table if not exists public.config (
  id text primary key check (id in ('settings','rates')),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.config enable row level security;
insert into public.config (id) values ('settings'), ('rates') on conflict do nothing;

-- ---------- who is signed in ----------
-- Only a confirmed email counts.
create or replace function public.auth_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_owner o where o.email = public.auth_email())
$$;

create or replace function public.member_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select m.data from public.members m
  where m.id = public.auth_email() and coalesce((m.data->>'active')::boolean, true)
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner() or public.member_data() is not null
$$;

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner() or coalesce((public.member_data()->'perms'->>p)::boolean, false)
$$;

-- What the app needs to know about the signed-in person.
create or replace function public.whoami() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when public.auth_email() is null then jsonb_build_object('role', 'none')
    when public.is_owner() then jsonb_build_object('role', 'owner', 'email', public.auth_email())
    when public.member_data() is not null then jsonb_build_object('role', 'member', 'email', public.auth_email(),
      'name', public.member_data()->>'name', 'perms', coalesce(public.member_data()->'perms', '{}'::jsonb))
    else jsonb_build_object('role', 'none', 'email', public.auth_email())
  end
$$;

-- ---------- read policies ----------
create policy config_read on public.config for select to authenticated using (public.is_member());
create policy members_read on public.members for select to authenticated using (public.is_owner() or id = public.auth_email());
create policy products_read on public.products for select to authenticated using (public.is_member());
create policy stock_moves_read on public.stock_moves for select to authenticated using (public.is_member());
create policy rate_history_read on public.rate_history for select to authenticated using (public.is_member());
create policy product_costs_read on public.product_costs for select to authenticated using (public.has_perm('costs'));
create policy sales_read on public.sales for select to authenticated using (public.has_perm('allSales') or created_by = public.auth_email());
create policy expenses_read on public.expenses for select to authenticated using (public.has_perm('expenses'));
create policy activity_read on public.activity for select to authenticated using (public.has_perm('activity'));
create policy approvals_read on public.approvals for select to authenticated using (public.has_perm('void') or public.has_perm('returns') or created_by = public.auth_email());

revoke all on all tables in schema public from anon;
revoke all on public.app_owner from authenticated;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;
grant select on public.config, public.members, public.products, public.stock_moves, public.rate_history,
  public.product_costs, public.sales, public.expenses, public.activity, public.approvals to authenticated;

-- ---------- helpers for writes ----------
create or replace function public.jsonb_deep_merge(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' then
      coalesce((select jsonb_object_agg(k,
        case when a ? k and b ? k then public.jsonb_deep_merge(a->k, b->k)
             when b ? k then b->k else a->k end)
        from (select jsonb_object_keys(a) k union select jsonb_object_keys(b)) keys), '{}'::jsonb)
    else b end
$$;

create or replace function public.keys_within(d jsonb, allowed text[]) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_object_keys(coalesce(d, '{}'::jsonb)) k where k <> all(allowed))
$$;


-- The write function public.commit_ops is in the next migration (20261224200100_store_rules.sql).
revoke all on function public.whoami() from public, anon;
grant execute on function public.whoami() to authenticated;
revoke all on function public.auth_email(), public.is_owner(), public.member_data(), public.is_member(), public.has_perm(text) from public, anon;
grant execute on function public.auth_email(), public.is_owner(), public.member_data(), public.is_member(), public.has_perm(text) to authenticated;

-- live updates to every open phone (each phone only receives rows its RLS allows)
do $$
declare t text;
begin
  foreach t in array array['config','members','products','product_costs','sales','stock_moves','expenses','rate_history','activity','approvals'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
