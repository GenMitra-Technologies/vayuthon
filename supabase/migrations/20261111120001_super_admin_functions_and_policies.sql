-- Allow 'super_admin' alongside 'admin' in database triggers, RPCs, and RLS policies.
-- NOTE: Does not modify existing 'admin' profiles automatically.

CREATE OR REPLACE FUNCTION public.assign_profile_public_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_edition_slug TEXT;
  v_entity_code TEXT;
BEGIN
  -- Admin and Super Admin accounts deliberately retain no public event identifier.
  IF NEW.role IN ('admin'::public.app_role, 'super_admin'::public.app_role) OR NEW.public_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT edition_slug INTO v_edition_slug
  FROM public.event_config
  ORDER BY year DESC
  LIMIT 1;

  IF v_edition_slug IS NULL THEN
    RAISE EXCEPTION 'An event configuration is required before allocating a profile identifier';
  END IF;

  v_entity_code := CASE NEW.role::TEXT
    WHEN 'captain' THEN 'CP'
    WHEN 'participant' THEN 'PT'
    WHEN 'judge' THEN 'JD'
    WHEN 'mentor' THEN 'MT'
    WHEN 'volunteer' THEN 'VL'
    WHEN 'onboarder' THEN 'OB'
    WHEN 'coordinator' THEN 'CO'
    WHEN 'ambassador' THEN 'AM'
    ELSE 'PT'
  END;
  NEW.public_id := public.allocate_event_identifier(v_edition_slug, v_entity_code);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_conduct_settings_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF OLD.locked AND NEW.config IS DISTINCT FROM OLD.config THEN
    RAISE EXCEPTION 'Locked rubric cannot be modified';
  END IF;
  IF EXISTS(SELECT 1 FROM public.conduct_marks WHERE edition_slug = OLD.edition_slug) AND
    (NEW.config->'items' IS DISTINCT FROM OLD.config->'items' OR
     NEW.config->'rounds' IS DISTINCT FROM OLD.config->'rounds' OR
     NEW.config->'reasons' IS DISTINCT FROM OLD.config->'reasons') THEN
    RAISE EXCEPTION 'Recorded marks freeze criteria, rounds and reason codes; a new rubric version is required';
  END IF;
  IF OLD.locked AND NOT NEW.locked THEN
    IF length(trim(coalesce(current_setting('conduct.unlock_reason', true), ''))) < 10 OR
       NOT EXISTS(SELECT 1 FROM public.profiles WHERE id::text = current_setting('conduct.unlock_actor', true) AND role IN ('admin', 'super_admin')) THEN
      RAISE EXCEPTION 'Unlock requires an identified admin and an explicit audit reason';
    END IF;
    INSERT INTO public.conduct_audit(edition_slug, actor, action, details)
    VALUES(OLD.edition_slug, current_setting('conduct.unlock_actor', true), 'unlock',
      jsonb_build_object('reason', current_setting('conduct.unlock_reason', true), 'previousRevision', OLD.revision, 'previousConfig', OLD.config));
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.unlock_conduct(p_edition text, p_actor uuid, p_reason text, p_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE s public.conduct_settings;
BEGIN
  IF p_reason IS NULL OR length(trim(p_reason)) < 10 OR length(p_reason) > 2000 THEN
    RAISE EXCEPTION 'Unlock reason must be 10–2000 characters';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id = p_actor AND role IN ('admin', 'super_admin')) THEN
    RAISE EXCEPTION 'Unlock requires an identified admin';
  END IF;
  SELECT * INTO STRICT s FROM public.conduct_settings WHERE edition_slug = p_edition FOR UPDATE;
  IF p_revision IS NULL OR s.revision <> p_revision THEN
    RAISE EXCEPTION 'Rubric changed; reload before unlocking';
  END IF;
  IF NOT s.locked THEN
    RAISE EXCEPTION 'Rubric is already unlocked';
  END IF;
  PERFORM set_config('conduct.unlock_reason', trim(p_reason), true);
  PERFORM set_config('conduct.unlock_actor', p_actor::text, true);
  UPDATE public.conduct_settings SET locked = false, revision = revision + 1, updated_by = p_actor::text, updated_at = now() WHERE edition_slug = p_edition;
  PERFORM set_config('conduct.unlock_reason', '', true);
  PERFORM set_config('conduct.unlock_actor', '', true);
  RETURN jsonb_build_object('unlocked', true, 'revision', s.revision + 1);
