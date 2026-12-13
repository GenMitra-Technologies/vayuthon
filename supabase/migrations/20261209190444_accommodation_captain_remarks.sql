ALTER TABLE public.accommodation_requests
  ADD COLUMN captain_remark text CHECK (captain_remark IS NULL OR char_length(btrim(captain_remark)) BETWEEN 1 AND 1000),
  ADD COLUMN captain_remark_revision integer NOT NULL DEFAULT 0 CHECK (captain_remark_revision >= 0);

-- Existing RLS and revocations keep these fields out of direct client access.
GRANT UPDATE (captain_remark, captain_remark_revision) ON public.accommodation_requests TO service_role;
