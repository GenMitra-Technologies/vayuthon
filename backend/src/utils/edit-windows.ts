export function isEditWindowOpen(enabled?: boolean, deadline?: string | null): boolean {
  return enabled !== false && (!deadline || Date.now() < Date.parse(deadline));
}

export function areTeamEditsOpen(config?: {
  team_edits_enabled?: boolean;
  team_edits_close_at?: string | null;
} | null): boolean {
  return isEditWindowOpen(config?.team_edits_enabled, config?.team_edits_close_at);
}
