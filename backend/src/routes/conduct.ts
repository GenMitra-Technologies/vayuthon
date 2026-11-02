import { Hono } from "hono";
import { z } from "zod";
import { DatabaseService } from "../services/supabase.ts";
import {
  calculate,
  combined,
  initialConfig,
  markSchema,
  CATEGORIES,
  expectedRounds,
} from "../services/conduct.ts";
import type { ConductConfig, Mark } from "../services/conduct.ts";
export const conductRouter = new Hono<{ Bindings: Record<string, string> }>();
conductRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  c.header("X-Content-Type-Options", "nosniff");
  await next();
});
// Capability is assigned outside the application to verified admin account IDs.
// The shared break-glass admin credential (system_admin) can never unlock.
export function canUnlockConduct(
  user: { id: string; role: string },
  env: Record<string, string>,
) {
  const id = z.string().uuid().safeParse(user.id);
  return (
    user.role === "admin" &&
    id.success &&
    (env.CONDUCT_SUPER_ADMIN_IDS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .includes(user.id.toLowerCase())
  );
}
function suggestions(config: ConductConfig, subjects: any) {
  return config.items
    .filter(
      (i) =>
        i.trigger !== "manual" &&
        i.triggerAt &&
        Date.parse(i.triggerAt) <= Date.now(),
    )
    .flatMap((item) =>
      subjects.teams
        .map((team: any) => {
          const deadline = Date.parse(item.triggerAt!);
          const onTime =
            item.trigger === "submission_deadline"
              ? subjects.submissions.some(
                  (s: any) =>
                    s.team_id === team.id &&
                    s.submitted_at &&
                    Date.parse(s.submitted_at) <= deadline,
                )
              : subjects.participants.some(
                  (p: any) =>
                    p.team_id === team.id &&
                    p.checked_in_at &&
                    Date.parse(p.checked_in_at) <= deadline,
                );
          if (item.incident_deduction === 2 && onTime) return null;
          const round_id = expectedRounds(config, item)[0];
          return {
            team_id: team.id,
            teamName: team.team_name,
            item_id: item.id,
            round_id,
            points: item.incident_deduction === 2 ? 2 : onTime ? 0 : item.max,
            ...(item.incident_deduction === 2
              ? { incident_key: `automatic-${team.id}-${item.id}-${round_id}` }
              : {}),
            source: item.trigger,
            note:
              item.trigger === "opening_attendance"
                ? "Check-in timestamp suggests attendance; organiser verification required."
                : onTime
                  ? "Submission timestamp met the configured deadline."
                  : "No submission timestamp before the configured deadline.",
            key: `${team.id}:${item.id}:${round_id}`,
          };
        })
        .filter(Boolean),
    );
}
async function context(c: any) {
  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || "2026";
  return { db, edition, service: db.conduct() };
}
conductRouter.get("/", async (c) => {
  const { db, edition, service } = await context(c);
  const state = await service.state(edition);
  const subjects = await db.getConductSubjects(edition);
  const config = state.settings.config;
  const standings = subjects.teams.map((team) => ({
    teamId: team.id,
    teamName: team.team_name,
    detailed: config
      ? calculate(
          config,
          state.marks.filter((m) => m.team_id === team.id && !m.participant_id),
          "detailed",
        )
      : null,
    simple: config
      ? calculate(
          config,
          state.marks.filter((m) => m.team_id === team.id && !m.participant_id),
          "simple",
        )
      : null,
  }));
  const individuals = subjects.participants.map((p) => ({
    id: p.id,
    name: p.name,
    teamId: p.team_id,
    score: config
      ? calculate(
          config,
          state.marks.filter((m) => m.participant_id === p.id),
          "individual",
        )
      : null,
  }));
  return c.json({
    success: true,
    ...state,
    actorId: c.get("user").id,
    canUnlockRubric: canUnlockConduct(c.get("user"), c.env),
    scoringEnabled: service.scoringEnabled,
    edition,
    initialConfig,
    categories: CATEGORIES,
    uiCopy: {
      rubric:
        "Configure exact allocations before locking: detailed 100, simple 60, individual 20; detailed bonus up to 5. Both team profiles must cover all seven categories.",
      recognition:
        "Maximum 20 points. Recognition only; excluded from team technical ranking.",
      preview:
        "Technical × (1 − conduct weight) + normalised conduct × conduct weight. Detailed bonus is capped at 100 after normalisation. No ranking, podium or judging records are changed.",
      spirit:
        "Spirit recommendations use teamwork, behaviour and respect, and fair play. Organiser review is required; no award is automatically issued.",
    },
    teams: subjects.teams,
    participants: subjects.participants.map((p) => ({
      id: p.id,
      name: p.name,
      team_id: p.team_id,
    })),
    standings,
    individuals,
    recommendations: config
      ? {
          team: standings
            .filter((s) => s.detailed?.complete)
            .sort((a, b) => (b.detailed?.total || 0) - (a.detailed?.total || 0))
            .slice(0, 3),
          spirit: standings
            .filter((s) => s.detailed?.complete)
            .map((s) => ({
              ...s,
              spiritScore: [
                "Teamwork",
                "Behaviour and respect",
                "Fair play",
              ].reduce((n, k) => n + (s.detailed?.categories[k] || 0), 0),
            }))
            .sort((a, b) => b.spiritScore - a.spiritScore)
            .slice(0, 3),
          individual: individuals
            .filter((p) => p.score?.complete)
            .sort((a, b) => (b.score?.total || 0) - (a.score?.total || 0))
            .slice(0, 3),
        }
      : null,
    suggestions: config
      ? suggestions(config, subjects).filter(
          (s: any) => !state.marks.some((m) => m.automatic_key === s.key),
        )
      : [],
  });
});
const writeSchema = z
  .object({
    action: z.enum(["configure", "lock", "mark"]),
    revision: z.number().int().nonnegative(),
    payload: z.unknown(),
  })
  .strict();
conductRouter.post("/", async (c) => {
  const parsed = writeSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json({ success: false, error: "Invalid conduct request" }, 400);
  try {
    const { db, edition, service } = await context(c);
    const subjects = await db.getConductSubjects(edition);
    const { action, payload, revision } = parsed.data;
    if (action === "mark") {
      const mark = markSchema.parse(payload);
      if (mark.source !== "manual" && !mark.replaces) {
        const { settings } = await service.state(edition);
        const expected = settings.config
          ? suggestions(settings.config, subjects).find(
              (s: any) =>
                s.team_id === mark.team_id &&
                s.item_id === mark.item_id &&
                s.round_id === mark.round_id,
            )
          : null;
        if (
          !expected ||
          expected.points !== mark.points ||
          expected.source !== mark.source
        )
          throw Error("Automatic suggestion changed; reload and review");
      }
    }
    const result = await service.write(
      edition,
      c.get("user").id,
      action,
      payload,
      revision,
      subjects,
    );
    return c.json({ success: true, result });
  } catch (error) {
    return c.json(
      {
        success: false,
        error:
          error instanceof z.ZodError
            ? error.issues.map((i) => i.message).join("; ")
            : error instanceof Error
              ? error.message
              : "Could not save conduct record",
      },
      400,
    );
  }
});
conductRouter.post("/unlock", async (c) => {
  if (!canUnlockConduct(c.get("user"), c.env))
    return c.json(
      {
        success: false,
        error: "Unlock requires an explicitly authorised super-admin session",
      },
      403,
    );
  const parsed = z
    .object({
      revision: z.number().int().nonnegative(),
      reason: z.string().trim().min(10).max(2000),
    })
    .strict()
    .safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json(
      {
        success: false,
        error:
          "Provide a correction reason of 10–2000 characters and the current revision",
      },
      400,
    );
  try {
    const { db, edition, service } = await context(c);
    await service.write(
      edition,
      c.get("user").id,
      "unlock",
      { reason: parsed.data.reason },
      parsed.data.revision,
      await db.getConductSubjects(edition),
    );
    return c.json({ success: true });
  } catch (error) {
    return c.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Could not unlock rubric",
      },
      409,
    );
  }
});
conductRouter.post("/automatic", async (c) => {
  try {
    const { db, edition, service } = await context(c);
    const state = await service.state(edition);
    if (!service.scoringEnabled)
      return c.json(
        {
          success: false,
          error:
            "Conduct scoring is disabled pending release and rubric approval",
        },
        403,
      );
    if (!state.settings.locked || !state.settings.config)
      return c.json({ success: false, error: "Lock rubric first" }, 400);
    const config = state.settings.config,
      subjects = await db.getConductSubjects(edition);
    const rows = suggestions(config, subjects).filter(
      (s: any) => s.source === "submission_deadline",
    );
    for (const row of rows)
      await service.write(
        edition,
        c.get("user").id,
        "mark",
        {
          id: crypto.randomUUID(),
          team_id: row.team_id,
          item_id: row.item_id,
          round_id: row.round_id,
          points: row.points,
          ...(row.incident_key ? { incident_key: row.incident_key } : {}),
          source: row.source,
          reason_code: config.items.find((i) => i.id === row.item_id)!
            .automaticReasonCode!,
          note: row.note,
        },
        state.settings.revision,
        subjects,
      );
    return c.json({ success: true, processed: rows.length });
  } catch (error) {
    return c.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Automatic scoring failed",
      },
      400,
    );
  }
});
conductRouter.get("/preview", async (c) => {
  const { db, edition, service } = await context(c);
  const state = await service.state(edition);
  if (!state.settings.config) return c.json({ success: true, rows: [] });
  const config = state.settings.config;
  const technical = await db.getGlobalLeaderboard(edition, "final");
  const profile = c.req.query("profile") === "simple" ? "simple" : "detailed";
  const rows = technical.leaderboard.map((row: any) => {
    const score = calculate(
      config,
      state.marks.filter((m) => m.team_id === row.teamId && !m.participant_id),
      profile,
    );
    return {
      teamId: row.teamId,
      teamName: row.teamName,
      technical: row.finalJuryScore,
      conduct: score.total,
      complete: score.complete,
      preview:
        score.complete && score.total !== null
          ? combined(
              row.finalJuryScore,
              score.total,
              score.maximum,
              config.weight,
            )
          : null,
    };
  });
  return c.json({ success: true, weight: config.weight, profile, rows });
});
conductRouter.get("/export", async (c) => {
  const { db, edition, service } = await context(c);
  const { settings, marks } = await service.state(edition);
  const { teams, participants } = await db.getConductSubjects(edition);
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s\uFEFF]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text))
      text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const lines = [
    [
      "Team",
      "Participant",
      "Item",
      "Round",
      "Points",
      "Reason code",
      "Observation",
      "Recorded by",
      "Recorded at",
      "Voided at",
      "Correction reason",
    ],
    ...marks.map((m) => [
      teams.find((t) => t.id === m.team_id)?.team_name,
      participants.find((p) => p.id === m.participant_id)?.name,
      settings.config?.items.find((i) => i.id === m.item_id)?.label,
      m.round_id,
      m.points,
      m.reason_code,
      m.note,
      m.actor,
      m.created_at,
      m.voided_at,
      m.void_reason || m.correction_reason,
    ]),
  ];
  return new Response(
    lines.map((row) => row.map(cell).join(",")).join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="confidential-conduct.csv"',
        "Cache-Control": "private, no-store",
      },
    },
  );
});
