alter table public.event_config
  add column if not exists certificate_template jsonb;

comment on column public.event_config.certificate_template is
  'Organizer controlled certificate design, including editable text, theme, artwork, and SVG layout positions.';
