import type { AdditionalStaffRole } from '../../../../shared/staff-roles.ts';
import { readAllPages } from '../paged-query.ts';
import { isInstitutionParticipant } from '../../../../shared/participant-affiliation.ts';
import { createClient } from '@supabase/supabase-js';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

function allocateTestPhone(seed: string, profiles: Array<Record<string, unknown>>) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  for (let offset = 0; offset < 4_000_000_000; offset++) {
    const candidate = String(6_000_000_000 + ((hash + offset) % 4_000_000_000));
    const exists = profiles.some((profile) => {
      const digits = String(profile.phone || '').replace(/\D/g, '').replace(/^(?:91|0)/, '');
      return digits === candidate;
    });
    if (!exists) return candidate;
  }
  throw new Error('Unable to allocate a unique test mobile number.');
}

const AUTH_IDENTITY_COLUMNS = 'full_name,role';

export class AccountsService {
  private readonly connection: Pick<DatabaseConnection, 'allowMock' | 'assertCanExecute' | 'client' | 'environment' | 'isLive' | 'publicSiteUrl' | 'serviceRoleKey' | 'supabaseAnonKey' | 'supabaseUrl'>;
  private readonly db: Pick<
    DatabaseService,
    | 'getProfile'
    | 'syncProfileToParticipant'
  >;

