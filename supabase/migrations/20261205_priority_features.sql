-- ============================================================
-- Stimia — funzioni prioritarie (2026-12-05)
--
-- - Portale offerte fornitori tramite link tokenizzato.
-- - Registro errori applicativi (diagnostica).
-- - Versione schema 6.
--
-- Idempotente. Da eseguire nel SQL Editor di Supabase.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Registro errori applicativi
-- ------------------------------------------------------------
create table if not exists public.app_errors (
  id          bigserial primary key,
  user_id     uuid references auth.users (id) on delete set null,
  email       text,
  message     text not null,
  stack       text,
  context     text,
  url         text,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create index if not exists app_errors_created_idx on public.app_errors (created_at desc);
create index if not exists app_errors_user_idx on public.app_errors (user_id, created_at desc);

alter table public.app_errors enable row level security;

drop policy if exists app_errors_insert_own on public.app_errors;
create policy app_errors_insert_own
on public.app_errors
for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists app_errors_select_own on public.app_errors;
create policy app_errors_select_own
on public.app_errors
for select
to authenticated
using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 2. Portale offerte fornitori
-- ------------------------------------------------------------
create table if not exists public.rfq_invites (
  id            uuid primary key default gen_random_uuid(),
  token         uuid not null unique default gen_random_uuid(),
  project_id    text not null references public.projects (id) on delete cascade,
  rfq_id        text not null,
  company_name  text not null default '',
  email         text,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default (now() + interval '30 days'),
  used_at       timestamptz
);

create index if not exists rfq_invites_project_idx on public.rfq_invites (project_id);

create table if not exists public.rfq_offers (
  id            uuid primary key default gen_random_uuid(),
  invite_id     uuid not null unique references public.rfq_invites (id) on delete cascade,
  project_id    text not null references public.projects (id) on delete cascade,
  rfq_id        text not null,
  company_name  text not null default '',
  prices        jsonb not null default '{}'::jsonb,
  notes         text,
  total         numeric(14, 2) not null default 0,
  submitted_at  timestamptz not null default now()
);

create index if not exists rfq_offers_project_idx on public.rfq_offers (project_id, submitted_at desc);

alter table public.rfq_invites enable row level security;
alter table public.rfq_offers enable row level security;

drop policy if exists rfq_invites_member_read on public.rfq_invites;
create policy rfq_invites_member_read
on public.rfq_invites
for select
to authenticated
using (
  exists (
    select 1 from public.projects p
    where p.id = rfq_invites.project_id
      and (p.owner_id = auth.uid() or public.is_project_member(p.id))
  )
);

drop policy if exists rfq_offers_member_read on public.rfq_offers;
create policy rfq_offers_member_read
on public.rfq_offers
for select
to authenticated
using (
  exists (
    select 1 from public.projects p
    where p.id = rfq_offers.project_id
      and (p.owner_id = auth.uid() or public.is_project_member(p.id))
  )
);

-- Crea un invito: solo proprietario o collaboratore con permessi di modifica.
create or replace function public.stimia_create_rfq_invite(
  p_project_id text,
  p_rfq_id text,
  p_company_name text,
  p_email text default null,
  p_valid_days integer default 30
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token uuid;
  v_allowed boolean;
begin
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id
      and (p.owner_id = auth.uid() or public.is_project_writer(p.id))
  ) into v_allowed;

  if not v_allowed then
    raise exception 'Permesso negato per il progetto.';
  end if;

  insert into public.rfq_invites (project_id, rfq_id, company_name, email, created_by, expires_at)
  values (
    p_project_id,
    p_rfq_id,
    coalesce(p_company_name, ''),
    p_email,
    auth.uid(),
    now() + make_interval(days => greatest(coalesce(p_valid_days, 30), 1))
  )
  returning token into v_token;

  return v_token::text;
end;
$$;

revoke all on function public.stimia_create_rfq_invite(text, text, text, text, integer) from public, anon;
grant execute on function public.stimia_create_rfq_invite(text, text, text, text, integer) to authenticated;

-- Lettura pubblica dell'invito (il token è il segreto).
create or replace function public.stimia_get_rfq_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_invite public.rfq_invites%rowtype;
  v_project public.projects%rowtype;
  v_items jsonb;
  v_offer jsonb;
  v_deadline bigint;
begin
  select * into v_invite
  from public.rfq_invites
  where token::text = p_token
  limit 1;

  if not found then
    raise exception 'Invito non trovato.';
  end if;

  if v_invite.expires_at < now() then
    raise exception 'Invito scaduto.';
  end if;

  select * into v_project
  from public.projects
  where id = v_invite.project_id;

  if not found then
    raise exception 'Progetto non disponibile.';
  end if;

  with recursive nodes as (
    select v_project.payload -> 'rootWBS' as node
    union all
    select jsonb_array_elements(coalesce(n.node -> 'children', '[]'::jsonb))
    from nodes n
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', item ->> 'id',
    'code', coalesce(item ->> 'code', ''),
    'description', coalesce(item ->> 'description', ''),
    'uom', coalesce(item ->> 'uom', ''),
    'qty', coalesce((item ->> 'qty')::numeric, 0)
  )), '[]'::jsonb)
  into v_items
  from nodes n
  cross join lateral jsonb_array_elements(coalesce(n.node -> 'items', '[]'::jsonb)) as item
  where coalesce(item ->> 'id', '') <> '';

  select coalesce(max((r ->> 'deadline')::bigint), null)
  into v_deadline
  from jsonb_array_elements(coalesce(v_project.payload -> 'rfqRequests', '[]'::jsonb)) r
  where r ->> 'id' = v_invite.rfq_id;

  select jsonb_build_object(
    'id', o.id,
    'inviteId', o.invite_id,
    'companyName', o.company_name,
    'notes', o.notes,
    'total', o.total,
    'prices', o.prices,
    'submittedAt', (extract(epoch from o.submitted_at) * 1000)::bigint
  )
  into v_offer
  from public.rfq_offers o
  where o.invite_id = v_invite.id
  limit 1;

  return jsonb_build_object(
    'token', v_invite.token,
    'projectId', v_invite.project_id,
    'projectName', v_project.name,
    'rfqId', v_invite.rfq_id,
    'companyName', v_invite.company_name,
    'deadline', v_deadline,
    'expiresAt', (extract(epoch from v_invite.expires_at) * 1000)::bigint,
    'items', v_items,
    'existingOffer', v_offer
  );
