/** Explicit public projections: adding a database column cannot publish it. */
export const PUBLIC_COLLEGE_COLUMNS =
  "id,name,city,state,partner_status,logo_url,logo_consent,normalized_name,aliases,student_strength,size_category,status";
export function publicCollege(c: any) {
  return {
    id: c.id,
    name: c.name,
    city: c.city ?? null,
    state: c.state ?? null,
    partner_status: c.partner_status ?? null,
    logo_url: c.logo_consent ? (c.logo_url ?? null) : null,
  };
}
export function publicCredential(c: any) {
  return {
    recipient_name: c.recipient_name,
    award_title: c.award_title,
    role: c.role,
    ...(['participant', 'winner', 'special_award', 'custom'].includes(c.metadata?.certificate_type) ? { certificate_type: c.metadata.certificate_type } : {}),
    ...(c.role === 'custom' && c.metadata?.program_design ? { program_design: {
      title: c.metadata.program_design.title, subtitle: c.metadata.program_design.subtitle,
      description: c.metadata.program_design.description, theme: c.metadata.program_design.theme,
      reference: c.metadata.program_design.reference,
      ...(c.metadata.program_design_id ? { has_layout: true } : {}),
    } } : {}),
    track: c.track,
    edition_slug: c.edition_slug,
    issued_at: c.issued_at,
    valid: true,
  };
}
