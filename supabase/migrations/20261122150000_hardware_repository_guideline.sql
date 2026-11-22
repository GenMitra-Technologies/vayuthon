UPDATE public.rules
SET bullet_points = (
  SELECT jsonb_agg(
    CASE WHEN bullet = 'Version Control: Every squad must push regular git commits to a public or private GitHub repository throughout the hackathon.'
      THEN 'Version Control: Hardware-only squads may submit without a repository. All other squads must push regular commits to a GitHub or GitLab repository accessible to the jury.'
      ELSE bullet
    END ORDER BY position
  )
  FROM jsonb_array_elements_text(bullet_points) WITH ORDINALITY AS points(bullet, position)
)
WHERE edition_slug = '2026'
  AND section_number = '02'
  AND bullet_points @> '["Version Control: Every squad must push regular git commits to a public or private GitHub repository throughout the hackathon."]'::jsonb;
