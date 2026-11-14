-- Migration: 20261114203000_squad_complaints_and_coordinator_actions.sql
-- Enables squad members to lodge hackathon-related complaints and concerns,
-- and allows administrators to triage, assign to coordinators, resolve issues,
-- and log administrative/disciplinary actions against coordinators.

CREATE TABLE IF NOT EXISTS public.squad_complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  
  category TEXT NOT NULL CHECK (category IN (
    'facility_power',
    'wifi_connectivity',
    'mentorship',
    'food_refreshments',
    'coordinator_conduct',
    'judging_schedule',
    'safety_conduct',
    'other'
  )),
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 10 AND 2000),
  zone_or_table TEXT NOT NULL DEFAULT '',
  
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'assigned', 'in_progress', 'resolved', 'escalated')),
  assigned_coordinator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  coordinator_instructions TEXT CHECK (coordinator_instructions IS NULL OR char_length(coordinator_instructions) <= 1500),
  
  action_taken_type TEXT CHECK (action_taken_type IS NULL OR action_taken_type IN (
    'none',
    'issue_resolved',
    'coordinator_warned',
    'coordinator_reassigned',
    'coordinator_privileges_revoked',
    'false_alarm'
  )),
  resolution_note TEXT CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1500),
  internal_admin_notes TEXT CHECK (internal_admin_notes IS NULL OR char_length(internal_admin_notes) <= 2000),
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_squad_complaints_team ON public.squad_complaints(team_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_squad_complaints_edition_status ON public.squad_complaints(edition_slug, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_squad_complaints_coordinator ON public.squad_complaints(assigned_coordinator_id, status);
CREATE INDEX IF NOT EXISTS idx_squad_complaints_category_severity ON public.squad_complaints(category, severity);

-- Administrative & Disciplinary Actions against Coordinators
CREATE TABLE IF NOT EXISTS public.coordinator_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  coordinator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  complaint_id UUID REFERENCES public.squad_complaints(id) ON DELETE SET NULL,
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action_type TEXT NOT NULL CHECK (action_type IN ('warning', 'reassign_zone', 'revoke_operations', 'role_downgrade', 'deactivate')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1500),
  new_zone TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coordinator_actions_coordinator ON public.coordinator_actions(coordinator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_coordinator_actions_complaint ON public.coordinator_actions(complaint_id);

ALTER TABLE public.squad_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coordinator_actions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.squad_complaints, public.coordinator_actions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.squad_complaints, public.coordinator_actions TO service_role;
