
import { drawHistogram, drawLineChart } from "./charts.js";
import {
  addTrackingRun,
  clearTrackingData,
  exportTrackingDataString,
  importTrackingDataString,
  initTrackingStorage,
  loadTrackingData,
} from "./tracking-storage.js";

const UI_SETTINGS_KEY = "tracking-accuracy-ui-settings-v1";
const TARGET_PADDING = 6;

const appState = {
  page: "test",
  running: false,
  focusMode: false,
  phase: "idle",
  runId: "",
  runStartedAtMs: 0,
  runStartedIso: "",
  countdownTimer: null,
  animationFrame: null,
  compareDateKey: "",
  compareRunId: "",
  calendarYear: 0,
  calendarMonth: 0,
  statsRenderQueued: false,
  settings: null,
  endLockUntil: 0,
  pointer: { x: 0, y: 0, inside: false, initialized: false },
  target: {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 60,
    waypointX: 0,
    waypointY: 0,
    nextRetargetAtMs: 0,
    jitterPhaseX: 0,
    jitterPhaseY: 0,
    prepared: false,
  },
  loop: { lastFrameMs: 0, sampleAccumulatorMs: 0 },
  metrics: { sampleCount: 0, scoreSum: 0, onTargetCount: 0, distanceSum: 0, streakMs: 0, bestStreakMs: 0 },
  audio: { unavailable: false, sounds: null },
  volumeHintTimer: null,
  volumePanelHideTimer: null,
};

const dom = {
  brandTitle: document.getElementById("brandTitle"),
  navTestBtn: document.getElementById("navTestBtn"),
  navStatsBtn: document.getElementById("navStatsBtn"),
  pageTest: document.getElementById("pageTest"),
  pageStats: document.getElementById("pageStats"),
  focusModeBtn: document.getElementById("focusModeBtn"),
  abortRunBtn: document.getElementById("abortRunBtn"),
  trackingArena: document.getElementById("trackingArena"),
  trackingTarget: document.getElementById("trackingTarget"),
  zoneTitle: document.getElementById("zoneTitle"),
  zoneSubtitle: document.getElementById("zoneSubtitle"),
  timerInfo: document.getElementById("timerInfo"),
  sessionSummaryPanel: document.getElementById("sessionSummaryPanel"),
  sessionSummaryMeta: document.getElementById("sessionSummaryMeta"),
  sessionSummaryCards: document.getElementById("sessionSummaryCards"),
  settingsToggleBtn: document.getElementById("settingsToggleBtn"),
  settingsContent: document.getElementById("settingsContent"),
  settingsError: document.getElementById("settingsError"),
  durationInput: document.getElementById("durationInput"),
  speedInput: document.getElementById("speedInput"),
  sizeInput: document.getElementById("sizeInput"),
  sampleInput: document.getElementById("sampleInput"),
  countdownInput: document.getElementById("countdownInput"),
  hotkeysInput: document.getElementById("hotkeysInput"),
  soundInput: document.getElementById("soundInput"),
  soundControls: document.getElementById("soundControls"),
  volumeSliderPanel: document.getElementById("volumeSliderPanel"),
  volumeInput: document.getElementById("volumeInput"),
  volumeValue: document.getElementById("volumeValue"),
  resetDefaultsBtn: document.getElementById("resetDefaultsBtn"),
  hotkeyHint: document.getElementById("hotkeyHint"),
  advancedMetricsInput: document.getElementById("advancedMetricsInput"),
  timelineLimit: document.getElementById("timelineLimit"),
  smoothTrendInput: document.getElementById("smoothTrendInput"),
  cards: document.getElementById("cards"),
  lineChart: document.getElementById("lineChart"),
  histChart: document.getElementById("histChart"),
  historyToggleBtn: document.getElementById("historyToggleBtn"),
  historyContent: document.getElementById("historyContent"),
  compareMode: document.getElementById("compareMode"),
  compareDateWrap: document.getElementById("compareDateWrap"),
  compareSessionWrap: document.getElementById("compareSessionWrap"),
  compareSessionSelect: document.getElementById("compareSessionSelect"),
  compareCards: document.getElementById("compareCards"),
  compareMeta: document.getElementById("compareMeta"),
  calendarPrevBtn: document.getElementById("calendarPrevBtn"),
  calendarNextBtn: document.getElementById("calendarNextBtn"),
  calendarMonthLabel: document.getElementById("calendarMonthLabel"),
  calendarGrid: document.getElementById("calendarGrid"),
  clearDataBtn: document.getElementById("clearDataBtn"),
  exportBtn: document.getElementById("exportBtn"),
  importInput: document.getElementById("importInput"),
  confirmModal: document.getElementById("confirmModal"),
  confirmClearBtn: document.getElementById("confirmClearBtn"),
  cancelClearBtn: document.getElementById("cancelClearBtn"),
  importSuccessModal: document.getElementById("importSuccessModal"),
  importSuccessCloseBtn: document.getElementById("importSuccessCloseBtn"),
};

const clampNumber = (value, min, max, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) ? Math.max(min, Math.min(max, num)) : fallback;
};

