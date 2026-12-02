import test from "node:test";
import assert from "node:assert/strict";
import { defineScheduler, dateChrono, Rating } from "ts-fsrs";
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from "ts-fsrs/models/fsrs-6";
import {
  schedulerDesiredRetentionMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerFuzzingMiddleware
} from "ts-fsrs/middlewares";

const scheduler = defineScheduler({ model: FSRS6Model, chrono: dateChrono })
  .use(schedulerDesiredRetentionMiddleware, schedulerLearningStepsMiddleware, schedulerMaximumIntervalMiddleware, schedulerFuzzingMiddleware)
  .create({ config: {
    weights: FSRS6_DEFAULT_WEIGHTS,
    enableShortTerm: true,
    numRelearningSteps: 1,
    desiredRetention: 0.9,
    learningSteps: ["1m", "10m"],
    relearningSteps: ["10m"],
    graduatingInterval: 1,
    allowModelOverride: false,
    maximumInterval: 36500,
    enableFuzz: false
  } });

test("FSRS-6 first-learning previews match Again 1m, Hard 6m, Good 10m", () => {
  const now = new Date("2026-12-02T10:00:00.000Z");
  const card = scheduler.newCard({ cardId: "student:item", now });
  const previews = Array.from(scheduler.preview({ card, now }));
  const interval = grade => {
    const next = previews.find(x => x.grade === grade)?.card?.dueAt;
    assert.ok(next instanceof Date, "preview must return a due date");
    return Math.round((next.getTime() - now.getTime()) / 60000);
  };
  assert.equal(interval(Rating.Again), 1);
  assert.equal(interval(Rating.Hard), 6);
  assert.equal(interval(Rating.Good), 10);
});
