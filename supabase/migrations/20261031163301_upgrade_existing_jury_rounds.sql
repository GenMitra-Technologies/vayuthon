-- Upgrade an earlier jury installation without resetting rounds or scores.
-- Also supports a fresh installation when the one-time installer was not run.
-- Run this whole file in the dedicated V2 database. Repeating it preserves data.
BEGIN;
ALTER TABLE public.event_config DROP CONSTRAINT IF EXISTS event_config_status_check;
ALTER TABLE public.event_config ADD CONSTRAINT event_config_status_check CHECK (status IN ('DRAFT','REGISTRATION_OPEN','REGISTRATION_CLOSED','DEVELOPMENT','FLOOR_EVALUATION','EVALUATION','FINAL_JURY','RESULTS_PUBLISHED','ARCHIVED'));
CREATE TABLE IF NOT EXISTS public.jury_rounds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
 kind text NOT NULL CHECK (kind IN ('legacy','floor','final')),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','open','closed')),
 min_reviews integer NOT NULL DEFAULT 2 CHECK (min_reviews BETWEEN 2 AND 10),
 judge_ids uuid[] NOT NULL DEFAULT '{}',
 allow_generalists boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (edition_slug, kind), UNIQUE(id, edition_slug)
);
CREATE UNIQUE INDEX IF NOT EXISTS jury_one_open_round ON public.jury_rounds(edition_slug) WHERE status='open';
CREATE TABLE IF NOT EXISTS public.jury_finalists (
 edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
 team_id uuid NOT NULL REFERENCES public.teams(id),
 selected_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (edition_slug, team_id)
);
CREATE TABLE IF NOT EXISTS public.jury_round_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
 actor text NOT NULL,
 action text NOT NULL,
 reason text NOT NULL CHECK (char_length(btrim(reason)) >= 5),
 details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.jury_rounds ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0;
-- A similarly named table from another application must not be guessed into this schema.
DO $$ BEGIN
 IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='jury_rounds' AND column_name IN ('id','edition_slug','kind','status','min_reviews','judge_ids','allow_generalists','revision','updated_at')) <> 9 THEN
  RAISE EXCEPTION 'Existing jury_rounds schema does not match VAYUTHON. Inspect its columns before upgrading; no data has been changed.';
 END IF;
END $$;
INSERT INTO public.jury_rounds(edition_slug,kind,status)
 SELECT edition_slug, kind, CASE WHEN kind='legacy' THEN 'closed' ELSE 'pending' END
 FROM public.event_config CROSS JOIN (VALUES ('legacy'),('floor'),('final')) AS k(kind) ON CONFLICT (edition_slug,kind) DO NOTHING;
CREATE OR REPLACE FUNCTION public.seed_jury_rounds() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 INSERT INTO public.jury_rounds(edition_slug,kind,status) VALUES(NEW.edition_slug,'legacy','closed'),(NEW.edition_slug,'floor','pending'),(NEW.edition_slug,'final','pending');
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS seed_jury_rounds ON public.event_config;
CREATE TRIGGER seed_jury_rounds AFTER INSERT ON public.event_config FOR EACH ROW EXECUTE FUNCTION public.seed_jury_rounds();
REVOKE ALL ON FUNCTION public.seed_jury_rounds() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.seed_jury_rounds() TO service_role;
-- Incomplete drafts retain NULL criteria. Submitted cards are checked by the trigger.
ALTER TABLE public.evaluations
 ALTER COLUMN score_innovation DROP NOT NULL, ALTER COLUMN score_innovation DROP DEFAULT,
 ALTER COLUMN score_feasibility DROP NOT NULL, ALTER COLUMN score_feasibility DROP DEFAULT,
 ALTER COLUMN score_presentation DROP NOT NULL, ALTER COLUMN score_presentation DROP DEFAULT,
 ALTER COLUMN score_impact DROP NOT NULL, ALTER COLUMN score_impact DROP DEFAULT;
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS round_id uuid, ADD COLUMN IF NOT EXISTS correction_reason text;
-- The table alteration holds an exclusive lock until COMMIT. Temporarily
-- remove the prior guard only to backfill unclassified rows in this transaction.
DROP TRIGGER IF EXISTS guard_round_evaluation ON public.evaluations;
UPDATE public.evaluations e SET round_id=r.id FROM public.jury_rounds r WHERE e.round_id IS NULL AND r.edition_slug=e.edition_slug AND r.kind='legacy';
ALTER TABLE public.evaluations ALTER COLUMN round_id SET NOT NULL;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.evaluations'::regclass AND conname='evaluations_round_edition_fk') THEN
  ALTER TABLE public.evaluations ADD CONSTRAINT evaluations_round_edition_fk FOREIGN KEY(round_id,edition_slug) REFERENCES public.jury_rounds(id,edition_slug);
 END IF;
