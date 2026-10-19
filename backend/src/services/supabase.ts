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
  profiles: [] as Array<Record<string, unknown>>,
  users: [] as Array<Record<string, unknown>>,
  submissions: [] as Array<Record<string, unknown>>,
  evaluations: [] as Array<Record<string, unknown>>,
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
  }) {
    this.assertCanExecute();
    const cleanEmail = params.email.toLowerCase().trim();
    const defaultRole = params.role || 'participant';

    if (this.isLive && this.client) {
      // 1. Sign up with Supabase Auth
      const { data, error } = await this.client.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          data: {
            full_name: params.fullName,
            role: defaultRole,
            phone: params.phone,
            organization: params.organization,
          },
        },
      });

      if (error) throw new Error(error.message);
      if (!data.user) throw new Error('User creation failed');

      // 2. Ensure profile exists in public.profiles (service role bypasses RLS)
      const { error: profileErr } = await this.client
        .from('profiles')
        .upsert({
          id: data.user.id,
          email: cleanEmail,
          full_name: params.fullName,
          role: defaultRole,
          phone: params.phone || null,
          organization: params.organization || null,
          updated_at: new Date().toISOString(),
        });

      if (profileErr) console.warn('[SupabaseService] Profile upsert warning:', profileErr.message);

      // 3. Automatically link captain profile to teams matching email
      await this.client
        .from('teams')
        .update({ captain_user_id: data.user.id })
        .eq('captain_email', cleanEmail)
        .is('captain_user_id', null);

      return {
        user: {
          id: data.user.id,
          email: cleanEmail,
          fullName: params.fullName,
          role: defaultRole,
        },
        session: data.session,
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
      phone: params.phone || null,
      organization: params.organization || null,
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
      const { data, error } = await this.client.auth.signInWithPassword({
        email: cleanEmail,
        password: params.password,
      });

      if (error) throw new Error(error.message);
      if (!data.user || !data.session) throw new Error('Authentication failed');

      // Fetch profile with role
      const profile = await this.getProfile(data.user.id);

      return {
        user: {
          id: data.user.id,
          email: data.user.email,
          fullName: profile?.full_name || data.user.user_metadata?.full_name || 'Builder',
          role: profile?.role || data.user.user_metadata?.role || 'participant',
        },
        session: data.session,
      };
    }

    // Mock storage implementation
    const user = mockStorage.users.find(
      (u: any) => u.email === cleanEmail && u.password === params.password
    ) as any;

    if (!user) {
      throw new Error('Invalid email or password.');
    }

    const profile = mockStorage.profiles.find((p: any) => p.id === user.id) as any;

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: profile?.full_name || user.fullName,
        role: profile?.role || user.role,
      },
      session: {
        access_token: `mock-jwt-${user.id}`,
        token_type: 'bearer',
        expires_in: 3600,
      },
    };
  }

  async getUserByToken(token: string) {
    this.assertCanExecute();
    if (!token) return null;

    if (this.isLive && this.client) {
      const { data: { user }, error } = await this.client.auth.getUser(token);
      if (error || !user) return null;

      const profile = await this.getProfile(user.id);
      return {
        id: user.id,
        email: user.email || '',
        fullName: profile?.full_name || user.user_metadata?.full_name || 'Builder',
        role: profile?.role || user.user_metadata?.role || 'participant',
      };
    }

    // Mock token parser
    if (token.startsWith('mock-jwt-')) {
      const userId = token.replace('mock-jwt-', '');
      const profile = mockStorage.profiles.find((p: any) => p.id === userId) as any;
      if (profile) {
        return {
          id: profile.id,
          email: profile.email,
          fullName: profile.full_name,
          role: profile.role,
        };
      }
    }
    return null;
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

  async updateProfile(userId: string, updates: Record<string, unknown>) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('profiles')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating profile: ${error.message}`);
      return data;
    }
    const profile = mockStorage.profiles.find((p: any) => p.id === userId) as any;
    if (profile) {
      Object.assign(profile, updates, { updated_at: new Date().toISOString() });
    }
    return profile;
  }

  async getTeamForUser(userId: string, email: string) {
    this.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();

    if (this.isLive && this.client) {
      // Look up team by captain_user_id or captain_email
      const { data, error } = await this.client
        .from('teams')
        .select('*, participants(*), payments(*), submissions(*)')
        .or(`captain_user_id.eq.${userId},captain_email.eq.${cleanEmail}`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw new Error(`Database error fetching team: ${error.message}`);
      return data;
    }

    const team = mockStorage.teams.find(
      (t: any) => t.captain_user_id === userId || t.captain_email === cleanEmail
    ) as any;

    if (!team) return null;

    return {
      ...team,
      participants: mockStorage.participants.filter((p: any) => p.team_id === team.id),
      payments: mockStorage.payments.filter((p: any) => p.team_id === team.id),
      submissions: mockStorage.submissions.filter((s: any) => s.team_id === team.id),
    };
  }

  async submitProject(teamId: string, editionSlug: string, input: any) {
    this.assertCanExecute();
    const submissionData = {
      team_id: teamId,
      edition_slug: editionSlug,
      title: input.title,
      summary: input.summary,
      github_url: input.githubUrl,
      demo_video_url: input.demoVideoUrl || null,
      live_demo_url: input.liveDemoUrl || null,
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

  async listTeamsForJudge(judgeId: string) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const { data: teams, error } = await this.client
        .from('teams')
        .select('*, submissions(*), evaluations(*)')
        .in('status', ['confirmed', 'checked_in'])
        .order('team_name', { ascending: true });

      if (error) throw new Error(`Database error listing teams for judge: ${error.message}`);

      return (teams || []).map((t: any) => ({
        ...t,
        myEvaluation: t.evaluations?.find((e: any) => e.judge_id === judgeId) || null,
      }));
    }

    return mockStorage.teams.map((t: any) => ({
      ...t,
      submissions: mockStorage.submissions.filter((s: any) => s.team_id === t.id),
      myEvaluation: mockStorage.evaluations.find(
        (e: any) => e.team_id === t.id && e.judge_id === judgeId
      ) || null,
    }));
  }

  async submitEvaluation(judgeId: string, editionSlug: string, input: any) {
    this.assertCanExecute();
    const evalData = {
      judge_id: judgeId,
      team_id: input.teamId,
      edition_slug: editionSlug,
      score_innovation: input.scoreInnovation,
      score_feasibility: input.scoreFeasibility,
      score_impact: input.scoreImpact,
      score_presentation: input.scorePresentation,
      private_feedback: input.privateFeedback || null,
      public_feedback: input.publicFeedback || null,
      status: input.status || 'submitted',
      updated_at: new Date().toISOString(),
    };

    if (this.isLive && this.client) {
      const { data, error } = await this.client
        .from('evaluations')
        .upsert(evalData, { onConflict: 'team_id,judge_id' })
        .select()
        .single();
      if (error) throw new Error(`Database error saving evaluation: ${error.message}`);
      return data;
    }

    const total =
      input.scoreInnovation + input.scoreFeasibility + input.scoreImpact + input.scorePresentation;
    const existingIdx = mockStorage.evaluations.findIndex(
      (e: any) => e.team_id === input.teamId && e.judge_id === judgeId
    );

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
      const { data, error } = await this.client
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(`Database error listing profiles: ${error.message}`);
      return data || [];
    }
    return mockStorage.profiles;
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
}
