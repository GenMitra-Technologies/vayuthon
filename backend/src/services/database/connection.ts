import type { SupabaseClient } from '@supabase/supabase-js';

export interface DatabaseConnection {
  readonly environment: string;
  readonly client: SupabaseClient | null;
  readonly isLive: boolean;
  readonly allowMock: boolean;
  readonly publicSiteUrl: string;
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly serviceRoleKey: string;
  readonly conductScoringEnabled: boolean;
  readonly assertCanExecute: () => void;
}