END $$;
ALTER TABLE public.evaluations DROP CONSTRAINT IF EXISTS evaluations_team_id_judge_id_key;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.evaluations'::regclass AND conname='evaluations_team_judge_round_key') THEN
  ALTER TABLE public.evaluations ADD CONSTRAINT evaluations_team_judge_round_key UNIQUE(team_id,judge_id,round_id);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS evaluations_round_status ON public.evaluations(round_id,status);
ALTER TABLE public.podium_locks ADD COLUMN IF NOT EXISTS round_id uuid REFERENCES public.jury_rounds(id), ADD COLUMN IF NOT EXISTS decision_reason text;
ALTER TABLE public.jury_deliberations ADD COLUMN IF NOT EXISTS round_id uuid REFERENCES public.jury_rounds(id);
ALTER TABLE public.jury_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jury_finalists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jury_round_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jury_rounds,public.jury_finalists,public.jury_round_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.jury_rounds TO service_role;
GRANT SELECT,INSERT,DELETE ON public.jury_finalists TO service_role;
GRANT SELECT,INSERT ON public.jury_round_events TO service_role;
-- All score writes go through the Worker; old direct-client policies cannot bypass round controls.
REVOKE ALL ON public.evaluations, public.jury_deliberations, public.jury_deliberation_votes, public.podium_locks FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.guard_round_evaluation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r public.jury_rounds; t public.teams; phase text;
BEGIN
 SELECT status INTO phase FROM public.event_config WHERE edition_slug=NEW.edition_slug FOR UPDATE;
 SELECT * INTO r FROM public.jury_rounds WHERE id=NEW.round_id AND edition_slug=NEW.edition_slug;
 IF r.id IS NULL OR r.kind='legacy' OR r.status<>'open' THEN RAISE EXCEPTION 'This evaluation round is closed.'; END IF;
 IF phase NOT IN ('FLOOR_EVALUATION','EVALUATION','FINAL_JURY') OR (r.kind='final' AND phase<>'FINAL_JURY') THEN RAISE EXCEPTION 'Event phase does not allow this round.'; END IF;
 IF EXISTS(SELECT 1 FROM public.podium_locks WHERE edition_slug=NEW.edition_slug) THEN RAISE EXCEPTION 'Official podium is locked.'; END IF;
 SELECT * INTO t FROM public.teams WHERE id=NEW.team_id AND edition_slug=NEW.edition_slug AND status IN ('confirmed','checked_in');
 IF t.id IS NULL THEN RAISE EXCEPTION 'Team is not eligible for this edition.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=NEW.judge_id AND role='judge') THEN RAISE EXCEPTION 'Only a judge can submit an evaluation.'; END IF;
 IF r.kind='final' THEN
   IF NOT NEW.judge_id=ANY(r.judge_ids) OR NOT EXISTS(SELECT 1 FROM public.jury_finalists WHERE edition_slug=NEW.edition_slug AND team_id=NEW.team_id) THEN RAISE EXCEPTION 'Judge or team is not assigned to the final round.'; END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM public.team_staff_assignments WHERE team_id=NEW.team_id AND staff_id=NEW.judge_id AND assignment_type='jury') THEN RAISE EXCEPTION 'Judge is not assigned to this team.'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.judge_id AND (p.id=t.captain_user_id OR lower(p.email)=lower(t.captain_email) OR EXISTS(SELECT 1 FROM public.participants m WHERE m.team_id=t.id AND (lower(m.email)=lower(p.email) OR (length(btrim(p.organization))>3 AND lower(btrim(m.college))=lower(btrim(p.organization))))))) THEN RAISE EXCEPTION 'Conflict of interest.'; END IF;
 IF TG_OP='UPDATE' AND (OLD.round_id<>NEW.round_id OR OLD.team_id<>NEW.team_id OR OLD.judge_id<>NEW.judge_id OR OLD.edition_slug<>NEW.edition_slug) THEN RAISE EXCEPTION 'Scorecard identity cannot change.'; END IF;
 IF NEW.status='submitted' AND (NEW.score_innovation IS NULL OR NEW.score_feasibility IS NULL OR NEW.score_presentation IS NULL OR NEW.score_impact IS NULL OR char_length(btrim(coalesce(NEW.feedback_strengths,'')))<5 OR char_length(btrim(coalesce(NEW.feedback_improvements,'')))<5 OR char_length(btrim(coalesce(NEW.feedback_next_steps,'')))<5) THEN RAISE EXCEPTION 'Complete scores and constructive feedback are required.'; END IF;
 IF TG_OP='UPDATE' AND OLD.status='submitted' AND (to_jsonb(OLD)-ARRAY['updated_at','correction_reason','total_score']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['updated_at','correction_reason','total_score']) THEN
   IF char_length(btrim(coalesce(NEW.correction_reason,'')))<5 THEN RAISE EXCEPTION 'A correction reason is required for submitted evaluations.'; END IF;
   INSERT INTO public.evaluation_corrections(evaluation_id,team_id,judge_id,edition_slug,prior_values,new_values,actor_id,reason)
    VALUES(OLD.id,OLD.team_id,OLD.judge_id,OLD.edition_slug,to_jsonb(OLD),to_jsonb(NEW)||jsonb_build_object('total_score',NEW.score_innovation+NEW.score_feasibility+NEW.score_presentation+NEW.score_impact),NEW.judge_id,NEW.correction_reason);
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_round_evaluation ON public.evaluations;
CREATE TRIGGER guard_round_evaluation BEFORE INSERT OR UPDATE ON public.evaluations FOR EACH ROW EXECUTE FUNCTION public.guard_round_evaluation();

