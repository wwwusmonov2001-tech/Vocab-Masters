/*
 * Shared Anki-compatible FSRS preset.
 * Paste your optimized 21 FSRS-6 weights into "weights" after exporting them from Anki.
 * Until then, the official ts-fsrs FSRS-6 defaults are used.
 */
window.VOCAB_FSRS_CONFIG = window.VOCAB_FSRS_CONFIG || {
  desiredRetention: 0.90,
  weights: null,
  learningSteps: ["1m", "10m"],
  relearningSteps: ["1m"],
  maximumInterval: 36500
};
