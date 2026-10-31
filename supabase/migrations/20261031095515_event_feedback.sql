BEGIN;
ALTER TABLE public.event_config ADD COLUMN event_feedback_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE public.event_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
  submission_id uuid NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  category text NOT NULL CHECK (category IN ('event_experience', 'registration', 'website_issue', 'suggestion', 'other')),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 3000),
  name text CHECK (char_length(name) <= 100),
  email text CHECK (char_length(email) <= 254),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'resolved')),
  internal_notes text NOT NULL DEFAULT '' CHECK (char_length(internal_notes) <= 3000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_slug, submission_id)
);
CREATE INDEX event_feedback_edition_created_idx ON public.event_feedback (edition_slug, created_at DESC, id DESC);
CREATE INDEX event_feedback_edition_status_idx ON public.event_feedback (edition_slug, status, created_at DESC);
ALTER TABLE public.event_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.event_feedback TO service_role;

-- Invoker privileges and explicit grants keep aggregates private too.
CREATE FUNCTION public.event_feedback_stats(p_edition_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'total', count(*), 'average', avg(rating),
    'ratings', jsonb_build_object(
      '1', count(*) FILTER (WHERE rating = 1),
      '2', count(*) FILTER (WHERE rating = 2),
      '3', count(*) FILTER (WHERE rating = 3),
      '4', count(*) FILTER (WHERE rating = 4),
      '5', count(*) FILTER (WHERE rating = 5)
    )
  ) FROM public.event_feedback WHERE edition_slug = p_edition_slug;
$$;
REVOKE ALL ON FUNCTION public.event_feedback_stats(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_feedback_stats(text) TO service_role;
COMMIT;
