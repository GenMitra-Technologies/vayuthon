export const emailProviders = [
  { value: 'zoho', label: 'Zoho Mail SMTP' },
  { value: 'zoho-cpaas', label: 'Zoho CPaaS API' },
  { value: 'brevo', label: 'Brevo' },
  { value: 'resend', label: 'Resend' },
  { value: 'sendgrid', label: 'SendGrid' },
] as const;

export type EmailProvider = typeof emailProviders[number]['value'];
