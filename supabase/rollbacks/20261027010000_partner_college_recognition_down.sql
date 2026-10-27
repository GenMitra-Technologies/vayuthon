-- 20261027010000_partner_college_recognition_down.sql
-- Reversible Rollback for Partner College Recognition Programme

DROP TABLE IF EXISTS event_credibility_content CASCADE;
DROP TABLE IF EXISTS awards CASCADE;
DROP TABLE IF EXISTS award_categories CASCADE;

ALTER TABLE leaderboard_config
  DROP COLUMN IF EXISTS spotlight_image_url,
  DROP COLUMN IF EXISTS spotlight_text,
  DROP COLUMN IF EXISTS spotlight_headline,
  DROP COLUMN IF EXISTS spotlight_college_id,
  DROP COLUMN IF EXISTS show_rank_numbers_in_top10,
  DROP COLUMN IF EXISTS public_display_label,
  DROP COLUMN IF EXISTS public_display_mode;

ALTER TABLE colleges
  DROP COLUMN IF EXISTS coordinator_access_token,
  DROP COLUMN IF EXISTS kit_sent,
  DROP COLUMN IF EXISTS circular_issued,
  DROP COLUMN IF EXISTS milestone_target,
  DROP COLUMN IF EXISTS logo_consent_at,
  DROP COLUMN IF EXISTS logo_consent,
  DROP COLUMN IF EXISTS coordinator_phone,
  DROP COLUMN IF EXISTS coordinator_email,
  DROP COLUMN IF EXISTS coordinator_name,
  DROP COLUMN IF EXISTS principal_designation,
  DROP COLUMN IF EXISTS principal_name,
  DROP COLUMN IF EXISTS partner_status;
