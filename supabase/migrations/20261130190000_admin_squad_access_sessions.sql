CREATE TABLE IF NOT EXISTS public.admin_squad_access_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  admin_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  system_admin boolean NOT NULL DEFAULT false,
  admin_email text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 8 AND 500),
  access_token_hash text NOT NULL UNIQUE,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  CHECK (expires_at > started_at),
  CHECK (expires_at <= started_at + interval '1 hour')
);

CREATE INDEX IF NOT EXISTS admin_squad_access_active_token
  ON public.admin_squad_access_sessions(access_token_hash, expires_at)
  WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS admin_squad_access_audit
  ON public.admin_squad_access_sessions(team_id, started_at DESC);

ALTER TABLE public.admin_squad_access_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_squad_access_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.admin_squad_access_sessions TO service_role;
