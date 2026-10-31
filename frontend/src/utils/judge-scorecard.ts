export interface JudgeEvaluation {
  id?: string;
  status?: "draft" | "submitted";
  score_innovation?: number | null;
  score_feasibility?: number | null;
  score_presentation?: number | null;
  score_impact?: number | null;
  private_feedback?: string | null;
  feedback_strengths?: string | null;
  feedback_improvements?: string | null;
  feedback_next_steps?: string | null;
  total_score?: number | null;
}
export const judgeCriteria = [
  {
    key: "scoreInnovation",
    savedKey: "score_innovation",
    label: "Innovation",
    description: "Originality of the idea and approach.",
  },
  {
    key: "scoreFeasibility",
    savedKey: "score_feasibility",
    label: "Technical execution",
    description: "Quality and depth of the implementation.",
  },
  {
    key: "scorePresentation",
    savedKey: "score_presentation",
    label: "Working demonstration",
    description: "How well the demonstrated solution works.",
  },
  {
    key: "scoreImpact",
    savedKey: "score_impact",
    label: "Real-world impact",
    description: "Usefulness and potential benefit.",
  },
] as const;
export type JudgeScoreKey = (typeof judgeCriteria)[number]["key"];
export type JudgeDraft = Record<JudgeScoreKey, string> & {
  feedbackStrengths: string;
  feedbackImprovements: string;
  feedbackNextSteps: string;
  privateFeedback: string;
  correctionReason: string;
};
export type JudgeDrafts = Record<string, JudgeDraft>;
export interface JudgeSaveInput {
  roundId: string;
  teamId: string;
  status: "draft" | "submitted";
  scoreInnovation?: number;
  scoreFeasibility?: number;
  scorePresentation?: number;
  scoreImpact?: number;
  feedbackStrengths?: string;
  feedbackImprovements?: string;
  feedbackNextSteps?: string;
  privateFeedback?: string;
  correctionReason?: string;
}
export type JudgeSaveResult =
  | { success: true; evaluation: JudgeEvaluation }
  | { success: false; error: string };
export function createJudgeDraft(
  evaluation?: JudgeEvaluation | null,
): JudgeDraft {
  return {
    scoreInnovation:
      evaluation?.score_innovation == null
        ? ""
        : String(Number(evaluation.score_innovation)),
    scoreFeasibility:
      evaluation?.score_feasibility == null
        ? ""
        : String(Number(evaluation.score_feasibility)),
    scorePresentation:
      evaluation?.score_presentation == null
        ? ""
        : String(Number(evaluation.score_presentation)),
    scoreImpact:
      evaluation?.score_impact == null
        ? ""
        : String(Number(evaluation.score_impact)),
    feedbackStrengths: evaluation?.feedback_strengths || "",
    feedbackImprovements: evaluation?.feedback_improvements || "",
    feedbackNextSteps: evaluation?.feedback_next_steps || "",
    privateFeedback: evaluation?.private_feedback || "",
    correctionReason: "",
  };
}
export function limitJudgeScoreEntry(value: string): string {
  if (!value.trim()) return "";
  const score = Number(value);
  if (!Number.isFinite(score)) return value;
  return String(Math.min(25, Math.max(0, score)));
}
export function judgeDraftKey(team: { id: string; roundId: string }) {
  return `${team.roundId}:${team.id}`;
}
export function judgeDraftFingerprint(draft: JudgeDraft): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(draft)
        .filter(([key]) => key !== "correctionReason")
        .map(([key, value]) => [
          key,
          judgeCriteria.some((c) => c.key === key) && value.trim() !== ""
            ? Number(value)
            : value.trim(),
        ]),
    ),
  );
}
export function judgeDraftErrors(
  draft: JudgeDraft,
  status: "draft" | "submitted",
  correcting: boolean,
): Partial<Record<keyof JudgeDraft, string>> {
  const errors: Partial<Record<keyof JudgeDraft, string>> = {};
  for (const criterion of judgeCriteria) {
    const value = draft[criterion.key].trim();
    const number = Number(value);
    if (!value) {
      if (status === "submitted")
        errors[criterion.key] = "Enter a score from 0 to 25.";
    } else if (
      !Number.isFinite(number) ||
      number < 0 ||
      number > 25 ||
      Math.abs(number * 100 - Math.round(number * 100)) > 0.000001
    )
      errors[criterion.key] = "Use 0–25, with up to two decimal places.";
  }
  for (const key of [
    "feedbackStrengths",
    "feedbackImprovements",
    "feedbackNextSteps",
  ] as const) {
    if (status === "submitted" && draft[key].trim().length < 5)
      errors[key] = "Write at least 5 characters in your own words.";
    if (draft[key].length > 2000)
      errors[key] = "Keep this within 2000 characters.";
  }
  if (draft.privateFeedback.length > 2000)
    errors.privateFeedback = "Keep private notes within 2000 characters.";
  if (correcting && draft.correctionReason.trim().length < 5)
    errors.correctionReason =
      "Explain this correction in at least 5 characters.";
  if (draft.correctionReason.length > 500)
    errors.correctionReason =
      "Keep the correction reason within 500 characters.";
  return errors;
}
export function judgeSaveInput(
  roundId: string,
  teamId: string,
  draft: JudgeDraft,
  status: "draft" | "submitted",
): JudgeSaveInput {
  return {
    roundId,
    teamId,
    status,
    ...Object.fromEntries(
      judgeCriteria.map((c) => [
        c.key,
        draft[c.key].trim() === "" ? undefined : Number(draft[c.key]),
      ]),
    ),
    feedbackStrengths: draft.feedbackStrengths.trim() || undefined,
    feedbackImprovements: draft.feedbackImprovements.trim() || undefined,
    feedbackNextSteps: draft.feedbackNextSteps.trim() || undefined,
    privateFeedback: draft.privateFeedback.trim() || undefined,
    correctionReason: draft.correctionReason.trim() || undefined,
  };
}
