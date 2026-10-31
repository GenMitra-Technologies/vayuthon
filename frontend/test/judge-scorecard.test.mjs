import test from "node:test";
import assert from "node:assert/strict";
import {
  createJudgeDraft,
  judgeDraftErrors,
  judgeSaveInput,
  judgeDraftKey,
  judgeDraftFingerprint,
  limitJudgeScoreEntry,
} from "../src/utils/judge-scorecard.ts";

const complete = () => ({
  ...createJudgeDraft(),
  scoreInnovation: "0",
  scoreFeasibility: "22.5",
  scorePresentation: "25",
  scoreImpact: "20",
  feedbackStrengths: "The team explained its approach clearly.",
  feedbackImprovements: "The result needs further validation.",
  feedbackNextSteps: "Assess the solution with its intended users.",
});
test("New scorecards start unscored; partial drafts do not invent missing marks", () => {
  const blank = createJudgeDraft();
  assert.equal(blank.scoreInnovation, "");
  assert.deepEqual(judgeDraftErrors(blank, "draft", false), {});
  const errors = judgeDraftErrors(blank, "submitted", false);
  assert.equal(Object.keys(errors).length, 7);
  const input = judgeSaveInput(
    "floor-round",
    "team-one",
    { ...blank, scoreInnovation: "12" },
    "draft",
  );
  assert.equal(input.scoreInnovation, 12);
  assert.equal(input.scoreImpact, undefined);
  assert.equal(JSON.stringify(input).includes("scoreImpact"), false);
});
test("All rubric scores accept zero and precise marks but reject invalid values", () => {
  const draft = complete();
  assert.deepEqual(judgeDraftErrors(draft, "submitted", false), {});
  assert.equal(judgeSaveInput("r", "t", draft, "submitted").scoreInnovation, 0);
  for (const value of ["-1", "26", "NaN", "Infinity", "20.001"])
    assert.ok(
      judgeDraftErrors({ ...draft, scoreImpact: value }, "submitted", false)
        .scoreImpact,
    );
});
test("Score entry immediately stays inside the allowed 0–25 range", () => {
  assert.equal(limitJudgeScoreEntry("26"), "25");
  assert.equal(limitJudgeScoreEntry("250"), "25");
  assert.equal(limitJudgeScoreEntry("-1"), "0");
  assert.equal(limitJudgeScoreEntry("22.5"), "22.5");
  assert.equal(limitJudgeScoreEntry(""), "");
});
test("Judges must write all three feedback fields and explain submitted corrections", () => {
  assert.ok(
    judgeDraftErrors(
      { ...complete(), feedbackNextSteps: "   " },
      "submitted",
      false,
    ).feedbackNextSteps,
  );
  assert.ok(
    judgeDraftErrors(
      { ...complete(), feedbackStrengths: "x".repeat(2001) },
      "draft",
      false,
    ).feedbackStrengths,
  );
  assert.ok(judgeDraftErrors(complete(), "submitted", true).correctionReason);
  assert.deepEqual(
    judgeDraftErrors(
      {
        ...complete(),
        correctionReason: "Verified the working demonstration again.",
      },
      "submitted",
      true,
    ),
    {},
  );
});
test("Stored evaluations restore their own marks and feedback without leaking between rounds", () => {
  const stored = createJudgeDraft({
    status: "draft",
    score_innovation: 7,
    score_impact: null,
    feedback_strengths: "Specific observations",
    private_feedback: "Private context",
  });
  assert.equal(stored.scoreInnovation, "7");
  assert.equal(stored.scoreImpact, "");
  assert.equal(stored.privateFeedback, "Private context");
  assert.notEqual(
    judgeDraftKey({ id: "same-team", roundId: "floor" }),
    judgeDraftKey({ id: "same-team", roundId: "final" }),
  );
  assert.equal(createJudgeDraft().feedbackStrengths, "");
});
test("Dirty detection ignores numeric formatting and preserves meaningful typed edits", () => {
  assert.equal(
    judgeDraftFingerprint({ ...complete(), scoreImpact: "20.00" }),
    judgeDraftFingerprint(complete()),
  );
  assert.notEqual(
    judgeDraftFingerprint({
      ...complete(),
      feedbackStrengths: "A different observation",
    }),
    judgeDraftFingerprint(complete()),
  );
  const payload = judgeSaveInput(
    "r",
    "t",
    { ...complete(), feedbackStrengths: "  Typed assessment  " },
    "submitted",
  );
  assert.equal(payload.feedbackStrengths, "Typed assessment");
});
