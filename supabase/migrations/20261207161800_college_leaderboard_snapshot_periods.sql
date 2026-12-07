BEGIN;

-- Preserve each schedule period while keeping the existing writer and conflict key unchanged.
CREATE TABLE IF NOT EXISTS public.leaderboard_snapshot_periods (
  edition_slug text NOT NULL,
  snapshot_type text NOT NULL CHECK (snapshot_type IN ('daily', 'weekly', 'manual')),
  scope text NOT NULL,
  snapshot_date date NOT NULL,
  ranked_rows jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (edition_slug, snapshot_type, scope, snapshot_date)
);

ALTER TABLE public.leaderboard_snapshot_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leaderboard_snapshot_periods FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leaderboard_snapshot_periods TO service_role;

CREATE OR REPLACE FUNCTION public.mirror_college_leaderboard_snapshot_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $snapshot_period$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.leaderboard_snapshot_periods
    WHERE edition_slug = OLD.edition_slug AND scope = OLD.scope AND snapshot_date = OLD.snapshot_date;
    RETURN OLD;
  END IF;

  INSERT INTO public.leaderboard_snapshot_periods
    (edition_slug, snapshot_type, scope, snapshot_date, ranked_rows, created_at)
  VALUES (NEW.edition_slug, NEW.snapshot_type, NEW.scope, NEW.snapshot_date, NEW.ranked_rows, NEW.created_at)
  ON CONFLICT (edition_slug, snapshot_type, scope, snapshot_date)
  DO UPDATE SET ranked_rows = EXCLUDED.ranked_rows, created_at = EXCLUDED.created_at;

  RETURN NEW;
END;
$snapshot_period$;

REVOKE ALL ON FUNCTION public.mirror_college_leaderboard_snapshot_period() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mirror_college_leaderboard_snapshot_period() TO service_role;

-- Installing the trigger and backfilling in one transaction avoids a gap for older writers.
LOCK TABLE public.leaderboard_snapshots IN SHARE ROW EXCLUSIVE MODE;
DROP TRIGGER IF EXISTS mirror_college_leaderboard_snapshot_period ON public.leaderboard_snapshots;
CREATE TRIGGER mirror_college_leaderboard_snapshot_period
AFTER INSERT OR UPDATE OR DELETE ON public.leaderboard_snapshots
FOR EACH ROW EXECUTE FUNCTION public.mirror_college_leaderboard_snapshot_period();

-- Copy only records that still exist. Previously overwritten periods cannot be reconstructed.
INSERT INTO public.leaderboard_snapshot_periods AS prior
  (edition_slug, snapshot_type, scope, snapshot_date, ranked_rows, created_at)
SELECT edition_slug, snapshot_type, scope, snapshot_date, ranked_rows, created_at
FROM public.leaderboard_snapshots
ON CONFLICT (edition_slug, snapshot_type, scope, snapshot_date)
DO UPDATE SET ranked_rows = EXCLUDED.ranked_rows, created_at = EXCLUDED.created_at
WHERE EXCLUDED.created_at > prior.created_at;

COMMIT;
