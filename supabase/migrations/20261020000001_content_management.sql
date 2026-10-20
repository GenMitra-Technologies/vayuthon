-- ============================================================================
-- VAYUTHON V2: Dynamic Content Management Schema
-- Tables: schedule_items, prizes, sponsors, rules, announcements
-- Migration: 20261020000001_content_management.sql
-- ============================================================================

-- 1. Schedule Items
CREATE TABLE IF NOT EXISTS public.schedule_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    day_number INTEGER NOT NULL DEFAULT 1,
    day_label TEXT NOT NULL DEFAULT 'DAY 01 // SATURDAY',
    time_slot TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    badge_text TEXT NOT NULL DEFAULT 'MILESTONE',
    badge_color TEXT NOT NULL DEFAULT 'indigo', -- indigo, orange, emerald, slate
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schedule_edition_order ON public.schedule_items(edition_slug, day_number, display_order);

-- 2. Prizes
CREATE TABLE IF NOT EXISTS public.prizes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'podium' CHECK (category IN ('podium', 'track_bounty', 'special_award')),
    rank_or_title TEXT NOT NULL,
    cash_amount TEXT NOT NULL DEFAULT 'Spot Cheque Cash Prize',
    perks JSONB NOT NULL DEFAULT '[]'::jsonb,
    icon_or_emoji TEXT NOT NULL DEFAULT '🏆',
    sponsor_partner TEXT,
    is_spot_cheque BOOLEAN NOT NULL DEFAULT true,
    has_internship BOOLEAN NOT NULL DEFAULT false,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prizes_edition_order ON public.prizes(edition_slug, display_order);

-- 3. Sponsors & Ecosystem Partners
CREATE TABLE IF NOT EXISTS public.sponsors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    name TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'partner' CHECK (tier IN ('title', 'diamond', 'gold', 'silver', 'partner')),
    subtitle TEXT NOT NULL DEFAULT '',
    logo_url TEXT,
    website_url TEXT NOT NULL DEFAULT '#',
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sponsors_edition_order ON public.sponsors(edition_slug, tier, display_order);

-- 4. Rules & Guidelines Sections
CREATE TABLE IF NOT EXISTS public.rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    section_number TEXT NOT NULL DEFAULT '01',
    section_title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('eligibility', 'code_policy', 'evaluation', 'conduct', 'general')),
    accent_color TEXT NOT NULL DEFAULT 'indigo', -- indigo, orange, emerald, slate
    bullet_points JSONB NOT NULL DEFAULT '[]'::jsonb,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rules_edition_order ON public.rules(edition_slug, display_order);

-- 5. Broadcast Announcements & Ticker
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'ticker' CHECK (type IN ('ticker', 'modal_alert', 'dashboard_banner')),
    severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'urgent', 'success')),
    target_audience TEXT NOT NULL DEFAULT 'all' CHECK (target_audience IN ('all', 'captains', 'judges', 'public')),
    action_url TEXT,
    action_text TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_announcements_edition_active ON public.announcements(edition_slug, is_active, type);

-- 6. Enable RLS
ALTER TABLE public.schedule_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

-- Service Role full access
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE 'GRANT ALL ON public.schedule_items TO service_role';
        EXECUTE 'GRANT ALL ON public.prizes TO service_role';
        EXECUTE 'GRANT ALL ON public.sponsors TO service_role';
        EXECUTE 'GRANT ALL ON public.rules TO service_role';
        EXECUTE 'GRANT ALL ON public.announcements TO service_role';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'GRANT SELECT ON public.schedule_items TO anon';
        EXECUTE 'GRANT SELECT ON public.prizes TO anon';
        EXECUTE 'GRANT SELECT ON public.sponsors TO anon';
        EXECUTE 'GRANT SELECT ON public.rules TO anon';
        EXECUTE 'GRANT SELECT ON public.announcements TO anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'GRANT SELECT ON public.schedule_items TO authenticated';
        EXECUTE 'GRANT SELECT ON public.prizes TO authenticated';
        EXECUTE 'GRANT SELECT ON public.sponsors TO authenticated';
        EXECUTE 'GRANT SELECT ON public.rules TO authenticated';
        EXECUTE 'GRANT SELECT ON public.announcements TO authenticated';
    END IF;
END $$;

-- Public Read Policies for Active Content
DROP POLICY IF EXISTS "Public can view active schedule items" ON public.schedule_items;
DROP POLICY IF EXISTS "Public can view active prizes" ON public.prizes;
DROP POLICY IF EXISTS "Public can view active sponsors" ON public.sponsors;
DROP POLICY IF EXISTS "Public can view active rules" ON public.rules;
DROP POLICY IF EXISTS "Public can view active announcements" ON public.announcements;
CREATE POLICY "Public can view active schedule items"
    ON public.schedule_items FOR SELECT
    USING (is_active = true);

