export const workflowEmailSettings = {
  teamEdits: {
    team_join_emails_enabled: 'Squad join requests',
    team_transfer_emails_enabled: 'Squad transfers',
    team_handover_emails_enabled: 'Captain handovers',
    team_deadline_emails_enabled: 'Team edit deadline reminders',
  },
  accommodation: {
    accommodation_received_emails_enabled: 'Request received',
    accommodation_approved_emails_enabled: 'Request approved',
    accommodation_on_hold_emails_enabled: 'Request put on hold',
  },
} as const;

export const workflowEmailSettingKeys = [
  ...Object.keys(workflowEmailSettings.teamEdits),
  ...Object.keys(workflowEmailSettings.accommodation),
];
