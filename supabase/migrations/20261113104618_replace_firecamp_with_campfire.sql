-- Standardize the public activity name without changing its schedule entry.
UPDATE public.schedule_items
SET
  title = 'Early-Morning Campfire & Recharge',
  description = 'A supervised early-morning campfire and recharge break for overnight builders; workspace activity continues for squads that opt out.',
  badge_text = 'CAMPFIRE',
  updated_at = NOW()
WHERE edition_slug = '2026'
  AND display_order = 8
  AND title = 'Early-Morning Firecamp & Recharge';
