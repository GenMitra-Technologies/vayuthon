-- Track only bans applied by ambassador suspension so shared accounts are restored safely.
ALTER TABLE public.ambassadors
  ADD COLUMN IF NOT EXISTS auth_access_banned_by_ambassador BOOLEAN NOT NULL DEFAULT false;