CREATE OR REPLACE FUNCTION public.jury_round_action(p_edition text,p_actor text,p_action text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE f public.jury_rounds; fin public.jury_rounds; reason text:=btrim(coalesce(p_payload->>'reason','')); ids uuid[]; panel uuid[]; v_kind text:=p_payload->>'kind'; v_lock public.podium_locks; v_session public.jury_deliberations; v_expected jsonb; v_actor uuid; v_min integer:=coalesce((p_payload->>'minReviews')::int,2);
BEGIN
 PERFORM 1 FROM public.event_config WHERE edition_slug=p_edition FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Event edition not found.'; END IF;
 IF char_length(reason)<5 THEN RAISE EXCEPTION 'Record a reason of at least five characters.'; END IF;
 IF p_actor ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  v_actor:=p_actor::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_actor AND role='admin') THEN RAISE EXCEPTION 'Administrator required.'; END IF;
 ELSIF p_actor<>'system_admin' THEN RAISE EXCEPTION 'Administrator required.'; END IF;
 INSERT INTO public.jury_rounds(edition_slug,kind,status) VALUES(p_edition,'floor','pending'),(p_edition,'final','pending') ON CONFLICT DO NOTHING;
 SELECT * INTO f FROM public.jury_rounds WHERE edition_slug=p_edition AND kind='floor';
 SELECT * INTO fin FROM public.jury_rounds WHERE edition_slug=p_edition AND kind='final';
 SELECT * INTO v_lock FROM public.podium_locks WHERE edition_slug=p_edition ORDER BY created_at DESC LIMIT 1;
 IF p_action='lock' AND v_lock.is_published THEN RAISE EXCEPTION 'Official results are already published. Locked results cannot be altered.'; END IF;
 IF p_action='lock' AND v_lock.id IS NOT NULL AND v_lock.prize_mappings=p_payload->'winners' THEN RETURN jsonb_build_object('success',true,'podiumLock',to_jsonb(v_lock)); END IF;
 IF p_action<>'publish' AND v_lock.id IS NOT NULL THEN RAISE EXCEPTION 'Podium is locked; rounds and decisions cannot change.'; END IF;
 IF p_action IN ('deliberation','lock') THEN
  IF p_action='lock' AND (p_payload->>'expectedRoundRevision' IS NULL OR (p_payload->>'expectedRoundRevision')::int<>fin.revision) THEN RAISE EXCEPTION 'Final round changed while preparing results. Refresh and confirm again.'; END IF;
  IF fin.status<>'closed' THEN RAISE EXCEPTION 'Close final judging before confirming winners.'; END IF;
  IF EXISTS(SELECT 1 FROM public.jury_finalists s WHERE s.edition_slug=p_edition AND (SELECT count(*) FROM public.evaluations WHERE round_id=fin.id AND team_id=s.team_id AND status='submitted')<fin.min_reviews) THEN RAISE EXCEPTION 'Every finalist needs complete final reviews.'; END IF;
  IF (SELECT count(*) FROM unnest(fin.judge_ids) j WHERE NOT EXISTS(SELECT 1 FROM public.jury_finalists s WHERE s.edition_slug=p_edition AND NOT EXISTS(SELECT 1 FROM public.evaluations e WHERE e.round_id=fin.id AND e.team_id=s.team_id AND e.judge_id=j AND e.status='submitted')))<cardinality(fin.judge_ids) THEN RAISE EXCEPTION 'Every selected final-panel judge must review every finalist.'; END IF;
  IF NOT fin.allow_generalists AND EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id=candidate.team_id WHERE candidate.edition_slug=p_edition AND (SELECT count(*) FROM public.evaluations e JOIN public.profiles p ON p.id=e.judge_id WHERE e.round_id=fin.id AND e.team_id=t.id AND e.status='submitted' AND EXISTS(SELECT 1 FROM unnest(t.domain_tags) d CROSS JOIN unnest(p.expertise_domains) x WHERE regexp_replace(lower(d),'[^a-z0-9]','','g')=regexp_replace(lower(x),'[^a-z0-9]','','g')))<fin.min_reviews) THEN RAISE EXCEPTION 'Each finalist needs qualifying domain-expert reviews or an approved generalist policy.'; END IF;
 END IF;
 IF p_action='open' THEN
  IF v_kind='floor' THEN
   IF f.status<>'pending' OR fin.status<>'pending' THEN RAISE EXCEPTION 'Use reopen for a closed round.'; END IF;
   UPDATE public.jury_rounds SET revision=revision+1,status='open',min_reviews=v_min,updated_at=now() WHERE id=f.id;
   UPDATE public.event_config SET status='FLOOR_EVALUATION',current_phase='FLOOR_EVALUATION',updated_at=now() WHERE edition_slug=p_edition;
  ELSIF v_kind='final' THEN
   IF f.status<>'closed' OR fin.status<>'pending' OR (SELECT count(*) FROM public.jury_finalists WHERE edition_slug=p_edition)<3 THEN RAISE EXCEPTION 'Close floor evaluation and confirm at least three finalists first.'; END IF;
   SELECT array_agg(value::uuid) INTO panel FROM jsonb_array_elements_text(p_payload->'judgeIds');
   IF coalesce(cardinality(panel),0)<v_min OR cardinality(panel)<>(SELECT count(DISTINCT x) FROM unnest(panel) x) THEN RAISE EXCEPTION 'Choose a shared final panel with enough distinct judges.'; END IF;
   IF EXISTS(SELECT 1 FROM unnest(panel) x WHERE NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=x AND role='judge')) THEN RAISE EXCEPTION 'Final panel must contain judge accounts.'; END IF;
   IF EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id=candidate.team_id CROSS JOIN public.profiles p WHERE candidate.edition_slug=p_edition AND p.id=ANY(panel) AND (t.captain_user_id=p.id OR lower(t.captain_email)=lower(p.email) OR EXISTS(SELECT 1 FROM public.participants m WHERE m.team_id=t.id AND (lower(m.email)=lower(p.email) OR (length(btrim(p.organization))>3 AND lower(btrim(m.college))=lower(btrim(p.organization))))))) THEN RAISE EXCEPTION 'A final-panel judge has a conflict with a finalist.'; END IF;
   IF NOT coalesce((p_payload->>'allowGeneralists')::boolean,false) AND EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id=candidate.team_id WHERE candidate.edition_slug=p_edition AND (SELECT count(*) FROM public.profiles p WHERE p.id=ANY(panel) AND EXISTS(SELECT 1 FROM unnest(t.domain_tags) d CROSS JOIN unnest(p.expertise_domains) x WHERE regexp_replace(lower(d),'[^a-z0-9]','','g')=regexp_replace(lower(x),'[^a-z0-9]','','g')))<v_min) THEN RAISE EXCEPTION 'Choose sufficient domain experts for every finalist or explicitly allow generalist qualification.'; END IF;
   UPDATE public.jury_rounds SET revision=revision+1,status='open',judge_ids=panel,min_reviews=v_min,allow_generalists=coalesce((p_payload->>'allowGeneralists')::boolean,false),updated_at=now() WHERE id=fin.id;
   UPDATE public.event_config SET status='FINAL_JURY',current_phase='FINAL_JURY',updated_at=now() WHERE edition_slug=p_edition;
  ELSE RAISE EXCEPTION 'Choose floor or final round.'; END IF;
 ELSIF p_action='close' THEN
  UPDATE public.jury_rounds SET revision=revision+1,status='closed',updated_at=now() WHERE edition_slug=p_edition AND jury_rounds.kind=v_kind AND status='open';
  IF NOT FOUND THEN RAISE EXCEPTION 'Round is not open.'; END IF;
 ELSIF p_action='reopen' THEN
  IF v_kind='floor' AND fin.status<>'pending' THEN RAISE EXCEPTION 'Floor round cannot reopen after final judging starts.'; END IF;
  IF EXISTS(SELECT 1 FROM public.jury_deliberations WHERE edition_slug=p_edition AND round_id=fin.id) THEN RAISE EXCEPTION 'Deliberation has started; do not change scored results.'; END IF;
  UPDATE public.jury_rounds SET revision=revision+1,status='open',updated_at=now() WHERE edition_slug=p_edition AND jury_rounds.kind=v_kind AND jury_rounds.kind IN ('floor','final') AND status='closed';
  IF NOT FOUND THEN RAISE EXCEPTION 'Round is not closed.'; END IF;
  IF v_kind='floor' THEN DELETE FROM public.jury_finalists WHERE edition_slug=p_edition; END IF;
  UPDATE public.event_config SET status=CASE WHEN v_kind='floor' THEN 'FLOOR_EVALUATION' ELSE 'FINAL_JURY' END,current_phase=CASE WHEN v_kind='floor' THEN 'FLOOR_EVALUATION' ELSE 'FINAL_JURY' END,updated_at=now() WHERE edition_slug=p_edition;
 ELSIF p_action='finalists' THEN
  IF f.status<>'closed' OR fin.status<>'pending' THEN RAISE EXCEPTION 'Select finalists after floor closes and before final judging starts.'; END IF;
  SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(p_payload->'teamIds');
  IF coalesce(cardinality(ids),0)<3 OR cardinality(ids)<>(SELECT count(DISTINCT x) FROM unnest(ids) x) THEN RAISE EXCEPTION 'Select at least three distinct finalists.'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(ids) x WHERE NOT EXISTS(SELECT 1 FROM public.teams WHERE id=x AND edition_slug=p_edition AND status IN ('confirmed','checked_in'))) THEN RAISE EXCEPTION 'Finalists must be eligible teams from this edition.'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(ids) x WHERE (SELECT count(*) FROM public.evaluations WHERE team_id=x AND round_id=f.id AND status='submitted')<f.min_reviews) THEN RAISE EXCEPTION 'Each finalist needs the required submitted floor reviews.'; END IF;
  DELETE FROM public.jury_finalists WHERE edition_slug=p_edition;
  INSERT INTO public.jury_finalists(edition_slug,team_id) SELECT p_edition,x FROM unnest(ids) x;
 ELSIF p_action='deliberation' THEN
  IF fin.status<>'closed' THEN RAISE EXCEPTION 'Close final judging before deliberation.'; END IF;
  SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(p_payload->'teamIds');
  IF coalesce(cardinality(ids),0)<2 OR cardinality(ids)<>(SELECT count(DISTINCT x) FROM unnest(ids) x) OR EXISTS(SELECT 1 FROM unnest(ids) x WHERE NOT EXISTS(SELECT 1 FROM public.jury_finalists WHERE edition_slug=p_edition AND team_id=x)) THEN RAISE EXCEPTION 'Choose distinct finalists for deliberation.'; END IF;
  IF EXISTS(SELECT 1 FROM public.jury_deliberations WHERE edition_slug=p_edition AND round_id=fin.id) THEN RAISE EXCEPTION 'A final deliberation already exists.'; END IF;
  INSERT INTO public.jury_deliberations(edition_slug,round_id,title,status,top_squad_ids) VALUES(p_edition,fin.id,coalesce(p_payload->>'title','Final Jury Deliberation'),'active',to_jsonb(ids)) RETURNING * INTO v_session;
 ELSIF p_action='lock' THEN
  IF jsonb_array_length(p_payload->'winners')<>3 OR (SELECT count(DISTINCT value->>'teamId') FROM jsonb_array_elements(p_payload->'winners'))<>3 OR (SELECT count(DISTINCT (value->>'rank')::int) FROM jsonb_array_elements(p_payload->'winners') WHERE (value->>'rank')::int BETWEEN 1 AND 3)<>3 OR (SELECT count(DISTINCT value->>'prizeId') FROM jsonb_array_elements(p_payload->'winners'))<>3 THEN RAISE EXCEPTION 'Choose three distinct teams, ranks 1–3, and three distinct prizes.'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'winners') w WHERE NOT EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id=candidate.team_id WHERE candidate.edition_slug=p_edition AND t.edition_slug=p_edition AND t.status IN ('confirmed','checked_in') AND candidate.team_id=(w->>'teamId')::uuid) OR NOT EXISTS(SELECT 1 FROM public.prizes WHERE edition_slug=p_edition AND id=(w->>'prizeId')::uuid)) THEN RAISE EXCEPTION 'Winners must be finalists and prizes must belong to this event.'; END IF;
  -- Override reasons are required for all confirmations, including tie resolutions.
  INSERT INTO public.podium_locks(edition_slug,locked_by,round_id,decision_reason,scoring_method,ranking_data,prize_mappings,calibration_diagnostics)
    VALUES(p_edition,v_actor,fin.id,reason,'final_round_raw_mean',coalesce(p_payload->'ranking','[]'),p_payload->'winners',coalesce(p_payload->'calibration','{}')) RETURNING * INTO v_lock;
  IF p_payload->>'deliberationId' IS NOT NULL THEN
   UPDATE public.jury_deliberations SET status='certified',certified_at=now(),certified_by=v_actor,certified_podium=p_payload->'winners' WHERE id=(p_payload->>'deliberationId')::uuid AND edition_slug=p_edition AND round_id=fin.id AND status IN ('active','head_to_head');
   IF NOT FOUND THEN RAISE EXCEPTION 'Active final deliberation not found.'; END IF;
  END IF;
 ELSIF p_action='publish' THEN
  IF v_lock.id IS NULL THEN RAISE EXCEPTION 'Confirm and lock the winners before publishing.'; END IF;
  UPDATE public.podium_locks SET is_published=true,published_at=coalesce(published_at,now()),published_by=v_actor,updated_at=now() WHERE id=v_lock.id;
  UPDATE public.event_config SET status='RESULTS_PUBLISHED',current_phase='RESULTS_PUBLISHED',updated_at=now() WHERE edition_slug=p_edition;
 ELSE RAISE EXCEPTION 'Unknown jury action.'; END IF;
 INSERT INTO public.jury_round_events(edition_slug,actor,action,reason,details) VALUES(p_edition,p_actor,p_action,reason,p_payload);
 RETURN jsonb_build_object('success',true,'podiumLock',to_jsonb(v_lock),'session',to_jsonb(v_session));
