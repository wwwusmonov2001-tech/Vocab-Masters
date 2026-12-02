/*
 * Fallback Anki-compatible FSRS-6 preset.
 * The shared teacher dashboard stores the active preset in Supabase fsrs_settings.
 * Paste the 21 optimized Anki FSRS-6 parameters into Teacher dashboard → FSRS settings.
 * Until custom weights are supplied, the pinned ts-fsrs FSRS-6 defaults are used.
 */
window.VOCAB_FSRS_CONFIG = window.VOCAB_FSRS_CONFIG || {
  desiredRetention: 0.90,
  weights: null,
  learningSteps: ["1m", "10m"],
  relearningSteps: ["10m"],
  maximumInterval: 36500
};
