BEGIN;

CREATE FUNCTION public.is_valid_event_feedback_category_ratings(p_ratings jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE
    WHEN jsonb_typeof(p_ratings) <> 'object' THEN false
    ELSE NOT EXISTS (
      SELECT 1
      FROM jsonb_each(p_ratings) AS rating(key, value)
      WHERE key NOT IN ('event_experience', 'registration', 'website_issue', 'suggestion', 'other')
         OR jsonb_typeof(value) <> 'number'
         OR (value #>> '{}') !~ '^[1-5]$'
    )
  END;
$$;
REVOKE ALL ON FUNCTION public.is_valid_event_feedback_category_ratings(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_valid_event_feedback_category_ratings(jsonb) TO service_role;

ALTER TABLE public.event_feedback
  ADD COLUMN category_ratings jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.event_feedback
SET category_ratings = jsonb_build_object(category, rating)
WHERE category <> 'all_categories';

ALTER TABLE public.event_feedback
  DROP CONSTRAINT event_feedback_category_check,
  ADD CONSTRAINT event_feedback_category_check
    CHECK (category IN ('event_experience', 'registration', 'website_issue', 'suggestion', 'other', 'all_categories')),
  ADD CONSTRAINT event_feedback_category_ratings_check
    CHECK (public.is_valid_event_feedback_category_ratings(category_ratings));

CREATE OR REPLACE FUNCTION public.event_feedback_stats(p_edition_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH scores AS (
    SELECT f.id, category.key AS category, COALESCE(
      (f.category_ratings ->> category.key)::smallint,
      CASE WHEN f.category = category.key THEN f.rating END
    ) AS rating
    FROM public.event_feedback AS f
    CROSS JOIN (VALUES
      ('event_experience'), ('registration'), ('website_issue'), ('suggestion'), ('other')
    ) AS category(key)
    WHERE f.edition_slug = p_edition_slug
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.event_feedback WHERE edition_slug = p_edition_slug),
    'totalRatings', count(rating),
    'average', avg(rating),
    'ratings', jsonb_build_object(
      '1', count(*) FILTER (WHERE rating = 1),
      '2', count(*) FILTER (WHERE rating = 2),
      '3', count(*) FILTER (WHERE rating = 3),
      '4', count(*) FILTER (WHERE rating = 4),
      '5', count(*) FILTER (WHERE rating = 5)
    ),
    'categoryAverages', jsonb_build_object(
      'event_experience', jsonb_build_object('count', count(rating) FILTER (WHERE category = 'event_experience'), 'average', avg(rating) FILTER (WHERE category = 'event_experience')),
      'registration', jsonb_build_object('count', count(rating) FILTER (WHERE category = 'registration'), 'average', avg(rating) FILTER (WHERE category = 'registration')),
      'website_issue', jsonb_build_object('count', count(rating) FILTER (WHERE category = 'website_issue'), 'average', avg(rating) FILTER (WHERE category = 'website_issue')),
      'suggestion', jsonb_build_object('count', count(rating) FILTER (WHERE category = 'suggestion'), 'average', avg(rating) FILTER (WHERE category = 'suggestion')),
      'other', jsonb_build_object('count', count(rating) FILTER (WHERE category = 'other'), 'average', avg(rating) FILTER (WHERE category = 'other'))
    )
  ) FROM scores;
$$;
REVOKE ALL ON FUNCTION public.event_feedback_stats(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_feedback_stats(text) TO service_role;

COMMIT;
