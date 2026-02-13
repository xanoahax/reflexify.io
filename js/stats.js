function round(value, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function median(values) {
  if (!values.length) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function stdDev(values, mean) {
  if (!values.length) {
    return null;
  }
  const variance = values.reduce((sum, value) => {
    const diff = value - mean;
    return sum + diff * diff;
  }, 0) / values.length;
  return Math.sqrt(variance);
}

function summaryFromTrials(trials) {
  const validValues = trials
    .filter((trial) => trial.status === "valid" && Number.isFinite(trial.reactionMs))
    .map((trial) => trial.reactionMs);
  const falseStarts = trials.filter((trial) => trial.status === "false_start").length;

  if (!validValues.length) {
    return {
      average: null,
      median: null,
      best: null,
      worst: null,
      stdDev: null,
      timePlayedMs: null,
      validCount: 0,
      falseStarts,
      missed: 0,
    };
  }

  const avg = validValues.reduce((sum, value) => sum + value, 0) / validValues.length;
  const med = median(validValues);
  const best = Math.min(...validValues);
  const worst = Math.max(...validValues);
  const sd = stdDev(validValues, avg);

  return {
    average: round(avg),
    median: round(med),
    best: round(best),
    worst: round(worst),
    stdDev: round(sd),
    timePlayedMs: null,
    validCount: validValues.length,
    falseStarts,
    missed: 0,
  };
}

function normalizeSessionSummary(session) {
  if (!session || typeof session !== "object") {
    return null;
  }

  const stored = session.summary && typeof session.summary === "object" ? session.summary : null;
  const legacyTrials = Array.isArray(session.trials) ? session.trials : [];
  const source =
    stored ||
    (legacyTrials.length
      ? {
          ...summaryFromTrials(legacyTrials),
        }
      : null);

  if (!source) {
    return null;
  }

  return {
    sessionId: session.id,
    startedAt: session.startedAt,
    average: Number.isFinite(source.average) ? source.average : null,
    median: Number.isFinite(source.median) ? source.median : null,
    best: Number.isFinite(source.best) ? source.best : null,
    worst: Number.isFinite(source.worst) ? source.worst : null,
    stdDev: Number.isFinite(source.stdDev) ? source.stdDev : null,
    timePlayedMs: Number.isFinite(source.timePlayedMs) ? source.timePlayedMs : null,
    validCount: Number.isFinite(source.validCount) ? source.validCount : 0,
    falseStarts: Number.isFinite(source.falseStarts) ? source.falseStarts : 0,
    missed: Number.isFinite(source.missed) ? source.missed : 0,
  };
}

export function getAllRuns(data) {
  return data.sessions.map(normalizeSessionSummary).filter(Boolean);
}

export function getSessionRun(data, sessionId) {
  const session = data.sessions.find((entry) => entry.id === sessionId);
  return session ? normalizeSessionSummary(session) : null;
}

export function summarizeRuns(runs) {
  const usable = runs.filter((run) => Number.isFinite(run.average));
  const values = usable.map((run) => run.average);
  const bestValues = runs.map((run) => run.best).filter(Number.isFinite);
  const falseStarts = runs.reduce((sum, run) => sum + (run.falseStarts || 0), 0);
  const missed = runs.reduce((sum, run) => sum + (run.missed || 0), 0);
  const validClicks = runs.reduce((sum, run) => sum + (run.validCount || 0), 0);
  const totalTimePlayedMs = runs.reduce(
    (sum, run) => sum + (Number.isFinite(run.timePlayedMs) ? run.timePlayedMs : 0),
    0,
  );

  if (!values.length) {
    return {
      totalStoredAttempts: runs.length,
      validCount: 0,
      falseStarts,
      missed,
      totalValidClicks: validClicks,
      totalTimePlayedMs,
      average: null,
      median: null,
      best: null,
      worst: null,
      stdDev: null,
      values: [],
    };
  }

  const avg = values.reduce((sum, value) => sum + value, 0) / values.length;
  const med = median(values);
  const best = bestValues.length ? Math.min(...bestValues) : Math.min(...values);
  const worst = Math.max(...values);
  const sd = stdDev(values, avg);

  return {
    totalStoredAttempts: runs.length,
    validCount: values.length,
    falseStarts,
    missed,
    totalValidClicks: validClicks,
    totalTimePlayedMs,
    average: round(avg),
    median: round(med),
    best: round(best),
    worst: round(worst),
    stdDev: round(sd),
    values: values.map((value) => round(value)),
  };
}

export function formatMs(value) {
  return value === null || value === undefined ? "-" : `${round(value, 1).toFixed(1)} ms`;
}
