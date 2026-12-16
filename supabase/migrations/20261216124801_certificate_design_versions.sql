-- Named certificate snapshots are private and separate from the active edition template.
create table public.certificate_design_versions (
  id uuid primary key default gen_random_uuid(),
  edition_slug text not null references public.event_config (edition_slug) on delete cascade,
  name text not null check (char_length(name) between 1 and 100 and btrim(name) = name),
  kind text not null check (kind in ('participant', 'winner', 'special_award')),
  design jsonb not null check (jsonb_typeof(design) = 'object'
    and jsonb_typeof(design->'elements') = 'array' and design ? 'elements'
    and octet_length(design::text) <= 5030000),
  created_at timestamptz not null default now()
);
create index certificate_design_versions_edition_kind_date
  on public.certificate_design_versions (edition_slug, kind, created_at desc, id desc);
alter table public.certificate_design_versions enable row level security;
revoke all on table public.certificate_design_versions from public, anon, authenticated, service_role;
grant select, insert on table public.certificate_design_versions to service_role;
