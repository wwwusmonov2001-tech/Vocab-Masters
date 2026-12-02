import test from "node:test";
import assert from "node:assert/strict";
import { cardBucket, isCardDue, normalizeAnswer, isCorrectAnswer, validateFsrsConfig } from "../learning-core.mjs";

const now = Date.parse("2026-12-02T10:00:00Z");

test("unseen cards are New and available", () => {
  assert.equal(cardBucket(null, now), "new");
  assert.equal(isCardDue(null, now), true);
});

test("future learning cards are scheduled, not due", () => {
  assert.equal(cardBucket({due_at:"2026-12-02T10:06:00Z",fsrs_card:{scheduleStatus:"learning"}},now),"scheduled");
  assert.equal(isCardDue({due_at:"2026-12-02T10:06:00Z",fsrs_card:{scheduleStatus:"learning"}},now),false);
});

test("due learning and relearning cards use Learn bucket", () => {
  assert.equal(cardBucket({due_at:"2026-12-02T09:59:00Z",fsrs_card:{scheduleStatus:"learning"}},now),"learn");
  assert.equal(cardBucket({due_at:"2026-12-02T09:59:00Z",fsrs_card:{scheduleStatus:"relearning"}},now),"learn");
});

test("due review cards use Due bucket", () => {
  assert.equal(cardBucket({due_at:"2026-12-02T09:59:00Z",fsrs_card:{scheduleStatus:"review"}},now),"due");
});

test("legacy learning intervals remain visible until migrated", () => {
  assert.equal(cardBucket({due_at:"2026-12-02T09:59:00Z",interval_days:0.01},now),"learn");
});

test("answer normalization strips parenthetical hints and punctuation", () => {
  assert.equal(normalizeAnswer("  take part in (sth.)! "), "take part in");
  assert.equal(isCorrectAnswer("take part in sth", "take part in"), true);
  assert.equal(isCorrectAnswer("take part", "take part in"), false);
});

test("FSRS config accepts default settings and 21 parameters", () => {
  assert.equal(validateFsrsConfig().desiredRetention,0.9);
  assert.equal(validateFsrsConfig({weights:Array(21).fill(1)}).weights.length,21);
});

test("FSRS config rejects invalid retention and malformed parameter vectors", () => {
  assert.throws(()=>validateFsrsConfig({desiredRetention:1.2}),/Desired retention/);
  assert.throws(()=>validateFsrsConfig({weights:[1,2,3]}),/exactly 21/);
  assert.throws(()=>validateFsrsConfig({learningSteps:["later"]}),/Learning steps/);
});
