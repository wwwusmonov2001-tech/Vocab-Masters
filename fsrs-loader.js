/*
 * Vocab Masters FSRS-6 runtime.
 * Pinned to ts-fsrs 6.0.1 and Anki's FSRS-6 model family.
 * Defaults mirror Anki's common 90% desired retention and 1m / 10m learning steps.
 * Anki's per-profile optimized weights are not present in the supplied Anki installer.
 */
import { defineScheduler, dateChrono, Rating } from "https://esm.sh/ts-fsrs@6.0.1?bundle";
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from "https://esm.sh/ts-fsrs@6.0.1/models/fsrs-6?bundle";
import {
  schedulerDesiredRetentionMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerFuzzingMiddleware
} from "https://esm.sh/ts-fsrs@6.0.1/middlewares?bundle";

try {
  const definition = defineScheduler({ model: FSRS6Model, chrono: dateChrono })
    .use(
      schedulerDesiredRetentionMiddleware,
      schedulerLearningStepsMiddleware,
      schedulerMaximumIntervalMiddleware,
      schedulerFuzzingMiddleware
    );

  const desiredRetention = Number(window.VOCAB_FSRS_CONFIG?.desiredRetention ?? 0.9);
  if (!(desiredRetention > 0 && desiredRetention < 1)) {
    throw new Error("FSRS desired retention must be between 0 and 1.");
  }

  const scheduler = definition.create({
    config: {
      weights: window.VOCAB_FSRS_CONFIG?.weights ?? FSRS6_DEFAULT_WEIGHTS,
      enableShortTerm: true,
      numRelearningSteps: 1,
      desiredRetention,
      learningSteps: ["1m", "10m"],
      relearningSteps: ["1m"],
      graduatingInterval: 1,
      allowModelOverride: false,
      maximumInterval: 36500,
      enableFuzz: true
    }
  });

  window.VocabFSRS = {
    scheduler,
    Rating,
    modelVersion: "FSRS-6",
    desiredRetention
  };
  await import("./platform.js");
} catch (error) {
  console.error("FSRS initialization failed:", error);
  const app = document.getElementById("app");
  if (app) {
    app.innerHTML = '<section class="panel center"><h1>Study engine unavailable</h1><p class="muted">The FSRS review engine could not be loaded. Check your internet connection and reload the page.</p><p class="error"></p></section>';
    const message = app.querySelector(".error");
    if (message) message.textContent = error?.message || String(error);
  }
}