END $$;
CREATE OR REPLACE FUNCTION public.guard_final_jury_vote() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d public.jury_deliberations; r public.jury_rounds;
BEGIN
 SELECT * INTO d FROM public.jury_deliberations WHERE id=NEW.deliberation_id;
 PERFORM 1 FROM public.event_config WHERE edition_slug=d.edition_slug FOR UPDATE;
 SELECT * INTO d FROM public.jury_deliberations WHERE id=NEW.deliberation_id;
 SELECT * INTO r FROM public.jury_rounds WHERE id=d.round_id;
 IF r.kind IS DISTINCT FROM 'final' OR r.status IS DISTINCT FROM 'closed' OR d.status NOT IN ('active','head_to_head') OR NOT NEW.judge_id=ANY(r.judge_ids) OR NOT d.top_squad_ids @> to_jsonb(ARRAY[NEW.selected_squad_id]) OR char_length(btrim(coalesce(NEW.rationale,'')))<5 OR EXISTS(SELECT 1 FROM public.podium_locks WHERE edition_slug=d.edition_slug) THEN RAISE EXCEPTION 'Voting is closed, unauthorized, or the candidate/rationale is invalid.'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_final_jury_vote ON public.jury_deliberation_votes;
CREATE TRIGGER guard_final_jury_vote BEFORE INSERT OR UPDATE ON public.jury_deliberation_votes FOR EACH ROW EXECUTE FUNCTION public.guard_final_jury_vote();
REVOKE ALL ON FUNCTION public.guard_final_jury_vote() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_final_jury_vote() TO service_role;
REVOKE ALL ON FUNCTION public.jury_round_action(text,text,text,jsonb),public.guard_round_evaluation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jury_round_action(text,text,text,jsonb),public.guard_round_evaluation() TO service_role;
COMMIT;