CREATE POLICY "Public can view active prizes"
    ON public.prizes FOR SELECT
    USING (is_active = true);

CREATE POLICY "Public can view active sponsors"
    ON public.sponsors FOR SELECT
    USING (is_active = true);

CREATE POLICY "Public can view active rules"
    ON public.rules FOR SELECT
    USING (is_active = true);

CREATE POLICY "Public can view active announcements"
    ON public.announcements FOR SELECT
    USING (is_active = true);

-- 7. Seed Initial Data for Edition '2026'
INSERT INTO public.schedule_items (edition_slug, day_number, day_label, time_slot, title, description, badge_text, badge_color, display_order)
VALUES
('2026', 1, 'DAY 01 // SATURDAY MORNING TO NIGHT', '08:30 AM - 10:00 AM', 'Arrival, Desk Verification & Sprint Kickoff', 'Squad check-in at Chalapathi University (Mothdaka, Guntur), badge distribution, Wi-Fi setup, followed by the opening address and official countdown initiation.', 'CHECK-IN & KICKOFF', 'indigo', 1),
('2026', 1, 'DAY 01 // SATURDAY MORNING TO NIGHT', '10:00 AM', 'Sprint Begins & Architecture Brief Lock', 'Clock starts ticking! Squads set up dev environments, power up testbenches, and verify mentor pairing.', 'HACKATHON COMMENCES', 'orange', 2),
('2026', 1, 'DAY 01 // SATURDAY MORNING TO NIGHT', '01:00 PM - 02:00 PM', 'Lunch & Builder Recharge', 'Wholesome hot lunch served in the campus dining hall. Meet fellow builders and exchange architectural ideas.', 'MEAL BREAK', 'emerald', 3),
('2026', 1, 'DAY 01 // SATURDAY MORNING TO NIGHT', '04:30 PM - 06:30 PM', 'Checkpoint 01: Mentor Architecture & Safety Audit', 'Domain mentors visit team pods to inspect system architecture, hardware wire harnesses, and provide actionable feedback.', 'MENTOR CHECKPOINT', 'indigo', 4),
('2026', 1, 'DAY 01 // SATURDAY MORNING TO NIGHT', '08:30 PM - 09:30 PM', 'Dinner & Midnight Surge Kickoff', 'Dinner served. High-energy snacks and caffeine stations open for the overnight build sprint.', 'MEAL BREAK', 'emerald', 5),
('2026', 2, 'DAY 02 // SUNDAY MORNING TO VALEDICTORY', '07:00 AM - 08:00 AM', 'Breakfast & Final Sprint Prep', 'South Indian breakfast and filter coffee. Final 2 hours for testing, bug squashing, and presentation prep.', 'FINAL SPRINT', 'orange', 6),
('2026', 2, 'DAY 02 // SUNDAY MORNING TO VALEDICTORY', '09:00 AM', 'Official Code Freeze & Portal Submission Lock', 'All GitHub commits and video links must be submitted to the dashboard. Portal locks automatically.', 'CODE FREEZE', 'slate', 7),
('2026', 2, 'DAY 02 // SUNDAY MORNING TO VALEDICTORY', '10:00 AM - 01:00 PM', 'Grand Jury Evaluations & Live Demonstrations', 'Squads pitch directly to industry jury panels with working hardware and live software tests. Strictly no mock slide decks.', 'STAGE JURY', 'indigo', 8),
('2026', 2, 'DAY 02 // SUNDAY MORNING TO VALEDICTORY', '01:30 PM - 02:30 PM', 'Valedictory & Spot Cheque Disbursement', 'Closing ceremony, grand prize announcements, on-stage Spot Cheque handover, and internship letter awards.', 'AWARDS CEREMONY', 'emerald', 9)
ON CONFLICT DO NOTHING;

INSERT INTO public.prizes (edition_slug, category, rank_or_title, cash_amount, perks, icon_or_emoji, is_spot_cheque, has_internship, display_order)
VALUES
('2026', 'podium', '1st Place Champion', 'Spot Cheque Cash Prize', '["Guaranteed Spot Cheque on Stage", "Exclusive Paid Internship Letter", "Grand Champion Winner Trophy", "Merit Certificates & Exclusive Swag Kit"]'::jsonb, '🥇', true, true, 1),
('2026', 'podium', '2nd Place Runner-Up', 'Spot Cheque Cash Prize', '["Guaranteed Spot Cheque on Stage", "Runner-Up Trophy", "Merit Certificates & Swag Kit", "Direct Fast-Track Interview Access"]'::jsonb, '🥈', true, false, 2),
('2026', 'podium', '3rd Place Second Runner-Up', 'Spot Cheque Cash Prize', '["Guaranteed Spot Cheque on Stage", "Second Runner-Up Trophy", "Merit Certificates & Swag Kit", "Direct Fast-Track Interview Access"]'::jsonb, '🥉', true, false, 3),
('2026', 'special_award', 'Mystery Innovation Award', 'Revealed at Venue', '["Announced live on the grand stage", "Honoring the most audacious deep-tech prototype", "Presented by Guest of Honour"]'::jsonb, '🎁', true, false, 4)
ON CONFLICT DO NOTHING;

