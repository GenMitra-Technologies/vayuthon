alter table public.event_badge_design_versions
  add column revision integer not null default 1 check (revision > 0);

grant update (layout, revision) on public.event_badge_design_versions to service_role;
