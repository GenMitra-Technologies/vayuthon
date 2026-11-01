import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PURPOSES,
  type ConsentPurpose,
  type ConsentChoices,
} from "../../../shared/consent.ts";
export { NOTICE_VERSION } from "../../../shared/consent.ts";
import { NOTICE_VERSION } from "../../../shared/consent.ts";
export interface ConsentEvent {
  subject_email: string;
  participant_id?: string | null;
  user_id?: string | null;
  edition_slug: string;
  purpose: ConsentPurpose;
  granted: boolean;
  notice_version: string;
  language: string;
  method:
    | "self_web"
    | "member_link"
    | "onboarder_desk"
    | "withdrawal_page"
    | "legacy_import"
    | "guardian_link";
  recorded_by?: string | null;
  ip_hash?: string | null;
  user_agent_hash?: string | null;
  given_by?: "self" | "guardian";
  given_by_name?: string | null;
  id?: string;
  created_at?: string;
}
export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function consentEvidence(headers: Headers, salt?: string) {
  if (!salt || salt.length < 32)
    throw new Error("Consent hashing is not configured");
  const ip =
    headers.get("cf-connecting-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return {
    ip_hash: await sha256(ip + salt),
    user_agent_hash: await sha256(
      (headers.get("user-agent") || "unknown") + salt,
    ),
  };
}
export function consentEvents(
  email: string,
  edition: string,
  choices: ConsentChoices,
  method: ConsentEvent["method"],
  evidence: { ip_hash: string; user_agent_hash: string },
  userId?: string,
  recordedBy?: string,
): ConsentEvent[] {
  return PURPOSES.filter((p) => choices[p] !== undefined).map((p) => ({
    subject_email: email.trim().toLowerCase(),
    edition_slug: edition,
    purpose: p,
    granted: choices[p] === true,
    notice_version: NOTICE_VERSION,
    language: "en",
    method,
    ...evidence,
    user_id: userId || null,
    recorded_by: recordedBy || null,
  }));
}
export function modalConsentEvents(email: string, edition: string, choices: ConsentChoices, method: ConsentEvent["method"], evidence: { ip_hash: string; user_agent_hash: string }, userId?: string, recordedBy?: string, includeAge = true) {
  return consentEvents(email, edition, modalConsentChoices(choices, includeAge), method, evidence, userId, recordedBy);
}

export function modalConsentChoices(choices: ConsentChoices, includeAge = true): ConsentChoices {
  const selected: ConsentChoices = { event_processing: true, college_sharing: true, event_media: true };
  if (includeAge) selected.age_18_declaration = true;
  if (choices.career_opportunities) selected.career_opportunities = true;
  if (choices.study_abroad_partners) selected.study_abroad_partners = true;
  return selected;
}
export function currentConsent(
  events: ConsentEvent[],
  email: string,
  edition: string,
) {
  const rows: Partial<Record<ConsentPurpose, ConsentEvent>> = {};
  for (const row of events.filter(
    (e) =>
      e.subject_email.toLowerCase() === email.trim().toLowerCase() &&
      e.edition_slug === edition,
  )) {
    const old = rows[row.purpose];
    if (!old || String(row.created_at) >= String(old.created_at))
      rows[row.purpose] = row;
  }
  return rows;
}
export function hasConsent(
  rows: Partial<Record<ConsentPurpose, ConsentEvent>>,
  purpose: ConsentPurpose,
) {
  const r = rows[purpose];
  return (
    r?.granted === true &&
    r.notice_version === NOTICE_VERSION &&
    r.method !== "legacy_import"
  );
}
export class ConsentService {
  private client: SupabaseClient | null;
  private storage: {
    consentEvents: ConsentEvent[];
    profiles: any[];
    participants: any[];
  };
  constructor(
    client: SupabaseClient | null,
    storage: {
      consentEvents: ConsentEvent[];
      profiles: any[];
      participants: any[];
    },
  ) {
    this.client = client;
    this.storage = storage;
  }
  async recordConsentEvents(events: ConsentEvent[]) {
    if (!events.length) return;
    for (const e of events) {
      if (
        !e.subject_email ||
        !PURPOSES.includes(e.purpose) ||
        typeof e.granted !== "boolean" ||
        e.notice_version !== NOTICE_VERSION ||
        e.method === "legacy_import"
      )
        throw new Error("Invalid consent event");
    }
    if (this.client) {
      const { error } = await this.client.rpc("record_consent_events", {
        p_events: events,
      });
      if (error) throw new Error("Consent update failed");
      return;
    }
    // Validate first; mock commit is synchronous, matching the RPC's all-or-nothing behavior.
    const now = new Date().toISOString();
    const appended = events.map((e) => ({
      ...e,
      id: crypto.randomUUID(),
      created_at: now,
    }));
    this.storage.consentEvents.push(...appended);
    for (const e of events) {
      const current = currentConsent(
        this.storage.consentEvents,
        e.subject_email,
        e.edition_slug,
      );
      const sharing =
        hasConsent(current, "career_opportunities") ||
        hasConsent(current, "study_abroad_partners");
      for (const profile of this.storage.profiles.filter(
        (p) => p.email?.toLowerCase() === e.subject_email,
      ))
        profile.share_with_sponsors = sharing;
      for (const p of this.storage.participants.filter(
        (p) =>
          p.email?.toLowerCase() === e.subject_email &&
          p.edition_slug === e.edition_slug,
      ))
        p.share_with_sponsors = sharing;
    }
  }
  async getCurrentConsent(email: string, edition: string) {
    if (this.client) {
      const { data, error } = await this.client
        .from("current_consent")
        .select(
          "id,subject_email,participant_id,user_id,edition_slug,purpose,granted,notice_version,language,method,recorded_by,ip_hash,user_agent_hash,created_at",
        )
        .eq("subject_email", email.trim().toLowerCase())
        .eq("edition_slug", edition);
      if (error) throw new Error("Unable to read consent");
      return currentConsent(data || [], email, edition);
    }
    return currentConsent(this.storage.consentEvents, email, edition);
  }
}
