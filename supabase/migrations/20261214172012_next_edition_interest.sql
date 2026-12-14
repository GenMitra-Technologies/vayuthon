-- This is a contact opt-in, not a registration or a squad waitlist entry.
CREATE TABLE public.next_edition_interest (
  after_edition_slug text NOT NULL CHECK (after_edition_slug ~ '^[a-zA-Z0-9-]{1,32}$'),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) <= 254
                             AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  consent_notice_version text NOT NULL CHECK (char_length(consent_notice_version) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (after_edition_slug, email)
);

CREATE INDEX next_edition_interest_recent_idx
  ON public.next_edition_interest (created_at DESC, after_edition_slug, email);

ALTER TABLE public.next_edition_interest ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.next_edition_interest FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.next_edition_interest TO service_role;

COMMENT ON TABLE public.next_edition_interest IS
  'Self-reported email opt-ins for news about the edition after after_edition_slug. Never treat these rows as reservations, registrations or verified email addresses.';
