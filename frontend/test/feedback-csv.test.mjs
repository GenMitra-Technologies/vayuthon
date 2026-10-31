import test from "node:test";
import assert from "node:assert/strict";
import { feedbackCsvCell } from "../src/utils/feedback-csv.ts";

test("Feedback CSV preserves quotes and multiline text and neutralizes formulas", () => {
  assert.equal(
    feedbackCsvCell('Good "event"\nThanks'),
    '"Good ""event""\nThanks"',
  );
  for (const value of [
    '=HYPERLINK("bad")',
    "+1",
    "-1",
    "@SUM(A1)",
    "  =1",
    "\t=1",
    "\r=1",
  ])
    assert.ok(feedbackCsvCell(value).startsWith("\"'"));
  assert.equal(feedbackCsvCell(null), '""');
  assert.equal(feedbackCsvCell(5), '"5"');
});
