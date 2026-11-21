ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS submission_open_at TIMESTAMPTZ;
