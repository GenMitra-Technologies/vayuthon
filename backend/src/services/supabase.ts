import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
}

// In-memory mock storage for local testing when Supabase keys are absent
const mockStorage = {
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
    submission_deadline: null,
    min_team_size: 1,
    max_team_size: 5,
    allow_solo: true,
    eligibility_summary: 'Open to undergraduate, postgraduate, and diploma students from recognized universities across India. Inter-college and multidisciplinary squads encouraged.',
    registration_fee: 999.00,
    fee_unit: 'per_team',
    currency: 'INR',
    event_format: 'in_person',
    venue_name: 'Chalapathi University',
    venue_address: 'AR Nagar, Mothdaka, Guntur, Andhra Pradesh',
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
  participants: [] as Array<Record<string, unknown>>,
  payments: [] as Array<Record<string, unknown>>,
};

export class DatabaseService {
  private client: SupabaseClient | null = null;
  private isLive = false;
  private allowMock = false;

  constructor(env: SupabaseEnv & { USE_MOCK_STORAGE?: string; ENVIRONMENT?: string; ALLOW_MOCK_FOR_TESTS?: string; PUBLIC_SITE_URL?: string }) {
    if (env.PUBLIC_SITE_URL && mockStorage.config) {
      mockStorage.config.website_url = env.PUBLIC_SITE_URL;
    }
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      this.client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      });
      this.isLive = true;
    }
    const envName = (env.ENVIRONMENT || 'development').toLowerCase();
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

  async createTeamAtomic(params: {
    editionSlug: string;
    teamName: string;
    problemStatement: string;
    solutionMedium: string;
    captainName: string;
    captainEmail: string;
    captainPhone: string;
    captainConsent: boolean;
    participants: Array<Record<string, unknown>>;
    fee: number;
    orderId: string | null;
    provider: string;
  }) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client.rpc('create_team_with_participants', {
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
      });

      if (error) throw new Error(error.message);
      return data;
    }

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
      const cleanEmail = (p.email as string).toLowerCase().trim();
      const duplicateParticipant = mockStorage.participants.find(
        (existing) => (existing as any).edition_slug === params.editionSlug &&
                      (existing as any).email.toLowerCase().trim() === cleanEmail
      );
      if (duplicateParticipant) {
        throw new Error(`Participant with email '${cleanEmail}' is already registered in edition ${params.editionSlug}.`);
      }
    }

    const teamId = `team_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const team = {
      id: teamId,
      edition_slug: params.editionSlug,
      team_name: params.teamName.trim(),
      problem_statement_title: params.problemStatement.trim(),
      solution_medium: params.solutionMedium,
      captain_name: params.captainName.trim(),
      captain_email: params.captainEmail.toLowerCase().trim(),
      captain_phone: params.captainPhone.trim(),
      status: params.fee <= 0 ? 'confirmed' : 'pending_payment',
      created_at: new Date().toISOString(),
    };
    mockStorage.teams.push(team);

    for (const p of params.participants) {
      mockStorage.participants.push({
        id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        team_id: teamId,
        edition_slug: params.editionSlug,
        ...p,
        email: (p.email as string).toLowerCase().trim(),
      });
    }

    if (params.orderId) {
      mockStorage.payments.push({
        id: `pay_${Date.now()}`,
        team_id: teamId,
        edition_slug: params.editionSlug,
        order_id: params.orderId,
        provider: params.provider,
        amount: params.fee,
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
      const { data: payment, error } = await this.client
        .from('payments')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();

      if (error) throw new Error(`Database error looking up payment: ${error.message}`);
      if (!payment) throw new Error(`Payment order not found: ${orderId}`);

      // 1. Idempotency check: Already marked as success?
      if (payment.status === 'success') {
        return { success: true, duplicate: true, teamId: payment.team_id };
      }

      // 2. Terminal state protection: Cannot transition from refunded
      if (payment.status === 'refunded') {
        throw new Error(`Cannot transition payment ${orderId} to success from terminal status: ${payment.status}`);
      }

      // 3. Amount and currency verification
      if (capturedAmountSubunits !== undefined && capturedAmountSubunits !== payment.amount_subunits) {
        throw new Error(`Amount mismatch: expected ${payment.amount_subunits} paise, received ${capturedAmountSubunits} paise`);
      }
      if (capturedCurrency !== undefined && capturedCurrency.toUpperCase() !== payment.currency.toUpperCase()) {
        throw new Error(`Currency mismatch: expected ${payment.currency}, received ${capturedCurrency}`);
      }

      // 4. Update payment status to success
      const { error: updatePayError } = await this.client
        .from('payments')
        .update({
          status: 'success',
          payment_id: paymentId,
          signature: signature,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('order_id', orderId)
        .in('status', ['created', 'processing', 'failed']);

      if (updatePayError) throw new Error(`Failed to update payment status: ${updatePayError.message}`);

      // 5. Confirm team registration
      if (payment.team_id) {
        const { error: updateTeamError } = await this.client
          .from('teams')
          .update({ status: 'confirmed', updated_at: new Date().toISOString() })
          .eq('id', payment.team_id);

        if (updateTeamError) throw new Error(`Failed to confirm team: ${updateTeamError.message}`);
      }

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
    if (team) team.status = 'confirmed';

    return { success: true, duplicate: false, teamId: pay.team_id };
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

  async listRegistrations() {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('teams')
        .select('*, participants(*), payments(*)')
        .order('created_at', { ascending: false });
      if (error) throw new Error(`Database error listing registrations: ${error.message}`);
      return data || [];
    }
    return mockStorage.teams.map((t) => ({
      ...t,
      participants: mockStorage.participants.filter((p) => p.team_id === (t as any).id),
      payments: mockStorage.payments.filter((p) => p.team_id === (t as any).id),
    }));
  }

  async updateConfig(editionSlug: string, updates: Record<string, unknown>) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('event_config')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('edition_slug', editionSlug)
        .select()
        .single();
      if (error) throw new Error(`Database error updating event config: ${error.message}`);
      return data;
    }
    Object.assign(mockStorage.config, updates);
    return mockStorage.config;
  }
}
