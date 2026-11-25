export const roleColors: Record<string, { bg: string; text: string; border: string }> = {
  super_admin: { bg: '#FEE2E2', text: '#991B1B', border: '#F87171' },
  admin: { bg: '#FEE2E2', text: '#DC2626', border: '#FCA5A5' },
  judge: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
  mentor: { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' },
  captain: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
  participant: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
  volunteer: { bg: '#F3E8FF', text: '#9333EA', border: '#D8B4FE' },
  onboarder: { bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
  helpdesk: { bg: '#FFF7ED', text: '#C2410C', border: '#FDBA74' },
  coordinator: { bg: '#E0F2FE', text: '#0369A1', border: '#7DD3FC' },
  ambassador: { bg: '#FCE7F3', text: '#BE185D', border: '#F9A8D4' },
};

export const mediumColors: Record<string, { bg: string; text: string; border: string }> = {
  software: { bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE' },
  hardware: { bg: '#FFF7ED', text: '#EA580C', border: '#FED7AA' },
  hybrid: { bg: '#FAF5FF', text: '#7E22CE', border: '#E9D5FF' },
};
