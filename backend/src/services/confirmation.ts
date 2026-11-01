import type { SupabaseClient } from "@supabase/supabase-js";
import { allChoices, type ConsentChoices } from "../../../shared/consent.ts";
import { consentEvents, sha256, type ConsentEvent } from "./consent.ts";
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
          "id,team_id,edition_slug,name,email,college,age_category,guardian_confirmation_status,guardian_verified_in_person_at,confirmation_status,confirmed_at,same_device_as_captain",
        );
      if (teamId) query = query.eq("team_id", teamId);
      const { data, error } = await query;
      if (error) throw new Error("Unable to load members");
      members = data || [];
    } else
      members = this.storage.participants.filter(
        (p) => !teamId || p.team_id === teamId,
      );
    return members.map((p) => ({
      id: p.id,
      teamId: p.team_id,
      edition: p.edition_slug,
      name: p.name,
      email: p.email,
      college: p.college,
      ageCategory: p.age_category || "adult",
      guardianConfirmationStatus: p.guardian_confirmation_status || "not_required",
      guardianVerifiedInPersonAt: p.guardian_verified_in_person_at || null,
      confirmationStatus: p.confirmation_status || "pending",
      confirmedAt: p.confirmed_at || null,
      sameDeviceAsCaptain: Boolean(p.same_device_as_captain),
    }));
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
      .select("id,team_id,confirmation_status,confirmed_at")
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
      if (m.ageCategory === "minor") { links.push(await this.createGuardianLink(m.id)); continue; }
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
  async createGuardianLink(id: string) {
    const p = await this.participant(id);
    if (!p || p.age_category !== "minor" || p.guardian_confirmation_status === "confirmed") throw new Error("Only pending minor members can receive a guardian link");
    const config = await this.config(p.edition_slug);
    const expiry = config.end_at ? new Date(config.end_at).getTime() : new Date(`${config.event_date}T23:59:59+05:30`).getTime() + Number(config.duration_hours || 24) * 3600000;
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
    const updates = { guardian_confirmation_token_hash: await sha256(raw), guardian_confirmation_expires_at: new Date(expiry).toISOString(), guardian_attempts: 0 };
    if (this.client) { const { error } = await this.client.from("participants").update(updates).eq("id", id).eq("guardian_confirmation_status", "pending"); if (error) throw new Error("Guardian link generation failed"); }
    else Object.assign(p, updates);
    return { participantId: id, name: p.name, token: raw };
  }
  async guardianLookup(raw: string) {
    const hash = await sha256(raw);
    const p = this.client ? (await this.client.from("participants").select("id,name,college,guardian_confirmation_status,guardian_confirmation_expires_at,guardian_attempts").eq("guardian_confirmation_token_hash", hash).maybeSingle()).data : this.storage.participants.find(p => p.guardian_confirmation_token_hash === hash);
    if (!p || p.guardian_confirmation_status !== "pending" || !p.guardian_confirmation_expires_at || new Date(p.guardian_confirmation_expires_at) <= new Date() || p.guardian_attempts >= 5) return null;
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
    if (!input.choices.event_processing || !input.choices.age_18_declaration)
      throw new Error("Event processing and age 18 declaration are required");
    const tokenHash = input.token ? await sha256(input.token) : null;
    if (this.client) {
      const { data, error } = await this.client.rpc(
        "confirm_participant_consent",
        {
          p_participant_id: input.participantId || null,
          p_token_hash: tokenHash,
          p_verification: input.verification || null,
          p_choices: allChoices(input.choices),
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
    if (input.method === "member_link") {
      if (
        !p.confirmation_expires_at ||
        new Date(p.confirmation_expires_at).getTime() <= Date.now() ||
        p.confirmation_attempts >= 5
      )
        return { success: false, error: INVALID_LINK };
      if (
        !/^\d{4}$/.test(input.verification || "") ||
        String(p.phone).replace(/\D/g, "").slice(-4) !== input.verification
      ) {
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
        consentEvents(
          p.email,
          p.edition_slug,
          allChoices(input.choices),
          input.method,
          input.evidence,
          input.userId || p.user_id,
          input.recordedBy,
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
