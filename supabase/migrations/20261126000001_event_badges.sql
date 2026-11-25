create table public.event_badge_designs (
  edition_slug text primary key references public.event_config(edition_slug),
  layout jsonb not null
);

create table public.event_badge_batches (
  id uuid primary key,
  edition_slug text not null references public.event_config(edition_slug),
  name text not null,
  quantity integer not null check (quantity between 1 and 500),
  layout jsonb not null,
  created_at timestamptz not null default now(),
  unique (id, edition_slug)
);

create table public.event_badges (
  serial integer generated always as identity primary key,
  edition_slug text not null,
  batch_id uuid not null,
  token uuid not null unique default gen_random_uuid(),
  participant_id uuid references public.participants(id) on delete set null,
  voided_at timestamptz,
  foreign key (batch_id, edition_slug) references public.event_badge_batches(id, edition_slug),
  check (voided_at is null or participant_id is null)
);

create index event_badge_batches_edition on public.event_badge_batches (edition_slug, created_at desc);
create index event_badges_batch on public.event_badges (batch_id, serial);
create unique index event_badges_active_participant on public.event_badges (participant_id)
  where participant_id is not null;

alter table public.event_badge_designs enable row level security;
alter table public.event_badge_batches enable row level security;
alter table public.event_badges enable row level security;
revoke all on public.event_badge_designs, public.event_badge_batches, public.event_badges from anon, authenticated;
grant select, insert, update on public.event_badge_designs to service_role;
grant select, insert on public.event_badge_batches, public.event_badges to service_role;
grant update on public.event_badges to service_role;
grant usage on sequence public.event_badges_serial_seq to service_role;

create function public.create_event_badge_batch(
  p_id uuid, p_edition text, p_name text, p_quantity integer, p_layout jsonb
) returns void language plpgsql set search_path = '' as $$
begin
  insert into public.event_badge_batches (id, edition_slug, name, quantity, layout)
    values (p_id, p_edition, p_name, p_quantity, p_layout)
    on conflict (id) do nothing;
  if found then
    insert into public.event_badges (batch_id, edition_slug)
      select p_id, p_edition from generate_series(1, p_quantity);
  elsif not exists (
    select 1 from public.event_badge_batches where id = p_id and edition_slug = p_edition
      and name = p_name and quantity = p_quantity and layout = p_layout
  ) then
    raise exception 'Batch request already used with different settings' using errcode = '23505';
  end if;
end;
$$;

create function public.search_event_badge_participants(p_edition text, p_query text)
returns table (id uuid, name text, team text, role text, affiliation text)
language sql stable set search_path = '' as $$
  select p.id, p.name, t.team_name,
    case when p.is_captain then 'Captain' else 'Team member' end,
    coalesce(nullif(p.organization, ''), p.college)
  from public.participants p join public.teams t on t.id = p.team_id
  where p.edition_slug = p_edition and t.edition_slug = p_edition
    and strpos(lower(concat_ws(' ', p.name, t.team_name, p.college, p.organization)), lower(p_query)) > 0
  order by p.name, p.id
  limit 25;
$$;

create function public.change_event_badge(
  p_edition text, p_serial integer, p_expected uuid, p_participant uuid,
  p_action text, p_replacement integer
) returns boolean language plpgsql set search_path = '' as $$
declare
  current_badge public.event_badges;
begin
  -- Lock in serial order so two desks can safely operate on overlapping badges.
  perform serial from public.event_badges
    where edition_slug = p_edition and serial in (p_serial, p_replacement)
    order by serial for update;
  select * into current_badge from public.event_badges
    where edition_slug = p_edition and serial = p_serial;
  if not found or current_badge.voided_at is not null
    or current_badge.participant_id is distinct from p_expected then
    return false;
  end if;

  if p_action = 'assign' then
    perform p.id from public.participants p join public.teams t on t.id = p.team_id
      where p.id = p_participant and p.edition_slug = p_edition and t.edition_slug = p_edition
      for key share of p;
    if not found then return false; end if;
    update public.event_badges set participant_id = p_participant where serial = p_serial;
  elsif p_action = 'replace' then
    if p_expected is null or p_serial = p_replacement or not exists (
      select 1 from public.event_badges where serial = p_replacement
        and edition_slug = p_edition and participant_id is null and voided_at is null
    ) then return false; end if;
    update public.event_badges set voided_at = now(), participant_id = null where serial = p_serial;
    update public.event_badges set participant_id = p_expected where serial = p_replacement;
  elsif p_action = 'void' then
    update public.event_badges set voided_at = now(), participant_id = null where serial = p_serial;
  else
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public.create_event_badge_batch(uuid, text, text, integer, jsonb),
  public.search_event_badge_participants(text, text),
  public.change_event_badge(text, integer, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.create_event_badge_batch(uuid, text, text, integer, jsonb),
  public.search_event_badge_participants(text, text),
  public.change_event_badge(text, integer, uuid, uuid, text, integer) to service_role;
