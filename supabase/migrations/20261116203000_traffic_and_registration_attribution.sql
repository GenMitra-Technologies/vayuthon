-- ----------------------------------------------------------------------------
-- Migration: Traffic & Registration Attribution + Viewer Tracking
-- Tracks the source of registrations (UTM, Referrer, Landing Page)
-- and viewer traffic (Pageviews, Live Stream audience)
-- ----------------------------------------------------------------------------

-- 1. Extend Teams table with digital marketing & attribution metadata
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS utm_source TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS utm_term TEXT,
  ADD COLUMN IF NOT EXISTS utm_content TEXT,
  ADD COLUMN IF NOT EXISTS initial_referrer TEXT,
  ADD COLUMN IF NOT EXISTS landing_path TEXT,
  ADD COLUMN IF NOT EXISTS attribution_raw JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Indexes for rapid attribution reporting
CREATE INDEX IF NOT EXISTS idx_teams_utm_source ON public.teams (utm_source) WHERE utm_source IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_teams_utm_campaign ON public.teams (utm_campaign) WHERE utm_campaign IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_teams_initial_referrer ON public.teams (initial_referrer) WHERE initial_referrer IS NOT NULL;

-- 2. Extend Visitors table (on-site attendees) with source/channel question
ALTER TABLE public.visitors
  ADD COLUMN IF NOT EXISTS source TEXT;

-- 3. Dedicated lightweight, privacy-friendly Viewer & Pageview Analytics table
CREATE TABLE IF NOT EXISTS public.analytics_pageviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL DEFAULT '2026' REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  path TEXT NOT NULL,
  referrer TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  device_type TEXT CHECK (device_type IN ('mobile', 'desktop', 'tablet', 'bot', 'unknown')),
  visitor_id TEXT,
  is_live_stream BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fast aggregation indexes
CREATE INDEX IF NOT EXISTS idx_analytics_pageviews_path_created ON public.analytics_pageviews (path, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_pageviews_source ON public.analytics_pageviews (utm_source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_pageviews_live ON public.analytics_pageviews (is_live_stream, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_pageviews_created_at ON public.analytics_pageviews (created_at DESC);

-- Row Level Security
ALTER TABLE public.analytics_pageviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.analytics_pageviews FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.analytics_pageviews TO service_role;
