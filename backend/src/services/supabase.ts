import { listAdminRegistrations, type AdminRegistrationView } from './admin-roster.ts';
import { readAllPages } from './paged-query.ts';
import { csvCell } from '../utils/csv.ts';
import { capacityFromCount, CAPACITY_FULL_MESSAGE } from '../../../shared/registration-capacity.ts';
import { REGISTRATION_PLANS } from '../../../shared/registration-plans.ts';
import {
  generateSquadReferralCode,
  generateAmbassadorCode,
  buildReferralLink,
  calculateMilestones,
  detectSuspiciousPatterns,
  isValidReferralCodeFormat,
  DEFAULT_MILESTONE_THRESHOLDS,
  DEFAULT_REFERRAL_MILESTONES,
  normalizeReferralMilestones,
  DEFAULT_SITE_URL,
  type ReferredSquadRecord,
} from '../../../shared/referrals.ts';
import { affiliationError, normalizeAffiliation, isInstitutionParticipant } from '../../../shared/participant-affiliation.ts';
import { buildCollegeCircularKit } from './college-circular.ts';
import { ConductService } from './conduct.ts';
import { ConfirmationService } from './confirmation.ts';
import { NOTICE_VERSION, maskPhone } from '../../../shared/consent.ts';
import { ConsentService, type ConsentEvent, hasConsent, currentConsent, consentEvents } from './consent.ts';
import { PUBLIC_COLLEGE_COLUMNS, publicCollege, publicCredential } from './public-data.ts';
import { JuryRounds, type RoundKind } from './jury-rounds.ts';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { allFeedbackRatingCategories, feedbackRatingCategories, type EventFeedbackRecord, type FeedbackFilters } from '../types/event-feedback.ts';
import {
  assignJudgesToSquads,
  computeGlobalLeaderboard,
} from './scoring-engine.ts';
import type {
  SquadRecord,
  DomainJudge,
  EvaluationRecord,
  PeerRankingRecord
} from './scoring-engine.ts';
import {
  normalizeCollegeName,
  isCollegeDomain,
  isDisposableEmail,
  LeaderboardEngine,
} from './leaderboard-service.ts';
import type {
  CollegeRecord,
  CollegeInput,
  UpdateCollegeInput,
  LeaderboardConfigInput,
  LeaderboardRow,
  CollegeDetailResponse,
} from '../types/index.ts';

export interface SupabaseEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  CONDUCT_SCORING_ENABLED?: string;
}

// A participant's token is only a credential, not proof of admission. The
// linked squad must be confirmed before the token can be shown or accepted.
const isCheckinEligibleTeamStatus = (status: unknown) =>
  status === 'confirmed' || status === 'checked_in';

const isUUID = (val: unknown): val is string =>
  typeof val === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

// In-memory mock storage for local testing when Supabase keys are absent
export const mockStorage = {
  ambassadors: [] as Array<Record<string, unknown>>,
  ambassadorAuthAudit: [] as Array<Record<string, unknown>>,
  ambassadorPasswordResetRequests: new Map<string, number>(),
  ambassadorMilestoneEvents: [] as Array<Record<string, unknown>>,
  referralExclusions: [] as Array<Record<string, unknown>>,
  referralLeaderboardSnapshots: [] as Array<Record<string, unknown>>,
  collegeContactRequests: [] as any[],
  consentEvents: [] as ConsentEvent[],
  eventFeedback: [] as EventFeedbackRecord[],
  waitlist: [] as Array<Record<string, unknown>>,
  abandonedFeedback: [] as Array<Record<string, unknown>>,
  sentEmails: [] as Array<Record<string, unknown>>,
  discountCoupons: [] as Array<Record<string, unknown>>,
  couponRedemptions: [] as Array<Record<string, unknown>>,
  pageviews: [] as Array<Record<string, unknown>>,
  config: {
    edition_slug: '2026',
    year: 2026,
    title: 'VAYUTHON 2026',
    tagline: 'Innovation at the speed of wind.',
    status: 'REGISTRATION_CLOSED',
    current_phase: 'REGISTRATION_CLOSED',
    timezone: 'Asia/Kolkata',
    event_date: '2026-12-19',
    duration_hours: 24,
    time_status: 'tba',
    start_at: null,
    end_at: null,
    registration_open_at: null,
    registration_close_at: null,
    submission_open_at: null,
    submission_deadline: null,
    documentation_submission_open_at: null,
    documentation_submission_deadline: null,
    squad_registration_limit: null,
    abandoned_reminders_enabled: false,
    abandoned_reminders_enabled_at: null,
    abandoned_reminders_config: {
      intervals_hours: [1, 24, 72],
      low_capacity_threshold: 10,
      final_reminder_hours_before_close: 24,
      daily_cap: 100,
    },
    completing_payment_signal_enabled: false,
    referrals_enabled: true,
    referrals_contest_end_at: null as string | null,
    referrals_milestone_thresholds: DEFAULT_REFERRAL_MILESTONES.map((item) => ({ ...item })),
    referrals_top_squad_threshold: 3,
    public_top_referring_squads_enabled: false,
    ambassador_application_ack_enabled: true,
    ambassador_milestone_emails_enabled: true,
    ambassador_self_service_password_reset_enabled: false,
    min_team_size: 1,
    max_team_size: 5,
    allow_solo: true,
    eligibility_summary: 'Open to undergraduate, postgraduate, and diploma students from recognized universities across India. Inter-college and multidisciplinary squads encouraged.',
    registration_fee: 499.00,
    registration_plans: Object.values(REGISTRATION_PLANS),
    show_partnership_categories_with_sponsors: false,
    public_checkout_enabled: false,
    spot_registration_enabled: false,
    spot_registration_fee: 0,
    spot_registration_payment_mode: 'both',
    project_feedback_enabled: false,
    event_feedback_enabled: false,
    live_stream_url: '',
    live_stream_title: 'VAYUTHON 2026 Grand Finale & Main Dais Live Stream',
    live_stream_status: 'standby',
    live_stream_description: 'Official multi-camera live broadcast from the Innovation Hall and Main Auditorium Dais.',
    presentation_ranking_enabled: false,
    presentation_rankings_published: false,
    feedback_released: false,
    feedback_released_at: null,
    presenting_team_id: null,

    presentation_ranking_config: {
      mode: 'single',
      scale_min: 1,
      scale_max: 10,
      allow_feedback: true,
      criteria: [
        { key: 'overall', label: 'Overall Project Rating', max: 10 },
      ],
    },
    redemption_items: [
      { key: 'swag_kit', label: 'Welcome Swag & ID Kit', category: 'swag', maxCount: 1, isActive: true },
      { key: 'meal_day1_lunch', label: 'Lunch on 19 Dec', category: 'meal', maxCount: 1, isActive: true, registrationPlan: 'team_pass_meals' },
      { key: 'meal_day1_dinner', label: 'Dinner on 19 Dec', category: 'meal', maxCount: 1, isActive: true, registrationPlan: 'team_pass_meals' },
    ],
    // Preserve the historical behaviour for local/dev environments: visitor
    // admissions remain available until an administrator explicitly closes them.
    visitor_registration_enabled: true,
    visitor_payment_required: false,
    visitor_fee: 0,
    visitor_payment_mode: 'both',
    fee_unit: 'per_team',
    currency: 'INR',
    event_format: 'in_person',
    venue_name: 'Chalapathi University',
    venue_address: 'Chalapathi University Campus, AR Nagar, Mothadaka, Guntur - 522016, Andhra Pradesh',
    venue_zone: 'Innovation Hall & Ground Floor Labs',
    wifi_ssid: 'Chalapathi-Vayuthon-5G',
    wifi_password: 'innovate@vayu2026',
    total_prize_pool: 'Announcing Soon',
    prize_status: 'tba',
    contact_email: 'vayuthon@genmitra.com',
    contact_phone: '+91 7399994699',
    website_url: '',
    enabled_payment_gateways: ['razorpay', 'cashfree'],
  },
  inspirationAreas: [
    { spark_number: 1, name: 'Agriculture & Rural Development', description: 'Smart irrigation telemetry, crop disease vision scanners, rural cold-chain optimization, and precision farming tools.' },
    { spark_number: 2, name: 'Disaster Management', description: 'Early flood prediction beacons, seismic warning mesh communications, and emergency rescue responder tools.' },
    { spark_number: 3, name: 'MedTech, BioTech & HealthTech', description: 'Point-of-care patient telemetry, remote vitals monitoring wearables, and diagnostic decision-support assistants.' },
    { spark_number: 4, name: 'Robotics and Drones', description: 'Autonomous aerial mapping, precision payload delivery, pipeline defect detection, and industrial rovers.' },
    { spark_number: 5, name: 'Autonomous Systems & Automation', description: 'Self-navigating rovers, industrial factory automation, edge computer vision, and dynamic dispatch swarms.' },
    { spark_number: 6, name: 'Blockchain & Cybersecurity', description: 'Zero-trust credentials, tamper-evident audit trails, decentralized data stores, and vulnerability analysis tools.' },
    { spark_number: 7, name: 'Renewable & Sustainable Energy', description: 'Micro-grid power balancing, solar battery management systems, and smart EV charging optimization.' },
    { spark_number: 8, name: 'Circular Economy & Waste-to-Wealth', description: 'Computer-vision recyclables sorting, e-waste reverse logistics, and automated bio-fertilizer conversion systems.' },
    { spark_number: 9, name: 'Assistive Technology & Independent Living', description: 'Tactile navigation for visually impaired, voice AAC devices, elderly fall detection, and haptic physical interfaces.' },
    { spark_number: 10, name: 'Self Innovation (Wildcard)', description: 'Original unconstrained creativity. Build any breakthrough software or hardware that creates genuine value.' },
  ],
  teams: [] as Array<Record<string, unknown>>,
  teamChangeAudit: [] as Array<Record<string, unknown>>,
  participants: [] as Array<Record<string, unknown>>,
  payments: [] as Array<Record<string, unknown>>,
  profiles: [] as Array<Record<string, unknown>>,
  users: [] as Array<Record<string, unknown>>,
  submissions: [] as Array<Record<string, unknown>>,
  projectDocumentationSubmissions: [] as Array<Record<string, unknown>>,
  evaluations: [] as Array<Record<string, unknown>>,
  evaluationCorrections: [] as Array<Record<string, unknown>>,
  presentationRankings: [] as Array<Record<string, unknown>>,
  presentationStages: [
    {
      id: 'stage-1',
      edition_slug: '2026',
      name: 'Stage Alpha',
      venue_name: 'Main Auditorium',
      track_theme: 'Aero & Autonomous Systems',
      current_team_id: null,
      status: 'IDLE',
      presentation_started_at: null,
      display_order: 1,
    },
    {
      id: 'stage-2',
      edition_slug: '2026',
      name: 'Stage Bravo',
      venue_name: 'Innovation Center - Lab 2',
      track_theme: 'Defense & Secure Systems',
      current_team_id: null,
      status: 'IDLE',
      presentation_started_at: null,
      display_order: 2,
    },
  ] as Array<Record<string, unknown>>,
  stageJudges: [] as Array<Record<string, unknown>>,
  staffAssignments: [] as Array<Record<string, unknown>>,
  podiumLocks: [] as Array<Record<string, unknown>>,
  coordinatorAssignments: [] as Array<Record<string, unknown>>,
  operationalIncidents: [] as Array<Record<string, unknown>>,
  squadComplaints: [] as Array<Record<string, unknown>>,
  coordinatorActions: [] as Array<Record<string, unknown>>,
  coordinatorCapabilities: {} as Record<string, { can_manage_operations: boolean; can_manage_content: boolean; updated_at: string }>,
  scheduleItems: [
    {
      id: 'sch-1',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '08:30 AM - 10:00 AM',
      title: 'Arrival, Desk Verification & Sprint Kickoff',
      description: 'Squad check-in at Chalapathi University (AR Nagar, Mothadaka, Guntur), badge distribution, Wi-Fi setup, followed by the opening address and official countdown initiation.',
      badge_text: 'CHECK-IN & KICKOFF',
      badge_color: 'indigo',
      display_order: 1,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-2',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '10:00 AM',
      title: 'Sprint Begins & Architecture Brief Lock',
      description: 'Clock starts ticking! Squads set up dev environments, power up testbenches, and verify mentor pairing.',
      badge_text: 'HACKATHON COMMENCES',
      badge_color: 'orange',
      display_order: 2,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-3',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '01:00 PM - 02:00 PM',
      title: 'Lunch & Builder Recharge',
      description: 'Wholesome hot lunch served in the campus dining hall. Meet fellow builders and exchange architectural ideas.',
      badge_text: 'MEAL BREAK',
      badge_color: 'emerald',
      display_order: 3,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-4',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '03:30 PM - 06:00 PM',
      title: 'Build Challenge, Games & Mentor Checkpoint',
      description: 'A 19 Dec mix of rapid challenges, community games, mentor rounds, and safety or architecture feedback.',
      badge_text: '19 DEC PROGRAMME',
      badge_color: 'indigo',
      display_order: 4,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-5',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '07:30 PM - 09:00 PM',
      title: 'Dinner, Prototype Pulse & Night Sprint',
      description: 'Dinner, a prototype pulse check, and the transition into the overnight build sprint.',
      badge_text: 'NIGHT SPRINT',
      badge_color: 'orange',
      display_order: 5,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-6',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '10:00 PM - 11:30 PM',
      title: 'Night Games & Community Challenge',
      description: 'Optional late-night fun events and collaborative maker challenges run alongside the active build floor.',
      badge_text: 'FUN EVENT',
      badge_color: 'indigo',
      display_order: 6,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-7',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '12:00 AM - 02:00 AM',
      title: 'Midnight Makers’ Hour',
      description: 'A midnight community break with snacks, music, and an optional rapid-build challenge before squads return to work.',
      badge_text: 'MIDNIGHT EVENT',
      badge_color: 'orange',
      display_order: 7,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-8',
      edition_slug: '2026',
      day_number: 1,
      day_label: 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF',
      time_slot: '04:30 AM - 05:30 AM',
      title: 'Early-Morning Campfire & Recharge',
      description: 'A supervised early-morning campfire and recharge break for overnight builders; workspace activity continues for squads that opt out.',
      badge_text: 'CAMPFIRE',
      badge_color: 'emerald',
      display_order: 8,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'sch-9',
      edition_slug: '2026',
      day_number: 2,
      day_label: 'DAY 02 // 20 DEC // FINAL REVIEW & AWARDS',
      time_slot: '07:00 AM - 10:00 AM',
      title: 'Final Review, Prize Distribution & Valedictory',
      description: 'Final submission review, selected live demonstrations, winner recognition, prize distribution, spot-cheque handover, and closing remarks.',
      badge_text: 'AWARDS CEREMONY',
      badge_color: 'emerald',
      display_order: 9,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
  ] as Array<Record<string, unknown>>,
  prizes: [
    {
      id: 'prz-1',
      edition_slug: '2026',
      category: 'podium',
      rank_or_title: '1st Place Champion',
      cash_amount: 'Spot Cheque Cash Prize',
      perks: [
        'Guaranteed Spot Cheque on Stage',
        'Exclusive Paid Internship Letter',
        'Grand Champion Winner Trophy',
        'Merit Certificates & Exclusive Swag Kit',
      ],
      icon_or_emoji: '🥇',
      sponsor_partner: null,
      is_spot_cheque: true,
      has_internship: true,
      display_order: 1,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'prz-2',
      edition_slug: '2026',
      category: 'podium',
      rank_or_title: '2nd Place Runner-Up',
      cash_amount: 'Spot Cheque Cash Prize',
      perks: [
        'Guaranteed Spot Cheque on Stage',
        'Runner-Up Trophy',
        'Merit Certificates & Swag Kit',
        'Direct Fast-Track Interview Access',
      ],
      icon_or_emoji: '🥈',
      sponsor_partner: null,
      is_spot_cheque: true,
      has_internship: false,
      display_order: 2,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'prz-3',
      edition_slug: '2026',
      category: 'podium',
      rank_or_title: '3rd Place Second Runner-Up',
      cash_amount: 'Spot Cheque Cash Prize',
      perks: [
        'Guaranteed Spot Cheque on Stage',
        'Second Runner-Up Trophy',
        'Merit Certificates & Swag Kit',
        'Direct Fast-Track Interview Access',
      ],
      icon_or_emoji: '🥉',
      sponsor_partner: null,
      is_spot_cheque: true,
      has_internship: false,
      display_order: 3,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'prz-4',
      edition_slug: '2026',
      category: 'special_award',
      rank_or_title: 'Mystery Innovation Award',
      cash_amount: 'Revealed at Venue',
      perks: [
        'Announced live on the grand stage',
        'Honoring the most audacious deep-tech prototype',
        'Presented by Guest of Honour',
      ],
      icon_or_emoji: '🎁',
      sponsor_partner: null,
      is_spot_cheque: true,
      has_internship: false,
      display_order: 4,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
  ] as Array<Record<string, unknown>>,
  sponsors: [
    {
      id: 'spn-1',
      edition_slug: '2026',
      name: 'Cloud & Compute Partner',
      tier: 'diamond',
      subtitle: 'Cloud Infrastructure & API Credits',
      logo_url: null,
      website_url: 'https://vayuthon.genmitra.com',
      display_order: 1,
      is_active: true,
      is_confirmed: false,
      is_approved: false,
      is_featured: false,
      category: 'cloud',
      featured_message: '',
      banner_url: null,
      offer_url: null,
      offer_label: null,
      offer_description: null,
      offer_instructions: null,
      offer_is_approved: false,
      published_from: null,
      published_until: null,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'spn-2',
      edition_slug: '2026',
      name: 'Robotics & Hardware Devboards',
      tier: 'gold',
      subtitle: 'Microcontrollers & Sensor Suites',
      logo_url: null,
      website_url: 'https://vayuthon.genmitra.com',
      display_order: 2,
      is_active: true,
      is_confirmed: false,
      is_approved: false,
      is_featured: false,
      category: 'hardware',
      featured_message: '',
      banner_url: null,
      offer_url: null,
      offer_label: null,
      offer_description: null,
      offer_instructions: null,
      offer_is_approved: false,
      published_from: null,
      published_until: null,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'spn-3',
      edition_slug: '2026',
      name: 'Developer Tooling & SDKs',
      tier: 'gold',
      subtitle: 'Developer APIs & Production Tooling',
      logo_url: null,
      website_url: 'https://vayuthon.genmitra.com',
      display_order: 3,
      is_active: true,
      is_confirmed: false,
      is_approved: false,
      is_featured: false,
      category: 'developer-tools',
      featured_message: '',
      banner_url: null,
      offer_url: null,
      offer_label: null,
      offer_description: null,
      offer_instructions: null,
      offer_is_approved: false,
      published_from: null,
      published_until: null,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'spn-4',
      edition_slug: '2026',
      name: 'Student Tech Ecosystem',
      tier: 'partner',
      subtitle: 'Campus Outreach & Builder Community',
      logo_url: null,
      website_url: 'https://vayuthon.genmitra.com',
      display_order: 4,
      is_active: true,
      is_confirmed: false,
      is_approved: false,
      is_featured: false,
      category: 'community',
      featured_message: '',
      banner_url: null,
      offer_url: null,
      offer_label: null,
      offer_description: null,
      offer_instructions: null,
      offer_is_approved: false,
      published_from: null,
      published_until: null,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
  ] as Array<Record<string, unknown>>,
  rules: [
    {
      id: 'rul-1',
      edition_slug: '2026',
      section_number: '01',
      section_title: 'Eligibility & Squad Formation',
      category: 'eligibility',
      accent_color: 'indigo',
      bullet_points: [
        'Who can participate: All enrolled undergraduate, postgraduate, diploma, and doctoral students across India. Fresh graduates (Batch of 2024 onwards) are also eligible.',
        'Squad Size: Minimum 1 member (solo builder), maximum 5 members per squad.',
        'Cross-College Squads Allowed: Team members do NOT need to belong to the same college, department, or year. Inter-institutional teams are enthusiastically welcomed!',
        'Team Lead: Every squad must appoint a Team Leader who handles registration, primary communication, and project check-in.',
      ],
      display_order: 1,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'rul-2',
      edition_slug: '2026',
      section_number: '02',
      section_title: 'Code, Hardware & AI Usage Policy',
      category: 'code_policy',
      accent_color: 'orange',
      bullet_points: [
        'Fresh Work Rule: All primary code, circuit wiring, and CAD files must be developed during the hackathon period.',
        'Open Source Libraries & Packages: You are free and encouraged to use third-party open source frameworks, SDKs, npm packages, PyPI modules, and cloud APIs.',
        'Hardware & Devboards: Squads must bring their own target hardware (Arduinos, ESP32, Raspberry Pis, sensors, wiring, devboards). Wiring and assembly must be done during the sprint.',
        'Generative AI & Coding Tools: You may use AI coding tools (Copilot, ChatGPT, Claude, Cursor) for syntax assistance, boilerplate, or debugging. During evaluations, judges will verify that your squad understands the core architecture.',
        'Project Evidence: Software and hybrid squads submit a repository or source archive. Hardware squads provide a prototype video and build evidence. Deep tech and other squads provide a primary artifact and a walkthrough or results summary.',
      ],
      display_order: 2,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'rul-3',
      edition_slug: '2026',
      section_number: '03',
      section_title: 'Evaluation Rubric & Scoring Weights',
      category: 'evaluation',
      accent_color: 'emerald',
      bullet_points: [
        'Technical Feasibility & Execution (30%): Architecture quality, hardware/software integration, handling edge cases, and code elegance.',
        'Originality & Innovation (25%): Novel approach to the problem versus standard template clones.',
        'Real-World Practical Impact (25%): Viability in industry or society, cost efficiency, and scalability of the solution.',
        'Live Demo & Pitch Quality (20%): Clarity of problem definition, working proof-of-concept, and confident Q&A defense.',
        'Additional checks may be conducted by the evaluation committee during the event.',
      ],
      display_order: 3,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'rul-4',
      edition_slug: '2026',
      section_number: '04',
      section_title: '100% Intellectual Property (IP) Ownership',
      category: 'conduct',
      accent_color: 'purple',
      bullet_points: [
        'All ideas, code, hardware designs, circuits, and prototypes created at VAYUTHON remain the sole intellectual property of the participating squad members. Neither GenMitra Innovations LLP nor Chalapathi University claims rights, patents, or royalties over participant inventions.',
      ],
      display_order: 4,
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
  ] as Array<Record<string, unknown>>,
  announcements: [
    {
      id: 'ann-1',
      edition_slug: '2026',
      message: 'VAYUTHON 2026 // OPEN INNOVATION HACKATHON // CHALAPATHI UNIVERSITY, GUNTUR // 24-HOUR HARDWARE & SOFTWARE SPRINT // REGISTRATIONS OPEN // CASH PRIZES & SPOT CHEQUES',
      type: 'ticker',
      severity: 'info',
      target_audience: 'all',
      action_url: '/dashboard?action=register',
      action_text: 'Register Now',
      is_active: true,
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
  ] as Array<Record<string, unknown>>,
  mentorTickets: [] as Array<Record<string, unknown>>,
  participantRedemptions: [] as Array<Record<string, unknown>>,
  communityVotes: [] as Array<Record<string, unknown>>,
  verifiableCredentials: [] as Array<Record<string, unknown>>,
  juryDeliberations: [] as Array<Record<string, unknown>>,
  juryDeliberationVotes: [] as Array<Record<string, unknown>>,
  colleges: [
    {
      id: 'col-chalapathi-univ',
      name: 'Chalapathi University',
      normalized_name: 'chalapathi university',
      aliases: ['CU', 'Chalapathi', 'Chalapathi Institute of Technology'],
      city: 'Guntur',
      state: 'Andhra Pradesh',
      logo_url: null,
      student_strength: 3500,
      size_category: 'large',
      status: 'approved',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'col-vignan-univ',
      name: "Vignan's Foundation for Science, Technology and Research",
      normalized_name: 'vignan s foundation for science technology and research',
      aliases: ['Vignan', 'VFSTR', 'Vignan University'],
      city: 'Vadlamudi',
      state: 'Andhra Pradesh',
      logo_url: null,
      student_strength: 8000,
      size_category: 'large',
      status: 'approved',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'col-kl-univ',
      name: 'K L Deemed to be University',
      normalized_name: 'k l deemed to be university',
      aliases: ['KL University', 'KLEF'],
      city: 'Vaddeswaram',
      state: 'Andhra Pradesh',
      logo_url: null,
      student_strength: 15000,
      size_category: 'large',
      status: 'approved',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'col-rvr-jc',
      name: 'R.V.R. & J.C. College of Engineering',
      normalized_name: 'r v r j c college of engineering',
      aliases: ['RVRJC', 'RVR', 'RVR & JC'],
      city: 'Guntur',
      state: 'Andhra Pradesh',
      logo_url: null,
      student_strength: 4500,
      size_category: 'large',
      status: 'approved',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'col-bapatla-eng',
      name: 'Bapatla Engineering College',
      normalized_name: 'bapatla engineering college',
      aliases: ['BEC', 'Bapatla'],
      city: 'Bapatla',
      state: 'Andhra Pradesh',
      logo_url: null,
      student_strength: 3000,
      size_category: 'large',
      status: 'approved',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'col-andhra-loyo',
      name: 'Andhra Loyola Institute of Engineering and Technology',
      normalized_name: 'andhra loyola institute of engineering and technology',
      aliases: ['ALIET', 'Loyola Tech'],
      city: 'Vijayawada',
      state: 'Andhra Pradesh',
      logo_url: null,
      student_strength: 1800,
      size_category: 'small',
      status: 'approved',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
    {
      id: 'col-guntur-eng',
      name: 'Guntur Engineering College',
      normalized_name: 'guntur engineering college',
      aliases: ['GEC'],
      city: 'Guntur',
      state: 'Andhra Pradesh',
      logo_url: null,
      student_strength: 1200,
      size_category: 'small',
      status: 'approved',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    },
  ] as Array<Record<string, unknown>>,
  leaderboardConfig: {
    edition_slug: '2026',
    size_threshold: 2000,
    points_per_verified_participant: 1.0,
    points_per_idea_submission: 5.0,
    points_per_attendance_confirmation: 3.0,
    min_verified_to_appear: 1,
    target_registrations: 500,
    frozen: false,
    frozen_at: null,
    public_display_mode: 'recognition',
    public_display_label: 'Campus Spotlight',
    show_rank_numbers_in_top10: true,
    spotlight_college_id: 'col-chalapathi-univ',
    spotlight_headline: 'Host University & State Leader',
    spotlight_text: 'Chalapathi University leads statewide institutional innovation hosting over 40+ engineering campuses at VAYUTHON 2026.',
    spotlight_image_url: '/banners/hero-venue-partner-v3.webp',
  },
  awardCategories: [
    {
      id: 'best-small-college',
      name: 'Best Small College',
      description: 'Highest verified participation among colleges with under 2,000 students.',
      rule_type: 'auto',
      rule_config: { threshold: 2000 },
      eligibility_notes: 'Colleges with student strength under 2,000.',
      active: true,
      display_order: 1,
    },
    {
      id: 'highest-per-capita',
      name: 'Highest Participation per 100 Students',
      description: 'Highest verified participant ratio relative to total student enrollment.',
      rule_type: 'auto',
      rule_config: { min_strength: 500 },
      eligibility_notes: 'Requires confirmed campus student strength.',
      active: true,
      display_order: 2,
    },
    {
      id: 'most-improved',
      name: 'Most Improved Campus',
      description: 'Highest verified participant gain over the recent 7-day period.',
      rule_type: 'auto',
      rule_config: { window_days: 7 },
      eligibility_notes: 'Snapshot comparison over 7 days.',
      active: true,
      display_order: 3,
    },
    {
      id: 'early-bird',
      name: 'Early Bird Campus Champion',
      description: 'Fastest institutional squad mobilization and registration pace.',
      rule_type: 'auto',
      rule_config: { milestone: 20 },
      eligibility_notes: 'First institutions to reach active builder squad milestones.',
      active: true,
      display_order: 4,
    },
    {
      id: 'most-hardware-teams',
      name: 'Hardware & Robotics Vanguard',
      description: 'Most hardware, robotics, and cyber-physical hybrid builder squads.',
      rule_type: 'auto',
      rule_config: { mediums: ['hardware', 'hybrid'] },
      eligibility_notes: 'Physical hardware and connected robotics squads.',
      active: true,
      display_order: 5,
    },
    {
      id: 'most-diverse-participation',
      name: 'Most Diverse Innovation Participation',
      description: 'Active builder squads spanning the highest number of distinct challenge themes.',
      rule_type: 'auto',
      rule_config: {},
      eligibility_notes: 'Spanning across 10 sparks and Open Innovation.',
      active: true,
      display_order: 6,
    },
    {
      id: 'best-faculty-coordinator',
      name: 'Best Institution SPOC',
      description: 'Exemplary leadership, student mentorship, and academic mobilization.',
      rule_type: 'manual',
      rule_config: {},
      eligibility_notes: 'Selected by organising committee.',
      active: true,
      display_order: 7,
    },
    {
      id: 'outstanding-partner-college',
      name: 'Outstanding Partner College',
      description: 'Institutional excellence in supporting student innovation and research culture.',
      rule_type: 'manual',
      rule_config: {},
      eligibility_notes: 'Selected by organising committee.',
      active: true,
      display_order: 8,
    },
    {
      id: 'rural-innovation-champion',
      name: 'Rural Innovation Champion',
      description: 'High impact grassroots projects addressing rural development and agriculture.',
      rule_type: 'manual',
      rule_config: {},
      eligibility_notes: 'Selected based on community impact.',
      active: true,
      display_order: 9,
    },
  ] as Array<Record<string, unknown>>,
  awards: [] as Array<Record<string, unknown>>,
  eventCredibilityContent: {
    host_university: {
      name: 'Chalapathi University',
      city: 'Guntur',
      state: 'Andhra Pradesh',
      venue_address: 'Chalapathi University Campus, AR Nagar, Mothadaka, Guntur - 522016',
      host_endorsement_letter_url: '/docs/host-university-endorsement.pdf',
    },
    official_invitation: {
      title: 'Official Hackathon Invitation & Institutional Circular',
      pdf_download_url: '/docs/vayuthon-2026-official-invitation.pdf',
      signatory: 'GenMitra Innovations LLP & Chalapathi University Host Committee',
    },
    safety_summary: {
      womens_safety_arrangements: 'Dedicated secure residential zones, 24/7 internal female security wardens, verified Institution SPOC desk, emergency helpline.',
      medical_assistance: 'On-site medical emergency desk, ambulance on stand-by, partnership with Chalapathi Institute of Medical Sciences (CIMS).',
      travel_logistics: 'Shuttle pickup points from Guntur Junction and Vijayawada Railway Station for participating squads.',
    },
    verified_contacts: {
      status: 'will_be_added_soon',
      is_published: false,
      message: 'Verified institutional convener desk contacts will be announced soon upon final committee confirmation.',
      organizer: 'GenMitra Innovations LLP',
      convenor_name: '',
      convenor_title: '',
      host_email: '',
      host_phone: '',
      organizer_phone: '',
      organizer_email: 'vayuthon@genmitra.com',
      verification_portal: 'https://vayuthon.genmitra.com/verify',
    },
    testimonials: [
      {
        name: 'Dr. K. Srinivas',
        role: 'Dean of Engineering, JNTU Kakinada',
        quote: 'VAYUTHON offers our student innovators real-world challenges, deep-tech mentorship, and a platform to build impactful prototypes.',
      },
      {
        name: 'Prof. R. Ananya',
        role: 'Head of Innovation & IPR, Chalapathi University',
        quote: 'A collaborative campus recognition model that celebrates every student and faculty mentor.',
      },
    ],
  } as Record<string, any>,
  leaderboardSnapshots: [] as Array<Record<string, unknown>>,
  leaderboardAuditLogs: [] as Array<Record<string, unknown>>,
  minorGuardianCalls: [] as Array<Record<string, any>>,
  phoneRevealAudit: [] as Array<Record<string, any>>,
};

export class DatabaseService {
  private client: SupabaseClient | null = null;
  private isLive = false;
  private conductScoringEnabled = false;
  private allowMock = false;
  private supabaseUrl: string = '';
  private supabaseAnonKey: string = '';
  private serviceRoleKey: string = '';
  private publicSiteUrl: string = 'https://vayuthon.genmitra.com';

  constructor(env: SupabaseEnv & { USE_MOCK_STORAGE?: string; ENVIRONMENT?: string; ALLOW_MOCK_FOR_TESTS?: string; PUBLIC_SITE_URL?: string }) {
    if (env.PUBLIC_SITE_URL) {
      this.publicSiteUrl = env.PUBLIC_SITE_URL;
      if (mockStorage.config) {
        mockStorage.config.website_url = env.PUBLIC_SITE_URL;
      }
    }
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      this.supabaseUrl = env.SUPABASE_URL;
      this.supabaseAnonKey = env.SUPABASE_ANON_KEY || '';
      this.serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
      this.client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      });
      this.isLive = true;
    }
    const envName = (env.ENVIRONMENT || 'development').toLowerCase();
    // Production and staging stay fail-closed. Tests may opt in implicitly, but
    // an explicit false is honoured so the release gate is covered by tests.
    this.conductScoringEnabled = env.CONDUCT_SCORING_ENABLED === 'true' ||
      (env.CONDUCT_SCORING_ENABLED === undefined && !this.isLive && envName === 'test');
    const isStagingOrProd = envName === 'production' || envName === 'staging';
    if (isStagingOrProd && env.ALLOW_MOCK_FOR_TESTS !== 'true') {
      this.allowMock = false;
    } else {
      this.allowMock = env.USE_MOCK_STORAGE === 'true' || env.ENVIRONMENT === 'test';
    }
  }

  private assertCanExecute() {
    if (!this.isLive && !this.allowMock) {
      throw new Error('Database unconfigured: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be provided.');
    }
  }

  async teamJoinCommand(actor: string, edition: string, action: string, payload: Record<string, unknown>, management = false) {
    this.assertCanExecute();
    if (!this.client) throw new Error('Team joining requires a configured database.');
    if (action === 'notifications') {
      const { data, error } = await this.client.rpc('team_pending_notifications', { p_actor: actor, p_edition: edition });
      if (error) throw new Error(error.message);
      return data as Record<string, unknown>;
    }
    const { data, error } = await this.client.rpc(management ? 'team_manage_command' : 'team_join_command', { p_actor: actor, p_edition: edition, p_action: action, p_payload: payload });
    if (error) throw new Error(error.message);
    if (action === 'approve' && typeof payload.requestId === 'string') {
      try {
        const { data: reqRow } = await this.client
          .from('team_join_requests')
          .select('user_id, team_id')
          .eq('id', payload.requestId)
          .maybeSingle();
        if (reqRow?.user_id && reqRow?.team_id) {
          const { data: memberRow } = await this.client
            .from('participants')
            .select('user_id, email, participant_status, college, college_id, degree, graduation_year, organization, job_role')
            .eq('team_id', reqRow.team_id)
            .eq('user_id', reqRow.user_id)
            .maybeSingle();
          if (memberRow) await this.syncParticipantToProfile(memberRow);
        }
      } catch (syncErr: any) {
        console.warn('[SupabaseService] Post-join profile sync error:', syncErr?.message || syncErr);
      }
    }
    return data as Record<string, unknown>;
  }

  confirmations() {
    this.assertCanExecute();
    return new ConfirmationService(this.client, mockStorage, events => this.recordConsentEvents(events), edition => this.getEventConfig(edition));
  }
  async collegeEligibleParticipants(participants: any[], edition = '2026') {
    let events: ConsentEvent[];
    if (this.client) {
      const { data, error } = await this.client.from('current_consent').select('subject_email,edition_slug,purpose,granted,notice_version,method,created_at').eq('edition_slug', edition);
      if (error) throw new Error('Unable to verify college sharing consent');
      events = (data || []) as ConsentEvent[];
    } else events = mockStorage.consentEvents;
    return participants.filter(p => {
      const current = currentConsent(events, p.email || '', edition);
      const editionMatches = !p.edition_slug || p.edition_slug === edition;
      return isInstitutionParticipant(p.participant_status) && p.age_category !== 'minor' && editionMatches && p.confirmation_status === 'confirmed' && hasConsent(current, 'event_processing') && hasConsent(current, 'college_sharing');
    });
  }

  async recordConsentEvents(events: ConsentEvent[]) {
    this.assertCanExecute();
    return new ConsentService(this.client, mockStorage).recordConsentEvents(events);
  }
  async getCurrentConsent(email: string, edition: string) {
    this.assertCanExecute();
    return new ConsentService(this.client, mockStorage).getCurrentConsent(email, edition);
  }

  conduct() { this.assertCanExecute(); return new ConductService(this.client, mockStorage, this.conductScoringEnabled); }
  async getConductSubjects(edition: string) {
    this.assertCanExecute();
    if (this.client) {
      const teams = await this.client.from('teams').select('id,team_name,public_id,edition_slug').eq('edition_slug', edition);
      if (teams.error) throw new Error('Could not load conduct teams');
      const participants = await this.client.from('participants').select('id,team_id,name,checked_in_at').eq('edition_slug', edition);
      if (participants.error) throw new Error('Could not load conduct participants');
      const submissions = await this.client.from('submissions').select('team_id,submitted_at').in('team_id', (teams.data || []).map(t => t.id));
      if (submissions.error) throw new Error('Could not load submission timestamps');
      return { teams: teams.data || [], participants: participants.data || [], submissions: submissions.data || [] };
    }
    const teams = mockStorage.teams.filter((t: any) => t.edition_slug === edition).map((t: any) => ({ id: t.id, team_name: t.team_name, public_id: t.public_id, edition_slug: t.edition_slug }));
    return { teams, participants: mockStorage.participants.filter((p: any) => teams.some(t => t.id === p.team_id)).map((p: any) => ({ id: p.id, team_id: p.team_id, name: p.name, checked_in_at: p.checked_in_at })), submissions: (mockStorage.submissions as any[]).filter(s => teams.some(t => t.id === s.team_id)).map(s => ({ team_id: s.team_id, submitted_at: s.submitted_at })) };
  }

  juryWorkflow() { this.assertCanExecute(); return new JuryRounds(this.client, mockStorage); }

  async getJuryWorkflow(edition: string) {
    const [state, floor, final, judges, prizes, legacy, config] = await Promise.all([
      this.juryWorkflow().state(edition), this.getGlobalLeaderboard(edition, 'floor'),
      this.getGlobalLeaderboard(edition, 'final'), this.listJudgesWithExpertise(edition), this.getPrizes(edition), this.getGlobalLeaderboard(edition, 'legacy'), this.getEventConfig(edition),
    ]);
    return { ...state, floor, final, judges, prizes, legacy, feedbackReleased: Boolean(config.feedback_released) };
  }

  async juryAction(edition: string, actor: string, action: string, payload: any) {
    if (action === 'open' && payload.kind === 'final') {
      const state = await this.juryWorkflow().state(edition);
      for (const judgeId of payload.judgeIds || []) for (const teamId of state.finalistIds) {
        if (await this.isJudgeConflictedWithSquad(judgeId, teamId)) throw new Error('A selected final-panel judge has a conflict with a finalist. Choose an independent shared panel.');
      }
      if (!payload.allowGeneralists) {
        const [floor, judges] = await Promise.all([this.getGlobalLeaderboard(edition, 'floor'), this.listJudgesWithExpertise(edition)]);
        const normalize = (domain: string) => domain.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const team of floor.leaderboard.filter(t => state.finalistIds.includes(t.teamId))) {
          const qualified = judges.filter(j => (payload.judgeIds || []).includes(j.id) && j.expertiseDomains.some((d: string) => team.domainTags.map(normalize).includes(normalize(d))));
          if (qualified.length < (payload.minReviews || 2)) throw new Error(`Finalist '${team.teamName}' does not have enough matching domain experts in the selected panel. Choose qualified judges or explicitly allow generalist reviews.`);
        }
      }
    }
    if (action === 'lock' || action === 'deliberation') {
      const ranking = await this.getGlobalLeaderboard(edition, 'final');
      // Unresolved ties can be decided by documented deliberation, but review
      // coverage and conflicts cannot be bypassed by a reason.
      const blockers = ranking.readinessForPodiumLock.blockers.filter((b: string) => !b.startsWith('Unresolved tie'));
      if (blockers.length) throw new Error(blockers.join(' '));
      payload = { ...payload, ranking: ranking.leaderboard, calibration: ranking.calibration, expectedRoundRevision: ranking.round.revision };
    }
    return this.juryWorkflow().action(edition, actor, action, payload);
  }

  async getEventConfig(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('event_config')
        .select('*')
        .eq('edition_slug', editionSlug)
        .maybeSingle();
      if (error) throw new Error(`Database error fetching event config: ${error.message}`);
      if (!data) throw new Error(`Event config for edition '${editionSlug}' not found.`);
      return data;
    }
    return mockStorage.config;
  }

  async getInspirationAreas(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('inspiration_areas')
        .select('*')
        .eq('edition_slug', editionSlug)
        .eq('is_active', true)
        .order('spark_number', { ascending: true });
      if (error) throw new Error(`Database error fetching inspiration areas: ${error.message}`);
      return data || [];
    }
    return mockStorage.inspirationAreas;
  }

  async getRegistrationCapacity(editionSlug: string, config?: Record<string, any>) {
    this.assertCanExecute();
    const current = config || await this.getEventConfig(editionSlug);
    const limit = current.squad_registration_limit ?? null;
    if (limit === null) return capacityFromCount(null, 0);
    let confirmed: number;
    if (this.isLive && this.client) {
      const { count, error } = await this.client.from('teams').select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug).in('status', ['confirmed', 'checked_in']);
      if (error) throw new Error(`Unable to check squad registration capacity: ${error.message}`);
      confirmed = count || 0;
    } else {
      confirmed = mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(team.status)).length;
    }
    return capacityFromCount(limit, confirmed);
  }

  async getUnpaidRegistrations(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('teams')
        .select('id, edition_slug, team_name, captain_name, captain_email, captain_phone, status, created_at, checkout_started_at, last_reminder_sent_at, reminders_sent_count, unsubscribed_from_reminders, payments(order_id, provider, amount, status, created_at)')
        .eq('edition_slug', editionSlug)
        .not('status', 'in', '("confirmed","checked_in")')
        .order('created_at', { ascending: false });
      if (error) throw new Error(`Unable to load unpaid registrations: ${error.message}`);
      return data || [];
    }
    return mockStorage.teams
      .filter((t: any) => t.edition_slug === editionSlug && !['confirmed', 'checked_in'].includes(t.status))
      .map((t: any) => {
        const payments = mockStorage.payments.filter((p: any) => p.team_id === t.id);
        return {
          id: t.id,
          edition_slug: t.edition_slug,
          team_name: t.team_name,
          captain_name: t.captain_name,
          captain_email: t.captain_email,
          captain_phone: t.captain_phone,
          status: t.status,
          created_at: t.created_at,
          checkout_started_at: t.checkout_started_at || null,
          last_reminder_sent_at: t.last_reminder_sent_at || null,
          reminders_sent_count: Number(t.reminders_sent_count || 0),
          unsubscribed_from_reminders: Boolean(t.unsubscribed_from_reminders),
          payments,
        };
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async updateTeamReminder(teamId: string, updates: {
    reminders_sent_count?: number;
    last_reminder_sent_at?: string;
    unsubscribed_from_reminders?: boolean;
    checkout_started_at?: string;
  }) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('teams')
        .update(updates)
        .eq('id', teamId);
      if (error) throw new Error(`Unable to update team reminder status: ${error.message}`);
      return;
    }
    const team = mockStorage.teams.find((t: any) => t.id === teamId);
    if (team) {
      Object.assign(team, updates);
    }
  }

  async unsubscribeFromReminders(teamId: string) {
    return this.updateTeamReminder(teamId, { unsubscribed_from_reminders: true });
  }

  async getDailySentReminderCount(editionSlug: string): Promise<number> {
    this.assertCanExecute();
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    if (this.isLive && this.client) {
      const { count, error } = await this.client
        .from('email_logs')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug)
        .like('template_type', 'reminder_%')
        .gte('created_at', since);
      if (error) {
        console.warn('[SupabaseService] getDailySentReminderCount error:', error.message);
        return 0;
      }
      return count || 0;
    }
    const sinceMs = Date.now() - 24 * 3600 * 1000;
    return mockStorage.sentEmails.filter(
      (e: any) =>
        e.edition_slug === editionSlug &&
        e.template_type?.startsWith('reminder_') &&
        new Date(e.created_at || Date.now()).getTime() >= sinceMs &&
        e.metadata?.success !== false
    ).length;
  }

  async getCompletingPaymentCount(editionSlug: string, windowMinutes = 15): Promise<number> {
    this.assertCanExecute();
    const cutoff = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
    if (this.isLive && this.client) {
      const { count, error } = await this.client
        .from('teams')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug)
        .not('status', 'in', '("confirmed","checked_in")')
        .gte('checkout_started_at', cutoff);
      if (error) {
        console.warn('[DatabaseService] Failed to get completing payment count:', error.message);
        return 0;
      }
      return count || 0;
    }
    const cutoffMs = Date.now() - windowMinutes * 60 * 1000;
    return mockStorage.teams.filter((t: any) =>
      t.edition_slug === editionSlug &&
      !['confirmed', 'checked_in'].includes(t.status) &&
      (
        (t.checkout_started_at && new Date(t.checkout_started_at).getTime() >= cutoffMs) ||
        mockStorage.payments.some((p: any) => p.team_id === t.id && p.status !== 'success' && p.status !== 'paid' && new Date(p.created_at).getTime() >= cutoffMs)
      )
    ).length;
  }

  async joinWaitlist(entry: {
    editionSlug: string;
    name: string;
    email: string;
    phone: string;
    squadDetails?: Record<string, unknown>;
  }) {
    this.assertCanExecute();
    const record = {
      edition_slug: entry.editionSlug,
      name: entry.name.trim(),
      email: entry.email.trim().toLowerCase(),
      phone: entry.phone.trim(),
      squad_details: entry.squadDetails || {},
      status: 'waiting',
      created_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('registration_waitlist')
        .insert(record)
        .select('*')
        .single();
      if (error) throw new Error(`Unable to join waitlist: ${error.message}`);
      return data;
    }

    const row = {
      id: crypto.randomUUID(),
      ...record,
      notified_at: null,
    };
    mockStorage.waitlist.push(row);
    return row;
  }

  async getWaitlist(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('registration_waitlist')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: true });
      if (error) throw new Error(`Unable to load waitlist: ${error.message}`);
      return data || [];
    }
    return mockStorage.waitlist
      .filter((w: any) => w.edition_slug === editionSlug)
      .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }

  async getWaitlistCount(editionSlug: string): Promise<number> {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { count, error } = await this.client
        .from('registration_waitlist')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug)
        .eq('status', 'waiting');
      if (error) {
        console.warn('[DatabaseService] Failed to get waitlist count:', error.message);
        return 0;
      }
      return count || 0;
    }
    return mockStorage.waitlist.filter((w: any) => w.edition_slug === editionSlug && w.status === 'waiting').length;
  }

  async markWaitlistNotified(id: string) {
    this.assertCanExecute();
    const nowIso = new Date().toISOString();
    if (this.isLive && this.client) {
      await this.client
        .from('registration_waitlist')
        .update({ status: 'notified', notified_at: nowIso })
        .eq('id', id);
      return;
    }
    const item = mockStorage.waitlist.find((w: any) => w.id === id);
    if (item) {
      (item as any).status = 'notified';
      (item as any).notified_at = nowIso;
    }
  }

  async recordAbandonmentFeedback(params: {
    editionSlug: string;
    teamId: string;
    reason: string;
    notes?: string;
  }) {
    this.assertCanExecute();
    const cleanReason = params.reason.trim().toLowerCase();
    const valid = ['price', 'teammates', 'dates', 'other'];
    const normalizedReason = valid.includes(cleanReason) ? cleanReason : 'other';

    const record = {
      edition_slug: params.editionSlug,
      team_id: params.teamId,
      reason: normalizedReason,
      notes: params.notes ? params.notes.trim() : null,
      created_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('abandoned_registration_feedback')
        .insert(record)
        .select('*')
        .single();
      if (error) throw new Error(`Unable to record feedback: ${error.message}`);
      return data;
    }

    const row = {
      id: crypto.randomUUID(),
      ...record,
    };
    mockStorage.abandonedFeedback.push(row);
    return row;
  }

  async getAbandonmentFeedbackSummary(editionSlug: string) {
    this.assertCanExecute();
    let rows: any[] = [];
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('abandoned_registration_feedback')
        .select('*')
        .eq('edition_slug', editionSlug);
      if (error) throw new Error(`Unable to load feedback: ${error.message}`);
      rows = data || [];
    } else {
      rows = mockStorage.abandonedFeedback.filter((f: any) => f.edition_slug === editionSlug);
    }

    const summary = {
      price: 0,
      teammates: 0,
      dates: 0,
      other: 0,
      total: rows.length,
    };

    for (const row of rows) {
      const r = (row.reason || '').toLowerCase();
      if (r === 'price') summary.price++;
      else if (r === 'teammates') summary.teammates++;
      else if (r === 'dates') summary.dates++;
      else summary.other++;
    }

    return summary;
  }

  async logSentEmail(entry: {
    editionSlug: string;
    recipientEmail: string;
    templateType: string;
    teamId?: string;
    subject: string;
    metadata?: Record<string, unknown>;
  }) {
    this.assertCanExecute();
    const record = {
      edition_slug: entry.editionSlug,
      recipient_email: entry.recipientEmail.trim().toLowerCase(),
      template_type: entry.templateType,
      team_id: entry.teamId || null,
      subject: entry.subject,
      metadata: entry.metadata || {},
      created_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        await this.client.from('email_logs').insert(record);
      } catch (err) {
        console.warn('[DatabaseService] Failed to insert email_log:', err);
      }
      return;
    }

    mockStorage.sentEmails.push({
      id: crypto.randomUUID(),
      ...record,
    });
  }

  async createTeamAtomic(params: {
    editionSlug: string;
    teamName: string;
    problemStatement: string;
    solutionMedium: string;
    theme?: string;
    captainName: string;
    captainEmail: string;
    captainPhone: string;
    captainConsent: boolean;
    participants: Array<Record<string, unknown>>;
    fee: number;
    orderId: string | null;
    provider: string;
    plan?: string;
    originalPrice?: number;
    couponDiscount?: number;
    isSpotRegistration?: boolean;
    isAdminRegistration?: boolean;
    attribution?: Record<string, unknown>;
  }) {
    this.assertCanExecute();

    // Pre-resolve or auto-create pending college records for any unlisted/custom colleges
    for (const p of params.participants) {
      const rawCollege = (p.college as string) || '';
      const cId = (p.college_id as string) || (p.collegeId as string);
      if (rawCollege && (!cId || cId === 'null' || cId === 'undefined')) {
        const resolved = await this.resolveOrCreateCollege({ collegeName: rawCollege });
        if (resolved) {
          p.college_id = resolved.collegeId;
          p.collegeId = resolved.collegeId;
          if (!p.college) p.college = resolved.collegeName;
        }
      } else if (cId && !p.college_id) {
        p.college_id = cId;
      }
    }

    if (this.isLive && this.client) {
      const isSpotRegistration = params.isSpotRegistration && !params.isAdminRegistration;
      const functionName = params.isAdminRegistration
        ? 'create_admin_team_with_participants'
        : isSpotRegistration ? 'create_spot_team_with_participants' : 'create_team_with_participants';
      const registration = {
        p_edition_slug: params.editionSlug,
        p_team_name: params.teamName,
        p_problem_statement: params.problemStatement,
        p_solution_medium: params.solutionMedium,
        p_captain_name: params.captainName,
        p_captain_email: params.captainEmail,
        p_captain_phone: params.captainPhone,
        p_captain_consent: params.captainConsent,
        p_participants: params.participants,
        p_fee: params.fee,
        p_order_id: params.orderId,
        p_provider: params.provider,
      };
      // The spot RPC has a separate signature and does not accept squad plans.
      const { data, error } = await this.client.rpc(functionName, isSpotRegistration ? registration : {
        ...registration,
        p_registration_plan: params.plan || 'team_pass',
        p_original_price: params.originalPrice ?? params.fee,
        p_coupon_discount: params.couponDiscount ?? 0,
      });

      if (error) throw new Error(error.message);

      // If captain already has an account, link captain_user_id immediately
      try {
        const cleanCaptainEmail = params.captainEmail.toLowerCase().trim();
        const { data: existingProfile } = await this.client
          .from('profiles')
          .select('id')
          .eq('email', cleanCaptainEmail)
          .maybeSingle();

        if (existingProfile?.id && data?.team_id) {
          await this.client
            .from('teams')
            .update({ captain_user_id: existingProfile.id })
            .eq('id', data.team_id);
        }

        // Squad referral code & attribution in live client
        if (data?.team_id) {
          let liveSquadCode = generateSquadReferralCode();
          let liveReferredByCode: string | null = null;
          let liveReferrerType: string | null = null;
          let liveReferrerId: string | null = null;
          let liveReferredAt: string | null = null;

          const incCode = (params as any).referralCode || (params as any).referredByCode;
          if (incCode && typeof incCode === 'string') {
            const resolved = await this.resolveReferralCode(
              incCode,
              params.captainEmail,
              params.captainPhone,
              params.editionSlug
            );
            if (resolved) {
              liveReferredByCode = resolved.code;
              liveReferrerType = resolved.type;
              liveReferrerId = resolved.id;
              liveReferredAt = new Date().toISOString();
            }
          }

          const attr = ((params as any).attribution || {}) as Record<string, unknown>;
          const utmSource = typeof attr.utmSource === 'string' && attr.utmSource.trim() ? attr.utmSource.trim().slice(0, 100) : null;
          const utmMedium = typeof attr.utmMedium === 'string' && attr.utmMedium.trim() ? attr.utmMedium.trim().slice(0, 100) : null;
          const utmCampaign = typeof attr.utmCampaign === 'string' && attr.utmCampaign.trim() ? attr.utmCampaign.trim().slice(0, 100) : null;
          const utmTerm = typeof attr.utmTerm === 'string' && attr.utmTerm.trim() ? attr.utmTerm.trim().slice(0, 100) : null;
          const utmContent = typeof attr.utmContent === 'string' && attr.utmContent.trim() ? attr.utmContent.trim().slice(0, 100) : null;
          const initialReferrer = typeof attr.referrer === 'string' && attr.referrer.trim() ? attr.referrer.trim().slice(0, 500) : null;
          const landingPath = typeof attr.landingPath === 'string' && attr.landingPath.trim() ? attr.landingPath.trim().slice(0, 250) : null;

          await this.client
            .from('teams')
            .update({
              referral_code: liveSquadCode,
              referred_by_code: liveReferredByCode,
              referrer_type: liveReferrerType,
              referrer_id: liveReferrerId,
              referred_at: liveReferredAt,
              show_in_top_referrers: Boolean((await this.getEventConfig(params.editionSlug).catch(() => null))?.public_top_referring_squads_enabled),
              utm_source: utmSource,
              utm_medium: utmMedium,
              utm_campaign: utmCampaign,
              utm_term: utmTerm,
              utm_content: utmContent,
              initial_referrer: initialReferrer,
              landing_path: landingPath,
              attribution_raw: attr,
            })
            .eq('id', data.team_id);
        }
      } catch (linkErr) {
        console.warn('[SupabaseService] Auto-linking captain_user_id or updating sponsor consent on createTeamAtomic failed non-critically:', linkErr);
      }

      for (const participant of params.participants) {
        await this.syncParticipantToProfile({
          email: String(participant.email || '').toLowerCase().trim(),
          participant_status: (participant.participant_status as string) || (participant.participantStatus as string) || 'student',
          college: (participant.college as string) || '',
          college_id: (participant.college_id as string) || (participant.collegeId as string) || null,
          degree: (participant.degree as string) || '',
          graduation_year: participant.graduation_year != null ? Number(participant.graduation_year) : (participant.graduationYear != null ? Number(participant.graduationYear) : null),
          organization: (participant.organization as string) || '',
          job_role: (participant.job_role as string) || (participant.jobRole as string) || '',
        }).catch((err) => console.warn('[SupabaseService] Create-team participant->profile sync failed non-critically:', err?.message || err));
      }

      return data;
    }

    const capacityConfig = await this.getEventConfig(params.editionSlug);
    const confirmedCount = mockStorage.teams.filter((team: any) => team.edition_slug === params.editionSlug && ['confirmed', 'checked_in'].includes(team.status)).length;
    if (capacityFromCount(capacityConfig.squad_registration_limit ?? null, confirmedCount).full) throw new Error(CAPACITY_FULL_MESSAGE);

    // Local in-memory atomic simulation for zero-dependency test runs
    // 1. Enforce unique team_name
    const duplicateTeam = mockStorage.teams.find(
      (t) => (t as any).edition_slug === params.editionSlug &&
        (t as any).team_name.toLowerCase() === params.teamName.toLowerCase().trim()
    );
    if (duplicateTeam) {
      throw new Error(`Team name '${params.teamName}' is already taken in edition ${params.editionSlug}.`);
    }

    // 2. Enforce unique participant emails
    for (const p of params.participants) {
      const cleanEmail = String(p.email || '').toLowerCase().trim();
      if (!cleanEmail) continue;
      const duplicateParticipant = mockStorage.participants.find(
        (existing) => (existing as any).edition_slug === params.editionSlug &&
          (existing as any).email.toLowerCase().trim() === cleanEmail
      );
      if (duplicateParticipant) {
        throw new Error(`Participant with email '${cleanEmail}' is already registered in edition ${params.editionSlug}.`);
      }
    }

    // Generate squad unique referral code (e.g. SQ-XXXXXX)
    let squadReferralCode = generateSquadReferralCode();
    while (mockStorage.teams.some((t: any) => t.referral_code === squadReferralCode)) {
      squadReferralCode = generateSquadReferralCode();
    }

    let referredByCode: string | null = null;
    let referrerType: string | null = null;
    let referrerId: string | null = null;
    let referredAt: string | null = null;

    const incomingCode = (params as any).referralCode || (params as any).referredByCode;
    if (incomingCode && typeof incomingCode === 'string') {
      const resolved = await this.resolveReferralCode(
        incomingCode,
        params.captainEmail,
        params.captainPhone,
        params.editionSlug
      );
      if (resolved) {
        referredByCode = resolved.code;
        referrerType = resolved.type;
        referrerId = resolved.id;
        referredAt = new Date().toISOString();
      }
    }

    const teamId = crypto.randomUUID();
    const team = {
      id: teamId,
      public_id: `VAYU26-SQ-${String(mockStorage.teams.length + 1).padStart(4, '0')}`,
      edition_slug: params.editionSlug,
      team_name: params.teamName.trim(),
      registration_plan: params.plan || null,
      original_price: params.originalPrice ?? params.fee,
      coupon_discount: params.couponDiscount ?? 0,
      amount_paid: 0,
      problem_statement_title: params.problemStatement.trim(),
      solution_medium: params.solutionMedium,
      captain_name: params.captainName.trim(),
      captain_email: params.captainEmail.toLowerCase().trim(),
      captain_phone: params.captainPhone.trim(),
      status: params.fee <= 0 ? 'confirmed' : 'pending_payment',
      referral_code: squadReferralCode,
      show_in_top_referrers: Boolean(capacityConfig.public_top_referring_squads_enabled),
      referred_by_code: referredByCode,
      referrer_type: referrerType,
      referrer_id: referrerId,
      referred_at: referredAt,
      feedback_token: `feedback_${Math.random().toString(36).slice(2, 16)}`,
      created_at: new Date().toISOString(),
      checkout_started_at: params.orderId ? new Date().toISOString() : null,
      last_reminder_sent_at: null,
      reminders_sent_count: 0,
      unsubscribed_from_reminders: false,
      utm_source: (params as any).attribution?.utmSource || null,
      utm_medium: (params as any).attribution?.utmMedium || null,
      utm_campaign: (params as any).attribution?.utmCampaign || null,
      utm_term: (params as any).attribution?.utmTerm || null,
      utm_content: (params as any).attribution?.utmContent || null,
      initial_referrer: (params as any).attribution?.referrer || null,
      landing_path: (params as any).attribution?.landingPath || null,
      attribution_raw: (params as any).attribution || {},
    };
    mockStorage.teams.push(team);

    for (const p of params.participants) {
      const cleanEmail = String(p.email || '').toLowerCase().trim();
      let collegeId = (p.college_id as string) || (p.collegeId as string);
      if (!collegeId && p.college) {
        const norm = normalizeCollegeName(p.college as string);
        const matched = (mockStorage.colleges as any[]).find(
          (c) =>
            c.normalized_name === norm ||
            (Array.isArray(c.aliases) && c.aliases.some((a: string) => normalizeCollegeName(a) === norm))
        );
        if (matched) collegeId = matched.id;
      }
      const isAutoVerify = (cleanEmail && isCollegeDomain(cleanEmail)) || params.isSpotRegistration || this.allowMock;
      const verificationStatus = (p.verification_status as string) || (isAutoVerify ? 'verified' : 'unverified');

      const newParticipantRecord = {
        id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        team_id: teamId,
        edition_slug: params.editionSlug,
        checkin_token: crypto.randomUUID(),
        confirmation_status: 'pending',
        confirmation_attempts: 0,
        same_device_as_captain: false,
        ...p,
        college_id: collegeId || null,
        theme: (p.theme as string) || params.theme || 'Open Innovation',
        referral_code: (p.referral_code as string) || (p.referralCode as string) || (params as any).referralCode || null,
        verification_status: verificationStatus,
        verified_at: verificationStatus === 'verified' ? new Date().toISOString() : null,
        idea_submitted: Boolean(p.idea_submitted),
        idea_submitted_at: p.idea_submitted ? new Date().toISOString() : null,
        attendance_confirmed: Boolean(p.attendance_confirmed),
        email: cleanEmail,
      };
      mockStorage.participants.push(newParticipantRecord);
      await this.syncParticipantToProfile(newParticipantRecord as any);
    }

    if (params.orderId) {
      mockStorage.payments.push({
        id: `pay_${Date.now()}`,
        team_id: teamId,
        edition_slug: params.editionSlug,
        order_id: params.orderId,
        provider: params.provider,
        amount: params.fee,
        registration_plan: params.plan || null,
        original_amount: params.originalPrice ?? params.fee,
        discount_amount: params.couponDiscount ?? 0,
        amount_subunits: Math.round(params.fee * 100),
        currency: 'INR',
        status: params.fee <= 0 ? 'success' : 'created',
        created_at: new Date().toISOString(),
      });
    }

    return {
      team_id: teamId,
      status: team.status,
      participant_count: params.participants.length,
    };
  }

  async markPaymentSuccess(params: {
    orderId: string;
    paymentId?: string;
    signature?: string;
    capturedAmountSubunits?: number;
    capturedCurrency?: string;
  }) {
    this.assertCanExecute();
    const { orderId, paymentId, signature, capturedAmountSubunits, capturedCurrency } = params;

    if (this.isLive && this.client) {
      // SECURITY FIX #2: Use atomic update with optimistic locking to prevent race conditions
      // This ensures only ONE concurrent request can successfully mark payment as success

      // First, get payment details for validation
      const { data: payment, error: fetchError } = await this.client
        .from('payments')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();

      if (fetchError) throw new Error(`Database error looking up payment: ${fetchError.message}`);
      if (!payment) throw new Error(`Payment order not found: ${orderId}`);

      // 1. Early idempotency check: Already marked as success?
      if (payment.status === 'success') {
        return { success: true, duplicate: true, teamId: payment.team_id };
      }

      // 2. Terminal state protection: Cannot transition from refunded
      if (payment.status === 'refunded') {
        throw new Error(`Cannot transition payment ${orderId} to success from terminal status: ${payment.status}`);
      }

      // 3. Amount and currency verification (SECURITY FIX #1: validate numbers)
      if (capturedAmountSubunits !== undefined) {
        if (!Number.isFinite(capturedAmountSubunits)) {
          throw new Error(`Invalid captured amount: ${capturedAmountSubunits}`);
        }
        if (capturedAmountSubunits !== payment.amount_subunits) {
          throw new Error(`Amount mismatch: expected ${payment.amount_subunits} paise, received ${capturedAmountSubunits} paise`);
        }
      }
      if (capturedCurrency !== undefined && capturedCurrency.toUpperCase() !== payment.currency.toUpperCase()) {
        throw new Error(`Currency mismatch: expected ${payment.currency}, received ${capturedCurrency}`);
      }

      // SECURITY FIX #2: Atomic update - only succeeds if status is still in allowed states
      // This prevents race conditions: if another request already updated, this will return 0 rows
      const { data: successRows, error: updatePayError } = await this.client
        .from('payments')
        .update({
          status: 'success',
          payment_id: paymentId,
          signature,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('order_id', orderId)
        .in('status', ['created', 'processing', 'failed']) // Only update if in these states
        .select('id');

      if (updatePayError) throw new Error(`Failed to update payment status: ${updatePayError.message}`);

      // If no rows updated, another request already processed it (race condition handled)
      if (!successRows?.length) {
        console.warn(`Payment ${orderId} already processed by concurrent request`);
        return { success: true, duplicate: true, teamId: payment.team_id };
      }

      // Apply registration plan if exists
      if (payment.team_id && payment.registration_plan) {
        const { error: planBackfillError } = await this.client.from('teams').update({
          registration_plan: payment.registration_plan,
          original_price: payment.original_amount ?? payment.amount,
          coupon_discount: payment.discount_amount ?? 0,
        }).eq('id', payment.team_id).is('registration_plan', null);
        if (planBackfillError) throw new Error(`Failed to apply stored plan to squad: ${planBackfillError.message}`);
      }

      // 5. Confirm team registration
      if (payment.team_id) {
        const { error: updateTeamError } = await this.client
          .from('teams')
          .update({
            status: 'confirmed',
            amount_paid: payment.amount,
            updated_at: new Date().toISOString()
          })
          .eq('id', payment.team_id);
        if (updateTeamError) throw new Error(`Failed to confirm team: ${updateTeamError.message}`);
      }

      // Redeem coupon if applicable
      const { error: redemptionError } = await this.client.rpc('redeem_discount_coupon_for_payment', { p_order_id: orderId });
      if (redemptionError) throw new Error(`Failed to redeem coupon: ${redemptionError.message}`);

      return { success: true, duplicate: false, teamId: payment.team_id };

    }

    // In-memory simulation
    const pay = mockStorage.payments.find((p) => (p as any).order_id === orderId) as any;
    if (!pay) throw new Error(`Payment order not found: ${orderId}`);

    if (pay.status === 'success') {
      return { success: true, duplicate: true, teamId: pay.team_id };
    }
    if (pay.status === 'refunded') {
      throw new Error(`Cannot transition payment ${orderId} to success from terminal status: ${pay.status}`);
    }
    if (capturedAmountSubunits !== undefined && capturedAmountSubunits !== pay.amount_subunits && pay.amount_subunits !== undefined) {
      throw new Error(`Amount mismatch: expected ${pay.amount_subunits} paise, received ${capturedAmountSubunits} paise`);
    }
    if (capturedCurrency !== undefined && capturedCurrency.toUpperCase() !== (pay.currency || 'INR').toUpperCase()) {
      throw new Error(`Currency mismatch: expected ${pay.currency}, received ${capturedCurrency}`);
    }

    pay.status = 'success';
    pay.payment_id = paymentId;
    pay.signature = signature;
    pay.verified_at = new Date().toISOString();
    const team = mockStorage.teams.find((t) => (t as any).id === pay.team_id) as any;
    if (team) { team.status = 'confirmed'; team.amount_paid = pay.amount; }
    const redemption = mockStorage.couponRedemptions.find((r: any) => r.payment_order_id === orderId && r.status === 'reserved') as any;
    if (redemption) { redemption.status = 'redeemed'; redemption.redeemed_at = new Date().toISOString(); }

    return { success: true, duplicate: false, teamId: pay.team_id };
  }

  async reserveDiscountCoupon(params: { editionSlug: string; code: string; email: string; teamName: string; orderId: string; originalAmount: number; teamId?: string }) {
    this.assertCanExecute();

    // SECURITY FIX #3: Validate numeric inputs before processing
    if (!Number.isFinite(params.originalAmount) || params.originalAmount < 0) {
      throw new Error('Invalid original amount for coupon reservation');
    }

    if (this.isLive && this.client) {
      // SECURITY FIX #3: Database-level atomicity via stored procedure
      // The stored procedure handles coupon availability check and reservation atomically
      const { data, error } = await this.client.rpc('reserve_discount_coupon', {
        p_edition_slug: params.editionSlug, p_code: params.code, p_email: params.email,
        p_team_name: params.teamName, p_order_id: params.orderId, p_original_amount: params.originalAmount,
        p_team_id: params.teamId || null, p_coupon_id: null,
      });
      if (error) throw new Error(error.message);

      // SECURITY FIX #1: Validate returned amounts are finite
      if (data && typeof data === 'object') {
        const discountAmt = Number((data as any).discountAmount);
        const finalAmt = Number((data as any).finalAmount);

        if (!Number.isFinite(discountAmt) || !Number.isFinite(finalAmt)) {
          throw new Error('Invalid discount calculation returned from database');
        }

        if (finalAmt < 0) {
          throw new Error('Coupon discount cannot make amount negative');
        }
      }

      return data as any;
    }
    const coupon = (mockStorage.discountCoupons as any[]).find(c => c.edition_slug === params.editionSlug && c.code === params.code.trim().toUpperCase() && c.is_active);
    if (!coupon) throw new Error('Coupon code is invalid or unavailable.');
    if (coupon.starts_at && Date.parse(coupon.starts_at) > Date.now()) throw new Error('This coupon is not active yet.');
    if (coupon.expires_at && Date.parse(coupon.expires_at) <= Date.now()) throw new Error('This coupon has expired.');
    if (coupon.eligibility === 'email' && coupon.eligible_email.toLowerCase() !== params.email.toLowerCase()) throw new Error('This coupon is not eligible for this captain email.');
    if (coupon.eligibility === 'team' && coupon.eligible_team_id !== params.teamId) throw new Error('This coupon is not eligible for this squad.');
    for (const r of mockStorage.couponRedemptions as any[]) if (r.coupon_id === coupon.id && r.status === 'reserved' && Date.parse(r.reserved_at) <= Date.now() - 30 * 60 * 1000) r.status = 'released';
    const uses = (mockStorage.couponRedemptions as any[]).filter(r => r.coupon_id === coupon.id && ['reserved', 'redeemed'].includes(r.status));
    if (coupon.max_redemptions && uses.length >= coupon.max_redemptions) throw new Error('This coupon has reached its redemption limit.');
    const discountAmount = Math.min(params.originalAmount, coupon.discount_type === 'fixed' ? Number(coupon.discount_value) : Math.round(params.originalAmount * Number(coupon.discount_value) / 100 * 100) / 100);
    const result = { couponId: coupon.id, code: coupon.code, discountAmount, finalAmount: Math.max(0, params.originalAmount - discountAmount) };
    (mockStorage.couponRedemptions as any[]).push({ coupon_id: coupon.id, team_id: params.teamId || null, payment_order_id: params.orderId, captain_email: params.email.toLowerCase(), original_amount: params.originalAmount, discount_amount: discountAmount, final_amount: result.finalAmount, status: 'reserved' });
    return result;
  }

  async attachDiscountReservationToPayment(reservationId: string, orderId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client.from('discount_coupon_redemptions').update({ payment_order_id: orderId }).eq('payment_order_id', reservationId).eq('status', 'reserved');
      if (error) throw new Error(error.message);
    } else {
      const record = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === reservationId);
      if (record) record.payment_order_id = orderId;
    }
  }
  async attachDiscountReservationToTeam(reservationId: string, teamId: string, email: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client.rpc('attach_discount_coupon_reservation', { p_reservation_id: reservationId, p_team_id: teamId, p_order_id: reservationId });
      if (error) throw new Error(error.message);
      const { error: emailError } = await this.client.from('discount_coupon_redemptions').update({ captain_email: email.toLowerCase() }).eq('payment_order_id', reservationId);
      if (emailError) throw new Error(emailError.message);
    } else {
      const record = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === reservationId);
      if (record) { record.team_id = teamId; record.captain_email = email.toLowerCase(); }
    }
  }
  async finalizeFreeDiscountReservation(reservationId: string, teamId: string, email: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client.from('discount_coupon_redemptions').update({ team_id: teamId, captain_email: email.toLowerCase(), status: 'redeemed', redeemed_at: new Date().toISOString() }).eq('payment_order_id', reservationId).eq('status', 'reserved');
      if (error) throw new Error(error.message);
    } else {
      const record = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === reservationId);
      if (record) { record.team_id = teamId; record.captain_email = email.toLowerCase(); record.status = 'redeemed'; record.redeemed_at = new Date().toISOString(); }
    }
  }

  async releaseDiscountReservation(orderId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) { const { error } = await this.client.from('discount_coupon_redemptions').update({ status: 'released', released_at: new Date().toISOString() }).eq('payment_order_id', orderId).eq('status', 'reserved'); if (error) throw new Error(error.message); }
    else { const r = (mockStorage.couponRedemptions as any[]).find(x => x.payment_order_id === orderId && x.status === 'reserved'); if (r) { r.status = 'released'; r.released_at = new Date().toISOString(); } }
  }
  async getDiscountReservationForTeam(teamId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('discount_coupon_redemptions').select('payment_order_id').eq('team_id', teamId).in('status', ['reserved', 'redeemed']).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    return (mockStorage.couponRedemptions as any[]).find(r => r.team_id === teamId && ['reserved', 'redeemed'].includes(r.status)) || null;
  }
  async cloneDiscountReservationForPayment(teamId: string, previousOrderId: string, orderId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('discount_coupon_redemptions').select('coupon_id,captain_email,original_amount,discount_amount,final_amount').eq('payment_order_id', previousOrderId).eq('team_id', teamId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return;
      const { error: insertError } = await this.client.from('discount_coupon_redemptions').insert({ ...data, team_id: teamId, payment_order_id: orderId, status: 'reserved', reserved_at: new Date().toISOString(), redeemed_at: null, released_at: null });
      if (insertError) throw new Error(insertError.message);
    } else {
      const original = (mockStorage.couponRedemptions as any[]).find(r => r.payment_order_id === previousOrderId && r.team_id === teamId);
      if (original) (mockStorage.couponRedemptions as any[]).push({ ...original, payment_order_id: orderId, status: 'reserved', reserved_at: new Date().toISOString(), redeemed_at: null, released_at: null });
    }
  }

  async listDiscountCoupons(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('discount_coupons').select('*, discount_coupon_redemptions(status)').eq('edition_slug', editionSlug).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    return (mockStorage.discountCoupons as any[]).filter(c => c.edition_slug === editionSlug).map(c => ({ ...c, discount_coupon_redemptions: (mockStorage.couponRedemptions as any[]).filter(r => r.coupon_id === c.id) }));
  }

  async saveDiscountCoupon(input: Record<string, any>, actorId?: string) {
    this.assertCanExecute();
    const record = { ...input, code: String(input.code).trim().toUpperCase(), eligible_email: input.eligibility === 'email' ? String(input.eligible_email).trim().toLowerCase() : null, eligible_team_id: input.eligibility === 'team' ? input.eligible_team_id : null, created_by: actorId || null };
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('discount_coupons').insert(record).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    const coupon = { id: crypto.randomUUID(), ...record, created_at: new Date().toISOString() };
    (mockStorage.discountCoupons as any[]).push(coupon);
    return coupon;
  }

  async toggleDiscountCoupon(id: string, active: boolean) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('discount_coupons').update({ is_active: active, updated_at: new Date().toISOString() }).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    const coupon = (mockStorage.discountCoupons as any[]).find(c => c.id === id);
    if (!coupon) throw new Error('Coupon not found');
    coupon.is_active = active;
    return coupon;
  }

  async getPayment(orderId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('payments')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();
      if (error) throw new Error(`Database error looking up payment: ${error.message}`);
      return data;
    }
    return mockStorage.payments.find((p) => (p as any).order_id === orderId) || null;
  }

  async createPaymentAttempt(params: {
    teamId: string;
    editionSlug: string;
    provider: 'razorpay' | 'cashfree';
    orderId: string;
    amount: number;
    amountSubunits: number;
    currency: string;
    receipt: string;
  }) {
    this.assertCanExecute();
    const record = {
      team_id: params.teamId,
      edition_slug: params.editionSlug,
      provider: params.provider,
      order_id: params.orderId,
      amount: params.amount,
      amount_subunits: params.amountSubunits,
      currency: params.currency,
      status: 'created',
      receipt: params.receipt,
    };

    const nowIso = new Date().toISOString();
    if (this.isLive && this.client) {
      await this.client.from('teams').update({ checkout_started_at: nowIso }).eq('id', params.teamId);
      const { data, error } = await this.client
        .from('payments')
        .insert(record)
        .select('id, team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, status, receipt, created_at')
        .single();
      if (error) throw new Error(`Database error recording payment attempt: ${error.message}`);
      return data;
    }

    const matchedTeam = mockStorage.teams.find((t: any) => t.id === params.teamId);
    if (matchedTeam) {
      (matchedTeam as any).checkout_started_at = nowIso;
    }

    const payment = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...record,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    mockStorage.payments.push(payment);
    return payment;
  }

  async createHelpdeskPaymentLink(params: { tokenHash: string; teamId: string; orderId: string; createdBy: string; expiresAt: string }) {
    this.assertCanExecute();
    const record = { token_hash: params.tokenHash, team_id: params.teamId, order_id: params.orderId, created_by: params.createdBy, expires_at: params.expiresAt };
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('helpdesk_payment_links').insert(record).select('id, team_id, order_id, expires_at, created_at').single();
      if (error) throw new Error(`Unable to save payment link: ${error.message}`);
      return data;
    }
    const links = ((mockStorage as any).helpdeskPaymentLinks ||= []);
    const link = { id: crypto.randomUUID(), ...record, revoked_at: null, created_at: new Date().toISOString() };
    links.push(link);
    return link;
  }

  async getHelpdeskPaymentLink(tokenHash: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('helpdesk_payment_links')
        .select('id, team_id, order_id, expires_at, revoked_at').eq('token_hash', tokenHash).maybeSingle();
      if (error) throw new Error(`Unable to look up payment link: ${error.message}`);
      return data;
    }
    return (((mockStorage as any).helpdeskPaymentLinks || []) as any[]).find((link) => link.token_hash === tokenHash) || null;
  }

  async searchHelpdeskSquads(query: string, editionSlug: string, limit = 25) {
    this.assertCanExecute();
    const clean = query.trim();
    if (this.isLive && this.client) {
      let builder = this.client.from('teams').select(
        'id, public_id, edition_slug, team_name, captain_name, captain_email, captain_phone, status, registration_plan, original_price, coupon_discount, amount_paid, created_at, participants(id, name, email, phone, is_captain), payments(order_id, provider, amount, amount_subunits, currency, status, receipt, verified_at, created_at, collection_method, collection_reference)'
      ).eq('edition_slug', editionSlug);
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean)) builder = builder.eq('id', clean);
      else if (/^VAYU\d{2}-SQ-\d+$/i.test(clean)) builder = builder.ilike('public_id', clean);
      else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) builder = builder.ilike('captain_email', clean);
      else if (/^[+\d\s()-]{7,20}$/.test(clean)) builder = builder.eq('captain_phone', clean.replace(/\D/g, ''));
      else {
        const safe = clean.replace(/[%,()\\]/g, '').slice(0, 80);
        builder = builder.ilike('team_name', `%${safe}%`);
      }
      const { data, error } = await builder.order('created_at', { ascending: false }).limit(limit);
      if (error) throw new Error(`Unable to search squads: ${error.message}`);
      return (data || []).map((team: any) => ({ ...team, payments: [...(team.payments || [])].sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || ''))) }));
    }
    const normalized = clean.toLowerCase();
    return (mockStorage.teams as any[]).filter((team) => team.edition_slug === editionSlug && (
      String(team.public_id || '').toLowerCase() === normalized ||
      String(team.team_name || '').toLowerCase().includes(normalized) ||
      String(team.captain_email || '').toLowerCase().includes(normalized) ||
      String(team.captain_phone || '').replace(/\D/g, '').includes(clean.replace(/\D/g, ''))
    )).slice(0, limit).map((team) => ({
      ...team,
      participants: (mockStorage.participants as any[]).filter((participant) => participant.team_id === team.id).map((participant) => ({ id: participant.id, name: participant.name, email: participant.email, phone: participant.phone, is_captain: participant.is_captain })),
      payments: (mockStorage.payments as any[]).filter((payment) => payment.team_id === team.id).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))),
    }));
  }

  async confirmCashPayment(orderId: string, confirmedBy: string, method: 'cash' | 'upi' = 'cash', reference?: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data: payment, error } = await this.client.from('payments').select('id, team_id, provider, status, amount, upgrade_for_plan').eq('order_id', orderId).maybeSingle();
      if (error || !payment) throw new Error('Cash payment record was not found.');
      if (payment.provider !== 'cash_on_site') throw new Error('Only on-site cash payments can be confirmed here.');
      if (payment.status === 'success') return { success: true, duplicate: true, teamId: payment.team_id };
      const { error: paymentError } = await this.client.from('payments').update({ status: 'success', payment_id: reference || `cash_received_${confirmedBy}`, collection_method: method, collection_reference: reference || null, verified_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', payment.id);
      if (paymentError) throw new Error(paymentError.message);
      const isPlanUpgrade = payment.upgrade_for_plan === 'team_pass_meals';
      const teamUpdate = isPlanUpgrade
        ? { registration_plan: 'team_pass_meals', original_price: 1199, coupon_discount: 0, amount_paid: 1199, updated_at: new Date().toISOString() }
        : { status: 'confirmed', amount_paid: payment.amount, updated_at: new Date().toISOString() };
      const { error: teamError } = await this.client.from('teams').update(teamUpdate).eq('id', payment.team_id);
      if (teamError) throw new Error(teamError.message);
      return { success: true, duplicate: false, teamId: payment.team_id, plan: isPlanUpgrade ? 'team_pass_meals' : undefined };
    }
    const payment = mockStorage.payments.find((item: any) => item.order_id === orderId) as any;
    if (!payment) throw new Error('Cash payment record was not found.');
    if (payment.provider !== 'cash_on_site') throw new Error('Only on-site cash payments can be confirmed here.');
    if (payment.status === 'success') return { success: true, duplicate: true, teamId: payment.team_id };
    payment.status = 'success'; payment.payment_id = reference || `cash_received_${confirmedBy}`; payment.collection_method = method; payment.collection_reference = reference || null; payment.verified_at = new Date().toISOString();
    const team = mockStorage.teams.find((item: any) => item.id === payment.team_id) as any;
    if (team && payment.upgrade_for_plan === 'team_pass_meals') { team.registration_plan = 'team_pass_meals'; team.original_price = 1199; team.coupon_discount = 0; team.amount_paid = 1199; }
    else if (team) { team.status = 'confirmed'; team.amount_paid = payment.amount; }
    return { success: true, duplicate: false, teamId: payment.team_id, plan: payment.upgrade_for_plan };
  }

  async findPaymentCollection(query: string) {
    this.assertCanExecute();
    const q = query.trim();
    if (this.isLive && this.client) {
      const isPublicId = /^VAYU\d{2}-SQ-\d+$/i.test(q);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(q);
      let queryBuilder = this.client
        .from('teams')
        .select('id, public_id, team_name, captain_name, captain_phone, status, registration_plan, original_price, coupon_discount, amount_paid, payments(order_id, amount, status, provider, receipt, upgrade_for_plan, created_at)');

      if (isPublicId) {
        queryBuilder = queryBuilder.eq('public_id', q);
      } else if (isUuid) {
        queryBuilder = queryBuilder.eq('id', q);
      } else {
        queryBuilder = queryBuilder.or(`team_name.ilike.%${q}%,captain_email.ilike.%${q}%,captain_phone.eq.${q}`);
      }

      const { data, error } = await queryBuilder.order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      if (data?.payments) data.payments.sort((a: any, b: any) => {
        const aPendingUpgrade = a.upgrade_for_plan === 'team_pass_meals' && a.status !== 'success';
        const bPendingUpgrade = b.upgrade_for_plan === 'team_pass_meals' && b.status !== 'success';
        return Number(bPendingUpgrade) - Number(aPendingUpgrade) || String(b.created_at || '').localeCompare(String(a.created_at || ''));
      });
      return data;
    }
    const cleanQ = q.toLowerCase();
    const team = mockStorage.teams.find((item: any) =>
      item.id === q ||
      item.public_id === q ||
      (item.team_name && item.team_name.toLowerCase().includes(cleanQ)) ||
      (item.captain_email && item.captain_email.toLowerCase().includes(cleanQ)) ||
      (item.captain_phone && item.captain_phone.includes(q))
    ) as any;
    if (!team) return null;
    const payments = mockStorage.payments.filter((item: any) => item.team_id === team.id).sort((a: any, b: any) => {
      const aPendingUpgrade = a.upgrade_for_plan === 'team_pass_meals' && a.status !== 'success';
      const bPendingUpgrade = b.upgrade_for_plan === 'team_pass_meals' && b.status !== 'success';
      return Number(bPendingUpgrade) - Number(aPendingUpgrade) || String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
    return { ...team, payments };
  }

  async recordVisitor(params: { editionSlug: string; fullName: string; phone?: string; email?: string; organization?: string; purpose?: string; recordedBy: string; fee: number; paymentStatus: 'not_required' | 'paid'; paymentMethod?: 'cash' | 'upi'; paymentReference?: string }) {
    this.assertCanExecute();
    if (this.isLive && this.client) { const { data, error } = await this.client.from('visitors').insert({ edition_slug: params.editionSlug, full_name: params.fullName, phone: params.phone || null, email: params.email || null, organization: params.organization || null, purpose: params.purpose || null, recorded_by: params.recordedBy, fee: params.fee, payment_status: params.paymentStatus, payment_method: params.paymentMethod || null, payment_reference: params.paymentReference || null }).select().single(); if (error) throw new Error(error.message); return data; }
    const visitors = ((mockStorage as any).visitors ||= []);
    const visitor = { id: `visitor_${Date.now()}`, public_id: `VAYU26-VS-${String(visitors.length + 1).padStart(4, '0')}`, edition_slug: params.editionSlug, full_name: params.fullName, phone: params.phone || null, email: params.email || null, organization: params.organization || null, purpose: params.purpose || null, recorded_by: params.recordedBy, fee: params.fee, payment_status: params.paymentStatus, payment_method: params.paymentMethod || null, payment_reference: params.paymentReference || null, checked_in_at: new Date().toISOString(), verified_at: null, verified_by: null }; visitors.push(visitor); return visitor;
  }

  async listVisitors(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('visitors')
        .select('id, public_id, full_name, phone, email, organization, purpose, fee, payment_status, payment_method, payment_reference, checked_in_at, recorded_by')
        .eq('edition_slug', editionSlug)
        .order('checked_in_at', { ascending: false });
      if (error) throw new Error(`Database error loading visitors: ${error.message}`);
      return data || [];
    }
    return ((mockStorage as any).visitors || [])
      .filter((visitor: any) => visitor.edition_slug === editionSlug)
      .sort((a: any, b: any) => String(b.checked_in_at).localeCompare(String(a.checked_in_at)));
  }

  async verifyVisitor(publicId: string, editionSlug: string, verifiedBy: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data: existing, error: findError } = await this.client
        .from('visitors')
        .select('id, public_id, full_name, organization, purpose, payment_status, verified_at')
        .eq('edition_slug', editionSlug)
        .eq('public_id', publicId)
        .maybeSingle();
      if (findError) throw new Error(`Database error finding visitor: ${findError.message}`);
      if (!existing) return null;
      if (existing.verified_at) return { visitor: existing, alreadyVerified: true };

      const { data: verified, error: verifyError } = await this.client
        .from('visitors')
        .update({ verified_at: new Date().toISOString(), verified_by: verifiedBy })
        .eq('id', existing.id)
        .is('verified_at', null)
        .select('id, public_id, full_name, organization, purpose, payment_status, verified_at')
        .maybeSingle();
      if (verifyError) throw new Error(`Database error verifying visitor: ${verifyError.message}`);
      if (verified) return { visitor: verified, alreadyVerified: false };

      const { data: concurrent, error: concurrentError } = await this.client
        .from('visitors')
        .select('id, public_id, full_name, organization, purpose, payment_status, verified_at')
        .eq('id', existing.id)
        .maybeSingle();
      if (concurrentError) throw new Error(`Database error loading verified visitor: ${concurrentError.message}`);
      return concurrent ? { visitor: concurrent, alreadyVerified: true } : null;
    }

    const visitor = ((mockStorage as any).visitors || []).find((item: any) =>
      item.edition_slug === editionSlug && String(item.public_id).toUpperCase() === publicId.toUpperCase()
    ) as any;
    if (!visitor) return null;
    if (visitor.verified_at) return { visitor, alreadyVerified: true };
    visitor.verified_at = new Date().toISOString();
    visitor.verified_by = verifiedBy;
    return { visitor, alreadyVerified: false };
  }

  async getOnboarderOverview(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('get_onboarder_overview', { p_edition_slug: editionSlug });
      if (error) throw new Error(`Database error loading onboarder overview: ${error.message}`);
      return data;
    }
    const teams = mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug) as any[];
    const visitors = (((mockStorage as any).visitors || []) as any[]).filter((visitor) => visitor.edition_slug === editionSlug);
    const paidVisitors = visitors.filter((visitor) => visitor.payment_status === 'paid');
    const totalFor = (method?: 'cash' | 'upi') => paidVisitors.filter((visitor) => !method || visitor.payment_method === method).reduce((total, visitor) => total + Number(visitor.fee || 0), 0);
    return {
      squads: { total: teams.length, confirmed: teams.filter((team) => ['confirmed', 'checked_in'].includes(team.status)).length, pending: teams.filter((team) => team.status === 'pending_payment').length },
      visitors: { total: visitors.length, paid: paidVisitors.length },
      collections: { cash: totalFor('cash'), upi: totalFor('upi') },
      recentSquads: [...teams].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5).map((team) => ({ public_id: team.public_id || team.id, team_name: team.team_name, status: team.status, created_at: team.created_at })),
      recentVisitors: [...visitors].sort((a, b) => String(b.checked_in_at).localeCompare(String(a.checked_in_at))).slice(0, 5).map((visitor) => ({ public_id: visitor.public_id || visitor.id, full_name: visitor.full_name, payment_status: visitor.payment_status, checked_in_at: visitor.checked_in_at })),
    };
  }

  async recordEventFeedback(input: Pick<EventFeedbackRecord, 'edition_slug' | 'submission_id' | 'payload_hash' | 'category' | 'rating' | 'category_ratings' | 'message' | 'name' | 'email' | 'user_id'>) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      // A unique key makes concurrent retries atomic without overwriting reviews.
      const { data, error } = await this.client.from('event_feedback').insert(input).select('id').single();
      if (!error) return { created: true, conflict: false };
      if (error.code !== '23505') throw new Error('Could not save feedback. Please try again.');
      const { data: existing, error: readError } = await this.client.from('event_feedback').select('payload_hash').eq('edition_slug', input.edition_slug).eq('submission_id', input.submission_id).single();
      if (readError || !existing) throw new Error('Could not verify feedback submission. Please try again.');
      return { created: false, conflict: existing.payload_hash !== input.payload_hash };
    }
    const existing = mockStorage.eventFeedback.find(row => row.edition_slug === input.edition_slug && row.submission_id === input.submission_id);
    if (existing) return { created: false, conflict: existing.payload_hash !== input.payload_hash };
    const now = new Date().toISOString();
    mockStorage.eventFeedback.push({ ...input, id: crypto.randomUUID(), status: 'new', internal_notes: '', created_at: now, updated_at: now });
    return { created: true, conflict: false };
  }

  async listEventFeedback(edition: string, filters: FeedbackFilters) {
    this.assertCanExecute();
    const offset = (filters.page - 1) * 50;
    if (this.isLive && this.client) {
      let query = this.client.from('event_feedback').select('id,edition_slug,category,rating,category_ratings,message,name,email,user_id,status,internal_notes,created_at,updated_at', { count: 'exact' }).eq('edition_slug', edition);
      if (filters.before) query = query.lte('created_at', filters.before);
      if (filters.category === 'all_categories') query = query.eq('category', 'all_categories');
      else if (filters.category) query = query.not(`category_ratings->>${filters.category}`, 'is', null);
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.rating) query = query.eq('rating', filters.rating);
      const { data, count, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 49);
      if (error) throw new Error('Could not load feedback.');
      return { entries: data || [], total: count || 0 };
    }
    const rows = mockStorage.eventFeedback.filter(row => row.edition_slug === edition && (!filters.before || row.created_at <= filters.before) && (!filters.category || (filters.category === 'all_categories' ? row.category === 'all_categories' : row.category_ratings?.[filters.category as keyof typeof row.category_ratings] != null || row.category === filters.category)) && (!filters.status || row.status === filters.status) && (!filters.rating || row.rating === filters.rating)).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    return { entries: rows.slice(offset, offset + 50).map(({ submission_id, payload_hash, ...row }) => row), total: rows.length };
  }

  async getEventFeedbackStats(edition: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('event_feedback_stats', { p_edition_slug: edition });
      if (error) throw new Error('Could not load feedback summary.');
      return data;
    }
    const rows = mockStorage.eventFeedback.filter(row => row.edition_slug === edition);
    const scores = rows.flatMap(row => allFeedbackRatingCategories.flatMap(category => {
      const value = row.category_ratings?.[category] ?? (row.category === category ? row.rating : undefined);
      return value == null ? [] : [{ category, rating: value }];
    }));
    return {
      total: rows.length,
      totalRatings: scores.length,
      average: scores.length ? scores.reduce((sum, score) => sum + score.rating, 0) / scores.length : null,
      ratings: Object.fromEntries([1, 2, 3, 4, 5].map(rating => [rating, scores.filter(score => score.rating === rating).length])),
      categoryAverages: Object.fromEntries(allFeedbackRatingCategories.map(category => {
        const categoryScores = scores.filter(score => score.category === category);
        return [category, { count: categoryScores.length, average: categoryScores.length ? categoryScores.reduce((sum, score) => sum + score.rating, 0) / categoryScores.length : null }];
      })),
    };
  }

  async reviewEventFeedback(edition: string, id: string, input: { status: EventFeedbackRecord['status']; internalNotes: string }) {
    this.assertCanExecute();
    const update = { status: input.status, internal_notes: input.internalNotes, updated_at: new Date().toISOString() };
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('event_feedback').update(update).eq('id', id).eq('edition_slug', edition).select('id,status,internal_notes,updated_at').maybeSingle();
      if (error) throw new Error('Could not update feedback.');
      return data;
    }
    const row = mockStorage.eventFeedback.find(row => row.id === id && row.edition_slug === edition);
    if (!row) return null;
    Object.assign(row, update);
    return { id: row.id, ...update };
  }

  async getFeedbackTeam(token: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) { const { data, error } = await this.client.from('teams').select('id, edition_slug, team_name, problem_statement_title, solution_medium').eq('feedback_token', token).maybeSingle(); if (error) throw new Error(error.message); return data; }
    return mockStorage.teams.find((item: any) => item.feedback_token === token) || null;
  }

  async recordProjectFeedback(params: { teamId: string; editionSlug: string; name?: string; email?: string; rating: number; feedback: string }) {
    this.assertCanExecute();
    if (this.isLive && this.client) { const { data, error } = await this.client.from('project_feedback').insert({ team_id: params.teamId, edition_slug: params.editionSlug, visitor_name: params.name || null, visitor_email: params.email || null, rating: params.rating, feedback: params.feedback }).select().single(); if (error) throw new Error(error.message); return data; }
    const entry = { id: `feedback_${Date.now()}`, team_id: params.teamId, edition_slug: params.editionSlug, visitor_name: params.name || null, visitor_email: params.email || null, rating: params.rating, feedback: params.feedback, created_at: new Date().toISOString() }; (mockStorage as any).projectFeedback ||= []; (mockStorage as any).projectFeedback.push(entry); return entry;
  }

  async markPaymentRefunded(orderId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('payments')
        .update({ status: 'refunded', updated_at: new Date().toISOString() })
        .eq('order_id', orderId);
      if (error) throw new Error(error.message);
      return;
    }
    const pay = mockStorage.payments.find((p) => (p as any).order_id === orderId) as any;
    if (pay) {
      pay.status = 'refunded';
    }
  }

  async markPaymentFailed(orderId: string): Promise<{
    processed: boolean;
    ignored: boolean;
    attemptStatus: string;
    paymentStatus: string;
    currentStatus: string;
    reason?: string;
  }> {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data: payment, error: fetchErr } = await this.client
        .from('payments')
        .select('status, team_id')
        .eq('order_id', orderId)
        .maybeSingle();

      if (fetchErr) throw new Error(`Database error looking up payment: ${fetchErr.message}`);
      if (!payment) throw new Error(`Payment order not found: ${orderId}`);

      // If already succeeded or refunded, do not downgrade: stale failure event is safely ignored
      if (payment.status === 'success' || payment.status === 'refunded') {
        return {
          processed: false,
          ignored: true,
          attemptStatus: 'failed',
          paymentStatus: payment.status,
          currentStatus: payment.status,
          reason: 'stale_failure_ignored',
        };
      }

      // In payment gateways, payment.failed indicates an individual failed attempt on an order.
      // We update the order status to 'processing' to record the active attempt while keeping
      // the order open for legitimate retries without prematurely triggering PostgreSQL terminal locking.
      const { error: updateErr } = await this.client
        .from('payments')
        .update({ status: 'processing', updated_at: new Date().toISOString() })
        .eq('order_id', orderId)
        .in('status', ['created', 'processing']);

      if (updateErr) throw new Error(`Failed to update payment status: ${updateErr.message}`);

      return {
        processed: true,
        ignored: false,
        attemptStatus: 'failed',
        paymentStatus: 'processing',
        currentStatus: 'processing',
      };
    }

    const pay = mockStorage.payments.find((p) => (p as any).order_id === orderId) as any;
    if (!pay) throw new Error(`Payment order not found: ${orderId}`);

    if (pay.status === 'success' || pay.status === 'refunded') {
      return {
        processed: false,
        ignored: true,
        attemptStatus: 'failed',
        paymentStatus: pay.status,
        currentStatus: pay.status,
        reason: 'stale_failure_ignored',
      };
    }

    pay.status = 'processing';
    return {
      processed: true,
      ignored: false,
      attemptStatus: 'failed',
      paymentStatus: 'processing',
      currentStatus: 'processing',
    };
  }

  async markPaymentCancelled(orderId: string) {
    return this.markPaymentFailed(orderId);
  }

  async listRegistrations(editionSlug = '2026', view: AdminRegistrationView = 'full') {
    this.assertCanExecute();
    if (this.isLive && this.client) return listAdminRegistrations(this.client, editionSlug, view);
    return mockStorage.teams
      .filter((team: any) => (team.edition_slug || '2026') === editionSlug)
      .slice()
      .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || String(b.id).localeCompare(String(a.id)))
      .map((t) => ({
        ...t,
        participants: mockStorage.participants.filter((p) => p.team_id === (t as any).id),
        payments: mockStorage.payments.filter((p) => p.team_id === (t as any).id),
        team_staff_assignments: mockStorage.staffAssignments
          .filter((assignment: any) => assignment.team_id === (t as any).id)
          .map((assignment: any) => ({
            ...assignment,
            staff: mockStorage.profiles.find((profile: any) => profile.id === assignment.staff_id) || null,
          })),
        evaluations: mockStorage.evaluations
          .filter((evaluation: any) => evaluation.team_id === (t as any).id)
          .map((evaluation: any) => ({
            ...evaluation,
            round: (mockStorage as any).juryRounds?.find((r: any) => r.id === evaluation.round_id) || { kind: 'legacy' },
            judge: mockStorage.profiles.find((profile: any) => profile.id === evaluation.judge_id) || null,
          })),
    }));
  }

  async upgradeRegistrationPlan(teamId: string, actorId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('upgrade_team_registration_plan', { p_team_id: teamId, p_actor_id: actorId });
      if (error) throw new Error(error.message);
      return data;
    }
    const team = (mockStorage.teams as any[]).find((row) => row.id === teamId);
    if (!team) throw new Error('Squad not found.');
    if (team.registration_plan !== 'team_pass') throw new Error('Only Team Pass registrations can be upgraded.');
    const paid = Number(team.amount_paid || 0);
    const balance = Math.max(0, 1199 - paid);
    const existing = (mockStorage.payments as any[]).find((row) => row.team_id === teamId && row.upgrade_for_plan === 'team_pass_meals' && ['created', 'processing'].includes(row.status));
    if (existing) return { teamId, teamName: team.team_name, plan: 'team_pass_meals', originalPrice: 1199, amountPaid: paid, balanceDue: Number(existing.amount), paymentOrderId: existing.order_id, alreadyPending: true };
    if (balance === 0) {
      team.registration_plan = 'team_pass_meals'; team.original_price = 1199; team.coupon_discount = 0;
      (mockStorage.teamChangeAudit as any[]).push({ id: crypto.randomUUID(), team_id: teamId, actor_id: actorId, action: 'registration_plan_upgraded', details: { from: 'team_pass', to: 'team_pass_meals', balancePaid: 0, originalPrice: Number(team.original_price || 499), amountPaid: paid, entitlementChange: true }, created_at: new Date().toISOString() });
      return { teamId, teamName: team.team_name, plan: 'team_pass_meals', originalPrice: 1199, amountPaid: paid, balanceDue: 0, paymentOrderId: null };
    }
    const orderId = `cash_upgrade_${crypto.randomUUID()}`;
    const payment = { id: crypto.randomUUID(), team_id: teamId, edition_slug: team.edition_slug || '2026', provider: 'cash_on_site', order_id: orderId, amount: balance, amount_subunits: balance * 100, currency: 'INR', status: 'created', receipt: `UPG-${teamId.slice(0, 8)}`, registration_plan: 'team_pass_meals', original_amount: balance, discount_amount: 0, upgrade_for_plan: 'team_pass_meals', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    (mockStorage.payments as any[]).push(payment);
    (mockStorage.teamChangeAudit as any[]).push({ id: crypto.randomUUID(), team_id: teamId, actor_id: actorId, action: 'registration_plan_upgrade_requested', details: { from: 'team_pass', to: 'team_pass_meals', balanceDue: balance, originalPrice: 1199, amountAlreadyPaid: paid, paymentOrderId: orderId }, created_at: new Date().toISOString() });
    return { teamId, teamName: team.team_name, plan: 'team_pass_meals', originalPrice: 1199, amountPaid: paid, balanceDue: balance, paymentOrderId: orderId };
  }

  /**
   * Current-edition opportunity export, authorized by purpose-specific current consent.
   */
  async exportSponsorTalentDirectory(editionSlug = '2026'): Promise<string> {
    this.assertCanExecute();
    let participants: any[], profiles: any[], events: ConsentEvent[];
    if (this.client) {
      const results = await Promise.all([
        this.client.from('participants').select('id,name,email,phone,college,degree,graduation_year,edition_slug,confirmation_status,age_category,is_captain').eq('edition_slug', editionSlug),
        this.client.from('current_consent').select('subject_email,edition_slug,purpose,granted,notice_version,method,created_at').eq('edition_slug', editionSlug),
      ]);
      if (results.some(r => r.error)) throw new Error('Unable to build consent-filtered export');
      participants = results[0].data || [];
      events = (results[1].data || []) as ConsentEvent[];
      const emails = participants.map(p => p.email);
      if (emails.length) {
        const { data, error } = await this.client.from('profiles').select('email,linkedin_url,github_url,future_plan,abroad_target_countries,abroad_target_intake,abroad_target_degree,resume_url').in('email', emails);
        if (error) throw new Error('Unable to read export profiles');
        profiles = data || [];
      } else profiles = [];
    } else {
      participants = mockStorage.participants.filter(p => p.edition_slug === editionSlug);
      profiles = mockStorage.profiles;
      events = mockStorage.consentEvents;
    }
    const rows = [['Candidate Name', 'Candidate Email', 'Phone Number', 'College / Institution', 'Degree', 'Graduation Year', 'LinkedIn Profile', 'GitHub Profile', 'Resume URL', 'Future Plan', 'Abroad Target Countries', 'Abroad Target Intake', 'Abroad Target Degree', 'Consent Status']];
    for (const p of participants) {
      if (p.age_category === 'minor' || p.confirmation_status !== 'confirmed') continue;
      const current = currentConsent(events, p.email, editionSlug);
      // Captains make the adult declaration in their registration modal. Member
      // links deliberately do not create that event; their confirmed, non-minor
      // event-processing and purpose-specific grants remain the export gate.
      if (!hasConsent(current, 'event_processing') || (p.is_captain && !hasConsent(current, 'age_18_declaration'))) continue;
      const career = hasConsent(current, 'career_opportunities'), study = hasConsent(current, 'study_abroad_partners');
      if (!career && !study) continue;
      const profile = profiles.find(pr => pr.email.toLowerCase() === p.email.toLowerCase()) || {};
      rows.push([p.name, p.email, p.phone, p.college, p.degree, p.graduation_year, profile.linkedin_url, profile.github_url, profile.resume_url, study ? profile.future_plan : '', study ? (profile.abroad_target_countries || []).join('; ') : '', study ? profile.abroad_target_intake : '', study ? profile.abroad_target_degree : '', [career && 'career_opportunities', study && 'study_abroad_partners'].filter(Boolean).join('; ')]);
    }
    return rows.map(row => row.map(csvCell).join(',')).join('\n');
  }

  async updateConfig(editionSlug: string, updates: Record<string, unknown>) {
    this.assertCanExecute();

    const CANONICAL_STATUSES = [
      'DRAFT',
      'REGISTRATION_OPEN',
      'REGISTRATION_CLOSED',
      'DEVELOPMENT',
      'EVALUATION',
      'FLOOR_EVALUATION',
      'FINAL_JURY',
      'RESULTS_PUBLISHED',
      'ARCHIVED',
    ];
    if (updates.status && !CANONICAL_STATUSES.includes(updates.status as string)) {
      throw new Error(`Invalid event status '${updates.status}'. Must be one of canonical phases: ${CANONICAL_STATUSES.join(', ')}`);
    }

    if (updates.feedback_released === true) {
      const currentConfig = await this.getEventConfig(editionSlug);
      const targetStatus = (updates.status as string) || currentConfig.status;
      if (!['RESULTS_PUBLISHED', 'ARCHIVED'].includes(targetStatus)) {
        throw new Error(`Judge feedback cannot be released before official results are published. Current status: ${targetStatus}`);
      }
    }

    if (this.isLive && this.client) {
      const payload = { ...updates, updated_at: new Date().toISOString() };
      let { data, error } = await this.client
        .from('event_config')
        .update(payload)
        .eq('edition_slug', editionSlug)
        .select()
        .single();

      // Graceful fallback if PostgREST schema cache is missing newly added optional columns
      if (error && (error.code === 'PGRST204' || error.message.includes('schema cache'))) {
        console.warn('[DatabaseService] Missing column in event_config schema cache, attempting sanitized update:', error.message);
        const { data: sampleRow } = await this.client.from('event_config').select('*').limit(1).single();
        if (sampleRow) {
          const knownCols = new Set(Object.keys(sampleRow));
          const sanitizedPayload: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(payload)) {
            if (knownCols.has(k)) {
              sanitizedPayload[k] = v;
            } else {
              console.warn(`[DatabaseService] Skipping unmapped event_config column: '${k}'`);
            }
          }
          const retry = await this.client
            .from('event_config')
            .update(sanitizedPayload)
            .eq('edition_slug', editionSlug)
            .select()
            .single();

          if (!retry.error && retry.data) {
            return retry.data;
          }
          error = retry.error || error;
        }
      }

      if (error) throw new Error(`Database error updating event config: ${error.message}`);
      return data;
    }
    Object.assign(mockStorage.config, updates);
    return mockStorage.config;
  }

  // ============================================================================
  // Multi-Role & Auth Methods
  // ============================================================================

  async signUpUser(params: {
    email: string;
    password: string;
    fullName: string;
    role?: string;
    phone?: string;
    organization?: string;
    spotRegistrationAuthorized?: boolean;
    autoConfirm?: boolean;
    shareWithSponsors?: boolean;
    linkedinUrl?: string;
    githubUrl?: string;
  }) {
    this.assertCanExecute();
    const cleanEmail = params.email.toLowerCase().trim();
    const defaultRole = params.role || 'participant';

    if (this.isLive && this.client) {
      let authUser: any = null;
      let session: any = null;

      if (params.autoConfirm) {
        // Staff provisioning or on-site spot registration: bypass confirmation
        const { data, error } = await this.client.auth.admin.createUser({
          email: cleanEmail,
          password: params.password,
          email_confirm: true,
          user_metadata: {
            full_name: params.fullName,
            role: defaultRole,
            phone: params.phone,
            organization: params.organization,
            share_with_sponsors: false,
            linkedin_url: params.linkedinUrl || null,
            github_url: params.githubUrl || null,
          },
        });

        if (error) {
          if (error.message.includes('already registered') || error.message.includes('already exists')) {
            throw new Error('User already registered with this email address.');
          }
          throw new Error(error.message);
        }
        authUser = data.user;
      } else {
        // Public registration: check for duplicate profile first
        const { data: existingProfile } = await this.client
          .from('profiles')
          .select('id')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (existingProfile) {
          throw new Error('User already registered with this email address.');
        }

        // Use public auth signUp so Supabase triggers the branded confirmation email!
        const authClient = createClient(this.supabaseUrl, this.supabaseAnonKey || this.serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const redirectTo = `${this.publicSiteUrl}/login#confirmation`;
        const { data, error } = await authClient.auth.signUp({
          email: cleanEmail,
          password: params.password,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              full_name: params.fullName,
              role: defaultRole,
              phone: params.phone,
              organization: params.organization,
              share_with_sponsors: false,
              linkedin_url: params.linkedinUrl || null,
              github_url: params.githubUrl || null,
            },
          },
        });

        if (error) {
          if (error.message.includes('already registered') || error.message.includes('already exists')) {
            throw new Error('User already registered with this email address.');
          }
          throw new Error(error.message);
        }

        if (data.user?.identities && data.user.identities.length === 0) {
          throw new Error('User already registered with this email address.');
        }

        authUser = data.user;
        session = data.session;
      }

      if (!authUser) throw new Error('User creation failed');

      // 2. Ensure profile exists in public.profiles (service role bypasses RLS)
      const { error: profileErr } = await this.client
        .from('profiles')
        .upsert({
          id: authUser.id,
          email: cleanEmail,
          full_name: params.fullName,
          role: defaultRole,
          phone: params.phone || null,
          organization: params.organization || null,
          spot_registration_authorized: Boolean(params.spotRegistrationAuthorized),
          share_with_sponsors: false,
          linkedin_url: params.linkedinUrl || null,
          github_url: params.githubUrl || null,
          updated_at: new Date().toISOString(),
        });

      if (profileErr) console.warn('[SupabaseService] Profile upsert warning:', profileErr.message);

      // 3. Automatically link captain profile to teams matching email
      await this.client
        .from('teams')
        .update({ captain_user_id: authUser.id })
        .eq('captain_email', cleanEmail)
        .is('captain_user_id', null);

      return {
        user: {
          id: authUser.id,
          email: cleanEmail,
          fullName: params.fullName,
          role: defaultRole,
        },
        session: session,
        emailConfirmationRequired: !authUser.email_confirmed_at && !session,
      };
    }

    // Mock storage implementation
    const existing = mockStorage.users.find((u: any) => u.email === cleanEmail);
    if (existing) {
      throw new Error('User already registered with this email address.');
    }

    const mockId = 'usr_' + Math.random().toString(36).substring(2, 12);
    const mockUser = {
      id: mockId,
      email: cleanEmail,
      password: params.password,
      fullName: params.fullName,
      role: defaultRole,
      banned: false,
      phone: params.phone || null,
      organization: params.organization || null,
      spot_registration_authorized: Boolean(params.spotRegistrationAuthorized),
      created_at: new Date().toISOString(),
    };
    mockStorage.users.push(mockUser);
    mockStorage.profiles.push({
      id: mockId,
      email: cleanEmail,
      full_name: params.fullName,
      role: defaultRole,
      phone: params.phone || null,
      organization: params.organization || null,
      spot_registration_authorized: Boolean(params.spotRegistrationAuthorized),
      share_with_sponsors: false,
      linkedin_url: params.linkedinUrl || null,
      github_url: params.githubUrl || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    // Auto-link captain in mock
    mockStorage.teams.forEach((t: any) => {
      if (t.captain_email === cleanEmail && !t.captain_user_id) {
        t.captain_user_id = mockId;
      }
    });

    return {
      user: {
        id: mockId,
        email: cleanEmail,
        fullName: params.fullName,
        role: defaultRole,
      },
      session: {
        access_token: `mock-jwt-${mockId}`,
        token_type: 'bearer',
        expires_in: 3600,
      },
    };
  }

  async signInUser(params: { email: string; password: string }) {
    this.assertCanExecute();
    const cleanEmail = params.email.toLowerCase().trim();

    if (this.isLive && this.client) {
      // Use an isolated auth client to authenticate credentials so the main client retains pure service_role privileges
      const authClient = createClient(this.supabaseUrl, this.supabaseAnonKey || this.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await authClient.auth.signInWithPassword({
        email: cleanEmail,
        password: params.password,
      });

      if (error) throw new Error(error.message);
      if (!data.user || !data.session) throw new Error('Authentication failed');

      // Authentication and an application profile are separate concerns. Older
      // accounts (or accounts created while a migration was unavailable) can
      // have a valid Supabase session without a matching public profile. Do
      // not turn that successful authentication into a misleading 401.
      const profile = await this.getOrRestoreProfile(data.user);
      let userRole = profile?.role || 'participant';
      if (userRole === 'participant') {
        const amb = await this.getAmbassadorForAuthUser(data.user.id);
        if (amb && amb.status === 'approved') {
          userRole = 'ambassador';
        }
      }

      return {
        user: {
          id: data.user.id,
          email: data.user.email,
          fullName: profile?.full_name || data.user.user_metadata?.full_name || 'Builder',
          // Roles only come from the server-managed profile. user_metadata is
          // editable by the account owner and must never grant a staff role.
          role: userRole,
        },
        session: data.session,
      };
    }

    // Mock storage implementation
    const user = mockStorage.users.find(
      (u: any) => u.email === cleanEmail && u.password === params.password && !u.banned
    ) as any;

    if (!user) {
      throw new Error('Invalid email or password.');
    }

    const profile = mockStorage.profiles.find((p: any) => p.id === user.id) as any;
    let mockRole = profile?.role || user.role || 'participant';
    if (mockRole === 'participant') {
      const amb = mockStorage.ambassadors.find((a: any) => (a.auth_user_id === user.id || a.email?.toLowerCase() === cleanEmail) && a.status === 'approved');
      if (amb) {
        mockRole = 'ambassador';
      }
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: profile?.full_name || user.fullName,
        role: mockRole,
      },
      session: {
        access_token: `mock-jwt-${user.id}`,
        token_type: 'bearer',
        expires_in: 3600,
      },
    };
  }

  async resendConfirmationEmail(email: string, redirectTo?: string) {
    this.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    const targetRedirect = redirectTo || `${this.publicSiteUrl}/login#confirmation`;

    if (this.isLive && this.client) {
      const authClient = createClient(this.supabaseUrl, this.supabaseAnonKey || this.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await authClient.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: targetRedirect,
        },
      });
      if (error) {
        console.warn('[SupabaseService] resend confirmation error:', error.message);
        throw new Error(error.message);
      }
      return { success: true };
    }

    return { success: true };
  }

  async requestPasswordReset(email: string, redirectTo?: string) {
    this.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    const targetRedirect = redirectTo || 'https://vayuthon.genmitra.com/login#recovery';

    if (this.isLive && this.client) {
      const { error } = await this.client.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: targetRedirect,
      });
      if (error) {
        console.warn('[SupabaseService] resetPasswordForEmail warning:', error.message);
      }
      return { success: true };
    }

    // Mock storage
    const user = mockStorage.users.find((u: any) => u.email === cleanEmail);
    return { success: true, simulated: Boolean(user) };
  }

  async updateUserPassword(userId: string, newPassword: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.auth.admin.updateUserById(userId, {
        password: newPassword,
      });
      if (error) throw new Error(error.message);
      return { success: true, user: data.user };
    }

    // Mock storage
    const user = mockStorage.users.find((u: any) => u.id === userId);
    if (!user) throw new Error('User not found');
    user.password = newPassword;
    return { success: true };
  }

  async getUserByToken(token: string) {
    this.assertCanExecute();
    if (!token) return null;

    // 1. Mock token parser (for local/dev session tokens)
    if (!this.isLive && this.allowMock && token.startsWith('mock-jwt-')) {
      const userId = token.replace('mock-jwt-', '');
      const authUser = mockStorage.users.find((item: any) => item.id === userId) as any;
      if (authUser?.banned) return null;
      let profile = (mockStorage.profiles as any[])?.find((p: any) => p.id === userId);
      if (!profile && this.isLive && this.client) {
        try {
          profile = await this.getProfile(userId);
        } catch { }
      }
      if (profile) {
        let userRole = profile.role || 'participant';
        if (userRole === 'participant') {
          const amb = mockStorage.ambassadors.find((a: any) => (a.auth_user_id === userId || a.email?.toLowerCase() === profile.email?.toLowerCase()) && a.status === 'approved');
          if (amb) userRole = 'ambassador';
        }
        return {
          id: profile.id,
          email: profile.email,
          fullName: profile.full_name || profile.fullName || 'Builder',
          role: userRole,
        };
      }
    }

    // 2. Supabase Auth live JWT parser
    if (this.isLive && this.client) {
      const { data: { user }, error } = await this.client.auth.getUser(token);
      if (error && (!error.status || error.status === 429 || error.status >= 500)) throw error;
      if (!error && user) {
        const profile = await this.getOrRestoreProfile(user);
        let userRole = profile?.role || 'participant';
        if (userRole === 'participant') {
          const amb = await this.getAmbassadorForAuthUser(user.id);
          if (amb && amb.status === 'approved') userRole = 'ambassador';
        }
        return {
          id: user.id,
          email: user.email || '',
          fullName: profile?.full_name || user.user_metadata?.full_name || 'Builder',
          role: userRole,
        };
      }
    }

    return null;
  }

  /**
   * Returns a server-managed profile for an authenticated Supabase user.
   * A missing profile must not invalidate an otherwise valid session: it is
   * repaired when possible and otherwise receives the least-privileged role.
   */
  private async getOrRestoreProfile(user: any) {
    if (!this.client || !user?.id) return null;

    try {
      const profile = await this.getProfile(user.id);
      if (profile) return profile;
    } catch (error: any) {
      console.error('[SupabaseService] Profile lookup after authentication failed:', error?.message || error);
    }

    const email = typeof user.email === 'string' ? user.email.toLowerCase().trim() : '';
    if (!email) return null;

    const fullName = typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : email.split('@')[0] || 'Builder';

    // Check if this user is an approved ambassador before creating profile
    let initialRole: 'participant' | 'ambassador' = 'participant';
    try {
      const { data: ambassador } = await this.client
        .from('ambassadors')
        .select('id, status')
        .ilike('email', email)
        .eq('status', 'approved')
        .maybeSingle();
      if (ambassador) {
        initialRole = 'ambassador';
      }
    } catch (ambassadorError) {
      console.error('[SupabaseService] Ambassador check during profile restoration failed:', ambassadorError);
      // Continue with default role if ambassador check fails
    }

    const { data, error } = await this.client
      .from('profiles')
      .upsert(
        {
          id: user.id,
          email,
          full_name: fullName,
          // Never copy a role from user_metadata: it is user-editable.
          // Check ambassador status first to avoid creating participant profile for approved ambassadors
          role: initialRole,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id', ignoreDuplicates: true }
      )
      .select('*')
      .maybeSingle();

    if (error) {
      console.error('[SupabaseService] Profile restoration after authentication failed:', error.message);
      return null;
    }

    return data;
  }

  async getProfile(userId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw new Error(`Database error fetching profile: ${error.message}`);
      return data;
    }
    return mockStorage.profiles.find((p: any) => p.id === userId) || null;
  }

  async getParticipantForUser(userId: string, email?: string) {
    this.assertCanExecute();
    const cleanEmail = (email || '').toLowerCase().trim();
    if (this.isLive && this.client) {
      let query = this.client.from('participants').select('*');
      if (userId && cleanEmail) {
        query = query.or(`user_id.eq.${userId},email.eq.${cleanEmail}`);
      } else if (userId) {
        query = query.eq('user_id', userId);
      } else if (cleanEmail) {
        query = query.eq('email', cleanEmail);
      } else {
        return null;
      }
      const { data } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
      return data;
    }
    return mockStorage.participants.find((p: any) =>
      (userId && p.user_id === userId) || (cleanEmail && p.email?.toLowerCase().trim() === cleanEmail)
    ) || null;
  }

  async getProfileByEmail(email: string) {
    this.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('profiles').select('*').eq('email', cleanEmail).maybeSingle();
      if (error) throw new Error(`Database error fetching profile: ${error.message}`);
      return data;
    }
    return mockStorage.profiles.find((p: any) => p.email?.toLowerCase() === cleanEmail) || null;
  }

  async updateProfile(userId: string, updates: Record<string, unknown>, userEmail?: string) {
    this.assertCanExecute();
    const participantFields: Record<string, unknown> = {};
    if ('full_name' in updates) participantFields.name = updates.full_name;
    if ('phone' in updates) participantFields.phone = updates.phone;
    if ('participant_status' in updates) participantFields.participant_status = updates.participant_status;
    if ('college' in updates) participantFields.college = updates.college;
    if ('college_id' in updates) participantFields.college_id = updates.college_id;
    if ('degree' in updates) participantFields.degree = updates.degree;
    if ('graduation_year' in updates) participantFields.graduation_year = updates.graduation_year;
    if ('organization' in updates) participantFields.organization = updates.organization;
    if ('job_role' in updates) participantFields.job_role = updates.job_role;
    if ('future_plan' in updates) participantFields.future_plan = updates.future_plan;
    if ('abroad_target_countries' in updates) participantFields.abroad_target_countries = updates.abroad_target_countries;
    if ('abroad_target_intake' in updates) participantFields.abroad_target_intake = updates.abroad_target_intake;
    if ('abroad_target_degree' in updates) participantFields.abroad_target_degree = updates.abroad_target_degree;
    if ('resume_url' in updates) participantFields.resume_url = updates.resume_url;

    if (this.isLive && this.client) {
      let data: any = null;
      let error: any = null;
      const res = await this.client
        .from('profiles')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select()
        .maybeSingle();

      if (res.error && res.error.code === '42703') {
        const safeProfileUpdates = { ...updates };
        delete safeProfileUpdates.participant_status;
        delete safeProfileUpdates.college;
        delete safeProfileUpdates.college_id;
        delete safeProfileUpdates.degree;
        delete safeProfileUpdates.graduation_year;
        delete safeProfileUpdates.job_role;
        const fallbackRes = await this.client
          .from('profiles')
          .update({ ...safeProfileUpdates, updated_at: new Date().toISOString() })
          .eq('id', userId)
          .select()
          .maybeSingle();
        data = fallbackRes.data;
        error = fallbackRes.error;
      } else {
        data = res.data;
        error = res.error;
      }

      if (error) throw new Error(`Database error updating profile: ${error.message}`);

      const email = userEmail || data?.email;
      if (email && Object.keys(participantFields).length > 0) {
        await this.syncProfileToParticipant(email, participantFields).catch((err) =>
          console.warn('[SupabaseService] Participant sync error:', err.message)
        );
      }

      return data;
    }
    const profile = mockStorage.profiles.find((p: any) => p.id === userId) as any;
    if (profile) {
      Object.assign(profile, updates, { updated_at: new Date().toISOString() });
    }
    const email = userEmail || profile?.email;
    if (email && Object.keys(participantFields).length > 0) {
      await this.syncProfileToParticipant(email, participantFields);
    }
    return profile;
  }

  async syncProfileToParticipant(email: string, updates: Record<string, unknown>) {
    this.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    if (!cleanEmail) return;

    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('participants')
        .update(updates)
        .eq('email', cleanEmail);
      if (error) console.warn('[SupabaseService] Error syncing profile to participants:', error.message);
      return;
    }

    for (const p of mockStorage.participants) {
      if ((p as any).email?.toLowerCase().trim() === cleanEmail) {
        Object.assign(p, updates);
      }
    }
  }

  async syncParticipantToProfile(participant: {
    user_id?: string | null;
    email?: string | null;
    participant_status?: string | null;
    college?: string | null;
    college_id?: string | null;
    degree?: string | null;
    graduation_year?: number | null;
    organization?: string | null;
    job_role?: string | null;
  }) {
    this.assertCanExecute();
    const cleanEmail = String(participant.email || '').toLowerCase().trim();
    const userId = participant.user_id || null;
    if (!cleanEmail && !userId) return;

    const status = String(participant.participant_status || 'student');
    const academic = isInstitutionParticipant(status);
    const college = academic ? String(participant.college || '').trim() : '';
    const organization = academic
      ? String(participant.college || participant.organization || '').trim()
      : String(participant.organization || '').trim();
    const profilePatch: Record<string, unknown> = {
      participant_status: status,
      college,
      college_id: academic ? (participant.college_id || null) : null,
      degree: academic ? String(participant.degree || '').trim() : '',
      graduation_year: academic && participant.graduation_year != null ? Number(participant.graduation_year) : null,
      organization,
      job_role: academic ? '' : String(participant.job_role || '').trim(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const targetFilter = userId ? this.client.from('profiles').update(profilePatch).eq('id', userId) : this.client.from('profiles').update(profilePatch).eq('email', cleanEmail);
      const { error } = await targetFilter;
      if (error && error.code === '42703') {
        const fallbackPatch = { organization, updated_at: profilePatch.updated_at };
        await (userId
          ? this.client.from('profiles').update(fallbackPatch).eq('id', userId)
          : this.client.from('profiles').update(fallbackPatch).eq('email', cleanEmail));
      } else if (error) {
        console.warn('[SupabaseService] Error syncing participant to profile:', error.message);
      }
      return;
    }

    const profile = mockStorage.profiles.find(
      (item: any) => (userId && item.id === userId) || (cleanEmail && String(item.email || '').toLowerCase().trim() === cleanEmail)
    ) as any;
    if (profile) {
      Object.assign(profile, profilePatch);
    }
  }

  async getTeamForUser(
    userId: string,
    email: string,
    select = '*, participants(*), payments(*), submissions(*), documentationSubmission:project_documentation_submissions(*)'
  ) {
    this.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();

    if (this.isLive && this.client) {
      // Look up team by captain_user_id or captain_email
      const { data, error } = await this.client
        .from('teams')
        .select(select)
        .or(`captain_user_id.eq.${userId},captain_email.eq.${cleanEmail}`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw new Error(`Database error fetching team: ${error.message}`);
      if (data) return data;

      // Also check if user is a member in participants table
      const { data: partData, error: partError } = await this.client
        .from('participants')
        .select('team_id')
        .or(`user_id.eq.${userId},email.eq.${cleanEmail}`)
        .limit(1)
        .maybeSingle();

      if (partData && partData.team_id) {
        const { data: teamData, error: teamError } = await this.client
          .from('teams')
          .select(select)
          .eq('id', partData.team_id)
          .maybeSingle();

        if (teamError) throw new Error(`Database error fetching team for member: ${teamError.message}`);
        return teamData;
      }

      return null;
    }

    let team = mockStorage.teams.find(
      (t: any) => t.captain_user_id === userId || t.captain_email === cleanEmail
    ) as any;

    if (!team) {
      const part = mockStorage.participants.find(
        (p: any) => p.user_id === userId || p.email === cleanEmail
      ) as any;
      if (part) {
        team = mockStorage.teams.find((t: any) => t.id === part.team_id);
      }
    }

    if (!team) return null;

    return {
      ...team,
      participants: mockStorage.participants.filter((p: any) => p.team_id === team.id),
      payments: mockStorage.payments.filter((p: any) => p.team_id === team.id),
      submissions: mockStorage.submissions.filter((s: any) => s.team_id === team.id),
      documentationSubmission: ((mockStorage as any).projectDocumentationSubmissions || []).filter((s: any) => s.team_id === team.id),
    };
  }

  async updateParticipant(participantId: string, updates: Record<string, unknown>) {
    this.assertCanExecute();
    let existing: any;
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('participants').select('*').eq('id', participantId).single();
      if (error) throw new Error('Unable to load participant');
      existing = data;
    } else existing = mockStorage.participants.find((p: any) => p.id === participantId);
    if (!existing) throw new Error('Participant not found.');
    const affiliation = {
      participantStatus: existing.participant_status || 'student', college: existing.college,
      collegeId: existing.college_id, degree: existing.degree, graduationYear: existing.graduation_year,
      organization: existing.organization, jobRole: existing.job_role, ...updates
    };
    const invalid = affiliationError(affiliation);
    if (invalid) throw new Error(invalid);
    const normalized = normalizeAffiliation(affiliation);
    let resolvedCollegeId = normalized.collegeId || null;
    let resolvedCollegeName = normalized.college;
    if (resolvedCollegeName && (!resolvedCollegeId || resolvedCollegeId === 'null' || resolvedCollegeId === 'undefined')) {
      const resolved = await this.resolveOrCreateCollege({ collegeName: resolvedCollegeName });
      if (resolved) {
        resolvedCollegeId = resolved.collegeId;
        if (!resolvedCollegeName) resolvedCollegeName = resolved.collegeName;
      }
    }
    const cleanUpdates: Record<string, unknown> = {
      participant_status: normalized.participantStatus,
      college: resolvedCollegeName, college_id: resolvedCollegeId, degree: normalized.degree,
      graduation_year: normalized.graduationYear, organization: normalized.organization, job_role: normalized.jobRole
    };
    if (updates.name !== undefined) cleanUpdates.name = String(updates.name).trim();
    if (updates.phone !== undefined) cleanUpdates.phone = String(updates.phone).trim();

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('participants')
        .update(cleanUpdates)
        .eq('id', participantId)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`Database error updating participant: ${error.message}`);
      if (data) await this.syncParticipantToProfile(data);
      return data;
    }

    const idx = mockStorage.participants.findIndex((p: any) => p.id === participantId);
    if (idx === -1) throw new Error('Participant not found.');
    mockStorage.participants[idx] = {
      ...existing,
      ...cleanUpdates,
    };
    await this.syncParticipantToProfile(mockStorage.participants[idx] as any);
    return mockStorage.participants[idx];
  }

  async addParticipantToSquad(teamId: string, editionSlug: string, participantData: Record<string, unknown>) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    const maxTeamSize = config.max_team_size || 5;

    const email = String(participantData.email || '').toLowerCase().trim();
    if (!email) throw new Error('Participant email is required.');

    if (this.isLive && this.client) {
      // 1. Check current participant count
      const { count, error: countErr } = await this.client
        .from('participants')
        .select('id', { count: 'exact', head: true })
        .eq('team_id', teamId);
      if (countErr) throw new Error(`Database error checking team roster: ${countErr.message}`);
      if ((count || 0) >= maxTeamSize) {
        throw new Error(`Squad has already reached maximum roster limit of ${maxTeamSize} members.`);
      }

      // 2. Check if email already registered
      const { data: dup, error: dupErr } = await this.client
        .from('participants')
        .select('id')
        .eq('email', email)
        .maybeSingle();
      if (dupErr) throw new Error(`Database error checking duplicate email: ${dupErr.message}`);
      if (dup) {
        throw new Error(`Participant with email '${email}' is already registered in a squad.`);
      }

      let resolvedCollegeId = participantData.collegeId ? String(participantData.collegeId) : null;
      let resolvedCollegeName = String(participantData.college || '').trim();
      if (resolvedCollegeName && (!resolvedCollegeId || resolvedCollegeId === 'null' || resolvedCollegeId === 'undefined')) {
        const resolved = await this.resolveOrCreateCollege({ collegeName: resolvedCollegeName });
        if (resolved) {
          resolvedCollegeId = resolved.collegeId;
          if (!resolvedCollegeName) resolvedCollegeName = resolved.collegeName;
        }
      }

      const newRecord = {
        team_id: teamId,
        edition_slug: editionSlug,
        name: String(participantData.name || '').trim(),
        email,
        phone: String(participantData.phone || '').trim(),
        participant_status: String(participantData.participantStatus || 'student'),
        organization: String(participantData.organization || ''),
        job_role: String(participantData.jobRole || ''),
        college_id: resolvedCollegeId,
        college: resolvedCollegeName,
        degree: String(participantData.degree || '').trim(),
        graduation_year: participantData.graduationYear == null ? null : Number(participantData.graduationYear),
        is_captain: false,
        checkin_token: crypto.randomUUID(),
      };

      const { data: inserted, error: insertErr } = await this.client
        .from('participants')
        .insert(newRecord)
        .select('*')
        .single();
      if (insertErr) throw new Error(`Database error adding participant: ${insertErr.message}`);

      // Account roles must not grant squad captain authority. If a person who
      // previously registered as a captain joins this squad as a member, make
      // their builder role reflect this invitation. Staff roles are untouched.
      const { error: roleError } = await this.client
        .from('profiles')
        .update({ role: 'participant', updated_at: new Date().toISOString() })
        .eq('email', email)
        .eq('role', 'captain');
      if (roleError) throw new Error(`Database error assigning participant role: ${roleError.message}`);
      await this.syncParticipantToProfile(inserted);
      return inserted;
    }

    const currentSquadCount = mockStorage.participants.filter((p: any) => p.team_id === teamId).length;
    if (currentSquadCount >= maxTeamSize) {
      throw new Error(`Squad has already reached maximum roster limit of ${maxTeamSize} members.`);
    }

    const duplicate = mockStorage.participants.find((p: any) => p.email === email);
    if (duplicate) {
      throw new Error(`Participant with email '${email}' is already registered in a squad.`);
    }

    let resolvedMockCollegeId = participantData.collegeId ? String(participantData.collegeId) : null;
    let resolvedMockCollegeName = String(participantData.college || '').trim();
    if (resolvedMockCollegeName && (!resolvedMockCollegeId || resolvedMockCollegeId === 'null' || resolvedMockCollegeId === 'undefined')) {
      const resolved = await this.resolveOrCreateCollege({ collegeName: resolvedMockCollegeName });
      if (resolved) {
        resolvedMockCollegeId = resolved.collegeId;
        if (!resolvedMockCollegeName) resolvedMockCollegeName = resolved.collegeName;
      }
    }

    const newParticipant = {
      id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      team_id: teamId,
      edition_slug: editionSlug,
      name: String(participantData.name || '').trim(),
      email,
      phone: String(participantData.phone || '').trim(),
      participant_status: String(participantData.participantStatus || 'student'),
      organization: String(participantData.organization || ''),
      job_role: String(participantData.jobRole || ''),
      college_id: resolvedMockCollegeId,
      college: resolvedMockCollegeName,
      degree: String(participantData.degree || '').trim(),
      graduation_year: participantData.graduationYear == null ? null : Number(participantData.graduationYear),
      is_captain: false,
      confirmation_status: 'pending',
      confirmation_attempts: 0,
      same_device_as_captain: false,
      checkin_token: crypto.randomUUID(),
    };
    mockStorage.participants.push(newParticipant);
    const profile = mockStorage.profiles.find((item: any) => item.email?.toLowerCase() === email) as any;
    if (profile?.role === 'captain') {
      profile.role = 'participant';
      profile.updated_at = new Date().toISOString();
      const user = mockStorage.users.find((item: any) => item.id === profile.id) as any;
      if (user) user.role = 'participant';
    }
    await this.syncParticipantToProfile(newParticipant);
    return newParticipant;
  }

  async submitProject(teamId: string, editionSlug: string, input: any) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    if (['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Deliverable submissions are closed for edition ${editionSlug} because results have already been published.`);
    }
    const startsAt = Date.parse(config.submission_open_at || '');
    const endsAt = Date.parse(config.submission_deadline || '');
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || startsAt >= endsAt) {
      throw new Error('Deliverable submission has not opened yet. An admin must schedule a start and end time.');
    }
    const now = Date.now();
    if (now < startsAt) throw new Error('The project submission window has not opened yet.');
    if (now >= endsAt) {
      throw new Error('The project submission deadline has passed. Contact an event administrator if you need help.');
    }
    const submissionData = {
      team_id: teamId,
      edition_slug: editionSlug,
      title: input.title,
      summary: input.summary,
      github_url: input.githubUrl || '',
      demo_video_url: input.demoVideoUrl || null,
      live_demo_url: input.liveDemoUrl || null,
      source_archive_url: input.sourceArchiveUrl || null,
      evidence_url: input.evidenceUrl || null,
      results_summary: input.resultsSummary || null,
      pitch_deck_url: input.pitchDeckUrl || null,
      tech_stack: input.techStack || [],
      hardware_bom: input.hardwareBom || [],
      status: 'submitted',
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('submissions')
        .upsert(submissionData, { onConflict: 'team_id' })
        .select()
        .single();
      if (error) throw new Error(`Database error submitting project: ${error.message}`);
      return data;
    }

    const existingIdx = mockStorage.submissions.findIndex((s: any) => s.team_id === teamId);
    if (existingIdx >= 0) {
      mockStorage.submissions[existingIdx] = {
        ...mockStorage.submissions[existingIdx],
        ...submissionData,
      };
      return mockStorage.submissions[existingIdx];
    } else {
      const newSub = {
        id: 'sub_' + Math.random().toString(36).substring(2, 10),
        ...submissionData,
        submitted_at: new Date().toISOString(),
      };
      mockStorage.submissions.push(newSub);
      return newSub;
    }
  }

  async submitProjectDocumentation(teamId: string, editionSlug: string, documentationUrl: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    if (['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error('The documentation submission window is closed because event results have been published.');
    }
    const startAt = config.documentation_submission_open_at;
    const deadline = config.documentation_submission_deadline;
    if (!startAt || !deadline) throw new Error('The documentation submission window has not been scheduled by an admin yet.');
    const now = Date.now();
    if (now < new Date(startAt).getTime()) throw new Error('The documentation submission window has not opened yet.');
    if (now >= new Date(deadline).getTime()) throw new Error('The documentation submission deadline has passed.');
    const record = {
      team_id: teamId,
      edition_slug: editionSlug,
      documentation_url: documentationUrl,
      status: 'submitted',
      updated_at: new Date().toISOString(),
    };
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('project_documentation_submissions')
        .upsert(record, { onConflict: 'team_id' })
        .select('id, team_id, edition_slug, documentation_url, status, submitted_at, updated_at')
        .single();
      if (error) throw new Error(`Unable to save project documentation link: ${error.message}`);
      return data;
    }
    const rows = ((mockStorage as any).projectDocumentationSubmissions ||= []) as any[];
    const existing = rows.find((row) => row.team_id === teamId);
    if (existing) {
      Object.assign(existing, record);
      return existing;
    }
    const inserted = { id: `doc_${crypto.randomUUID()}`, ...record, submitted_at: new Date().toISOString() };
    rows.push(inserted);
    return inserted;
  }

  async getSubmission(teamId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('submissions')
        .select('*')
        .eq('team_id', teamId)
        .maybeSingle();
      if (error) throw new Error(`Database error getting submission: ${error.message}`);
      return data;
    }
    return mockStorage.submissions.find((s: any) => s.team_id === teamId) || null;
  }

  async listAdminSubmissions(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('teams').select(`
        id, team_name, problem_statement_title, solution_medium, status, table_number,
        captain_name, captain_email,
        participants(name, email, is_captain),
        submissions(id, title, summary, github_url, demo_video_url, live_demo_url, source_archive_url, evidence_url, results_summary, pitch_deck_url, tech_stack, status, submitted_at, updated_at),
        documentationSubmission:project_documentation_submissions(id, documentation_url, status, submitted_at, updated_at)
      `).eq('edition_slug', editionSlug).in('status', ['confirmed', 'checked_in']).order('team_name', { ascending: true });
      if (error) throw new Error(`Failed to load squad submissions: ${error.message}`);
      return (data || []).map((team: any) => ({ ...team, submission: Array.isArray(team.submissions) ? team.submissions[0] || null : team.submissions || null, documentationSubmission: Array.isArray(team.documentationSubmission) ? team.documentationSubmission[0] || null : team.documentationSubmission || null, submissions: undefined }));
    }

    const submissions = mockStorage.submissions as any[];
    const documentationSubmissions = ((mockStorage as any).projectDocumentationSubmissions || []) as any[];
    return (mockStorage.teams as any[])
      .filter(team => (!team.edition_slug || team.edition_slug === editionSlug) && ['confirmed', 'checked_in'].includes(team.status))
      .map(team => ({
        id: team.id,
        team_name: team.team_name,
        problem_statement_title: team.problem_statement_title,
        solution_medium: team.solution_medium,
        status: team.status,
        table_number: team.table_number || null,
        captain_name: team.captain_name,
        captain_email: team.captain_email,
        participants: (mockStorage.participants as any[]).filter(person => person.team_id === team.id).map(person => ({ name: person.name, email: person.email, is_captain: person.is_captain })),
        submission: submissions.find(submission => submission.team_id === team.id) || null,
        documentationSubmission: documentationSubmissions.find(submission => submission.team_id === team.id) || null,
      }))
      .sort((left, right) => String(left.team_name).localeCompare(String(right.team_name)));
  }

  async isJudgeConflictedWithSquad(judgeId: string, teamId: string): Promise<boolean> {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data: judge } = await this.client
        .from('profiles')
        .select('email, organization')
        .eq('id', judgeId)
        .maybeSingle();
      if (!judge) return false;

      const { data: team } = await this.client
        .from('teams')
        .select(`
          captain_email, captain_user_id,
          participants(email, college)
        `)
        .eq('id', teamId)
        .maybeSingle();
      if (!team) return false;

      if (team.captain_user_id === judgeId) return true;
      if (team.captain_email && team.captain_email.toLowerCase() === judge.email.toLowerCase()) return true;
      if (team.participants) {
        for (const p of team.participants) {
          if (p.email && p.email.toLowerCase() === judge.email.toLowerCase()) return true;
          if (
            judge.organization &&
            p.college &&
            judge.organization.trim().toLowerCase() === p.college.trim().toLowerCase() &&
            judge.organization.trim().length > 3
          ) {
            return true;
          }
        }
      }
      return false;
    }

    const judge = mockStorage.profiles.find((p: any) => p.id === judgeId) as any;
    const team = mockStorage.teams.find((t: any) => t.id === teamId) as any;
    if (!judge || !team) return false;

    if (team.captain_user_id === judgeId) return true;
    if (team.captain_email && team.captain_email.toLowerCase() === judge.email.toLowerCase()) return true;
    const teamParticipants = (mockStorage.participants as any[]).filter((p) => p.team_id === teamId);
    for (const p of teamParticipants) {
      if (p.email && p.email.toLowerCase() === judge.email.toLowerCase()) return true;
      if (
        judge.organization &&
        p.college &&
        judge.organization.trim().toLowerCase() === p.college.trim().toLowerCase() &&
        judge.organization.trim().length > 3
      ) {
        return true;
      }
    }
    return false;
  }

  async listTeamsForJudge(judgeId: string, editionSlug = '2026') {
    const config = await this.getEventConfig(editionSlug);
    const { round, finalistIds } = await this.juryWorkflow().context(editionSlug, config.status);
    const isFinal = round.kind === 'final';
    const assignedIds = isFinal ? (round.judge_ids.includes(judgeId) ? finalistIds : []) : await this.listAssignedTeamIds(judgeId, 'jury');
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const teamIds = assignedIds;
      if (!teamIds.length) return [];

      const { data: teams, error } = await this.client
        .from('teams')
        .select(`
          id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags,
          submissions(title, summary, github_url, demo_video_url, live_demo_url, source_archive_url, evidence_url, results_summary),
          evaluations(round_id, judge_id, total_score, score_innovation, score_feasibility, score_impact, score_presentation, private_feedback, public_feedback, feedback_strengths, feedback_improvements, feedback_next_steps, status)
        `)
        .eq('edition_slug', editionSlug)
        .in('status', ['confirmed', 'checked_in'])
        .in('id', teamIds)
        .order('team_name', { ascending: true });

      if (error) throw new Error(`Database error listing teams for judge: ${error.message}`);

      const { data: judgeProfile } = await this.client
        .from('profiles')
        .select('expertise_domains')
        .eq('id', judgeId)
        .maybeSingle();
      const judgeDomains: string[] = (judgeProfile?.expertise_domains || []).map((d: string) => d.toLowerCase());

      return (teams || []).map((t: any) => {
        const teamDomains: string[] = t.domain_tags || [];
        const matched = teamDomains.filter((d: string) => judgeDomains.includes(d.toLowerCase()));
        return {
          ...t,
          table_number: t.table_number || null,
          domain_tags: teamDomains,
          matchedExpertise: matched,
          myEvaluation: t.evaluations?.find((e: any) => e.judge_id === judgeId && e.round_id === round.id) || null,
        };
      });
    }

    const teamIds = assignedIds;
    const judgeProfile = mockStorage.profiles.find((p: any) => p.id === judgeId) as any;
    const judgeDomains: string[] = (judgeProfile?.expertise_domains || []).map((d: string) => d.toLowerCase());

    return (mockStorage.teams as any[])
      .filter((t) => t.edition_slug === editionSlug && teamIds.includes(t.id) && ['confirmed', 'checked_in'].includes(t.status))
      .map((t) => {
        const sub = (mockStorage.submissions as any[]).find((s) => s.team_id === t.id) || null;
        const myEval = (mockStorage.evaluations as any[]).find((e) => e.team_id === t.id && e.judge_id === judgeId && e.round_id === round.id) || null;
        const teamDomains: string[] = t.domain_tags || [];
        const matched = teamDomains.filter((d: string) => judgeDomains.includes(d.toLowerCase()));
        return {
          id: t.id,
          team_name: t.team_name,
          problem_statement_title: t.problem_statement_title,
          solution_medium: t.solution_medium,
          status: t.status,
          table_number: t.table_number || null,
          domain_tags: teamDomains,
          matchedExpertise: matched,
          submissions: sub ? [sub] : [],
          myEvaluation: myEval,
        };
      });
  }

  async submitEvaluation(judgeId: string, editionSlug: string, input: any) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    if (config.status !== 'FINAL_JURY' && config.status !== 'EVALUATION' && config.status !== 'FLOOR_EVALUATION') {
      throw new Error('Jury scoring is unavailable until the event is in FINAL_JURY or EVALUATION stage.');
    }
    const { round, finalistIds, podiumLock } = await this.juryWorkflow().context(editionSlug, config.status);
    if (input.roundId !== round.id) throw new Error('The evaluation round changed. Refresh your queue before scoring.');
    if (round.status !== 'open' || podiumLock) throw new Error('This evaluation round is closed or the podium is locked.');
    if (await this.isJudgeConflictedWithSquad(judgeId, input.teamId)) {
      throw new Error('Conflict of interest: You cannot evaluate your own squad.');
    }
    if (round.kind === 'final' && (!finalistIds.includes(input.teamId) || !round.judge_ids.includes(judgeId))) throw new Error('You are not assigned to this finalist in the final round.');
    if (round.kind !== 'final' && !(await this.isAssignedToTeam(input.teamId, judgeId, 'jury'))) {
      throw new Error('You are not assigned to score this squad.');
    }

    const evalStatus = input.status || 'draft';

    // Strict validation for submitted scorecards
    if (evalStatus === 'submitted') {
      const scores = [input.scoreInnovation, input.scoreFeasibility, input.scoreImpact, input.scorePresentation];
      const hasInvalidScores = scores.some((s) => typeof s !== 'number' || isNaN(s) || s < 0 || s > 25);
      if (hasInvalidScores) {
        throw new Error('Valid evaluation submission requires complete scores (0-25) across all criteria.');
      }

      if (
        !input.feedbackStrengths || input.feedbackStrengths.trim().length < 5 ||
        !input.feedbackImprovements || input.feedbackImprovements.trim().length < 5 ||
        !input.feedbackNextSteps || input.feedbackNextSteps.trim().length < 5
      ) {
        throw new Error('Valid evaluation submission requires non-empty feedback (minimum 5 characters) for Strengths, Areas for Improvement, and Recommended Next Steps.');
      }
    }

    // Check existing evaluation
    let existingEval: any = null;
    let existingIdx = -1;
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('evaluations')
        .select('*')
        .eq('team_id', input.teamId)
        .eq('judge_id', judgeId)
        .eq('round_id', round.id)
        .maybeSingle();
      existingEval = data || null;
    } else {
      existingIdx = mockStorage.evaluations.findIndex(
        (e: any) => e.team_id === input.teamId && e.judge_id === judgeId && e.round_id === round.id
      );
      if (existingIdx >= 0) {
        existingEval = mockStorage.evaluations[existingIdx];
      }
    }

    // Check if podium is locked for this edition
    const hasPodiumLock = this.isLive && this.client
      ? await this.client
        .from('podium_locks')
        .select('id')
        .eq('edition_slug', editionSlug)
        .limit(1)
        .maybeSingle()
        .then((r) => Boolean(r.data))
      : mockStorage.podiumLocks.some((l: any) => l.edition_slug === editionSlug);

    if (existingEval && existingEval.status === 'submitted') {
      if (hasPodiumLock) {
        throw new Error('Official podium is locked. Submitted evaluations cannot be modified without an auditable correction procedure.');
      }

      const isScoresSame =
        Number(existingEval.score_innovation) === Number(input.scoreInnovation) &&
        Number(existingEval.score_feasibility) === Number(input.scoreFeasibility) &&
        Number(existingEval.score_impact) === Number(input.scoreImpact) &&
        Number(existingEval.score_presentation) === Number(input.scorePresentation) &&
        (existingEval.feedback_strengths || '') === (input.feedbackStrengths || '') &&
        (existingEval.feedback_improvements || '') === (input.feedbackImprovements || '') &&
        (existingEval.feedback_next_steps || '') === (input.feedbackNextSteps || '') &&
        (existingEval.private_feedback || '') === (input.privateFeedback || '') &&
        (existingEval.public_feedback || '') === (input.publicFeedback || '') &&
        (existingEval.stage_id || null) === (input.stageId || null) && existingEval.status === evalStatus;

      // Repeated identical submission is deterministic and safe
      if (isScoresSame) {
        return existingEval;
      }

      // If modifying submitted evaluation, require auditable correction reason
      if (!input.correctionReason || input.correctionReason.trim().length < 5) {
        throw new Error('Submitted evaluations cannot be silently overwritten. An auditable correction reason (minimum 5 characters) is required.');
      }

      // Record correction in audit log
      const correctionRecord = {
        id: crypto.randomUUID(),
        evaluation_id: existingEval.id,
        team_id: input.teamId,
        judge_id: judgeId,
        edition_slug: editionSlug,
        prior_values: {
          total_score: existingEval.total_score,
          private_feedback: existingEval.private_feedback,
          public_feedback: existingEval.public_feedback,
          stage_id: existingEval.stage_id,
          score_innovation: existingEval.score_innovation,
          score_feasibility: existingEval.score_feasibility,
          score_impact: existingEval.score_impact,
          score_presentation: existingEval.score_presentation,
          feedback_strengths: existingEval.feedback_strengths,
          feedback_improvements: existingEval.feedback_improvements,
          feedback_next_steps: existingEval.feedback_next_steps,
          status: existingEval.status,
        },
        new_values: {
          total_score: [input.scoreInnovation, input.scoreFeasibility, input.scorePresentation, input.scoreImpact].every(s => typeof s === 'number') ? input.scoreInnovation + input.scoreFeasibility + input.scorePresentation + input.scoreImpact : null,
          private_feedback: input.privateFeedback || null,
          public_feedback: input.publicFeedback || null,
          stage_id: input.stageId || null,
          score_innovation: input.scoreInnovation,
          score_feasibility: input.scoreFeasibility,
          score_impact: input.scoreImpact,
          score_presentation: input.scorePresentation,
          feedback_strengths: input.feedbackStrengths,
          feedback_improvements: input.feedbackImprovements,
          feedback_next_steps: input.feedbackNextSteps,
          status: evalStatus,
        },
        actor_id: judgeId,
        reason: input.correctionReason.trim(),
        created_at: new Date().toISOString(),
      };

      if (!this.isLive) {
        (mockStorage as any).evaluationCorrections ||= [];
        (mockStorage as any).evaluationCorrections.push(correctionRecord);
      }
    }

    const evalData = {
      round_id: round.id,
      correction_reason: input.correctionReason || null,
      judge_id: judgeId,
      team_id: input.teamId,
      edition_slug: editionSlug,
      score_innovation: input.scoreInnovation !== undefined ? input.scoreInnovation : null,
      score_feasibility: input.scoreFeasibility !== undefined ? input.scoreFeasibility : null,
      score_impact: input.scoreImpact !== undefined ? input.scoreImpact : null,
      score_presentation: input.scorePresentation !== undefined ? input.scorePresentation : null,
      stage_id: input.stageId || null,
      private_feedback: input.privateFeedback || null,
      public_feedback: input.publicFeedback || null,
      feedback_strengths: input.feedbackStrengths || null,
      feedback_improvements: input.feedbackImprovements || null,
      feedback_next_steps: input.feedbackNextSteps || null,
      status: evalStatus,
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('evaluations')
        .upsert(evalData, { onConflict: 'team_id,judge_id,round_id' })
        .select()
        .single();
      if (error) throw new Error(`Database error saving evaluation: ${error.message}`);
      return data;
    }

    const total =
      input.scoreInnovation !== undefined &&
        input.scoreFeasibility !== undefined &&
        input.scoreImpact !== undefined &&
        input.scorePresentation !== undefined
        ? Number(input.scoreInnovation) +
        Number(input.scoreFeasibility) +
        Number(input.scoreImpact) +
        Number(input.scorePresentation)
        : null;

    if (existingIdx >= 0) {
      mockStorage.evaluations[existingIdx] = {
        ...mockStorage.evaluations[existingIdx],
        ...evalData,
        total_score: total,
      };
      return mockStorage.evaluations[existingIdx];
    } else {
      const newEval = {
        id: 'eval_' + Math.random().toString(36).substring(2, 10),
        ...evalData,
        total_score: total,
        created_at: new Date().toISOString(),
      };
      mockStorage.evaluations.push(newEval);
      return newEval;
    }
  }

  async listAllUsers() {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      return readAllPages<any>(async (from, to) => this.client!
        .from('profiles')
        .select('id, email, full_name, role, phone, organization, created_at', from === 0 ? { count: 'exact' } : undefined)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to), 'profiles');
    }
    return mockStorage.profiles;
  }

  async getAdminUserOverview() {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, count, error } = await this.client.from('profiles')
        .select('id, email, full_name, role, created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(4);
      if (error) throw new Error(`Database error summarizing profiles: ${error.message}`);
      return { users: data || [], totalUsers: count ?? 0 };
    }
    const profiles = [...mockStorage.profiles].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return { users: profiles.slice(0, 4), totalUsers: profiles.length };
  }

  async updateUserRole(userId: string, newRole: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('profiles')
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating user role: ${error.message}`);
      return data;
    }
    const profile = mockStorage.profiles.find((p: any) => p.id === userId) as any;
    if (profile) {
      profile.role = newRole;
      profile.updated_at = new Date().toISOString();
    }
    return profile;
  }

  async listTeamsForMentor(mentorId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const teamIds = await this.listAssignedTeamIds(mentorId, 'mentor');
      if (!teamIds.length) return [];

      const { data: teams, error } = await this.client
        .from('teams')
        .select(`
          id, team_name, problem_statement_title, solution_medium, status,
          hardware_details, captain_name, captain_email,
          submissions(title, summary, github_url, demo_video_url, live_demo_url, source_archive_url, evidence_url, results_summary, tech_stack),
          participants(name, email, college, is_captain)
        `)
        .in('id', teamIds)
        .order('team_name', { ascending: true });

      if (error) throw new Error(`Database error listing teams for mentor: ${error.message}`);
      return teams || [];
    }

    return [];
  }

  async listAssignedTeamIds(staffId: string, assignmentType: 'mentor' | 'jury') {
    this.assertCanExecute();
    if (!this.isLive || !this.client) {
      return mockStorage.staffAssignments
        .filter((assignment: any) => assignment.staff_id === staffId && assignment.assignment_type === assignmentType)
        .map((assignment: any) => assignment.team_id as string);
    }

    const { data, error } = await this.client
      .from('team_staff_assignments')
      .select('team_id')
      .eq('staff_id', staffId)
      .eq('assignment_type', assignmentType);
    if (error) throw new Error(`Database error listing staff assignments: ${error.message}`);
    return (data || []).map((assignment: any) => assignment.team_id);
  }

  async isAssignedToTeam(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury') {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('team_staff_assignments')
        .select('id')
        .eq('team_id', teamId)
        .eq('staff_id', staffId)
        .eq('assignment_type', assignmentType)
        .maybeSingle();
      if (error) throw new Error(`Database error checking staff assignment: ${error.message}`);
      return Boolean(data);
    }
    return mockStorage.staffAssignments.some((assignment: any) =>
      assignment.team_id === teamId && assignment.staff_id === staffId && assignment.assignment_type === assignmentType
    );
  }

  async assignStaffToTeam(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury', createdBy: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('team_staff_assignments').upsert(
        { team_id: teamId, staff_id: staffId, assignment_type: assignmentType, created_by: createdBy },
        { onConflict: 'team_id,staff_id,assignment_type' }
      ).select().single();
      if (error) throw new Error(`Database error assigning staff: ${error.message}`);
      return data;
    }
    const existing = mockStorage.staffAssignments.find((assignment: any) =>
      assignment.team_id === teamId && assignment.staff_id === staffId && assignment.assignment_type === assignmentType
    );
    if (existing) return existing;
    const assignment = {
      id: `assignment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      team_id: teamId,
      staff_id: staffId,
      assignment_type: assignmentType,
      created_by: createdBy,
      created_at: new Date().toISOString(),
    };
    mockStorage.staffAssignments.push(assignment);
    return assignment;
  }

  async removeStaffAssignment(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury') {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client.from('team_staff_assignments').delete()
        .eq('team_id', teamId).eq('staff_id', staffId).eq('assignment_type', assignmentType);
      if (error) throw new Error(`Database error removing staff assignment: ${error.message}`);
      return;
    }
    const assignmentIndex = mockStorage.staffAssignments.findIndex((assignment: any) =>
      assignment.team_id === teamId && assignment.staff_id === staffId && assignment.assignment_type === assignmentType
    );
    if (assignmentIndex >= 0) mockStorage.staffAssignments.splice(assignmentIndex, 1);
  }

  async listParticipantsForVolunteer() {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('participants')
        .select('id, name, email, phone, college, degree, graduation_year, is_captain, checked_in_at, team_id, teams(id, team_name, solution_medium, status)')
        .order('name', { ascending: true });

      if (error) throw new Error(`Database error listing participants for volunteer: ${error.message}`);
      return data || [];
    }

    return mockStorage.participants.map((p: any) => {
      const team = (mockStorage.teams as any[]).find((t: any) => t.id === p.team_id);
      return {
        ...p,
        teams: team
          ? {
            id: team.id,
            team_name: team.team_name,
            solution_medium: team.solution_medium,
            status: team.status,
          }
          : null,
      };
    });
  }

  async getVolunteerCheckInSummary() {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const [totalResult, checkedInResult] = await Promise.all([
        this.client.from('participants').select('id', { count: 'exact', head: true }),
        this.client.from('participants').select('id', { count: 'exact', head: true }).not('checked_in_at', 'is', null),
      ]);
      if (totalResult.error) throw new Error(`Database error counting participants: ${totalResult.error.message}`);
      if (checkedInResult.error) throw new Error(`Database error counting checked-in participants: ${checkedInResult.error.message}`);
      const totalParticipants = totalResult.count || 0;
      const checkedInCount = checkedInResult.count || 0;
      return { totalParticipants, checkedInCount, pendingCount: totalParticipants - checkedInCount };
    }

    const totalParticipants = mockStorage.participants.length;
    const checkedInCount = mockStorage.participants.filter((participant: any) => Boolean(participant.checked_in_at)).length;
    return { totalParticipants, checkedInCount, pendingCount: totalParticipants - checkedInCount };
  }

  async getCheckinPassForUser(email: string) {
    this.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('participants')
        .select('id,name,email,checkin_token,checked_in_at,team_id,confirmation_status,age_category,under13_flagged_at,guardian_confirmation_status,guardian_verified_in_person_at,teams(team_name,status,registration_plan)')
        .eq('email', cleanEmail)
        .maybeSingle();
      if (error) throw new Error(`Database error fetching check-in pass: ${error.message}`);
      return data;
    }
    const participant = mockStorage.participants.find((p: any) => p.email?.toLowerCase() === cleanEmail) as any;
    if (!participant) return null;
    const team = mockStorage.teams.find((item: any) => item.id === participant.team_id) as any;
    return {
      ...participant,
      teams: team ? { team_name: team.team_name, status: team.status, registration_plan: team.registration_plan } : null,
    };
  }

  async checkInWithToken(token: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data: candidate, error: candidateError } = await this.client
        .from('participants')
        .select('id,name,email,checkin_token,checked_in_at,team_id,confirmation_status,age_category,under13_flagged_at,guardian_confirmation_status,guardian_verified_in_person_at,teams(team_name,status)')
        .eq('checkin_token', token)
        .maybeSingle();
      if (candidateError) throw new Error(`Database error validating check-in pass: ${candidateError.message}`);
      if (!candidate) return null;
      if (candidate.under13_flagged_at) return { participant: candidate, eligible: false, error: 'Under 13 - not eligible.' };
      if (candidate.age_category === 'minor') {
        const { data: latestCall } = await this.client
          .from('minor_guardian_calls')
          .select('outcome')
          .eq('participant_id', candidate.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!latestCall || latestCall.outcome !== 'agreed') {
          return { participant: candidate, eligible: false, error: 'Do not admit - see Onboarder desk' };
        }
      }
      if (!isCheckinEligibleTeamStatus((candidate.teams as any)?.status)) {
        return { participant: candidate, eligible: false };
      }

      const { data, error } = await this.client
        .from('participants')
        .update({ checked_in_at: new Date().toISOString() })
        .eq('checkin_token', token)
        .select('id,name,email,checked_in_at,team_id,confirmation_status,age_category,guardian_confirmation_status,guardian_verified_in_person_at,teams(team_name,status)')
        .maybeSingle();
      if (error) throw new Error(`Database error checking in participant: ${error.message}`);
      return data ? { participant: data, eligible: true } : null;
    }
    const participant = mockStorage.participants.find((p: any) => p.checkin_token === token) as any;
    if (!participant) return null;
    const team = mockStorage.teams.find((item: any) => item.id === participant.team_id) as any;
    const payload = { ...participant, teams: team ? { team_name: team.team_name, status: team.status, registration_plan: team.registration_plan } : null };
    if (participant.under13_flagged_at) return { participant: payload, eligible: false, error: 'Under 13 - not eligible.' };
    if (participant.age_category === 'minor') {
      const calls = mockStorage.minorGuardianCalls
        .filter((c: any) => c.participant_id === participant.id);
      const latestCall = calls[calls.length - 1];
      if (!latestCall || latestCall.outcome !== 'agreed') {
        return { participant: payload, eligible: false, error: 'Do not admit - see Onboarder desk' };
      }
    }
    if (!isCheckinEligibleTeamStatus(team?.status)) return { participant: payload, eligible: false };
    participant.checked_in_at = new Date().toISOString();
    return { participant: { ...payload, checked_in_at: participant.checked_in_at }, eligible: true };
  }

  async checkInGuardianApproved(token: string) {
    return this.checkInWithToken(token);
  }

  async recordMinorGuardianCall(
    participantId: string,
    editionSlug: string,
    input: any,
    actorId: string,
    ipHash: string = '',
    agentHash: string = ''
  ) {
    this.assertCanExecute();
    const method = input?.method;
    const outcome = input?.outcome;
    let name = (input?.parentName || '').trim() || null;
    let relationship = (input?.relationship || '').trim() || null;
    if (method === 'paper') {
      name = name || 'Parent/Guardian';
      relationship = relationship || 'Guardian';
    }

    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('record_minor_guardian_call', {
        p_participant_id: participantId,
        p_edition: editionSlug,
        p_input: {
          ...input,
          parentName: name,
          relationship: relationship,
        },
        p_actor: actorId,
        p_ip: ipHash,
        p_agent: agentHash,
      });
      if (error) throw new Error(error.message);
      return data;
    }

    const p = mockStorage.participants.find(
      (item: any) => item.id === participantId && item.edition_slug === editionSlug
    ) as any;
    if (!p) throw new Error('Minor participant not found');
    if (p.age_category !== 'minor' || p.under13_flagged_at) {
      throw new Error('Minor participant not eligible for parent approval');
    }
    if (!['call', 'paper'].includes(method) || !['agreed', 'refused', 'no_answer'].includes(outcome) || (method === 'paper' && outcome !== 'agreed')) {
      throw new Error('Invalid parent approval method or outcome');
    }
    if (method === 'call' && !/^\+?[0-9]{10,15}$/.test(input?.parentPhone || '')) {
      throw new Error('Enter the parent phone number supplied by the participant');
    }
    if (outcome === 'agreed' && (!name || !relationship || (method === 'call' && input?.verifiedQuestions !== true))) {
      throw new Error('Complete the required parent approval fields');
    }
    if ((name && name.length > 100) || (relationship && relationship.length > 80) || (input?.notes && input.notes.length > 500)) {
      throw new Error('Parent approval field too long');
    }
    if (input?.notes && /[0-9]{8,}|https?:\/\/|data:image/.test(input.notes)) {
      throw new Error('Do not store ID numbers or photos in notes');
    }
    if (method === 'paper' && !['signed-form', 'aadhaar-card', 'passport', 'driving-licence', 'voter-id'].includes(input?.idType || '')) {
      throw new Error('Choose an ID type only');
    }

    let attempts = mockStorage.minorGuardianCalls.filter(
      (c: any) => c.participant_id === p.id && c.outcome === 'no_answer'
    ).length;
    if (outcome === 'no_answer') attempts += 1;

    const callRecord: any = {
      id: crypto.randomUUID(),
      participant_id: p.id,
      method,
      parent_name: name,
      relationship,
      parent_phone: method === 'call' ? input.parentPhone.trim() : null,
      verified_questions: Boolean(input.verifiedQuestions),
      witnessed: Boolean(input.witnessed),
      onboarder_id: actorId,
      outcome,
      attempt_count: attempts,
      notes: input?.notes?.trim() || null,
      created_at: new Date().toISOString(),
    };
    mockStorage.minorGuardianCalls.push(callRecord);

    if (outcome === 'agreed' || outcome === 'refused') {
      const isAgreed = outcome === 'agreed';
      const isMediaGranted = isAgreed && !Boolean(input.noPhotoSticker);
      const events: ConsentEvent[] = [
        {
          subject_email: p.email ? p.email.toLowerCase().trim() : '',
          participant_id: p.id,
          edition_slug: p.edition_slug,
          purpose: 'guardian_consent_participation',
          granted: isAgreed,
          notice_version: NOTICE_VERSION,
          language: 'en',
          method: 'onboarder_desk',
          recorded_by: actorId,
          given_by: 'guardian',
          given_by_name: name,
          ip_hash: ipHash,
          user_agent_hash: agentHash,
        },
        {
          subject_email: p.email ? p.email.toLowerCase().trim() : '',
          participant_id: p.id,
          edition_slug: p.edition_slug,
          purpose: 'event_media',
          granted: isMediaGranted,
          notice_version: NOTICE_VERSION,
          language: 'en',
          method: 'onboarder_desk',
          recorded_by: actorId,
          given_by: 'guardian',
          given_by_name: name,
          ip_hash: ipHash,
          user_agent_hash: agentHash,
        },
      ];
      await this.recordConsentEvents(events);
    }

    p.guardian_verified_in_person_at = outcome === 'agreed' ? new Date().toISOString() : null;
    p.guardian_verified_in_person_by = outcome === 'agreed' ? actorId : null;
    p.guardian_id_type = method === 'paper' ? input.idType : null;

    const { parent_phone, ...rest } = callRecord;
    return {
      ...rest,
      parent_phone: maskPhone(parent_phone),
      masked_phone: maskPhone(parent_phone),
      has_phone: Boolean(parent_phone),
    };
  }

  async setMinorNoPhoto(
    participantId: string,
    editionSlug: string,
    actorId: string,
    ipHash: string = '',
    agentHash: string = ''
  ) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('set_minor_no_photo', {
        p_participant_id: participantId,
        p_edition: editionSlug,
        p_actor: actorId,
        p_ip: ipHash,
        p_agent: agentHash,
      });
      if (error) throw new Error(error.message);
      return data;
    }
    const p = mockStorage.participants.find(
      (item: any) => item.id === participantId && item.edition_slug === editionSlug
    ) as any;
    if (!p) throw new Error('Minor participant not found');
    if (p.age_category !== 'minor' || p.under13_flagged_at) {
      throw new Error('Parent approval required before recording sticker');
    }
    const calls = mockStorage.minorGuardianCalls
      .filter((c: any) => c.participant_id === p.id);
    const latestCall = calls[calls.length - 1];
    if (!latestCall || latestCall.outcome !== 'agreed') {
      throw new Error('Parent approval required before recording sticker');
    }
    const events: ConsentEvent[] = [
      {
        subject_email: p.email ? p.email.toLowerCase().trim() : '',
        participant_id: p.id,
        edition_slug: p.edition_slug,
        purpose: 'event_media',
        granted: false,
        notice_version: NOTICE_VERSION,
        language: 'en',
        method: 'onboarder_desk',
        recorded_by: actorId,
        given_by: 'guardian',
        given_by_name: latestCall.parent_name || 'Parent/Guardian',
        ip_hash: ipHash,
        user_agent_hash: agentHash,
      },
    ];
    await this.recordConsentEvents(events);
  }

  async revealGuardianPhone(callId: string, participantId: string, editionSlug: string, actorId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('reveal_guardian_phone', {
        p_call_id: callId,
        p_participant_id: participantId,
        p_edition: editionSlug,
        p_actor: actorId,
      });
      if (error) throw new Error(error.message);
      return data;
    }
    const call = mockStorage.minorGuardianCalls.find(
      (c: any) => c.id === callId && c.participant_id === participantId
    );
    if (!call || !call.parent_phone) throw new Error('Phone unavailable');
    mockStorage.phoneRevealAudit.push({
      id: crypto.randomUUID(),
      call_id: callId,
      revealed_by: actorId,
      revealed_at: new Date().toISOString(),
    });
    return call.parent_phone;
  }

  async classifyEntranceAge(token: string, classification: 'adult' | 'minor' | 'under13', staffId: string) {
    this.assertCanExecute();
    const minor = classification === 'minor';
    const under13 = classification === 'under13';
    const updates: any = under13
      ? { age_category: 'minor', under13_flagged_at: new Date().toISOString(), guardian_confirmation_status: 'not_required' }
      : { age_category: minor ? 'minor' : 'adult', guardian_confirmation_status: 'not_required' };
    let participant: any;
    if (this.isLive && this.client) {
      const result = await this.client.from('participants').update(updates).eq('checkin_token', token).select('*').maybeSingle();
      if (result.error) throw new Error(`Unable to record entrance age check: ${result.error.message}`);
      participant = result.data;
    } else {
      participant = mockStorage.participants.find((p: any) => p.checkin_token === token);
      if (participant) Object.assign(participant, updates);
    }
    if (!participant) return null;
    if (minor || under13) {
      const events = consentEvents(participant.email, participant.edition_slug, { career_opportunities: false, study_abroad_partners: false } as any, 'onboarder_desk', { ip_hash: '', user_agent_hash: '' }, undefined, staffId).map((event: any) => ({ ...event, participant_id: participant.id, given_by: 'guardian' }));
      await this.recordConsentEvents(events);
    }
    return participant;
  }

  async getCoordinatorOverview(coordinatorId: string, editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const [assignmentsResult, incidentsResult, squadsResult, buildersResult, visitorsResult] = await Promise.all([
        this.client.from('coordinator_assignments').select('id, assignment_type, zone, shift_start, shift_end, instructions, status, completion_note, updated_at').eq('edition_slug', editionSlug).eq('coordinator_id', coordinatorId).order('shift_start', { ascending: true, nullsFirst: false }),
        this.client.from('operational_incidents').select('id, title, description, zone, severity, status, created_at, updated_at').eq('edition_slug', editionSlug).or(`reported_by.eq.${coordinatorId},assigned_to.eq.${coordinatorId}`).order('created_at', { ascending: false }).limit(30),
        this.client.from('teams').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.client.from('participants').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.client.from('visitors').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug).not('verified_at', 'is', null),
      ]);
      for (const result of [assignmentsResult, incidentsResult, squadsResult, buildersResult, visitorsResult]) if (result.error) throw new Error(result.error.message);
      return { assignments: assignmentsResult.data || [], incidents: incidentsResult.data || [], counts: { squads: squadsResult.count || 0, builders: buildersResult.count || 0, verifiedVisitors: visitorsResult.count || 0 } };
    }
    const assignments = mockStorage.coordinatorAssignments.filter((item: any) => item.edition_slug === editionSlug && item.coordinator_id === coordinatorId);
    const incidents = mockStorage.operationalIncidents.filter((item: any) => item.edition_slug === editionSlug && (item.reported_by === coordinatorId || item.assigned_to === coordinatorId));
    return { assignments, incidents, counts: { squads: mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug).length, builders: mockStorage.participants.length, verifiedVisitors: ((mockStorage as any).visitors || []).filter((visitor: any) => visitor.edition_slug === editionSlug && visitor.verified_at).length } };
  }

  async getCoordinatorSummary(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const [squadsResult, buildersResult, visitorsResult] = await Promise.all([
        this.client.from('teams').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.client.from('participants').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug),
        this.client.from('visitors').select('id', { count: 'exact', head: true }).eq('edition_slug', editionSlug).not('verified_at', 'is', null),
      ]);
      for (const result of [squadsResult, buildersResult, visitorsResult]) if (result.error) throw new Error(result.error.message);
      return { squads: squadsResult.count || 0, builders: buildersResult.count || 0, verifiedVisitors: visitorsResult.count || 0 };
    }
    return { squads: mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug).length, builders: mockStorage.participants.length, verifiedVisitors: ((mockStorage as any).visitors || []).filter((visitor: any) => visitor.edition_slug === editionSlug && visitor.verified_at).length };
  }

  async listCoordinatorAssignments(coordinatorId: string, editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('coordinator_assignments').select('id, assignment_type, zone, shift_start, shift_end, instructions, status, completion_note, updated_at').eq('edition_slug', editionSlug).eq('coordinator_id', coordinatorId).order('shift_start', { ascending: true, nullsFirst: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.coordinatorAssignments.filter((item: any) => item.edition_slug === editionSlug && item.coordinator_id === coordinatorId);
  }

  async listCoordinatorIncidents(coordinatorId: string, editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('operational_incidents').select('id, title, description, zone, severity, status, created_at, updated_at').eq('edition_slug', editionSlug).or(`reported_by.eq.${coordinatorId},assigned_to.eq.${coordinatorId}`).order('created_at', { ascending: false }).limit(30);
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.operationalIncidents.filter((item: any) => item.edition_slug === editionSlug && (item.reported_by === coordinatorId || item.assigned_to === coordinatorId));
  }

  async updateCoordinatorAssignment(id: string, coordinatorId: string, status: string, completionNote?: string) {
    this.assertCanExecute();
    const changes = { status, completion_note: completionNote || null, updated_at: new Date().toISOString() };
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('coordinator_assignments').update(changes).eq('id', id).eq('coordinator_id', coordinatorId).select('id, assignment_type, zone, shift_start, shift_end, instructions, status, completion_note, updated_at').maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    const assignment = mockStorage.coordinatorAssignments.find((item: any) => item.id === id && item.coordinator_id === coordinatorId) as any;
    if (assignment) Object.assign(assignment, changes);
    return assignment || null;
  }

  async createCoordinatorAssignment(params: { editionSlug: string; coordinatorId?: string | null; assignmentType: string; zone: string; shiftStart?: string | null; shiftEnd?: string | null; instructions: string; createdBy: string }) {
    this.assertCanExecute();
    const record = { edition_slug: params.editionSlug, coordinator_id: params.coordinatorId || null, assignment_type: params.assignmentType, zone: params.zone, shift_start: params.shiftStart || null, shift_end: params.shiftEnd || null, instructions: params.instructions, created_by: params.createdBy };
    if (this.isLive && this.client) { const { data, error } = await this.client.from('coordinator_assignments').insert(record).select().single(); if (error) throw new Error(error.message); return data; }
    const assignment = { id: `coord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...record, status: params.coordinatorId ? 'assigned' : 'unassigned', completion_note: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }; mockStorage.coordinatorAssignments.push(assignment); return assignment;
  }

  async reassignCoordinatorAssignment(id: string, coordinatorId?: string | null) {
    this.assertCanExecute();
    const changes = { coordinator_id: coordinatorId || null, status: coordinatorId ? 'assigned' : 'unassigned', completion_note: null, updated_at: new Date().toISOString() };
    if (this.isLive && this.client) { const { data, error } = await this.client.from('coordinator_assignments').update(changes).eq('id', id).select().maybeSingle(); if (error) throw new Error(error.message); return data; }
    const assignment = mockStorage.coordinatorAssignments.find((item: any) => item.id === id) as any; if (assignment) Object.assign(assignment, changes); return assignment || null;
  }

  async removeCoordinatorAssignment(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) { const { error, count } = await this.client.from('coordinator_assignments').delete({ count: 'exact' }).eq('id', id); if (error) throw new Error(error.message); return (count || 0) > 0; }
    const index = mockStorage.coordinatorAssignments.findIndex((item: any) => item.id === id); if (index < 0) return false; mockStorage.coordinatorAssignments.splice(index, 1); return true;
  }

  async getCoordinatorCapabilities(coordinatorId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('coordinator_capabilities').select('can_manage_operations, can_manage_content').eq('coordinator_id', coordinatorId).maybeSingle();
      if (error) throw new Error(error.message);
      return data || { can_manage_operations: true, can_manage_content: false };
    }
    return mockStorage.coordinatorCapabilities[coordinatorId] || { can_manage_operations: true, can_manage_content: false };
  }

  async listCoordinatorCapabilities(coordinatorIds: string[]) {
    this.assertCanExecute();
    if (!coordinatorIds.length) return {} as Record<string, any>;
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('coordinator_capabilities').select('coordinator_id, can_manage_operations, can_manage_content').in('coordinator_id', coordinatorIds);
      if (error) throw new Error(error.message);
      return Object.fromEntries((data || []).map((item: any) => [item.coordinator_id, item]));
    }
    return Object.fromEntries(coordinatorIds.map((id) => [id, mockStorage.coordinatorCapabilities[id] || { can_manage_operations: true, can_manage_content: false }]));
  }

  async setCoordinatorCapabilities(coordinatorId: string, capabilities: { canManageOperations: boolean; canManageContent: boolean }) {
    this.assertCanExecute();
    const record = { coordinator_id: coordinatorId, can_manage_operations: capabilities.canManageOperations, can_manage_content: capabilities.canManageContent, updated_at: new Date().toISOString() };
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('coordinator_capabilities').upsert(record).select('can_manage_operations, can_manage_content').single();
      if (error) throw new Error(error.message);
      return data;
    }
    mockStorage.coordinatorCapabilities[coordinatorId] = record;
    return record;
  }

  async listCoordinatorOperations(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const [assignmentsResult, incidentsResult] = await Promise.all([
        this.client.from('coordinator_assignments').select('*').eq('edition_slug', editionSlug).order('created_at', { ascending: false }).limit(200),
        this.client.from('operational_incidents').select('*').eq('edition_slug', editionSlug).order('created_at', { ascending: false }).limit(200),
      ]);
      if (assignmentsResult.error) throw new Error(assignmentsResult.error.message);
      if (incidentsResult.error) throw new Error(incidentsResult.error.message);
      return { assignments: assignmentsResult.data || [], incidents: incidentsResult.data || [] };
    }
    return { assignments: mockStorage.coordinatorAssignments.filter((item: any) => item.edition_slug === editionSlug), incidents: mockStorage.operationalIncidents.filter((item: any) => item.edition_slug === editionSlug) };
  }

  async createOperationalIncident(params: { editionSlug: string; title: string; description: string; zone: string; severity: string; reportedBy: string }) {
    this.assertCanExecute();
    const record = { edition_slug: params.editionSlug, title: params.title, description: params.description, zone: params.zone, severity: params.severity, reported_by: params.reportedBy };
    if (this.isLive && this.client) { const { data, error } = await this.client.from('operational_incidents').insert(record).select().single(); if (error) throw new Error(error.message); return data; }
    const incident = { id: `incident_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...record, status: 'open', assigned_to: null, resolution_note: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }; mockStorage.operationalIncidents.push(incident); return incident;
  }

  async updateOperationalIncident(id: string, updates: Record<string, unknown>) {
    this.assertCanExecute();
    const changes = { ...updates, updated_at: new Date().toISOString() };
    if (this.isLive && this.client) { const { data, error } = await this.client.from('operational_incidents').update(changes).eq('id', id).select().maybeSingle(); if (error) throw new Error(error.message); return data; }
    const incident = mockStorage.operationalIncidents.find((item: any) => item.id === id) as any; if (incident) Object.assign(incident, changes); return incident || null;
  }

  // ==========================================================================
  // SQUAD COMPLAINTS & COORDINATOR DISCIPLINARY ACTIONS
  // ==========================================================================

  async createSquadComplaint(params: {
    editionSlug: string;
    teamId: string;
    submittedBy: string;
    category: string;
    severity?: string;
    title: string;
    description: string;
    zoneOrTable?: string;
  }) {
    this.assertCanExecute();
    const record = {
      edition_slug: params.editionSlug,
      team_id: params.teamId,
      submitted_by: params.submittedBy,
      category: params.category,
      severity: params.severity || 'medium',
      title: params.title,
      description: params.description,
      zone_or_table: params.zoneOrTable || '',
      status: 'open',
    };
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('squad_complaints')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
    const complaint = {
      id: `complaint_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...record,
      assigned_coordinator_id: null,
      coordinator_instructions: null,
      action_taken_type: null,
      resolution_note: null,
      internal_admin_notes: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      resolved_at: null,
    };
    mockStorage.squadComplaints.push(complaint);
    return complaint;
  }

  async getSquadComplaints(teamId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('squad_complaints')
        .select(`
          id, category, severity, title, description, zone_or_table, status,
          action_taken_type, resolution_note, created_at, updated_at, resolved_at,
          assigned_coordinator:profiles!assigned_coordinator_id(id, full_name)
        `)
        .eq('team_id', teamId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.squadComplaints
      .filter((c: any) => c.team_id === teamId)
      .map((c: any) => ({
        id: c.id,
        category: c.category,
        severity: c.severity,
        title: c.title,
        description: c.description,
        zone_or_table: c.zone_or_table,
        status: c.status,
        action_taken_type: c.action_taken_type,
        resolution_note: c.resolution_note,
        created_at: c.created_at,
        updated_at: c.updated_at,
        resolved_at: c.resolved_at,
        assigned_coordinator: c.assigned_coordinator_id ? { id: c.assigned_coordinator_id, full_name: 'Assigned Coordinator' } : null,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async listAdminComplaints(editionSlug: string, filters?: { status?: string; category?: string; severity?: string }) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      let query = this.client
        .from('squad_complaints')
        .select(`
          *,
          team:teams(id, team_name, table_number),
          complainant:profiles!submitted_by(id, full_name, email, phone),
          coordinator:profiles!assigned_coordinator_id(id, full_name, email)
        `)
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (filters?.status) query = query.eq('status', filters.status);
      if (filters?.category) query = query.eq('category', filters.category);
      if (filters?.severity) query = query.eq('severity', filters.severity);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.squadComplaints
      .filter((c: any) => {
        if (c.edition_slug !== editionSlug) return false;
        if (filters?.status && c.status !== filters.status) return false;
        if (filters?.category && c.category !== filters.category) return false;
        if (filters?.severity && c.severity !== filters.severity) return false;
        return true;
      })
      .map((c: any) => {
        const team = (mockStorage as any).teams?.find?.((t: any) => t.id === c.team_id) || { id: c.team_id, team_name: 'Squad ' + c.team_id.slice(0, 4), table_number: c.zone_or_table };
        return {
          ...c,
          team,
          complainant: { id: c.submitted_by, full_name: 'Builder', email: 'builder@example.com' },
          coordinator: c.assigned_coordinator_id ? { id: c.assigned_coordinator_id, full_name: 'Coordinator', email: 'coord@example.com' } : null,
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async updateSquadComplaint(id: string, updates: {
    status?: string;
    assignedCoordinatorId?: string | null;
    coordinatorInstructions?: string | null;
    actionTakenType?: string;
    resolutionNote?: string | null;
    internalAdminNotes?: string | null;
  }) {
    this.assertCanExecute();
    const changes: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.status !== undefined) {
      changes.status = updates.status;
      if (updates.status === 'resolved') {
        changes.resolved_at = new Date().toISOString();
      }
    }
    if (updates.assignedCoordinatorId !== undefined) changes.assigned_coordinator_id = updates.assignedCoordinatorId;
    if (updates.coordinatorInstructions !== undefined) changes.coordinator_instructions = updates.coordinatorInstructions;
    if (updates.actionTakenType !== undefined) changes.action_taken_type = updates.actionTakenType;
    if (updates.resolutionNote !== undefined) changes.resolution_note = updates.resolutionNote;
    if (updates.internalAdminNotes !== undefined) changes.internal_admin_notes = updates.internalAdminNotes;

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('squad_complaints')
        .update(changes)
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    const complaint = mockStorage.squadComplaints.find((c: any) => c.id === id) as any;
    if (complaint) {
      Object.assign(complaint, changes);
    }
    return complaint || null;
  }

  async recordCoordinatorAction(params: {
    editionSlug: string;
    coordinatorId: string;
    adminId: string;
    actionType: string;
    reason: string;
    complaintId?: string;
    newZone?: string;
    metadata?: Record<string, unknown>;
  }) {
    this.assertCanExecute();
    const record = {
      edition_slug: params.editionSlug,
      coordinator_id: params.coordinatorId,
      admin_id: params.adminId,
      action_type: params.actionType,
      reason: params.reason,
      complaint_id: params.complaintId || null,
      new_zone: params.newZone || null,
      metadata: params.metadata || {},
    };

    if (params.actionType === 'revoke_operations') {
      await this.setCoordinatorCapabilities(params.coordinatorId, { canManageOperations: false, canManageContent: false });
    }

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('coordinator_actions')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }
    const action = {
      id: `coord_act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...record,
      created_at: new Date().toISOString(),
    };
    mockStorage.coordinatorActions.push(action);
    return action;
  }

  async listCoordinatorActions(editionSlug: string, coordinatorId?: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      let query = this.client
        .from('coordinator_actions')
        .select(`
          *,
          coordinator:profiles!coordinator_id(id, full_name, email),
          admin:profiles!admin_id(id, full_name, email),
          complaint:squad_complaints!complaint_id(id, title, category, severity)
        `)
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (coordinatorId) query = query.eq('coordinator_id', coordinatorId);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.coordinatorActions
      .filter((a: any) => {
        if (a.edition_slug !== editionSlug) return false;
        if (coordinatorId && a.coordinator_id !== coordinatorId) return false;
        return true;
      })
      .map((a: any) => ({
        ...a,
        coordinator: { id: a.coordinator_id, full_name: 'Coordinator', email: 'coord@example.com' },
        admin: { id: a.admin_id, full_name: 'Admin', email: 'admin@example.com' },
        complaint: a.complaint_id ? { id: a.complaint_id, title: 'Sample Complaint', category: 'coordinator_conduct', severity: 'high' } : null,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  // ==========================================================================
  // SCHEDULE ITEMS MANAGEMENT
  // ==========================================================================

  async getSchedule(editionSlug: string, all = false) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        let query = this.client
          .from('schedule_items')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('day_number', { ascending: true })
          .order('display_order', { ascending: true });
        if (!all) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) return data;
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase schedule_items query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Schedule fallback error:', err.message);
      }
    }
    return (mockStorage.scheduleItems as any[])
      .filter((item) => item.edition_slug === editionSlug && (all || item.is_active))
      .sort((a, b) => a.day_number - b.day_number || a.display_order - b.display_order);
  }

  async createScheduleItem(editionSlug: string, itemData: Record<string, any>) {
    this.assertCanExecute();
    const itemRecord: Record<string, any> = {
      ...(itemData.id && isUUID(itemData.id) ? { id: itemData.id } : {}),
      edition_slug: editionSlug,
      day_number: Number(itemData.day_number || 1),
      day_label: itemData.day_label || 'DAY 01 // 19 DEC',
      time_slot: itemData.time_slot || '09:00 AM',
      title: itemData.title || 'Schedule Item',
      description: itemData.description || '',
      badge_text: itemData.badge_text || 'MILESTONE',
      badge_color: itemData.badge_color || 'indigo',
      display_order: Number(itemData.display_order || 0),
      is_active: itemData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('schedule_items')
          .insert(itemRecord)
          .select('*')
          .single();
        if (!error && data) return data;
        if (error) console.warn('[DatabaseService] createScheduleItem live error:', error.message);
      } catch (err: any) {
        console.warn('[DatabaseService] createScheduleItem live insert error:', err.message);
      }
    }

    const fallbackItem = {
      id: itemData.id || crypto.randomUUID(),
      ...itemRecord,
    };
    mockStorage.scheduleItems.push(fallbackItem);
    return fallbackItem;
  }

  async updateScheduleItem(id: string, updates: Record<string, any>) {
    this.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('schedule_items')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (!error && data) return data;
      } catch (err: any) {
        console.warn('[DatabaseService] updateScheduleItem live error:', err.message);
      }
    }

    const item = (mockStorage.scheduleItems as any[]).find((i) => i.id === id);
    if (!item) throw new Error(`Schedule item '${id}' not found`);
    Object.assign(item, updatePayload);
    return item;
  }

  async deleteScheduleItem(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        const { error } = await this.client.from('schedule_items').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deleteScheduleItem live error:', err.message);
      }
    }

    const index = (mockStorage.scheduleItems as any[]).findIndex((i) => i.id === id);
    if (index !== -1) {
      mockStorage.scheduleItems.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // PRIZES & AWARDS MANAGEMENT
  // ==========================================================================

  async getPrizes(editionSlug: string, all = false) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        let query = this.client
          .from('prizes')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('display_order', { ascending: true });
        if (!all) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) return data;
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase prizes query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Prizes fallback error:', err.message);
      }
    }
    return (mockStorage.prizes as any[])
      .filter((p) => p.edition_slug === editionSlug && (all || p.is_active))
      .sort((a, b) => a.display_order - b.display_order);
  }

  async createPrize(editionSlug: string, prizeData: Record<string, any>) {
    this.assertCanExecute();
    const prizeRecord: Record<string, any> = {
      ...(prizeData.id && isUUID(prizeData.id) ? { id: prizeData.id } : {}),
      edition_slug: editionSlug,
      category: prizeData.category || 'podium',
      rank_or_title: prizeData.rank_or_title || 'Award Category',
      cash_amount: prizeData.cash_amount || 'Spot Cheque Cash Prize',
      perks: Array.isArray(prizeData.perks) ? prizeData.perks : [],
      icon_or_emoji: prizeData.icon_or_emoji || '🏆',
      sponsor_partner: prizeData.sponsor_partner || null,
      is_spot_cheque: prizeData.is_spot_cheque !== false,
      has_internship: prizeData.has_internship === true,
      display_order: Number(prizeData.display_order || 0),
      is_active: prizeData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('prizes')
          .insert(prizeRecord)
          .select('*')
          .single();
        if (!error && data) return data;
        if (error) console.warn('[DatabaseService] createPrize live error:', error.message);
      } catch (err: any) {
        console.warn('[DatabaseService] createPrize live error:', err.message);
      }
    }

    const fallbackPrize = {
      id: prizeData.id || crypto.randomUUID(),
      ...prizeRecord,
    };
    mockStorage.prizes.push(fallbackPrize);
    return fallbackPrize;
  }

  async updatePrize(id: string, updates: Record<string, any>) {
    this.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('prizes')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (!error && data) return data;
      } catch (err: any) {
        console.warn('[DatabaseService] updatePrize live error:', err.message);
      }
    }

    const prize = (mockStorage.prizes as any[]).find((p) => p.id === id);
    if (!prize) throw new Error(`Prize '${id}' not found`);
    Object.assign(prize, updatePayload);
    return prize;
  }

  async deletePrize(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        const { error } = await this.client.from('prizes').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deletePrize live error:', err.message);
      }
    }

    const index = (mockStorage.prizes as any[]).findIndex((p) => p.id === id);
    if (index !== -1) {
      mockStorage.prizes.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // SPONSORS & PARTNERS MANAGEMENT
  // ==========================================================================

  async getSponsors(editionSlug: string, all = false) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      let query = this.client
        .from('sponsors')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('display_order', { ascending: true });
      if (!all) {
        const now = new Date().toISOString();
        query = query
          .eq('is_active', true)
          .eq('is_confirmed', true)
          .eq('is_approved', true)
          .or(`published_from.is.null,published_from.lte.${now}`)
          .or(`published_until.is.null,published_until.gte.${now}`);
      }
      const { data, error } = await query;
      if (error) throw new Error(`Database error fetching sponsors: ${error.message}`);
      return data || [];
    }
    const now = Date.now();
    return (mockStorage.sponsors as any[])
      .filter((s) => s.edition_slug === editionSlug && (all || (
        s.is_active && s.is_confirmed && s.is_approved
        && (!s.published_from || new Date(s.published_from).getTime() <= now)
        && (!s.published_until || new Date(s.published_until).getTime() >= now)
      )))
      .sort((a, b) => a.display_order - b.display_order);
  }

  async createSponsor(editionSlug: string, sponsorData: Record<string, any>) {
    this.assertCanExecute();
    const sponsorRecord: Record<string, any> = {
      ...(sponsorData.id && isUUID(sponsorData.id) ? { id: sponsorData.id } : {}),
      edition_slug: editionSlug,
      name: sponsorData.name || 'Sponsor Name',
      tier: sponsorData.tier || 'partner',
      subtitle: sponsorData.subtitle || '',
      logo_url: sponsorData.logo_url || null,
      website_url: sponsorData.website_url || null,
      display_order: Number(sponsorData.display_order || 0),
      category: sponsorData.category || 'partner',
      is_active: sponsorData.is_active === true,
      is_confirmed: sponsorData.is_confirmed === true,
      is_approved: sponsorData.is_approved === true,
      is_featured: sponsorData.is_featured === true,
      featured_message: sponsorData.featured_message || '',
      banner_url: sponsorData.banner_url || null,
      offer_url: sponsorData.offer_url || null,
      offer_label: sponsorData.offer_label || null,
      offer_description: sponsorData.offer_description || null,
      offer_instructions: sponsorData.offer_instructions || null,
      offer_is_approved: sponsorData.offer_is_approved === true,
      published_from: sponsorData.published_from || null,
      published_until: sponsorData.published_until || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('sponsors')
        .insert(sponsorRecord)
        .select('*')
        .single();
      if (error || !data) throw new Error(`Database error creating sponsor: ${error?.message || 'No record returned'}`);
      return data;
    }

    const fallbackSponsor = {
      id: sponsorData.id || crypto.randomUUID(),
      ...sponsorRecord,
    };
    mockStorage.sponsors.push(fallbackSponsor);
    return fallbackSponsor;
  }

  async updateSponsor(id: string, updates: Record<string, any>) {
    this.assertCanExecute();
    const sanitizedUpdates = { ...updates };
    if ('subtitle' in sanitizedUpdates && (sanitizedUpdates.subtitle === null || sanitizedUpdates.subtitle === undefined)) {
      sanitizedUpdates.subtitle = '';
    }
    if ('category' in sanitizedUpdates && (sanitizedUpdates.category === null || sanitizedUpdates.category === undefined)) {
      sanitizedUpdates.category = 'partner';
    }
    if ('featured_message' in sanitizedUpdates && (sanitizedUpdates.featured_message === null || sanitizedUpdates.featured_message === undefined)) {
      sanitizedUpdates.featured_message = '';
    }
    const updatePayload = {
      ...sanitizedUpdates,
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('sponsors')
        .update(updatePayload)
        .eq('id', id)
        .select('*')
        .single();
      if (error || !data) throw new Error(`Database error updating sponsor: ${error?.message || 'No record returned'}`);
      return data;
    }

    const sponsor = (mockStorage.sponsors as any[]).find((s) => s.id === id);
    if (!sponsor) throw new Error(`Sponsor '${id}' not found`);
    Object.assign(sponsor, updatePayload);
    return sponsor;
  }

  async deleteSponsor(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client.from('sponsors').delete().eq('id', id);
      if (error) throw new Error(`Database error deleting sponsor: ${error.message}`);
      return true;
    }

    const index = (mockStorage.sponsors as any[]).findIndex((s) => s.id === id);
    if (index !== -1) {
      mockStorage.sponsors.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // PUBLIC INQUIRIES
  // ==========================================================================

  async createPublicInquiry(params: {
    editionSlug: string;
    inquiryType: 'contact' | 'sponsorship';
    name: string;
    organization?: string | null;
    email: string;
    phone?: string | null;
    subject?: string | null;
    message: string;
    sponsorshipTier?: string | null;
  }) {
    this.assertCanExecute();
    const inquiry = {
      edition_slug: params.editionSlug,
      inquiry_type: params.inquiryType,
      name: params.name,
      organization: params.organization || null,
      email: params.email,
      phone: params.phone || null,
      subject: params.subject || null,
      message: params.message,
      sponsorship_tier: params.sponsorshipTier || null,
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('public_inquiries')
        .insert(inquiry)
        .select('*')
        .single();
      if (error || !data) throw new Error(`Database error creating inquiry: ${error?.message || 'No record returned'}`);
      return data;
    }

    const record = {
      id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ...inquiry,
      status: 'new',
      created_at: new Date().toISOString(),
    };
    const inquiries = ((mockStorage as any).publicInquiries ||= []);
    inquiries.push(record);
    return record;
  }

  async getPublicInquiries(editionSlug: string, inquiryType?: 'contact' | 'sponsorship') {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      let query = this.client
        .from('public_inquiries')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (inquiryType) query = query.eq('inquiry_type', inquiryType);
      const { data, error } = await query;
      if (error) throw new Error(`Database error fetching inquiries: ${error.message}`);
      return data || [];
    }

    return (((mockStorage as any).publicInquiries || []) as any[])
      .filter((inquiry) => inquiry.edition_slug === editionSlug && (!inquiryType || inquiry.inquiry_type === inquiryType))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  // ==========================================================================
  // RULES & POLICIES MANAGEMENT
  // ==========================================================================

  async getRules(editionSlug: string, all = false) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        let query = this.client
          .from('rules')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('display_order', { ascending: true });
        if (!all) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) return data;
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase rules query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Rules fallback error:', err.message);
      }
    }
    return (mockStorage.rules as any[])
      .filter((r) => r.edition_slug === editionSlug && (all || r.is_active))
      .sort((a, b) => a.display_order - b.display_order);
  }

  async createRule(editionSlug: string, ruleData: Record<string, any>) {
    this.assertCanExecute();
    const ruleRecord: Record<string, any> = {
      ...(ruleData.id && isUUID(ruleData.id) ? { id: ruleData.id } : {}),
      edition_slug: editionSlug,
      section_number: String(ruleData.section_number || '01').padStart(2, '0'),
      section_title: ruleData.section_title || 'Rulebook Section',
      category: ruleData.category || 'general',
      accent_color: ruleData.accent_color || 'indigo',
      bullet_points: Array.isArray(ruleData.bullet_points) ? ruleData.bullet_points : [],
      display_order: Number(ruleData.display_order || 0),
      is_active: ruleData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('rules')
          .insert(ruleRecord)
          .select('*')
          .single();
        if (!error && data) return data;
        if (error) console.warn('[DatabaseService] createRule live error:', error.message);
      } catch (err: any) {
        console.warn('[DatabaseService] createRule live error:', err.message);
      }
    }

    const fallbackRule = {
      id: ruleData.id || crypto.randomUUID(),
      ...ruleRecord,
    };
    mockStorage.rules.push(fallbackRule);
    return fallbackRule;
  }

  async updateRule(id: string, updates: Record<string, any>) {
    this.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('rules')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (!error && data) return data;
      } catch (err: any) {
        console.warn('[DatabaseService] updateRule live error:', err.message);
      }
    }

    const rule = (mockStorage.rules as any[]).find((r) => r.id === id);
    if (!rule) throw new Error(`Rule '${id}' not found`);
    Object.assign(rule, updatePayload);
    return rule;
  }

  async deleteRule(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        const { error } = await this.client.from('rules').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deleteRule live error:', err.message);
      }
    }

    const index = (mockStorage.rules as any[]).findIndex((r) => r.id === id);
    if (index !== -1) {
      mockStorage.rules.splice(index, 1);
      return true;
    }
    return false;
  }

  // ==========================================================================
  // ANNOUNCEMENTS & TICKER MANAGEMENT
  // ==========================================================================

  async getAnnouncements(editionSlug: string, all = false) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        let query = this.client
          .from('announcements')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('created_at', { ascending: false });
        if (!all) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) return data;
        if (error && error.code !== 'PGRST205') {
          console.warn('[DatabaseService] Supabase announcements query error:', error.message);
        }
      } catch (err: any) {
        console.warn('[DatabaseService] Announcements fallback error:', err.message);
      }
    }
    return (mockStorage.announcements as any[])
      .filter((a) => a.edition_slug === editionSlug && (all || a.is_active))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async createAnnouncement(editionSlug: string, annData: Record<string, any>) {
    this.assertCanExecute();
    const annRecord: Record<string, any> = {
      ...(annData.id && isUUID(annData.id) ? { id: annData.id } : {}),
      edition_slug: editionSlug,
      message: annData.message || 'Announcement Message',
      type: annData.type || 'ticker',
      severity: annData.severity || 'info',
      target_audience: annData.target_audience || 'all',
      action_url: annData.action_url || null,
      action_text: annData.action_text || null,
      is_active: annData.is_active !== false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('announcements')
          .insert(annRecord)
          .select('*')
          .single();
        if (!error && data) return data;
        if (error) console.warn('[DatabaseService] createAnnouncement live error:', error.message);
      } catch (err: any) {
        console.warn('[DatabaseService] createAnnouncement live error:', err.message);
      }
    }

    const fallbackAnn = {
      id: annData.id || crypto.randomUUID(),
      ...annRecord,
    };
    mockStorage.announcements.push(fallbackAnn);
    return fallbackAnn;
  }

  async updateAnnouncement(id: string, updates: Record<string, any>) {
    this.assertCanExecute();
    const updatePayload = {
      ...updates,
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { data, error } = await this.client
          .from('announcements')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (!error && data) return data;
      } catch (err: any) {
        console.warn('[DatabaseService] updateAnnouncement live error:', err.message);
      }
    }

    const ann = (mockStorage.announcements as any[]).find((a) => a.id === id);
    if (!ann) throw new Error(`Announcement '${id}' not found`);
    Object.assign(ann, updatePayload);
    return ann;
  }

  async deleteAnnouncement(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      try {
        const { error } = await this.client.from('announcements').delete().eq('id', id);
        if (!error) return true;
      } catch (err: any) {
        console.warn('[DatabaseService] deleteAnnouncement live error:', err.message);
      }
    }

    const index = (mockStorage.announcements as any[]).findIndex((a) => a.id === id);
    if (index !== -1) {
      mockStorage.announcements.splice(index, 1);
      return true;
    }
    return false;
  }

  // ============================================================================
  // Live Presentation & Participant Peer Ranking
  // ============================================================================

  async getActivePresentation(userId: string, userEmail: string, editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    const rankingConfig = config.presentation_ranking_config || {
      mode: 'single',
      scale_min: 1,
      scale_max: 10,
      allow_feedback: true,
      criteria: [{ key: 'overall', label: 'Overall Project Rating', max: 10 }],
    };

    const isEnabled = Boolean(config.presentation_ranking_enabled);
    const isPublished = Boolean(config.presentation_rankings_published);
    const presentingTeamId = config.presenting_team_id || null;

    const userTeam = await this.getTeamForUser(userId, userEmail, 'id, team_name, status');
    const isSelf = Boolean(userTeam && presentingTeamId && userTeam.id === presentingTeamId);

    if (!isEnabled || !presentingTeamId) {
      return {
        enabled: false,
        published: isPublished,
        isSelf: false,
        userTeamId: userTeam?.id || null,
        presenting: null,
        config: rankingConfig,
        myRanking: null,
      };
    }

    let presentingTeam: any = null;
    let presentingSubmission: any = null;

    if (this.isLive && this.client) {
      const { data: teamData } = await this.client
        .from('teams')
        .select('id, team_name, problem_statement_title, solution_medium, submissions(*)')
        .eq('id', presentingTeamId)
        .maybeSingle();
      if (teamData) {
        presentingTeam = teamData;
        presentingSubmission = teamData.submissions?.[0] || null;
      }
    } else {
      presentingTeam = mockStorage.teams.find((t: any) => t.id === presentingTeamId) || null;
      presentingSubmission = (presentingTeam?.submissions?.[0] || (mockStorage.submissions as any[]).find((s) => s.team_id === presentingTeamId)) || null;
    }

    let myRanking: any = null;
    if (this.isLive && this.client) {
      const { data: rankData } = await this.client
        .from('squad_presentation_rankings')
        .select('scores, total_score, feedback')
        .eq('presenting_team_id', presentingTeamId)
        .eq('ranking_user_id', userId)
        .maybeSingle();
      if (rankData) {
        myRanking = {
          scores: rankData.scores,
          totalScore: Number(rankData.total_score),
          feedback: rankData.feedback || '',
        };
      }
    } else {
      const rankData = (mockStorage.presentationRankings as any[]).find(
        (r) => r.presenting_team_id === presentingTeamId && r.ranking_user_id === userId
      );
      if (rankData) {
        myRanking = {
          scores: rankData.scores,
          totalScore: Number(rankData.total_score),
          feedback: rankData.feedback || '',
        };
      }
    }

    return {
      enabled: true,
      published: isPublished,
      isSelf,
      userTeamId: userTeam?.id || null,
      presenting: presentingTeam ? {
        id: presentingTeam.id,
        teamName: presentingTeam.team_name,
        problemStatement: presentingTeam.problem_statement_title,
        medium: presentingTeam.solution_medium,
        submission: presentingSubmission ? {
          title: presentingSubmission.title,
          summary: presentingSubmission.summary,
          githubUrl: presentingSubmission.github_url,
          liveDemoUrl: presentingSubmission.live_demo_url,
          demoVideoUrl: presentingSubmission.demo_video_url,
          techStack: presentingSubmission.tech_stack,
        } : null,
      } : null,
      config: rankingConfig,
      myRanking,
    };
  }

  async submitParticipantPresentationRanking(params: {
    userId: string;
    userEmail: string;
    editionSlug: string;
    stageId?: string;
    scores: Record<string, number>;
    feedback?: string;
  }) {
    this.assertCanExecute();
    const config = await this.getEventConfig(params.editionSlug);
    if (!config.presentation_ranking_enabled || !config.presenting_team_id) {
      throw new Error('No presentation is currently open for ranking.');
    }

    const userTeam = await this.getTeamForUser(params.userId, params.userEmail, 'id, team_name, status');
    if (!userTeam) {
      throw new Error('Only participants of registered squads can evaluate presentations.');
    }
    if (userTeam.id === config.presenting_team_id) {
      throw new Error('You cannot rank your own squad.');
    }

    const rankingConfig = config.presentation_ranking_config || {
      mode: 'single',
      scale_min: 1,
      scale_max: 10,
      criteria: [{ key: 'overall', max: 10 }],
    };

    const min = Number(rankingConfig.scale_min || 1);
    const max = Number(rankingConfig.scale_max || 10);
    const criteriaList = Array.isArray(rankingConfig.criteria) && rankingConfig.criteria.length > 0
      ? rankingConfig.criteria
      : [{ key: 'overall', max }];

    let sum = 0;
    for (const c of criteriaList) {
      const val = params.scores[c.key];
      if (typeof val !== 'number' || isNaN(val) || val < min || val > (c.max || max)) {
        throw new Error(`Score for "${c.label || c.key}" must be between ${min} and ${c.max || max}.`);
      }
      sum += val;
    }
    const totalScore = Number((sum / criteriaList.length).toFixed(2));
    const feedbackClean = params.feedback?.trim() || null;

    if (this.isLive && this.client) {
      const payload = {
        edition_slug: params.editionSlug,
        presenting_team_id: config.presenting_team_id,
        stage_id: params.stageId || null,
        ranking_team_id: userTeam.id,
        ranking_user_id: params.userId,
        scores: params.scores,
        total_score: totalScore,
        feedback: feedbackClean,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await this.client
        .from('squad_presentation_rankings')
        .upsert(payload, { onConflict: 'presenting_team_id,ranking_user_id' })
        .select()
        .single();
      if (error) throw new Error(`Database error submitting presentation ranking: ${error.message}`);
      return { success: true, totalScore, ranking: data };
    }

    const existingIdx = (mockStorage.presentationRankings as any[]).findIndex(
      (r) => r.presenting_team_id === config.presenting_team_id && r.ranking_user_id === params.userId
    );
    const entry = {
      id: existingIdx >= 0 ? (mockStorage.presentationRankings as any[])[existingIdx].id : `rank_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      edition_slug: params.editionSlug,
      presenting_team_id: config.presenting_team_id,
      stage_id: params.stageId || null,
      ranking_team_id: userTeam.id,
      ranking_user_id: params.userId,
      scores: params.scores,
      total_score: totalScore,
      feedback: feedbackClean,
      created_at: existingIdx >= 0 ? (mockStorage.presentationRankings as any[])[existingIdx].created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      (mockStorage.presentationRankings as any[])[existingIdx] = entry;
    } else {
      (mockStorage.presentationRankings as any[]).push(entry);
    }

    return { success: true, totalScore, ranking: entry };
  }

  async getPublishedPresentationResults(editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    if (!config.presentation_rankings_published) {
      return { published: false, results: [] };
    }

    let allRankings: any[] = [];
    let allTeams: any[] = [];

    if (this.isLive && this.client) {
      const { data: rankData } = await this.client
        .from('squad_presentation_rankings')
        .select('presenting_team_id, scores, total_score')
        .eq('edition_slug', editionSlug);
      allRankings = rankData || [];

      const { data: teamData } = await this.client
        .from('teams')
        .select('id, team_name, problem_statement_title, solution_medium')
        .eq('edition_slug', editionSlug);
      allTeams = teamData || [];
    } else {
      allRankings = (mockStorage.presentationRankings as any[]).filter((r) => r.edition_slug === editionSlug);
      allTeams = mockStorage.teams.filter((t: any) => t.edition_slug === editionSlug);
    }

    const teamMap = new Map<string, any>();
    for (const t of allTeams) {
      teamMap.set(t.id, t);
    }

    const grouped: Record<string, { totalScores: number[]; scoresByCriteria: Record<string, number[]> }> = {};
    for (const r of allRankings) {
      if (!grouped[r.presenting_team_id]) {
        grouped[r.presenting_team_id] = { totalScores: [], scoresByCriteria: {} };
      }
      grouped[r.presenting_team_id].totalScores.push(Number(r.total_score));
      if (r.scores && typeof r.scores === 'object') {
        for (const [key, val] of Object.entries(r.scores)) {
          if (!grouped[r.presenting_team_id].scoresByCriteria[key]) {
            grouped[r.presenting_team_id].scoresByCriteria[key] = [];
          }
          grouped[r.presenting_team_id].scoresByCriteria[key].push(Number(val));
        }
      }
    }

    const results = Object.entries(grouped).map(([teamId, data]) => {
      const team = teamMap.get(teamId);
      const avgScore = Number(
        (data.totalScores.reduce((a, b) => a + b, 0) / data.totalScores.length).toFixed(2)
      );
      const criteriaAverages: Record<string, number> = {};
      for (const [key, list] of Object.entries(data.scoresByCriteria)) {
        criteriaAverages[key] = Number((list.reduce((a, b) => a + b, 0) / list.length).toFixed(2));
      }

      return {
        teamId,
        teamName: team?.team_name || 'Squad',
        problemStatement: team?.problem_statement_title || '',
        medium: team?.solution_medium || 'hybrid',
        ballotCount: data.totalScores.length,
        finalScore: avgScore,
        criteriaAverages,
      };
    });

    results.sort((a, b) => b.finalScore - a.finalScore);
    const rankedResults = results.map((item, idx) => ({
      rank: idx + 1,
      ...item,
    }));

    return { published: true, results: rankedResults };
  }

  async getAdminPresentationOverview(editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    const presentingTeamId = config.presenting_team_id || null;

    let confirmedTeams: any[] = [];
    let allParticipants: any[] = [];
    let rankingsForCurrent: any[] = [];
    let allRankings: any[] = [];

    if (this.isLive && this.client) {
      const { data: teamsData } = await this.client
        .from('teams')
        .select('id, team_name, problem_statement_title, solution_medium, status')
        .eq('edition_slug', editionSlug)
        .order('team_name', { ascending: true });
      confirmedTeams = teamsData || [];

      const { data: participantsData } = await this.client
        .from('participants')
        .select('id, team_id');
      allParticipants = participantsData || [];

      if (presentingTeamId) {
        const { data: rankData } = await this.client
          .from('squad_presentation_rankings')
          .select('scores, total_score')
          .eq('presenting_team_id', presentingTeamId);
        rankingsForCurrent = rankData || [];
      }

      const { data: allRankData } = await this.client
        .from('squad_presentation_rankings')
        .select('presenting_team_id, total_score')
        .eq('edition_slug', editionSlug);
      allRankings = allRankData || [];
    } else {
      confirmedTeams = mockStorage.teams
        .filter((t: any) => t.edition_slug === editionSlug)
        .map((t: any) => ({
          id: t.id,
          team_name: t.team_name,
          problem_statement_title: t.problem_statement_title,
          solution_medium: t.solution_medium,
          status: t.status,
        }));
      allParticipants = mockStorage.participants;
      if (presentingTeamId) {
        rankingsForCurrent = (mockStorage.presentationRankings as any[]).filter(
          (r) => r.presenting_team_id === presentingTeamId
        );
      }
      allRankings = (mockStorage.presentationRankings as any[]).filter((r) => r.edition_slug === editionSlug);
    }

    const presentingTeam = presentingTeamId
      ? confirmedTeams.find((t) => t.id === presentingTeamId) || null
      : null;

    const eligibleParticipants = allParticipants.filter(
      (p) => !presentingTeamId || p.team_id !== presentingTeamId
    );

    const ballotCount = rankingsForCurrent.length;
    const avgScore = ballotCount > 0
      ? Number(
        (
          rankingsForCurrent.reduce((sum, r) => sum + Number(r.total_score), 0) / ballotCount
        ).toFixed(2)
      )
      : null;

    const criteriaAverages: Record<string, number> = {};
    if (ballotCount > 0) {
      const tally: Record<string, number[]> = {};
      for (const r of rankingsForCurrent) {
        if (r.scores && typeof r.scores === 'object') {
          for (const [k, v] of Object.entries(r.scores)) {
            if (!tally[k]) tally[k] = [];
            tally[k].push(Number(v));
          }
        }
      }
      for (const [k, list] of Object.entries(tally)) {
        criteriaAverages[k] = Number((list.reduce((a, b) => a + b, 0) / list.length).toFixed(2));
      }
    }

    const teamSummaryMap: Record<string, { ballots: number; sumScore: number }> = {};
    for (const r of allRankings) {
      if (!teamSummaryMap[r.presenting_team_id]) {
        teamSummaryMap[r.presenting_team_id] = { ballots: 0, sumScore: 0 };
      }
      teamSummaryMap[r.presenting_team_id].ballots += 1;
      teamSummaryMap[r.presenting_team_id].sumScore += Number(r.total_score);
    }

    const allTeamsSummary = Object.entries(teamSummaryMap).map(([teamId, d]) => {
      const t = confirmedTeams.find((team) => team.id === teamId);
      return {
        teamId,
        teamName: t?.team_name || 'Squad',
        problemStatement: t?.problem_statement_title || '',
        ballotCount: d.ballots,
        averageScore: Number((d.sumScore / d.ballots).toFixed(2)),
      };
    });

    return {
      enabled: Boolean(config.presentation_ranking_enabled),
      published: Boolean(config.presentation_rankings_published),
      presentingTeamId,
      presentingTeam,
      config: config.presentation_ranking_config || {
        mode: 'single',
        scale_min: 1,
        scale_max: 10,
        allow_feedback: true,
        criteria: [{ key: 'overall', label: 'Overall Project Rating', max: 10 }],
      },
      confirmedTeams,
      currentStats: {
        ballotCount,
        eligibleVoterCount: eligibleParticipants.length,
        averageScore: avgScore,
        criteriaAverages,
      },
      allTeamsSummary,
    };
  }

  // ============================================================================
  // Multi-Venue & Multi-Stage Presentations & Stage Jury
  // ============================================================================

  async listPresentationStages(editionSlug: string) {
    this.assertCanExecute();
    let stages: any[] = [];
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('presentation_stages')
        .select(`
          *,
          current_team:current_team_id(id, team_name, problem_statement_title, solution_medium),
          stage_judges(judge_id, profile:judge_id(id, full_name, email))
        `)
        .eq('edition_slug', editionSlug)
        .order('display_order', { ascending: true });
      if (error) throw new Error(`Database error listing stages: ${error.message}`);
      stages = data || [];
    } else {
      stages = (mockStorage.presentationStages as any[])
        .filter((s) => s.edition_slug === editionSlug)
        .map((s) => {
          const currentTeam = s.current_team_id
            ? mockStorage.teams.find((t: any) => t.id === s.current_team_id) || null
            : null;
          const assignedJudges = (mockStorage.stageJudges as any[])
            .filter((sj) => sj.stage_id === s.id)
            .map((sj) => {
              const prof = mockStorage.profiles.find((p: any) => p.id === sj.judge_id) || {
                id: sj.judge_id,
                full_name: 'Judge',
                email: 'judge@vayuthon.org',
              };
              return { judge_id: sj.judge_id, profile: prof };
            });
          return {
            ...s,
            current_team: currentTeam,
            stage_judges: assignedJudges,
          };
        });
    }
    return stages;
  }

  async createPresentationStage(editionSlug: string, input: {
    name: string;
    venueName: string;
    trackTheme?: string;
    displayOrder?: number;
  }) {
    this.assertCanExecute();
    const stageData = {
      edition_slug: editionSlug,
      name: input.name,
      venue_name: input.venueName,
      track_theme: input.trackTheme || null,
      display_order: input.displayOrder || 1,
      status: 'IDLE',
      current_team_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('presentation_stages')
        .insert(stageData)
        .select()
        .single();
      if (error) throw new Error(`Database error creating stage: ${error.message}`);
      return data;
    }

    const newStage = {
      id: `stage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...stageData,
    };
    (mockStorage.presentationStages as any[]).push(newStage);
    return newStage;
  }

  async updatePresentationStage(stageId: string, input: {
    name?: string;
    venueName?: string;
    trackTheme?: string | null;
    currentTeamId?: string | null;
    status?: 'IDLE' | 'LIVE' | 'PAUSED' | 'CONCLUDED';
    displayOrder?: number;
    judgeIds?: string[];
  }) {
    this.assertCanExecute();
    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (input.name !== undefined) updates.name = input.name;
    if (input.venueName !== undefined) updates.venue_name = input.venueName;
    if (input.trackTheme !== undefined) updates.track_theme = input.trackTheme;
    if (input.status !== undefined) updates.status = input.status;
    if (input.displayOrder !== undefined) updates.display_order = input.displayOrder;
    if (input.currentTeamId !== undefined) {
      updates.current_team_id = input.currentTeamId;
      updates.presentation_started_at = input.currentTeamId ? new Date().toISOString() : null;
      if (input.currentTeamId && !input.status) {
        updates.status = 'LIVE';
      } else if (!input.currentTeamId && !input.status) {
        updates.status = 'IDLE';
      }
    }

    let updatedStage: any = null;
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('presentation_stages')
        .update(updates)
        .eq('id', stageId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating stage: ${error.message}`);
      updatedStage = data;

      if (Array.isArray(input.judgeIds)) {
        await this.client.from('stage_judges').delete().eq('stage_id', stageId);
        if (input.judgeIds.length > 0) {
          const rows = input.judgeIds.map((jid) => ({ stage_id: stageId, judge_id: jid }));
          await this.client.from('stage_judges').insert(rows);
        }
      }
    } else {
      const idx = (mockStorage.presentationStages as any[]).findIndex((s) => s.id === stageId);
      if (idx === -1) throw new Error('Stage not found');
      mockStorage.presentationStages[idx] = {
        ...(mockStorage.presentationStages[idx] as any),
        ...updates,
      };
      updatedStage = mockStorage.presentationStages[idx];

      if (Array.isArray(input.judgeIds)) {
        mockStorage.stageJudges = (mockStorage.stageJudges as any[]).filter(
          (sj) => sj.stage_id !== stageId
        );
        for (const jid of input.judgeIds) {
          (mockStorage.stageJudges as any[]).push({
            id: `sj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            stage_id: stageId,
            judge_id: jid,
          });
        }
      }
    }

    return updatedStage;
  }

  async deletePresentationStage(stageId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client.from('presentation_stages').delete().eq('id', stageId);
      if (error) throw new Error(`Database error deleting stage: ${error.message}`);
      return true;
    }
    const idx = (mockStorage.presentationStages as any[]).findIndex((s) => s.id === stageId);
    if (idx >= 0) {
      mockStorage.presentationStages.splice(idx, 1);
      mockStorage.stageJudges = (mockStorage.stageJudges as any[]).filter((sj) => sj.stage_id !== stageId);
      return true;
    }
    return false;
  }

  async getJudgeStageAssignment(judgeId: string, editionSlug: string) {
    this.assertCanExecute();
    const stages = await this.listPresentationStages(editionSlug);
    const assignedStages = stages.filter((st: any) =>
      st.stage_judges?.some((sj: any) => sj.judge_id === judgeId)
    );
    return {
      allStages: stages,
      assignedStages,
      primaryStage: assignedStages[0] || stages[0] || null,
    };
  }

  async getMasterPresentationScoreSheet(editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    const { round } = await this.juryWorkflow().context(editionSlug, config.status);
    const stages = await this.listPresentationStages(editionSlug);
    let allEvaluations: any[] = [];
    let allPeerRankings: any[] = [];
    let confirmedTeams: any[] = [];

    if (this.isLive && this.client) {
      const { data: tData } = await this.client
        .from('teams')
        .select('id, team_name, problem_statement_title, solution_medium, status')
        .eq('edition_slug', editionSlug)
        .in('status', ['confirmed', 'checked_in']);
      confirmedTeams = tData || [];

      const { data: evData } = await this.client
        .from('evaluations')
        .select('id, team_id, judge_id, total_score, score_innovation, score_feasibility, score_impact, score_presentation, stage_id, private_feedback')
        .eq('edition_slug', editionSlug).eq('round_id', round.id).eq('status', 'submitted');
      allEvaluations = evData || [];

      const { data: prData } = await this.client
        .from('squad_presentation_rankings')
        .select('id, presenting_team_id, ranking_user_id, total_score, scores, stage_id')
        .eq('edition_slug', editionSlug);
      allPeerRankings = prData || [];
    } else {
      confirmedTeams = (mockStorage.teams as any[]).filter(
        (t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status)
      );
      allEvaluations = (mockStorage.evaluations as any[]).filter((e) => e.edition_slug === editionSlug && e.round_id === round.id && e.status === 'submitted');
      allPeerRankings = (mockStorage.presentationRankings as any[]).filter((r) => r.edition_slug === editionSlug);
    }

    const masterSheet = confirmedTeams.map((team) => {
      const teamEvals = allEvaluations.filter((e) => e.team_id === team.id);
      const teamPeers = allPeerRankings.filter((p) => p.presenting_team_id === team.id);

      const juryCount = teamEvals.length;
      const juryTotal = juryCount > 0
        ? Number((teamEvals.reduce((s, e) => s + Number(e.total_score), 0) / juryCount).toFixed(2))
        : null;

      const peerCount = teamPeers.length;
      const peerAvg = peerCount > 0
        ? Number((teamPeers.reduce((s, p) => s + Number(p.total_score), 0) / peerCount).toFixed(2))
        : null;

      const stageInfo = stages.find((st: any) =>
        teamEvals.some((e) => e.stage_id === st.id) || teamPeers.some((p) => p.stage_id === st.id)
      ) || null;

      return {
        roundKind: round.kind,
        teamId: team.id,
        teamName: team.team_name,
        problemStatement: team.problem_statement_title,
        medium: team.solution_medium,
        stage: stageInfo ? { id: stageInfo.id, name: stageInfo.name, venue: stageInfo.venue_name } : null,
        juryMetrics: {
          evaluationsCount: juryCount,
          averageTotal: juryTotal,
          scores: teamEvals.map((e) => ({
            judgeId: e.judge_id,
            total: Number(e.total_score),
            innovation: Number(e.score_innovation),
            feasibility: Number(e.score_feasibility),
            impact: Number(e.score_impact),
            presentation: Number(e.score_presentation),
          })),
        },
        peerMetrics: {
          ballotCount: peerCount,
          averageScore: peerAvg,
        },
      };
    });

    return {
      editionSlug,
      round,
      stages,
      masterSheet,
    };
  }

  async listJudgesWithExpertise(editionSlug: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('profiles')
        .select('id, email, full_name, role, organization, expertise_domains')
        .eq('role', 'judge')
        .order('full_name', { ascending: true });
      if (error) throw new Error(`Database error listing judges: ${error.message}`);
      return (data || []).map((j: any) => ({
        id: j.id,
        email: j.email,
        fullName: j.full_name,
        organization: j.organization,
        expertiseDomains: j.expertise_domains || [],
      }));
    }

    return (mockStorage.profiles as any[])
      .filter((p) => p.role === 'judge')
      .map((p) => ({
        id: p.id,
        email: p.email,
        fullName: p.full_name,
        organization: p.organization,
        expertiseDomains: p.expertise_domains || [],
      }));
  }

  async updateJudgeExpertise(judgeId: string, domains: string[]) {
    this.assertCanExecute();
    const cleanDomains = domains.map((d) => d.trim().toLowerCase()).filter(Boolean);
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('profiles')
        .update({ expertise_domains: cleanDomains, updated_at: new Date().toISOString() })
        .eq('id', judgeId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating judge expertise: ${error.message}`);
      return data;
    }

    const profile = mockStorage.profiles.find((p: any) => p.id === judgeId) as any;
    if (!profile) throw new Error(`Judge profile '${judgeId}' not found.`);
    profile.expertise_domains = cleanDomains;
    profile.updated_at = new Date().toISOString();
    return profile;
  }

  async updateSquadDomains(teamId: string, data: { tableNumber?: string; domainTags: string[] }) {
    this.assertCanExecute();
    const cleanTags = data.domainTags.map((t) => t.trim().toLowerCase()).filter(Boolean);
    const updatePayload: Record<string, any> = {
      domain_tags: cleanTags,
      updated_at: new Date().toISOString(),
    };
    if (data.tableNumber !== undefined) {
      updatePayload.table_number = data.tableNumber.trim();
    }

    if (this.isLive && this.client) {
      const { data: team, error } = await this.client
        .from('teams')
        .update(updatePayload)
        .eq('id', teamId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating squad domains: ${error.message}`);
      return team;
    }

    const team = mockStorage.teams.find((t: any) => t.id === teamId) as any;
    if (!team) throw new Error(`Squad '${teamId}' not found.`);
    if (data.tableNumber !== undefined) {
      team.table_number = data.tableNumber.trim();
    }
    team.domain_tags = cleanTags;
    team.updated_at = new Date().toISOString();
    return team;
  }

  async autoAssignDomainJudges(
    editionSlug: string,
    options: { minJudgesPerSquad?: number; allowGeneralistFallback?: boolean; maxWorkloadPerJudge?: number } = {},
    adminId: string
  ) {
    this.assertCanExecute();
    const minJudges = options.minJudgesPerSquad ?? 2;
    const allowFallback = options.allowGeneralistFallback ?? true;

    // 1. Fetch eligible squads
    let squads: SquadRecord[] = [];
    let judges: DomainJudge[] = [];
    let existingAssignments: Array<{ teamId: string; staffId: string }> = [];

    if (this.isLive && this.client) {
      const { data: tData } = await this.client
        .from('teams')
        .select(`
          id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags,
          captain_email,
          participants(email, college)
        `)
        .eq('edition_slug', editionSlug)
        .in('status', ['confirmed', 'checked_in']);
      squads = (tData || []).map((t: any) => ({
        id: t.id,
        teamName: t.team_name,
        problemStatementTitle: t.problem_statement_title,
        solutionMedium: t.solution_medium,
        status: t.status,
        tableNumber: t.table_number,
        domainTags: t.domain_tags || [],
        captainEmail: t.captain_email,
        participants: t.participants || [],
      }));

      const { data: jData } = await this.client
        .from('profiles')
        .select('id, email, full_name, organization, expertise_domains')
        .eq('role', 'judge');
      judges = (jData || []).map((j: any) => ({
        id: j.id,
        email: j.email,
        fullName: j.full_name,
        organization: j.organization,
        expertiseDomains: j.expertise_domains || [],
      }));

      const { data: aData } = await this.client
        .from('team_staff_assignments')
        .select('team_id, staff_id')
        .eq('assignment_type', 'jury');
      existingAssignments = (aData || []).map((a: any) => ({ teamId: a.team_id, staffId: a.staff_id }));
    } else {
      squads = (mockStorage.teams as any[])
        .filter((t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status))
        .map((t) => {
          const parts = (mockStorage.participants as any[]).filter((p) => p.team_id === t.id);
          return {
            id: t.id,
            teamName: t.team_name,
            problemStatementTitle: t.problem_statement_title,
            solutionMedium: t.solution_medium,
            status: t.status,
            tableNumber: t.table_number || null,
            domainTags: t.domain_tags || [],
            captainEmail: t.captain_email,
            participants: parts.map((p) => ({ email: p.email, college: p.college })),
          };
        });

      judges = (mockStorage.profiles as any[])
        .filter((p) => p.role === 'judge')
        .map((p) => ({
          id: p.id,
          email: p.email,
          fullName: p.full_name,
          organization: p.organization,
          expertiseDomains: p.expertise_domains || [],
        }));

      existingAssignments = (mockStorage.staffAssignments as any[])
        .filter((a) => a.assignment_type === 'jury')
        .map((a) => ({ teamId: a.team_id, staffId: a.staff_id }));
    }

    const result = assignJudgesToSquads(squads, judges, existingAssignments, {
      minJudgesPerSquad: minJudges,
      allowGeneralistFallback: allowFallback,
      maxWorkloadPerJudge: options.maxWorkloadPerJudge,
    });

    // Persist new assignments
    for (const a of result.assignments) {
      await this.assignStaffToTeam(a.teamId, a.judgeId, 'jury', adminId);
    }

    return {
      success: true,
      newAssignmentsCount: result.assignments.length,
      assignments: result.assignments,
      warnings: result.warnings,
      workloads: result.workloads,
      summary: result.squadAssignmentsSummary,
    };
  }

  async getJudgingMatrix(editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    const { round, finalistIds } = await this.juryWorkflow().context(editionSlug, config.status);
    let squads: any[] = [];
    let judges: any[] = [];
    let assignments: any[] = [];
    let evaluations: any[] = [];

    if (this.isLive && this.client) {
      const { data: tData } = await this.client
        .from('teams')
        .select('id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags')
        .eq('edition_slug', editionSlug)
        .in('status', ['confirmed', 'checked_in'])
        .order('table_number', { ascending: true });
      squads = tData || [];

      const { data: jData } = await this.client
        .from('profiles')
        .select('id, email, full_name, organization, expertise_domains')
        .eq('role', 'judge');
      judges = jData || [];

      const { data: aData } = await this.client
        .from('team_staff_assignments')
        .select('team_id, staff_id')
        .eq('assignment_type', 'jury');
      assignments = aData || [];

      const { data: evData } = await this.client
        .from('evaluations')
        .select('id, team_id, judge_id, total_score, status')
        .eq('edition_slug', editionSlug).eq('round_id', round.id);
      evaluations = evData || [];
    } else {
      squads = (mockStorage.teams as any[]).filter(
        (t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status)
      );
      judges = (mockStorage.profiles as any[]).filter((p) => p.role === 'judge');
      assignments = (mockStorage.staffAssignments as any[]).filter((a) => a.assignment_type === 'jury');
      evaluations = (mockStorage.evaluations as any[]).filter((e) => e.edition_slug === editionSlug && e.round_id === round.id);
    }

    if (round.kind === 'final') { squads = squads.filter(s => finalistIds.includes(s.id)); assignments = squads.flatMap(s => round.judge_ids.map(id => ({ team_id: s.id, staff_id: id }))); }
    const matrix = squads.map((squad) => {
      const squadDomains: string[] = (squad.domain_tags || []).map((d: string) => d.toLowerCase());
      const squadAssignments = assignments.filter((a) => a.team_id === squad.id);
      const assignedJudges = squadAssignments.map((a) => {
        const j = judges.find((x) => x.id === a.staff_id);
        const jDomains: string[] = (j?.expertise_domains || []).map((d: string) => d.toLowerCase());
        const matched = squadDomains.filter((d) => jDomains.includes(d));
        const ev = evaluations.find((e) => e.team_id === squad.id && e.judge_id === a.staff_id);
        return {
          judgeId: a.staff_id,
          judgeName: j ? j.full_name : 'Unknown Judge',
          organization: j?.organization || null,
          isExpertMatch: matched.length > 0,
          matchedDomains: matched,
          evaluationStatus: ev ? ev.status : 'pending',
          score: ev && ev.status === 'submitted' ? Number(ev.total_score) : null,
        };
      });

      const completedEvals = assignedJudges.filter((aj) => aj.evaluationStatus === 'submitted').length;
      const isReady = completedEvals >= round.min_reviews;
      const warnings: string[] = [];
      if (assignedJudges.length < round.min_reviews) {
        warnings.push(`Only ${assignedJudges.length}/${round.min_reviews} judges assigned.`);
      }
      if (completedEvals < round.min_reviews) {
        warnings.push(`Only ${completedEvals}/${round.min_reviews} evaluations completed.`);
      }

      return {
        teamId: squad.id,
        teamName: squad.team_name,
        tableNumber: squad.table_number || null,
        domainTags: squad.domain_tags || [],
        assignedJudges,
        assignedCount: assignedJudges.length,
        completedCount: completedEvals,
        isReady,
        warnings,
      };
    });

    return {
      editionSlug,
      round,
      totalSquads: squads.length,
      totalJudges: judges.length,
      matrix,
    };
  }

  async getGlobalLeaderboard(editionSlug: string, roundKind: RoundKind = 'final') {
    const workflow = await this.juryWorkflow().state(editionSlug);
    const round = workflow.rounds.find(r => r.kind === roundKind)!;
    this.assertCanExecute();
    let squads: SquadRecord[] = [];
    let evaluations: EvaluationRecord[] = [];
    let peerRankings: PeerRankingRecord[] = [];

    if (this.isLive && this.client) {
      const { data: tData } = await this.client
        .from('teams')
        .select('id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags')
        .eq('edition_slug', editionSlug)
        .in('status', ['confirmed', 'checked_in']);
      squads = (tData || []).map((t: any) => ({
        id: t.id,
        teamName: t.team_name,
        problemStatementTitle: t.problem_statement_title,
        solutionMedium: t.solution_medium,
        status: t.status,
        tableNumber: t.table_number,
        domainTags: t.domain_tags || [],
      }));

      const { data: evData } = await this.client
        .from('evaluations')
        .select('*')
        .eq('edition_slug', editionSlug).eq('round_id', round.id);
      evaluations = (evData || []).map((e: any) => ({
        id: e.id,
        teamId: e.team_id,
        judgeId: e.judge_id,
        scoreInnovation: Number(e.score_innovation),
        scoreFeasibility: Number(e.score_feasibility),
        scorePresentation: Number(e.score_presentation),
        scoreImpact: Number(e.score_impact),
        totalScore: Number(e.total_score),
        status: e.status,
        stageId: e.stage_id,
        feedbackStrengths: e.feedback_strengths,
        feedbackImprovements: e.feedback_improvements,
        feedbackNextSteps: e.feedback_next_steps,
        privateFeedback: e.private_feedback,
        createdAt: e.created_at,
        updatedAt: e.updated_at,
      }));

      const { data: prData } = await this.client
        .from('squad_presentation_rankings')
        .select('*')
        .eq('edition_slug', editionSlug);
      peerRankings = (prData || []).map((p: any) => ({
        id: p.id,
        presentingTeamId: p.presenting_team_id,
        rankingUserId: p.ranking_user_id,
        totalScore: Number(p.total_score),
        stageId: p.stage_id,
      }));
    } else {
      squads = (mockStorage.teams as any[])
        .filter((t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status))
        .map((t) => ({
          id: t.id,
          teamName: t.team_name,
          problemStatementTitle: t.problem_statement_title,
          solutionMedium: t.solution_medium,
          status: t.status,
          tableNumber: t.table_number || null,
          domainTags: t.domain_tags || [],
        }));

      evaluations = (mockStorage.evaluations as any[])
        .filter((e) => e.edition_slug === editionSlug && e.round_id === round.id)
        .map((e) => ({
          id: e.id,
          teamId: e.team_id,
          judgeId: e.judge_id,
          scoreInnovation: Number(e.score_innovation),
          scoreFeasibility: Number(e.score_feasibility),
          scorePresentation: Number(e.score_presentation),
          scoreImpact: Number(e.score_impact),
          totalScore: Number(e.total_score),
          status: e.status,
          stageId: e.stage_id,
          feedbackStrengths: e.feedback_strengths,
          feedbackImprovements: e.feedback_improvements,
          feedbackNextSteps: e.feedback_next_steps,
          privateFeedback: e.private_feedback,
          createdAt: e.created_at,
          updatedAt: e.updated_at,
        }));

      peerRankings = (mockStorage.presentationRankings as any[])
        .filter((p) => p.edition_slug === editionSlug)
        .map((p) => ({
          id: p.id,
          presentingTeamId: p.presenting_team_id,
          rankingUserId: p.ranking_user_id,
          totalScore: Number(p.total_score),
          stageId: p.stage_id,
        }));
    }

    const config = await this.getEventConfig(editionSlug);
    let judges: any[] = [];
    if (this.isLive && this.client) {
      const { data: jData } = await this.client
        .from('profiles')
        .select('id, email, full_name, organization, expertise_domains')
        .eq('role', 'judge');
      judges = (jData || []).map((j: any) => ({
        id: j.id,
        email: j.email,
        fullName: j.full_name,
        organization: j.organization,
        expertiseDomains: j.expertise_domains || [],
      }));
    } else {
      judges = (mockStorage.profiles as any[])
        .filter((p) => p.role === 'judge')
        .map((j) => ({
          id: j.id,
          email: j.email,
          fullName: j.full_name,
          organization: j.organization,
          expertiseDomains: j.expertise_domains || [],
        }));
    }

    if (roundKind === 'final') squads = squads.filter(s => workflow.finalistIds.includes(s.id));
    const result = computeGlobalLeaderboard(squads, evaluations, peerRankings, editionSlug, round.min_reviews, judges, {
      calibrationPolicyApproved: true,
      allowFallbackReviewsToQualify: roundKind === 'floor' || round.allow_generalists,
    });
    if (roundKind === 'final') {
      if (round.status !== 'closed') result.readinessForPodiumLock.blockers.push('Close final judging before confirming winners.');
      const shared = round.judge_ids.filter(j => squads.length > 0 && squads.every(s => evaluations.some(e => e.teamId === s.id && e.judgeId === j && e.status === 'submitted')));
      if (shared.length !== round.judge_ids.length || shared.length < round.min_reviews) result.readinessForPodiumLock.blockers.push('Every selected final-panel judge must evaluate every finalist.');
      for (const row of result.leaderboard) if (!row.isEligibleForPodium) result.readinessForPodiumLock.blockers.push(`Finalist '${row.teamName}' needs ${round.min_reviews} qualifying final reviews.`);
      result.readinessForPodiumLock.isReady = result.readinessForPodiumLock.blockers.length === 0;
    }
    return { ...result, round, scoringPolicy: roundKind === 'final' ? 'final_round_raw_mean' : 'floor_round_raw_mean' };
  }

  async getGlobalTop3(editionSlug: string) {
    this.assertCanExecute();
    const leaderboardResult = await this.getGlobalLeaderboard(editionSlug);
    let prizes: any[] = [];
    let currentLock: any = null;

    if (this.isLive && this.client) {
      const { data: pData } = await this.client
        .from('prizes')
        .select('*')
        .eq('edition_slug', editionSlug)
        .eq('category', 'podium')
        .order('display_order', { ascending: true });
      prizes = pData || [];

      const { data: lData } = await this.client
        .from('podium_locks')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      currentLock = lData || null;
    } else {
      prizes = (mockStorage.prizes as any[]).filter(
        (p) => p.edition_slug === editionSlug && p.category === 'podium'
      );
      currentLock = (mockStorage.podiumLocks as any[])
        .filter((l) => l.edition_slug === editionSlug)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] || null;
    }

    const top3Squads = leaderboardResult.leaderboard.slice(0, 3);
    const prizeMappings = top3Squads.map((squad, idx) => {
      const matchedPrize = prizes[idx] || null;
      return {
        rank: squad.rank,
        teamId: squad.teamId,
        teamName: squad.teamName,
        finalJuryScore: squad.finalJuryScore,
        prize: matchedPrize
          ? {
            id: matchedPrize.id,
            rankOrTitle: matchedPrize.rank_or_title,
            cashAmount: matchedPrize.cash_amount,
            icon: matchedPrize.icon_or_emoji,
          }
          : null,
      };
    });

    return {
      editionSlug,
      isLocked: Boolean(currentLock),
      lockedPodium: currentLock,
      readiness: leaderboardResult.readinessForPodiumLock,
      calibration: leaderboardResult.calibration,
      top5Preview: leaderboardResult.top5Preview,
      top3Prizes: prizeMappings,
      audienceChoiceWinner: leaderboardResult.audienceChoiceRankings[0] || null,
    };
  }

  async lockPodiumWinners(adminId: string, editionSlug: string, input: any) {
    const result = await this.juryAction(editionSlug, adminId, 'lock', { reason: input.decisionReason, winners: input.confirmedWinners, deliberationId: input.deliberationId });
    return result.podiumLock;
  }

  async publishOfficialResults(adminId: string, editionSlug: string) {
    return this.juryAction(editionSlug, adminId, 'publish', { reason: 'Organizer published confirmed official winners.' });
  }

  async getPublicOfficialResults(editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    const isPublished = ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status);

    if (!isPublished) {
      return {
        success: true,
        isPublished: false,
        message: 'Official results have not been published yet.',
        winners: [],
      };
    }

    let latestLock: any = null;
    let prizes: any[] = [];
    if (this.isLive && this.client) {
      const { data: lData } = await this.client
        .from('podium_locks')
        .select('*')
        .eq('edition_slug', editionSlug)
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      latestLock = lData || null;

      const { data: pData } = await this.client
        .from('prizes')
        .select('*')
        .eq('edition_slug', editionSlug);
      prizes = pData || [];
    } else {
      latestLock = (mockStorage.podiumLocks as any[])
        .filter((l) => l.edition_slug === editionSlug && l.is_published)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] || null;
      prizes = (mockStorage.prizes as any[]).filter((p) => p.edition_slug === editionSlug);
    }

    if (!latestLock) {
      return {
        success: true,
        isPublished: true,
        message: 'Results are published, but official podium lock record is pending.',
        winners: [],
      };
    }

    // Sanitize winners: expose ONLY approved public fields
    // rank, teamName, solutionMedium, prize { rankOrTitle, cashAmount, icon }, finalJuryScore
    const prizeMap = new Map(prizes.map((p) => [p.id, p]));
    const rawWinners = Array.isArray(latestLock.ranking_data) ? latestLock.ranking_data.slice(0, 3) : [];
    const prizeMappings = Array.isArray(latestLock.prize_mappings) ? latestLock.prize_mappings : [];

    const sanitizedWinners = rawWinners.map((w: any, idx: number) => {
      const mapping = prizeMappings.find((m: any) => m.teamId === w.teamId || m.rank === w.rank) || prizeMappings[idx];
      const matchedPrize = mapping ? prizeMap.get(mapping.prizeId) : null;
      return {
        rank: w.rank || idx + 1,
        teamName: w.teamName,
        solutionMedium: w.solutionMedium || 'hybrid',
        finalJuryScore: Number(w.finalJuryScore || 0),
        prize: matchedPrize
          ? {
            rankOrTitle: matchedPrize.rank_or_title,
            cashAmount: matchedPrize.cash_amount,
            icon: matchedPrize.icon_or_emoji,
          }
          : null,
      };
    });

    return {
      success: true,
      isPublished: true,
      editionSlug,
      publishedAt: latestLock.published_at,
      winners: sanitizedWinners,
    };
  }

  async releaseJudgeFeedback(adminId: string, editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);
    if (!['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Judge feedback cannot be released before official results are published. Current status: ${config.status}`);
    }

    const releasedAt = new Date().toISOString();
    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('event_config')
        .update({ feedback_released: true, feedback_released_at: releasedAt, updated_at: releasedAt })
        .eq('edition_slug', editionSlug);
      if (error) throw new Error(`Could not release judge feedback: ${error.message}`);
      return { success: true, feedbackReleasedAt: releasedAt };
    }

    mockStorage.config.feedback_released = true;
    (mockStorage.config as any).feedback_released_at = releasedAt;
    return { success: true, feedbackReleasedAt: releasedAt };
  }

  async getSquadFeedback(teamId: string, requestingUserId: string, editionSlug: string) {
    this.assertCanExecute();
    const config = await this.getEventConfig(editionSlug);

    const isResultsPublished = ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status);
    const isFeedbackReleased = Boolean(config.feedback_released);

    if (!isResultsPublished) {
      return {
        gateOpen: false,
        message: 'Judge feedback will be released once official results are published.',
        status: config.status,
        feedbackReleased: false,
        evaluations: [],
      };
    }

    if (!isFeedbackReleased) {
      return {
        gateOpen: false,
        message: 'Official results are published; judge feedback release is pending organizer authorization.',
        status: config.status,
        feedbackReleased: false,
        evaluations: [],
      };
    }

    // Check authorization: user must be captain or participant in the squad, or an admin
    let isAuthorized = false;
    let evaluations: any[] = [];

    if (this.isLive && this.client) {
      const { data: userProfile } = await this.client
        .from('profiles')
        .select('role, email')
        .eq('id', requestingUserId)
        .maybeSingle();

      if (userProfile?.role === 'admin' || userProfile?.role === 'super_admin') {
        isAuthorized = true;
      } else {
        const { data: team } = await this.client
          .from('teams')
          .select(`
            captain_user_id, captain_email,
            participants(email)
          `)
          .eq('id', teamId)
          .maybeSingle();

        if (
          team?.captain_user_id === requestingUserId ||
          (team?.captain_email && team.captain_email.toLowerCase() === userProfile?.email?.toLowerCase()) ||
          team?.participants?.some((p: any) => p.email.toLowerCase() === userProfile?.email?.toLowerCase())
        ) {
          isAuthorized = true;
        }
      }

      if (!isAuthorized) {
        throw new Error('Access denied: You can only view feedback for your own squad.');
      }

      const { data: evData } = await this.client
        .from('evaluations')
        .select('id, round_id, total_score, score_innovation, score_feasibility, score_presentation, score_impact, feedback_strengths, feedback_improvements, feedback_next_steps, public_feedback, created_at')
        .eq('team_id', teamId)
        .eq('status', 'submitted');
      evaluations = evData || [];
    } else {
      const userProfile = mockStorage.profiles.find((p: any) => p.id === requestingUserId) as any;
      if (userProfile?.role === 'admin' || userProfile?.role === 'super_admin') {
        isAuthorized = true;
      } else {
        const team = mockStorage.teams.find((t: any) => t.id === teamId) as any;
        const participants = (mockStorage.participants as any[]).filter((p) => p.team_id === teamId);
        if (
          team?.captain_user_id === requestingUserId ||
          (team?.captain_email && team.captain_email.toLowerCase() === userProfile?.email?.toLowerCase()) ||
          participants.some((p) => p.email.toLowerCase() === userProfile?.email?.toLowerCase())
        ) {
          isAuthorized = true;
        }
      }

      if (!isAuthorized) {
        throw new Error('Access denied: You can only view feedback for your own squad.');
      }

      evaluations = (mockStorage.evaluations as any[]).filter(
        (e) => e.team_id === teamId && e.status === 'submitted'
      );
    }

    const roundState = await this.juryWorkflow().state(editionSlug);
    const safeFeedback = evaluations.map((e, idx) => ({
      roundKind: roundState.rounds.find(r => r.id === e.round_id)?.kind || 'legacy',
      judgeLabel: `Judge #${idx + 1}`,
      strengths: e.feedback_strengths || 'Strong effort demonstrated.',
      areasForImprovement: e.feedback_improvements || 'Continue refining the architecture.',
      improvements: e.feedback_improvements || 'Continue refining the architecture.',
      recommendedNextSteps: e.feedback_next_steps || 'Conduct benchmarking and expand test coverage.',
      nextSteps: e.feedback_next_steps || 'Conduct benchmarking and expand test coverage.',
      publicFeedback: e.public_feedback || null,
      submittedAt: e.created_at,
      scores: {
        total: Number(e.total_score || (Number(e.score_innovation || 0) + Number(e.score_feasibility || 0) + Number(e.score_presentation || 0) + Number(e.score_impact || 0))),
      },
    }));

    return {
      gateOpen: true,
      teamId,
      evaluationsCount: safeFeedback.length,
      feedback: safeFeedback,
      scorecards: safeFeedback,
    };
  }

  // ==========================================
  // 1. MENTOR HELP TICKETS (LIVE DISPATCH)
  // ==========================================
  async createMentorTicket(
    squadId: string,
    editionSlug: string,
    input: { title: string; description: string; domain: string; urgency: string; tableNumber?: string },
    userId: string
  ) {
    const config = await this.getEventConfig(editionSlug);
    if (['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DRAFT'].includes(config.status)) {
      throw new Error('Mentor assistance is unavailable until the hacking sprint begins.');
    }
    if (['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Mentor help desk is closed for edition ${editionSlug}.`);
    }
    if (this.client) {
      const { data, error } = await this.client
        .from('mentor_tickets')
        .insert({
          squad_id: squadId,
          edition_slug: editionSlug,
          title: input.title,
          description: input.description,
          domain: input.domain,
          urgency: input.urgency,
          table_number: input.tableNumber || null,
          status: 'open',
        })
        .select()
        .single();
      if (error) throw new Error(`Failed to create mentor ticket: ${error.message}`);
      return data;
    }

    const team = (mockStorage.teams as any[]).find((t) => t.id === squadId);
    if (!team) throw new Error('Squad not found');

    const newTicket = {
      id: `tkt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      squad_id: squadId,
      edition_slug: editionSlug,
      title: input.title,
      description: input.description,
      domain: input.domain,
      urgency: input.urgency,
      table_number: input.tableNumber || team.table_number || 'TBA',
      status: 'open',
      claimed_by: null,
      claimed_at: null,
      resolved_at: null,
      resolution_notes: null,
      created_at: new Date().toISOString(),
    };
    (mockStorage.mentorTickets as any[]).push(newTicket);
    return newTicket;
  }

  async getMentorTickets(editionSlug: string, squadId?: string) {
    if (this.client) {
      let query = this.client
        .from('mentor_tickets')
        .select('*, teams:squad_id(team_name, solution_medium, table_number), profiles:claimed_by(full_name, email)')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (squadId) query = query.eq('squad_id', squadId);
      let { data, error } = await query;
      if (error) {
        console.warn('[DatabaseService] getMentorTickets join failed, retrying without join:', error.message);
        let fallbackQuery = this.client
          .from('mentor_tickets')
          .select('*')
          .eq('edition_slug', editionSlug)
          .order('created_at', { ascending: false });
        if (squadId) fallbackQuery = fallbackQuery.eq('squad_id', squadId);
        const fallbackRes = await fallbackQuery;
        if (fallbackRes.error) {
          throw new Error(`Failed to load mentor tickets: ${fallbackRes.error.message}`);
        }
        data = fallbackRes.data;
      }
      return (data || []).map((t: any) => ({
        ...t,
        squad_name: t.teams?.team_name || t.squad_name || 'Unknown Squad',
        squad_track: t.teams?.solution_medium || t.squad_track || 'General',
        table_number: t.table_number || t.teams?.table_number || 'Desk TBA',
        claimed_by_name: t.profiles?.full_name || t.claimed_by_name || null,
      }));
    }

    let tickets = (mockStorage.mentorTickets as any[]).filter(
      (t) => t.edition_slug === editionSlug
    );
    if (squadId) {
      tickets = tickets.filter((t) => t.squad_id === squadId);
    }

    return tickets.map((t) => {
      const team = (mockStorage.teams as any[]).find((tm) => tm.id === t.squad_id);
      const mentor = t.claimed_by ? (mockStorage.profiles as any[]).find((p) => p.id === t.claimed_by) : null;
      return {
        ...t,
        squad_name: team?.name || team?.team_name || 'Unknown Squad',
        squad_track: team?.track || team?.solution_medium || 'General',
        table_number: t.table_number || team?.table_number || 'Desk TBA',
        claimed_by_name: mentor?.name || mentor?.full_name || null,
      };
    });
  }

  async claimMentorTicket(ticketId: string, mentorUserId: string) {
    if (this.client) {
      const { data, error } = await this.client
        .from('mentor_tickets')
        .update({
          status: 'claimed',
          claimed_by: mentorUserId,
          claimed_at: new Date().toISOString(),
        })
        .eq('id', ticketId)
        .eq('status', 'open')
        .select()
        .single();
      if (error) throw new Error(`Failed to claim ticket: ${error.message}`);
      return data;
    }

    const ticket = (mockStorage.mentorTickets as any[]).find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket not found');
    if (ticket.status !== 'open') throw new Error(`Ticket is already ${ticket.status}`);

    ticket.status = 'claimed';
    ticket.claimed_by = mentorUserId;
    ticket.claimed_at = new Date().toISOString();
    return ticket;
  }

  async resolveMentorTicket(ticketId: string, mentorUserId: string, resolutionNotes?: string) {
    if (this.client) {
      const { data, error } = await this.client
        .from('mentor_tickets')
        .update({
          status: 'resolved',
          resolved_at: new Date().toISOString(),
          resolution_notes: resolutionNotes || 'Resolved during mentor session.',
        })
        .eq('id', ticketId)
        .select()
        .single();
      if (error) throw new Error(`Failed to resolve ticket: ${error.message}`);
      return data;
    }

    const ticket = (mockStorage.mentorTickets as any[]).find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket not found');

    ticket.status = 'resolved';
    ticket.resolved_at = new Date().toISOString();
    ticket.resolution_notes = resolutionNotes || 'Resolved during mentor session.';
    return ticket;
  }

  // ==========================================
  // 2. MULTI-MEAL & SWAG REDEMPTION (CONFIGURABLE PLAN PERKS)
  // ==========================================
  async getRedemptionItems(editionSlug: string) {
    if (this.client) {
      const { data, error } = await this.client
        .from('event_config')
        .select('redemption_items')
        .eq('edition_slug', editionSlug)
        .maybeSingle();
      if (!error && data?.redemption_items && Array.isArray(data.redemption_items) && data.redemption_items.length > 0) {
        return data.redemption_items;
      }
    }

    const items = (mockStorage.config as any)?.redemption_items;
    if (Array.isArray(items) && items.length > 0) return items;

    return [
      { key: 'swag_kit', label: 'Welcome Swag & ID Kit', category: 'swag', maxCount: 1, maxAllowed: 1, stationName: 'Registration Desk', eligiblePlans: ['team_pass', 'team_pass_meals'], isActive: true },
      { key: 'meal_midnight_snack', label: 'Midnight Snack & Coffee', category: 'snack', maxCount: 1, maxAllowed: 1, stationName: 'Cafeteria Counter', eligiblePlans: ['team_pass', 'team_pass_meals'], isActive: true },
      { key: 'meal_day1_lunch', label: 'Lunch on 19 Dec', category: 'meal', maxCount: 1, maxAllowed: 1, stationName: 'Dining Hall Gate A', eligiblePlans: ['team_pass_meals'], isActive: true },
      { key: 'meal_day1_dinner', label: 'Dinner on 19 Dec', category: 'meal', maxCount: 1, maxAllowed: 1, stationName: 'Dining Hall Gate A', eligiblePlans: ['team_pass_meals'], isActive: true },
    ];
  }

  async updateRedemptionItems(editionSlug: string, items: Array<any>) {
    const normalized = items.map((it: any) => ({
      key: String(it.key).trim().toLowerCase().replace(/\s+/g, '_'),
      label: String(it.label || '').trim(),
      category: it.category || 'meal',
      maxCount: Number(it.maxCount ?? it.maxAllowed ?? 1),
      maxAllowed: Number(it.maxCount ?? it.maxAllowed ?? 1),
      stationName: it.stationName || 'Main Counter',
      eligiblePlans: Array.isArray(it.eligiblePlans) && it.eligiblePlans.length > 0 ? it.eligiblePlans : ['team_pass', 'team_pass_meals'],
      isActive: it.isActive !== false,
      description: it.description || '',
    }));

    if (this.client) {
      const { data, error } = await this.client
        .from('event_config')
        .update({ redemption_items: normalized })
        .eq('edition_slug', editionSlug)
        .select('redemption_items')
        .single();
      if (error) throw new Error(`Failed to update redemption items: ${error.message}`);
      return data.redemption_items;
    }

    (mockStorage.config as any).redemption_items = normalized;
    return normalized;
  }

  async redeemItem(
    editionSlug: string,
    participantToken: string,
    itemType: string,
    volunteerId?: string,
    notes?: string
  ) {
    const config = await this.getEventConfig(editionSlug);
    if (['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DRAFT'].includes(config.status)) {
      throw new Error('Meal and item redemptions are unavailable until on-site event operations begin.');
    }
    const configuredItems = await this.getRedemptionItems(editionSlug);
    const itemConfig = configuredItems.find((it: any) => it.key === itemType);
    if (!itemConfig || itemConfig.isActive === false) {
      throw new Error(`Redemption item '${itemType}' is not currently active or configured for this event.`);
    }
    const maxCount = Number(itemConfig.maxCount || itemConfig.maxAllowed || 1);

    if (this.client) {
      // Find participant
      const { data: pData, error: pError } = await this.client
        .from('participants')
        .select('id, name, email, check_in_token, team_id, teams:team_id(id, team_name, status, registration_plan)')
        .or(`check_in_token.eq.${participantToken},id.eq.${participantToken}`)
        .single();
      if (pError || !pData) throw new Error('Invalid participant pass token.');

      const teamStatus = (pData.teams as any)?.status;
      if (teamStatus !== 'confirmed' && teamStatus !== 'checked_in') {
        throw new Error('Squad admission must be confirmed or checked in to redeem items.');
      }

      // Check plan perks eligibility
      const squadPlan = (pData.teams as any)?.registration_plan || 'team_pass';
      if (Array.isArray(itemConfig.eligiblePlans) && itemConfig.eligiblePlans.length > 0) {
        const isEligible = itemConfig.eligiblePlans.includes('*') || itemConfig.eligiblePlans.includes('all') || itemConfig.eligiblePlans.includes(squadPlan);
        if (!isEligible) {
          throw new Error(`This perk ('${itemConfig.label}') is not included in the '${squadPlan}' registration plan.`);
        }
      } else if (itemConfig.category === 'meal' && squadPlan !== 'team_pass_meals') {
        throw new Error('This registration plan does not include meals.');
      }

      // Check existing redemption count
      const { count: existingCount } = await this.client
        .from('participant_redemptions')
        .select('id', { count: 'exact', head: true })
        .eq('participant_id', pData.id)
        .eq('item_type', itemType);

      if ((existingCount || 0) >= maxCount) {
        throw new Error(`Item '${itemConfig.label}' has already reached its maximum redemption limit (${maxCount}) for this builder.`);
      }

      const { data: redData, error: redError } = await this.client
        .from('participant_redemptions')
        .insert({
          participant_id: pData.id,
          squad_id: pData.team_id,
          edition_slug: editionSlug,
          item_type: itemType,
          volunteer_id: volunteerId || null,
          notes: notes || null,
        })
        .select()
        .single();

      if (redError) throw new Error(`Redemption failed: ${redError.message}`);

      return {
        success: true,
        itemType,
        itemLabel: itemConfig.label,
        participantName: pData.name,
        squadName: (pData.teams as any)?.name || 'Squad',
        redeemedAt: redData.redeemed_at,
        remainingCount: Math.max(0, maxCount - (existingCount || 0) - 1),
      };
    }

    const participant = (mockStorage.participants as any[]).find(
      (p) => p.check_in_token === participantToken || p.id === participantToken || p.token === participantToken
    );
    if (!participant) throw new Error('Invalid participant pass token.');

    const team = (mockStorage.teams as any[]).find((t) => t.id === participant.team_id);
    if (!team || (team.status !== 'confirmed' && team.status !== 'checked_in')) {
      throw new Error('Squad admission must be confirmed or checked in to redeem items.');
    }

    // Check plan perks eligibility
    const squadPlan = team.registration_plan || 'team_pass';
    if (Array.isArray(itemConfig.eligiblePlans) && itemConfig.eligiblePlans.length > 0) {
      const isEligible = itemConfig.eligiblePlans.includes('*') || itemConfig.eligiblePlans.includes('all') || itemConfig.eligiblePlans.includes(squadPlan);
      if (!isEligible) {
        throw new Error(`This perk ('${itemConfig.label}') is not included in the '${squadPlan}' registration plan.`);
      }
    } else if (itemConfig.category === 'meal' && squadPlan !== 'team_pass_meals') {
      throw new Error('This registration plan does not include meals.');
    }

    const previousRedemptions = (mockStorage.participantRedemptions as any[]).filter(
      (r) => r.participant_id === participant.id && r.item_type === itemType
    );
    if (previousRedemptions.length >= maxCount) {
      throw new Error(`Item '${itemConfig.label}' has already reached its maximum redemption limit (${maxCount}) for this builder.`);
    }

    const redemption = {
      id: `red-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      participant_id: participant.id,
      squad_id: team.id,
      edition_slug: editionSlug,
      item_type: itemType,
      volunteer_id: volunteerId || null,
      notes: notes || null,
      redeemed_at: new Date().toISOString(),
    };
    (mockStorage.participantRedemptions as any[]).push(redemption);

    return {
      success: true,
      itemType,
      itemLabel: itemConfig.label,
      participantName: participant.name,
      squadName: team.name,
      redeemedAt: redemption.redeemed_at,
      remainingCount: Math.max(0, maxCount - previousRedemptions.length - 1),
    };
  }

  async getParticipantRedemptions(participantId: string) {
    if (this.client) {
      const { data } = await this.client
        .from('participant_redemptions')
        .select('*')
        .eq('participant_id', participantId);
      return data || [];
    }

    return (mockStorage.participantRedemptions as any[]).filter(
      (r) => r.participant_id === participantId
    );
  }

  async getRedemptionStats(editionSlug: string) {
    if (this.client) {
      const { data: reds } = await this.client
        .from('participant_redemptions')
        .select('item_type')
        .eq('edition_slug', editionSlug);
      const { count: checkedInCount } = await this.client
        .from('participants')
        .select('id', { count: 'exact', head: true })
        .eq('checked_in', true);

      const counts: Record<string, number> = {};
      (reds || []).forEach((r: any) => {
        counts[r.item_type] = (counts[r.item_type] || 0) + 1;
      });

      const { data: recent } = await this.client
        .from('participant_redemptions')
        .select('id, participant_id, squad_id, item_type, notes, redeemed_at')
        .eq('edition_slug', editionSlug)
        .order('redeemed_at', { ascending: false })
        .limit(100);

      return {
        totalCheckedIn: checkedInCount || 0,
        totalRedemptions: reds?.length || 0,
        redemptions: counts,
        recentRedemptions: recent || [],
      };
    }

    const reds = (mockStorage.participantRedemptions as any[]).filter(
      (r) => r.edition_slug === editionSlug
    );
    const checkedInCount = (mockStorage.participants as any[]).filter((p) => p.checked_in).length;
    const counts: Record<string, number> = {};
    reds.forEach((r) => {
      counts[r.item_type] = (counts[r.item_type] || 0) + 1;
    });

    const recent = reds.slice(-100).reverse().map((r: any) => {
      const p = (mockStorage.participants as any[])?.find((x) => x.id === r.participant_id);
      const sq = (mockStorage.teams as any[])?.find((x) => x.id === r.squad_id);
      return {
        ...r,
        participantName: p?.name || 'Builder',
        squadName: sq?.team_name || sq?.name || 'Squad',
      };
    });

    return {
      totalCheckedIn: checkedInCount,
      totalRedemptions: reds.length,
      redemptions: counts,
      recentRedemptions: recent,
    };
  }

  // ==========================================
  // 3. PUBLIC EXPO GALLERY & COMMUNITY VOTING
  // ==========================================
  async getShowcaseSquads(editionSlug: string) {
    if (this.client) {
      const { data: teamsData, error } = await this.client
        .from('teams')
        .select('id, team_name, solution_medium, problem_statement_title, repo_url, demo_video_url, table_number, status, submissions(title, summary, github_url, demo_video_url, live_demo_url, status)')
        .in('status', ['confirmed', 'checked_in'])
        .eq('edition_slug', editionSlug);
      if (error) throw new Error(`Failed to load showcase: ${error.message}`);

      const { data: votesData } = await this.client
        .from('community_votes')
        .select('squad_id')
        .eq('edition_slug', editionSlug);

      const voteMap: Record<string, number> = {};
      (votesData || []).forEach((v: any) => {
        voteMap[v.squad_id] = (voteMap[v.squad_id] || 0) + 1;
      });

      return (teamsData || []).map((team: any) => {
        const submissions = Array.isArray(team.submissions) ? team.submissions : (team.submissions ? [team.submissions] : []);
        const submission = submissions.find((item: any) => ['submitted', 'evaluated'].includes(item.status));
        return {
          id: team.id,
          name: team.team_name,
          track: team.solution_medium || 'Open Innovation',
          project_title: submission?.title || team.problem_statement_title || team.team_name,
          project_description: submission?.summary || '',
          demo_url: submission?.live_demo_url || null,
          repo_url: submission?.github_url || team.repo_url || null,
          video_url: submission?.demo_video_url || team.demo_video_url || null,
          table_number: team.table_number || null,
          votes: voteMap[team.id] || 0,
        };
      });
    }

    const teams = (mockStorage.teams as any[]).filter(
      (t) => (t.status === 'confirmed' || t.status === 'checked_in') && (t.edition_slug === editionSlug || !t.edition_slug)
    );

    const voteMap: Record<string, number> = {};
    (mockStorage.communityVotes as any[]).forEach((v) => {
      if (v.edition_slug === editionSlug) {
        voteMap[v.squad_id] = (voteMap[v.squad_id] || 0) + 1;
      }
    });

    return teams.map((t) => {
      const teamName = t.name || t.team_name || 'Builder Squad';
      return {
        id: t.id,
        name: teamName,
        track: t.track || t.solution_medium || 'Open Innovation',
        project_title: t.project_title || t.problem_statement_title || `${teamName} Project`,
        project_description: t.project_description || t.summary || 'Autonomous engineering and software innovation prototype.',
        demo_url: t.demo_url || t.live_demo_url || null,
        repo_url: t.repo_url || t.github_url || null,
        video_url: t.video_url || t.demo_video_url || null,
        table_number: t.table_number || 'Desk TBA',
        votes: voteMap[t.id] || 0,
      };
    });
  }

  async castCommunityVote(editionSlug: string, voterToken: string, squadId: string, voterRole = 'attendee') {
    if (this.client) {
      // Check existing vote
      const { data: existing } = await this.client
        .from('community_votes')
        .select('id')
        .eq('voter_token', voterToken)
        .eq('edition_slug', editionSlug)
        .maybeSingle();

      if (existing) {
        throw new Error('You have already cast your community vote for this event edition.');
      }

      // Check self-vote restriction
      const { data: memberData } = await this.client
        .from('participants')
        .select('team_id,email,confirmation_status')
        .or(`checkin_token.eq.${voterToken},id.eq.${voterToken}`)
        .maybeSingle();

      if (memberData && memberData.team_id === squadId) {
        throw new Error('You cannot vote for your own squad in the community choice award.');
      }

      if (memberData && (memberData.confirmation_status !== 'confirmed' || !hasConsent(await this.getCurrentConsent(memberData.email, editionSlug), 'event_processing'))) throw new Error('Confirm your consent before community voting.');
      const { error: insErr } = await this.client
        .from('community_votes')
        .insert({
          voter_token: voterToken,
          squad_id: squadId,
          edition_slug: editionSlug,
          voter_role: voterRole,
        });

      if (insErr) throw new Error(`Vote registration failed: ${insErr.message}`);

      const { count } = await this.client
        .from('community_votes')
        .select('id', { count: 'exact', head: true })
        .eq('squad_id', squadId)
        .eq('edition_slug', editionSlug);

      return { success: true, squadId, totalVotes: count || 1 };
    }

    const alreadyVoted = (mockStorage.communityVotes as any[]).find(
      (v) => v.voter_token === voterToken && v.edition_slug === editionSlug
    );
    if (alreadyVoted) {
      throw new Error('You have already cast your community vote for this event edition.');
    }

    const participant = (mockStorage.participants as any[]).find(
      (p) => p.check_in_token === voterToken || p.id === voterToken || p.token === voterToken
    );
    if (participant && participant.team_id === squadId) {
      throw new Error('You cannot vote for your own squad in the community choice award.');
    }

    if (participant && (participant.confirmation_status !== 'confirmed' || !hasConsent(await this.getCurrentConsent(participant.email, editionSlug), 'event_processing'))) throw new Error('Confirm your consent before community voting.');
    (mockStorage.communityVotes as any[]).push({
      id: `vote-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      voter_token: voterToken,
      squad_id: squadId,
      edition_slug: editionSlug,
      voter_role: voterRole,
      created_at: new Date().toISOString(),
    });

    const totalVotes = (mockStorage.communityVotes as any[]).filter(
      (v) => v.squad_id === squadId && v.edition_slug === editionSlug
    ).length;

    return { success: true, squadId, totalVotes };
  }

  // ==========================================
  // 4. VERIFIABLE DIGITAL CREDENTIALS
  // ==========================================
  async generateVerifiableCredentials(editionSlug: string, overwrite = false) {
    const config = await this.getEventConfig(editionSlug);
    if (!['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Digital credentials cannot be generated during '${config.status}'. Publish the official podium and event results before issuing certificates.`);
    }
    const issuedList: Array<Record<string, unknown>> = [];

    // Get all participants of confirmed teams
    let confirmedTeams: any[];
    let participants: any[];
    let podiumLock: any = null;
    let podiumPrizes: any[] = [];
    if (this.client) {
      const teamsResult = await this.client.from('teams').select('id,team_name,theme')
        .eq('edition_slug', editionSlug).in('status', ['confirmed', 'checked_in']);
      if (teamsResult.error) throw new Error(`Failed to load confirmed squads for certificates: ${teamsResult.error.message}`);
      confirmedTeams = teamsResult.data || [];

      const participantsResult = await this.client.from('participants')
        .select('id,name,email,team_id,confirmation_status,age_category')
        .eq('edition_slug', editionSlug);
      if (participantsResult.error) throw new Error(`Failed to load participants for certificates: ${participantsResult.error.message}`);
      participants = participantsResult.data || [];

      const podiumResult = await this.client.from('podium_locks').select('ranking_data,prize_mappings,is_published,created_at')
        .eq('edition_slug', editionSlug).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (podiumResult.error) throw new Error(`Failed to load official podium for certificates: ${podiumResult.error.message}`);
      podiumLock = podiumResult.data || null;
      if (podiumLock) {
        const prizeResult = await this.client.from('prizes').select('id,rank_or_title').eq('edition_slug', editionSlug);
        if (prizeResult.error) throw new Error(`Failed to load winner awards for certificates: ${prizeResult.error.message}`);
        podiumPrizes = prizeResult.data || [];
      }
    } else {
      confirmedTeams = (mockStorage.teams as any[]).filter((t) => t.status === 'confirmed' || t.status === 'checked_in');
      participants = mockStorage.participants as any[];
      podiumLock = (mockStorage.podiumLocks as any[]).filter(lock => lock.edition_slug === editionSlug)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] || null;
      podiumPrizes = (mockStorage.prizes as any[]).filter(prize => prize.edition_slug === editionSlug);
    }

    if (!podiumLock?.is_published) {
      throw new Error('Publish the official podium in Jury Rounds & Winners before issuing certificates.');
    }

    const prizeById = new Map(podiumPrizes.map(prize => [prize.id, prize]));
    const podiumRows = Array.isArray(podiumLock?.ranking_data) ? podiumLock.ranking_data : [];
    const podiumMappings = Array.isArray(podiumLock?.prize_mappings) ? podiumLock.prize_mappings : [];
    const winnerByTeamId = new Map<string, { rank: number; awardTitle: string }>();
    for (const [index, mapping] of podiumMappings.entries()) {
      const ranking = podiumRows.find((row: any) => row.teamId === mapping.teamId || row.rank === mapping.rank);
      if (!mapping.teamId || !ranking) continue;
      const rank = Number(mapping.rank || ranking.rank || index + 1);
      if (![1, 2, 3].includes(rank)) continue;
      const prize = prizeById.get(mapping.prizeId) as any;
      const rankLabel = rank === 1 ? '1st' : rank === 2 ? '2nd' : '3rd';
      winnerByTeamId.set(String(mapping.teamId), {
        rank,
        awardTitle: prize?.rank_or_title ? `${rankLabel} Place Winner — ${prize.rank_or_title}` : `${rankLabel} Place Winner`,
      });
    }

    let winnerCount = 0;
    let participantCount = 0;

    for (const p of participants) {
      if (p.age_category === 'minor' || p.confirmation_status !== 'confirmed') continue;
      if (!hasConsent(await this.getCurrentConsent(p.email, editionSlug), 'event_processing')) continue;
      const team = confirmedTeams.find((t: any) => t.id === p.team_id);
      if (!team) continue;

      const winner = winnerByTeamId.get(String(team.id));
      const role = winner ? 'winner' : 'participant';
      const participantCode = p.id.substring(0, 8).toUpperCase();
      const certId = winner
        ? `VAYU-${editionSlug}-W${winner.rank}-${participantCode}`
        : `VAYU-${editionSlug}-${participantCode}`;
      const hash = `0x${Math.abs(certId.split('').reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0)).toString(16).padStart(16, '0')}`;

      const credential = {
        id: certId,
        recipient_name: p.name,
        recipient_email: p.email,
        role,
        squad_name: (team as any).team_name || (team as any).name,
        track: (team as any).theme || (team as any).track || 'Open Innovation',
        award_title: winner?.awardTitle || 'Official Participant & Solution Builder',
        edition_slug: editionSlug,
        issued_at: new Date().toISOString(),
        verification_hash: hash,
        metadata: {
          event_name: 'VAYUTHON 2026',
          venue: 'Chalapathi University, Guntur',
          ...(winner ? { winner_rank: winner.rank } : {}),
        },
      };

      if (this.client) {
        let staleCertificates = this.client.from('verifiable_credentials').delete()
          .eq('edition_slug', editionSlug).eq('recipient_email', p.email).in('role', ['participant', 'winner']);
        if (!overwrite) staleCertificates = staleCertificates.neq('id', certId);
        const { error: staleCertificateError } = await staleCertificates;
        if (staleCertificateError) throw new Error(`Failed to replace stale certificate for ${p.email}: ${staleCertificateError.message}`);
        const { error } = await this.client
          .from('verifiable_credentials')
          .upsert(credential);
        if (error) throw new Error(`Failed to save certificate for ${p.email}: ${error.message}`);
      } else {
        const savedCredentials = mockStorage.verifiableCredentials as any[];
        for (let index = savedCredentials.length - 1; index >= 0; index--) {
          const old = savedCredentials[index];
          const isBuilderCredential = old.edition_slug === editionSlug && old.recipient_email === p.email && ['participant', 'winner'].includes(old.role);
          if (isBuilderCredential && (overwrite || old.id !== certId)) savedCredentials.splice(index, 1);
        }
        const existingIdx = savedCredentials.findIndex((c) => c.id === certId);
        if (existingIdx >= 0) {
          if (overwrite) savedCredentials[existingIdx] = credential;
        } else {
          savedCredentials.push(credential);
        }
      }
      issuedList.push(credential);
      if (winner) winnerCount++; else participantCount++;
    }

    return { success: true, issuedCount: issuedList.length, winnerCount, participantCount, credentials: issuedList };
  }

  async getVerifiableCredentialById(certId: string) {
    this.assertCanExecute();
    let credential: any;
    if (this.client) {
      const column = /^(?:0x[a-f0-9]{16}|[a-f0-9]{64})$/i.test(certId) ? 'verification_hash' : 'id';
      const { data, error } = await this.client.from('verifiable_credentials')
        .select('recipient_name,award_title,role,track,edition_slug,issued_at')
        .eq(column, certId).maybeSingle();
      if (error) throw new Error('Credential lookup failed');
      credential = data;
    } else {
      credential = mockStorage.verifiableCredentials.find((c: any) => c.id === certId || c.verification_hash === certId);
    }
    return credential ? publicCredential(credential) : null;
  }

  async getParticipantCredentials(email: string, editionSlug: string) {
    if (this.client) {
      const { data, error } = await this.client
        .from('verifiable_credentials')
        .select('*')
        .eq('recipient_email', email.toLowerCase())
        .eq('edition_slug', editionSlug);
      if (error) throw new Error(`Failed to load your certificates: ${error.message}`);
      return data || [];
    }

    return (mockStorage.verifiableCredentials as any[]).filter(
      (c) => c.recipient_email?.toLowerCase() === email.toLowerCase() && c.edition_slug === editionSlug
    );
  }

  // ==========================================
  // 5. GRAND FINALE JURY DELIBERATION & HEAD-TO-HEAD
  // ==========================================
  async initJuryDeliberation(editionSlug: string, topSquadIds: string[], title = 'Final Jury Deliberation', actorId = 'system_admin', reason = 'Organizer started final jury deliberation.') {
    const state = await this.juryWorkflow().state(editionSlug);
    if (state.rounds.find(r => r.kind === 'final')?.status !== 'closed') throw new Error('Close final judging before deliberation.');
    const result = await this.juryAction(editionSlug, actorId, 'deliberation', { teamIds: topSquadIds, title, reason });
    return result.session;
  }

  async getCurrentJuryDeliberation(editionSlug: string) {
    const { rounds } = await this.juryWorkflow().state(editionSlug);
    const finalRound = rounds.find(r => r.kind === 'final')!;
    let session: any = null;
    let votes: any[] = [];

    if (this.client) {
      const { data } = await this.client
        .from('jury_deliberations')
        .select('*')
        .eq('edition_slug', editionSlug).eq('round_id', finalRound.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      session = data;

      if (session) {
        const { data: vData } = await this.client
          .from('jury_deliberation_votes')
          .select('*, profiles:judge_id(full_name)')
          .eq('deliberation_id', session.id);
        votes = vData || [];
      }
    } else {
      session = [...(mockStorage.juryDeliberations as any[])]
        .reverse()
        .find((d) => d.edition_slug === editionSlug && d.round_id === finalRound.id);

      if (session) {
        votes = (mockStorage.juryDeliberationVotes as any[]).filter(
          (v) => v.deliberation_id === session.id
        );
      }
    }

    if (!session) return null;

    const ranking = await this.getGlobalLeaderboard(editionSlug, 'final');
    const topSquads = (session.top_squad_ids || []).map((squadId: string) => {
      const row = ranking.leaderboard.find(r => r.teamId === squadId);
      return {
        id: squadId, name: row?.teamName || 'Finalist', tableNumber: row?.tableNumber || 'TBA', projectTitle: row?.teamName || 'Finalist', track: row?.domainTags.join(', ') || 'Open Innovation', headToHeadVotes: votes.filter(v => v.selected_squad_id === squadId).length,
        metrics: row ? { innovation: row.subScores.domainInnovation / 2.5, technicalDepth: row.subScores.technicalDepth / 2.5, impact: row.subScores.realWorldImpact / 2.5, presentation: row.subScores.liveDemonstration / 2.5 } : null,
      };
    });

    return {
      ...session,
      topSquads,
      votesCount: votes.length,
      votes,
    };
  }

  async castJuryDeliberationVote(
    deliberationId: string,
    judgeId: string,
    selectedSquadId: string,
    rationale?: string,
    editionSlug = '2026'
  ) {
    const session = await this.getCurrentJuryDeliberation(editionSlug);
    const state = await this.juryWorkflow().state(editionSlug);
    const final = state.rounds.find(r => r.kind === 'final')!;
    if (!session || session.id !== deliberationId || !['active', 'head_to_head'].includes(session.status) || state.podiumLock || final.status !== 'closed' || !final.judge_ids.includes(judgeId) || !session.top_squad_ids.includes(selectedSquadId) || !rationale || rationale.trim().length < 5) throw new Error('Voting is closed, unauthorized, or the candidate/rationale is invalid.');
    const vote = {
      id: crypto.randomUUID(),
      deliberation_id: deliberationId,
      judge_id: judgeId,
      selected_squad_id: selectedSquadId,
      rationale: rationale || 'Superior technical depth and hardware prototype fidelity.',
      created_at: new Date().toISOString(),
    };

    if (this.client) {
      const { data, error } = await this.client
        .from('jury_deliberation_votes')
        .upsert(vote, { onConflict: 'deliberation_id,judge_id' })
        .select()
        .single();
      if (error) throw new Error(`Failed to record deliberation vote: ${error.message}`);
      return data;
    }

    const existingIdx = (mockStorage.juryDeliberationVotes as any[]).findIndex(
      (v) => v.deliberation_id === deliberationId && v.judge_id === judgeId
    );
    if (existingIdx >= 0) {
      mockStorage.juryDeliberationVotes[existingIdx] = vote;
    } else {
      mockStorage.juryDeliberationVotes.push(vote);
    }
    return vote;
  }

  async certifyJuryDeliberation(deliberationId: string, podium: Array<{ squadId: string; rank: number; title: string; prizeId: string }>, certifiedBy: string, reason: string, editionSlug = '2026') {
    return this.juryAction(editionSlug, certifiedBy, 'lock', { deliberationId, reason, winners: podium.map(p => ({ teamId: p.squadId, rank: p.rank, prizeId: p.prizeId })) });
  }

  async getColleges(query?: string, status: 'approved' | 'pending' | 'all' = 'approved', publicOnly = false, limit = 200): Promise<CollegeRecord[]> {
    this.assertCanExecute();
    const cleanQ = (query || '').toLowerCase().trim();

    if (this.isLive && this.client) {
      let req = this.client.from('colleges').select(publicOnly ? PUBLIC_COLLEGE_COLUMNS : '*');
      if (status !== 'all') {
        req = req.eq('status', status);
      }
      if (cleanQ) {
        req = req.or(`name.ilike.%${cleanQ}%,normalized_name.ilike.%${cleanQ}%,city.ilike.%${cleanQ}%`);
        req = req.order('name', { ascending: true });
      } else {
        req = req.order('student_strength', { ascending: false, nullsFirst: false }).order('name', { ascending: true });
      }
      const { data, error } = await req.limit(limit);
      if (error) throw new Error(`Database error fetching colleges: ${error.message}`);
      return data as unknown as CollegeRecord[] || [];
    }

    let list = (mockStorage.colleges as unknown as CollegeRecord[]);
    if (status !== 'all') {
      list = list.filter((c) => c.status === status);
    }
    if (cleanQ) {
      list = list.filter((c) => {
        const nameMatch = (c.name || '').toLowerCase().includes(cleanQ);
        const normMatch = (c.normalized_name || '').includes(cleanQ);
        const cityMatch = (c.city || '').toLowerCase().includes(cleanQ);
        const aliasMatch = Array.isArray(c.aliases) && c.aliases.some((a) => a.toLowerCase().includes(cleanQ));
        return nameMatch || normMatch || cityMatch || aliasMatch;
      });
    }
    return list.slice(0, limit);
  }

  async getCollegeById(id: string): Promise<CollegeRecord | null> {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('colleges')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error(`Error fetching college: ${error.message}`);
      return data;
    }
    const found = (mockStorage.colleges as unknown as CollegeRecord[]).find((c) => c.id === id);
    return found || null;
  }

  async createCollege(input: CollegeInput, actorId?: string): Promise<CollegeRecord> {
    this.assertCanExecute();
    const normalizedName = normalizeCollegeName(input.name);
    const threshold = (mockStorage.leaderboardConfig as any).size_threshold || 2000;
    const strength = input.studentStrength ?? null;
    const sizeCategory = strength !== null && strength >= threshold ? 'large' : 'small';

    const newCollege: CollegeRecord = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      normalized_name: normalizedName,
      aliases: input.aliases || [],
      city: input.city?.trim() || null,
      state: input.state?.trim() || null,
      logo_url: input.logoUrl?.trim() || null,
      student_strength: strength,
      size_category: sizeCategory,
      status: input.status || 'approved',
      partner_status: input.partnerStatus || 'interested',
      principal_name: input.principalName || null,
      principal_designation: input.principalDesignation || null,
      coordinator_name: input.coordinatorName || null,
      coordinator_email: input.coordinatorEmail || null,
      coordinator_phone: input.coordinatorPhone || null,
      logo_consent: Boolean(input.logoConsent),
      logo_consent_at: input.logoConsent ? new Date().toISOString() : null,
      milestone_target: input.milestoneTarget || 50,
      circular_issued: false,
      kit_sent: false,
      coordinator_access_token: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('colleges')
        .insert(newCollege)
        .select()
        .single();
      if (error) throw new Error(`Failed to create college: ${error.message}`);

      if (actorId) {
        await this.logLeaderboardAudit({
          actorId,
          action: 'CREATE_COLLEGE',
          targetType: 'college',
          targetId: data.id,
          reason: `College created with status ${data.status}`,
          details: { name: data.name },
        });
      }
      return data;
    }

    mockStorage.colleges.push(newCollege as any);
    if (actorId) {
      this.logLeaderboardAudit({
        actorId,
        action: 'CREATE_COLLEGE',
        targetType: 'college',
        targetId: newCollege.id,
        reason: `College created with status ${newCollege.status}`,
        details: { name: newCollege.name },
      });
    }
    return newCollege;
  }

  async resolveOrCreateCollege(params: {
    collegeName?: string;
    collegeId?: string;
    city?: string;
    state?: string;
  }): Promise<{ collegeId: string; collegeName: string; isNewPending: boolean } | null> {
    const rawName = params.collegeName?.trim();
    if (!rawName && !params.collegeId) return null;

    // 1. If collegeId is given, verify it exists
    if (params.collegeId) {
      try {
        const existing = await this.getCollegeById(params.collegeId);
        if (existing) {
          return { collegeId: existing.id, collegeName: existing.name, isNewPending: existing.status === 'pending' };
        }
      } catch {
        // Fall through to resolve by name
      }
    }

    if (!rawName) return null;

    const norm = normalizeCollegeName(rawName);

    if (this.isLive && this.client) {
      try {
        // 2. Look for matching college by normalized name
        const { data: matched } = await this.client
          .from('colleges')
          .select('id, name, status')
          .eq('normalized_name', norm)
          .maybeSingle();

        if (matched) {
          return { collegeId: matched.id, collegeName: matched.name, isNewPending: matched.status === 'pending' };
        }

        // 3. Fallback: check exact name case-insensitive
        const { data: ilikeMatches } = await this.client
          .from('colleges')
          .select('id, name, status')
          .ilike('name', rawName)
          .limit(1);

        if (ilikeMatches && ilikeMatches.length > 0) {
          const found = ilikeMatches[0];
          return { collegeId: found.id, collegeName: found.name, isNewPending: found.status === 'pending' };
        }

        // 4. Not found: create a new college record with status 'pending'
        const created = await this.createCollege({
          name: rawName,
          city: params.city?.trim() || undefined,
          state: params.state?.trim() || undefined,
          status: 'pending',
          partnerStatus: 'interested',
          aliases: [],
          logoConsent: false,
          milestoneTarget: 50,
        });
        return { collegeId: created.id, collegeName: created.name, isNewPending: true };
      } catch (err: any) {
        console.warn('[DatabaseService] Failed to auto-resolve or create college:', err?.message || err);
        return null;
      }
    } else {
      // Mock storage
      const matched = (mockStorage.colleges as any[]).find(
        (c) =>
          c.normalized_name === norm ||
          c.name.toLowerCase().trim() === rawName.toLowerCase() ||
          (Array.isArray(c.aliases) && c.aliases.some((a: string) => normalizeCollegeName(a) === norm))
      );
      if (matched) {
        return { collegeId: matched.id, collegeName: matched.name, isNewPending: matched.status === 'pending' };
      }

      const created = await this.createCollege({
        name: rawName,
        city: params.city?.trim() || undefined,
        state: params.state?.trim() || undefined,
        status: 'pending',
        partnerStatus: 'interested',
        aliases: [],
        logoConsent: false,
        milestoneTarget: 50,
      });
      return { collegeId: created.id, collegeName: created.name, isNewPending: true };
    }
  }

  async updateCollege(id: string, updates: UpdateCollegeInput, actorId?: string): Promise<CollegeRecord> {
    this.assertCanExecute();
    const threshold = (mockStorage.leaderboardConfig as any).size_threshold || 2000;

    if (this.isLive && this.client) {
      const payload: Record<string, any> = { updated_at: new Date().toISOString() };
      if (updates.name !== undefined) {
        payload.name = updates.name.trim();
        payload.normalized_name = normalizeCollegeName(updates.name);
      }
      if (updates.city !== undefined) payload.city = updates.city?.trim() || null;
      if (updates.state !== undefined) payload.state = updates.state?.trim() || null;
      if (updates.logoUrl !== undefined) payload.logo_url = updates.logoUrl?.trim() || null;
      if (updates.aliases !== undefined) payload.aliases = updates.aliases;
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.partnerStatus !== undefined) payload.partner_status = updates.partnerStatus;
      if (updates.principalName !== undefined) payload.principal_name = updates.principalName;
      if (updates.principalDesignation !== undefined) payload.principal_designation = updates.principalDesignation;
      if (updates.coordinatorName !== undefined) payload.coordinator_name = updates.coordinatorName;
      if (updates.coordinatorEmail !== undefined) payload.coordinator_email = updates.coordinatorEmail;
      if (updates.coordinatorPhone !== undefined) payload.coordinator_phone = updates.coordinatorPhone;
      if (updates.logoConsent !== undefined) {
        payload.logo_consent = updates.logoConsent;
        payload.logo_consent_at = updates.logoConsent ? new Date().toISOString() : null;
      }
      if (updates.milestoneTarget !== undefined) payload.milestone_target = updates.milestoneTarget;
      if (updates.circularIssued !== undefined) payload.circular_issued = updates.circularIssued;
      if (updates.kitSent !== undefined) payload.kit_sent = updates.kitSent;
      if (updates.studentStrength !== undefined) {
        payload.student_strength = updates.studentStrength;
        payload.size_category = updates.studentStrength !== null && updates.studentStrength >= threshold ? 'large' : 'small';
      }

      const { data, error } = await this.client
        .from('colleges')
        .update(payload)
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(`Failed to update college: ${error.message}`);

      if (actorId) {
        await this.logLeaderboardAudit({
          actorId,
          action: 'UPDATE_COLLEGE',
          targetType: 'college',
          targetId: id,
          reason: 'Admin updated college details',
          details: updates,
        });
      }
      return {
        ...data,
        partnerStatus: data.partner_status || data.partnerStatus || 'interested',
        principalName: data.principal_name || data.principalName || '',
        principalDesignation: data.principal_designation || data.principalDesignation || 'Principal',
        coordinatorName: data.coordinator_name || data.coordinatorName || '',
        coordinatorEmail: data.coordinator_email || data.coordinatorEmail || '',
        coordinatorPhone: data.coordinator_phone || data.coordinatorPhone || '',
        studentStrength: data.student_strength ?? data.studentStrength ?? null,
        sizeCategory: data.size_category || data.sizeCategory || 'small',
        circularIssued: Boolean(data.circular_issued ?? data.circularIssued),
        kitSent: Boolean(data.kit_sent ?? data.kitSent),
        logoConsent: Boolean(data.logo_consent ?? data.logoConsent),
        logoUrl: data.logo_url || data.logoUrl || '',
      };
    }

    const index = (mockStorage.colleges as any[]).findIndex((c) => c.id === id);
    if (index === -1) throw new Error(`College ${id} not found`);

    const col = (mockStorage.colleges as any[])[index];
    if (updates.name) {
      col.name = updates.name.trim();
      col.normalized_name = normalizeCollegeName(updates.name);
    }
    if (updates.city !== undefined) col.city = updates.city?.trim() || null;
    if (updates.state !== undefined) col.state = updates.state?.trim() || null;
    if (updates.logoUrl !== undefined) {
      col.logo_url = updates.logoUrl?.trim() || null;
      col.logoUrl = updates.logoUrl?.trim() || null;
    }
    if (updates.aliases) col.aliases = updates.aliases;
    if (updates.status) col.status = updates.status;
    if (updates.partnerStatus) {
      col.partner_status = updates.partnerStatus;
      col.partnerStatus = updates.partnerStatus;
    }
    if (updates.principalName !== undefined) {
      col.principal_name = updates.principalName;
      col.principalName = updates.principalName;
    }
    if (updates.principalDesignation !== undefined) {
      col.principal_designation = updates.principalDesignation;
      col.principalDesignation = updates.principalDesignation;
    }
    if (updates.coordinatorName !== undefined) {
      col.coordinator_name = updates.coordinatorName;
      col.coordinatorName = updates.coordinatorName;
    }
    if (updates.coordinatorEmail !== undefined) {
      col.coordinator_email = updates.coordinatorEmail;
      col.coordinatorEmail = updates.coordinatorEmail;
    }
    if (updates.coordinatorPhone !== undefined) {
      col.coordinator_phone = updates.coordinatorPhone;
      col.coordinatorPhone = updates.coordinatorPhone;
    }
    if (updates.logoConsent !== undefined) {
      col.logo_consent = updates.logoConsent;
      col.logoConsent = updates.logoConsent;
      col.logo_consent_at = updates.logoConsent ? new Date().toISOString() : null;
    }
    if (updates.milestoneTarget !== undefined) col.milestone_target = updates.milestoneTarget;
    if (updates.circularIssued !== undefined) {
      col.circular_issued = updates.circularIssued;
      col.circularIssued = updates.circularIssued;
    }
    if (updates.kitSent !== undefined) {
      col.kit_sent = updates.kitSent;
      col.kitSent = updates.kitSent;
    }
    if (updates.studentStrength !== undefined) {
      col.student_strength = updates.studentStrength;
      col.studentStrength = updates.studentStrength;
      col.size_category = updates.studentStrength !== null && updates.studentStrength >= threshold ? 'large' : 'small';
      col.sizeCategory = col.size_category;
    }
    col.updated_at = new Date().toISOString();

    if (actorId) {
      this.logLeaderboardAudit({
        actorId,
        action: 'UPDATE_COLLEGE',
        targetType: 'college',
        targetId: id,
        reason: 'Admin updated college details',
        details: updates,
      });
    }
    return {
      ...col,
      partnerStatus: col.partner_status || col.partnerStatus || 'interested',
      principalName: col.principal_name || col.principalName || '',
      principalDesignation: col.principal_designation || col.principalDesignation || 'Principal',
      coordinatorName: col.coordinator_name || col.coordinatorName || '',
      coordinatorEmail: col.coordinator_email || col.coordinatorEmail || '',
      coordinatorPhone: col.coordinator_phone || col.coordinatorPhone || '',
      studentStrength: col.student_strength ?? col.studentStrength ?? null,
      sizeCategory: col.size_category || col.sizeCategory || 'small',
      circularIssued: Boolean(col.circular_issued ?? col.circularIssued),
      kitSent: Boolean(col.kit_sent ?? col.kitSent),
      logoConsent: Boolean(col.logo_consent ?? col.logoConsent),
      logoUrl: col.logo_url || col.logoUrl || '',
    };
  }

  async mergeColleges(sourceCollegeId: string, targetCollegeId: string, reason: string, actorId?: string) {
    this.assertCanExecute();
    if (sourceCollegeId === targetCollegeId) {
      throw new Error('Source and target colleges cannot be the same');
    }

    const source = await this.getCollegeById(sourceCollegeId);
    const target = await this.getCollegeById(targetCollegeId);
    if (!source) throw new Error(`Source college ${sourceCollegeId} not found`);
    if (!target) throw new Error(`Target college ${targetCollegeId} not found`);

    // Combine aliases
    const combinedAliases = Array.from(
      new Set([
        ...(target.aliases || []),
        source.name,
        ...(source.aliases || []),
      ])
    ).filter(Boolean);

    if (this.isLive && this.client) {
      // 1. Repoint all participants
      const { error: repointErr } = await this.client
        .from('participants')
        .update({ college_id: targetCollegeId, college: target.name })
        .eq('college_id', sourceCollegeId);
      if (repointErr) throw new Error(`Failed to repoint participants: ${repointErr.message}`);

      // 2. Update target with combined aliases
      await this.client
        .from('colleges')
        .update({ aliases: combinedAliases, updated_at: new Date().toISOString() })
        .eq('id', targetCollegeId);

      // 3. Delete source college
      await this.client.from('colleges').delete().eq('id', sourceCollegeId);

      // 4. Audit log
      await this.logLeaderboardAudit({
        actorId,
        action: 'MERGE_COLLEGES',
        targetType: 'college',
        targetId: targetCollegeId,
        reason,
        details: { sourceCollegeId, sourceCollegeName: source.name, targetCollegeName: target.name },
      });

      return { success: true, targetCollegeId, mergedSource: source.name };
    }

    // In-memory mock merge
    // 1. Repoint participants
    let repointedCount = 0;
    (mockStorage.participants as any[]).forEach((p) => {
      if (p.college_id === sourceCollegeId) {
        p.college_id = targetCollegeId;
        p.college = target.name;
        repointedCount++;
      }
    });

    // 2. Update target aliases
    const targetCol = (mockStorage.colleges as any[]).find((c) => c.id === targetCollegeId);
    if (targetCol) {
      targetCol.aliases = combinedAliases;
      targetCol.updated_at = new Date().toISOString();
    }

    // 3. Remove source college
    mockStorage.colleges = (mockStorage.colleges as any[]).filter((c) => c.id !== sourceCollegeId);

    // 4. Audit log
    this.logLeaderboardAudit({
      actorId,
      action: 'MERGE_COLLEGES',
      targetType: 'college',
      targetId: targetCollegeId,
      reason,
      details: { sourceCollegeId, sourceCollegeName: source.name, targetCollegeName: target.name, repointedCount },
    });

    return { success: true, targetCollegeId, mergedSource: source.name, repointedCount };
  }

  async deleteCollege(id: string, actorId?: string) {
    this.assertCanExecute();
    const college = await this.getCollegeById(id);
    if (!college) throw new Error(`College ${id} not found`);

    if (this.isLive && this.client) {
      // Unlink participants
      await this.client.from('participants').update({ college_id: null }).eq('college_id', id);
      const { error } = await this.client.from('colleges').delete().eq('id', id);
      if (error) throw new Error(`Failed to delete college: ${error.message}`);
    } else {
      (mockStorage.participants as any[]).forEach((p) => {
        if (p.college_id === id) p.college_id = null;
      });
      mockStorage.colleges = (mockStorage.colleges as any[]).filter((c) => c.id !== id);
    }

    await this.logLeaderboardAudit({
      actorId,
      action: 'DELETE_COLLEGE',
      targetType: 'college',
      targetId: id,
      reason: `Deleted college ${college.name}`,
    });

    return { success: true };
  }

  async getLeaderboardConfig(): Promise<LeaderboardConfigInput> {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('leaderboard_config')
        .select('*')
        .eq('edition_slug', '2026')
        .maybeSingle();
      if (data) {
        return {
          editionSlug: data.edition_slug,
          sizeThreshold: data.size_threshold,
          pointsPerVerifiedParticipant: Number(data.points_per_verified_participant),
          pointsPerIdeaSubmission: Number(data.points_per_idea_submission),
          pointsPerAttendanceConfirmation: Number(data.points_per_attendance_confirmation),
          minVerifiedToAppear: data.min_verified_to_appear,
          targetRegistrations: data.target_registrations || 500,
          frozen: Boolean(data.frozen),
          publicDisplayMode: data.public_display_mode || 'recognition',
          publicDisplayLabel: data.public_display_label || 'Campus Spotlight',
          showRankNumbersInTop10: data.show_rank_numbers_in_top10 ?? true,
          spotlightCollegeId: data.spotlight_college_id || null,
          spotlightHeadline: data.spotlight_headline || null,
          spotlightText: data.spotlight_text || null,
          spotlightImageUrl: data.spotlight_image_url || null,
        };
      }
    }
    const cfg = mockStorage.leaderboardConfig as any;
    return {
      editionSlug: cfg.edition_slug || '2026',
      sizeThreshold: cfg.size_threshold,
      pointsPerVerifiedParticipant: Number(cfg.points_per_verified_participant),
      pointsPerIdeaSubmission: Number(cfg.points_per_idea_submission),
      pointsPerAttendanceConfirmation: Number(cfg.points_per_attendance_confirmation),
      minVerifiedToAppear: cfg.min_verified_to_appear,
      targetRegistrations: cfg.target_registrations || 500,
      frozen: Boolean(cfg.frozen),
      publicDisplayMode: cfg.public_display_mode || 'recognition',
      publicDisplayLabel: cfg.public_display_label || 'Campus Spotlight',
      showRankNumbersInTop10: cfg.show_rank_numbers_in_top10 ?? true,
      spotlightCollegeId: cfg.spotlight_college_id || null,
      spotlightHeadline: cfg.spotlight_headline || null,
      spotlightText: cfg.spotlight_text || null,
      spotlightImageUrl: cfg.spotlight_image_url || null,
    };
  }

  async updateLeaderboardConfig(updates: Partial<LeaderboardConfigInput>, actorId?: string): Promise<LeaderboardConfigInput> {
    this.assertCanExecute();
    const current = await this.getLeaderboardConfig();
    const updated: LeaderboardConfigInput = {
      ...current,
      ...updates,
    };

    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('leaderboard_config')
        .upsert(
          {
            edition_slug: updated.editionSlug,
            size_threshold: updated.sizeThreshold,
            points_per_verified_participant: updated.pointsPerVerifiedParticipant,
            points_per_idea_submission: updated.pointsPerIdeaSubmission,
            points_per_attendance_confirmation: updated.pointsPerAttendanceConfirmation,
            min_verified_to_appear: updated.minVerifiedToAppear,
            target_registrations: updated.targetRegistrations,
            frozen: updated.frozen,
            frozen_at: updated.frozen ? new Date().toISOString() : null,
            public_display_mode: updated.publicDisplayMode,
            public_display_label: updated.publicDisplayLabel,
            show_rank_numbers_in_top10: updated.showRankNumbersInTop10,
            spotlight_college_id: updated.spotlightCollegeId,
            spotlight_headline: updated.spotlightHeadline,
            spotlight_text: updated.spotlightText,
            spotlight_image_url: updated.spotlightImageUrl,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'edition_slug' }
        );
      if (error) throw new Error(`Failed to update config: ${error.message}`);
    } else {
      Object.assign(mockStorage.leaderboardConfig, {
        size_threshold: updated.sizeThreshold,
        points_per_verified_participant: updated.pointsPerVerifiedParticipant,
        points_per_idea_submission: updated.pointsPerIdeaSubmission,
        points_per_attendance_confirmation: updated.pointsPerAttendanceConfirmation,
        min_verified_to_appear: updated.minVerifiedToAppear,
        target_registrations: updated.targetRegistrations,
        frozen: updated.frozen,
        frozen_at: updated.frozen ? new Date().toISOString() : null,
        public_display_mode: updated.publicDisplayMode,
        public_display_label: updated.publicDisplayLabel,
        show_rank_numbers_in_top10: updated.showRankNumbersInTop10,
        spotlight_college_id: updated.spotlightCollegeId,
        spotlight_headline: updated.spotlightHeadline,
        spotlight_text: updated.spotlightText,
        spotlight_image_url: updated.spotlightImageUrl,
      });
    }

    await this.logLeaderboardAudit({
      actorId,
      action: 'UPDATE_CONFIG',
      targetType: 'config',
      targetId: updated.editionSlug,
      reason: 'Admin modified leaderboard point weights or parameters',
      details: updates,
    });

    return updated;
  }

  async getLeaderboardRankings(params: {
    scope?: string;
    themeSlug?: string;
    limit?: number;
    offset?: number;
    query?: string;
    isAdmin?: boolean;
  }) {
    this.assertCanExecute();
    const scope = params.scope || 'overall';
    const limit = params.limit ?? 50;
    const offset = params.offset ?? 0;
    const query = (params.query || '').toLowerCase().trim();
    const isAdmin = Boolean(params.isAdmin);

    const config = await this.getLeaderboardConfig();
    const colleges = (await this.getColleges('', 'approved', true)) as CollegeRecord[];

    // Load participants
    let participants: any[] = [];
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('participants')
        .select('id,email,confirmation_status,college_id,college,verification_status,verified_at,created_at,theme,referral_code,idea_submitted,idea_submitted_at,attendance_confirmed,participant_status,age_category,edition_slug')
        .eq('edition_slug', '2026');
      if (error) throw new Error(`Failed to load participants: ${error.message}`);
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.collegeEligibleParticipants(participants);


    // Load snapshots for rank delta calculation
    const snapshots24h = await this.getLatestSnapshotRows('daily', scope);
    const snapshots7d = await this.getLatestSnapshotRows('weekly', scope);

    let rankings = LeaderboardEngine.computeRankings({
      colleges,
      participants,
      config,
      scope,
      themeSlug: params.themeSlug,
      snapshots24h,
      snapshots7d,
    });

    if (query) {
      rankings = rankings.filter(
        (r) =>
          r.college_name.toLowerCase().includes(query) ||
          (r.city && r.city.toLowerCase().includes(query)) ||
          (r.state && r.state.toLowerCase().includes(query))
      );
    }

    // Apply public recognition filtering: in recognition mode, non-admin views only see top 10
    const filteredRankings = LeaderboardEngine.filterPublicRankings(rankings, config, isAdmin);

    const total = filteredRankings.length;
    const paginated = filteredRankings.slice(offset, offset + limit);

    // Compute aggregate milestone progress
    const verifiedBuildersCount = participants.filter((p) => p.verification_status === 'verified').length;

    // Load Partner Wall (alphabetical, zero scores/ranks) for recognition mode
    const partnerWall = (await this.getPartnerWallColleges());

    // Spotlight college of the week
    let spotlightCollege = null;
    if (config.spotlightCollegeId) {
      const found = colleges.find((c) => c.id === config.spotlightCollegeId);
      if (found) {
        const collegeObj = {
          id: found.id,
          name: found.name,
          city: found.city,
          state: found.state,
          logoUrl: found.logo_consent ? found.logo_url : null,
        };
        spotlightCollege = {
          college: collegeObj,
          collegeId: found.id,
          collegeName: found.name,
          city: found.city,
          state: found.state,
          logoUrl: found.logo_consent ? found.logo_url : null,
          headline: config.spotlightHeadline || 'Spotlight Campus of the Week',
          text: config.spotlightText || 'Recognized for active innovation culture and student participation in VAYUTHON 2026.',
          imageUrl: config.spotlightImageUrl || (found.logo_consent ? found.logo_url : null) || '/banners/hero-venue-partner-v3.webp',
        };
      }
    }

    return {
      success: true,
      scope,
      themeSlug: params.themeSlug || null,
      publicDisplayMode: config.publicDisplayMode,
      publicDisplayLabel: config.publicDisplayLabel,
      showRankNumbersInTop10: config.showRankNumbersInTop10,
      total,
      limit,
      offset,
      isFrozen: Boolean(config.frozen),
      targetRegistrations: config.targetRegistrations,
      verifiedBuildersCount,
      lastUpdated: new Date().toISOString(),
      rankings: paginated,
      partnerWall,
      spotlightCollege,
    };
  }

  async getLeaderboardCollegeDetail(collegeId: string, isAdmin: boolean = false): Promise<CollegeDetailResponse> {
    this.assertCanExecute();
    const college = this.client
      ? (await this.client.from('colleges').select(PUBLIC_COLLEGE_COLUMNS).eq('id', collegeId).maybeSingle()).data as CollegeRecord | null
      : (mockStorage.colleges as any[]).find(c => c.id === collegeId);
    if (!college) throw new Error(`College ${collegeId} not found`);

    const config = await this.getLeaderboardConfig();
    const allColleges = (await this.getColleges('', 'approved', true)) as CollegeRecord[];

    let participants: any[] = [];
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('participants')
        .select('id,email,confirmation_status,college_id,college,verification_status,verified_at,created_at,theme,referral_code,idea_submitted,idea_submitted_at,attendance_confirmed,participant_status,age_category,edition_slug')
        .eq('edition_slug', '2026');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.collegeEligibleParticipants(participants);


    const details = LeaderboardEngine.getCollegeDetails({
      college,
      allColleges,
      participants,
      config,
      isAdmin,
    });
    return { ...details, college: publicCollege(college) as CollegeRecord };
  }

  /**
   * Retrieves all approved partner colleges in alphabetical order with logo consent.
   * Strips all ranks, scores, and participant counts so every college appears equally.
   */
  async getPartnerWallColleges() {
    this.assertCanExecute();
    let colleges: any[] = [];
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('colleges')
        .select('id, name, city, state, logo_url, partner_status, logo_consent')
        .eq('status', 'approved')
        .eq('partner_status', 'partner')
        .order('name', { ascending: true });
      colleges = data || [];
    } else {
      colleges = (mockStorage.colleges as any[])
        .filter((c) => c.status === 'approved' && c.partner_status === 'partner')
        .sort((a, b) => a.name.localeCompare(b.name));
    }

    return colleges.map((c) => ({
      id: c.id,
      name: c.name,
      city: c.city || null,
      state: c.state || null,
      logoUrl: c.logo_consent ? c.logo_url || null : null,
      partnerStatus: c.partner_status || 'partner',
    }));
  }

  /**
   * Onboards a partner college from the institutional partner form.
   */
  async listCollegeContactRequests() {
    this.assertCanExecute();
    if (this.client) {
      const { data, error } = await this.client.from('college_contact_change_requests').select('*').order('created_at', { ascending: false });
      if (error) throw new Error('Unable to list change requests');
      return data || [];
    }
    return mockStorage.collegeContactRequests;
  }

  async reviewCollegeContactRequest(id: string, status: 'approved' | 'rejected', actor: string) {
    this.assertCanExecute();
    if (this.client) {
      const { data, error } = await this.client.rpc('review_college_contact_request', { p_id: id, p_status: status, p_actor: actor === 'system_admin' ? null : actor });
      if (error) throw new Error('Unable to review request');
      return data;
    }
    const row = mockStorage.collegeContactRequests.find(r => r.id === id);
    if (!row || row.status !== 'pending') throw new Error('Pending request not found');
    if (status === 'approved') await this.updateCollege(row.college_id, row.proposed_fields);
    Object.assign(row, { status, reviewed_by: actor, reviewed_at: new Date().toISOString() });
    return row;
  }

  async onboardPartnerCollege(params: {
    collegeId?: string;
    collegeName: string;
    city?: string;
    state?: string;
    principalName: string;
    principalDesignation: string;
    coordinatorName: string;
    coordinatorEmail: string;
    coordinatorPhone: string;
    logoUrl?: string;
    logoConsent: boolean;
  }) {
    this.assertCanExecute();
    const cleanName = params.collegeName.trim();
    const norm = cleanName.toLowerCase().replace(/[.,/#!$%^&*;:{}=\-_`~()'"]/g, '').replace(/\s+/g, ' ').trim();

    let targetCollege: any = null;
    if (params.collegeId) {
      targetCollege = await this.getCollegeById(params.collegeId);
    }
    if (!targetCollege) {
      const existing = (mockStorage.colleges as any[]).find((c) => c.normalized_name === norm);
      if (existing) targetCollege = existing;
    }

    if (targetCollege) {
      const row = {
        id: crypto.randomUUID(), college_id: targetCollege.id,
        proposed_fields: params, status: 'pending', created_at: new Date().toISOString(), reviewed_by: null, reviewed_at: null
      };
      if (this.client) {
        const { error } = await this.client.from('college_contact_change_requests').insert(row);
        if (error) throw new Error('Unable to submit change request');
      } else mockStorage.collegeContactRequests.push(row);
      return { id: targetCollege.id, name: targetCollege.name, submittedForReview: true };
    }

    // Create new college record with 'interested' partner status
    return this.createCollege({
      name: cleanName,
      city: params.city,
      state: params.state,
      logoUrl: params.logoUrl,
      status: 'pending',
      partnerStatus: 'interested',
      principalName: params.principalName,
      principalDesignation: params.principalDesignation,
      coordinatorName: params.coordinatorName,
      coordinatorEmail: params.coordinatorEmail,
      coordinatorPhone: params.coordinatorPhone,
      logoConsent: params.logoConsent,
      milestoneTarget: 50,
    });
  }

  /**
   * Retrieves isolated coordinator dashboard metrics for an authenticated coordinator email.
   * Completely isolated: never exposes relative ranks, peer metrics, or comparisons.
   */
  async getCollegePrivateDashboard(coordinatorEmail: string): Promise<any> {
    this.assertCanExecute();
    let college: any = null;
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('colleges')
        .select('*')
        .eq('coordinator_email', coordinatorEmail.trim().toLowerCase())
        .eq('status', 'approved')
        .maybeSingle();
      college = data;
    } else {
      college = (mockStorage.colleges as any[]).find(
        (c) => c.coordinator_email?.toLowerCase() === coordinatorEmail.trim().toLowerCase() && c.status === 'approved'
      );
    }

    if (!college) {
      throw new Error('No approved college is assigned to this SPOC email');
    }

    // Load participants
    let participants: any[] = [];
    if (this.isLive && this.client) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await this.client
          .from('participants')
          .select('id,name,email,degree,graduation_year,participant_status,age_category,edition_slug,confirmation_status,college_id,verification_status,theme,idea_submitted,attendance_confirmed,team_id')
          .eq('college_id', college.id)
          .eq('edition_slug', '2026')
          .order('id')
          .range(offset, offset + 499);
        if (error) throw new Error('Unable to load student roster');
        participants.push(...(data || []));
        if (!data || data.length < 500) break;
      }
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.collegeEligibleParticipants(participants);


    const collegeParticipants = participants.filter((p) => p.college_id === college.id);
    const verifiedParticipants = collegeParticipants.filter((p) => p.verification_status === 'verified').length;
    const teamIds = new Set(collegeParticipants.map((p) => p.team_id).filter(Boolean));
    const ideaSubmissions = collegeParticipants.filter((p) => p.idea_submitted).length;
    const confirmedAttendances = collegeParticipants.filter((p) => p.attendance_confirmed).length;

    const themeBreakdown: Record<string, number> = {};
    for (const p of collegeParticipants) {
      if (p.verification_status === 'verified') {
        const t = p.theme || 'Open Innovation';
        themeBreakdown[t] = (themeBreakdown[t] || 0) + 1;
      }
    }

    const milestoneTarget = college.milestone_target || 50;
    const milestoneProgressPercent = Math.min(100, Math.round((verifiedParticipants / milestoneTarget) * 100));
    const nextMilestoneRemaining = Math.max(0, milestoneTarget - verifiedParticipants);

    // Calculate awards for this college only
    const config = await this.getLeaderboardConfig();
    const allColleges = (await this.getColleges('', 'approved', true)) as CollegeRecord[];
    const autoAwards = LeaderboardEngine.calculateAutoAwards({
      colleges: allColleges,
      participants,
      config,
    });

    const leadingAwards = autoAwards
      .filter((a) => a.leadingCollegeId === college.id)
      .map((a) => ({
        categoryId: a.categoryId,
        categoryName: a.categoryName,
        description: a.description,
        status: 'leading' as const,
      }));

    // Published awards from awards table
    let publishedAwards: any[] = [];
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('awards')
        .select('category_id, note, awarded_at, award_categories(name)')
        .eq('college_id', college.id)
        .eq('published', true);
      publishedAwards = (data || []).map((x: any) => ({
        categoryId: x.category_id,
        categoryName: x.award_categories?.name || x.category_id,
        note: x.note,
        awardedAt: x.awarded_at,
      }));
    } else {
      publishedAwards = (mockStorage.awards as any[])
        .filter((a) => a.college_id === college.id && a.published)
        .map((a) => {
          const cat = (mockStorage.awardCategories as any[]).find((c) => c.id === a.category_id);
          return {
            categoryId: a.category_id,
            categoryName: cat?.name || a.category_id,
            note: a.note,
            awardedAt: a.awarded_at,
          };
        });
    }

    return {
      college: {
        id: college.id,
        name: college.name,
        city: college.city || null,
        state: college.state || null,
        logoUrl: college.logo_url || null,
        partnerStatus: college.partner_status || 'partner',
        principalName: college.principal_name || null,
        principalDesignation: college.principal_designation || null,
        coordinatorName: college.coordinator_name || null,
        coordinatorEmail: college.coordinator_email || null,
        coordinatorPhone: college.coordinator_phone || null,
        milestoneTarget,
        circularIssued: Boolean(college.circular_issued),
        kitSent: Boolean(college.kit_sent),
      },
      circularKit: buildCollegeCircularKit({
        name: college.name,
        coordinatorName: college.coordinator_name,
        coordinatorEmail: college.coordinator_email,
        principalName: college.principal_name,
        principalDesignation: college.principal_designation,
      }),
      metrics: {
        verifiedParticipants,
        registeredTeams: teamIds.size,
        ideaSubmissions,
        confirmedAttendances,
        milestoneTarget,
        milestoneProgressPercent,
        nextMilestoneRemaining,
      },
      roster: collegeParticipants.map(p => ({
        name: p.name || '', degree: p.degree || '', graduationYear: p.graduation_year || '',
        teamId: p.team_id || '', verificationStatus: p.verification_status || 'unverified',
        attendanceConfirmed: Boolean(p.attendance_confirmed),
      })),
      themeBreakdown,
      leadingAwards,
      publishedAwards,
    };
  }

  // ============================================================================
  // Awards Module & Recognition Methods
  // ============================================================================

  async getAwardCategories() {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('award_categories')
        .select('*')
        .order('display_order', { ascending: true });
      return data || [];
    }
    return (mockStorage.awardCategories as any[]).sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  }

  async createAwardCategory(params: {
    id: string;
    name: string;
    description: string;
    ruleType: 'auto' | 'manual';
    ruleConfig?: Record<string, any>;
    eligibilityNotes?: string;
    active?: boolean;
    displayOrder?: number;
  }) {
    this.assertCanExecute();
    const record = {
      id: params.id.trim(),
      name: params.name.trim(),
      description: params.description.trim(),
      rule_type: params.ruleType,
      rule_config: params.ruleConfig || {},
      eligibility_notes: params.eligibilityNotes || null,
      active: params.active ?? true,
      display_order: params.displayOrder ?? 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('award_categories')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(`Failed to create award category: ${error.message}`);
      return data;
    }
    mockStorage.awardCategories.push(record);
    return record;
  }

  async updateAwardCategory(id: string, updates: Partial<any>) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('award_categories')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(`Failed to update category: ${error.message}`);
      return data;
    }
    const cat = (mockStorage.awardCategories as any[]).find((c) => c.id === id);
    if (!cat) throw new Error(`Award category ${id} not found`);
    Object.assign(cat, updates, { updated_at: new Date().toISOString() });
    return cat;
  }

  async deleteAwardCategory(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client.from('award_categories').delete().eq('id', id);
      if (error) throw new Error(`Failed to delete category: ${error.message}`);
    } else {
      mockStorage.awardCategories = (mockStorage.awardCategories as any[]).filter((c) => c.id !== id);
    }
    return { success: true };
  }

  async getAwards(publishedOnly = false) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      let query = this.client
        .from('awards')
        .select('id,category_id,college_id,awarded_at,note,published,certificate_generated,colleges(name,city,state,logo_url,logo_consent),award_categories(name,description,rule_type)');
      if (publishedOnly) {
        query = query.eq('published', true);
      }
      const { data } = await query;
      return (data || []).map((a: any) => ({
        id: a.id,
        categoryId: a.category_id,
        categoryName: a.award_categories?.name || a.category_id,
        categoryDescription: a.award_categories?.description,
        collegeId: a.college_id,
        collegeName: a.colleges?.name || a.college_id,
        city: a.colleges?.city,
        state: a.colleges?.state,
        logoUrl: a.colleges?.logo_consent ? a.colleges.logo_url : null,
        awardedAt: a.awarded_at,
        note: a.note,
        published: Boolean(a.published),
        certificateGenerated: Boolean(a.certificate_generated),
      }));
    }

    let list = mockStorage.awards as any[];
    if (publishedOnly) {
      list = list.filter((a) => a.published);
    }
    return list.map((a) => {
      const col = (mockStorage.colleges as any[]).find((c) => c.id === a.college_id);
      const cat = (mockStorage.awardCategories as any[]).find((c) => c.id === a.category_id);
      return {
        id: a.id,
        categoryId: a.category_id,
        categoryName: cat?.name || a.category_id,
        categoryDescription: cat?.description,
        collegeId: a.college_id,
        collegeName: col?.name || a.college_id,
        city: col?.city,
        state: col?.state,
        logoUrl: col?.logo_consent ? col.logo_url : null,
        awardedAt: a.awarded_at,
        note: a.note,
        published: Boolean(a.published),
        certificateGenerated: Boolean(a.certificate_generated),
      };
    });
  }

  async assignAward(params: {
    categoryId: string;
    collegeId: string;
    note?: string;
    published?: boolean;
    actorId?: string;
  }) {
    this.assertCanExecute();
    const college = await this.getCollegeById(params.collegeId);
    if (!college) throw new Error(`College ${params.collegeId} not found`);

    const awardRecord = {
      id: `awd-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      category_id: params.categoryId,
      college_id: params.collegeId,
      awarded_at: new Date().toISOString(),
      note: params.note || null,
      published: params.published ?? false,
      certificate_generated: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('awards')
        .upsert(awardRecord, { onConflict: 'category_id,college_id' })
        .select()
        .single();
      if (error) throw new Error(`Failed to assign award: ${error.message}`);
    } else {
      const existingIdx = (mockStorage.awards as any[]).findIndex(
        (a) => a.category_id === params.categoryId && a.college_id === params.collegeId
      );
      if (existingIdx >= 0) {
        mockStorage.awards[existingIdx] = { ...mockStorage.awards[existingIdx], ...awardRecord };
      } else {
        mockStorage.awards.push(awardRecord);
      }
    }

    await this.logLeaderboardAudit({
      actorId: params.actorId,
      action: 'ASSIGN_AWARD',
      targetType: 'award',
      targetId: params.categoryId,
      reason: `Assigned award category '${params.categoryId}' to ${college.name}`,
      details: params,
    });

    return awardRecord;
  }

  async publishAwards(categoryIds?: string[], actorId?: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      let query = this.client.from('awards').update({ published: true });
      if (categoryIds && categoryIds.length > 0) {
        query = query.in('category_id', categoryIds);
      }
      const { error } = await query;
      if (error) throw new Error(`Failed to publish awards: ${error.message}`);
    } else {
      (mockStorage.awards as any[]).forEach((a) => {
        if (!categoryIds || categoryIds.includes(a.category_id)) {
          a.published = true;
        }
      });
    }

    await this.logLeaderboardAudit({
      actorId,
      action: 'PUBLISH_AWARDS',
      targetType: 'award',
      targetId: 'all',
      reason: 'Published awards to public view',
      details: { categoryIds: categoryIds || 'all' },
    });

    return { success: true };
  }

  /**
   * Calculates auto award leaders based on current verified participants and institutional thresholds.
   */
  async calculateAutoAwards() {
    this.assertCanExecute();
    const colleges = (await this.getColleges('', 'approved', true)) as CollegeRecord[];
    let participants: any[] = [];
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('participants')
        .select('id,email,confirmation_status,college_id,verification_status,theme,solution_medium,participant_status,age_category,edition_slug')
        .eq('edition_slug', '2026');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.collegeEligibleParticipants(participants);


    const config = await this.getLeaderboardConfig();
    return LeaderboardEngine.calculateAutoAwards({
      colleges,
      participants,
      config,
    });
  }

  /**
   * Coverage Matrix helper: ensures every single partner college receives recognition.
   */
  async getAwardsCoverage() {
    this.assertCanExecute();
    const colleges = (await this.getColleges('', 'approved', true)) as CollegeRecord[];
    const awards = await this.getAwards(false);

    let participants: any[] = [];
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('participants')
        .select('id,email,confirmation_status,college_id,verification_status,theme,solution_medium,participant_status,age_category,edition_slug')
        .eq('edition_slug', '2026');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.collegeEligibleParticipants(participants);


    const config = await this.getLeaderboardConfig();
    const autoAwards = LeaderboardEngine.calculateAutoAwards({
      colleges,
      participants,
      config,
    });

    return LeaderboardEngine.calculateAwardsCoverage({
      colleges,
      awards: awards as any,
      autoLeads: autoAwards.map((a) => ({
        categoryId: a.categoryId,
        leadingCollegeId: a.leadingCollegeId,
      })),
    });
  }

  // ============================================================================
  // Credibility Page Content
  // ============================================================================

  async getCredibilityContent() {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data } = await this.client.from('event_credibility_content').select('*');
      if (data && data.length > 0) {
        const obj: Record<string, any> = {};
        data.forEach((row: any) => {
          obj[row.key] = row.content;
        });
        return obj;
      }
    }
    return mockStorage.eventCredibilityContent || {};
  }

  async updateCredibilityContent(key: string, content: any, actorId?: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('event_credibility_content')
        .upsert({ key, title: key, content, updated_at: new Date().toISOString() });
      if (error) throw new Error(`Failed to update credibility content: ${error.message}`);
    } else {
      mockStorage.eventCredibilityContent[key] = content;
    }

    await this.logLeaderboardAudit({
      actorId,
      action: 'UPDATE_CREDIBILITY_CONTENT',
      targetType: 'content',
      targetId: key,
      reason: `Updated credibility content block '${key}'`,
      details: content,
    });

    return { success: true, key, content };
  }

  async revokeParticipantRegistration(participantId: string, reason: string, actorId?: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('participants')
        .update({ verification_status: 'revoked' })
        .eq('id', participantId);
      if (error) throw new Error(`Failed to revoke registration: ${error.message}`);
    } else {
      const p = (mockStorage.participants as any[]).find((x) => x.id === participantId);
      if (!p) throw new Error(`Participant ${participantId} not found`);
      p.verification_status = 'revoked';
    }

    await this.logLeaderboardAudit({
      actorId,
      action: 'REVOKE_REGISTRATION',
      targetType: 'registration',
      targetId: participantId,
      reason,
    });

    return { success: true, participantId, status: 'revoked' };
  }

  async restoreParticipantRegistration(participantId: string, reason: string, actorId?: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { error } = await this.client
        .from('participants')
        .update({ verification_status: 'verified', verified_at: new Date().toISOString() })
        .eq('id', participantId);
      if (error) throw new Error(`Failed to restore registration: ${error.message}`);
    } else {
      const p = (mockStorage.participants as any[]).find((x) => x.id === participantId);
      if (!p) throw new Error(`Participant ${participantId} not found`);
      p.verification_status = 'verified';
      p.verified_at = new Date().toISOString();
    }

    await this.logLeaderboardAudit({
      actorId,
      action: 'RESTORE_REGISTRATION',
      targetType: 'registration',
      targetId: participantId,
      reason,
    });

    return { success: true, participantId, status: 'verified' };
  }

  async createLeaderboardSnapshot(snapshotType: 'daily' | 'weekly' | 'manual' = 'daily') {
    this.assertCanExecute();
    const config = await this.getLeaderboardConfig();
    const colleges = (await this.getColleges('', 'approved', true)) as CollegeRecord[];

    let participants: any[] = [];
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('participants')
        .select('*')
        .eq('edition_slug', '2026');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.collegeEligibleParticipants(participants);


    const scopes = ['overall', 'large', 'small', 'per_capita', 'rising'];
    const today = new Date().toISOString().split('T')[0];
    const generated: Array<{ scope: string; count: number }> = [];

    for (const sc of scopes) {
      const ranked = LeaderboardEngine.computeRankings({
        colleges,
        participants,
        config,
        scope: sc,
      });

      if (this.isLive && this.client) {
        await this.client
          .from('leaderboard_snapshots')
          .upsert(
            {
              edition_slug: '2026',
              snapshot_date: today,
              snapshot_type: snapshotType,
              scope: sc,
              ranked_rows: ranked,
              created_at: new Date().toISOString(),
            },
            { onConflict: 'edition_slug,snapshot_date,scope' }
          );
      } else {
        const existingIdx = (mockStorage.leaderboardSnapshots as any[]).findIndex(
          (s) => s.snapshot_date === today && s.scope === sc
        );
        const record = {
          id: crypto.randomUUID(),
          edition_slug: '2026',
          snapshot_date: today,
          snapshot_type: snapshotType,
          scope: sc,
          ranked_rows: ranked,
          created_at: new Date().toISOString(),
        };
        if (existingIdx !== -1) {
          (mockStorage.leaderboardSnapshots as any[])[existingIdx] = record;
        } else {
          mockStorage.leaderboardSnapshots.push(record);
        }
      }
      generated.push({ scope: sc, count: ranked.length });
    }

    return {
      success: true,
      snapshotDate: today,
      snapshotType,
      scopes: generated,
    };
  }

  async getLatestSnapshotRows(snapshotType: 'daily' | 'weekly', scope: string): Promise<LeaderboardRow[]> {
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('leaderboard_snapshots')
        .select('ranked_rows')
        .eq('edition_slug', '2026')
        .eq('scope', scope)
        .order('snapshot_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data?.ranked_rows as LeaderboardRow[]) || [];
    }

    const matching = (mockStorage.leaderboardSnapshots as any[])
      .filter((s) => s.scope === scope)
      .sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date));
    return matching[0]?.ranked_rows || [];
  }

  async logLeaderboardAudit(params: {
    actorId?: string;
    action: string;
    targetType: 'college' | 'registration' | 'participant' | 'config' | 'award' | 'content';
    targetId: string;
    reason?: string;
    details?: any;
  }) {
    const record = {
      id: crypto.randomUUID(),
      actor_id: params.actorId || null,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId,
      reason: params.reason || null,
      details: params.details || {},
      created_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      await this.client.from('leaderboard_audit_log').insert(record);
    } else {
      mockStorage.leaderboardAuditLogs.push(record);
    }
  }

  async getLeaderboardAuditLogs(limit = 100) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('leaderboard_audit_log')
        .select('*, profiles:actor_id(full_name, email)')
        .order('created_at', { ascending: false })
        .limit(limit);
      return data || [];
    }
    return [...(mockStorage.leaderboardAuditLogs as any[])]
      .reverse()
      .slice(0, limit);
  }

  async importCollegesCSV(csvText: string, actorId?: string) {
    this.assertCanExecute();
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length <= 1) {
      throw new Error('CSV file contains no data rows');
    }

    // Expected header: name, city, state, student_strength
    const header = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));
    const nameIdx = header.findIndex((h) => h === 'name' || h === 'college' || h === 'collegename');
    const cityIdx = header.findIndex((h) => h === 'city' || h === 'district');
    const stateIdx = header.findIndex((h) => h === 'state');
    const strengthIdx = header.findIndex((h) => h.includes('strength') || h.includes('students') || h.includes('size'));

    if (nameIdx === -1) {
      throw new Error("CSV must have a 'name' column");
    }

    const created: string[] = [];
    const skipped: string[] = [];

    const existingColleges = await this.getColleges('', 'all');
    const existingNorms = new Set(existingColleges.map((c) => c.normalized_name));

    for (let i = 1; i < lines.length; i++) {
      const row = lines[i].split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
      const rawName = row[nameIdx];
      if (!rawName || rawName.length < 2) continue;

      const norm = normalizeCollegeName(rawName);
      if (existingNorms.has(norm)) {
        skipped.push(rawName);
        continue;
      }

      const city = cityIdx !== -1 ? row[cityIdx] : undefined;
      const state = stateIdx !== -1 ? row[stateIdx] : undefined;
      let strength: number | undefined;
      if (strengthIdx !== -1 && row[strengthIdx]) {
        const parsed = parseInt(row[strengthIdx], 10);
        if (!isNaN(parsed) && parsed >= 0) strength = parsed;
      }

      await this.createCollege(
        {
          name: rawName,
          city,
          state,
          studentStrength: strength,
          aliases: [],
          status: 'approved',
        },
        actorId
      );
      existingNorms.add(norm);
      created.push(rawName);
    }

    return {
      success: true,
      totalRows: lines.length - 1,
      createdCount: created.length,
      skippedCount: skipped.length,
      createdColleges: created,
    };
  }

  async backfillParticipantColleges() {
    this.assertCanExecute();
    const colleges = await this.getColleges('', 'approved', true);
    let participants: any[] = [];

    if (this.isLive && this.client) {
      const { data } = await this.client.from('participants').select('*');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }

    let matchedCount = 0;
    const unmatchedList: Array<{ participantId: string; collegeText: string }> = [];

    for (const p of participants) {
      if (p.college_id) continue; // Already matched
      if (!p.college) continue;

      const pNorm = normalizeCollegeName(p.college);
      const matched = colleges.find(
        (c) =>
          c.normalized_name === pNorm ||
          (Array.isArray(c.aliases) && c.aliases.some((a: string) => normalizeCollegeName(a) === pNorm))
      );

      if (matched) {
        p.college_id = matched.id;
        if (this.isLive && this.client) {
          await this.client
            .from('participants')
            .update({ college_id: matched.id })
            .eq('id', p.id);
        }
        matchedCount++;
      } else {
        unmatchedList.push({ participantId: p.id, collegeText: p.college });
      }
    }

    return {
      success: true,
      matchedCount,
      unmatchedCount: unmatchedList.length,
      unmatched: unmatchedList,
    };
  }

  // ==========================================================================
  // Referral & Ambassador System Methods
  // ==========================================================================

  async getTeamById(teamId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('teams')
        .select('*')
        .eq('id', teamId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    return mockStorage.teams.find((t: any) => t.id === teamId) || null;
  }

  async getAmbassadorForAuthUser(authUserId: string) {
    this.assertCanExecute();
    if (!authUserId) return null;
    if (this.isLive && this.client) {
      let { data, error } = await this.client.from('ambassadors')
        .select('id,edition_slug,name,type,college,referral_code,status,auth_user_id,email')
        .eq('auth_user_id', authUserId).maybeSingle();
      if (error) throw new Error(error.message);

      // Self-heal / auto-link if unlinked but email matches
      if (!data) {
        const profile = await this.getProfile(authUserId);
        if (profile?.email) {
          const cleanEmail = profile.email.toLowerCase().trim();
          const { data: matchedAmb, error: matchErr } = await this.client.from('ambassadors')
            .select('id,edition_slug,name,type,college,referral_code,status,auth_user_id,email')
            .ilike('email', cleanEmail)
            .is('auth_user_id', null)
            .maybeSingle();
          if (!matchErr && matchedAmb) {
            await this.client.from('ambassadors')
              .update({ auth_user_id: authUserId, updated_at: new Date().toISOString() })
              .eq('id', matchedAmb.id);
            data = { ...matchedAmb, auth_user_id: authUserId };
          }
        }
      }

      if (data) {
        const profile = await this.getProfile(authUserId);
        if (profile?.role === 'admin' || profile?.role === 'super_admin') return null;
        if (profile && profile.role === 'participant' && data.status === 'approved') {
          await this.client.from('profiles').update({ role: 'ambassador', updated_at: new Date().toISOString() }).eq('id', authUserId);
        }
      }
      return data;
    }

    let ambassador = mockStorage.ambassadors.find((item: any) => item.auth_user_id === authUserId) || null;
    if (!ambassador) {
      const profile = mockStorage.profiles.find((item: any) => item.id === authUserId);
      const profileEmail = typeof profile?.email === 'string' ? profile.email.toLowerCase() : '';
      if (profileEmail) {
        const matched = mockStorage.ambassadors.find((item: any) => item.email?.toLowerCase() === profileEmail && !item.auth_user_id);
        if (matched) {
          matched.auth_user_id = authUserId;
          ambassador = matched;
        }
      }
    }
    const profile = mockStorage.profiles.find((item: any) => item.id === authUserId);
    if (profile?.role === 'admin' || profile?.role === 'super_admin') return null;
    if (ambassador && ambassador.status === 'approved' && profile && profile.role === 'participant') {
      profile.role = 'ambassador';
    }
    return ambassador;
  }

  async getAmbassadorDashboardForAuthUser(authUserId: string, editionSlug = '2026') {
    const ambassador = await this.getAmbassadorForAuthUser(authUserId);
    if (!ambassador || ambassador.status !== 'approved') return null;
    const config = await this.getEventConfig(editionSlug).catch(() => null);
    const milestones = normalizeReferralMilestones(config?.referrals_milestone_thresholds);
    const qualified = ambassador.referral_code ? await this.getQualifiedReferrals(ambassador.referral_code, config?.referrals_contest_end_at, editionSlug) : [];
    const paidCount = qualified.length;
    const board = await this.getAmbassadorLeaderboard(editionSlug);
    const rows = ambassador.type === 'influencer' ? board.influencers : board.studentAmbassadors;
    const rank = rows.find((row: any) => row.id === ambassador.id)?.rank ?? null;
    const nextMilestone = milestones.find((item) => item.threshold > paidCount) || null;
    const siteUrl = this.publicSiteUrl || DEFAULT_SITE_URL;
    return {
      referralCode: ambassador.referral_code,
      referralLink: buildReferralLink(ambassador.referral_code, siteUrl),
      paidCount,
      rank,
      category: ambassador.type,
      milestones: milestones.map((item) => ({ ...item, reached: paidCount >= item.threshold })),
      nextMilestone: nextMilestone ? { ...nextMilestone, squadsAway: nextMilestone.threshold - paidCount } : null,
      contestEndAt: config?.referrals_contest_end_at || null,
    };
  }

  private async findAuthUserByEmail(email: string) {
    if (!this.client) return null;
    const normalized = email.toLowerCase().trim();
    for (let page = 1; page <= 100; page += 1) {
      const { data, error } = await this.client.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);
      const users = data.users || [];
      const existing = users.find((user) => user.email?.toLowerCase() === normalized);
      if (existing) return existing;
      if (users.length < 1000) return null;
    }
    throw new Error('Auth user lookup exceeded the supported page limit.');
  }

  async provisionAmbassadorAuthAndGenerateSetupLink(ambassadorId: string, redirectTo: string) {
    this.assertCanExecute();
    const ambassador = await this.getAmbassadorById(ambassadorId);
    if (!ambassador) throw new Error('Ambassador not found');
    let authUserId: string | null = (ambassador as any).auth_user_id || null;

    if (this.isLive && this.client) {
      let authUser = authUserId ? null : await this.findAuthUserByEmail(ambassador.email);
      if (authUserId) {
        const { data, error } = await this.client.auth.admin.getUserById(authUserId);
        if (error) throw new Error(error.message);
        authUser = data.user;
      }
      let existingUser = Boolean(authUser);
      if (!authUser) {
        const { data, error } = await this.client.auth.admin.createUser({
          email: ambassador.email,
          email_confirm: true,
          user_metadata: { full_name: ambassador.name },
        });
        if (error) {
          if (/already (registered|exists)/i.test(error.message)) {
            authUser = await this.findAuthUserByEmail(ambassador.email);
            existingUser = Boolean(authUser);
          }
          else throw new Error(error.message);
        } else authUser = data.user;
      }
      if (!authUser) throw new Error('Could not create or locate the ambassador authentication account.');
      const existingProfile = await this.getProfile(authUser.id);
      if (existingProfile?.role === 'admin' || existingProfile?.role === 'super_admin') {
        throw new Error('This email belongs to an admin account. Ask the applicant to use a different email address.');
      }
      authUserId = authUser.id;
      const { error: linkError } = await this.client.from('ambassadors').update({ auth_user_id: authUserId, updated_at: new Date().toISOString() }).eq('id', ambassadorId);
      if (linkError) throw new Error(linkError.message);
      if (existingProfile?.role === 'participant') {
        await this.client.from('profiles').update({ role: 'ambassador', updated_at: new Date().toISOString() }).eq('id', authUserId);
      }
      if (existingUser) return { setupLink: undefined, authUserId, existingUser };
      const { data, error } = await this.client.auth.admin.generateLink({
        type: 'recovery',
        email: ambassador.email,
        options: { redirectTo },
      });
      if (error) throw new Error(error.message);
      const actionLink = data.properties?.action_link;
      if (!actionLink) throw new Error('Supabase did not return a password setup link.');
      return { setupLink: actionLink, authUserId, existingUser };
    }

    let authUser = authUserId ? mockStorage.users.find((user: any) => user.id === authUserId) : mockStorage.users.find((user: any) => user.email?.toLowerCase() === ambassador.email.toLowerCase());
    const existingUser = Boolean(authUser);
    const profile = authUser ? mockStorage.profiles.find((item: any) => item.id === (authUser as any).id) : null;
    if (profile?.role === 'admin' || profile?.role === 'super_admin') {
      throw new Error('This email belongs to an admin account. Ask the applicant to use a different email address.');
    }
    if (!authUser) {
      authUser = { id: `usr_${crypto.randomUUID()}`, email: ambassador.email.toLowerCase(), fullName: ambassador.name, role: 'ambassador', password: null, created_at: new Date().toISOString(), banned: false };
      mockStorage.users.push(authUser);
      mockStorage.profiles.push({ id: authUser.id, email: ambassador.email.toLowerCase(), full_name: ambassador.name, role: 'ambassador' });
    } else if (profile?.role === 'participant') {
      authUser.role = 'ambassador';
      profile.role = 'ambassador';
    }
    authUserId = String((authUser as any).id);
    (ambassador as any).auth_user_id = authUserId;
    if (existingUser) return { setupLink: undefined, authUserId, existingUser };
    const token = `mock-jwt-${authUserId}`;
    return { setupLink: `${redirectTo}#access_token=${encodeURIComponent(token)}&type=recovery`, authUserId, existingUser };
  }

  async generateAmbassadorPasswordResetLink(ambassadorId: string, redirectTo: string, actorId: string) {
    this.assertCanExecute();
    const ambassador = await this.getAmbassadorById(ambassadorId);
    if (!ambassador || ambassador.status !== 'approved' || !(ambassador as any).auth_user_id) throw new Error('Approved ambassador auth account not found.');
    let link: string;
    if (this.isLive && this.client) {
      const { data, error } = await this.client.auth.admin.generateLink({ type: 'recovery', email: ambassador.email, options: { redirectTo } });
      if (error) throw new Error(error.message);
      link = data.properties?.action_link || '';
      if (!link) throw new Error('Supabase did not return a password reset link.');
      const { data: audit, error: auditError } = await this.client.from('ambassador_auth_audit').insert({ ambassador_id: ambassadorId, auth_user_id: (ambassador as any).auth_user_id, action: 'password_reset_link_generated', actor_id: actorId }).select('id,created_at,actor_id').single();
      if (auditError) throw new Error(auditError.message);
      return { resetLink: link, audit };
    }
    link = `${redirectTo}#access_token=mock-jwt-${encodeURIComponent((ambassador as any).auth_user_id)}&type=recovery`;
    const audit = { id: crypto.randomUUID(), ambassador_id: ambassadorId, auth_user_id: (ambassador as any).auth_user_id, action: 'password_reset_link_generated', actor_id: actorId, created_at: new Date().toISOString() };
    mockStorage.ambassadorAuthAudit.push(audit);
    return { resetLink: link, audit: { id: audit.id, created_at: audit.created_at, actor_id: actorId } };
  }

  async claimAmbassadorPasswordResetRequest(email: string) {
    this.assertCanExecute();
    const normalized = email.toLowerCase().trim();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
    const emailHash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('claim_ambassador_password_reset', { p_email_hash: emailHash });
      if (error) throw new Error(error.message);
      return data === true;
    }
    const now = Date.now();
    const previous = mockStorage.ambassadorPasswordResetRequests.get(emailHash) || 0;
    if (now - previous < 60 * 60 * 1000) return false;
    mockStorage.ambassadorPasswordResetRequests.set(emailHash, now);
    return true;
  }

  async requestAmbassadorPasswordReset(email: string, redirectTo: string) {
    this.assertCanExecute();
    const normalized = email.toLowerCase().trim();
    let ambassador: any;
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('ambassadors').select('id,auth_user_id,status').eq('email', normalized).eq('status', 'approved').maybeSingle();
      if (error) throw new Error(error.message);
      ambassador = data;
    } else ambassador = mockStorage.ambassadors.find((row: any) => row.email?.toLowerCase() === normalized && row.status === 'approved');
    if (!ambassador?.auth_user_id) return { success: true };
    if (this.isLive && this.client) {
      const authClient = createClient(this.supabaseUrl, this.supabaseAnonKey || this.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await authClient.auth.resetPasswordForEmail(normalized, { redirectTo });
      if (error) throw new Error(error.message);
    } else {
      mockStorage.sentEmails.push({ to: normalized, template_type: 'supabase_password_recovery', redirectTo });
    }
    return { success: true };
  }

  async updateAmbassadorAuthAccess(ambassadorId: string, active: boolean) {
    this.assertCanExecute();
    const ambassador = await this.getAmbassadorById(ambassadorId);
    const authUserId = (ambassador as any)?.auth_user_id;
    if (!authUserId) return { success: true };
    const profile = await this.getProfile(authUserId);
    const hasElevatedRole = Boolean(profile?.role && profile.role !== 'participant' && profile.role !== 'ambassador');
    const team = profile?.email ? await this.getTeamForUser(authUserId, profile.email, 'id').catch(() => null) : null;
    const hasOtherRole = hasElevatedRole || Boolean(team);
    const previouslyBannedByAmbassador = (ambassador as any).auth_access_banned_by_ambassador === true;

    if (this.isLive && this.client) {
      let currentlyBanned = false;
      if (!active) {
        const { data, error } = await this.client.auth.admin.getUserById(authUserId);
        if (error) throw new Error(error.message);
        currentlyBanned = Boolean(data.user?.banned_until && Date.parse(data.user.banned_until) > Date.now());
      }
      const shouldBeBanned = !active && !hasOtherRole && (previouslyBannedByAmbassador || !currentlyBanned);
      const { error: flagError } = await this.client.from('ambassadors').update({ auth_access_banned_by_ambassador: shouldBeBanned }).eq('id', ambassadorId);
      if (flagError) throw new Error(flagError.message);
      if (shouldBeBanned || (active && previouslyBannedByAmbassador) || (!active && hasOtherRole && previouslyBannedByAmbassador)) {
        const { error } = await this.client.auth.admin.updateUserById(authUserId, { ban_duration: shouldBeBanned ? '876000h' : 'none' });
        if (error) {
          await this.client.from('ambassadors').update({ auth_access_banned_by_ambassador: previouslyBannedByAmbassador }).eq('id', ambassadorId);
          throw new Error(error.message);
        }
      }
      (ambassador as any).auth_access_banned_by_ambassador = shouldBeBanned;
      return { success: true };
    }
    const user = mockStorage.users.find((item: any) => item.id === authUserId) as any;
    const currentlyBannedByOtherMechanism = Boolean(user?.banned && !previouslyBannedByAmbassador);
    const shouldBeBanned = !active && !hasOtherRole && (previouslyBannedByAmbassador || !currentlyBannedByOtherMechanism);
    if (user && (shouldBeBanned || previouslyBannedByAmbassador)) user.banned = shouldBeBanned;
    (ambassador as any).auth_access_banned_by_ambassador = shouldBeBanned;
    return { success: true };
  }

  async processAmbassadorMilestonesForTeam(teamId: string) {
    this.assertCanExecute();
    let team: any;
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('teams').select('id,edition_slug,referred_by_code,referrer_type,referrer_id').eq('id', teamId).maybeSingle();
      if (error) throw new Error(error.message);
      team = data;
    } else team = mockStorage.teams.find((item: any) => item.id === teamId);
    if (!team || !['student_ambassador', 'influencer'].includes(team.referrer_type || '') || !team.referred_by_code) return [];

    let ambassador: any;
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('ambassadors').select('id,name,email,type,referral_code,status').eq('id', team.referrer_id).eq('status', 'approved').maybeSingle();
      if (error) throw new Error(error.message);
      ambassador = data;
    } else ambassador = mockStorage.ambassadors.find((item: any) => item.id === team.referrer_id && item.status === 'approved');
    if (!ambassador) return [];

    const config = await this.getEventConfig(team.edition_slug || '2026').catch(() => null);
    const milestones = normalizeReferralMilestones(config?.referrals_milestone_thresholds);
    const count = (await this.getQualifiedReferrals(ambassador.referral_code, config?.referrals_contest_end_at, team.edition_slug || '2026')).length;
    const created: any[] = [];
    for (const milestone of milestones.filter((item) => count >= item.threshold)) {
      if (this.isLive && this.client) {
        const { data, error } = await this.client.from('ambassador_milestone_events').upsert({ ambassador_id: ambassador.id, threshold: milestone.threshold }, { onConflict: 'ambassador_id,threshold', ignoreDuplicates: true }).select('id,ambassador_id,threshold,reached_at,email_status').maybeSingle();
        if (error) throw new Error(error.message);
        if (data) created.push({ ...data, reward_label: milestone.reward_label });
      } else {
        const existing = mockStorage.ambassadorMilestoneEvents.find((item: any) => item.ambassador_id === ambassador.id && item.threshold === milestone.threshold);
        if (!existing) {
          const event = { id: crypto.randomUUID(), ambassador_id: ambassador.id, threshold: milestone.threshold, reached_at: new Date().toISOString(), email_status: 'pending', email_error: null, email_sent_at: null, reward_given: false, reward_given_at: null, reward_given_by: null };
          mockStorage.ambassadorMilestoneEvents.push(event);
          created.push({ ...event, reward_label: milestone.reward_label });
        }
      }
    }
    return created.map((event) => ({ ambassador: { id: ambassador.id, name: ambassador.name, email: ambassador.email, type: ambassador.type }, event, paidCount: count, editionSlug: team.edition_slug || '2026' }));
  }

  async updateAmbassadorMilestoneEmailStatus(eventId: string, status: 'sent' | 'failed' | 'skipped', error?: string | null) {
    const patch = { email_status: status, email_error: error || null, email_sent_at: status === 'sent' ? new Date().toISOString() : null };
    if (this.isLive && this.client) {
      const { data, error: updateError } = await this.client.from('ambassador_milestone_events').update(patch).eq('id', eventId).select().single();
      if (updateError) throw new Error(updateError.message);
      return data;
    }
    const event = mockStorage.ambassadorMilestoneEvents.find((item: any) => item.id === eventId) as any;
    if (event) Object.assign(event, patch);
    return event;
  }

  async getAmbassadorMilestoneEvents(editionSlug = '2026') {
    let events: any[] = [];
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('ambassador_milestone_events').select('*, ambassadors!inner(id,edition_slug,name,email,phone,type,college,referral_code)').eq('ambassadors.edition_slug', editionSlug).order('threshold', { ascending: true });
      if (error) throw new Error(error.message);
      events = data || [];
    } else {
      const ambassadorById = new Map(mockStorage.ambassadors.filter((item: any) => item.edition_slug === editionSlug).map((item: any) => [item.id, item]));
      events = mockStorage.ambassadorMilestoneEvents.flatMap((event: any) => {
        const ambassador = ambassadorById.get(event.ambassador_id);
        return ambassador ? [{ ...event, ambassadors: ambassador }] : [];
      });
    }
    return Promise.all(events.map(async (event) => {
      const ambassador = event.ambassadors;
      const qualified = await this.getQualifiedReferrals(ambassador.referral_code || '', null, editionSlug);
      return { ...event, ambassador, stillQualifies: qualified.length >= Number(event.threshold), noLongerQualifies: qualified.length < Number(event.threshold) };
    }));
  }

  async setAmbassadorMilestoneReward(eventId: string, given: boolean, actor: string) {
    const patch = { reward_given: given, reward_given_at: given ? new Date().toISOString() : null, reward_given_by: given ? actor : null };
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('ambassador_milestone_events').update(patch).eq('id', eventId).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    const event = mockStorage.ambassadorMilestoneEvents.find((item: any) => item.id === eventId) as any;
    if (!event) throw new Error('Milestone event not found');
    Object.assign(event, patch);
    return event;
  }

  async resolveReferralCode(
    code: string,
    captainEmail?: string,
    captainPhone?: string,
    editionSlug: string = '2026'
  ): Promise<{ code: string; type: 'squad' | 'student_ambassador' | 'influencer'; id: string; name: string } | null> {
    if (!code || typeof code !== 'string') return null;
    const cleanCode = code.trim().toUpperCase();
    if (!isValidReferralCodeFormat(cleanCode)) return null;

    const config = await this.getEventConfig(editionSlug).catch(() => null);
    if (config && config.referrals_enabled === false) return null;

    const normEmail = captainEmail?.toLowerCase().trim() || '';
    const normPhone = captainPhone?.replace(/\D/g, '') || '';

    // 1. Check approved ambassadors
    if (this.isLive && this.client) {
      const { data: ambassador } = await this.client
        .from('ambassadors')
        .select('id, name, email, phone, type, status, referral_code')
        .eq('edition_slug', editionSlug)
        .eq('referral_code', cleanCode)
        .eq('status', 'approved')
        .maybeSingle();

      if (ambassador) {
        // Self-referral checks
        if (normEmail && ambassador.email?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && ambassador.phone?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: ambassador.type as 'student_ambassador' | 'influencer',
          id: ambassador.id,
          name: ambassador.name,
        };
      }
    } else {
      const amb = mockStorage.ambassadors.find(
        (a: any) =>
          a.edition_slug === editionSlug &&
          a.status === 'approved' &&
          (a.referral_code || '').toUpperCase() === cleanCode
      );
      if (amb) {
        if (normEmail && (amb.email as string)?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && (amb.phone as string)?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: amb.type as 'student_ambassador' | 'influencer',
          id: amb.id as string,
          name: amb.name as string,
        };
      }
    }

    // 2. Check squads (teams)
    if (this.isLive && this.client) {
      const { data: squad } = await this.client
        .from('teams')
        .select('id, team_name, captain_email, captain_phone, referral_code')
        .eq('edition_slug', editionSlug)
        .eq('referral_code', cleanCode)
        .maybeSingle();

      if (squad) {
        // Self-referral checks
        if (normEmail && squad.captain_email?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && squad.captain_phone?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: 'squad',
          id: squad.id,
          name: squad.team_name,
        };
      }
    } else {
      const squad = mockStorage.teams.find(
        (t: any) =>
          t.edition_slug === editionSlug &&
          (t.referral_code || '').toUpperCase() === cleanCode
      );
      if (squad) {
        if (normEmail && (squad.captain_email as string)?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && (squad.captain_phone as string)?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: 'squad',
          id: squad.id as string,
          name: squad.team_name as string,
        };
      }
    }

    return null;
  }

  async getQualifiedReferrals(code: string, contestEndAt?: string | null, editionSlug = '2026') {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return [];
    const referrals = await this.getQualifiedReferralsByCode([normalized], contestEndAt, editionSlug);
    return referrals.get(normalized) || [];
  }

  private async getQualifiedReferralsByCode(codes: string[], contestEndAt: string | null | undefined, editionSlug: string) {
    const results = new Map<string, Array<{ team: any; payment: any; paymentTimestamp: string }>>();
    const normalizedCodes = [...new Set(codes.map((code) => code.trim().toUpperCase()).filter(Boolean))];
    if (!normalizedCodes.length) return results;

    let teams: any[];
    if (this.isLive && this.client) {
      teams = [];
      // Bound the query URL while loading all relevant squads and their qualifying data in batches.
      for (let offset = 0; offset < normalizedCodes.length; offset += 100) {
        const batch = normalizedCodes.slice(offset, offset + 100);
        const rows = await readAllPages<any>(async (from, to) => this.client!
          .from('teams')
          .select(`id, public_id, team_name, captain_name, captain_email, captain_phone, status, referred_by_code, created_at,
                   payments(id, team_id, amount, status, provider, verified_at, created_at), referral_exclusions(restored_at)`, from === 0 ? { count: 'exact' } : undefined)
          .eq('edition_slug', editionSlug)
          .in('referred_by_code', batch)
          .in('status', ['confirmed', 'checked_in'])
          .order('id')
          .order('created_at', { referencedTable: 'payments' })
          .order('id', { referencedTable: 'payments' })
          .range(from, to), 'referred squads');
        teams.push(...rows);
      }
    } else {
      const codeSet = new Set(normalizedCodes);
      const exclusions = new Set(mockStorage.referralExclusions.filter((row: any) => !row.restored_at).map((row: any) => row.team_id));
      const paymentsByTeam = new Map<string, any[]>();
      for (const payment of mockStorage.payments) {
        const teamId = String(payment.team_id);
        const payments = paymentsByTeam.get(teamId) || [];
        payments.push(payment);
        paymentsByTeam.set(teamId, payments);
      }
      teams = mockStorage.teams
        .filter((team) => team.edition_slug === editionSlug && codeSet.has(String(team.referred_by_code || '').toUpperCase())
          && ['confirmed', 'checked_in'].includes(String(team.status)) && !exclusions.has(String(team.id)))
        .map((team) => ({ ...team, payments: paymentsByTeam.get(String(team.id)) || [] }));
    }

    const cutoff = contestEndAt ? Date.parse(contestEndAt) : NaN;
    for (const { payments, referral_exclusions: exclusions, ...team } of teams) {
      // PostgREST can embed the unique exclusion as an object or an array.
      if (Array.isArray(exclusions) ? exclusions.some((row) => !row.restored_at) : exclusions && !exclusions.restored_at) continue;
      if (payments.some((payment: any) => ['refunded', 'cancelled'].includes(payment.status) || payment.refunded === true)) continue;
      const payment = payments.find((row: any) => row.status === 'success' && Number(row.amount) > 0);
      if (!payment) continue;
      const paymentTimestamp = payment.verified_at || payment.created_at || team.created_at;
      if (Date.parse(paymentTimestamp) > cutoff) continue;
      const code = team.referred_by_code.toUpperCase();
      const qualified = results.get(code) || [];
      qualified.push({ team, payment, paymentTimestamp });
      results.set(code, qualified);
    }
    for (const qualified of results.values()) {
      qualified.sort((a, b) => Date.parse(a.paymentTimestamp) - Date.parse(b.paymentTimestamp));
    }
    return results;
  }

  async isSquadRegisteredAndPaid(team: any): Promise<boolean> {
    if (!team || !['confirmed', 'checked_in'].includes(team.status)) {
      return false;
    }

    let payments: any[] = [];
    if (Array.isArray(team.payments)) {
      payments = team.payments;
    } else if (this.isLive && this.client && team.id) {
      const { data, error } = await this.client
        .from('payments')
        .select('status')
        .eq('team_id', team.id);
      if (error) throw new Error(error.message);
      payments = data || [];
    } else if (team.id) {
      payments = mockStorage.payments.filter((p: any) => p.team_id === team.id);
    }

    const hasRefundedOrCancelled = payments.some(
      (p: any) => p.status === 'refunded' || p.status === 'cancelled' || p.refunded === true
    );
    if (!hasRefundedOrCancelled) return true;
    return payments.some((p: any) => p.status === 'success');
  }

  async getSquadReferralStats(teamId: string, editionSlug: string = '2026') {
    const team = await this.getTeamById(teamId);
    if (!team) {
      return {
        referralCode: '',
        referralLink: '',
        paidReferralCount: 0,
        rewardEligible: false,
      };
    }

    let code = team.referral_code;
    if (!code) {
      code = generateSquadReferralCode();
      if (this.isLive && this.client) {
        await this.client.from('teams').update({ referral_code: code }).eq('id', teamId);
      } else {
        team.referral_code = code;
      }
    }

    const [qualified, rewardEligible] = await Promise.all([
      this.getQualifiedReferrals(code, null, editionSlug),
      this.isSquadRegisteredAndPaid(team),
    ]);
    const siteUrl = this.publicSiteUrl || DEFAULT_SITE_URL;

    return {
      referralCode: code,
      referralLink: buildReferralLink(code, siteUrl),
      paidReferralCount: qualified.length,
      rewardEligible,
    };
  }

  async createAmbassadorApplication(params: {
    editionSlug?: string;
    name: string;
    email: string;
    phone: string;
    college?: string;
    year?: string;
    type: 'student_ambassador' | 'influencer';
    socialHandles?: Record<string, string>;
    audienceSize?: string;
    termsAccepted?: boolean;
    termsVersion?: string;
  }) {
    this.assertCanExecute();
    if (params.termsAccepted === false) throw new Error('Contest rules acceptance is required.');
    const edition = params.editionSlug || '2026';
    const cleanEmail = params.email.toLowerCase().trim();
    const cleanPhone = params.phone.trim();

    if (this.isLive && this.client) {
      const { data: existing } = await this.client
        .from('ambassadors')
        .select('id, status')
        .eq('edition_slug', edition)
        .eq('email', cleanEmail)
        .maybeSingle();

      if (existing) {
        throw new Error(`An ambassador application with email '${cleanEmail}' already exists (status: ${existing.status}).`);
      }

      const { data, error } = await this.client
        .from('ambassadors')
        .insert({
          edition_slug: edition,
          name: params.name.trim(),
          email: cleanEmail,
          phone: cleanPhone,
          college: params.college?.trim() || null,
          year: params.year?.trim() || null,
          type: params.type,
          social_handles: params.socialHandles || {},
          audience_size: params.audienceSize?.trim() || null,
          terms_accepted_at: params.termsAccepted === true ? new Date().toISOString() : null,
          terms_version: params.termsAccepted === true ? params.termsVersion || '2026-11-09-v1' : null,
          status: 'pending',
          email_status: 'pending',
          email_error: null,
          email_sent_at: null,
        })
        .select()
        .single();

      if (error) throw new Error(error.message);
      return data;
    }

    const existing = mockStorage.ambassadors.find(
      (a: any) => a.edition_slug === edition && (a.email as string)?.toLowerCase().trim() === cleanEmail
    );
    if (existing) {
      throw new Error(`An ambassador application with email '${cleanEmail}' already exists (status: ${(existing as any).status}).`);
    }

    const record = {
      id: crypto.randomUUID(),
      edition_slug: edition,
      name: params.name.trim(),
      email: cleanEmail,
      phone: cleanPhone,
      college: params.college?.trim() || null,
      year: params.year?.trim() || null,
      type: params.type,
      social_handles: params.socialHandles || {},
      audience_size: params.audienceSize?.trim() || null,
      terms_accepted_at: params.termsAccepted === true ? new Date().toISOString() : null,
      terms_version: params.termsAccepted === true ? params.termsVersion || '2026-11-09-v1' : null,
      status: 'pending',
      referral_code: null,
      notes: null,
      reviewed_at: null,
      email_status: 'pending',
      email_error: null,
      email_sent_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    mockStorage.ambassadors.push(record);
    return record;
  }

  async getAmbassadorLeaderboard(editionSlug: string = '2026', options: { ignoreSnapshot?: boolean } = {}) {
    const config = await this.getEventConfig(editionSlug).catch(() => null);
    const contestEndAt = config?.referrals_contest_end_at || null;
    const milestones = normalizeReferralMilestones(config?.referrals_milestone_thresholds);

    let ambassadors: any[] = [];
    if (this.isLive && this.client) {
      ambassadors = await readAllPages(async (from, to) => this.client!
        .from('ambassadors')
        .select('id,name,college,type,referral_code,created_at', from === 0 ? { count: 'exact' } : undefined)
        .eq('edition_slug', editionSlug)
        .eq('status', 'approved')
        .order('id')
        .range(from, to), 'approved ambassadors');
    } else {
      ambassadors = mockStorage.ambassadors.filter(
        (a: any) => a.edition_slug === editionSlug && a.status === 'approved'
      );
    }

    const referrals = await this.getQualifiedReferralsByCode(
      ambassadors.map((ambassador) => ambassador.referral_code || ''),
      contestEndAt,
      editionSlug,
    );
    const scoredAmbassadors = ambassadors.map((ambassador) => {
      const qualified = referrals.get((ambassador.referral_code || '').trim().toUpperCase()) || [];
      const paidCount = qualified.length;
      return {
        id: ambassador.id,
        name: ambassador.name,
        college: ambassador.college || null,
        type: ambassador.type as 'student_ambassador' | 'influencer',
        referralCode: ambassador.referral_code,
        paidCount,
        nthPaymentAt: qualified.at(-1)?.paymentTimestamp ?? null,
        createdAt: ambassador.created_at,
        milestoneBadges: milestones.filter((milestone) => paidCount >= milestone.threshold).map((milestone) => ({ threshold: milestone.threshold, rewardLabel: milestone.reward_label })),
      };
    });

    const sortAmbassadors = (list: typeof scoredAmbassadors) => {
      return [...list].sort((a, b) => {
        // 1. Paid count descending
        if (b.paidCount !== a.paidCount) {
          return b.paidCount - a.paidCount;
        }
        // 2. Earliest payment time of Nth referral (tie-breaker)
        if (a.nthPaymentAt && b.nthPaymentAt) {
          const timeA = new Date(a.nthPaymentAt).getTime();
          const timeB = new Date(b.nthPaymentAt).getTime();
          if (timeA !== timeB) return timeA - timeB;
        } else if (a.nthPaymentAt && !b.nthPaymentAt) {
          return -1;
        } else if (!a.nthPaymentAt && b.nthPaymentAt) {
          return 1;
        }
        // 3. Fallback to registration time ascending
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });
    };

    const studentAmbassadorsRaw = scoredAmbassadors.filter((a) => a.type === 'student_ambassador');
    const influencersRaw = scoredAmbassadors.filter((a) => a.type === 'influencer');

    const sortedStudents = sortAmbassadors(studentAmbassadorsRaw);
    const sortedInfluencers = sortAmbassadors(influencersRaw);

    const formatLeaderboardRows = (list: typeof sortedStudents) =>
      list.map((item, index) => ({
        rank: index + 1,
        id: item.id,
        name: item.name,
        college: item.college,
        paidCount: item.paidCount,
        milestoneBadges: item.milestoneBadges,
        tieBreakTimestamp: item.nthPaymentAt,
      }));

    let studentRows = formatLeaderboardRows(sortedStudents);
    let influencerRows = formatLeaderboardRows(sortedInfluencers);
    let finalized = false;
    if (!options.ignoreSnapshot && contestEndAt && new Date(contestEndAt).getTime() <= Date.now()) {
      for (const [category, key] of [['student_ambassador', 'student'], ['influencer', 'influencer']] as const) {
        let snapshot: any = null;
        if (this.isLive && this.client) {
          const { data } = await this.client.from('referral_leaderboard_snapshots').select('ranked_rows').eq('edition_slug', editionSlug).eq('category', category).order('taken_at', { ascending: false }).limit(1).maybeSingle();
          snapshot = data;
        } else {
          snapshot = mockStorage.referralLeaderboardSnapshots.filter((row: any) => row.edition_slug === editionSlug && row.category === category).sort((a: any, b: any) => String(b.taken_at).localeCompare(String(a.taken_at)))[0];
        }
        if (Array.isArray(snapshot?.ranked_rows)) {
          const rows = snapshot.ranked_rows.map((row: any) => ({ id: row.ambassadorId, rank: row.rank, name: row.displayName, college: row.college, paidCount: row.paidCount, milestoneBadges: row.milestoneBadges || [] }));
          finalized = true;
          if (key === 'student') studentRows = rows;
          else influencerRows = rows;
        }
      }
    }

    return {
      studentAmbassadors: studentRows,
      influencers: influencerRows,
      approvedAmbassadorCount: scoredAmbassadors.length,
      paidReferralCount: scoredAmbassadors.reduce((total, ambassador) => total + ambassador.paidCount, 0),
      contestEndAt,
      milestoneThresholds: milestones,
      finalized,
    };
  }

  async freezeAmbassadorStandings(editionSlug: string, takenBy: string) {
    this.assertCanExecute();
    const board = await this.getAmbassadorLeaderboard(editionSlug, { ignoreSnapshot: true });
    const entries = [
      { category: 'student_ambassador', rows: board.studentAmbassadors },
      { category: 'influencer', rows: board.influencers },
    ];
    const now = new Date().toISOString();
    const records = entries.map((entry) => ({
      edition_slug: editionSlug,
      taken_at: now,
      taken_by: takenBy,
      category: entry.category,
      ranked_rows: entry.rows.map((row: any) => ({ rank: row.rank, ambassadorId: row.id, displayName: row.name, college: row.college, paidCount: row.paidCount, tieBreakTimestamp: row.tieBreakTimestamp || null, milestoneBadges: row.milestoneBadges || [] })),
    }));
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('referral_leaderboard_snapshots').insert(records).select();
      if (error) throw new Error(error.message);
      return data || [];
    }
    const snapshots = records.map((record) => ({ id: crypto.randomUUID(), ...record }));
    mockStorage.referralLeaderboardSnapshots.push(...snapshots);
    return snapshots;
  }

  async listReferralLeaderboardSnapshots(editionSlug = '2026') {
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('referral_leaderboard_snapshots').select('id,edition_slug,taken_at,taken_by,category').eq('edition_slug', editionSlug).order('taken_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    return mockStorage.referralLeaderboardSnapshots.filter((row: any) => row.edition_slug === editionSlug).sort((a: any, b: any) => String(b.taken_at).localeCompare(String(a.taken_at)));
  }

  async setReferralExclusion(teamId: string, reason: string, actor: string, excluded = true) {
    this.assertCanExecute();
    const cleanReason = reason.trim();
    if (excluded && !cleanReason) throw new Error('A reason is required to exclude a referral.');
    const now = new Date().toISOString();
    if (this.isLive && this.client) {
      if (excluded) {
        const { data, error } = await this.client.from('referral_exclusions').upsert({ team_id: teamId, reason: cleanReason, excluded_by: actor, excluded_at: now, restored_by: null, restored_at: null }, { onConflict: 'team_id' }).select().single();
        if (error) throw new Error(error.message);
        return data;
      }
      const { data, error } = await this.client.from('referral_exclusions').update({ restored_by: actor, restored_at: now }).eq('team_id', teamId).is('restored_at', null).select().maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    const record = mockStorage.referralExclusions.find((item: any) => item.team_id === teamId);
    if (excluded) {
      if (record) Object.assign(record, { reason: cleanReason, excluded_by: actor, excluded_at: now, restored_by: null, restored_at: null });
      else mockStorage.referralExclusions.push({ id: crypto.randomUUID(), team_id: teamId, reason: cleanReason, excluded_by: actor, excluded_at: now, restored_by: null, restored_at: null });
      return mockStorage.referralExclusions.find((item: any) => item.team_id === teamId);
    }
    if (record && !record.restored_at) Object.assign(record, { restored_by: actor, restored_at: now });
    return record || null;
  }

  async getReferralExclusionRecords(editionSlug = '2026') {
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('referral_exclusions').select('id,team_id,reason,excluded_by,excluded_at,restored_by,restored_at,teams!inner(id,edition_slug,team_name,public_id,referred_by_code,referrer_type)').eq('teams.edition_slug', editionSlug).is('restored_at', null).order('excluded_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    const teams = new Map(mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug).map((team: any) => [team.id, team]));
    return mockStorage.referralExclusions.flatMap((record: any) => {
      const team = teams.get(record.team_id);
      return team && !record.restored_at ? [{ ...record, teams: { id: team.id, edition_slug: team.edition_slug, team_name: team.team_name, public_id: team.public_id, referred_by_code: team.referred_by_code, referrer_type: team.referrer_type } }] : [];
    });
  }

  async setSquadPublicReferralPreference(teamId: string, visible: boolean) {
    this.assertCanExecute();
    const teamRecord = await this.getTeamById(teamId);
    if (!teamRecord) throw new Error('Squad not found');
    if (Boolean(visible) && !(await this.isSquadRegisteredAndPaid(teamRecord))) {
      throw new Error('Complete your squad registration and payment before claiming rewards or joining the Top Referring Squads list.');
    }
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('teams').update({ show_in_top_referrers: Boolean(visible) }).eq('id', teamId).select('id,show_in_top_referrers').single();
      if (error) throw new Error(error.message);
      return data;
    }
    teamRecord.show_in_top_referrers = Boolean(visible);
    return { id: teamRecord.id, show_in_top_referrers: teamRecord.show_in_top_referrers };
  }

  async getTopReferringSquads(editionSlug = '2026') {
    const config = await this.getEventConfig(editionSlug).catch(() => null);
    if (!config?.public_top_referring_squads_enabled) return { enabled: false, threshold: config?.referrals_top_squad_threshold || 3, squads: [] };
    let teams: any[] = [];
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('teams').select('id,team_name,status,referral_code,show_in_top_referrers').eq('edition_slug', editionSlug).eq('show_in_top_referrers', true).in('status', ['confirmed', 'checked_in']).not('referral_code', 'is', null);
      if (error) throw new Error(error.message);
      teams = data || [];
    } else teams = mockStorage.teams.filter((item: any) => item.edition_slug === editionSlug && item.show_in_top_referrers === true && ['confirmed', 'checked_in'].includes(item.status) && item.referral_code);
    const eligibleTeams = (await Promise.all(teams.map(async (team) => ((await this.isSquadRegisteredAndPaid(team)) ? team : null)))).filter(Boolean) as any[];
    const squads = await Promise.all(eligibleTeams.map(async (team) => ({ teamName: team.team_name, paidCount: (await this.getQualifiedReferrals(team.referral_code, config?.referrals_contest_end_at, editionSlug)).length })));
    const threshold = Math.max(1, Number(config.referrals_top_squad_threshold) || 3);
    return { enabled: true, threshold, squads: squads.filter((squad) => squad.paidCount >= threshold).sort((a, b) => b.paidCount - a.paidCount || a.teamName.localeCompare(b.teamName)).slice(0, 10) };
  }

  async getAllAmbassadors(editionSlug: string = '2026') {
    let ambassadors: any[] = [];
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('ambassadors')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      ambassadors = data || [];
    } else {
      ambassadors = [...mockStorage.ambassadors]
        .filter((a: any) => a.edition_slug === editionSlug)
        .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }

    const config = await this.getEventConfig(editionSlug).catch(() => null);
    const contestCutoff = config?.referrals_contest_end_at || null;
    const siteUrl = this.publicSiteUrl || DEFAULT_SITE_URL;
    const milestoneEvents = await this.getAmbassadorMilestoneEvents(editionSlug);

    return Promise.all(
      ambassadors.map(async (amb: any) => {
        const qualified = amb.referral_code
          ? await this.getQualifiedReferrals(amb.referral_code, contestCutoff, editionSlug)
          : [];

        const referredSquads: ReferredSquadRecord[] = qualified.map((q) => ({
          id: q.team.id,
          publicId: q.team.public_id,
          teamName: q.team.team_name,
          captainName: q.team.captain_name,
          captainEmail: q.team.captain_email,
          captainPhone: q.team.captain_phone,
          status: q.team.status,
          paidAt: q.paymentTimestamp,
          amount: q.payment.amount,
        }));

        const suspiciousFlags = detectSuspiciousPatterns(referredSquads);

        const { dashboard_token_hash: _dashboardTokenHash, auth_user_id: _authUserId, auth_access_banned_by_ambassador: _authAccessBanFlag, ...safeAmbassador } = amb;
        return {
          ...safeAmbassador,
          email_status: amb.email_status || 'pending',
          email_error: amb.email_error || null,
          email_sent_at: amb.email_sent_at || null,
          paidCount: qualified.length,
          referralLink: amb.referral_code ? buildReferralLink(amb.referral_code, siteUrl) : null,
          referredSquads,
          suspiciousFlags,
          milestoneEvents: milestoneEvents.filter((event: any) => event.ambassador_id === amb.id).map((event: any) => ({ id: event.id, threshold: event.threshold, reachedAt: event.reached_at, emailStatus: event.email_status, emailError: event.email_error, emailSentAt: event.email_sent_at, stillQualifies: event.stillQualifies, noLongerQualifies: event.noLongerQualifies, rewardLabel: normalizeReferralMilestones(config?.referrals_milestone_thresholds).find((milestone) => milestone.threshold === Number(event.threshold))?.reward_label || '', rewardGiven: event.reward_given, rewardGivenAt: event.reward_given_at, rewardGivenBy: event.reward_given_by })),
        };
      })
    );
  }

  async updateAmbassadorStatus(
    id: string,
    action: 'approved' | 'rejected' | 'suspended' | 'disqualified',
    options?: { customCode?: string; notes?: string }
  ) {
    this.assertCanExecute();
    let current: any = null;

    if (this.isLive && this.client) {
      const { data } = await this.client.from('ambassadors').select('*').eq('id', id).maybeSingle();
      current = data;
    } else {
      current = mockStorage.ambassadors.find((a: any) => a.id === id);
    }

    if (!current) throw new Error(`Ambassador not found: ${id}`);
    const restoreAuthAccess = action === 'approved' && ['suspended', 'disqualified', 'rejected'].includes(current.status);
    if ((action === 'suspended' || action === 'disqualified') && !options?.notes?.trim()) {
      throw new Error('A reason is required to suspend or disqualify an ambassador.');
    }

    let referralCode = current.referral_code;
    if (action === 'approved' && !referralCode) {
      if (options?.customCode) {
        const clean = options.customCode.trim().toUpperCase();
        if (!isValidReferralCodeFormat(clean)) {
          throw new Error(`Invalid custom referral code format: ${options.customCode}`);
        }
        referralCode = clean;
      } else {
        referralCode = generateAmbassadorCode(current.type);
      }
    }

    const updates: Record<string, any> = {
      status: action,
      referral_code: referralCode,
      notes: options?.notes !== undefined ? options.notes : current.notes,
      status_reason: action === 'suspended' || action === 'disqualified' ? options?.notes?.trim() : null,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('ambassadors')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      if (action !== 'approved') await this.updateAmbassadorAuthAccess(id, false);
      else if (restoreAuthAccess) await this.updateAmbassadorAuthAccess(id, true);
      return data;
    }

    Object.assign(current, updates);
    if (action !== 'approved') await this.updateAmbassadorAuthAccess(id, false);
    else if (restoreAuthAccess) await this.updateAmbassadorAuthAccess(id, true);
    return current;
  }

  async getAmbassadorById(id: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('ambassadors').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    return mockStorage.ambassadors.find((a: any) => a.id === id) || null;
  }

  async updateAmbassadorEmailStatus(id: string, status: 'sent' | 'failed', error?: string | null) {
    this.assertCanExecute();
    const updates: Record<string, any> = {
      email_status: status,
      email_error: error || null,
      email_sent_at: status === 'sent' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (this.isLive && this.client) {
      const { data, error: updateErr } = await this.client
        .from('ambassadors')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (updateErr) throw new Error(updateErr.message);
      return data;
    }
    const amb = mockStorage.ambassadors.find((a: any) => a.id === id);
    if (amb) {
      Object.assign(amb, updates);
    }
    return amb;
  }

  async getReferralsOverview(editionSlug: string = '2026') {
    const config = await this.getEventConfig(editionSlug);
    const ambassadors = await this.getAllAmbassadors(editionSlug);
    const snapshots = await this.listReferralLeaderboardSnapshots(editionSlug);

    let allTeams: any[] = [];
    if (this.isLive && this.client) {
      const { data } = await this.client
        .from('teams')
        .select('id, team_name, referrer_type, referred_by_code, status, payments(status,amount,verified_at,created_at)')
        .eq('edition_slug', editionSlug)
        .in('status', ['confirmed', 'checked_in']);
      allTeams = data || [];
      const ids = allTeams.filter((team: any) => team.referred_by_code).map((team: any) => team.id);
      const { data: exclusions } = ids.length ? await this.client.from('referral_exclusions').select('team_id').in('team_id', ids).is('restored_at', null) : { data: [] };
      const excludedIds = new Set((exclusions || []).map((row: any) => row.team_id));
      allTeams = allTeams.filter((team: any) => !excludedIds.has(team.id));
    } else {
      allTeams = mockStorage.teams.filter((t: any) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status) && !mockStorage.referralExclusions.some((x: any) => x.team_id === t.id && !x.restored_at)).map((team: any) => ({ ...team, payments: mockStorage.payments.filter((payment: any) => payment.team_id === team.id) }));
    }

    const cutoff = config.referrals_contest_end_at ? new Date(config.referrals_contest_end_at).getTime() : null;
    const referredPaidTeams = allTeams.filter((team: any) => {
      if (!team.referred_by_code) return false;
      const payments = team.payments || [];
      if (payments.some((payment: any) => ['refunded', 'cancelled', 'chargeback'].includes(payment.status) || payment.refunded === true)) return false;
      const payment = payments.find((item: any) => item.status === 'success' && Number(item.amount) > 0);
      if (!payment) return false;
      const paidAt = new Date(payment.verified_at || payment.created_at || team.created_at).getTime();
      return cutoff === null || Number.isNaN(cutoff) || paidAt <= cutoff;
    });
    const totalSquadReferrals = referredPaidTeams.filter((t) => t.referrer_type === 'squad').length;
    const totalAmbassadorReferrals = referredPaidTeams.filter((t) =>
      ['student_ambassador', 'influencer'].includes(t.referrer_type)
    ).length;

    const allSuspiciousFlags = ambassadors.flatMap((a) => a.suspiciousFlags);

    return {
      config: {
        referrals_enabled: config.referrals_enabled !== false,
        referrals_contest_end_at: config.referrals_contest_end_at || null,
        referrals_milestone_thresholds: normalizeReferralMilestones(config.referrals_milestone_thresholds),
        referrals_top_squad_threshold: Math.max(1, Number(config.referrals_top_squad_threshold) || 3),
        public_top_referring_squads_enabled: config.public_top_referring_squads_enabled === true,
        ambassador_application_ack_enabled: config.ambassador_application_ack_enabled !== false,
        ambassador_milestone_emails_enabled: config.ambassador_milestone_emails_enabled !== false,
        ambassador_self_service_password_reset_enabled: config.ambassador_self_service_password_reset_enabled === true,
      },
      stats: {
        totalPaidSquadsReferred: referredPaidTeams.length,
        totalSquadReferrals,
        totalAmbassadorReferrals,
        ambassadorsTotal: ambassadors.length,
        ambassadorsApproved: ambassadors.filter((a) => a.status === 'approved').length,
        ambassadorsPending: ambassadors.filter((a) => a.status === 'pending').length,
        ambassadorsRejected: ambassadors.filter((a) => a.status === 'rejected').length,
        ambassadorsSuspended: ambassadors.filter((a) => a.status === 'suspended').length,
        ambassadorsDisqualified: ambassadors.filter((a) => a.status === 'disqualified').length,
      },
      suspiciousFlags: [...new Set(allSuspiciousFlags)],
      hasFinalSnapshot: snapshots.length > 0,
      needsFinalSnapshot: Boolean(config.referrals_contest_end_at && new Date(config.referrals_contest_end_at).getTime() <= Date.now() && snapshots.length === 0),
      snapshotHistory: snapshots,
    };
  }

  async updateReferralConfig(
    editionSlug: string = '2026',
    updates: {
      referrals_enabled?: boolean;
      referrals_contest_end_at?: string | null;
      referrals_milestone_thresholds?: Array<number | { threshold: number; reward_label?: string }>;
      referrals_top_squad_threshold?: number;
      public_top_referring_squads_enabled?: boolean;
      ambassador_application_ack_enabled?: boolean;
      ambassador_milestone_emails_enabled?: boolean;
      ambassador_self_service_password_reset_enabled?: boolean;
    }
  ) {
    this.assertCanExecute();
    const patch: Record<string, any> = {};
    if (updates.referrals_enabled !== undefined) {
      patch.referrals_enabled = Boolean(updates.referrals_enabled);
    }
    if (updates.referrals_contest_end_at !== undefined) {
      patch.referrals_contest_end_at = updates.referrals_contest_end_at;
    }
    if (updates.referrals_milestone_thresholds !== undefined) {
      const normalized = normalizeReferralMilestones(updates.referrals_milestone_thresholds);
      if (!normalized.length) throw new Error('At least one valid referral milestone is required.');
      patch.referrals_milestone_thresholds = normalized;
    }
    if (updates.referrals_top_squad_threshold !== undefined) patch.referrals_top_squad_threshold = Math.max(1, Math.floor(Number(updates.referrals_top_squad_threshold) || 3));
    if (updates.public_top_referring_squads_enabled !== undefined) patch.public_top_referring_squads_enabled = Boolean(updates.public_top_referring_squads_enabled);
    if (updates.ambassador_application_ack_enabled !== undefined) patch.ambassador_application_ack_enabled = Boolean(updates.ambassador_application_ack_enabled);
    if (updates.ambassador_milestone_emails_enabled !== undefined) patch.ambassador_milestone_emails_enabled = Boolean(updates.ambassador_milestone_emails_enabled);
    if (updates.ambassador_self_service_password_reset_enabled !== undefined) patch.ambassador_self_service_password_reset_enabled = Boolean(updates.ambassador_self_service_password_reset_enabled);

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('event_config')
        .update(patch)
        .eq('edition_slug', editionSlug)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }

    Object.assign(mockStorage.config, patch);
    return mockStorage.config;
  }

  async recordPageView(pageview: {
    path: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
    device?: string;
    visitorId?: string;
    isLiveStream?: boolean;
    metadata?: Record<string, unknown>;
    editionSlug?: string;
  }) {
    const slug = pageview.editionSlug || '2026';
    const payload = {
      edition_slug: slug,
      path: (pageview.path || '/').slice(0, 250),
      referrer: pageview.referrer ? pageview.referrer.slice(0, 500) : null,
      utm_source: pageview.utmSource ? pageview.utmSource.slice(0, 100) : null,
      utm_medium: pageview.utmMedium ? pageview.utmMedium.slice(0, 100) : null,
      utm_campaign: pageview.utmCampaign ? pageview.utmCampaign.slice(0, 100) : null,
      utm_content: pageview.utmContent ? pageview.utmContent.slice(0, 100) : null,
      utm_term: pageview.utmTerm ? pageview.utmTerm.slice(0, 100) : null,
      device_type: pageview.device || 'unknown',
      visitor_id: pageview.visitorId ? pageview.visitorId.slice(0, 100) : null,
      is_live_stream: Boolean(pageview.isLiveStream || (pageview.path && pageview.path.includes('/live'))),
      metadata: pageview.metadata || {},
      created_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      try {
        const { error } = await this.client.from('analytics_pageviews').insert(payload);
        if (error) console.warn('[DatabaseService] Failed to record pageview:', error.message);
        return { success: !error };
      } catch (err: any) {
        console.warn('[DatabaseService] Failed to record pageview exception:', err.message);
        return { success: false };
      }
    }

    mockStorage.pageviews.push(payload);
    return { success: true };
  }

  async getAttributionSummary(editionSlug: string = '2026') {
    let teams: any[] = [];
    let pageviews: any[] = [];

    if (this.isLive && this.client) {
      const { data: teamData } = await this.client
        .from('teams')
        .select('id, team_name, status, utm_source, utm_medium, utm_campaign, initial_referrer, referred_by_code, referrer_type, created_at')
        .eq('edition_slug', editionSlug);
      teams = teamData || [];

      const { data: pvData } = await this.client
        .from('analytics_pageviews')
        .select('path, referrer, utm_source, utm_medium, utm_campaign, is_live_stream, created_at')
        .eq('edition_slug', editionSlug);
      pageviews = pvData || [];
    } else {
      teams = mockStorage.teams.filter((t: any) => t.edition_slug === editionSlug);
      pageviews = mockStorage.pageviews.filter((p: any) => p.edition_slug === editionSlug);
    }

    const countBy = (arr: any[], key: string, fallback: string = 'direct / untagged') => {
      const counts: Record<string, { total: number; confirmed: number }> = {};
      for (const item of arr) {
        const val = (item[key] ? String(item[key]).trim().toLowerCase() : fallback) || fallback;
        if (!counts[val]) counts[val] = { total: 0, confirmed: 0 };
        counts[val].total += 1;
        if (['confirmed', 'checked_in'].includes(item.status)) {
          counts[val].confirmed += 1;
        }
      }
      return counts;
    };

    const referrerDomains: Record<string, { total: number; confirmed: number }> = {};
    for (const t of teams) {
      let domain = 'direct / none';
      if (t.initial_referrer) {
        try {
          domain = new URL(t.initial_referrer).hostname.replace(/^www\./, '');
        } catch {
          domain = t.initial_referrer.slice(0, 50);
        }
      }
      if (!referrerDomains[domain]) referrerDomains[domain] = { total: 0, confirmed: 0 };
      referrerDomains[domain].total += 1;
      if (['confirmed', 'checked_in'].includes(t.status)) {
        referrerDomains[domain].confirmed += 1;
      }
    }

    const pageviewPaths: Record<string, number> = {};
    const pageviewSources: Record<string, number> = {};
    let liveStreamViews = 0;

    for (const pv of pageviews) {
      const p = pv.path || '/';
      pageviewPaths[p] = (pageviewPaths[p] || 0) + 1;
      const s = pv.utm_source ? String(pv.utm_source).trim().toLowerCase() : (pv.referrer ? 'referrer' : 'direct');
      pageviewSources[s] = (pageviewSources[s] || 0) + 1;
      if (pv.is_live_stream || p.includes('/live')) {
        liveStreamViews += 1;
      }
    }

    return {
      registrations: {
        total: teams.length,
        confirmed: teams.filter((t) => ['confirmed', 'checked_in'].includes(t.status)).length,
        bySource: countBy(teams, 'utm_source'),
        byMedium: countBy(teams, 'utm_medium'),
        byCampaign: countBy(teams, 'utm_campaign'),
        byReferralCode: countBy(teams, 'referred_by_code', 'none'),
        byReferrerDomain: referrerDomains,
      },
      viewers: {
        totalViews: pageviews.length,
        liveStreamViews,
        topPages: Object.entries(pageviewPaths)
          .map(([path, views]) => ({ path, views }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 20),
        topSources: Object.entries(pageviewSources)
          .map(([source, views]) => ({ source, views }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 20),
      },
    };
  }
}