END $$;

DO $$
BEGIN
  IF to_regclass('public.jury_rounds') IS NOT NULL THEN
    EXECUTE $ddl$
      CREATE OR REPLACE FUNCTION public.jury_round_action(p_edition text, p_actor text, p_action text, p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $fn$
      DECLARE f public.jury_rounds; fin public.jury_rounds; reason text := btrim(coalesce(p_payload->>'reason', '')); ids uuid[]; panel uuid[]; v_kind text := p_payload->>'kind'; v_lock public.podium_locks; v_session public.jury_deliberations; v_expected jsonb; v_actor uuid; v_min integer := coalesce((p_payload->>'minReviews')::int, 2);
      BEGIN
        PERFORM 1 FROM public.event_config WHERE edition_slug = p_edition FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Event edition not found.'; END IF;
        IF char_length(reason) < 5 THEN RAISE EXCEPTION 'Record a reason of at least five characters.'; END IF;
        IF p_actor ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          v_actor := p_actor::uuid;
          IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id = v_actor AND role IN ('admin', 'super_admin')) THEN RAISE EXCEPTION 'Administrator required.'; END IF;
        ELSIF p_actor <> 'system_admin' THEN RAISE EXCEPTION 'Administrator required.'; END IF;
        INSERT INTO public.jury_rounds(edition_slug, kind, status) VALUES(p_edition, 'floor', 'pending'), (p_edition, 'final', 'pending') ON CONFLICT DO NOTHING;
        SELECT * INTO f FROM public.jury_rounds WHERE edition_slug = p_edition AND kind = 'floor';
        SELECT * INTO fin FROM public.jury_rounds WHERE edition_slug = p_edition AND kind = 'final';
        SELECT * INTO v_lock FROM public.podium_locks WHERE edition_slug = p_edition ORDER BY created_at DESC LIMIT 1;
        IF p_action = 'lock' AND v_lock.is_published THEN RAISE EXCEPTION 'Official results are already published. Locked results cannot be altered.'; END IF;
        IF p_action = 'lock' AND v_lock.id IS NOT NULL AND v_lock.prize_mappings = p_payload->'winners' THEN RETURN jsonb_build_object('success', true, 'podiumLock', to_jsonb(v_lock)); END IF;
        IF p_action <> 'publish' AND v_lock.id IS NOT NULL THEN RAISE EXCEPTION 'Podium is locked; rounds and decisions cannot change.'; END IF;
        IF p_action IN ('deliberation', 'lock') THEN
          IF p_action = 'lock' AND (p_payload->>'expectedRoundRevision' IS NULL OR (p_payload->>'expectedRoundRevision')::int <> fin.revision) THEN RAISE EXCEPTION 'Final round changed while preparing results. Refresh and confirm again.'; END IF;
          IF fin.status <> 'closed' THEN RAISE EXCEPTION 'Close final judging before confirming winners.'; END IF;
          IF EXISTS(SELECT 1 FROM public.jury_finalists s WHERE s.edition_slug = p_edition AND (SELECT count(*) FROM public.evaluations WHERE round_id = fin.id AND team_id = s.team_id AND status = 'submitted') < fin.min_reviews) THEN RAISE EXCEPTION 'Every finalist needs complete final reviews.'; END IF;
          IF (SELECT count(*) FROM unnest(fin.judge_ids) j WHERE NOT EXISTS(SELECT 1 FROM public.jury_finalists s WHERE s.edition_slug = p_edition AND NOT EXISTS(SELECT 1 FROM public.evaluations e WHERE e.round_id = fin.id AND e.team_id = s.team_id AND e.judge_id = j AND e.status = 'submitted'))) < cardinality(fin.judge_ids) THEN RAISE EXCEPTION 'Every selected final-panel judge must review every finalist.'; END IF;
          IF NOT fin.allow_generalists AND EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id = candidate.team_id WHERE candidate.edition_slug = p_edition AND (SELECT count(*) FROM public.evaluations e JOIN public.profiles p ON p.id = e.judge_id WHERE e.round_id = fin.id AND e.team_id = t.id AND e.status = 'submitted' AND EXISTS(SELECT 1 FROM unnest(t.domain_tags) d CROSS JOIN unnest(p.expertise_domains) x WHERE regexp_replace(lower(d), '[^a-z0-9]', '', 'g') = regexp_replace(lower(x), '[^a-z0-9]', '', 'g'))) < fin.min_reviews) THEN RAISE EXCEPTION 'Each finalist needs qualifying domain-expert reviews or an approved generalist policy.'; END IF;
        END IF;
        IF p_action = 'open' THEN
          IF v_kind = 'floor' THEN
            IF f.status <> 'pending' OR fin.status <> 'pending' THEN RAISE EXCEPTION 'Use reopen for a closed round.'; END IF;
            UPDATE public.jury_rounds SET revision = revision + 1, status = 'open', min_reviews = v_min, updated_at = now() WHERE id = f.id;
            UPDATE public.event_config SET status = 'FLOOR_EVALUATION', current_phase = 'FLOOR_EVALUATION', updated_at = now() WHERE edition_slug = p_edition;
          ELSIF v_kind = 'final' THEN
            IF f.status <> 'closed' OR fin.status <> 'pending' OR (SELECT count(*) FROM public.jury_finalists WHERE edition_slug = p_edition) < 3 THEN RAISE EXCEPTION 'Close floor evaluation and confirm at least three finalists first.'; END IF;
            SELECT array_agg(value::uuid) INTO panel FROM jsonb_array_elements_text(p_payload->'judgeIds');
            IF coalesce(cardinality(panel), 0) < v_min OR cardinality(panel) <> (SELECT count(DISTINCT x) FROM unnest(panel) x) THEN RAISE EXCEPTION 'Choose a shared final panel with enough distinct judges.'; END IF;
            IF EXISTS(SELECT 1 FROM unnest(panel) x WHERE NOT EXISTS(SELECT 1 FROM public.profiles WHERE id = x AND role = 'judge')) THEN RAISE EXCEPTION 'Final panel must contain judge accounts.'; END IF;
            IF EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id = candidate.team_id CROSS JOIN public.profiles p WHERE candidate.edition_slug = p_edition AND p.id = ANY(panel) AND (t.captain_user_id = p.id OR lower(t.captain_email) = lower(p.email) OR EXISTS(SELECT 1 FROM public.participants m WHERE m.team_id = t.id AND (lower(m.email) = lower(p.email) OR (length(btrim(p.organization)) > 3 AND lower(btrim(m.college)) = lower(btrim(p.organization))))))) THEN RAISE EXCEPTION 'A final-panel judge has a conflict with a finalist.'; END IF;
            IF NOT coalesce((p_payload->>'allowGeneralists')::boolean, false) AND EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id = candidate.team_id WHERE candidate.edition_slug = p_edition AND (SELECT count(*) FROM public.profiles p WHERE p.id = ANY(panel) AND EXISTS(SELECT 1 FROM unnest(t.domain_tags) d CROSS JOIN unnest(p.expertise_domains) x WHERE regexp_replace(lower(d), '[^a-z0-9]', '', 'g') = regexp_replace(lower(x), '[^a-z0-9]', '', 'g'))) < v_min) THEN RAISE EXCEPTION 'Choose sufficient domain experts for every finalist or explicitly allow generalist qualification.'; END IF;
            UPDATE public.jury_rounds SET revision = revision + 1, status = 'open', judge_ids = panel, min_reviews = v_min, allow_generalists = coalesce((p_payload->>'allowGeneralists')::boolean, false), updated_at = now() WHERE id = fin.id;
            UPDATE public.event_config SET status = 'FINAL_JURY', current_phase = 'FINAL_JURY', updated_at = now() WHERE edition_slug = p_edition;
          ELSE RAISE EXCEPTION 'Choose floor or final round.'; END IF;
        ELSIF p_action = 'close' THEN
          UPDATE public.jury_rounds SET revision = revision + 1, status = 'closed', updated_at = now() WHERE edition_slug = p_edition AND jury_rounds.kind = v_kind AND status = 'open';
          IF NOT FOUND THEN RAISE EXCEPTION 'Round is not open.'; END IF;
        ELSIF p_action = 'reopen' THEN
          IF v_kind = 'floor' AND fin.status <> 'pending' THEN RAISE EXCEPTION 'Floor round cannot reopen after final judging starts.'; END IF;
          IF EXISTS(SELECT 1 FROM public.jury_deliberations WHERE edition_slug = p_edition AND round_id = fin.id) THEN RAISE EXCEPTION 'Deliberation has started; do not change scored results.'; END IF;
          UPDATE public.jury_rounds SET revision = revision + 1, status = 'open', updated_at = now() WHERE edition_slug = p_edition AND jury_rounds.kind = v_kind AND jury_rounds.kind IN ('floor', 'final') AND status = 'closed';
          IF NOT FOUND THEN RAISE EXCEPTION 'Round is not closed.'; END IF;
          IF v_kind = 'floor' THEN DELETE FROM public.jury_finalists WHERE edition_slug = p_edition; END IF;
          UPDATE public.event_config SET status = CASE WHEN v_kind = 'floor' THEN 'FLOOR_EVALUATION' ELSE 'FINAL_JURY' END, current_phase = CASE WHEN v_kind = 'floor' THEN 'FLOOR_EVALUATION' ELSE 'FINAL_JURY' END, updated_at = now() WHERE edition_slug = p_edition;
        ELSIF p_action = 'finalists' THEN
          IF f.status <> 'closed' OR fin.status <> 'pending' THEN RAISE EXCEPTION 'Select finalists after floor closes and before final judging starts.'; END IF;
          SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(p_payload->'teamIds');
          IF coalesce(cardinality(ids), 0) < 3 OR cardinality(ids) <> (SELECT count(DISTINCT x) FROM unnest(ids) x) THEN RAISE EXCEPTION 'Select at least three distinct finalists.'; END IF;
          IF EXISTS(SELECT 1 FROM unnest(ids) x WHERE NOT EXISTS(SELECT 1 FROM public.teams WHERE id = x AND edition_slug = p_edition AND status IN ('confirmed', 'checked_in'))) THEN RAISE EXCEPTION 'Finalists must be eligible teams from this edition.'; END IF;
          IF EXISTS(SELECT 1 FROM unnest(ids) x WHERE (SELECT count(*) FROM public.evaluations WHERE team_id = x AND round_id = f.id AND status = 'submitted') < f.min_reviews) THEN RAISE EXCEPTION 'Each finalist needs the required submitted floor reviews.'; END IF;
          DELETE FROM public.jury_finalists WHERE edition_slug = p_edition;
          INSERT INTO public.jury_finalists(edition_slug, team_id) SELECT p_edition, x FROM unnest(ids) x;
        ELSIF p_action = 'deliberation' THEN
          IF fin.status <> 'closed' THEN RAISE EXCEPTION 'Close final judging before deliberation.'; END IF;
          SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(p_payload->'teamIds');
          IF coalesce(cardinality(ids), 0) < 2 OR cardinality(ids) <> (SELECT count(DISTINCT x) FROM unnest(ids) x) OR EXISTS(SELECT 1 FROM unnest(ids) x WHERE NOT EXISTS(SELECT 1 FROM public.jury_finalists WHERE edition_slug = p_edition AND team_id = x)) THEN RAISE EXCEPTION 'Choose distinct finalists for deliberation.'; END IF;
          IF EXISTS(SELECT 1 FROM public.jury_deliberations WHERE edition_slug = p_edition AND round_id = fin.id) THEN RAISE EXCEPTION 'A final deliberation already exists.'; END IF;
          INSERT INTO public.jury_deliberations(edition_slug, round_id, title, status, top_squad_ids) VALUES(p_edition, fin.id, coalesce(p_payload->>'title', 'Final Jury Deliberation'), 'active', to_jsonb(ids)) RETURNING * INTO v_session;
        ELSIF p_action = 'lock' THEN
          IF jsonb_array_length(p_payload->'winners') <> 3 OR (SELECT count(DISTINCT value->>'teamId') FROM jsonb_array_elements(p_payload->'winners')) <> 3 OR (SELECT count(DISTINCT (value->>'rank')::int) FROM jsonb_array_elements(p_payload->'winners') WHERE (value->>'rank')::int BETWEEN 1 AND 3) <> 3 OR (SELECT count(DISTINCT value->>'prizeId') FROM jsonb_array_elements(p_payload->'winners')) <> 3 THEN RAISE EXCEPTION 'Choose three distinct teams, ranks 1–3, and three distinct prizes.'; END IF;
          IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'winners') w WHERE NOT EXISTS(SELECT 1 FROM public.jury_finalists candidate JOIN public.teams t ON t.id = candidate.team_id WHERE candidate.edition_slug = p_edition AND t.edition_slug = p_edition AND t.status IN ('confirmed', 'checked_in') AND candidate.team_id = (w->>'teamId')::uuid) OR NOT EXISTS(SELECT 1 FROM public.prizes WHERE edition_slug = p_edition AND id = (w->>'prizeId')::uuid)) THEN RAISE EXCEPTION 'Winners must be finalists and prizes must belong to this event.'; END IF;
          INSERT INTO public.podium_locks(edition_slug, locked_by, round_id, decision_reason, scoring_method, ranking_data, prize_mappings, calibration_diagnostics)
            VALUES(p_edition, v_actor, fin.id, reason, 'final_round_raw_mean', coalesce(p_payload->'ranking', '[]'), p_payload->'winners', coalesce(p_payload->'calibration', '{}')) RETURNING * INTO v_lock;
          IF p_payload->>'deliberationId' IS NOT NULL THEN
            UPDATE public.jury_deliberations SET status = 'certified', certified_at = now(), certified_by = v_actor, certified_podium = p_payload->'winners' WHERE id = (p_payload->>'deliberationId')::uuid AND edition_slug = p_edition AND round_id = fin.id AND status IN ('active', 'head_to_head');
            IF NOT FOUND THEN RAISE EXCEPTION 'Active final deliberation not found.'; END IF;
          END IF;
        ELSIF p_action = 'publish' THEN
          IF v_lock.id IS NULL THEN RAISE EXCEPTION 'Confirm and lock the winners before publishing.'; END IF;
          UPDATE public.podium_locks SET is_published = true, published_at = coalesce(published_at, now()), published_by = v_actor, updated_at = now() WHERE id = v_lock.id;
          UPDATE public.event_config SET status = 'RESULTS_PUBLISHED', current_phase = 'RESULTS_PUBLISHED', updated_at = now() WHERE edition_slug = p_edition;
        ELSE RAISE EXCEPTION 'Unknown jury action.'; END IF;
        INSERT INTO public.jury_round_events(edition_slug, actor, action, reason, details) VALUES(p_edition, p_actor, p_action, reason, p_payload);
        RETURN jsonb_build_object('success', true, 'podiumLock', to_jsonb(v_lock), 'session', to_jsonb(v_session));
      END $fn$;
    $ddl$;
  END IF;