const pad = (value) => String(value).padStart(2, "0");
const localDateKey = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.valueOf())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const monthLabel = (year, month) => new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
const formatMs = (v) => (Number.isFinite(v) ? `${v.toFixed(1)} ms` : "-");
const formatPct = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}%` : "-");
const formatPx = (v) => (Number.isFinite(v) ? `${v.toFixed(1)} px` : "-");
const average = (values) => {
  const valid = values.filter(Number.isFinite);
  if (!valid.length) return NaN;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
};
const formatDurationMs = (value) => {
  if (!Number.isFinite(value)) return "-";
  const sec = Math.max(0, Math.round(value / 1000));
  const min = Math.floor(sec / 60);
  const rest = sec % 60;
  return `${min}:${String(rest).padStart(2, "0")}`;
};

function readUiSettings() {
  try {
    const raw = localStorage.getItem(UI_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function collectUiSettings() {
  return {
    durationSec: clampNumber(dom.durationInput.value, 5, 180, 30),
    targetSpeedPxS: clampNumber(dom.speedInput.value, 60, 1200, 320),
    targetSizePx: clampNumber(dom.sizeInput.value, 20, 140, 60),
    sampleIntervalMs: clampNumber(dom.sampleInput.value, 10, 100, 25),
    countdown: dom.countdownInput.checked,
    hotkeys: dom.hotkeysInput.checked,
    soundCue: dom.soundInput.checked,
    volumePct: clampNumber(dom.volumeInput.value, 0, 100, 50),
    settingsOpen: !dom.settingsContent.classList.contains("hidden"),
  };
}

function saveUiSettings() {
  try {
    localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(collectUiSettings()));
  } catch {
    // Ignore localStorage write failures.
  }
}

function applyUiSettings(settings) {
  if (!settings || typeof settings !== "object") return;
  if (settings.durationSec !== undefined) dom.durationInput.value = String(clampNumber(settings.durationSec, 5, 180, 30));
  if (settings.targetSpeedPxS !== undefined) dom.speedInput.value = String(clampNumber(settings.targetSpeedPxS, 60, 1200, 320));
  if (settings.targetSizePx !== undefined) dom.sizeInput.value = String(clampNumber(settings.targetSizePx, 20, 140, 60));
  if (settings.sampleIntervalMs !== undefined) dom.sampleInput.value = String(clampNumber(settings.sampleIntervalMs, 10, 100, 25));
  if (settings.countdown !== undefined) dom.countdownInput.checked = !!settings.countdown;
  if (settings.hotkeys !== undefined) dom.hotkeysInput.checked = !!settings.hotkeys;
  if (settings.soundCue !== undefined) dom.soundInput.checked = !!settings.soundCue;
  if (settings.volumePct !== undefined) dom.volumeInput.value = String(clampNumber(settings.volumePct, 0, 100, 50));
  if (settings.settingsOpen !== undefined) toggleSettingsPanel(!!settings.settingsOpen, false);
  updateVolumeLabel();
  updateSoundControlsVisibility();
}

function toggleSettingsPanel(explicitOpen, persist = true) {
  const shouldOpen = typeof explicitOpen === "boolean" ? explicitOpen : dom.settingsContent.classList.contains("hidden");
  dom.settingsContent.classList.toggle("hidden", !shouldOpen);
  dom.settingsToggleBtn.textContent = shouldOpen ? "Hide Settings" : "Show Settings";
  dom.settingsToggleBtn.setAttribute("aria-expanded", String(shouldOpen));
  if (persist) saveUiSettings();
}

function applyDefaultSettings() {
  dom.durationInput.value = "30";
  dom.speedInput.value = "320";
  dom.sizeInput.value = "60";
  dom.sampleInput.value = "25";
  dom.countdownInput.checked = true;
  dom.hotkeysInput.checked = true;
  dom.soundInput.checked = true;
  dom.volumeInput.value = "50";
  updateVolumeLabel();
  updateSoundControlsVisibility();
  updateHotkeyHint();
  saveUiSettings();
}

function validateSettings() {
  const settings = {
    durationSec: Number(dom.durationInput.value),
    targetSpeedPxS: Number(dom.speedInput.value),
    targetSizePx: Number(dom.sizeInput.value),
    sampleIntervalMs: Number(dom.sampleInput.value),
    countdown: dom.countdownInput.checked,
    hotkeys: dom.hotkeysInput.checked,
    soundCue: dom.soundInput.checked,
    audioVolume: Number(dom.volumeInput.value) / 100,
  };
  if (!Number.isFinite(settings.durationSec) || settings.durationSec < 5 || settings.durationSec > 180) return { error: "Run duration must be between 5 and 180 seconds." };
  if (!Number.isFinite(settings.targetSpeedPxS) || settings.targetSpeedPxS < 60 || settings.targetSpeedPxS > 1200) return { error: "Target speed must be between 60 and 1200 px/s." };
  if (!Number.isFinite(settings.targetSizePx) || settings.targetSizePx < 20 || settings.targetSizePx > 140) return { error: "Target size must be between 20 and 140 px." };
  if (!Number.isFinite(settings.sampleIntervalMs) || settings.sampleIntervalMs < 10 || settings.sampleIntervalMs > 100) return { error: "Sample interval must be between 10 and 100 ms." };
  if (!Number.isFinite(settings.audioVolume) || settings.audioVolume < 0 || settings.audioVolume > 1) return { error: "Volume must be between 0 and 100%." };
  return { settings };
}
function isAnyModalOpen() {
  return !dom.confirmModal.classList.contains("hidden") || !dom.importSuccessModal.classList.contains("hidden");
}

function clearRuntimeTimers() {
  clearInterval(appState.countdownTimer);
  appState.countdownTimer = null;
  if (appState.animationFrame) {
    cancelAnimationFrame(appState.animationFrame);
    appState.animationFrame = null;
  }
}

function updateHotkeyHint() {
  dom.hotkeyHint.textContent = dom.hotkeysInput.checked ? "Hotkeys: SPACE to start, ESC to abort run" : "Hotkeys disabled.";
}

function setSettingsDisabled(disabled) {
  [dom.durationInput, dom.speedInput, dom.sizeInput, dom.sampleInput, dom.countdownInput, dom.hotkeysInput, dom.soundInput, dom.volumeInput, dom.resetDefaultsBtn].forEach((entry) => {
    entry.disabled = disabled;
  });
}

function updateSoundControlsVisibility() {
  dom.soundControls.classList.toggle("hidden", !dom.soundInput.checked);
  if (!dom.soundInput.checked) {
    hideVolumeHint();
    setVolumePanelOpen(false);
  }
}

function updateVolumeLabel() {
  const value = clampNumber(dom.volumeInput.value, 0, 100, 50);
  dom.volumeValue.textContent = `${value}%`;
  const min = Number(dom.volumeInput.min) || 0;
  const max = Number(dom.volumeInput.max) || 100;
  const ratio = max > min ? (value - min) / (max - min) : 0;
  const thumb = 26;
  const sliderWidth = dom.volumeInput.clientWidth || 0;
  const x = ratio * Math.max(0, sliderWidth - thumb) + thumb / 2;
  dom.volumeValue.style.left = `${x}px`;
}

function hideVolumeHint() {
  clearTimeout(appState.volumeHintTimer);
  appState.volumeHintTimer = null;
  dom.volumeValue.classList.add("hidden");
}

function showVolumeHint() {
  clearTimeout(appState.volumeHintTimer);
  appState.volumeHintTimer = null;
  updateVolumeLabel();
  dom.volumeValue.classList.remove("hidden");
}

function scheduleVolumeHintHide(delayMs = 650) {
  clearTimeout(appState.volumeHintTimer);
  appState.volumeHintTimer = setTimeout(() => {
    appState.volumeHintTimer = null;
    dom.volumeValue.classList.add("hidden");
  }, delayMs);
}

function setVolumePanelOpen(open) {
  dom.soundControls?.classList.toggle("is-volume-open", open);
}

function clearVolumePanelHideTimer() {
  clearTimeout(appState.volumePanelHideTimer);
  appState.volumePanelHideTimer = null;
}

function scheduleVolumePanelClose(delayMs = 120) {
  clearVolumePanelHideTimer();
  appState.volumePanelHideTimer = setTimeout(() => {
    appState.volumePanelHideTimer = null;
    setVolumePanelOpen(false);
  }, delayMs);
}

function maybeCloseVolumePanel(delayMs = 120) {
  if (!dom.soundControls) {
    return;
  }
  const keepOpen = dom.soundControls.matches(":hover");
  if (!keepOpen) {
    scheduleVolumePanelClose(delayMs);
  }
}

function assetUrl(file) {
  return new URL(`../../assets/${file}`, window.location.href).toString();
}

function initSounds() {
  if (appState.audio.sounds || appState.audio.unavailable) return;
  try {
    appState.audio.sounds = {
      countdown: new Audio(assetUrl("countdown.wav")),
      start: new Audio(assetUrl("start.wav")),
      finish: new Audio(assetUrl("finish.wav")),
    };
    Object.values(appState.audio.sounds).forEach((audio) => {
      audio.preload = "auto";
    });
  } catch {
    appState.audio.unavailable = true;
  }
}

function playSound(name) {
  if (!appState.settings?.soundCue) return;
  initSounds();
  const audio = appState.audio.sounds?.[name];
  if (!audio) return;
  audio.volume = Math.max(0, Math.min(1, Number(appState.settings.audioVolume) || 0));
  audio.currentTime = 0;
  void audio.play().catch(() => {});
}

function syncRunState() {
  dom.abortRunBtn.classList.toggle("hidden", !appState.running);
  dom.abortRunBtn.disabled = !appState.running;
  document.body.classList.toggle("session-active", appState.running && appState.phase === "running");
}

function setArenaVisual(mode, title, subtitle) {
  dom.trackingArena.className = `tracking-arena ${mode}`;
  dom.zoneTitle.textContent = title;
  dom.zoneSubtitle.textContent = subtitle;
}

function setTargetVisible(visible) {
  dom.trackingTarget.classList.toggle("hidden", !visible);
}

function resetMetrics() {
  appState.metrics.sampleCount = 0;
  appState.metrics.scoreSum = 0;
  appState.metrics.onTargetCount = 0;
  appState.metrics.distanceSum = 0;
  appState.metrics.streakMs = 0;
  appState.metrics.bestStreakMs = 0;
}

function randomDirection(speed) {
  const angle = Math.random() * Math.PI * 2;
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function normalizeVector(x, y) {
  const len = Math.hypot(x, y);
  if (!Number.isFinite(len) || len < 0.0001) {
    return { x: 0, y: 0, len: 0 };
  }
  return { x: x / len, y: y / len, len };
}

function setRandomWaypoint(minX, maxX, minY, maxY, nowMs = performance.now()) {
  appState.target.waypointX = randomRange(minX, maxX);
  appState.target.waypointY = randomRange(minY, maxY);
  appState.target.nextRetargetAtMs = nowMs + randomRange(650, 1500);
}

function initializeTarget() {
  const rect = dom.trackingArena.getBoundingClientRect();
  const radius = appState.settings.targetSizePx / 2;
  const minX = radius + TARGET_PADDING;
  const maxX = Math.max(minX, rect.width - radius - TARGET_PADDING);
  const minY = radius + TARGET_PADDING;
  const maxY = Math.max(minY, rect.height - radius - TARGET_PADDING);
  const dir = randomDirection(appState.settings.targetSpeedPxS);

  appState.target.size = appState.settings.targetSizePx;
  appState.target.x = minX + Math.random() * Math.max(0, maxX - minX);
  appState.target.y = minY + Math.random() * Math.max(0, maxY - minY);
  appState.target.vx = dir.vx;
  appState.target.vy = dir.vy;
  appState.target.jitterPhaseX = Math.random() * Math.PI * 2;
  appState.target.jitterPhaseY = Math.random() * Math.PI * 2;
  setRandomWaypoint(minX, maxX, minY, maxY);
  renderTarget();
}

function renderTarget() {
  const size = appState.target.size;
  const radius = size / 2;
  dom.trackingTarget.style.width = `${size}px`;
  dom.trackingTarget.style.height = `${size}px`;
  dom.trackingTarget.style.left = `${appState.target.x - radius}px`;
  dom.trackingTarget.style.top = `${appState.target.y - radius}px`;
}

function updatePointerFromEvent(event) {
  const rect = dom.trackingArena.getBoundingClientRect();
  appState.pointer.x = clampNumber(event.clientX - rect.left, 0, rect.width, 0);
  appState.pointer.y = clampNumber(event.clientY - rect.top, 0, rect.height, 0);
  appState.pointer.initialized = true;
  renderTarget();
}

function sampleTracking(sampleMs) {
  const radius = appState.target.size / 2;
  let distance = radius * 3;
  if (appState.pointer.inside && appState.pointer.initialized) {
    distance = Math.hypot(appState.pointer.x - appState.target.x, appState.pointer.y - appState.target.y);
  }

  const score = Math.max(0, 1 - distance / (radius * 1.8));
  const onTarget = distance <= radius;

  appState.metrics.sampleCount += 1;
  appState.metrics.scoreSum += score;
  appState.metrics.distanceSum += distance;
  if (onTarget) {
    appState.metrics.onTargetCount += 1;
    appState.metrics.streakMs += sampleMs;
    appState.metrics.bestStreakMs = Math.max(appState.metrics.bestStreakMs, appState.metrics.streakMs);
  } else {
    appState.metrics.streakMs = 0;
  }
}

function buildRunSummary(runDurationMs) {
  const totalSamples = appState.metrics.sampleCount;
  if (!totalSamples) {
    return { sampleCount: 0, runDurationMs, avgAccuracyPct: 0, onTargetPct: 0, avgDistancePx: 0, bestStreakMs: 0 };
  }
  return {
    sampleCount: totalSamples,
    runDurationMs,
    avgAccuracyPct: (appState.metrics.scoreSum / totalSamples) * 100,
    onTargetPct: (appState.metrics.onTargetCount / totalSamples) * 100,
    avgDistancePx: appState.metrics.distanceSum / totalSamples,
    bestStreakMs: appState.metrics.bestStreakMs,
  };
}

function renderSessionSummary(run) {
  if (!run) {
    dom.sessionSummaryPanel.classList.add("hidden");
    dom.sessionSummaryMeta.textContent = "";
    dom.sessionSummaryCards.innerHTML = "";
    return;
  }

  const { summary, endedAt } = run;
  const cardsPrimary = [["Avg Accuracy", formatPct(summary.avgAccuracyPct)], ["On Target", formatPct(summary.onTargetPct)], ["Avg Distance", formatPx(summary.avgDistancePx)]];
  const cardsSecondary = [["Best Streak", formatMs(summary.bestStreakMs)], ["Samples", String(summary.sampleCount)], ["Duration", formatDurationMs(summary.runDurationMs)]];

  dom.sessionSummaryMeta.textContent = `Last run: ${new Date(endedAt).toLocaleString()}`;
  dom.sessionSummaryCards.innerHTML = `
    <div class="summary-card-group summary-card-group-primary">
      ${cardsPrimary.map(([k, v]) => `<article class="card summary-card is-primary"><div class="k">${k}</div><div class="v">${v}</div></article>`).join("")}
    </div>
    <div class="summary-card-group summary-card-group-secondary">
      ${cardsSecondary.map(([k, v]) => `<article class="card summary-card is-secondary"><div class="k">${k}</div><div class="v">${v}</div></article>`).join("")}
    </div>
  `;
  dom.sessionSummaryPanel.classList.remove("hidden");
}

function getRunsDesc() {
  const data = loadTrackingData();
  return [...data.runs].sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt));
}

function currentAccuracy() {
  if (!appState.metrics.sampleCount) return NaN;
  return (appState.metrics.scoreSum / appState.metrics.sampleCount) * 100;
}

function updateRunInfo() {
  // Live accuracy indicator was removed from the test area UI.
}

function updateTimerInfo(nowMs = performance.now()) {
  if (!appState.running || !appState.settings) {
    dom.timerInfo.textContent = "";
    return;
  }
  const elapsed = Math.max(0, nowMs - appState.runStartedAtMs);
  const total = appState.settings.durationSec * 1000;
  dom.timerInfo.textContent = `${formatDurationMs(elapsed)} / ${formatDurationMs(total)}`;
}

function moveTarget(dtSec, nowMs) {
  const rect = dom.trackingArena.getBoundingClientRect();
  const radius = appState.target.size / 2;
  const minX = radius + TARGET_PADDING;
  const maxX = Math.max(minX, rect.width - radius - TARGET_PADDING);
  const minY = radius + TARGET_PADDING;
  const maxY = Math.max(minY, rect.height - radius - TARGET_PADDING);
  const speed = appState.settings.targetSpeedPxS;
  const wobbleX = Math.sin(nowMs * 0.0032 + appState.target.jitterPhaseX);
  const wobbleY = Math.cos(nowMs * 0.0038 + appState.target.jitterPhaseY);
  const toWaypointX = appState.target.waypointX - appState.target.x;
  const toWaypointY = appState.target.waypointY - appState.target.y;
  const toWaypoint = normalizeVector(toWaypointX, toWaypointY);

  if (nowMs >= appState.target.nextRetargetAtMs || toWaypoint.len < radius * 0.9) {
    setRandomWaypoint(minX, maxX, minY, maxY, nowMs);
  }

  const edgeBand = Math.max(radius * 1.8, 70);
  const edgeRepelX =
    Math.max(0, (edgeBand - (appState.target.x - minX)) / edgeBand) -
    Math.max(0, (edgeBand - (maxX - appState.target.x)) / edgeBand);
  const edgeRepelY =
    Math.max(0, (edgeBand - (appState.target.y - minY)) / edgeBand) -
    Math.max(0, (edgeBand - (maxY - appState.target.y)) / edgeBand);

  const desiredDir = normalizeVector(
    toWaypoint.x * 0.95 + edgeRepelX * 1.3 + wobbleX * 0.45,
    toWaypoint.y * 0.95 + edgeRepelY * 1.3 + wobbleY * 0.45,
  );
  const fallback = normalizeVector(appState.target.vx, appState.target.vy);
  const finalDirX = desiredDir.len > 0 ? desiredDir.x : fallback.x || 1;
  const finalDirY = desiredDir.len > 0 ? desiredDir.y : fallback.y || 0;

  const desiredVx = finalDirX * speed;
  const desiredVy = finalDirY * speed;
  const turnBlend = Math.min(1, dtSec * 3.6);
  appState.target.vx += (desiredVx - appState.target.vx) * turnBlend;
  appState.target.vy += (desiredVy - appState.target.vy) * turnBlend;

  const currentSpeed = Math.hypot(appState.target.vx, appState.target.vy);
  const minSpeed = speed * 0.62;
  if (currentSpeed < minSpeed) {
    const n = normalizeVector(appState.target.vx, appState.target.vy);
    appState.target.vx = (n.x || finalDirX) * minSpeed;
    appState.target.vy = (n.y || finalDirY) * minSpeed;
  }

  appState.target.x += appState.target.vx * dtSec;
  appState.target.y += appState.target.vy * dtSec;

  let touchedWall = false;
  if (appState.target.x <= minX) {
    appState.target.x = minX;
    appState.target.vx = Math.abs(appState.target.vx) * 0.45;
    touchedWall = true;
  } else if (appState.target.x >= maxX) {
    appState.target.x = maxX;
    appState.target.vx = -Math.abs(appState.target.vx) * 0.45;
    touchedWall = true;
  }
  if (appState.target.y <= minY) {
    appState.target.y = minY;
    appState.target.vy = Math.abs(appState.target.vy) * 0.45;
    touchedWall = true;
  } else if (appState.target.y >= maxY) {
    appState.target.y = maxY;
    appState.target.vy = -Math.abs(appState.target.vy) * 0.45;
    touchedWall = true;
  }

  if (touchedWall) {
    setRandomWaypoint(minX, maxX, minY, maxY, nowMs);
  }
}

function finishRun(status = "completed") {
  if (!appState.running) return;

  const now = performance.now();
  const durationMs = appState.runStartedAtMs > 0 ? Math.max(0, now - appState.runStartedAtMs) : 0;
  clearRuntimeTimers();
  appState.running = false;
  appState.phase = "result";
  appState.endLockUntil = now + 900;
  syncRunState();
  setSettingsDisabled(false);
  updateRunInfo();
  updateTimerInfo();
  setTargetVisible(false);
  appState.target.prepared = false;

  if (status === "aborted") {
    setArenaVisual("result", "Run aborted", "Click to start a new run.");
    scheduleStatsRender();
    return;
  }

  playSound("finish");

  const run = addTrackingRun({
    id: appState.runId,
    startedAt: appState.runStartedIso,
    endedAt: new Date().toISOString(),
    settings: appState.settings,
    summary: buildRunSummary(durationMs),
  });
  renderSessionSummary(run || null);
  setArenaVisual("idle", "Run complete", "Click here to run again.");
  scheduleStatsRender();
}

function animateFrame(nowMs) {
  if (!appState.running) return;
  if (!appState.loop.lastFrameMs) appState.loop.lastFrameMs = nowMs;

  const dtMs = Math.max(0, nowMs - appState.loop.lastFrameMs);
  const dtSec = dtMs / 1000;
  appState.loop.lastFrameMs = nowMs;

  moveTarget(dtSec, nowMs);
  appState.loop.sampleAccumulatorMs += dtMs;
  while (appState.loop.sampleAccumulatorMs >= appState.settings.sampleIntervalMs) {
    appState.loop.sampleAccumulatorMs -= appState.settings.sampleIntervalMs;
    sampleTracking(appState.settings.sampleIntervalMs);
  }

  renderTarget();
  updateRunInfo();
  updateTimerInfo(nowMs);

  if (nowMs - appState.runStartedAtMs >= appState.settings.durationSec * 1000) {
    finishRun("completed");
    return;
  }

  appState.animationFrame = requestAnimationFrame(animateFrame);
}

function startRun() {
  if (appState.running || appState.phase === "countdown") return;

  const { settings, error } = validateSettings();
  dom.settingsError.textContent = error || "";
  if (error) return;

  appState.settings = settings;
  appState.runId = `run-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  appState.runStartedIso = new Date().toISOString();
  appState.runStartedAtMs = 0;
  appState.phase = settings.countdown ? "countdown" : "running";
  appState.running = true;
  appState.loop.lastFrameMs = 0;
  appState.loop.sampleAccumulatorMs = 0;
  appState.target.prepared = false;
  resetMetrics();
  setSettingsDisabled(true);
  syncRunState();
  dom.settingsError.textContent = "";
  renderSessionSummary(null);

  const begin = () => {
    appState.runStartedAtMs = performance.now();
    appState.phase = "running";
    syncRunState();
    setArenaVisual("ready", "Track!", "Keep your mouse on the moving target.");
    playSound("start");
    if (!appState.target.prepared) {
      setTargetVisible(true);
      initializeTarget();
      appState.target.prepared = true;
    }
    appState.animationFrame = requestAnimationFrame(animateFrame);
  };

  if (settings.countdown) {
    let count = 3;
    setTargetVisible(true);
    initializeTarget();
    appState.target.prepared = true;
    setArenaVisual("waiting", String(count), "Get ready...");
    playSound("countdown");
    appState.countdownTimer = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        clearInterval(appState.countdownTimer);
        appState.countdownTimer = null;
        begin();
        return;
      }
      setArenaVisual("waiting", String(count), "Get ready...");
      playSound("countdown");
    }, 1000);
    return;
  }

  begin();
}
function setActivePage(page) {
  const isTest = page === "test";
  appState.page = page;
  dom.pageTest.classList.toggle("hidden", !isTest);
  dom.pageStats.classList.toggle("hidden", isTest);
  dom.navTestBtn.classList.toggle("is-active", isTest);
  dom.navStatsBtn.classList.toggle("is-active", !isTest);
  dom.brandTitle.textContent = isTest ? "Tracking Accuracy" : "Statistics";
  if (!isTest) scheduleStatsRender();
}

