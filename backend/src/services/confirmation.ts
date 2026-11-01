import type { SupabaseClient } from "@supabase/supabase-js";
import { type ConsentChoices } from "../../../shared/consent.ts";
import { modalConsentChoices, modalConsentEvents, sha256, type ConsentEvent } from "./consent.ts";
type Evidence = { ip_hash: string; user_agent_hash: string };
type Storage = {
  participants: any[];
  teams: any[];
  consentEvents: ConsentEvent[];
};
export const INVALID_LINK =
  "Invalid, expired or used link. Ask your captain for a new link.";
export class ConfirmationService {
  private client: SupabaseClient | null;
  private storage: Storage;
  private record: (events: ConsentEvent[]) => Promise<void>;
  private config: (edition: string) => Promise<any>;
  constructor(
    client: SupabaseClient | null,
    storage: Storage,
    record: (events: ConsentEvent[]) => Promise<void>,
    config: (edition: string) => Promise<any>,
  ) {
    this.client = client;
    this.storage = storage;
    this.record = record;
    this.config = config;
  }
  async participant(id: string) {
    if (!this.client)
      return this.storage.participants.find((p) => p.id === id) || null;
    const { data, error } = await this.client
      .from("participants")
      .select(
        "id,team_id,edition_slug,name,email,phone,college,is_captain,user_id,age_category,guardian_confirmation_status,guardian_confirmation_token_hash,guardian_confirmation_expires_at,guardian_attempts,confirmation_status,confirmation_token_hash,confirmation_expires_at,confirmed_at,confirmation_ip_hash,confirmation_attempts,same_device_as_captain",
      )
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error("Unable to load member");
    return data;
  }
  async list(teamId?: string) {
    let members: any[];
    if (this.client) {
      let query = this.client
        .from("participants")
        .select(
          "id,team_id,edition_slug,name,email,college,age_category,under13_flagged_at,guardian_verified_in_person_at,confirmation_status,confirmed_at,same_device_as_captain,teams(team_name)",
        );
      if (teamId) query = query.eq("team_id", teamId);
      const { data, error } = await query;
      if (error) throw new Error("Unable to load members");
      members = data || [];
      const minorIds = members.filter((m: any) => m.age_category === "minor").map((m: any) => m.id);
      let latestCallByParticipant: Record<string, any> = {};
      let noAnswerCountByParticipant: Record<string, number> = {};
      if (minorIds.length > 0) {
        const { data: calls } = await this.client
          .from("minor_guardian_calls")
          .select("id,participant_id,outcome,attempt_count,method,created_at")
          .in("participant_id", minorIds)
          .order("created_at", { ascending: false });
        for (const call of (calls || [])) {
          if (!latestCallByParticipant[call.participant_id]) {
            latestCallByParticipant[call.participant_id] = call;
          }
          if (call.outcome === "no_answer") {
            noAnswerCountByParticipant[call.participant_id] = (noAnswerCountByParticipant[call.participant_id] || 0) + 1;
          }
        }
      }
      return members.map((p) => {
        const latest = latestCallByParticipant[p.id];
        const attemptCount = noAnswerCountByParticipant[p.id] || 0;
        return {
          id: p.id,
          teamId: p.team_id,
          teamName: (p.teams as any)?.team_name || "Unassigned",
          edition: p.edition_slug,
          name: p.name,
          email: p.email,
          college: p.college,
          ageCategory: p.age_category || "adult",
          under13FlaggedAt: p.under13_flagged_at || null,
          guardianVerifiedInPersonAt: p.guardian_verified_in_person_at || null,
          confirmationStatus: p.confirmation_status || "pending",
          confirmedAt: p.confirmed_at || null,
          sameDeviceAsCaptain: Boolean(p.same_device_as_captain),
          guardianApproval: p.age_category === "minor"
            ? (latest
                ? { outcome: latest.outcome, attemptCount: latest.attempt_count ?? attemptCount, method: latest.method }
                : { outcome: null, attemptCount: 0 })
            : null,
        };
      });
    } else {
      members = this.storage.participants.filter(
        (p) => !teamId || p.team_id === teamId,
      );
      return members.map((p) => {
        const team = this.storage.teams.find((t) => t.id === p.team_id);
        const calls = ((this.storage as any).minorGuardianCalls || [])
          .filter((c: any) => c.participant_id === p.id);
        const latest = calls[calls.length - 1];
        const attempts = calls.filter((c: any) => c.outcome === "no_answer").length;
        return {
          id: p.id,
          teamId: p.team_id,
          teamName: team?.team_name || (p as any).teamName || (p as any).teams?.team_name || "Unassigned",
          edition: p.edition_slug,
          name: p.name,
          email: p.email,
          college: p.college,
          ageCategory: p.age_category || "adult",
          under13FlaggedAt: p.under13_flagged_at || null,
          guardianVerifiedInPersonAt: p.guardian_verified_in_person_at || null,
          confirmationStatus: p.confirmation_status || "pending",
          confirmedAt: p.confirmed_at || null,
          sameDeviceAsCaptain: Boolean(p.same_device_as_captain),
          guardianApproval: p.age_category === "minor"
            ? (latest
                ? { outcome: latest.outcome, attemptCount: attempts, method: latest.method }
                : { outcome: null, attemptCount: 0 })
            : null,
        };
      });
    }
  }
  async forEmail(email: string, edition: string) {
    if (!this.client)
      return (
        this.storage.participants.find(
          (p) =>
            p.email?.toLowerCase() === email.toLowerCase() &&
            p.edition_slug === edition,
        ) || null
      );
    const { data, error } = await this.client
      .from("participants")
      .select("id,team_id,age_category,confirmation_status,confirmed_at")
      .eq("email", email.toLowerCase())
      .eq("edition_slug", edition)
      .maybeSingle();
    if (error) throw new Error("Unable to load confirmation");
    return data;
  }
  async createLink(id: string) {
    const p = await this.participant(id);
    if (!p || p.confirmation_status === "confirmed")
      throw new Error("Only pending members can receive a new link");
    const config = await this.config(p.edition_slug);
    const fallback =
      new Date(`${config.event_date}T23:59:59+05:30`).getTime() +
      Number(config.duration_hours || 24) * 3600000;
    const expiry = config.end_at ? new Date(config.end_at).getTime() : fallback;
    if (!Number.isFinite(expiry) || expiry <= Date.now())
      throw new Error("Event has ended; confirmation links cannot be issued");
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const updates = {
      confirmation_token_hash: await sha256(raw),
      confirmation_expires_at: new Date(expiry).toISOString(),
      confirmation_attempts: 0,
    };
    if (this.client) {
      const { data, error } = await this.client
        .from("participants")
        .update(updates)
        .eq("id", id)
        .eq("confirmation_status", "pending")
        .select("id")
        .maybeSingle();
      if (error || !data)
        throw new Error("Member already confirmed or link generation failed");
    } else Object.assign(p, updates);
    return {
      participantId: p.id,
      name: p.name,
      confirmationStatus: "pending",
      token: raw,
    };
  }
  async initialize(teamId: string, captainEmail: string, evidence: Evidence) {
    const updates = {
      captain_registration_ip_hash: evidence.ip_hash,
      captain_registration_user_agent_hash: evidence.user_agent_hash,
    };
    if (this.client) {
      const { error } = await this.client
        .from("teams")
        .update(updates)
        .eq("id", teamId);
      if (error) throw new Error("Unable to initialize confirmations");
    } else {
      const t = this.storage.teams.find((t) => t.id === teamId);
      if (!t) throw new Error("Squad not found");
      Object.assign(t, updates);
    }
    const members = await this.list(teamId),
      links = [];
    for (const m of members) {
      if (m.email.toLowerCase() === captainEmail.toLowerCase()) {
        const p = await this.participant(m.id);
        const updates = {
          confirmation_status: "confirmed",
          confirmed_at: new Date().toISOString(),
          confirmation_ip_hash: evidence.ip_hash,
          confirmation_token_hash: null,
        };
        if (this.client) {
          const { error } = await this.client
            .from("participants")
            .update(updates)
            .eq("id", m.id);
          if (error) throw new Error("Unable to confirm captain");
        } else Object.assign(p, updates);
        links.push({
          participantId: m.id,
          name: m.name,
          confirmationStatus: "confirmed",
        });
      } else links.push(await this.createLink(m.id));
    }
    return links;
  }
  async lookup(raw: string) {
    if (!/^[a-f0-9]{64}$/.test(raw)) return null;
    const hash = await sha256(raw);
    let p: any;
    if (this.client) {
      const { data, error } = await this.client
        .from("participants")
        .select(
          "id,name,college,age_category,confirmation_status,confirmation_expires_at,confirmation_attempts",
        )
        .eq("confirmation_token_hash", hash)
        .maybeSingle();
      if (error) throw new Error("Unable to look up link");
      p = data;
    } else
      p = this.storage.participants.find(
        (p) => p.confirmation_token_hash === hash,
      );
    if (
      !p ||
      p.age_category === "minor" || p.confirmation_status === "confirmed" ||
      !p.confirmation_expires_at ||
      new Date(p.confirmation_expires_at).getTime() <= Date.now() ||
      p.confirmation_attempts >= 5
    )
      return null;
    return { firstName: p.name.trim().split(/\s+/)[0], college: p.college };
  }
  async confirm(input: {
    token?: string;
    participantId?: string;
    verification?: string;
    choices: ConsentChoices;
    method: "member_link" | "self_web" | "onboarder_desk";
    recordedBy?: string;
    userId?: string;
    evidence: Evidence;
  }) {
    const isMemberLink = input.method === "member_link";
    if (!input.choices.event_processing || (!isMemberLink && !input.choices.age_18_declaration))
      throw new Error("Event processing and the required declaration are required");
    if (isMemberLink && (!input.choices.college_sharing || !input.choices.event_media))
      throw new Error("Required member consent choices are missing");
    const tokenHash = input.token ? await sha256(input.token) : null;
    if (this.client) {
      const { data, error } = await this.client.rpc(
        "confirm_participant_consent",
        {
          p_participant_id: input.participantId || null,
          p_token_hash: tokenHash,
          // Member links intentionally pass null: the SQL function derives the
          // suffix from the locked, current participant phone, so a phone edit
          // cannot invalidate a legitimate link.
          p_verification: isMemberLink ? null : input.verification || null,
          p_choices: modalConsentChoices(input.choices, !isMemberLink),
          p_method: input.method,
          p_recorded_by:
            input.recordedBy === "system_admin"
              ? null
              : input.recordedBy || null,
          p_user_id: input.userId || null,
          p_ip_hash: input.evidence.ip_hash,
          p_user_agent_hash: input.evidence.user_agent_hash,
        },
      );
      if (error) throw new Error("Unable to confirm consent");
      return data;
    }
    // Token consumed before await: simultaneous mock submissions cannot both succeed.
    const p =
      input.method === "member_link"
        ? this.storage.participants.find(
            (p) => p.confirmation_token_hash === tokenHash,
          )
        : this.storage.participants.find((p) => p.id === input.participantId);
    if (!p || p.confirmation_status === "confirmed")
      return { success: false, error: INVALID_LINK };
    if (p.age_category === "minor" && (input.choices.career_opportunities || input.choices.study_abroad_partners))
      return { success: false, error: "Optional sharing is not available for players under 18." };
    if (input.method === "member_link") {
      if (
        !p.confirmation_expires_at ||
        new Date(p.confirmation_expires_at).getTime() <= Date.now() ||
        p.confirmation_attempts >= 5
      )
        return { success: false, error: INVALID_LINK };
      // Mirror the stored function: a modal request omits verification and the
      // current phone suffix is derived only after the token row is selected.
      const verification = input.verification || String(p.phone).replace(/\D/g, "").slice(-4);
      if (!/^\d{4}$/.test(verification) || String(p.phone).replace(/\D/g, "").slice(-4) !== verification) {
        p.confirmation_attempts = (p.confirmation_attempts || 0) + 1;
        return {
          success: false,
          error:
            p.confirmation_attempts >= 5
              ? "Link locked. Ask your captain for a new link."
              : "Phone digits did not match. Try again.",
        };
      }
    }
    const oldHash = p.confirmation_token_hash;
    p.confirmation_status = "confirming";
    p.confirmation_token_hash = null;
    try {
      await this.record(
        modalConsentEvents(
          p.email,
          p.edition_slug,
          input.choices,
          input.method,
          input.evidence,
          input.userId || p.user_id,
          input.recordedBy,
          !isMemberLink,
        ).map((e) => ({ ...e, participant_id: p.id })),
      );
    } catch (e) {
      p.confirmation_status = "pending";
      p.confirmation_token_hash = oldHash;
      throw e;
    }
    const team = this.storage.teams.find((t) => t.id === p.team_id) || {};
    Object.assign(p, {
      confirmation_status: "confirmed",
      confirmed_at: new Date().toISOString(),
      confirmation_ip_hash: input.evidence.ip_hash,
      same_device_as_captain:
        !p.is_captain &&
        Boolean(team.captain_registration_ip_hash) &&
        team.captain_registration_ip_hash === input.evidence.ip_hash &&
        team.captain_registration_user_agent_hash ===
          input.evidence.user_agent_hash,
    });
    return { success: true, confirmationStatus: "confirmed" };
  }
}