END $$;

-- Update RLS policies to permit both 'admin' and 'super_admin'

DROP POLICY IF EXISTS "Captains and members can view own submission" ON public.submissions;
CREATE POLICY "Captains and members can view own submission"
  ON public.submissions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.teams AS team
      WHERE team.id = submissions.team_id
        AND (
          team.captain_user_id = (SELECT auth.uid())
          OR team.captain_email = (
            SELECT profile.email
            FROM public.profiles AS profile
            WHERE profile.id = (SELECT auth.uid())
          )
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.role IN ('admin', 'super_admin', 'judge', 'mentor')
    )
  );

DROP POLICY IF EXISTS "Judges can view and manage their evaluations" ON public.evaluations;
CREATE POLICY "Judges can view and manage their evaluations"
  ON public.evaluations FOR ALL
  TO authenticated
  USING (
    judge_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.role IN ('admin', 'super_admin')
    )
  )
  WITH CHECK (
    judge_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.role IN ('admin', 'super_admin')
    )
  );

DROP POLICY IF EXISTS "Admins manage podium locks" ON public.podium_locks;
CREATE POLICY "Admins manage podium locks"
ON public.podium_locks FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role IN ('admin', 'super_admin')
  )
);

DROP POLICY IF EXISTS "Admins view all evaluation corrections" ON public.evaluation_corrections;
CREATE POLICY "Admins view all evaluation corrections"
ON public.evaluation_corrections FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role IN ('admin', 'super_admin')
  )
);

