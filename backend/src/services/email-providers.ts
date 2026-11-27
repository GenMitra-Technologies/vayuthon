import type { EmailProvider } from '../../../shared/email-providers.ts';

type Env = Record<string, string | undefined>;

export function defaultEmailProvider(env: Env) {
  return env.EMAIL_PROVIDER?.trim().toLowerCase() || (
    env.SENDGRID_API_KEY ? 'sendgrid' :
      env.RESEND_API_KEY ? 'resend' :
        env.BREVO_API_KEY ? 'brevo' : undefined
  );
}

export function zohoSendMailToken(env: Env) {
  return env.ZOHO_SEND_MAIL_TOKEN?.trim().replace(/^zoho-enczapikey\s+/i, '') || '';
}

export function emailProviderConfigured(provider: EmailProvider, env: Env) {
  switch (provider) {
    case 'zoho': return Boolean(env.ZOHO_SMTP_HOST?.trim() && env.ZOHO_SMTP_USER?.trim() && env.ZOHO_SMTP_PASS);
    case 'zoho-cpaas': return Boolean(zohoSendMailToken(env));
    case 'brevo': return Boolean(env.BREVO_API_KEY);
    case 'resend': return Boolean(env.RESEND_API_KEY);
    case 'sendgrid': return Boolean(env.SENDGRID_API_KEY);
  }
}
