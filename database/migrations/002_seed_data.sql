-- ============================================================================
-- VAYUTHON V2: Seed Data Migration (002_seed_data.sql)
-- Seeds official operational configuration for Edition 2026
-- ============================================================================

INSERT INTO public.event_config (
    edition_slug,
    year,
    title,
    tagline,
    status,
    current_phase,
    timezone,
    event_date,
    duration_hours,
    time_status,
    start_at,
    end_at,
    registration_open_at,
    registration_close_at,
    submission_deadline,
    min_team_size,
    max_team_size,
    allow_solo,
    eligibility_summary,
    registration_fee,
    fee_unit,
    currency,
    event_format,
    venue_name,
    venue_address,
    total_prize_pool,
    prize_status,
    contact_email,
    contact_phone,
    website_url,
    enabled_payment_gateways
) VALUES (
    '2026',
    2026,
    'VAYUTHON 2026',
    'Innovation at the speed of wind.',
    'REGISTRATION_CLOSED',
    'REGISTRATION_CLOSED',
    'Asia/Kolkata',
    '2026-12-19', -- Confirmed event date: 19 December 2026
    24, -- Confirmed duration: 24 hours
    'tba', -- Exact start/end time of day: To be announced by organizers
    NULL, -- Exact start timestamp: To be announced (no placeholder time)
    NULL, -- Exact end timestamp: To be announced (no placeholder time)
    NULL, -- Official registration opening date to be configured and validated
    NULL, -- Official registration closing date to be configured and validated
    NULL, -- Official submission deadline to be configured and validated
    1,
    5,
    true,
    'Open to undergraduate, postgraduate, and diploma students from recognized universities across India. Inter-college and multidisciplinary squads encouraged.',
    999.00, -- Confirmed: ₹999 per team (99900 paise)
    'per_team',
    'INR',
    'in_person',
    'Chalapathi University',
    'AR Nagar, Mothdaka, Guntur, Andhra Pradesh',
    'To Be Announced',
    'tba',
    'vayuthon@genmitra.com',
    '+91 7399994699',
    'https://vayuthon.genmitra.com',
    '["razorpay", "cashfree"]'::jsonb
) ON CONFLICT (edition_slug) DO UPDATE SET
    title = EXCLUDED.title,
    tagline = EXCLUDED.tagline,
    status = EXCLUDED.status,
    current_phase = EXCLUDED.current_phase,
    event_date = EXCLUDED.event_date,
    duration_hours = EXCLUDED.duration_hours,
    time_status = EXCLUDED.time_status,
    start_at = EXCLUDED.start_at,
    end_at = EXCLUDED.end_at,
    registration_open_at = EXCLUDED.registration_open_at,
    registration_close_at = EXCLUDED.registration_close_at,
    submission_deadline = EXCLUDED.submission_deadline,
    registration_fee = EXCLUDED.registration_fee,
    fee_unit = EXCLUDED.fee_unit,
    currency = EXCLUDED.currency,
    total_prize_pool = EXCLUDED.total_prize_pool,
    prize_status = EXCLUDED.prize_status,
    updated_at = NOW();

-- ----------------------------------------------------------------------------
-- Seed the 10 Optional Inspiration Sparks
-- Explicitly tagged as inspiration only, NOT mandatory tracks
-- ----------------------------------------------------------------------------
INSERT INTO public.inspiration_areas (edition_slug, spark_number, name, description, example_ideas) VALUES
(
    '2026',
    1,
    'Agriculture & Rural Development',
    'Smart irrigation telemetry, crop disease vision scanners, rural cold-chain optimization, and precision farming tools.',
    '["Edge soil-moisture sensor arrays", "Drone-assisted multispectral crop health survey", "Direct farmer-to-market decentralized logistics"]'::jsonb
),
(
    '2026',
    2,
    'Disaster Management',
    'Early flood prediction beacons, seismic warning mesh communications, and emergency rescue responder tools.',
    '["LoRaWAN emergency mesh network during cellular outages", "AI flash-flood detection using river level sensors", "Autonomous search & rescue payload delivery"]'::jsonb
),
(
    '2026',
    3,
    'MedTech, BioTech & HealthTech',
    'Point-of-care patient telemetry, remote vitals monitoring wearables, and diagnostic decision-support assistants.',
    '["Low-cost ECG wearable with edge anomaly detection", "Automated triage routing for rural health clinics", "Real-time cold storage tracker for vaccines"]'::jsonb
),
(
    '2026',
    4,
    'Robotics and Drones',
    'Autonomous aerial mapping, precision payload delivery, pipeline defect detection, and industrial rovers.',
    '["PX4/ArduPilot custom obstacle-avoidance drone", "Inspection rover for hazardous confined spaces", "Robotic arm for tactile assistive packaging"]'::jsonb
),
(
    '2026',
    5,
    'Autonomous Systems & Automation',
    'Self-navigating rovers, industrial factory automation, edge computer vision, and dynamic dispatch swarms.',
    '["Autonomous mobile robot (AMR) with SLAM navigation", "Edge vision inspection for manufacturing defect detection", "Smart traffic light controller adapting to queue depth"]'::jsonb
),
(
    '2026',
    6,
    'Blockchain & Cybersecurity',
    'Zero-trust credentials, tamper-evident audit trails, decentralized data stores, and vulnerability analysis tools.',
    '["Verifiable academic credential registry on ledger", "Zero-knowledge proofs for identity verification", "Autonomous threat detection for IoT gateways"]'::jsonb
),
(
    '2026',
    7,
    'Renewable & Sustainable Energy',
    'Micro-grid power balancing, solar battery management systems, and smart EV charging optimization.',
    '["Community solar micro-grid load balancer", "Second-life battery health diagnostics system", "Predictive EV fleet charging controller"]'::jsonb
),
(
    '2026',
    8,
    'Circular Economy & Waste-to-Wealth',
    'Computer-vision recyclables sorting, e-waste reverse logistics, and automated bio-fertilizer conversion systems.',
    '["Edge vision trash sorting conveyor system", "Reverse logistics portal for institutional e-waste", "Automated compost telemetry and humidity controller"]'::jsonb
),
(
    '2026',
    9,
    'Assistive Technology & Independent Living',
    'Tactile navigation for visually impaired, voice AAC devices, elderly fall detection, and haptic physical interfaces.',
    '["LiDAR-based haptic belt for spatial navigation", "Offline AAC speech generation board for non-verbal youth", "Radar-based non-intrusive elder fall detection"]'::jsonb
),
(
    '2026',
    10,
    'Self Innovation (Wildcard)',
    'Original unconstrained creativity. Build any breakthrough software or hardware that creates genuine value.',
    '["Novel programming language or developer compiler tool", "Spatial computing interface", "Hardware bio-reactor", "Any problem worth solving"]'::jsonb
) ON CONFLICT (edition_slug, spark_number) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    example_ideas = EXCLUDED.example_ideas;
