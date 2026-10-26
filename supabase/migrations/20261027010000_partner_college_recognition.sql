-- 20261027010000_partner_college_recognition.sql
-- Migration: Partner College Recognition Programme & Awards Module

-- 1. Extend colleges table with partner recognition and coordinator fields
ALTER TABLE colleges
  ADD COLUMN IF NOT EXISTS partner_status TEXT NOT NULL DEFAULT 'interested'
    CHECK (partner_status IN ('invited', 'interested', 'partner', 'declined')),
  ADD COLUMN IF NOT EXISTS principal_name TEXT,
  ADD COLUMN IF NOT EXISTS principal_designation TEXT,
  ADD COLUMN IF NOT EXISTS coordinator_name TEXT,
  ADD COLUMN IF NOT EXISTS coordinator_email TEXT,
  ADD COLUMN IF NOT EXISTS coordinator_phone TEXT,
  ADD COLUMN IF NOT EXISTS logo_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS logo_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS milestone_target INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS circular_issued BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS kit_sent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS coordinator_access_token TEXT DEFAULT gen_random_uuid()::text;

CREATE INDEX IF NOT EXISTS idx_colleges_partner_status ON colleges(partner_status);
CREATE INDEX IF NOT EXISTS idx_colleges_coordinator_token ON colleges(coordinator_access_token);

-- 2. Extend leaderboard_config with recognition display mode & spotlight
ALTER TABLE leaderboard_config
  ADD COLUMN IF NOT EXISTS public_display_mode TEXT NOT NULL DEFAULT 'recognition'
    CHECK (public_display_mode IN ('recognition', 'full_ranking')),
  ADD COLUMN IF NOT EXISTS public_display_label TEXT NOT NULL DEFAULT 'Campus Spotlight',
  ADD COLUMN IF NOT EXISTS show_rank_numbers_in_top10 BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS spotlight_college_id UUID REFERENCES colleges(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS spotlight_headline TEXT,
  ADD COLUMN IF NOT EXISTS spotlight_text TEXT,
  ADD COLUMN IF NOT EXISTS spotlight_image_url TEXT;

-- 3. Create award_categories table
CREATE TABLE IF NOT EXISTS award_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  rule_type TEXT NOT NULL CHECK (rule_type IN ('auto', 'manual')),
  rule_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  eligibility_notes TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_award_categories_active ON award_categories(active);
CREATE INDEX IF NOT EXISTS idx_award_categories_display_order ON award_categories(display_order);

-- 4. Create awards table
CREATE TABLE IF NOT EXISTS awards (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  category_id TEXT NOT NULL REFERENCES award_categories(id) ON DELETE CASCADE,
  college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  note TEXT,
  published BOOLEAN NOT NULL DEFAULT FALSE,
  certificate_generated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(category_id, college_id)
);

CREATE INDEX IF NOT EXISTS idx_awards_category ON awards(category_id);
CREATE INDEX IF NOT EXISTS idx_awards_college ON awards(college_id);
CREATE INDEX IF NOT EXISTS idx_awards_published ON awards(published);

-- 5. Create event_credibility_content table
CREATE TABLE IF NOT EXISTS event_credibility_content (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
