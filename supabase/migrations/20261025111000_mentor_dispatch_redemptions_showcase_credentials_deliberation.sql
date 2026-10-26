-- Migration: 20261025111000_mentor_dispatch_redemptions_showcase_credentials_deliberation.sql
-- Implements:
-- 1. Live Mentor Dispatch & Help-Ticket Queue
-- 2. Multi-Meal Token & Swag Redemption (QR Gate)
-- 3. Public Expo Gallery & Community Choice Voting
-- 4. Automated Verifiable Digital Credentials & Certificates
-- 5. Final Stage Deliberation Matrix & Head-to-Head Comparison

-- 1. MENTOR HELP TICKETS
CREATE TABLE IF NOT EXISTS public.mentor_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    squad_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    domain TEXT NOT NULL, -- e.g. 'hardware', 'software', 'ai', 'robotics', 'cloud', 'design'
    urgency TEXT NOT NULL DEFAULT 'medium' CHECK (urgency IN ('low', 'medium', 'high', 'critical')),
    table_number TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'claimed', 'in_progress', 'resolved', 'cancelled')),
    claimed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    claimed_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    resolution_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mentor_tickets_squad ON public.mentor_tickets(squad_id);
CREATE INDEX IF NOT EXISTS idx_mentor_tickets_status ON public.mentor_tickets(status);
CREATE INDEX IF NOT EXISTS idx_mentor_tickets_domain ON public.mentor_tickets(domain);

ALTER TABLE public.mentor_tickets ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.mentor_tickets TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.mentor_tickets TO authenticated;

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
        AND profiles.role IN ('admin', 'mentor', 'coordinator')
    )
);

CREATE POLICY "Squad members can create tickets"
ON public.mentor_tickets FOR INSERT
WITH CHECK (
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
    )
);

CREATE POLICY "Mentors and admins can update tickets"
ON public.mentor_tickets FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'mentor', 'coordinator')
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

-- 2. MULTI-MEAL & SWAG REDEMPTIONS (CONFIGURABLE)
ALTER TABLE public.event_config 
ADD COLUMN IF NOT EXISTS redemption_items JSONB NOT NULL DEFAULT '[
    {"key": "swag_kit", "label": "Welcome Swag & ID Kit", "category": "swag", "max_count": 1, "is_active": true},
    {"key": "meal_day1_dinner", "label": "Day 1 Dinner", "category": "meal", "max_count": 1, "is_active": true},
    {"key": "meal_midnight_snack", "label": "Midnight Snack & Coffee", "category": "meal", "max_count": 1, "is_active": true},
    {"key": "meal_day2_breakfast", "label": "Day 2 Breakfast", "category": "meal", "max_count": 1, "is_active": true},
    {"key": "meal_day2_lunch", "label": "Day 2 Lunch", "category": "meal", "max_count": 1, "is_active": true}
]'::jsonb;

CREATE TABLE IF NOT EXISTS public.participant_redemptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
    squad_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    item_type TEXT NOT NULL, -- Configurable key (e.g. meal, coffee, t-shirt, etc.)
    volunteer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    notes TEXT,
    redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_redemptions_participant ON public.participant_redemptions(participant_id);
CREATE INDEX IF NOT EXISTS idx_redemptions_item_type ON public.participant_redemptions(item_type);

ALTER TABLE public.participant_redemptions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.participant_redemptions TO service_role;
GRANT SELECT ON public.participant_redemptions TO authenticated;

CREATE POLICY "Participants view own redemptions"
ON public.participant_redemptions FOR SELECT
USING (
    participant_id IN (
        SELECT id FROM public.participants WHERE user_id = auth.uid()
    ) OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'volunteer', 'coordinator', 'onboarder')
    )
);

CREATE POLICY "Volunteers and admins insert redemptions"
ON public.participant_redemptions FOR INSERT
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'volunteer', 'coordinator')
    )
);

-- 3. COMMUNITY CHOICE VOTES (EXPO SHOWCASE)
CREATE TABLE IF NOT EXISTS public.community_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voter_token TEXT NOT NULL, -- Hashed or direct check-in ticket token / user id
    squad_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    voter_role TEXT NOT NULL DEFAULT 'attendee',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_community_voter_edition UNIQUE (voter_token, edition_slug)
);

CREATE INDEX IF NOT EXISTS idx_community_votes_squad ON public.community_votes(squad_id);
CREATE INDEX IF NOT EXISTS idx_community_votes_edition ON public.community_votes(edition_slug);

ALTER TABLE public.community_votes ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.community_votes TO service_role;
GRANT SELECT, INSERT ON public.community_votes TO authenticated, anon;

-- 4. VERIFIABLE CREDENTIALS
CREATE TABLE IF NOT EXISTS public.verifiable_credentials (
    id TEXT PRIMARY KEY, -- e.g. 'VAYU-2026-XXXX'
    recipient_name TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('participant', 'finalist', 'winner', 'mentor', 'judge', 'organizer')),
    squad_name TEXT,
    award_title TEXT,
    track TEXT,
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verification_hash TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_credentials_email ON public.verifiable_credentials(recipient_email);
CREATE INDEX IF NOT EXISTS idx_credentials_edition ON public.verifiable_credentials(edition_slug);

ALTER TABLE public.verifiable_credentials ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.verifiable_credentials TO service_role;
GRANT SELECT ON public.verifiable_credentials TO anon, authenticated;

CREATE POLICY "Public read verifiable credentials"
ON public.verifiable_credentials FOR SELECT
USING (true);

-- 5. FINAL STAGE DELIBERATION SESSIONS & HEAD-TO-HEAD VOTES
CREATE TABLE IF NOT EXISTS public.jury_deliberations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    title TEXT NOT NULL DEFAULT 'Grand Finale Jury Deliberation',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'head_to_head', 'certified')),
    top_squad_ids JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of candidate UUIDs
    head_to_head_pairs JSONB DEFAULT '[]'::jsonb,   -- Array of [squadA_id, squadB_id]
    certified_podium JSONB,                          -- Final certified podium JSON
    certified_at TIMESTAMPTZ,
    certified_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.jury_deliberation_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deliberation_id UUID NOT NULL REFERENCES public.jury_deliberations(id) ON DELETE CASCADE,
    judge_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    selected_squad_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    rationale TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_judge_deliberation_vote UNIQUE (deliberation_id, judge_id)
);

ALTER TABLE public.jury_deliberations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jury_deliberation_votes ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.jury_deliberations TO service_role;
GRANT ALL ON public.jury_deliberation_votes TO service_role;
GRANT SELECT ON public.jury_deliberations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.jury_deliberation_votes TO authenticated;

CREATE POLICY "Jury & Admin access deliberations"
ON public.jury_deliberations FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'judge')
    )
);

CREATE POLICY "Judges cast deliberation votes"
ON public.jury_deliberation_votes FOR INSERT
WITH CHECK (
    auth.uid() = judge_id AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'judge')
    )
);
