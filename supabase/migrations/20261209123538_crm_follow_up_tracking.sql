-- Preserve existing ownership-free leads, date-only callbacks, notes, and statuses.
-- Both tables remain RLS enabled and service-role only.
ALTER TABLE public.helpdesk_leads
  ADD COLUMN owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN follow_up_time time(0),
  DROP CONSTRAINT helpdesk_leads_stage_check,
  ADD CONSTRAINT helpdesk_leads_stage_check
    CHECK (stage IN ('new', 'contacted', 'interested', 'no_reply', 'follow_up', 'needs_help', 'converted', 'not_interested')),
  ADD CONSTRAINT helpdesk_leads_callback_time_requires_date
    CHECK (follow_up_time IS NULL OR (next_follow_up_at IS NOT NULL AND follow_up_time < TIME '24:00'));

ALTER TABLE public.helpdesk_user_leads
  ADD COLUMN owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN follow_up_time time(0),
  DROP CONSTRAINT helpdesk_user_leads_stage_check,
  ADD CONSTRAINT helpdesk_user_leads_stage_check
    CHECK (stage IN ('new', 'contacted', 'interested', 'no_reply', 'follow_up', 'needs_help', 'converted', 'not_interested')),
  ADD CONSTRAINT helpdesk_user_leads_callback_time_requires_date
    CHECK (follow_up_time IS NULL OR (next_follow_up_at IS NOT NULL AND follow_up_time < TIME '24:00'));

-- Partial indexes support foreign-key cleanup when a staff profile is deleted.
CREATE INDEX helpdesk_leads_owner_idx ON public.helpdesk_leads(owner_id) WHERE owner_id IS NOT NULL;
CREATE INDEX helpdesk_user_leads_owner_idx ON public.helpdesk_user_leads(owner_id) WHERE owner_id IS NOT NULL;
