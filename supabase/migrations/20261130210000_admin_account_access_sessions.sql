ALTER TABLE public.admin_squad_access_sessions
  ALTER COLUMN team_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS access_mode text NOT NULL DEFAULT 'squad'
    CHECK (access_mode IN ('squad', 'account')),
  ADD COLUMN IF NOT EXISTS target_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS target_email text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'admin_squad_access_target_check'
      AND conrelid = 'public.admin_squad_access_sessions'::regclass
  ) THEN
    ALTER TABLE public.admin_squad_access_sessions
      ADD CONSTRAINT admin_squad_access_target_check CHECK (
    (access_mode = 'squad' AND team_id IS NOT NULL AND target_user_id IS NULL)
    OR (access_mode = 'account' AND target_user_id IS NOT NULL AND target_email IS NOT NULL)
  );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS admin_account_access_target
  ON public.admin_squad_access_sessions(target_user_id, started_at DESC)
  WHERE access_mode = 'account';
