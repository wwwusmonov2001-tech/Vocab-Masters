export function normalizeAnswer(value) {
  return String(value ?? "")
    .replace(/\\([^)]*\\)|\\[[^]]*\\]|\\{[^}]*\\}/g, " ")
    .replace(/\\b(sth|sb|smb|someone|something|somebody)\\b/gi, " ")
    .toLowerCase()
    .replace(/[^a-z0-9\\s'-]/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
}

export function isCorrectAnswer(typed, expected) {
  return normalizeAnswer(typed) === normalizeAnswer(expected);
}

export function cardBucket(progress, now = Date.now()) {
  if (!progress) return "new";
  const dueAt = new Date(progress.due_at).getTime();
  if (!Number.isFinite(dueAt)) return "due";
  if (dueAt > now) return "scheduled";
  const state = progress.fsrs_card?.scheduleStatus;
  if (state === "learning" || state === "relearning") return "learn";
  if (!state && Number(progress.interval_days || 0) < 1) return "learn";
  return "due";
}

export function isCardDue(progress, now = Date.now()) {
  return cardBucket(progress, now) === "new" || cardBucket(progress, now) === "learn" || cardBucket(progress, now) === "due";
}

export function validateFsrsConfig(config = {}) {
  const desiredRetention = Number(config.desiredRetention ?? 0.9);
  if (!Number.isFinite(desiredRetention) || desiredRetention < 0.7 || desiredRetention > 0.99) {
    throw new RangeError("Desired retention must be between 70% and 99%.");
  }
  const weights = config.weights == null ? null : Array.from(config.weights, Number);
  if (weights && (weights.length !== 21 || weights.some(x => !Number.isFinite(x) || x <= 0))) {
    throw new TypeError("FSRS-6 requires exactly 21 positive numeric parameters.");
  }
  const learningSteps = config.learningSteps ?? ["1m", "10m"];
  const relearningSteps = config.relearningSteps ?? ["1m"];
  if (!Array.isArray(learningSteps) || !learningSteps.length || learningSteps.some(x => typeof x !== "string" || !/^\\d+(s|m|h|d)$/.test(x))) {
    throw new TypeError("Learning steps must use durations such as 1m or 10m.");
  }
  if (!Array.isArray(relearningSteps) || !relearningSteps.length || relearningSteps.some(x => typeof x !== "string" || !/^\\d+(s|m|h|d)$/.test(x))) {
    throw new TypeError("Relearning steps must use durations such as 1m.");
  }
  return { desiredRetention, weights, learningSteps, relearningSteps };
}