INSERT INTO public.sponsors (edition_slug, name, tier, subtitle, website_url, display_order)
VALUES
('2026', 'Cloud & Compute Partner', 'diamond', 'Cloud Infrastructure & API Credits', 'https://vayuthon.genmitra.com', 1),
('2026', 'Robotics & Hardware Devboards', 'gold', 'Microcontrollers & Sensor Suites', 'https://vayuthon.genmitra.com', 2),
('2026', 'Developer Tooling & SDKs', 'gold', 'Developer APIs & Production Tooling', 'https://vayuthon.genmitra.com', 3),
('2026', 'Student Tech Ecosystem', 'partner', 'Campus Outreach & Builder Community', 'https://vayuthon.genmitra.com', 4)
ON CONFLICT DO NOTHING;

INSERT INTO public.rules (edition_slug, section_number, section_title, category, accent_color, bullet_points, display_order)
VALUES
('2026', '01', 'Eligibility & Squad Formation', 'eligibility', 'indigo', '[
    "Who can participate: All enrolled undergraduate, postgraduate, diploma, and doctoral students across India. Fresh graduates (Batch of 2024 onwards) are also eligible.",
    "Squad Size: Minimum 1 member (solo builder), maximum 5 members per squad.",
    "Cross-College Squads Allowed: Team members do NOT need to belong to the same college, department, or year. Inter-institutional teams are enthusiastically welcomed!",
    "Team Lead: Every squad must appoint a Team Leader who handles registration, primary communication, and project check-in."
]'::jsonb, 1),
('2026', '02', 'Code, Hardware & AI Usage Policy', 'code_policy', 'orange', '[
    "Fresh Work Rule: All primary code, circuit wiring, and CAD files must be developed during the hackathon period.",
    "Open Source Libraries & Packages: You are free and encouraged to use third-party open source frameworks, SDKs, npm packages, PyPI modules, and cloud APIs.",
    "Hardware & Devboards: Squads must bring their own target hardware (Arduinos, ESP32, Raspberry Pis, sensors, wiring, devboards). Wiring and assembly must be done during the sprint.",
    "AI Tools Allowed: Modern AI coding assistants (Copilot, Claude, Gemini, ChatGPT) are permitted, provided the team writes their own prompts and understands every line of generated code."
]'::jsonb, 2),
('2026', '03', 'Evaluation Rubric & Judging Criteria', 'evaluation', 'indigo', '[
    "Innovation & Audacity (25 Marks): Novelty of the approach, non-triviality of the problem, and bold execution.",
    "Technical Architecture & Complexity (25 Marks): Code quality, system design, hardware integration, and performance.",
    "Real-World Impact & Utility (25 Marks): Viability, potential for deployment, and real-world benefit to end users.",
    "Live Demo & Presentation Defense (25 Marks): A working live demonstration under judge scrutiny. Absolutely zero fake mockups or non-working slide presentations."
]'::jsonb, 3),
('2026', '04', 'Code of Conduct & Intellectual Property', 'conduct', 'emerald', '[
    "100% Student IP: You own everything you build. Neither the organizers nor sponsors claim any rights to your code, prototypes, or inventions.",
    "Zero Tolerance Harassment Policy: VAYUTHON is a respectful, welcoming space for all builders regardless of background, gender, or experience.",
    "Safety First: No hazardous chemicals, pyrotechnics, or high-voltage mains without verified supervision by the safety committee.",
    "Integrity: Plagiarism or presenting pre-built finished products will result in instant disqualification."
]'::jsonb, 4)
ON CONFLICT DO NOTHING;

INSERT INTO public.announcements (edition_slug, message, type, severity, target_audience)
VALUES
('2026', 'VAYUTHON 2026 // OPEN INNOVATION HACKATHON // CHALAPATHI UNIVERSITY, GUNTUR // 24-HOUR HARDWARE & SOFTWARE SPRINT // REGISTRATIONS OPEN // SPOT CHEQUES & PAID INTERNSHIP', 'ticker', 'info', 'all')
ON CONFLICT DO NOTHING;
