-- Ensure the 2026 public registration plans are active and match the prices
-- used by the registration UI and payment validation.
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS registration_plans jsonb NOT NULL DEFAULT
    '[{"id":"team_pass","name":"Team Pass","price":499,"description":"Hackathon entry for the whole squad","includes_food":false,"active":true,"sort_order":1},{"id":"team_pass_meals","name":"Team Pass + Meals","price":1199,"description":"Hackathon entry with lunch and dinner for all registered members","includes_food":true,"active":true,"sort_order":2}]'::jsonb;

UPDATE public.event_config
SET registration_plans = jsonb_build_array(
  jsonb_build_object(
    'id', 'team_pass',
    'name', 'Team Pass',
    'price', 499,
    'description', 'Hackathon entry for the whole squad',
    'includes_food', false,
    'active', true,
    'sort_order', 1
  ),
  jsonb_build_object(
    'id', 'team_pass_meals',
    'name', 'Team Pass + Meals',
    'price', 1199,
    'description', 'Hackathon entry with lunch and dinner for all registered members',
    'includes_food', true,
    'active', true,
    'sort_order', 2
  )
)
WHERE edition_slug = '2026';
