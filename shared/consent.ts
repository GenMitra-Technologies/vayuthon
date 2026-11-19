export const PURPOSES = [
  "event_processing",
  "college_sharing",
  "career_opportunities",
  "study_abroad_partners",
  "event_media",
  "age_18_declaration",
  "guardian_consent_participation",
] as const;
export const NOTICE_VERSION = "v2-2026-11-conduct";
export type ConsentPurpose = (typeof PURPOSES)[number];
export type ConsentChoices = Partial<Record<ConsentPurpose, boolean>>;
export const CONDUCT_PRIVACY_NOTICE = "We may collect and use information about participants' conduct, teamwork, punctuality and compliance with event guidelines for event administration and recognition.";
export const CONSENT_NOTICE =
  "GenMitra Innovations LLP uses your name, contact details, college and project details to run VAYUTHON, manage entry and issue certificates. We may collect and use information about participants' conduct, teamwork, punctuality and compliance with event guidelines for event administration and recognition. Optional sharing is your choice. You can change or withdraw choices in My Privacy. Withdrawing event processing stops participation beyond essential operations; legally required records may be retained. Contact vayuthon@genmitra.com for access, correction or deletion requests.";
export const LEGAL_SAFETY_NOTICE =
  "We may disclose only the information reasonably necessary to comply with applicable law or a valid court order, or, where permitted by law, to prevent, detect or investigate fraud, address security incidents, or protect the safety of participants and the website. Such disclosures are limited to relevant authorities or parties who need the information for that purpose. This does not authorize optional sponsor or opportunity sharing without your opt-in.";
export const CONSENT_LABELS: Record<ConsentPurpose, string> = {
  event_processing:
    "I agree to the use of my details to register me and run this event.",
  age_18_declaration: "I am 18 or older.",
  college_sharing:
    "Share my participation information with my college for recognition and attendance.",
  career_opportunities:
    "Share my profile and contact details with hiring partners for jobs and internships.",
  study_abroad_partners:
    "Share my profile, contact details and study plans with education and study abroad partners.",
  event_media:
    "Allow event photos and video featuring me to be used in event broadcasts and publicity.",
  guardian_consent_participation:
    "Guardian consent for minor participation.",
};
export function allChoices(
  choices: ConsentChoices,
): Record<ConsentPurpose, boolean> {
  return Object.fromEntries(
    PURPOSES.map((p) => [p, choices[p] === true]),
  ) as Record<ConsentPurpose, boolean>;
}

/** Legal review is required before production release. */
export const GUARDIAN_NOTICE =
  "GenMitra collects the minor's name, institution, date of birth and your name, relationship and phone only to run this on-site 24-hour event safely. Event staff and authorised organisers see this information. We retain minor identifying data until 30 days after the event, then purge it. You may withdraw media consent on this page; for participation withdrawal or erasure contact vayuthon@genmitra.com.";
export const GUARDIAN_LABELS = {
  guardian_consent_participation: "I am this participant's parent or legal guardian, am 18 or older, and consent to their participation.",
  event_media: "I allow photos and video of this minor to be used in event broadcasts and publicity.",
} as const;

export const CONSENT_MODAL_COPY = {
  en: {
    adult_captain: { title: "Privacy and participation", age: "I'm 18 or older. Participants aged 13-17 are welcome; participants under 18 need a parent's permission by phone at the event. Participants under 13 cannot join." },
    member: { title: "Privacy and participation", age: "I'm 13 or older. Participants aged 13-17 are welcome; participants under 18 need a parent's permission by phone at the event. Participants under 13 cannot join." },
    sections: ["What we collect", "Why", "Photos and video at the event", "Sharing with your college", "Who else can see it", "How long we keep it", "How to withdraw", "Contact vayuthon@genmitra.com"],
  },
} as const;

/**
 * Masks parent phone numbers for privacy, e.g. "98••••••21".
 * Shows first 2 and last 2 digits (40% revealed) for identification purposes.
 * Full phone numbers must never appear in unauthenticated views, URLs, or client logs.
 */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const cleaned = phone.trim();
  const digits = cleaned.replace(/\D/g, "");
  const tenDigits = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (tenDigits.length < 4) return "••••";
  // Show first 2 and last 2 digits
  const start = tenDigits.slice(0, 2);
  const end = tenDigits.slice(-2);
  const bullets = "•".repeat(Math.max(4, tenDigits.length - 4));
  return `${start}${bullets}${end}`;
}