DROP POLICY IF EXISTS "Squad members can view own tickets" ON public.mentor_tickets;
CREATE POLICY "Squad members can view own tickets"
ON public.mentor_tickets FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.participants
    WHERE participants.team_id = mentor_tickets.squad_id
    AND (
      participants.user_id = auth.uid()
      OR LOWER(TRIM(participants.email)) = (SELECT LOWER(TRIM(email)) FROM public.profiles WHERE id = auth.uid())
    )
  ) OR EXISTS (
    SELECT 1 FROM public.teams
    WHERE teams.id = mentor_tickets.squad_id
    AND (
      teams.captain_user_id = auth.uid()
      OR LOWER(TRIM(teams.captain_email)) = (SELECT LOWER(TRIM(email)) FROM public.profiles WHERE id = auth.uid())
    )
  ) OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('admin', 'super_admin', 'mentor', 'coordinator')
  )
);

DROP POLICY IF EXISTS "Mentors and admins can update tickets" ON public.mentor_tickets;
CREATE POLICY "Mentors and admins can update tickets"
ON public.mentor_tickets FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('admin', 'super_admin', 'mentor', 'coordinator')
  ) OR EXISTS (
    SELECT 1 FROM public.participants
    WHERE participants.team_id = mentor_tickets.squad_id
    AND (
      participants.user_id = auth.uid()
      OR LOWER(TRIM(participants.email)) = (SELECT LOWER(TRIM(email)) FROM public.profiles WHERE id = auth.uid())
    )
  ) OR EXISTS (
    SELECT 1 FROM public.teams
    WHERE teams.id = mentor_tickets.squad_id
    AND (
      teams.captain_user_id = auth.uid()
      OR LOWER(TRIM(teams.captain_email)) = (SELECT LOWER(TRIM(email)) FROM public.profiles WHERE id = auth.uid())
    )
  )
);

DROP POLICY IF EXISTS "Participants view own redemptions" ON public.participant_redemptions;
CREATE POLICY "Participants view own redemptions"
ON public.participant_redemptions FOR SELECT
USING (
  participant_id IN (
    SELECT id FROM public.participants WHERE user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('admin', 'super_admin', 'volunteer', 'coordinator', 'onboarder')
  )
);

DROP POLICY IF EXISTS "Volunteers and admins insert redemptions" ON public.participant_redemptions;
CREATE POLICY "Volunteers and admins insert redemptions"
ON public.participant_redemptions FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('admin', 'super_admin', 'volunteer', 'coordinator')
  )
);

DROP POLICY IF EXISTS "Jury & Admin access deliberations" ON public.jury_deliberations;
CREATE POLICY "Jury & Admin access deliberations"
ON public.jury_deliberations FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('admin', 'super_admin', 'judge')
  )
);

DROP POLICY IF EXISTS "Judges cast deliberation votes" ON public.jury_deliberation_votes;
CREATE POLICY "Judges cast deliberation votes"
ON public.jury_deliberation_votes FOR INSERT
WITH CHECK (
  auth.uid() = judge_id AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('admin', 'super_admin', 'judge')
  )
);
