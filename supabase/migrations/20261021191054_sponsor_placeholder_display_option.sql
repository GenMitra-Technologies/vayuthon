-- Partnership-category cards are a public fallback before any sponsor is
-- published. Admins may explicitly retain them after sponsors are live.
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS show_partnership_categories_with_sponsors BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.event_config.show_partnership_categories_with_sponsors IS
  'When true, show partnership opportunity cards alongside active sponsors; otherwise cards are shown only when no active sponsor exists.';
