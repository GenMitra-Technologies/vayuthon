ALTER TABLE public.participants
 ADD COLUMN age_category text NOT NULL DEFAULT 'adult' CHECK (age_category IN ('adult','minor')),
 ADD COLUMN date_of_birth date,
 ADD COLUMN guardian_name text,
 ADD COLUMN guardian_relationship text,
 ADD COLUMN guardian_phone text,
 ADD COLUMN guardian_confirmation_status text NOT NULL DEFAULT 'not_required' CHECK (guardian_confirmation_status IN ('not_required','pending','confirmed')),
 ADD COLUMN guardian_confirmation_token_hash text UNIQUE,
 ADD COLUMN guardian_confirmation_expires_at timestamptz,
 ADD COLUMN guardian_confirmed_at timestamptz,
 ADD COLUMN guardian_confirmation_ip_hash text,
 ADD COLUMN guardian_attempts integer NOT NULL DEFAULT 0 CHECK (guardian_attempts BETWEEN 0 AND 5),
 ADD COLUMN guardian_verified_in_person_at timestamptz,
 ADD COLUMN guardian_verified_in_person_by uuid,
 ADD COLUMN guardian_id_type text,
 ADD COLUMN minor_data_delete_after date;

ALTER TABLE public.participants
 ADD CONSTRAINT participants_minor_shape_check CHECK (
   (age_category = 'adult' AND guardian_confirmation_status = 'not_required')
   OR
   (age_category = 'minor' AND date_of_birth IS NOT NULL AND NOT is_captain AND guardian_confirmation_status IN ('pending','confirmed'))
 );

-- A CHECK cannot query event_config. This trigger preserves the required age-on-event-date invariant.
CREATE FUNCTION public.enforce_minor_age_on_event_date() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE event_day date; years integer;
BEGIN
 IF NEW.age_category <> 'minor' THEN RETURN NEW; END IF;
 SELECT event_date INTO event_day FROM public.event_config WHERE edition_slug=NEW.edition_slug;
 IF event_day IS NULL THEN RAISE EXCEPTION 'Unknown event edition for minor participant'; END IF;
 years := EXTRACT(YEAR FROM age(event_day, NEW.date_of_birth));
 IF years < 13 OR years > 17 THEN RAISE EXCEPTION 'Minor participant must be aged 13 to 17 on the event date'; END IF;
 IF NEW.guardian_name IS NULL OR btrim(NEW.guardian_name)='' OR NEW.guardian_relationship IS NULL OR btrim(NEW.guardian_relationship)='' OR NEW.guardian_phone IS NULL OR btrim(NEW.guardian_phone)='' THEN
  RAISE EXCEPTION 'Minor participant requires guardian details';
 END IF;
 NEW.guardian_confirmation_status := COALESCE(NULLIF(NEW.guardian_confirmation_status,'not_required'),'pending');
 NEW.minor_data_delete_after := COALESCE(NEW.minor_data_delete_after,event_day + 30);
 RETURN NEW;
END $$;
CREATE TRIGGER participants_enforce_minor_age BEFORE INSERT OR UPDATE OF age_category,date_of_birth,is_captain,edition_slug,guardian_name,guardian_relationship,guardian_phone ON public.participants
FOR EACH ROW EXECUTE FUNCTION public.enforce_minor_age_on_event_date();
CREATE INDEX participants_minor_guardian_pending_idx ON public.participants(team_id) WHERE age_category='minor' AND guardian_confirmation_status='pending';

ALTER TABLE public.consent_events ADD COLUMN given_by text NOT NULL DEFAULT 'self' CHECK (given_by IN ('self','guardian')),
 ADD COLUMN given_by_name text;
ALTER TABLE public.consent_events DROP CONSTRAINT IF EXISTS consent_events_method_check;
ALTER TABLE public.consent_events ADD CONSTRAINT consent_events_method_check CHECK(method IN ('self_web','member_link','onboarder_desk','withdrawal_page','legacy_import','guardian_link'));
ALTER TABLE public.consent_events DROP CONSTRAINT IF EXISTS consent_events_purpose_check;
ALTER TABLE public.consent_events ADD CONSTRAINT consent_events_purpose_check CHECK(purpose IN ('event_processing','college_sharing','career_opportunities','study_abroad_partners','event_media','age_18_declaration','guardian_consent_participation'));
REVOKE ALL ON public.consent_events FROM PUBLIC,anon,authenticated;
