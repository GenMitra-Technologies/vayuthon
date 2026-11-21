-- ============================================================================
-- VAYUTHON V2: Initial Schema Migration (001_initial_schema.sql)
-- Independent V2 Schema for Open Innovation Hackathon
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
-- ----------------------------------------------------------------------------
-- 1. Operational Event Configuration
-- All changeable operational parameters stored here (no hardcoded application logic)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL UNIQUE,
    year INTEGER NOT NULL,
    title TEXT NOT NULL,
    tagline TEXT NOT NULL DEFAULT 'Innovation at the speed of wind.',
    status TEXT NOT NULL DEFAULT 'REGISTRATION_CLOSED' 
        CHECK (status IN ('DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DEVELOPMENT', 'EVALUATION', 'FINAL_JURY', 'RESULTS_PUBLISHED', 'ARCHIVED')),
    current_phase TEXT NOT NULL DEFAULT 'REGISTRATION_CLOSED',
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    event_date DATE NOT NULL DEFAULT '2026-12-19',
    duration_hours INTEGER NOT NULL DEFAULT 24 CHECK (duration_hours > 0),
    time_status TEXT NOT NULL DEFAULT 'tba' CHECK (time_status IN ('tba', 'confirmed')),
    start_at TIMESTAMPTZ,
    end_at TIMESTAMPTZ,
    registration_open_at TIMESTAMPTZ,
    registration_close_at TIMESTAMPTZ,
    submission_open_at TIMESTAMPTZ,
    submission_deadline TIMESTAMPTZ,
    
    -- Event-time invariants:
    -- 1. TBA requires NULL start/end timestamps.
    -- 2. Confirmed time requires both timestamps, end_at > start_at, and interval matching duration_hours.
    CONSTRAINT chk_event_time_invariants CHECK (
        (time_status = 'tba' AND start_at IS NULL AND end_at IS NULL)
        OR
        (time_status = 'confirmed' AND start_at IS NOT NULL AND end_at IS NOT NULL AND end_at > start_at AND end_at = start_at + (duration_hours * INTERVAL '1 hour'))
    ),
    
    -- Squad & Eligibility Rules
    min_team_size INTEGER NOT NULL DEFAULT 1 CHECK (min_team_size >= 1),
    max_team_size INTEGER NOT NULL DEFAULT 5 CHECK (max_team_size >= min_team_size),
    allow_solo BOOLEAN NOT NULL DEFAULT true,
    eligibility_summary TEXT NOT NULL DEFAULT 'Open to undergraduate, postgraduate, and diploma students from recognized institutions across India. Inter-college teams permitted.',
    
    -- Fee Configuration (Configurable amount & unit)
    registration_fee NUMERIC(10, 2) NOT NULL DEFAULT 999.00,
    fee_unit TEXT NOT NULL DEFAULT 'per_team' CHECK (fee_unit IN ('per_team', 'per_participant')),
    currency TEXT NOT NULL DEFAULT 'INR',
    
    -- Venue & Event Formats
    event_format TEXT NOT NULL DEFAULT 'in_person' CHECK (event_format IN ('in_person', 'virtual', 'hybrid')),
    venue_name TEXT NOT NULL DEFAULT 'Chalapathi University',
    venue_address TEXT NOT NULL DEFAULT 'AR Nagar, Mothdaka, Guntur, Andhra Pradesh',
    
    -- Prize Structure (Kept neutral if TBA)
    total_prize_pool TEXT NOT NULL DEFAULT 'Announcing Soon',
    prize_status TEXT NOT NULL DEFAULT 'tba' CHECK (prize_status IN ('tba', 'published', 'awarded')),
    
    -- Contact & Social
    contact_email TEXT NOT NULL DEFAULT 'vayuthon@genmitra.com',
    contact_phone TEXT NOT NULL DEFAULT '+91 7399994699',
    website_url TEXT NOT NULL DEFAULT 'https://vayuthon.genmitra.com',
    
    -- Supported Payment Gateways
    enabled_payment_gateways JSONB NOT NULL DEFAULT '["razorpay", "cashfree"]'::jsonb,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- ----------------------------------------------------------------------------
