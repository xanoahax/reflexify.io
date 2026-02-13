const STORAGE_KEY = "pointer-accuracy-data-v1";
const DATA_VERSION = 1;

let cache = defaultData();
let initialized = false;

function fallbackId() {
  return `ptr-${Date.now()}-${Math.random().toString(16).slice(2)}`;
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
    runs: [],
  };
}

function toFinite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function normalizeSummary(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  return {
    targetsTotal: Math.max(0, Math.round(toFinite(raw.targetsTotal))),
    hits: Math.max(0, Math.round(toFinite(raw.hits))),
    misses: Math.max(0, Math.round(toFinite(raw.misses))),
    timeouts: Math.max(0, Math.round(toFinite(raw.timeouts))),
    accuracyPct: Math.max(0, Math.min(100, toFinite(raw.accuracyPct))),
    runDurationMs: Math.max(0, toFinite(raw.runDurationMs)),
    activeAimTimeMs: Math.max(0, toFinite(raw.activeAimTimeMs)),
    spawnDelayTotalMs: Math.max(0, toFinite(raw.spawnDelayTotalMs)),
    avgHitMs: toFinite(raw.avgHitMs, NaN),
    bestHitMs: toFinite(raw.bestHitMs, NaN),
    medianHitMs: toFinite(raw.medianHitMs, NaN),
    p90HitMs: toFinite(raw.p90HitMs, NaN),
    tps: Math.max(0, toFinite(raw.tps)),
  };
}

function normalizeSettings(raw) {
  const settings = raw && typeof raw === "object" ? raw : {};
  return {
    mode: typeof settings.mode === "string" ? settings.mode : "classic",
    targetCount: Math.max(1, Math.round(toFinite(settings.targetCount, 30))),
    runDurationSec: Math.max(5, Math.round(toFinite(settings.runDurationSec, 30))),
    timedSpawnIntervalMs: Math.max(120, Math.round(toFinite(settings.timedSpawnIntervalMs, 450))),
    targetSizePx: Math.max(16, Math.round(toFinite(settings.targetSizePx, 60))),
    spawnDelayMinMs: Math.max(0, Math.round(toFinite(settings.spawnDelayMinMs, 250))),
    spawnDelayMaxMs: Math.max(0, Math.round(toFinite(settings.spawnDelayMaxMs, 450))),
    gridRows: Math.min(8, Math.max(2, Math.round(toFinite(settings.gridRows, 3)))),
    gridCols: Math.min(8, Math.max(2, Math.round(toFinite(settings.gridCols, 3)))),
    gridPaddingPx: Math.min(60, Math.max(0, Math.round(toFinite(settings.gridPaddingPx, 60)))),
    gridDurationSec: Math.min(120, Math.max(5, Math.round(toFinite(settings.gridDurationSec, 30)))),
    gridCooldownMs: Math.min(1500, Math.max(50, Math.round(toFinite(settings.gridCooldownMs, 450)))),
    countdown: settings.countdown !== false,
    soundCue: !!settings.soundCue,
    audioVolume: Number.isFinite(settings.audioVolume) ? settings.audioVolume : 0.5,
    hotkeys: settings.hotkeys !== false,
  };
}

function normalizeRun(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const summary = normalizeSummary(raw.summary);
  if (!summary) {
    return null;
  }

  return {
    id: typeof raw.id === "string" ? raw.id : makeId(),
    startedAt: typeof raw.startedAt === "string" ? raw.startedAt : new Date().toISOString(),
    endedAt: typeof raw.endedAt === "string" ? raw.endedAt : new Date().toISOString(),
    mode: typeof raw.mode === "string" ? raw.mode : "classic",
    settings: normalizeSettings(raw.settings),
    summary,
  };
}

function sanitizeData(raw) {
  if (!raw || typeof raw !== "object") {
    return defaultData();
  }

  const runs = Array.isArray(raw.runs) ? raw.runs.map(normalizeRun).filter(Boolean) : [];
  return {
    version: DATA_VERSION,
    runs,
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

export async function initPointerStorage() {
  if (initialized) {
    return deepClone(cache);
  }

  cache = getLocalData();
  initialized = true;
  return deepClone(cache);
}

export function loadPointerData() {
  return deepClone(cache);
}

export function addPointerRun(run) {
  const normalized = normalizeRun(run);
  if (!normalized) {
    return null;
  }
  cache.runs.push(normalized);
  saveLocalData(cache);
  return deepClone(normalized);
}

export function clearPointerData() {
  cache = defaultData();
  localStorage.removeItem(STORAGE_KEY);
}

export function exportPointerDataString() {
  return JSON.stringify(cache, null, 2);
}

export function importPointerDataString(jsonText) {
  const parsed = JSON.parse(jsonText);
  const clean = sanitizeData(parsed);
  cache = clean;
  saveLocalData(cache);
  return deepClone(clean);
}
