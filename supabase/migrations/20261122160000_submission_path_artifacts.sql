ALTER TABLE public.submissions
  ADD COLUMN source_archive_url text,
  ADD COLUMN evidence_url text,
  ADD COLUMN results_summary text;

UPDATE public.rules
SET bullet_points = (
  SELECT jsonb_agg(
    CASE WHEN bullet LIKE 'Version Control:%'
      THEN 'Project Evidence: Software and hybrid squads submit a repository or source archive. Hardware squads provide a prototype video and build evidence. Deep tech and other squads provide a primary artifact and a walkthrough or results summary.'
      ELSE bullet
    END ORDER BY position
  )
  FROM jsonb_array_elements_text(bullet_points) WITH ORDINALITY AS points(bullet, position)
)
WHERE edition_slug = '2026' AND section_number = '02';
