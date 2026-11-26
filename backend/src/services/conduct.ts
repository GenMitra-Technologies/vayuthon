import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
export const CATEGORIES = [
  "Punctuality",
  "Dress and ID",
  "Behaviour and respect",
  "Cleanliness and property",
  "Teamwork",
  "Safety and rules",
  "Fair play",
] as const;
export const SIMPLE_CATEGORIES = [
  "Punctuality",
  "Dress and ID",
  "Behaviour and respect",
  "Cleanliness and property",
  "Teamwork",
  "Safety and rules",
] as const;
const INDIVIDUAL_CRITERIA = [
  ["Punctuality", "Punctuality"],
  ["ID and appropriate attire", "Dress and ID"],
  ["Respectful conduct", "Behaviour and respect"],
  ["Helpful and contributes", "Teamwork"],
] as const;
const APPROVED_MAXIMUMS = {
  detailed: [15, 15, 25, 15, 15, 10, 5],
  simple: [10, 10, 10, 10, 10, 10],
  individual: [5, 5, 5, 5],
} as const;
const key = z.string().regex(/^[a-z0-9_-]{1,60}$/);
const incidentKey = z.string().regex(/^[a-z0-9_-]{1,120}$/);
export const configSchema = z
  .object({
    weight: z.number().min(0).max(1),
    rounds: z
      .array(
        z.object({ id: key, label: z.string().trim().min(1).max(80) }).strict(),
      )
      .min(3)
      .max(20),
    items: z
      .array(
        z
          .object({
            id: key,
            label: z.string().trim().min(1).max(120),
            category: z.enum(CATEGORIES),
            profile: z.enum(["detailed", "simple", "individual"]),
            mode: z.enum(["award", "deduct", "bonus"]),
            max: z.number().positive().max(100),
            trigger: z.enum([
              "manual",
              "submission_deadline",
              "opening_attendance",
            ]),
            triggerAt: z.string().datetime().optional(),
            automaticReasonCode: key.optional(),
            rounds_expected: z.array(key).min(1).max(20).optional(),
            incident_deduction: z.literal(2).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
    reasons: z
      .array(
        z
          .object({ id: key, label: z.string().trim().min(1).max(120) })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .superRefine((c, ctx) => {
    for (const values of [c.rounds, c.items, c.reasons])
      if (new Set(values.map((v) => v.id)).size !== values.length)
        ctx.addIssue({ code: "custom", message: "Identifiers must be unique" });
    for (const [profile, total] of [
      ["detailed", 100],
      ["simple", 60],
      ["individual", 20],
    ] as const) {
      const items = c.items.filter(
        (i) => i.profile === profile && i.mode !== "bonus",
      );
      if (items.reduce((n, i) => n + i.max, 0) !== total)
        ctx.addIssue({
          code: "custom",
          message: `${profile} base allocations must total ${total}`,
        });
      const expectedCategories =
        profile === "detailed"
          ? CATEGORIES
          : profile === "simple"
            ? SIMPLE_CATEGORIES
            : INDIVIDUAL_CRITERIA.map(([, category]) => category);
      const expectedMaximums = APPROVED_MAXIMUMS[profile];
      if (
        items.length !== expectedCategories.length ||
        expectedCategories.some(
          (category, index) =>
            items.filter((i) => i.category === category).length !== 1 ||
            items.find((i) => i.category === category)?.max !==
              expectedMaximums[index],
        )
      )
        ctx.addIssue({
          code: "custom",
          message: `${profile} must use the approved categories and allocations`,
        });
    }
    if (
      c.items
        .filter((i) => i.mode === "bonus")
        .some((i) => i.profile !== "detailed") ||
      c.items.filter((i) => i.mode === "bonus").reduce((n, i) => n + i.max, 0) >
        5
    )
      ctx.addIssue({
        code: "custom",
        message: "Only detailed profile supports bonus, capped at 5",
      });
    for (const item of c.items)
      if (
        item.trigger !== "manual" &&
        (!item.triggerAt ||
          !c.reasons.some((r) => r.id === item.automaticReasonCode) ||
          item.mode !== "deduct" ||
          item.profile === "individual")
      )
        ctx.addIssue({
          code: "custom",
          message:
            "Automatic suggestions require a team deduction, deadline and configured reason code",
        });
    for (const item of c.items) {
      const expected = item.rounds_expected || [c.rounds[0]?.id];
      if (
        expected.some(
          (round) => !c.rounds.some((configured) => configured.id === round),
        ) ||
        new Set(expected).size !== expected.length
      )
        ctx.addIssue({
          code: "custom",
          message: "Each item must use configured expected rounds",
        });
      const isSimpleBehaviour =
        item.profile === "simple" && item.category === "Behaviour and respect";
      if (isSimpleBehaviour !== (item.incident_deduction === 2))
        ctx.addIssue({
          code: "custom",
          message:
            "Simple behaviour must deduct two points per logged incident",
        });
    }
  });
export type ConductConfig = z.infer<typeof configSchema>;
export const markSchema = z
  .object({
    id: z.string().uuid(),
    team_id: z.string().uuid(),
    participant_id: z.string().uuid().nullable().optional(),
    item_id: key,
    round_id: key,
    points: z.number().min(0).max(100),
    reason_code: key.optional(),
    note: z.string().trim().max(1000).default(""),
    replaces: z.string().uuid().optional(),
    correction_reason: z.string().trim().min(5).max(1000).optional(),
    source: z
      .enum(["manual", "submission_deadline", "opening_attendance"])
      .default("manual"),
    incident_key: incidentKey.optional(),
  })
  .strict();
export type MarkInput = z.infer<typeof markSchema>;
export type Mark = MarkInput & {
  edition_slug: string;
  actor: string;
  created_at: string;
  voided_at?: string;
  voided_by?: string;
  void_reason?: string;
  automatic_key?: string;
  incident_key?: string;
};
export type Settings = {
  edition_slug: string;
  revision: number;
  locked: boolean;
  config: ConductConfig | null;
};
export const initialConfig: ConductConfig = {
  weight: 0,
  rounds: [
    { id: "opening", label: "Opening" },
    { id: "midpoint", label: "Mid-event" },
    { id: "closing", label: "Closing" },
  ],
  items: [
    ...CATEGORIES.map((category, index) => ({
      id: `detailed-${index + 1}`,
      label: category,
      category,
      profile: "detailed" as const,
      mode: "award" as const,
      max: APPROVED_MAXIMUMS.detailed[index],
      trigger: "manual" as const,
    })),
    ...SIMPLE_CATEGORIES.map((category, index) => {
      const isBehaviour = category === "Behaviour and respect";
      return {
        id: `simple-${index + 1}`,
        label: isBehaviour ? "Behaviour" : category,
        category,
        profile: "simple" as const,
        mode: isBehaviour ? ("deduct" as const) : ("award" as const),
        max: APPROVED_MAXIMUMS.simple[index],
        trigger: "manual" as const,
        ...(isBehaviour ? { incident_deduction: 2 as const } : {}),
      };
    }),
    ...INDIVIDUAL_CRITERIA.map(([label, category], index) => ({
      id: `individual-${index + 1}`,
      label,
      category,
      profile: "individual" as const,
      mode: "award" as const,
      max: APPROVED_MAXIMUMS.individual[index],
      trigger: "manual" as const,
    })),
    {
      id: "bonus-team-colour",
      label: "Matching team colour/T-shirt",
      category: "Dress and ID",
      profile: "detailed",
      mode: "bonus",
      max: 2,
      trigger: "manual",
    },
    {
      id: "bonus-helping-others",
      label: "Helping others without being asked",
      category: "Teamwork",
      profile: "detailed",
      mode: "bonus",
      max: 3,
      trigger: "manual",
    },
  ],
  reasons: [{ id: "other", label: "Other (describe what happened)" }],
};
export function expectedRounds(
  config: ConductConfig,
  item: ConductConfig["items"][number],
) {
  return item.rounds_expected || [config.rounds[0].id];
}
export function calculate(
  config: ConductConfig,
  marks: Mark[],
  profile: ConductConfig["items"][number]["profile"],
) {
  const items = config.items.filter((i) => i.profile === profile);
  const active = marks.filter((m) => !m.voided_at);
  const categories: Record<string, number> = {};
  let base = 0,
    bonus = 0,
    missing = 0;
  for (const item of items) {
    const records = expectedRounds(config, item).map((round) =>
      active.filter((m) => m.item_id === item.id && m.round_id === round),
    );
    if (item.mode !== "bonus")
      missing += records.filter((r) => !r.length).length;
    const value =
      records.reduce(
        (n, roundMarks) =>
          n +
          (roundMarks.length
            ? item.mode === "deduct"
              ? Math.max(
                  0,
                  item.max -
                    roundMarks.reduce((sum, mark) => sum + mark.points, 0),
                )
              : roundMarks[0].points
            : 0),
        0,
      ) / records.length;
    if (item.mode === "bonus") bonus += value;
    else base += value;
    categories[item.category] = (categories[item.category] || 0) + value;
  }
  bonus = Math.min(5, bonus);
  const maximum =
    profile === "simple" ? 60 : profile === "individual" ? 20 : 100;
  const assessed = active.some((m) => items.some((i) => i.id === m.item_id));
  return {
    base,
    bonus,
    total: assessed ? Math.min(maximum, Math.max(0, base)) + bonus : null,
    maximum,
    missing,
    complete: assessed && missing === 0,
    categories,
  };
}
export function combined(
  technical: number,
  conduct: number,
  maximum: number,
  weight: number,
) {
  if (
    ![technical, conduct, maximum, weight].every(Number.isFinite) ||
    technical < 0 ||
    technical > 100 ||
    conduct < 0 ||
    maximum <= 0 ||
    weight < 0 ||
    weight > 1
  )
    throw Error("Invalid preview inputs");
  return (
    technical * (1 - weight) + Math.min(100, (conduct / maximum) * 100) * weight
  );
}
export class ConductService {
  private client: SupabaseClient | null;
  private store: any;
  readonly scoringEnabled: boolean;
  constructor(
    client: SupabaseClient | null,
    store: any,
    scoringEnabled = true,
  ) {
    this.scoringEnabled = scoringEnabled;
    this.client = client;
    this.store = store;
  }
  private memory(edition: string) {
    this.store.conduct ??= {};
    return (this.store.conduct[edition] ??= {
      settings: {
        edition_slug: edition,
        revision: 0,
        locked: false,
        config: null,
      },
      marks: [],
      audit: [],
    });
  }
  async state(
    edition: string,
  ): Promise<{ settings: Settings; marks: Mark[]; audit: any[] }> {
    if (!this.client) return structuredClone(this.memory(edition));
    const [settings, marks, audit] = await Promise.all([
      this.client
        .from("conduct_settings")
        .select("*")
        .eq("edition_slug", edition)
        .maybeSingle(),
      this.client
        .from("conduct_marks")
        .select("*")
        .eq("edition_slug", edition)
        .order("created_at"),
      this.client
        .from("conduct_audit")
        .select("*")
        .eq("edition_slug", edition)
        .order("created_at", { ascending: false }),
    ]);
    for (const result of [settings, marks, audit])
      if (result.error) throw Error("Could not load internal conduct records");
    return {
      settings: settings.data
        ? {
            ...settings.data,
            config: settings.data.config?.items ? settings.data.config : null,
          }
        : { edition_slug: edition, revision: 0, locked: false, config: null },
      marks: marks.data || [],
      audit: audit.data || [],
    };
  }
  async write(
    edition: string,
    actor: string,
    action: "configure" | "lock" | "mark" | "unlock",
    payload: unknown,
    revision: number,
    subjects: { teams: any[]; participants: any[] },
  ) {
    if (this.client)
      return this.performWrite(
        edition,
        actor,
        action,
        payload,
        revision,
        subjects,
      );
    this.store.conductLocks ??= {};
    const prior = this.store.conductLocks[edition] || Promise.resolve();
    let release!: () => void;
    this.store.conductLocks[edition] = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prior;
    try {
      return await this.performWrite(
        edition,
        actor,
        action,
        payload,
        revision,
        subjects,
      );
    } finally {
      release();
    }
  }
  private async performWrite(
    edition: string,
    actor: string,
    action: "configure" | "lock" | "mark" | "unlock",
    payload: unknown,
    revision: number,
    subjects: { teams: any[]; participants: any[] },
  ) {
    const current = await this.state(edition);
    const { settings } = current;
    let body: any = payload;
    if (action === "configure") {
      if (settings.locked) throw Error("Rubric is locked");
      body = configSchema.parse(payload);
      if (
        current.marks.length &&
        settings.config &&
        ["items", "rounds", "reasons"].some(
          (key) =>
            JSON.stringify(body[key]) !==
            JSON.stringify((settings.config as any)[key]),
        )
      )
        throw Error(
          "Recorded marks freeze criteria, rounds and reason codes; a new rubric version is required",
        );
    }
    if (action === "unlock") {
      body = z
        .object({ reason: z.string().trim().min(10).max(2000) })
        .strict()
        .parse(payload);
      if (!settings.locked) throw Error("Rubric is already unlocked");
    }
    if (action === "lock") {
      if (!settings.config) throw Error("Configure rubric first");
      configSchema.parse(settings.config);
      body = {};
    }
    if (action === "mark") {
      if (!this.scoringEnabled)
        throw Error(
          "Conduct scoring is disabled pending release and rubric approval",
        );
      body = markSchema.parse(payload);
      const existing = current.marks.find((m) => m.id === body.id);
      if (existing) {
        if (
          existing.actor !== actor ||
          Object.entries(body).some(
            ([k, v]) =>
              (existing as any)[k] !== v &&
              !(v === null && (existing as any)[k] === undefined),
          )
        )
          throw Error("Submission identifier conflict");
        return existing;
      }
      if (!settings.locked || !settings.config)
        throw Error("Lock rubric before recording marks");
      const item = settings.config.items.find((i) => i.id === body.item_id);
      if (
        !item ||
        !expectedRounds(settings.config, item).includes(body.round_id)
      )
        throw Error("Invalid item or round");
      if (body.points > item.max) throw Error("Points outside rubric");
      const isIncident = item.incident_deduction === 2;
      if (isIncident && (body.points !== 2 || !body.incident_key))
        throw Error(
          "Each behaviour incident requires a unique reference and a two-point deduction",
        );
      if (!isIncident && body.incident_key)
        throw Error(
          "Incident references are only allowed for simple behaviour deductions",
        );
      if ((item.profile === "individual") !== Boolean(body.participant_id))
        throw Error("Wrong evaluation subject");
      if (
        !subjects.teams.some(
          (t) => t.id === body.team_id && t.edition_slug === edition,
        )
      )
        throw Error("Team not in event");
      if (
        body.participant_id &&
        !subjects.participants.some(
          (p) => p.id === body.participant_id && p.team_id === body.team_id,
        )
      )
        throw Error("Participant not in team");
      if (
        item.mode === "deduct" &&
        (!body.reason_code ||
          !settings.config.reasons.some((r) => r.id === body.reason_code) ||
          body.note.length < 5)
      )
        throw Error("Deduction requires a reason code and observation");
      if (
        body.reason_code &&
        !settings.config.reasons.some((r) => r.id === body.reason_code)
      )
        throw Error("Invalid reason code");
      if (body.replaces) {
        const old = current.marks.find((m) => m.id === body.replaces);
        if (
          !old ||
          old.voided_at ||
          old.team_id !== body.team_id ||
          (old.participant_id || null) !== (body.participant_id || null) ||
          old.item_id !== body.item_id ||
          old.round_id !== body.round_id ||
          (old.incident_key || null) !== (body.incident_key || null) ||
          !body.correction_reason
        )
          throw Error(
            "Correction must replace an active mark for the same subject, item and round with a reason",
          );
      }
      if (body.source !== "manual") {
        if (item.trigger !== body.source) throw Error("Wrong automatic source");
        body.automatic_key = `${body.team_id}:${body.item_id}:${body.round_id}`;
        const prior = current.marks.find(
          (m) => m.automatic_key === body.automatic_key,
        );
        if (prior) return prior;
      }
      if (
        current.marks.some(
          (m) =>
            !m.voided_at &&
            m.id !== body.replaces &&
            m.team_id === body.team_id &&
            (m.participant_id || null) === (body.participant_id || null) &&
            m.item_id === body.item_id &&
            m.round_id === body.round_id &&
            (m.incident_key || null) === (body.incident_key || null),
        )
      )
        throw Error("Mark already exists; use internal correction");
    }
    if (settings.revision !== revision)
      throw Error("Rubric changed; reload before saving");
    if (this.client && action === "unlock") {
      const result = await this.client.rpc("unlock_conduct", {
        p_edition: edition,
        p_actor: actor,
        p_reason: body.reason,
        p_revision: revision,
      });
      if (result.error) throw Error(result.error.message);
      return result.data;
    }
    if (this.client) {
      const result = await this.client.rpc("write_conduct", {
        p_edition: edition,
        p_actor: actor,
        p_action: action,
        p_payload: body,
        p_revision: revision,
      });
      if (result.error) throw Error(result.error.message);
      return result.data;
    }
    const memory = this.memory(edition);
    if (action === "configure") memory.settings.config = structuredClone(body);
    if (action === "lock") memory.settings.locked = true;
    if (action === "unlock") {
      body = {
        ...body,
        previousRevision: settings.revision,
        previousConfig: structuredClone(settings.config),
      };
      memory.settings.locked = false;
    }
    if (action !== "mark") memory.settings.revision++;
    else {
      const now = new Date().toISOString();
      if (body.replaces)
        Object.assign(
          memory.marks.find((m: Mark) => m.id === body.replaces),
          {
            voided_at: now,
            voided_by: actor,
            void_reason: body.correction_reason,
          },
        );
      body = { ...body, actor, edition_slug: edition, created_at: now };
      memory.marks.push(body);
    }
    memory.audit.push({
      id: crypto.randomUUID(),
      actor,
      action,
      details: structuredClone(body),
      created_at: new Date().toISOString(),
    });
    return structuredClone(body);
  }
}