-- 2. Optional Inspiration Areas
-- Strictly optional exploration prompts, NOT mandatory tracks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inspiration_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    spark_number INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    example_ideas JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(edition_slug, spark_number)
);
-- ----------------------------------------------------------------------------
-- 3. Teams (Captain-Created Team Entity)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    team_name TEXT NOT NULL,
    
    -- Open Innovation: Squad defines their own problem & solution!
    problem_statement_title TEXT NOT NULL,
    solution_medium TEXT NOT NULL DEFAULT 'hybrid' 
        CHECK (solution_medium IN ('software', 'hardware', 'hybrid', 'deeptech_other')),
    
    -- Captain Contact Info
    captain_name TEXT NOT NULL,
    captain_email TEXT NOT NULL,
    captain_phone TEXT NOT NULL,
    captain_consent BOOLEAN NOT NULL DEFAULT false,
    
    -- Status & Phase
    status TEXT NOT NULL DEFAULT 'pending_payment'
        CHECK (status IN ('draft', 'pending_payment', 'confirmed', 'waitlisted', 'cancelled', 'checked_in')),
    
    -- Hardware Safety Clearance
    hardware_details TEXT,
    safety_clearance_required BOOLEAN NOT NULL DEFAULT false,
    safety_cleared BOOLEAN NOT NULL DEFAULT false,
    
    -- Project Submission (Used in later phase)
    repo_url TEXT,
    demo_video_url TEXT,
    submitted_at TIMESTAMPTZ,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    UNIQUE(edition_slug, team_name)
);
-- ----------------------------------------------------------------------------
-- 4. Participants (All Squad Members Created Atomically with Team)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL,
    
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    college TEXT NOT NULL,
    degree TEXT NOT NULL,
    graduation_year INTEGER NOT NULL,
    is_captain BOOLEAN NOT NULL DEFAULT false,
    
    -- On-Site Attendance Check-in
    checked_in_at TIMESTAMPTZ,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    -- Prevent duplicate participants in the same edition
    UNIQUE(edition_slug, email)
);
-- ----------------------------------------------------------------------------
-- 5. Payments (Idempotent Provider Transactions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL,
    
    provider TEXT NOT NULL CHECK (provider IN ('razorpay', 'cashfree', 'free_exemption')),
    order_id TEXT NOT NULL UNIQUE,
    payment_id TEXT,
    signature TEXT,
    
    amount NUMERIC(10, 2) NOT NULL,
    amount_subunits INTEGER NOT NULL, -- in paise
    currency TEXT NOT NULL DEFAULT 'INR',
    
    status TEXT NOT NULL DEFAULT 'created'
        CHECK (status IN ('created', 'processing', 'success', 'failed', 'refunded')),
    
    receipt TEXT NOT NULL,
    idempotency_key TEXT UNIQUE,
    provider_raw_response JSONB,
    
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- ----------------------------------------------------------------------------
-- 6. Indexes for High-Velocity Queries & Integrity
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_teams_edition_status ON public.teams(edition_slug, status);
CREATE INDEX IF NOT EXISTS idx_participants_team ON public.participants(team_id);
CREATE INDEX IF NOT EXISTS idx_participants_email ON public.participants(edition_slug, email);
CREATE INDEX IF NOT EXISTS idx_payments_team ON public.payments(team_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
-- ----------------------------------------------------------------------------
-- 7. Atomic Team & Participant Registration Function
-- Ensures team, all 1-5 members, and pending payment are written atomically
-- Hardened with fixed search_path, phase validation, and role restrictions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_team_with_participants(
    p_edition_slug TEXT,
    p_team_name TEXT,
    p_problem_statement TEXT,
    p_solution_medium TEXT,
    p_captain_name TEXT,
    p_captain_email TEXT,
    p_captain_phone TEXT,
    p_captain_consent BOOLEAN,
    p_participants JSONB,
    p_fee NUMERIC,
    p_order_id TEXT,
    p_provider TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_team_id UUID;
    v_participant JSONB;
    v_participant_count INTEGER;
    v_min_size INTEGER;
    v_max_size INTEGER;
    v_status TEXT;
    v_reg_open TIMESTAMPTZ;
    v_reg_close TIMESTAMPTZ;
    v_initial_status TEXT;
    v_has_captain BOOLEAN := false;
    v_clean_email TEXT;
BEGIN
    -- 1. Validate edition exists and registration is open and within deadline
    SELECT min_team_size, max_team_size, status, registration_open_at, registration_close_at 
    INTO v_min_size, v_max_size, v_status, v_reg_open, v_reg_close
    FROM public.event_config
    WHERE edition_slug = p_edition_slug;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Edition % does not exist', p_edition_slug;
    END IF;

    IF v_status != 'REGISTRATION_OPEN' THEN
        RAISE EXCEPTION 'Registration is currently closed for edition % (status: %)', p_edition_slug, v_status;
    END IF;

    IF v_reg_open IS NOT NULL AND NOW() < v_reg_open THEN
        RAISE EXCEPTION 'Registration has not yet opened for edition %', p_edition_slug;
    END IF;

    IF v_reg_close IS NOT NULL AND NOW() > v_reg_close THEN
        RAISE EXCEPTION 'Registration deadline has passed for edition %', p_edition_slug;
    END IF;

    IF p_captain_consent IS NOT TRUE THEN
        RAISE EXCEPTION 'Captain must provide explicit consent for all squad members.';
    END IF;
    
    -- 2. Validate squad size
    v_participant_count := jsonb_array_length(p_participants);
    IF v_participant_count < v_min_size OR v_participant_count > v_max_size THEN
        RAISE EXCEPTION 'Squad must have between % and % members. Received: %', v_min_size, v_max_size, v_participant_count;
    END IF;
    
    -- 3. Determine initial status based on fee
    IF p_fee <= 0 THEN
        v_initial_status := 'confirmed';
    ELSE
        v_initial_status := 'pending_payment';
    END IF;
    
    -- 4. Insert Team Record
    INSERT INTO public.teams (
        edition_slug,
        team_name,
        problem_statement_title,
        solution_medium,
        captain_name,
        captain_email,
        captain_phone,
        captain_consent,
        status
    ) VALUES (
        p_edition_slug,
        TRIM(p_team_name),
        TRIM(p_problem_statement),
        p_solution_medium,
        TRIM(p_captain_name),
        LOWER(TRIM(p_captain_email)),
        TRIM(p_captain_phone),
        p_captain_consent,
        v_initial_status
    ) RETURNING id INTO v_team_id;
    
    -- 5. Insert all Participants atomically with field validation
    FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants)
    LOOP
        v_clean_email := LOWER(TRIM(v_participant->>'email'));
        IF v_clean_email IS NULL OR v_clean_email = '' THEN
            RAISE EXCEPTION 'Participant email cannot be empty.';
        END IF;

        IF (v_participant->>'is_captain')::BOOLEAN IS TRUE THEN
            v_has_captain := true;
        END IF;

        INSERT INTO public.participants (
            team_id,
            edition_slug,
            name,
            email,
            phone,
            college,
            degree,
            graduation_year,
            is_captain
        ) VALUES (
            v_team_id,
            p_edition_slug,
            TRIM(v_participant->>'name'),
            v_clean_email,
            TRIM(v_participant->>'phone'),
            TRIM(v_participant->>'college'),
            TRIM(v_participant->>'degree'),
            (v_participant->>'graduation_year')::INTEGER,
            COALESCE((v_participant->>'is_captain')::BOOLEAN, false)
        );
    END LOOP;

    IF NOT v_has_captain THEN
        RAISE EXCEPTION 'At least one participant must be designated as team captain.';
    END IF;
    
    -- 6. Insert Initial Payment Record if order provided
    IF p_order_id IS NOT NULL THEN
        INSERT INTO public.payments (
            team_id,
            edition_slug,
            provider,
            order_id,
            amount,
            amount_subunits,
            status,
            receipt
        ) VALUES (
            v_team_id,
            p_edition_slug,
            p_provider,
            p_order_id,
            p_fee,
            ROUND(p_fee * 100)::INTEGER,
            CASE WHEN p_fee <= 0 THEN 'success' ELSE 'created' END,
            'RCPT-' || SUBSTRING(v_team_id::text, 1, 8)
        );
    END IF;
    
    RETURN jsonb_build_object(
        'team_id', v_team_id,
        'status', v_initial_status,
        'participant_count', v_participant_count
    );
END;
$$;
-- ----------------------------------------------------------------------------
-- Explicit Function Permission Hardening:
-- Revoke execution from anonymous/public users; restrict to service_role
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.create_team_with_participants(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
-- Grant execution strictly to the backend service role
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.create_team_with_participants(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT) TO service_role';
    END IF;
END $$;
-- ----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) & Grant Hardening
-- ----------------------------------------------------------------------------
ALTER TABLE public.event_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspiration_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
-- Revoke schema creation privileges from public and unprivileged roles
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
-- Revoke default broad permissions
REVOKE ALL ON public.event_config FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.inspiration_areas FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.teams FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.participants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.payments FROM PUBLIC, anon, authenticated;
-- ----------------------------------------------------------------------------
-- Terminal State Protection Trigger
-- Prevents refunded, cancelled, or failed payments from reverting to success
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_terminal_payment_state()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.status IN ('refunded', 'failed', 'cancelled') AND NEW.status = 'success' THEN
        RAISE EXCEPTION 'Cannot transition payment % to success from terminal status %', OLD.order_id, OLD.status;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_protect_terminal_payment_state ON public.payments;
CREATE TRIGGER trg_protect_terminal_payment_state
    BEFORE UPDATE OF status ON public.payments
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_terminal_payment_state();
-- Grant minimal necessary reads to public roles
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'GRANT SELECT ON public.event_config TO anon, authenticated';
        EXECUTE 'GRANT SELECT ON public.inspiration_areas TO anon, authenticated';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE 'GRANT ALL ON public.event_config TO service_role';
        EXECUTE 'GRANT ALL ON public.inspiration_areas TO service_role';
        EXECUTE 'GRANT ALL ON public.teams TO service_role';
        EXECUTE 'GRANT ALL ON public.participants TO service_role';
        EXECUTE 'GRANT ALL ON public.payments TO service_role';
    END IF;
END $$;
-- Public can read active event configuration and inspiration areas
CREATE POLICY "Public read event_config" 
    ON public.event_config FOR SELECT 
    USING (true);
CREATE POLICY "Public read inspiration_areas" 
    ON public.inspiration_areas FOR SELECT 
    USING (is_active = true);
-- Captain can view their own team when authenticated
CREATE POLICY "Captains view own team" 
    ON public.teams FOR SELECT 
    USING (captain_email = auth.jwt()->>'email');
-- Service role full access for backend API
CREATE POLICY "Service role full access teams" 
    ON public.teams FOR ALL 
    USING (auth.role() = 'service_role');
CREATE POLICY "Service role full access participants" 
    ON public.participants FOR ALL 
    USING (auth.role() = 'service_role');
CREATE POLICY "Service role full access payments" 
    ON public.payments FOR ALL 
    USING (auth.role() = 'service_role');
CREATE POLICY "Service role full access config" 
    ON public.event_config FOR ALL 
    USING (auth.role() = 'service_role');
