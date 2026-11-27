export function areTeamEditsOpen(config?: {
  team_edits_enabled?: boolean;
  team_edits_close_at?: string | null;
} | null): boolean {
  return config?.team_edits_enabled !== false
    && (!config?.team_edits_close_at || Date.now() < Date.parse(config.team_edits_close_at));
}
