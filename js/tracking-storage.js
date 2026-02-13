const STORAGE_KEY = "tracking-accuracy-data-v1";
const DATA_VERSION = 1;

let cache = defaultData();
let initialized = false;

function defaultData() {
  return {
    version: DATA_VERSION,
    runs: [],
  };
}

function fallbackId() {
  return `trk-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return fallbackId();
}

function toFinite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function normalizeSettings(raw) {
  const settings = raw && typeof raw === "object" ? raw : {};
  return {
    durationSec: Math.min(180, Math.max(5, Math.round(toFinite(settings.durationSec, 30)))),
    targetSizePx: Math.min(140, Math.max(20, Math.round(toFinite(settings.targetSizePx, 60)))),
    targetSpeedPxS: Math.min(1200, Math.max(60, Math.round(toFinite(settings.targetSpeedPxS, 320)))),
    sampleIntervalMs: Math.min(100, Math.max(10, Math.round(toFinite(settings.sampleIntervalMs, 25)))),
    countdown: settings.countdown !== false,
    hotkeys: settings.hotkeys !== false,
    soundCue: !!settings.soundCue,
    audioVolume: Number.isFinite(settings.audioVolume) ? Math.max(0, Math.min(1, settings.audioVolume)) : 0.5,
  };
}

function normalizeSummary(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  return {
    sampleCount: Math.max(0, Math.round(toFinite(raw.sampleCount, 0))),
    runDurationMs: Math.max(0, toFinite(raw.runDurationMs, 0)),
    avgAccuracyPct: Math.max(0, Math.min(100, toFinite(raw.avgAccuracyPct, 0))),
    onTargetPct: Math.max(0, Math.min(100, toFinite(raw.onTargetPct, 0))),
    avgDistancePx: Math.max(0, toFinite(raw.avgDistancePx, 0)),
    bestStreakMs: Math.max(0, toFinite(raw.bestStreakMs, 0)),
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

export async function initTrackingStorage() {
  if (initialized) {
    return deepClone(cache);
  }
  cache = getLocalData();
  initialized = true;
  return deepClone(cache);
}

export function loadTrackingData() {
  return deepClone(cache);
}

export function addTrackingRun(run) {
  const normalized = normalizeRun(run);
  if (!normalized) {
    return null;
  }
  cache.runs.push(normalized);
  saveLocalData(cache);
  return deepClone(normalized);
}

export function clearTrackingData() {
  cache = defaultData();
  localStorage.removeItem(STORAGE_KEY);
}

export function exportTrackingDataString() {
  return JSON.stringify(cache, null, 2);
}

export function importTrackingDataString(jsonText) {
  const parsed = JSON.parse(jsonText);
  const clean = sanitizeData(parsed);
  cache = clean;
  saveLocalData(cache);
  return deepClone(clean);
}
