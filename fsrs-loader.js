/*
 * Vocab Masters FSRS-6 runtime.
 * Pinned to ts-fsrs 6.0.1 and Anki's FSRS-6 model family.
 * Default policy: 90% desired retention; 1m / 10m learning steps.
 * Supply optimized Anki weights through window.VOCAB_FSRS_CONFIG.weights when available.
 */
import { defineScheduler, dateChrono, Rating } from "https://esm.sh/ts-fsrs@6.0.1?bundle";
import { validateFsrsConfig, cardBucket, isCardDue, isCorrectAnswer } from "./learning-core.mjs";
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from "https://esm.sh/ts-fsrs@6.0.1/models/fsrs-6?bundle";
import {
  schedulerDesiredRetentionMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerFuzzingMiddleware
} from "https://esm.sh/ts-fsrs@6.0.1/middlewares?bundle";

try {
  const settingsClient = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);
  const { data: savedSettings, error: settingsError } = await settingsClient.from("fsrs_settings").select("desired_retention,weights,learning_steps,relearning_steps,maximum_interval").eq("id", true).maybeSingle();
  if (settingsError) throw settingsError;
  const validated = validateFsrsConfig({
    ...window.VOCAB_FSRS_CONFIG,
    desiredRetention: savedSettings?.desired_retention ?? window.VOCAB_FSRS_CONFIG?.desiredRetention ?? 0.9,
    weights: savedSettings?.weights?.length === 21 ? savedSettings.weights : window.VOCAB_FSRS_CONFIG?.weights,
    learningSteps: savedSettings?.learning_steps ?? window.VOCAB_FSRS_CONFIG?.learningSteps ?? ["1m","10m"],
    relearningSteps: savedSettings?.relearning_steps ?? window.VOCAB_FSRS_CONFIG?.relearningSteps ?? ["1m"]
  });
  const definition = defineScheduler({ model: FSRS6Model, chrono: dateChrono })
    .use(schedulerDesiredRetentionMiddleware, schedulerLearningStepsMiddleware, schedulerMaximumIntervalMiddleware, schedulerFuzzingMiddleware);
  const desiredRetention = validated.desiredRetention;
  const scheduler = definition.create({config:{
    weights: validated.weights ?? FSRS6_DEFAULT_WEIGHTS,
    enableShortTerm: true,
    numRelearningSteps: validated.relearningSteps.length,
    desiredRetention,
    learningSteps: validated.learningSteps,
    relearningSteps: validated.relearningSteps,
    graduatingInterval: 1,
    allowModelOverride: false,
    maximumInterval: Number(savedSettings?.maximum_interval ?? window.VOCAB_FSRS_CONFIG?.maximumInterval ?? 36500),
    enableFuzz: true
  }});
  window.VocabLearningCore = { cardBucket, isCardDue, isCorrectAnswer };
  window.VocabFSRS = { scheduler, Rating, modelVersion: "FSRS-6", desiredRetention, learningSteps: validated.learningSteps, relearningSteps: validated.relearningSteps };
  await import("./platform.js");
} catch (error) {
  console.error("FSRS initialization failed:", error);
  const app = document.getElementById("app");
  if (app) {
    app.innerHTML = '<section class="panel center"><h1>Study engine unavailable</h1><p class="muted">The FSRS review engine could not be loaded. Check your internet connection and reload the page.</p><p id="fsrs-error" class="error"></p></section>';
    const message = document.getElementById("fsrs-error");
    if (message) message.textContent = error?.message || String(error);
  }
}
