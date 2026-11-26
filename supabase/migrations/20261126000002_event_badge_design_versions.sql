create table public.event_badge_design_versions (
  id uuid primary key,
  edition_slug text not null references public.event_config(edition_slug),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  layout jsonb not null check (jsonb_typeof(layout) = 'object'),
  created_at timestamptz not null default now()
);

create index event_badge_design_versions_edition
  on public.event_badge_design_versions (edition_slug, created_at desc, id desc);

alter table public.event_badge_design_versions enable row level security;
revoke all on public.event_badge_design_versions from anon, authenticated;
grant select, insert on public.event_badge_design_versions to service_role;

create function public.create_event_badge_design_version(
  p_id uuid, p_edition text, p_name text, p_layout jsonb
) returns table (id uuid, name text, created_at timestamptz)
language plpgsql set search_path = '' as $$
begin
  insert into public.event_badge_design_versions as version (id, edition_slug, name, layout)
    values (p_id, p_edition, p_name, p_layout)
    on conflict on constraint event_badge_design_versions_pkey do nothing;
  return query
    select version.id, version.name, version.created_at
      from public.event_badge_design_versions as version
      where version.id = p_id and version.edition_slug = p_edition
        and version.name = p_name and version.layout = p_layout;
  if not found then
    raise exception 'Design version request conflicts with an existing snapshot' using errcode = '23505';
  end if;
end;
$$;

revoke all on function public.create_event_badge_design_version(uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_event_badge_design_version(uuid, text, text, jsonb) to service_role;
