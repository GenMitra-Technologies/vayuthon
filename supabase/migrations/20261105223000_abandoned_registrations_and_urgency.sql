-- Abandoned registration tracking, reminder sequence, waitlist, urgency signals, and abandonment feedback.
-- All columns and tables are additive.

-- 1. Track checkout start, reminders sent, and unsubscribe status on teams
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS checkout_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_reminder_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reminders_sent_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unsubscribed_from_reminders BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_teams_unpaid_reminders ON public.teams (edition_slug, status, reminders_sent_count, unsubscribed_from_reminders)
  WHERE status NOT IN ('confirmed', 'checked_in');

-- 2. Event config toggles and intervals for abandoned reminders and urgency signals
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS abandoned_reminders_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS abandoned_reminders_enabled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS abandoned_reminders_config JSONB NOT NULL DEFAULT '{"intervals_hours": [1, 24, 72], "low_capacity_threshold": 10, "final_reminder_hours_before_close": 24, "daily_cap": 100}'::jsonb,
  ADD COLUMN IF NOT EXISTS completing_payment_signal_enabled BOOLEAN NOT NULL DEFAULT false;

-- 3. Registration waitlist when confirmed-squad capacity cutoff is reached
CREATE TABLE IF NOT EXISTS public.registration_waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  squad_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'notified', 'registered', 'cancelled')),
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_registration_waitlist_status ON public.registration_waitlist (edition_slug, status);

-- 4. Abandonment feedback collection
CREATE TABLE IF NOT EXISTS public.abandoned_registration_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL DEFAULT '2026',
  team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('price', 'teammates', 'dates', 'other')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_abandoned_feedback_team ON public.abandoned_registration_feedback (edition_slug, reason);

-- 5. Email logs for auditing, duplicate prevention, and test assertion
CREATE TABLE IF NOT EXISTS public.email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL DEFAULT '2026',
  recipient_email TEXT NOT NULL,
  template_type TEXT NOT NULL,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_logs_recipient ON public.email_logs (edition_slug, recipient_email, template_type);

-- 6. Access control: service_role only
ALTER TABLE public.registration_waitlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abandoned_registration_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.registration_waitlist FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.abandoned_registration_feedback FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.email_logs FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.registration_waitlist TO service_role;
GRANT ALL ON public.abandoned_registration_feedback TO service_role;
GRANT ALL ON public.email_logs TO service_role;

