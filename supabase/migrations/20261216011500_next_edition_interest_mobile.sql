-- Existing email-only opt-ins stay intact. The revised consent version requires mobile.
ALTER TABLE public.next_edition_interest
  ADD COLUMN mobile_number text,
  ADD CONSTRAINT next_edition_interest_mobile_format
    CHECK (mobile_number IS NULL OR mobile_number ~ '^[+][1-9][0-9]{7,14}$'),
  ADD CONSTRAINT next_edition_interest_v2_mobile_required
    CHECK (consent_notice_version <> 'next-edition-registration-v2' OR mobile_number IS NOT NULL);

COMMENT ON COLUMN public.next_edition_interest.mobile_number IS
  'Self-reported contact number for next-edition registration updates only. Null for older opt-ins.';