  constructor(
    connection: AccountsService['connection'],
    db: AccountsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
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
    this.connection.assertCanExecute();
    const cleanEmail = params.email.toLowerCase().trim();
    let cleanPhone = String(params.phone || '').replace(/\D/g, '');
    if (this.connection.environment === 'test' && !/^[6-9]\d{9}$/.test(cleanPhone)) {
      cleanPhone = allocateTestPhone(cleanEmail, mockStorage.profiles as Array<Record<string, unknown>>);
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      throw new Error('A valid 10-digit Indian mobile number is required to create an account.');
    }
    const defaultRole = params.role || 'participant';

    if (this.connection.isLive && this.connection.client) {
      const phoneVariants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`, `0${cleanPhone}`];
      const { data: phoneOwner, error: phoneLookupError } = await this.connection.client
        .from('profiles')
        .select('id')
        .in('phone', phoneVariants)
        .limit(1)
        .maybeSingle();
      if (phoneLookupError) throw new Error(`Unable to verify mobile number: ${phoneLookupError.message}`);
      if (phoneOwner) throw new Error('This mobile number is already linked to another account.');

      let authUser: any = null;
      let session: any = null;

      if (params.autoConfirm) {
        // Staff provisioning or on-site spot registration: bypass confirmation
        const { data, error } = await this.connection.client.auth.admin.createUser({
          email: cleanEmail,
          password: params.password,
          email_confirm: true,
          user_metadata: {
            full_name: params.fullName,
            role: defaultRole,
            phone: cleanPhone,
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
        const { data: existingProfile } = await this.connection.client
          .from('profiles')
          .select('id')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (existingProfile) {
          throw new Error('User already registered with this email address.');
        }

        // Use public auth signUp so Supabase triggers the branded confirmation email!
        const authClient = createClient(this.connection.supabaseUrl, this.connection.supabaseAnonKey || this.connection.serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const redirectTo = `${this.connection.publicSiteUrl}/login#confirmation`;
        const { data, error } = await authClient.auth.signUp({
          email: cleanEmail,
          password: params.password,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              full_name: params.fullName,
              role: defaultRole,
              phone: cleanPhone,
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
      const { error: profileErr } = await this.connection.client
        .from('profiles')
        .upsert({
          id: authUser.id,
          email: cleanEmail,
          full_name: params.fullName,
          role: defaultRole,
          phone: cleanPhone,
          organization: params.organization || null,
          spot_registration_authorized: Boolean(params.spotRegistrationAuthorized),
          share_with_sponsors: false,
          linkedin_url: params.linkedinUrl || null,
          github_url: params.githubUrl || null,
          updated_at: new Date().toISOString(),
        });

      if (profileErr) {
        if (authUser?.id) await this.connection.client.auth.admin.deleteUser(authUser.id).catch(() => undefined);
        if (profileErr.code === '23505') throw new Error('This mobile number is already linked to another account.');
        throw new Error(`Could not save account profile: ${profileErr.message}`);
      }

      // 3. Automatically link captain profile to teams matching email
      await this.connection.client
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
    const phoneOwner = mockStorage.profiles.find((profile: any) => String(profile.phone || '').replace(/\D/g, '').replace(/^(?:91|0)/, '') === cleanPhone);
    if (phoneOwner && this.connection.environment === 'test') {
      cleanPhone = allocateTestPhone(cleanEmail, mockStorage.profiles as Array<Record<string, unknown>>);
    } else if (phoneOwner) {
      throw new Error('This mobile number is already linked to another account.');
    }

    const mockId = 'usr_' + Math.random().toString(36).substring(2, 12);
    const mockUser = {
      id: mockId,
      email: cleanEmail,
      password: params.password,
      fullName: params.fullName,
      role: defaultRole,
      banned: false,
      phone: cleanPhone,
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
      phone: cleanPhone,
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
    this.connection.assertCanExecute();
    const cleanEmail = params.email.toLowerCase().trim();

    if (this.connection.isLive && this.connection.client) {
      // Use an isolated auth client to authenticate credentials so the main client retains pure service_role privileges
      const authClient = createClient(this.connection.supabaseUrl, this.connection.supabaseAnonKey || this.connection.serviceRoleKey, {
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
      return {
        user: {
          id: data.user.id,
          email: data.user.email,
          fullName: profile?.full_name || data.user.user_metadata?.full_name || 'Builder',
          // Roles only come from the server-managed profile. user_metadata is
          // editable by the account owner and must never grant a staff role.
          role: profile?.role || 'participant',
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
    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: profile?.full_name || user.fullName,
        role: profile?.role || user.role || 'participant',
      },
      session: {
        access_token: `mock-jwt-${user.id}`,
        token_type: 'bearer',
        expires_in: 3600,
      },
    };
  }

  async requestLoginEmailChange(params: { userId: string; currentEmail: string; newEmail: string; password: string }) {
    const { userId, currentEmail, newEmail, password } = params;
    this.connection.assertCanExecute();
    if (!this.connection.isLive || !this.connection.client || !this.connection.supabaseAnonKey) return 'unavailable' as const;

    const provider = createClient(this.connection.supabaseUrl, this.connection.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    try {
      const { data, error } = await provider.auth.signInWithPassword({ email: currentEmail, password });
      if (error && (!error.status || error.status === 429 || error.status >= 500)) return 'unavailable' as const;
      if (error || !data.session || data.user?.id !== userId || !data.user.email_confirmed_at) return 'reauthenticate' as const;
      const eligibility = await this.connection.client.rpc('builder_login_email_available', { p_user: userId, p_email: newEmail });
      if (eligibility.error || typeof eligibility.data !== 'boolean') return 'unavailable' as const;
      if (!eligibility.data) return 'rejected' as const;
      const { error: updateError } = await provider.auth.updateUser({ email: newEmail }, {
        emailRedirectTo: this.connection.publicSiteUrl,
      });
      if (updateError && (!updateError.status || updateError.status === 429 || updateError.status >= 500)) return 'unavailable' as const;
      return updateError ? 'rejected' as const : 'pending' as const;
    } finally {
      // This is a separate password-check session, never a browser session.
      await provider.auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
  }

  async resendConfirmationEmail(email: string, redirectTo?: string) {
    this.connection.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    const targetRedirect = redirectTo || `${this.connection.publicSiteUrl}/login#confirmation`;

    if (this.connection.isLive && this.connection.client) {
      const authClient = createClient(this.connection.supabaseUrl, this.connection.supabaseAnonKey || this.connection.serviceRoleKey, {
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

  async requestPasswordReset(email: string) {
    this.connection.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    const targetRedirect = new URL('/reset-password/', this.connection.publicSiteUrl).href;

    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.auth.resetPasswordForEmail(cleanEmail, {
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

  async recoverPassword(tokenHash: string, password: string) {
    this.connection.assertCanExecute();
    if (!this.connection.isLive) {
      const recovery = mockStorage.passwordRecoveryTokens.get(tokenHash);
      mockStorage.passwordRecoveryTokens.delete(tokenHash);
      const user = recovery && recovery.expiresAt > Date.now()
        ? mockStorage.users.find((candidate) => candidate.id === recovery.userId)
        : undefined;
      if (!user || (user as any).banned) return { error: 'This password reset link is invalid or has expired.' };
      user.password = password;
      return { success: true };
    }

    // Keep the recovery session isolated from the shared service client.
    const client = createClient(this.connection.supabaseUrl, this.connection.supabaseAnonKey || this.connection.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error || !data.session) {
      return { error: 'This password reset link is invalid or has expired.' };
    }
    const { error: updateError } = await client.auth.updateUser({ password });
    return updateError
      ? { error: 'Could not change your password. Request a new link and choose a different password.' }
      : { success: true };
  }

  private async isProviderSessionActive(token: string, userId: string): Promise<boolean> {
    const client = this.connection.client;
    if (!client) return false;
    let sessionId: unknown;
    try {
      // Only use claims from a token already verified or returned by Supabase Auth.
      const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const claims = JSON.parse(atob(payload));
      if (claims.sub !== userId) return false;
      sessionId = claims.session_id;
    } catch {
      return false;
    }
    if (typeof sessionId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessionId)) {
      return false;
    }

    const { data, error } = await client.rpc('is_auth_session_active', {
      p_session_id: sessionId,
      p_user_id: userId,
    });
    if (error || typeof data !== 'boolean') throw new Error('Unable to verify active authentication session.');
    return data;
  }

  async refreshBrowserSession(refreshToken: string) {
    this.connection.assertCanExecute();
    if (!this.connection.isLive) return null;
    const client = createClient(this.connection.supabaseUrl, this.connection.supabaseAnonKey || this.connection.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
    if (error && (!error.status || error.status === 429 || error.status >= 500)) throw error;
    if (error || !data.session || !data.user) return null;
    if (!await this.isProviderSessionActive(data.session.access_token, data.user.id)) return null;
    return { session: data.session, userId: data.user.id };
  }

  async revokeBrowserSession(accessToken: string) {
    if (!this.connection.isLive || !this.connection.client) return false;
    const { error } = await this.connection.client.auth.admin.signOut(accessToken, 'local');
    if (error && (!error.status || error.status === 429 || error.status >= 500)) throw error;
    return !error;
  }

  async getUserByToken(token: string, { restoreProfile = true } = {}) {
    this.connection.assertCanExecute();
    if (!token) return null;

    // 1. Mock token parser (for local/dev session tokens)
    if (!this.connection.isLive && this.connection.allowMock && token.startsWith('mock-jwt-')) {
      const userId = token.replace('mock-jwt-', '');
      const authUser = mockStorage.users.find((item: any) => item.id === userId) as any;
      if (authUser?.banned) return null;
      let profile = (mockStorage.profiles as any[])?.find((p: any) => p.id === userId);
      if (!profile && this.connection.isLive && this.connection.client) {
        try {
          profile = await this.db.getProfile(userId);
        } catch { }
      }
      if (profile) {
        return {
          id: profile.id,
          email: profile.email,
          fullName: profile.full_name || profile.fullName || 'Builder',
          role: profile?.role || 'participant',
        };
      }
    }

    // 2. Supabase Auth live JWT parser
    if (this.connection.isLive && this.connection.client) {
      const { data: { user }, error } = await this.connection.client.auth.getUser(token);
      if (error && (!error.status || error.status === 429 || error.status >= 500)) throw error;
      if (!error && user && await this.isProviderSessionActive(token, user.id)) {
        const profile = restoreProfile ? await this.getOrRestoreProfile(user) : await this.getAuthProfile(user.id);
        return {
          id: user.id,
          email: user.email || '',
          fullName: profile?.full_name || user.user_metadata?.full_name || 'Builder',
          role: profile?.role || 'participant',
        };
      }
    }

    return null;
  }

  async getSquadImpersonationByToken(token: string) {
    this.connection.assertCanExecute();
    if (!this.connection.isLive || !this.connection.client) return null;
    const { data, error } = await this.connection.client
      .from('admin_squad_access_sessions')
      .select('id, team_id, target_user_id, access_mode, reason, expires_at, admin_id, admin_email, teams:team_id(team_name), target:target_user_id(id,email,full_name,role)')
      .eq('access_token_hash', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)).then((hash) => [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')))
      .is('ended_at', null)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') return null;
      throw new Error(error.message);
    }
    if (!data) return null;
    const team = Array.isArray(data.teams) ? data.teams[0] : data.teams;
    const target = Array.isArray(data.target) ? data.target[0] : data.target;
    return { mode: data.access_mode || 'squad', teamId: data.team_id, teamName: team?.team_name || 'Squad', targetUserId: target?.id || null, targetEmail: target?.email || null, targetFullName: target?.full_name || null, targetRole: target?.role || null, reason: data.reason, sessionId: data.id, expiresAt: data.expires_at, adminId: data.admin_id, adminEmail: data.admin_email };
  }

  async createAccountImpersonation(target: { id: string; email: string }, admin: { id: string; email: string }, reason: string) {
    this.connection.assertCanExecute();
    if (!this.connection.isLive || !this.connection.client) throw new Error('Account access requires the live database.');
    const token = crypto.randomUUID() + crypto.randomUUID();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)).then((value) => [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const { data, error } = await this.connection.client.from('admin_squad_access_sessions').insert({
      access_mode: 'account', target_user_id: target.id, target_email: target.email, admin_id: admin.id === 'system_admin' ? null : admin.id,
      system_admin: admin.id === 'system_admin', admin_email: admin.email, reason, access_token_hash: hash, expires_at: expiresAt,
    }).select('id').single();
    if (error) throw new Error(error.message);
    return { token, sessionId: data.id, expiresAt };
  }

  async createSquadImpersonation(teamId: string, admin: { id: string; email: string }, reason: string) {
    this.connection.assertCanExecute();
    if (!this.connection.isLive || !this.connection.client) throw new Error('Squad access requires the live database.');
    const token = crypto.randomUUID() + crypto.randomUUID();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)).then((value) => [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const { data, error } = await this.connection.client.from('admin_squad_access_sessions').insert({
      team_id: teamId, admin_id: admin.id === 'system_admin' ? null : admin.id, system_admin: admin.id === 'system_admin', admin_email: admin.email, reason, access_token_hash: hash, expires_at: expiresAt,
    }).select('id').single();
    if (error) throw new Error(error.message);
    return { token, sessionId: data.id, expiresAt };
  }

  async endSquadImpersonation(sessionId: string, adminId: string) {
    this.connection.assertCanExecute();
    if (!this.connection.isLive || !this.connection.client) return;
    const query = this.connection.client.from('admin_squad_access_sessions').update({ ended_at: new Date().toISOString() }).eq('id', sessionId).is('ended_at', null).eq('admin_id', adminId || null).eq('system_admin', adminId === 'system_admin');
    const { error } = await query;
    if (error) throw new Error(error.message);
  }

  /**
   * Returns a server-managed profile for an authenticated Supabase user.
   * A missing profile must not invalidate an otherwise valid session: it is
   * repaired when possible and otherwise receives the least-privileged role.
   */
  private async getAuthProfile(userId: string) {
    if (!this.connection.client) return null;
    const { data, error } = await this.connection.client
      .from('profiles')
      .select(AUTH_IDENTITY_COLUMNS)
      .eq('id', userId)
      .maybeSingle();
    if (error) throw new Error(`Database error fetching profile: ${error.message}`);
    return data;
  }

  private async getOrRestoreProfile(user: any) {
    if (!this.connection.client || !user?.id) return null;

    try {
      const profile = await this.getAuthProfile(user.id);
      if (profile) return profile;
    } catch (error: any) {
      console.error('[SupabaseService] Profile lookup after authentication failed:', error?.message || error);
    }

    const email = typeof user.email === 'string' ? user.email.toLowerCase().trim() : '';
    if (!email) return null;

    const fullName = typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : email.split('@')[0] || 'Builder';

    const { data, error } = await this.connection.client
      .from('profiles')
      .upsert(
        {
          id: user.id,
          email,
          full_name: fullName,
          // Never copy a role from user_metadata: it is user-editable.
          role: user.app_metadata?.account_type === 'ambassador' ? 'ambassador' : 'participant',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id', ignoreDuplicates: true }
      )
      .select(AUTH_IDENTITY_COLUMNS)
      .maybeSingle();

    if (error) {
      console.error('[SupabaseService] Profile restoration after authentication failed:', error.message);
      return null;
    }

    return data;
  }

  async getProfile(userId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw new Error(`Database error fetching profile: ${error.message}`);
      return data;
    }
    return mockStorage.profiles.find((p: any) => p.id === userId) || null;
  }

  async getProfileByEmail(email: string) {
    this.connection.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('profiles').select('*').eq('email', cleanEmail).maybeSingle();
      if (error) throw new Error(`Database error fetching profile: ${error.message}`);
      return data;
    }
    return mockStorage.profiles.find((p: any) => p.email?.toLowerCase() === cleanEmail) || null;
  }

  async updateProfile(userId: string, updates: Record<string, unknown>, userEmail?: string) {
    this.connection.assertCanExecute();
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

    if (this.connection.isLive && this.connection.client) {
      let data: any = null;
      let error: any = null;
      const res = await this.connection.client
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
        const fallbackRes = await this.connection.client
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
        await this.db.syncProfileToParticipant(email, participantFields).catch((err) =>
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
      await this.db.syncProfileToParticipant(email, participantFields);
    }
    return profile;
  }

  async syncProfileToParticipant(email: string, updates: Record<string, unknown>) {
    this.connection.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    if (!cleanEmail) return;

    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client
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
    this.connection.assertCanExecute();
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

    if (this.connection.isLive && this.connection.client) {
      const targetFilter = userId ? this.connection.client.from('profiles').update(profilePatch).eq('id', userId) : this.connection.client.from('profiles').update(profilePatch).eq('email', cleanEmail);
      const { error } = await targetFilter;
      if (error && error.code === '42703') {
        const fallbackPatch = { organization, updated_at: profilePatch.updated_at };
        await (userId
          ? this.connection.client.from('profiles').update(fallbackPatch).eq('id', userId)
          : this.connection.client.from('profiles').update(fallbackPatch).eq('email', cleanEmail));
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

  async listAllUsers() {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      return readAllPages<any>(async (from, to) => this.connection.client!
        .from('profiles')
        .select('id, email, full_name, role, phone, organization, created_at', from === 0 ? { count: 'exact' } : undefined)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to), 'profiles');
    }
    return mockStorage.profiles;
  }

  async getAdminUserOverview() {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, count, error } = await this.connection.client.from('profiles')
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

  async getStaffRoleGrants(profileId: string): Promise<AdditionalStaffRole[]> {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('staff_role_grants').select('role').eq('profile_id', profileId);
      if (error) throw error;
      return data.map(({ role }) => role);
    }
    return [...(mockStorage.staffRoleGrants.get(profileId) ?? [])];
  }

  async findStaffRoleAccount(email: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('profiles').select('id,email,full_name,role').eq('email', email).maybeSingle();
      if (error) throw error;
      return data;
    }
    return mockStorage.profiles.find((profile) => profile.email === email) ?? null;
  }

  async setStaffRoleGrant(profileId: string, role: AdditionalStaffRole, granted: boolean, actorId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      if (granted) {
        const { data: profile, error: profileError } = await this.connection.client.from('profiles')
          .select('role').eq('id', profileId).maybeSingle();
        if (profileError) throw profileError;
        if (!profile || ['admin', 'super_admin'].includes(profile.role) || profile.role === role) return false;
      }
      const { data, error } = await this.connection.client.rpc('set_staff_role_grant', {
        p_profile_id: profileId, p_role: role, p_granted: granted, p_actor_id: actorId,
      });
      if (error) throw error;
      return data === true;
    }
    const profile = mockStorage.profiles.find((item) => item.id === profileId);
    if (!profile || (granted && (['admin', 'super_admin'].includes(String(profile.role)) || profile.role === role))) return false;
    const grants = mockStorage.staffRoleGrants.get(profileId) ?? new Set<AdditionalStaffRole>();
    if (grants.has(role) === granted) return true;
    if (granted) grants.add(role);
    else grants.delete(role);
    mockStorage.staffRoleGrants.set(profileId, grants);
    mockStorage.staffRoleGrantAudit.push({ profileId, role, granted, actorId, changedAt: new Date().toISOString() });
    return true;
  }

  async updateUserRole(userId: string, newRole: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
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
