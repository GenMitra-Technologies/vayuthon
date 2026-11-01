export const PURPOSES = [
  "event_processing",
  "college_sharing",
  "career_opportunities",
  "study_abroad_partners",
  "event_media",
  "age_18_declaration",
] as const;
export type ConsentPurpose = (typeof PURPOSES)[number];
export type ConsentChoices = Partial<Record<ConsentPurpose, boolean>>;
export const CONSENT_NOTICE =
  "GenMitra Innovations LLP uses your name, contact details, college and project details to run VAYUTHON, manage entry and issue certificates. Optional sharing is your choice. You can change or withdraw choices in My Privacy. Withdrawing event processing stops participation beyond essential operations; legally required records may be retained. Contact vayuthon@genmitra.com for access, correction or deletion requests.";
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
};
export function allChoices(
  choices: ConsentChoices,
): Record<ConsentPurpose, boolean> {
  return Object.fromEntries(
    PURPOSES.map((p) => [p, choices[p] === true]),
  ) as Record<ConsentPurpose, boolean>;
}
