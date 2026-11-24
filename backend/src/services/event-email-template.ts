// These styles mirror the Supabase Auth email design in supabase/templates/confirmation.html.
export function escapeEmailHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function emailLink(url: string, label: string): string {
  return `<a href="${escapeEmailHtml(url)}" target="_blank" style="color: #4F46E5; text-decoration: underline; overflow-wrap: anywhere;">${escapeEmailHtml(label)}</a>`;
}

interface EventEmailTemplate {
  subject: string;
  label: string;
  heading: string;
  body: string;
  action?: { url: string; label: string };
  closingNote?: string;
}

export function renderEventEmail({ subject, label, heading, body, action, closingNote }: EventEmailTemplate): string {
  const actionMarkup = action ? `
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin: 24px 0;">
      <tr>
        <td align="center">
          <a href="${escapeEmailHtml(action.url)}" class="btn-primary" target="_blank" style="background-color: #4F46E5; color: #FFFFFF; font-family: Inter, Segoe UI, Arial, sans-serif; font-size: 15px; font-weight: 600; text-decoration: none; padding: 14px 24px; border-radius: 8px; display: inline-block;">${escapeEmailHtml(action.label)} &rarr;</a>
        </td>
      </tr>
    </table>` : '';

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeEmailHtml(subject)}</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    p { margin: 0 0 16px; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    body { margin: 0; padding: 0; width: 100% !important; min-width: 100%; background-color: #FAFAFC; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    .btn-primary:hover { background-color: #4338CA !important; }
    @media only screen and (max-width: 620px) {
      .email-container { width: 100% !important; max-width: 100% !important; }
      .content-padding { padding: 24px 20px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #FAFAFC; color: #0B0F19; font-family: Inter, Segoe UI, Arial, sans-serif;">
  <!-- Preheader text (Preview snippet in mail clients) -->
  <div style="display: none; font-size: 1px; color: #FAFAFC; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden;">
    ${escapeEmailHtml(subject)}
    &#847; &zwnj; &nbsp; &#8199; &shy; &#847; &zwnj; &nbsp; &#8199; &shy; &#847; &zwnj; &nbsp; &#8199; &shy;
  </div>

  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #FAFAFC;">
    <tr>
      <td align="center" style="padding: 32px 16px 48px;">

        <!-- Main Card Wrapper -->
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="email-container" style="max-width: 580px; margin: 0 auto;">

          <!-- Tactical Top Strip -->
          <tr>
            <td style="background-color: #0B0F19; border-radius: 14px 14px 0 0; padding: 12px 28px; text-align: left; border-bottom: 2px solid #FF5500;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td align="left">
                    <span style="font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace; font-size: 11px; font-weight: 700; color: #FF5500; letter-spacing: 0.08em; text-transform: uppercase;">
                      // 24H OPEN INNOVATION SPRINT
                    </span>
                  </td>
                  <td align="right">
                    <span style="font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace; font-size: 10px; font-weight: 600; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.05em;">
                      CHALAPATHI UNIVERSITY
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main White Container -->
          <tr>
            <td class="content-padding" style="background-color: #FFFFFF; border: 1px solid #CBD5E1; border-top: none; border-radius: 0 0 14px 14px; padding: 36px 32px; color: #475569; font-family: Inter, Segoe UI, Arial, sans-serif; font-size: 15px; line-height: 1.6; box-shadow: 0 4px 16px rgba(11, 15, 25, 0.06);">

              <!-- Brand Header -->
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom: 28px;">
                <tr>
                  <td align="left" style="vertical-align: middle;">
                    <a href="https://vayuthon.genmitra.com" target="_blank" style="text-decoration: none; display: inline-block;">
                      <img src="https://vayuthon.genmitra.com/vayuthon-logo.png" alt="VAYUTHON" width="140" height="auto" style="display: block; border: 0; max-height: 38px; width: auto;" />
                    </a>
                  </td>
                  <td align="right" style="vertical-align: middle;">
                    <span style="display: inline-block; background-color: #EEF2FF; border: 1px solid #C7D2FE; color: #4F46E5; font-family: 'JetBrains Mono', Consolas, monospace; font-size: 10px; font-weight: 700; padding: 4px 10px; border-radius: 6px; letter-spacing: 0.06em; text-transform: uppercase;">
                      ${escapeEmailHtml(label)}
                    </span>
                  </td>
                </tr>
              </table>

              <!-- Divider -->
              <div style="height: 1px; background-color: #F1F5F9; margin-bottom: 28px;"></div>

              <h1 style="margin: 0 0 12px; font-family: 'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 24px; line-height: 1.25; font-weight: 700; color: #0B0F19; letter-spacing: -0.02em;">${escapeEmailHtml(heading)}</h1>
              ${body}
              ${actionMarkup}
              ${closingNote ? `<p style="border-top: 1px solid #E2E8F0; padding-top: 18px; font-size: 12px; line-height: 1.5; color: #64748B;">${closingNote}</p>` : ''}

            </td>
          </tr>

          <!-- Footer Information -->
          <tr>
            <td style="padding: 24px 16px; text-align: center;">

              <!-- Organizer Row -->
              <div style="margin-bottom: 12px;">
                <span style="font-size: 13px; font-weight: 600; color: #475569;">
                  Organized by GenMitra Innovations LLP
                </span>
                <span style="font-size: 13px; color: #CBD5E1; margin: 0 6px;">•</span>
                <span style="font-size: 13px; color: #64748B;">
                  Chalapathi University, AR Nagar, Mothadaka
                </span>
              </div>

              <!-- Quick Links -->
              <div style="margin-bottom: 14px;">
                <a href="https://vayuthon.genmitra.com/#open-mandate" target="_blank" style="color: #4F46E5; font-size: 12px; text-decoration: none; font-weight: 500; margin: 0 8px;">Open Innovation</a>
                <span style="color: #CBD5E1;">•</span>
                <a href="https://vayuthon.genmitra.com/guidelines" target="_blank" style="color: #4F46E5; font-size: 12px; text-decoration: none; font-weight: 500; margin: 0 8px;">Guidelines</a>
                <span style="color: #CBD5E1;">•</span>
                <a href="https://vayuthon.genmitra.com/prizes" target="_blank" style="color: #4F46E5; font-size: 12px; text-decoration: none; font-weight: 500; margin: 0 8px;">Prizes</a>
                <span style="color: #CBD5E1;">•</span>
                <a href="mailto:vayuthon@genmitra.com" style="color: #4F46E5; font-size: 12px; text-decoration: none; font-weight: 500; margin: 0 8px;">Support</a>
              </div>

              <!-- Copyright -->
              <div style="font-family: 'JetBrains Mono', Consolas, monospace; font-size: 11px; color: #94A3B8;">
                &copy; 2026 VAYUTHON. All rights reserved.
              </div>

            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}