end;
$$;

revoke all on function public.stimia_get_rfq_invite(text) from public;
grant execute on function public.stimia_get_rfq_invite(text) to anon, authenticated;

-- Invio offerta dal fornitore: il token autorizza la scrittura.
create or replace function public.stimia_submit_rfq_offer(
  p_token text,
  p_prices jsonb,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.rfq_invites%rowtype;
  v_total numeric(14, 2) := 0;
  v_offer public.rfq_offers%rowtype;
  v_key text;
  v_value text;
begin
  select * into v_invite
  from public.rfq_invites
  where token::text = p_token
  limit 1;

  if not found then
    raise exception 'Invito non trovato.';
  end if;

  if v_invite.expires_at < now() then
    raise exception 'Invito scaduto.';
  end if;

  if p_prices is null or jsonb_typeof(p_prices) <> 'object' then
    raise exception 'Prezzi non validi.';
  end if;

  for v_key, v_value in select key, value from jsonb_each_text(p_prices) loop
    if v_value !~ '^[0-9]+([.][0-9]+)?$' then
      raise exception 'Prezzo non valido per la voce %.', v_key;
    end if;
    v_total := v_total + v_value::numeric;
  end loop;

  insert into public.rfq_offers (invite_id, project_id, rfq_id, company_name, prices, notes, total)
  values (v_invite.id, v_invite.project_id, v_invite.rfq_id, v_invite.company_name, p_prices, p_notes, v_total)
  on conflict (invite_id) do update
    set prices = excluded.prices,
        notes = excluded.notes,
        total = excluded.total,
        submitted_at = now()
  returning * into v_offer;

  update public.rfq_invites
  set used_at = now()
  where id = v_invite.id;

  -- Aggiorna lo stato della richiesta nel progetto, se presente.
  update public.projects p
  set payload = jsonb_set(
        p.payload,
        '{rfqRequests}',
        coalesce((
          select jsonb_agg(
            case when r ->> 'id' = v_invite.rfq_id
              then r || jsonb_build_object('status', 'risposta')
              else r
            end
          )
          from jsonb_array_elements(coalesce(p.payload -> 'rfqRequests', '[]'::jsonb)) r
        ), '[]'::jsonb),
        true
      ),
      last_modified = (extract(epoch from now()) * 1000)::bigint
  where p.id = v_invite.project_id;

  return jsonb_build_object('id', v_offer.id, 'total', v_offer.total);
end;
$$;

revoke all on function public.stimia_submit_rfq_offer(text, jsonb, text) from public;
grant execute on function public.stimia_submit_rfq_offer(text, jsonb, text) to anon, authenticated;

-- Permessi espliciti: le policy RLS restano l'unico filtro sui dati.
grant select, insert on public.app_errors to authenticated;
grant usage, select on sequence public.app_errors_id_seq to authenticated;
grant select on public.rfq_invites to authenticated;
grant select on public.rfq_offers to authenticated;
revoke all on public.app_errors from anon;
revoke all on public.rfq_invites from anon;
revoke all on public.rfq_offers from anon;

-- ------------------------------------------------------------
-- 3. Versione schema
-- ------------------------------------------------------------
insert into public.schema_meta (id, version)
values ('stimia', 6)
on conflict (id) do update
  set version = greatest(public.schema_meta.version, excluded.version),
      applied_at = now();
