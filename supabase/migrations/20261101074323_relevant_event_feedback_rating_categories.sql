BEGIN;

-- Accept the new complete rating set while retaining legacy records and clients.
CREATE OR REPLACE FUNCTION public.is_valid_event_feedback_category_ratings(p_ratings jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE
    WHEN jsonb_typeof(p_ratings) <> 'object' THEN false
    ELSE
      NOT EXISTS (
        SELECT 1 FROM jsonb_each(p_ratings) AS rating(key, value)
        WHERE key NOT IN ('event_experience', 'registration', 'venue_facilities', 'food_refreshments', 'website_issue', 'suggestion', 'other')
           OR jsonb_typeof(value) <> 'number'
           OR (value #>> '{}') !~ '^[1-5]$'
      )
      AND (
        (SELECT count(*) = 4 FROM jsonb_object_keys(p_ratings))
        AND p_ratings ?& ARRAY['event_experience', 'registration', 'venue_facilities', 'food_refreshments']
        OR NOT (p_ratings ?| ARRAY['venue_facilities', 'food_refreshments'])
      )
  END;
$$;
REVOKE ALL ON FUNCTION public.is_valid_event_feedback_category_ratings(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_valid_event_feedback_category_ratings(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.event_feedback_stats(p_edition_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH categories(key) AS (
    VALUES ('event_experience'), ('registration'), ('venue_facilities'), ('food_refreshments'),
           ('website_issue'), ('suggestion'), ('other')
  ), scores AS (
    SELECT f.id, category.key AS category, COALESCE(
      (f.category_ratings ->> category.key)::smallint,
      CASE WHEN f.category = category.key THEN f.rating END
    ) AS rating
    FROM public.event_feedback AS f
    CROSS JOIN categories AS category
    WHERE f.edition_slug = p_edition_slug
  ), category_averages AS (
    SELECT category, jsonb_build_object('count', count(rating), 'average', avg(rating)) AS summary
    FROM scores GROUP BY category
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.event_feedback WHERE edition_slug = p_edition_slug),
    'totalRatings', count(rating),
    'average', avg(rating),
    'ratings', jsonb_build_object(
      '1', count(*) FILTER (WHERE rating = 1), '2', count(*) FILTER (WHERE rating = 2),
      '3', count(*) FILTER (WHERE rating = 3), '4', count(*) FILTER (WHERE rating = 4),
      '5', count(*) FILTER (WHERE rating = 5)
    ),
    'categoryAverages', (SELECT jsonb_object_agg(category, summary) FROM category_averages)
  ) FROM scores;
$$;
REVOKE ALL ON FUNCTION public.event_feedback_stats(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_feedback_stats(text) TO service_role;

COMMIT;