function toggleHistory(explicitOpen) {
  const shouldOpen = typeof explicitOpen === "boolean" ? explicitOpen : dom.historyContent.classList.contains("hidden");
  dom.historyContent.classList.toggle("hidden", !shouldOpen);
  dom.historyToggleBtn.setAttribute("aria-expanded", String(shouldOpen));
  dom.historyToggleBtn.textContent = shouldOpen ? "Hide History" : "Show History";
  scheduleStatsRender();
}

function sessionDateKeys(runs) {
  const keys = new Set();
  runs.forEach((run) => {
    const key = localDateKey(run.endedAt);
    if (key) keys.add(key);
  });
  return keys;
}

function renderCalendar(runs) {
  if (!appState.calendarYear || !appState.calendarMonth) {
    const base = appState.compareDateKey ? new Date(appState.compareDateKey) : new Date();
    appState.calendarYear = base.getFullYear();
    appState.calendarMonth = base.getMonth() + 1;
  }

  const monthIndex = appState.calendarMonth - 1;
  dom.calendarMonthLabel.textContent = monthLabel(appState.calendarYear, monthIndex);

  const daysInMonth = new Date(appState.calendarYear, appState.calendarMonth, 0).getDate();
  const firstDay = new Date(appState.calendarYear, monthIndex, 1);
  const mondayIndex = (firstDay.getDay() + 6) % 7;
  const keys = sessionDateKeys(runs);
  const cells = [];

  for (let i = 0; i < mondayIndex; i += 1) {
    cells.push('<button class="cal-day is-empty" type="button" tabindex="-1" aria-hidden="true"></button>');
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${appState.calendarYear}-${pad(appState.calendarMonth)}-${pad(day)}`;
    const isSelected = key === appState.compareDateKey;
    const hasSession = keys.has(key);
    const classes = ["cal-day"];
    if (isSelected) classes.push("is-selected");
    if (hasSession) classes.push("has-session");
    cells.push(`<button class="${classes.join(" ")}" type="button" data-date="${key}">${day}</button>`);
  }

  dom.calendarGrid.innerHTML = cells.join("");
}

function aggregateRuns(runs) {
  const summaries = runs.map((run) => run.summary);
  return {
    totalRuns: runs.length,
    totalTimePlayedMs: summaries.reduce((sum, entry) => sum + (Number.isFinite(entry.runDurationMs) ? entry.runDurationMs : 0), 0),
    avgAccuracyPct: average(summaries.map((entry) => entry.avgAccuracyPct)),
    avgOnTargetPct: average(summaries.map((entry) => entry.onTargetPct)),
    avgDistancePx: average(summaries.map((entry) => entry.avgDistancePx)),
    bestStreakMs: Math.max(0, ...summaries.map((entry) => (Number.isFinite(entry.bestStreakMs) ? entry.bestStreakMs : 0))),
    avgTargetSizePx: average(runs.map((entry) => entry.settings.targetSizePx)),
    avgTargetSpeedPxS: average(runs.map((entry) => entry.settings.targetSpeedPxS)),
    totalSamples: summaries.reduce((sum, entry) => sum + (Number.isFinite(entry.sampleCount) ? entry.sampleCount : 0), 0),
  };
}

function renderStatsCards(runs) {
  if (!runs.length) {
    dom.cards.innerHTML = '<article class="empty-state">No run data yet. Complete at least one run.</article>';
    return;
  }

  const summary = aggregateRuns(runs);
  const primary = [
    ["Avg Accuracy", formatPct(summary.avgAccuracyPct)],
    ["Avg On Target", formatPct(summary.avgOnTargetPct)],
    ["Runs", String(summary.totalRuns)],
    ["Time Played", formatDurationMs(summary.totalTimePlayedMs)],
  ];
  const secondary = [];

  if (dom.advancedMetricsInput.checked) {
    secondary.push(["Avg Distance", formatPx(summary.avgDistancePx)]);
    secondary.push(["Best Streak", formatMs(summary.bestStreakMs)]);
  }

  const secondaryHtml = secondary.length
    ? `
      <div class="stats-card-group stats-card-group-secondary">
        ${secondary.map(([k, v]) => `<article class="card stats-card is-secondary"><div class="k">${k}</div><div class="v">${v}</div></article>`).join("")}
      </div>
    `
    : "";

  dom.cards.innerHTML = `
    <div class="stats-card-group stats-card-group-primary">
      ${primary.map(([k, v]) => `<article class="card stats-card is-primary"><div class="k">${k}</div><div class="v">${v}</div></article>`).join("")}
    </div>
    ${secondaryHtml}
  `;
}

function timelineValuesFromLimit(values) {
  const limit = dom.timelineLimit.value;
  if (limit === "all") return values;
  const max = Number.parseInt(limit, 10);
  if (!Number.isFinite(max) || max <= 0) return values;
  return values.slice(-max);
}

function renderComparison(runs) {
  const mode = dom.compareMode.value;
  dom.compareDateWrap.classList.toggle("hidden", mode !== "date");
  dom.compareSessionWrap.classList.toggle("hidden", mode !== "session");

  if (!runs.length) {
    dom.compareCards.innerHTML = '<article class="empty-state">No run data yet. Complete at least one run.</article>';
    dom.compareMeta.textContent = "";
    dom.compareSessionSelect.innerHTML = "";
    return;
  }

  const baseline = aggregateRuns(runs);
  let selection = [];
  let title = "";

  if (mode === "session") {
    dom.compareSessionSelect.innerHTML = runs.map((run) => `<option value="${run.id}">${new Date(run.endedAt).toLocaleString()}</option>`).join("");
    if (!appState.compareRunId || !runs.some((entry) => entry.id === appState.compareRunId)) appState.compareRunId = runs[0].id;
    dom.compareSessionSelect.value = appState.compareRunId;
    const selected = runs.find((entry) => entry.id === appState.compareRunId);
    if (selected) {
      selection = [selected];
      title = `Run ${new Date(selected.endedAt).toLocaleDateString()}`;
    }
  } else {
    if (!appState.compareDateKey) appState.compareDateKey = localDateKey(runs[0].endedAt);
    selection = runs.filter((run) => localDateKey(run.endedAt) === appState.compareDateKey);
    title = `Date ${appState.compareDateKey}`;
  }

  const selectedSummary = aggregateRuns(selection);
  dom.compareCards.innerHTML = [
    ["Avg Accuracy", formatPct(selectedSummary.avgAccuracyPct)],
    ["Avg On Target", formatPct(selectedSummary.avgOnTargetPct)],
    ["Avg Distance", formatPx(selectedSummary.avgDistancePx)],
    ["Best Streak", formatMs(selectedSummary.bestStreakMs)],
    ["Runs", String(selectedSummary.totalRuns)],
  ].map(([k, v]) => `<article class="card"><div class="k">${k}</div><div class="v">${v}</div></article>`).join("");

  dom.compareMeta.textContent = `${title} compared to all-time baseline (${formatPct(baseline.avgAccuracyPct)} accuracy).`;
}

function renderStats() {
  const runs = getRunsDesc();
  renderStatsCards(runs);

  const valuesChronological = [...runs].reverse().map((run) => run.summary.avgAccuracyPct).filter(Number.isFinite);
  drawLineChart(dom.lineChart, timelineValuesFromLimit(valuesChronological), {
    smoothTrend: dom.smoothTrendInput.checked,
    color: "#7aa6ff",
    unitSuffix: "%",
  });
  drawHistogram(dom.histChart, valuesChronological, { color: "#4d80ff", unitSuffix: "%" });

  if (dom.historyContent.classList.contains("hidden")) {
    dom.compareCards.innerHTML = '<article class="empty-state">History is collapsed. Open "Show History" to compare runs or dates.</article>';
    dom.compareMeta.textContent = "Choose a mode after opening History.";
  } else {
    renderComparison(runs);
    if (dom.compareMode.value === "date") renderCalendar(runs);
  }
}

function scheduleStatsRender() {
  if (appState.statsRenderQueued) return;
  appState.statsRenderQueued = true;
  requestAnimationFrame(() => {
    appState.statsRenderQueued = false;
    if (appState.page === "stats") renderStats();
  });
}

function openClearModal() {
  dom.confirmModal.classList.remove("hidden");
}

function closeClearModal() {
  dom.confirmModal.classList.add("hidden");
}

function openImportSuccessModal() {
  dom.importSuccessModal.classList.remove("hidden");
}

function closeImportSuccessModal() {
  dom.importSuccessModal.classList.add("hidden");
}

function exportJson() {
  const json = exportTrackingDataString();
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `reflexify-tracking-accuracy-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function importJson(file) {
  try {
    const text = await file.text();
    importTrackingDataString(text);
    appState.compareDateKey = "";
    appState.compareRunId = "";
    scheduleStatsRender();
    setArenaVisual("idle", "Import complete", "Saved tracking data loaded.");
    openImportSuccessModal();
  } catch {
    dom.settingsError.textContent = "Import failed: invalid JSON format.";
  }
}

function setFocusMode(enabled) {
  appState.focusMode = enabled;
  document.body.classList.toggle("focus-mode", enabled);
  dom.focusModeBtn.textContent = enabled ? "Exit Focus" : "Focus Mode";

  if (enabled) {
    if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    void document.documentElement.requestFullscreen().catch(() => {});
    return;
  }

  if (document.fullscreenElement && document.exitFullscreen) {
    void document.exitFullscreen().catch(() => {});
  }
}
function bindEvents() {
  dom.navTestBtn.addEventListener("click", () => setActivePage("test"));
  dom.navStatsBtn.addEventListener("click", () => {
    if (appState.running) finishRun("aborted");
    setActivePage("stats");
  });

  dom.focusModeBtn.addEventListener("click", () => setFocusMode(!appState.focusMode));
  dom.abortRunBtn.addEventListener("click", () => finishRun("aborted"));
  dom.trackingArena.addEventListener("pointerdown", () => {
    if (appState.page !== "test" || appState.running || appState.phase === "countdown" || isAnyModalOpen()) return;
    if (performance.now() < appState.endLockUntil) return;
    startRun();
  });

  dom.trackingArena.addEventListener("pointermove", updatePointerFromEvent);
  dom.trackingArena.addEventListener("pointerenter", (event) => {
    appState.pointer.inside = true;
    updatePointerFromEvent(event);
  });
  dom.trackingArena.addEventListener("pointerleave", () => {
    appState.pointer.inside = false;
  });

  [dom.durationInput, dom.speedInput, dom.sizeInput, dom.sampleInput, dom.countdownInput, dom.hotkeysInput, dom.soundInput, dom.volumeInput].forEach((entry) => {
    const eventName = entry.type === "checkbox" ? "change" : "input";
    entry.addEventListener(eventName, saveUiSettings);
  });
  dom.hotkeysInput.addEventListener("change", updateHotkeyHint);
  dom.soundInput.addEventListener("change", updateSoundControlsVisibility);
  dom.volumeInput.addEventListener("input", () => {
    showVolumeHint();
    saveUiSettings();
    scheduleVolumeHintHide();
  });
  dom.volumeInput.addEventListener("pointerdown", showVolumeHint);
  dom.volumeInput.addEventListener("pointerup", () => {
    scheduleVolumeHintHide(350);
    maybeCloseVolumePanel(160);
  });
  dom.volumeInput.addEventListener("blur", () => {
    hideVolumeHint();
    maybeCloseVolumePanel(120);
  });
  dom.volumeInput.addEventListener("keydown", showVolumeHint);
  dom.volumeInput.addEventListener("keyup", () => {
    scheduleVolumeHintHide(350);
    maybeCloseVolumePanel(180);
  });
  const openVolumePanel = () => {
    clearVolumePanelHideTimer();
    setVolumePanelOpen(true);
  };
  const closeVolumePanel = () => {
    scheduleVolumePanelClose(120);
  };
  dom.soundControls?.addEventListener("mouseenter", openVolumePanel);
  dom.soundControls?.addEventListener("mouseleave", closeVolumePanel);
  dom.volumeSliderPanel?.addEventListener("mouseenter", openVolumePanel);
  dom.volumeSliderPanel?.addEventListener("mouseleave", closeVolumePanel);
  dom.settingsToggleBtn.addEventListener("click", () => toggleSettingsPanel());
  dom.resetDefaultsBtn.addEventListener("click", applyDefaultSettings);

  dom.advancedMetricsInput.addEventListener("change", scheduleStatsRender);
  dom.timelineLimit.addEventListener("change", scheduleStatsRender);
  dom.smoothTrendInput.addEventListener("change", scheduleStatsRender);
  dom.historyToggleBtn.addEventListener("click", () => toggleHistory());
  dom.compareMode.addEventListener("change", scheduleStatsRender);
  dom.compareSessionSelect.addEventListener("change", () => {
    appState.compareRunId = dom.compareSessionSelect.value || "";
    scheduleStatsRender();
  });

  dom.calendarPrevBtn.addEventListener("click", () => {
    appState.calendarMonth -= 1;
    if (appState.calendarMonth < 1) {
      appState.calendarMonth = 12;
      appState.calendarYear -= 1;
    }
    scheduleStatsRender();
  });
  dom.calendarNextBtn.addEventListener("click", () => {
    appState.calendarMonth += 1;
    if (appState.calendarMonth > 12) {
      appState.calendarMonth = 1;
      appState.calendarYear += 1;
    }
    scheduleStatsRender();
  });
  dom.calendarGrid.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const key = target.dataset.date;
    if (!key) return;
    appState.compareDateKey = key;
    scheduleStatsRender();
  });

  dom.clearDataBtn.addEventListener("click", openClearModal);
  dom.cancelClearBtn.addEventListener("click", closeClearModal);
  dom.confirmClearBtn.addEventListener("click", () => {
    clearTrackingData();
    closeClearModal();
    renderSessionSummary(null);
    scheduleStatsRender();
  });
  dom.importSuccessCloseBtn.addEventListener("click", closeImportSuccessModal);

  dom.exportBtn.addEventListener("click", exportJson);
  dom.importInput.addEventListener("change", () => {
    const file = dom.importInput.files?.[0];
    if (!file) return;
    importJson(file);
    dom.importInput.value = "";
  });

  document.addEventListener("keydown", (event) => {
    if (event.code === "Escape") {
      if (!dom.confirmModal.classList.contains("hidden")) {
        closeClearModal();
        return;
      }
      if (!dom.importSuccessModal.classList.contains("hidden")) {
        closeImportSuccessModal();
        return;
      }
      if (appState.page === "test" && appState.running) finishRun("aborted");
      return;
    }

    if (!dom.hotkeysInput.checked || appState.page !== "test" || isAnyModalOpen()) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (!appState.running) startRun();
    }
  });

  dom.confirmModal.addEventListener("click", (event) => {
    if (event.target === dom.confirmModal) closeClearModal();
  });
  dom.importSuccessModal.addEventListener("click", (event) => {
    if (event.target === dom.importSuccessModal) closeImportSuccessModal();
  });

  window.addEventListener("resize", () => {
    if (appState.running) initializeTarget();
    if (appState.page === "stats") scheduleStatsRender();
  });

  window.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    if (appState.focusMode !== active) {
      appState.focusMode = active;
      document.body.classList.toggle("focus-mode", active);
      dom.focusModeBtn.textContent = active ? "Exit Focus" : "Focus Mode";
    }
  });
}

async function init() {
  const now = new Date();
  appState.calendarYear = now.getFullYear();
  appState.calendarMonth = now.getMonth() + 1;

  await initTrackingStorage();
  applyUiSettings(readUiSettings());
  initSounds();
  updateVolumeLabel();
  updateSoundControlsVisibility();
  updateHotkeyHint();
  bindEvents();
  toggleHistory(false);
  setTargetVisible(false);
  setArenaVisual("idle", "Ready", "Click here to start a run.");
  updateRunInfo();
  updateTimerInfo();
  syncRunState();
  setActivePage("test");

  const runs = getRunsDesc();
  if (runs.length) renderSessionSummary(runs[0]);
}

void init();
