const STORAGE_KEY = "reaction-tester-data-v1";
const DATA_VERSION = 1;

let cache = defaultData();
let initialized = false;

function fallbackId() {
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return fallbackId();
}

function defaultData() {
  return {
    version: DATA_VERSION,
    sessions: [],
  };
}

function normalizeSummary(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const toFinite = (value) => (Number.isFinite(value) ? value : null);
  return {
    average: toFinite(raw.average),
    median: toFinite(raw.median),
    best: toFinite(raw.best),
    worst: toFinite(raw.worst),
    stdDev: toFinite(raw.stdDev),
    timePlayedMs: toFinite(raw.timePlayedMs),
    validCount: Number.isFinite(raw.validCount) ? Math.max(0, Math.round(raw.validCount)) : 0,
    falseStarts: Number.isFinite(raw.falseStarts) ? Math.max(0, Math.round(raw.falseStarts)) : 0,
    missed: Number.isFinite(raw.missed) ? Math.max(0, Math.round(raw.missed)) : 0,
  };
}

function summaryFromTrials(trials) {
  const valid = trials.filter((trial) => trial.status === "valid" && Number.isFinite(trial.reactionMs)).map((trial) => trial.reactionMs);
  const falseStarts = trials.filter((trial) => trial.status === "false_start").length;
  if (!valid.length) {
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

  const sorted = [...valid].sort((a, b) => a - b);
  const avg = valid.reduce((sum, value) => sum + value, 0) / valid.length;
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance = valid.reduce((sum, value) => {
    const diff = value - avg;
    return sum + diff * diff;
  }, 0) / valid.length;

  return {
    average: avg,
    median: med,
    best: Math.min(...valid),
    worst: Math.max(...valid),
    stdDev: Math.sqrt(variance),
    timePlayedMs: null,
    validCount: valid.length,
    falseStarts,
    missed: 0,
  };
}

function normalizeSettings(raw) {
  const settings = raw && typeof raw === "object" ? raw : {};
  return {
    rounds: Number.isFinite(settings.rounds) ? settings.rounds : 10,
    delayMinMs: Number.isFinite(settings.delayMinMs) ? settings.delayMinMs : 1000,
    delayMaxMs: Number.isFinite(settings.delayMaxMs) ? settings.delayMaxMs : 3500,
    timeoutMs: Number.isFinite(settings.timeoutMs) ? settings.timeoutMs : 1000,
    countdown: !!settings.countdown,
    autoAdvance: settings.autoAdvance !== false,
    warmupMode: !!settings.warmupMode,
    soundCue: !!settings.soundCue,
    audioVolume: Number.isFinite(settings.audioVolume) ? settings.audioVolume : 0.5,
  };
}

function normalizeSession(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const trials = Array.isArray(raw.trials) ? raw.trials : [];
  const summary = normalizeSummary(raw.summary) || (trials.length ? normalizeSummary(summaryFromTrials(trials)) : null);

  return {
    id: typeof raw.id === "string" ? raw.id : makeId(),
    startedAt: typeof raw.startedAt === "string" ? raw.startedAt : new Date().toISOString(),
    settings: normalizeSettings(raw.settings),
    summary,
    // Keep legacy data if imported, but new writes use summary only.
    trials,
  };
}

function sanitizeData(raw) {
  if (!raw || typeof raw !== "object") {
    return defaultData();
  }

  const sessions = Array.isArray(raw.sessions) ? raw.sessions.map(normalizeSession).filter(Boolean) : [];
  return {
    version: DATA_VERSION,
    sessions,
  };
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getLocalData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultData();
    }
    return sanitizeData(JSON.parse(raw));
  } catch {
    return defaultData();
  }
}

function saveLocalData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeData(data)));
}

export async function initStorage() {
  if (initialized) {
    return deepClone(cache);
  }

  cache = getLocalData();
  initialized = true;
  return deepClone(cache);
}

export function loadData() {
  return deepClone(cache);
}

export async function saveData(data) {
  cache = sanitizeData(data);
  saveLocalData(cache);
}

export function createSession(settings) {
  const session = {
    id: makeId(),
    startedAt: new Date().toISOString(),
    settings: normalizeSettings(settings),
    summary: null,
    trials: [],
  };
  cache.sessions.push(session);
  void saveData(cache);
  return deepClone(session);
}

export function saveSessionSummary(sessionId, summary) {
  const session = cache.sessions.find((entry) => entry.id === sessionId);
  if (!session) {
    return;
  }
  session.summary = normalizeSummary(summary);
  session.trials = [];
  void saveData(cache);
}

// Legacy helper retained for compatibility with older imports.
export function addTrial(sessionId, trial) {
  const session = cache.sessions.find((entry) => entry.id === sessionId);
  if (!session) {
    return;
  }
  if (!Array.isArray(session.trials)) {
    session.trials = [];
  }
  session.trials.push(trial);
  if (!session.summary) {
    session.summary = normalizeSummary(summaryFromTrials(session.trials));
  }
  void saveData(cache);
}

export function deleteSession(sessionId) {
  cache.sessions = cache.sessions.filter((entry) => entry.id !== sessionId);
  void saveData(cache);
}

export function clearAllData() {
  cache = defaultData();
  localStorage.removeItem(STORAGE_KEY);
}

export function exportDataString() {
  return JSON.stringify(cache, null, 2);
}

export function importDataString(jsonText) {
  const parsed = JSON.parse(jsonText);
  const clean = sanitizeData(parsed);
  cache = clean;
  void saveData(cache);
  return deepClone(clean);
}

export function storageModeLabel() {
  return "Browser local storage";
}

export function isServerStorage() {
  return false;
}
