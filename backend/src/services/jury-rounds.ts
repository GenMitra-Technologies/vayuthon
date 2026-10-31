import type { SupabaseClient } from "@supabase/supabase-js";

export type RoundKind = "floor" | "final" | "legacy";
export interface JuryRound {
  id: string;
  edition_slug: string;
  kind: RoundKind;
  status: "pending" | "open" | "closed";
  min_reviews: number;
  revision: number;
  judge_ids: string[];
  allow_generalists: boolean;
}
export class JuryRounds {
  private client: SupabaseClient | null;
  private store: any;
  constructor(client: SupabaseClient | null, store: any) {
    this.client = client;
    this.store = store;
  }
  async state(edition: string) {
    if (this.client) {
      const results = await Promise.all([
        this.client.from("jury_rounds").select("*").eq("edition_slug", edition),
        this.client
          .from("jury_finalists")
          .select("team_id")
          .eq("edition_slug", edition),
        this.client
          .from("jury_round_events")
          .select("*")
          .eq("edition_slug", edition)
          .order("created_at", { ascending: false })
          .limit(30),
        this.client
          .from("podium_locks")
          .select("*")
          .eq("edition_slug", edition)
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
      for (const result of results)
        if (result.error)
          throw new Error(
            `Could not load jury workflow: ${result.error.message}`,
          );
      return {
        rounds: results[0].data as JuryRound[],
        finalistIds: (results[1].data || []).map((x) => x.team_id as string),
        events: results[2].data || [],
        podiumLock: results[3].data?.[0] || null,
      };
    }
    this.store.juryRounds ||= [];
    this.store.juryFinalists ||= [];
    this.store.juryRoundEvents ||= [];
    for (const kind of ["legacy", "floor", "final"] as RoundKind[])
      if (
        !this.store.juryRounds.some(
          (r: JuryRound) => r.edition_slug === edition && r.kind === kind,
        )
      )
        this.store.juryRounds.push({
          id: crypto.randomUUID(),
          edition_slug: edition,
          kind,
          status: kind === "legacy" ? "closed" : "pending",
          min_reviews: 2,
          revision: 0,
          judge_ids: [],
          allow_generalists: false,
        });
    return {
      rounds: this.store.juryRounds.filter(
        (r: JuryRound) => r.edition_slug === edition,
      ) as JuryRound[],
      finalistIds: this.store.juryFinalists
        .filter((r: any) => r.edition_slug === edition)
        .map((r: any) => r.team_id) as string[],
      events: this.store.juryRoundEvents
        .filter((r: any) => r.edition_slug === edition)
        .slice(-30)
        .reverse(),
      podiumLock:
        [...this.store.podiumLocks]
          .reverse()
          .find((r: any) => r.edition_slug === edition) || null,
    };
  }
  async context(edition: string, phase: string) {
    const state = await this.state(edition);
    const kind = ["FINAL_JURY", "RESULTS_PUBLISHED", "ARCHIVED"].includes(phase)
      ? "final"
      : "floor";
    return { ...state, round: state.rounds.find((r) => r.kind === kind)! };
  }
  async action(edition: string, actor: string, action: string, payload: any) {
    if (this.client) {
      const { data, error } = await this.client.rpc("jury_round_action", {
        p_edition: edition,
        p_actor: actor,
        p_action: action,
        p_payload: payload,
      });
      if (error) throw new Error(error.message);
      return data;
    }
    const state = await this.state(edition);
    const floor = state.rounds.find((r) => r.kind === "floor")!;
    const final = state.rounds.find((r) => r.kind === "final")!;
    const round = state.rounds.find((r) => r.kind === payload.kind);
    if (!payload.reason || payload.reason.trim().length < 5)
      throw new Error("Record a reason of at least five characters.");
    if (state.podiumLock?.is_published && action === "lock")
      throw new Error(
        "Official results are already published. Locked results cannot be altered.",
      );
    if (
      state.podiumLock &&
      action === "lock" &&
      JSON.stringify(state.podiumLock.prize_mappings) ===
        JSON.stringify(payload.winners)
    )
      return { success: true, podiumLock: state.podiumLock };
    if (state.podiumLock && action !== "publish")
      throw new Error("Podium is locked; rounds and decisions cannot change.");
    const teams = this.store.teams.filter(
      (t: any) =>
        t.edition_slug === edition &&
        ["confirmed", "checked_in"].includes(t.status),
    );
    if (action === "open") {
      if (!round || round.status !== "pending")
        throw new Error("Use reopen for a closed round.");
      if (state.rounds.some((r) => r.status === "open"))
        throw new Error("Close the current round first.");
      if (payload.kind === "final") {
        if (floor.status !== "closed" || state.finalistIds.length < 3)
          throw new Error(
            "Close floor evaluation and confirm at least three finalists first.",
          );
        const ids: string[] = payload.judgeIds || [];
        if (
          new Set(ids).size !== ids.length ||
          ids.length < (payload.minReviews || 2) ||
          ids.some(
            (id) =>
              !this.store.profiles.some(
                (p: any) => p.id === id && p.role === "judge",
              ),
          )
        )
          throw new Error(
            "Choose a shared final panel with enough distinct judges.",
          );
        round.judge_ids = ids;
        round.allow_generalists = Boolean(payload.allowGeneralists);
      }
      round.min_reviews = payload.minReviews || 2;
      round.status = "open";
      this.store.config.status =
        payload.kind === "final" ? "FINAL_JURY" : "FLOOR_EVALUATION";
    } else if (action === "close" || action === "reopen") {
      if (
        !round ||
        round.kind === "legacy" ||
        round.status !== (action === "close" ? "open" : "closed")
      )
        throw new Error("Round is not available for this action.");
      if (action === "reopen") {
        if (round.kind === "floor" && final.status !== "pending")
          throw new Error(
            "Floor round cannot reopen after final judging starts.",
          );
        if (
          this.store.juryDeliberations.some(
            (d: any) => d.edition_slug === edition && d.round_id === final.id,
          )
        )
          throw new Error(
            "Deliberation has started; do not change scored results.",
          );
        if (round.kind === "floor")
          this.store.juryFinalists = this.store.juryFinalists.filter(
            (r: any) => r.edition_slug !== edition,
          );
        this.store.config.status =
          round.kind === "final" ? "FINAL_JURY" : "FLOOR_EVALUATION";
      }
      round.status = action === "close" ? "closed" : "open";
    } else if (action === "finalists") {
      if (floor.status !== "closed" || final.status !== "pending")
        throw new Error(
          "Select finalists after floor closes and before final judging starts.",
        );
      const ids: string[] = payload.teamIds || [];
      if (
        ids.length < 3 ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !teams.some((t: any) => t.id === id))
      )
        throw new Error("Select at least three distinct eligible finalists.");
      if (
        ids.some(
          (id) =>
            this.store.evaluations.filter(
              (e: any) =>
                e.team_id === id &&
                e.round_id === floor.id &&
                e.status === "submitted",
            ).length < floor.min_reviews,
        )
      )
        throw new Error(
          "Each finalist needs the required submitted floor reviews.",
        );
      this.store.juryFinalists = [
        ...this.store.juryFinalists.filter(
          (r: any) => r.edition_slug !== edition,
        ),
        ...ids.map((id) => ({ edition_slug: edition, team_id: id })),
      ];
    } else if (action === "deliberation") {
      if (final.status !== "closed")
        throw new Error("Close final judging before deliberation.");
      const ids: string[] = payload.teamIds || [];
      if (
        ids.length < 2 ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !state.finalistIds.includes(id))
      )
        throw new Error("Choose distinct finalists for deliberation.");
      if (
        this.store.juryDeliberations.some(
          (d: any) => d.edition_slug === edition && d.round_id === final.id,
        )
      )
        throw new Error("A final deliberation already exists.");
      this.store.juryDeliberations.push({
        id: crypto.randomUUID(),
        edition_slug: edition,
        round_id: final.id,
        title: payload.title || "Final Jury Deliberation",
        top_squad_ids: ids,
        status: "active",
        created_at: new Date().toISOString(),
      });
    } else if (action === "lock") {
      if (payload.expectedRoundRevision !== final.revision)
        throw new Error(
          "Final round changed while preparing results. Refresh and confirm again.",
        );
      if (final.status !== "closed")
        throw new Error("Close final judging before confirming winners.");
      const shared = final.judge_ids.filter((judgeId) =>
        state.finalistIds.every((teamId) =>
          this.store.evaluations.some(
            (e: any) =>
              e.round_id === final.id &&
              e.team_id === teamId &&
              e.judge_id === judgeId &&
              e.status === "submitted",
          ),
        ),
      );
      if (
        shared.length !== final.judge_ids.length ||
        shared.length < final.min_reviews
      )
        throw new Error(
          "Every selected final-panel judge must review every finalist.",
        );
      const winners = payload.winners || [];
      if (
        winners.length !== 3 ||
        new Set(winners.map((w: any) => w.teamId)).size !== 3 ||
        new Set(winners.map((w: any) => w.rank)).size !== 3 ||
        winners.some((w: any) => ![1, 2, 3].includes(w.rank)) ||
        new Set(winners.map((w: any) => w.prizeId)).size !== 3
      )
        throw new Error(
          "Choose three distinct teams, ranks 1–3, and three distinct prizes.",
        );
      if (
        winners.some(
          (w: any) =>
            !state.finalistIds.includes(w.teamId) ||
            !this.store.prizes.some(
              (p: any) => p.id === w.prizeId && p.edition_slug === edition,
            ),
        )
      )
        throw new Error(
          "Winners must be finalists and prizes must belong to this event.",
        );
      const session = payload.deliberationId
        ? this.store.juryDeliberations.find(
            (d: any) =>
              d.id === payload.deliberationId &&
              d.edition_slug === edition &&
              d.round_id === final.id &&
              ["active", "head_to_head"].includes(d.status),
          )
        : null;
      if (payload.deliberationId && !session)
        throw new Error("Active final deliberation not found.");
      const lock = {
        id: crypto.randomUUID(),
        edition_slug: edition,
        round_id: final.id,
        decision_reason: payload.reason,
        ranking_data: payload.ranking,
        prize_mappings: winners,
        calibration_diagnostics: payload.calibration,
        scoring_method: "final_round_raw_mean",
        is_published: false,
        created_at: new Date().toISOString(),
      };
      this.store.podiumLocks.push(lock);
      if (session)
        Object.assign(session, {
          status: "certified",
          certified_podium: winners,
          certified_by: actor,
          certified_at: new Date().toISOString(),
        });
    } else if (action === "publish") {
      if (!state.podiumLock)
        throw new Error("Confirm and lock the winners before publishing.");
      Object.assign(state.podiumLock, {
        is_published: true,
        published_at: new Date().toISOString(),
        published_by: actor,
      });
      this.store.config.status = "RESULTS_PUBLISHED";
    } else throw new Error("Unknown jury action.");
    if (round && ["open", "close", "reopen"].includes(action))
      round.revision = (round.revision || 0) + 1;
    this.store.config.current_phase = this.store.config.status;
    this.store.juryRoundEvents.push({
      id: crypto.randomUUID(),
      edition_slug: edition,
      actor,
      action,
      reason: payload.reason,
      details: payload,
      created_at: new Date().toISOString(),
    });
    return {
      success: true,
      podiumLock: (await this.state(edition)).podiumLock,
      session:
        [...this.store.juryDeliberations]
          .reverse()
          .find((d: any) => d.edition_slug === edition) || null,
    };
  }
}
