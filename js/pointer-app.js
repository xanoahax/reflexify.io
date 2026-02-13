import { drawHistogram, drawLineChart } from "./charts.js";
import {
  addPointerRun,
  clearPointerData,
  exportPointerDataString,
  importPointerDataString,
  initPointerStorage,
  loadPointerData,
} from "./pointer-storage.js";

const UI_SETTINGS_KEY = "pointer-accuracy-ui-settings-v1";

const appState = {
  page: "test",
  phase: "idle",
  running: false,
  focusMode: false,
  runStartedAt: 0,
  runStartedIso: "",
  runTimerStartedAt: 0,
  runId: "",
  targetsSpawned: 0,
  hits: 0,
  misses: 0,
  hitTimes: [],
  hitStamps: [],
  spawnDelayTotalMs: 0,
  gridPositions: [],
  gridCooldownTimers: [],
  runDeadlineTimer: null,
  spawnTimer: null,
  timedSpawnTimer: null,
  countdownTimer: null,
  autoRunTimer: null,
  missFlashTimer: null,
  currentTargetIndex: 0,
  lastRunId: "",
  compareDateKey: "",
  compareRunId: "",
  calendarYear: 0,
  calendarMonth: 0,
  statsRenderQueued: false,
  settings: null,
  audio: {
    ctx: null,
    unavailable: false,
    sounds: null,
  },
  volumeHintTimer: null,
  volumePanelHideTimer: null,
  endLockUntil: 0,
};

const dom = {
  brandTitle: document.getElementById("brandTitle"),
  pageLead: document.getElementById("pageLead"),
  navTestBtn: document.getElementById("navTestBtn"),
  navStatsBtn: document.getElementById("navStatsBtn"),
  pageTest: document.getElementById("pageTest"),
  pageStats: document.getElementById("pageStats"),
  settingsError: document.getElementById("settingsError"),
  hotkeyHint: document.getElementById("hotkeyHint"),
  focusModeBtn: document.getElementById("focusModeBtn"),
  abortRunBtn: document.getElementById("abortRunBtn"),
  aimArena: document.getElementById("aimArena"),
  aimTargetsLayer: document.getElementById("aimTargetsLayer"),
  zoneTitle: document.getElementById("zoneTitle"),
  zoneSubtitle: document.getElementById("zoneSubtitle"),
  runInfo: document.getElementById("runInfo"),
  timerInfo: document.getElementById("timerInfo"),
  sessionSummaryPanel: document.getElementById("sessionSummaryPanel"),
  sessionSummaryMeta: document.getElementById("sessionSummaryMeta"),
  sessionSummaryCards: document.getElementById("sessionSummaryCards"),
  settingsToggleBtn: document.getElementById("settingsToggleBtn"),
  settingsContent: document.getElementById("settingsContent"),
  modeInput: document.getElementById("modeInput"),
  classicSettingsGroup: document.getElementById("classicSettingsGroup"),
  gridSettingsGroup: document.getElementById("gridSettingsGroup"),
  timedSettingsGroup: document.getElementById("timedSettingsGroup"),
  targetCountInput: document.getElementById("targetCountInput"),
  runDurationInput: document.getElementById("runDurationInput"),
  timedSpawnInput: document.getElementById("timedSpawnInput"),
  targetSizeInput: document.getElementById("targetSizeInput"),
  delayMinInput: document.getElementById("delayMinInput"),
  delayMaxInput: document.getElementById("delayMaxInput"),
  gridRowsInput: document.getElementById("gridRowsInput"),
  gridColsInput: document.getElementById("gridColsInput"),
  gridPaddingInput: document.getElementById("gridPaddingInput"),
  gridDurationInput: document.getElementById("gridDurationInput"),
  gridCooldownInput: document.getElementById("gridCooldownInput"),
  countdownInput: document.getElementById("countdownInput"),
  soundInput: document.getElementById("soundInput"),
  soundControls: document.getElementById("soundControls"),
  volumeSliderPanel: document.getElementById("volumeSliderPanel"),
  volumeInput: document.getElementById("volumeInput"),
  volumeValue: document.getElementById("volumeValue"),
  hotkeysInput: document.getElementById("hotkeysInput"),
  resetDefaultsBtn: document.getElementById("resetDefaultsBtn"),
  statsScope: document.getElementById("statsScope"),
  timelineLimit: document.getElementById("timelineLimit"),
  advancedMetricsInput: document.getElementById("advancedMetricsInput"),
  smoothTrendInput: document.getElementById("smoothTrendInput"),
  cards: document.getElementById("cards"),
  distributionTitle: document.getElementById("distributionTitle"),
  timelineTitle: document.getElementById("timelineTitle"),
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

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, num));
}

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `run-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatMs(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)} ms` : "-";
}

function formatPct(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : "-";
}

function formatDurationMs(value) {
  if (!Number.isFinite(value)) {
    return "-";
  }
  const sec = Math.max(0, Math.round(value / 1000));
  const min = Math.floor(sec / 60);
  const rest = sec % 60;
  return `${min}:${String(rest).padStart(2, "0")}`;
}

function formatPx(value) {
  return Number.isFinite(value) && value > 0 ? `${Math.round(value)} px` : "-";
}

function updateVolumeLabel() {
  const value = Math.max(0, Math.min(100, Number(dom.volumeInput.value) || 0));
  dom.volumeValue.textContent = `${value}%`;
  const min = Number(dom.volumeInput.min) || 0;
  const max = Number(dom.volumeInput.max) || 100;
  const ratio = max > min ? (value - min) / (max - min) : 0;
  const thumb = 26;
  const sliderWidth = dom.volumeInput.clientWidth || 0;
  const x = ratio * Math.max(0, sliderWidth - thumb) + thumb / 2;
  dom.volumeValue.style.left = `${x}px`;
}

function updateSoundControlsVisibility() {
  dom.soundControls.classList.toggle("hidden", !dom.soundInput.checked);
  if (!dom.soundInput.checked) {
    dom.volumeValue.classList.add("hidden");
    setVolumePanelOpen(false);
  }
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


function pad(value) {
  return String(value).padStart(2, "0");
}

function localDateKey(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.valueOf())) {
    return "";
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function monthLabel(year, monthZeroBased) {
  const date = new Date(year, monthZeroBased, 1);
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function average(values) {
  if (!values.length) {
    return NaN;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function percentile(values, pct) {
  if (!values.length) {
    return NaN;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.min(sorted.length - 1, Math.round((pct / 100) * (sorted.length - 1))));
  return sorted[index];
}

function median(values) {
  return percentile(values, 50);
}

function assetUrl(file) {
  return new URL(`../../assets/${file}`, window.location.href).toString();
}

function initSounds() {
  if (appState.audio.sounds || appState.audio.unavailable) {
    return;
  }
  try {
    appState.audio.sounds = {
      countdown: new Audio(assetUrl("countdown.wav")),
      start: new Audio(assetUrl("start.wav")),
      hit: new Audio(assetUrl("hit.wav")),
      finish: new Audio(assetUrl("finish.wav")),
      anticheat: new Audio(assetUrl("anticheat.wav")),
    };
    Object.values(appState.audio.sounds).forEach((audio) => {
      audio.preload = "auto";
    });
  } catch {
    appState.audio.unavailable = true;
  }
}

function playSound(name) {
  if (!appState.settings?.soundCue) {
    return;
  }
  initSounds();
  const audio = appState.audio.sounds?.[name];
  if (!audio) {
    return;
  }
  const fallbackVolume = Number(dom.volumeInput?.value) / 100;
  const volumeSource = Number.isFinite(appState.settings?.audioVolume) ? appState.settings.audioVolume : fallbackVolume;
  audio.volume = Math.max(0, Math.min(1, Number(volumeSource) || 0));
  audio.currentTime = 0;
  void audio.play().catch(() => {});
}

function updateModeVisibility() {
  const mode = dom.modeInput.value;
  const isTimed = mode === "timed";
  const isGrid = mode === "grid";
  dom.classicSettingsGroup.classList.toggle("hidden", isTimed || isGrid);
  dom.timedSettingsGroup.classList.toggle("hidden", !isTimed);
  dom.gridSettingsGroup?.classList.toggle("hidden", !isGrid);
  dom.aimArena?.classList.toggle("grid-mode", isGrid);
  document.body.dataset.pointerMode = mode;
  if (!isGrid) {
    dom.aimArena?.style.removeProperty("--grid-cell");
    dom.aimArena?.style.removeProperty("--grid-start-x");
    dom.aimArena?.style.removeProperty("--grid-start-y");
  }
}

function updateDelayInputsState() {
  if (dom.modeInput.value !== "classic") {
    dom.delayMinInput.disabled = true;
    dom.delayMaxInput.disabled = true;
    return;
  }
  dom.delayMinInput.disabled = false;
  dom.delayMaxInput.disabled = false;
}

function collectUiSettings() {
  return {
    mode: dom.modeInput.value,
    targetCount: clampNumber(dom.targetCountInput.value, 5, 200, 30),
    runDurationSec: clampNumber(dom.runDurationInput.value, 5, 300, 30),
    timedSpawnIntervalMs: clampNumber(dom.timedSpawnInput.value, 120, 3000, 450),
    targetSizePx: clampNumber(dom.targetSizeInput.value, 16, 120, 60),
    spawnDelayMinMs: clampNumber(dom.delayMinInput.value, 0, 10000, 250),
    spawnDelayMaxMs: clampNumber(dom.delayMaxInput.value, 0, 12000, 450),
    gridRows: clampNumber(dom.gridRowsInput?.value, 2, 8, 3),
    gridCols: clampNumber(dom.gridColsInput?.value, 2, 8, 3),
    gridPaddingPx: clampNumber(dom.gridPaddingInput?.value, 0, 60, 16),
    gridDurationSec: clampNumber(dom.gridDurationInput?.value, 5, 120, 30),
    gridCooldownMs: clampNumber(dom.gridCooldownInput?.value, 50, 1500, 350),
    countdown: dom.countdownInput.checked,
    soundCue: dom.soundInput.checked,
    volumePct: clampNumber(dom.volumeInput.value, 0, 100, 50),
    hotkeys: dom.hotkeysInput.checked,
    settingsOpen: !dom.settingsContent.classList.contains("hidden"),
  };
}

function saveUiSettings() {
  try {
    localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(collectUiSettings()));
  } catch {
    // Ignore storage write failures.
  }
  updateRunInfoFromUi();
  updateGridBackgroundFromUi();
}

function toggleSettingsPanel(explicitOpen, persist = true) {
  const shouldOpen =
    typeof explicitOpen === "boolean" ? explicitOpen : dom.settingsContent.classList.contains("hidden");
  dom.settingsContent.classList.toggle("hidden", !shouldOpen);
  dom.settingsToggleBtn.textContent = shouldOpen ? "Hide Settings" : "Show Settings";
  dom.settingsToggleBtn.setAttribute("aria-expanded", String(shouldOpen));
  if (persist) {
    saveUiSettings();
  }
}

function applyUiSettings(settings) {
  if (!settings || typeof settings !== "object") {
    return;
  }
  if (settings.mode) dom.modeInput.value = settings.mode;
  if (settings.targetCount !== undefined) dom.targetCountInput.value = String(clampNumber(settings.targetCount, 5, 200, 30));
  if (settings.runDurationSec !== undefined) dom.runDurationInput.value = String(clampNumber(settings.runDurationSec, 5, 300, 30));
  if (settings.timedSpawnIntervalMs !== undefined) dom.timedSpawnInput.value = String(clampNumber(settings.timedSpawnIntervalMs, 120, 3000, 450));
  if (settings.targetSizePx !== undefined) dom.targetSizeInput.value = String(clampNumber(settings.targetSizePx, 16, 120, 60));
  if (settings.spawnDelayMinMs !== undefined) dom.delayMinInput.value = String(clampNumber(settings.spawnDelayMinMs, 0, 10000, 250));
  if (settings.spawnDelayMaxMs !== undefined) dom.delayMaxInput.value = String(clampNumber(settings.spawnDelayMaxMs, 0, 12000, 450));
  if (settings.gridRows !== undefined && dom.gridRowsInput) dom.gridRowsInput.value = String(clampNumber(settings.gridRows, 2, 8, 3));
  if (settings.gridCols !== undefined && dom.gridColsInput) dom.gridColsInput.value = String(clampNumber(settings.gridCols, 2, 8, 3));
  if (settings.gridPaddingPx !== undefined && dom.gridPaddingInput) dom.gridPaddingInput.value = String(clampNumber(settings.gridPaddingPx, 0, 60, 16));
  if (settings.gridDurationSec !== undefined && dom.gridDurationInput) dom.gridDurationInput.value = String(clampNumber(settings.gridDurationSec, 5, 120, 30));
  if (settings.gridCooldownMs !== undefined && dom.gridCooldownInput) dom.gridCooldownInput.value = String(clampNumber(settings.gridCooldownMs, 50, 1500, 350));
  if (settings.countdown !== undefined) dom.countdownInput.checked = !!settings.countdown;
  if (settings.soundCue !== undefined) dom.soundInput.checked = !!settings.soundCue;
  if (settings.volumePct !== undefined) dom.volumeInput.value = String(clampNumber(settings.volumePct, 0, 100, 50));
  if (settings.hotkeys !== undefined) dom.hotkeysInput.checked = !!settings.hotkeys;
  if (settings.settingsOpen !== undefined) toggleSettingsPanel(!!settings.settingsOpen, false);
  updateModeVisibility();
  updateDelayInputsState();
  updateVolumeLabel();
  updateSoundControlsVisibility();
  updateGridBackgroundFromUi();
}

function readUiSettings() {
  try {
    const raw = localStorage.getItem(UI_SETTINGS_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function applyDefaultSettings() {
  dom.targetCountInput.value = "30";
  dom.runDurationInput.value = "30";
  dom.timedSpawnInput.value = "450";
  dom.targetSizeInput.value = "60";
  dom.delayMinInput.value = "250";
  dom.delayMaxInput.value = "450";
  if (dom.gridRowsInput) dom.gridRowsInput.value = "3";
  if (dom.gridColsInput) dom.gridColsInput.value = "3";
  if (dom.gridPaddingInput) dom.gridPaddingInput.value = "60";
  if (dom.gridDurationInput) dom.gridDurationInput.value = "30";
  if (dom.gridCooldownInput) dom.gridCooldownInput.value = "450";
  dom.countdownInput.checked = true;
  dom.soundInput.checked = true;
  dom.volumeInput.value = "50";
  dom.hotkeysInput.checked = true;
  updateModeVisibility();
  updateDelayInputsState();
  updateVolumeLabel();
  updateSoundControlsVisibility();
  updateHotkeyHint();
  saveUiSettings();
}

function updateHotkeyHint() {
  dom.hotkeyHint.textContent = dom.hotkeysInput.checked
    ? "Hotkeys: SPACE to start, ESC to abort run"
    : "Hotkeys disabled.";
}

function updateRunInfoFromUi() {
  if (appState.running) {
    return;
  }
  const mode = dom.modeInput.value;
  if (mode === "timed") {
    dom.runInfo.textContent = "Hits 0 / Misses 0";
    return;
  }
  if (mode === "grid") {
    dom.runInfo.textContent = "Hits 0 / Misses 0";
    return;
  }
  const count = clampNumber(dom.targetCountInput.value, 5, 200, 30);
  dom.runInfo.textContent = `Target 1 / ${count}`;
}

function updateGridBackgroundFromUi() {
  if (dom.modeInput.value !== "grid") {
    return;
  }
  const previewSettings = collectUiSettings();
  buildGridPositions(previewSettings);
}

function refreshGridLayout() {
  const isGridMode = (appState.settings?.mode === "grid" && appState.running) || dom.modeInput.value === "grid";
  if (!isGridMode) {
    return;
  }

  const sourceSettings = appState.settings?.mode === "grid" ? appState.settings : collectUiSettings();
  const grid = buildGridPositions(sourceSettings);
  if (grid.error) {
    return;
  }

  if (appState.settings?.mode === "grid" && appState.running) {
    appState.gridPositions = grid.positions || [];
    dom.aimTargetsLayer.querySelectorAll(".aim-target").forEach((target) => {
      const idx = Number.parseInt(target.dataset.gridIndex || "", 10);
      if (!Number.isFinite(idx)) {
        return;
      }
      const pos = appState.gridPositions[idx];
      if (!pos) {
        return;
      }
      target.style.left = `${pos.x}px`;
      target.style.top = `${pos.y}px`;
    });
  }
}

function setActivePage(page) {
  const isTest = page === "test";
  appState.page = page;
  dom.pageTest.classList.toggle("hidden", !isTest);
  dom.pageStats.classList.toggle("hidden", isTest);
  dom.navTestBtn.classList.toggle("is-active", isTest);
  dom.navStatsBtn.classList.toggle("is-active", !isTest);
  dom.brandTitle.textContent = isTest ? "Pointer Accuracy" : "Statistics";
  if (dom.pageLead) {
    dom.pageLead.textContent = isTest
      ? "Hit targets as fast and clean as possible."
      : "Review run trends, accuracy and long-term consistency.";
  }

  if (!isTest) {
    scheduleStatsRender();
  }
}

function setArenaVisual(mode, title, subtitle) {
  const isGrid = appState.settings?.mode === "grid" || dom.modeInput?.value === "grid";
  dom.aimArena.className = `aim-arena ${mode}${isGrid ? " grid-mode" : ""}`;
  dom.zoneTitle.textContent = title;
  dom.zoneSubtitle.textContent = subtitle;
}

function toggleHistory(explicitOpen) {
  if (!dom.historyContent || !dom.historyToggleBtn) {
    return;
  }
  const shouldOpen =
    typeof explicitOpen === "boolean" ? explicitOpen : dom.historyContent.classList.contains("hidden");
  dom.historyContent.classList.toggle("hidden", !shouldOpen);
  dom.historyToggleBtn.setAttribute("aria-expanded", String(shouldOpen));
  dom.historyToggleBtn.textContent = shouldOpen ? "Hide History" : "Show History";
  scheduleStatsRender();
}

function openImportSuccessModal() {
  if (!dom.importSuccessModal) {
    return;
  }
  dom.importSuccessModal.classList.remove("hidden");
}

function closeImportSuccessModal() {
  if (!dom.importSuccessModal) {
    return;
  }
  dom.importSuccessModal.classList.add("hidden");
}

function syncRunState() {
  dom.abortRunBtn.classList.toggle("hidden", !appState.running);
  document.body.classList.toggle("session-active", appState.running && appState.runStartedAt > 0);
}

function clearTimers() {
  clearTimeout(appState.runDeadlineTimer);
  clearTimeout(appState.spawnTimer);
  clearInterval(appState.timedSpawnTimer);
  clearInterval(appState.countdownTimer);
  clearTimeout(appState.autoRunTimer);
  clearTimeout(appState.missFlashTimer);
  clearTimeout(appState.volumeHintTimer);
  clearTimeout(appState.volumePanelHideTimer);
  appState.gridCooldownTimers.forEach((timer) => clearTimeout(timer));
  appState.gridCooldownTimers = [];
  appState.runDeadlineTimer = null;
  appState.spawnTimer = null;
  appState.timedSpawnTimer = null;
  appState.countdownTimer = null;
  appState.autoRunTimer = null;
  appState.missFlashTimer = null;
  appState.volumeHintTimer = null;
  appState.volumePanelHideTimer = null;
}

function clearTargets() {
  dom.aimTargetsLayer.innerHTML = "";
}

function updateRunProgress() {
  if (appState.settings?.mode === "timed") {
    dom.runInfo.textContent = `Hits ${appState.hits} / Misses ${appState.misses}`;
    return;
  }
  if (appState.settings?.mode === "grid") {
    dom.runInfo.textContent = `Hits ${appState.hits} / Misses ${appState.misses}`;
    return;
  } else {
    dom.runInfo.textContent = `Target ${Math.min(appState.hits + 1, appState.settings?.targetCount || 0)} / ${appState.settings?.targetCount || 0}`;
  }
}

function updateTimerInfo() {
  if (!appState.running || (appState.settings?.mode !== "timed" && appState.settings?.mode !== "grid")) {
    dom.timerInfo.textContent = "";
    return;
  }
  if (appState.runTimerStartedAt <= 0) {
    const durationMs =
      appState.settings?.mode === "grid"
        ? appState.settings.gridDurationSec * 1000
        : appState.settings.runDurationSec * 1000;
    dom.timerInfo.textContent = `Remaining ${formatDurationMs(durationMs)}`;
    return;
  }
  const elapsedMs = performance.now() - appState.runTimerStartedAt;
  const totalMs =
    appState.settings?.mode === "grid"
      ? appState.settings.gridDurationSec * 1000
      : appState.settings.runDurationSec * 1000;
  const remainMs = Math.max(0, totalMs - elapsedMs);
  dom.timerInfo.textContent = `Remaining ${formatDurationMs(remainMs)}`;
}

function randomDelay(min, max) {
  if (max <= min) {
    return min;
  }
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomTargetPosition(size) {
  const arenaRect = dom.aimArena.getBoundingClientRect();
  const padding = 16;
  const maxX = Math.max(padding, arenaRect.width - size - padding);
  const maxY = Math.max(padding, arenaRect.height - size - padding);
  return {
    x: randomDelay(padding, Math.floor(maxX)),
    y: randomDelay(padding, Math.floor(maxY)),
  };
}

function buildGridPositions(settings) {
  const arenaRect = dom.aimTargetsLayer?.getBoundingClientRect?.() || dom.aimArena.getBoundingClientRect();
  const rows = Math.max(1, settings.gridRows || 1);
  const cols = Math.max(1, settings.gridCols || 1);
  const size = settings.targetSizePx;
  const extraGap = Math.max(0, settings.gridPaddingPx || 0);
  const baseGap = Math.max(4, Math.round(size * 0.2));
  const gap = baseGap + extraGap;
  const gridW = cols * size + Math.max(0, cols - 1) * gap;
  const gridH = rows * size + Math.max(0, rows - 1) * gap;
  const availW = Math.max(0, arenaRect.width);
  const availH = Math.max(0, arenaRect.height);

  if (!Number.isFinite(availW) || !Number.isFinite(availH) || availW <= 0 || availH <= 0) {
    return { error: "Arena size not ready. Resize the window and try again." };
  }
  if (gridW > availW || gridH > availH) {
    return { error: "Grid too dense for current arena size or target size." };
  }

  const startX = (availW - gridW) / 2;
  const startY = (availH - gridH) / 2;
  const cell = size + gap;
  if (dom.aimArena) {
    dom.aimArena.style.setProperty("--grid-cell", `${Math.round(cell)}px`);
    dom.aimArena.style.setProperty("--grid-start-x", `${Math.round(startX)}px`);
    dom.aimArena.style.setProperty("--grid-start-y", `${Math.round(startY)}px`);
    dom.aimArena.style.setProperty("--grid-target-size", `${Math.round(size)}px`);
  }
  const positions = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = Math.round(startX + c * (size + gap));
      const y = Math.round(startY + r * (size + gap));
      positions.push({ x, y });
    }
  }

  return { positions };
}

function spawnTarget(position) {
  if (!appState.running) {
    return null;
  }
  const size = appState.settings.targetSizePx;
  const { x, y } = position || randomTargetPosition(size);
  const target = document.createElement("button");
  target.type = "button";
  target.className = "aim-target";
  target.setAttribute("aria-label", "Target");
  target.dataset.spawnedAt = String(performance.now());
  target.style.width = `${size}px`;
  target.style.height = `${size}px`;
  target.style.left = `${x}px`;
  target.style.top = `${y}px`;
  dom.aimTargetsLayer.appendChild(target);

  appState.targetsSpawned += 1;
  appState.phase = "target-active";
  setArenaVisual("ready", "Target Live", "Hit the target.");
  updateRunProgress();
  return target;
}

function scheduleNextClassicTarget() {
  if (!appState.running) {
    return;
  }

  clearTargets();
  appState.phase = "spawning";
  setArenaVisual("waiting", "Waiting...", "Next target incoming.");

  const delayMs = randomDelay(appState.settings.spawnDelayMinMs, appState.settings.spawnDelayMaxMs);
  appState.spawnDelayTotalMs += delayMs;
  appState.spawnTimer = setTimeout(() => {
    appState.spawnTimer = null;
    spawnTarget();
  }, delayMs);
}

function spawnGridTarget(positionIndex) {
  const position = appState.gridPositions[positionIndex];
  if (!position) {
    return;
  }
  const target = spawnTarget(position);
  if (target) {
    target.dataset.gridIndex = String(positionIndex);
  }
}

function beginGridSpawning() {
  if (!appState.running) {
    return;
  }
  clearTargets();
  appState.phase = "target-active";
  setArenaVisual("ready", "Targets Live", "Clear the grid.");
  const desiredActive = appState.gridPositions.length;
  for (let i = 0; i < desiredActive; i += 1) {
    spawnGridTarget(i);
  }
  updateRunProgress();
}

function scheduleGridRespawn(positionIndex) {
  const cooldownMs = clampNumber(appState.settings?.gridCooldownMs, 0, 3000, 350);
  const timer = setTimeout(() => {
    appState.gridCooldownTimers = appState.gridCooldownTimers.filter((entry) => entry !== timer);
    if (!appState.running || appState.settings?.mode !== "grid") {
      return;
    }
    spawnGridTarget(positionIndex);
  }, cooldownMs);
  appState.gridCooldownTimers.push(timer);
}

function beginTimedSpawning() {
  if (!appState.running) {
    return;
  }
  clearTargets();
  appState.phase = "target-active";
  const maxActiveTargets = 8;
  const spawnIfNeeded = () => {
    if (!appState.running || appState.settings.mode !== "timed") {
      return;
    }
    if (dom.aimTargetsLayer.childElementCount >= maxActiveTargets) {
      return;
    }
    spawnTarget();
  };
  spawnIfNeeded();
  appState.timedSpawnTimer = setInterval(spawnIfNeeded, appState.settings.timedSpawnIntervalMs);
}

function computeSummary() {
  const totalAttempts = appState.hits + appState.misses;
  const accuracy = totalAttempts ? (appState.hits / totalAttempts) * 100 : 0;
  const runDurationMs = Math.max(0, performance.now() - appState.runStartedAt);
  const avgHitMsRaw = average(appState.hitTimes);
  const bestHitMs = appState.hitTimes.length ? Math.min(...appState.hitTimes) : NaN;
  const medianHitMs = median(appState.hitTimes);
  const activeAimTimeMs = appState.hitTimes.reduce((sum, value) => sum + value, 0);
  const durationSecForTps = Math.max(0.001, runDurationMs / 1000);
  const tps = appState.hits / durationSecForTps;
  const hitIntervals =
    appState.hitStamps.length > 1
      ? appState.hitStamps.slice(1).map((stamp, index) => stamp - appState.hitStamps[index])
      : [];
  const avgInterval = hitIntervals.length ? average(hitIntervals) : NaN;
  const avgHitMs =
    appState.settings.mode === "grid" || appState.settings.mode === "timed"
      ? avgInterval
      : avgHitMsRaw;

  return {
    targetsTotal:
      appState.settings.mode === "timed"
        ? appState.targetsSpawned
        : appState.settings.mode === "grid"
          ? appState.hits + appState.misses
          : appState.settings.targetCount,
    hits: appState.hits,
    misses: appState.misses,
    accuracyPct: accuracy,
    runDurationMs,
    activeAimTimeMs,
    spawnDelayTotalMs: appState.spawnDelayTotalMs,
    avgHitMs,
    bestHitMs,
    medianHitMs,
    tps,
  };
}

function renderSessionSummary(run) {
  if (!run) {
    dom.sessionSummaryPanel.classList.add("hidden");
    return;
  }

  const summary = run.summary;
  dom.sessionSummaryPanel.classList.remove("hidden");
  dom.sessionSummaryMeta.textContent = `${new Date(run.endedAt).toLocaleString()} • ${run.mode}`;

  const timedIntervalColor = (() => {
    if (run.mode !== "timed") {
      return "";
    }
    const avg = Number(summary.avgHitMs);
    const target = Number(run.settings?.timedSpawnIntervalMs);
    if (!Number.isFinite(avg) || !Number.isFinite(target) || target <= 0) {
      return "";
    }
    const ratio = Math.min(1, Math.abs(avg - target) / target);
    const scaled = Math.min(1, ratio / 0.15);
    const hue = Math.round(120 - 120 * scaled);
    return `hsl(${hue}, 70%, 60%)`;
  })();

  const cards =
    run.mode === "timed"
      ? [
          { key: "Accuracy", value: formatPct(summary.accuracyPct), primary: true },
          { key: "TPS", value: Number.isFinite(summary.tps) ? summary.tps.toFixed(2) : "-", primary: true },
          { key: "Avg Hit", value: formatMs(summary.avgHitMs), primary: true, valueStyle: timedIntervalColor },
          { key: "Hits", value: String(summary.hits), primary: false },
          { key: "Misses", value: String(summary.misses), primary: false },
          { key: "Duration", value: formatDurationMs(summary.runDurationMs), primary: false },
          { key: "Target Size", value: formatPx(Number(run.settings?.targetSizePx)), primary: false },
        ]
      : run.mode === "grid"
        ? [
            { key: "Accuracy", value: formatPct(summary.accuracyPct), primary: true },
            { key: "TPS (GRD)", value: Number.isFinite(summary.tps) ? summary.tps.toFixed(2) : "-", primary: true },
            { key: "Avg Interval (GRD)", value: formatMs(summary.avgHitMs), primary: true },
            { key: "Hits", value: String(summary.hits), primary: false },
            { key: "Misses", value: String(summary.misses), primary: false },
            { key: "Duration", value: formatDurationMs(summary.runDurationMs), primary: false },
            { key: "Grid", value: `${run.settings?.gridRows || 0} x ${run.settings?.gridCols || 0}`, primary: false },
          ]
        : [
            { key: "Accuracy", value: formatPct(summary.accuracyPct), primary: true },
            { key: "Avg Hit", value: formatMs(summary.avgHitMs), primary: true },
            { key: "Best Hit", value: formatMs(summary.bestHitMs), primary: true },
            { key: "Hits", value: String(summary.hits), primary: false },
            { key: "Misses", value: String(summary.misses), primary: false },
            { key: "Duration", value: formatDurationMs(summary.runDurationMs), primary: false },
        ];
  const primaryCards = cards
    .filter((entry) => entry.primary)
    .map((entry) => {
      const style = entry.valueStyle ? ` style="color: ${entry.valueStyle}"` : "";
      return `<article class="card summary-card is-primary"><div class="k">${entry.key}</div><div class="v"${style}>${entry.value}</div></article>`;
    })
    .join("");
  const secondaryCards = cards
    .filter((entry) => !entry.primary)
    .map((entry) => `<article class="card summary-card is-secondary"><div class="k">${entry.key}</div><div class="v">${entry.value}</div></article>`)
    .join("");

  dom.sessionSummaryCards.innerHTML = `
    <div class="summary-card-group summary-card-group-primary">${primaryCards}</div>
    <div class="summary-card-group summary-card-group-secondary">${secondaryCards}</div>
  `;
}

function finishRun(reason = "finished") {
  if (!appState.running) {
    return;
  }

  clearTimers();
  appState.running = false;
  appState.endLockUntil = performance.now() + 1000;
  appState.phase = reason === "aborted" ? "aborted" : "finished";
  clearTargets();
  syncRunState();
  playSound("finish");

  if (reason === "aborted") {
    setArenaVisual("idle", "Run aborted", "Click here to start a new run.");
    dom.timerInfo.textContent = "";
    updateRunProgress();
    return;
  }

  const summary = computeSummary();
  const run = {
    id: appState.runId,
    startedAt: appState.runStartedIso,
    endedAt: new Date().toISOString(),
    mode: appState.settings.mode,
    settings: { ...appState.settings },
    summary,
  };

  const saved = addPointerRun(run);
  appState.lastRunId = saved?.id || "";
  renderSessionSummary(saved || run);

  setArenaVisual("result", "Run complete", "Review summary or start another run.");
  dom.timerInfo.textContent = `Duration ${formatDurationMs(summary.runDurationMs)}`;
  updateRunProgress();
  scheduleStatsRender();
}

function validateSettings() {
  const settings = collectUiSettings();
  if (!["classic", "timed", "grid"].includes(settings.mode)) {
    return { error: "Unsupported mode." };
  }
  if (settings.mode === "classic" && settings.spawnDelayMinMs > settings.spawnDelayMaxMs) {
    return { error: "Delay Min must be less than or equal to Delay Max." };
  }
  if (settings.mode === "timed" && (!Number.isFinite(settings.timedSpawnIntervalMs) || settings.timedSpawnIntervalMs < 120)) {
    return { error: "Timed spawn interval must be at least 120 ms." };
  }
  if (settings.mode === "grid" && (!Number.isFinite(settings.gridDurationSec) || settings.gridDurationSec < 5)) {
    return { error: "Grid duration must be at least 5 seconds." };
  }
  let gridPositions = [];
  if (settings.mode === "grid") {
    const grid = buildGridPositions(settings);
    if (grid.error) {
      return { error: grid.error };
    }
    gridPositions = grid.positions || [];
    if (!gridPositions.length) {
      return { error: "Grid sequence could not be generated." };
    }
  }
  settings.audioVolume = (Number(settings.volumePct) || 0) / 100;
  return { settings, gridPositions };
}

function beginRunGameplay() {
  const now = performance.now();
  appState.runStartedAt = now;
  appState.runTimerStartedAt = now;
  appState.runStartedIso = new Date().toISOString();
  playSound("start");
  syncRunState();

  if (appState.settings.mode === "timed") {
    appState.runDeadlineTimer = setTimeout(() => finishRun("finished"), appState.settings.runDurationSec * 1000);
  }
  if (appState.settings.mode === "grid") {
    appState.runDeadlineTimer = setTimeout(() => finishRun("finished"), appState.settings.gridDurationSec * 1000);
  }

  if (appState.settings.mode === "timed") {
    beginTimedSpawning();
  } else if (appState.settings.mode === "grid") {
    beginGridSpawning();
  } else {
    scheduleNextClassicTarget();
  }
}

function startRun() {
  if (appState.running) {
    return;
  }

  const { settings, gridPositions, error } = validateSettings();
  dom.settingsError.textContent = error || "";
  if (error) {
    return;
  }

  appState.settings = settings;
  appState.running = true;
  appState.phase = "idle";
  appState.runStartedAt = 0;
  appState.runTimerStartedAt = 0;
  appState.runStartedIso = "";
  appState.runId = makeId();
  appState.targetsSpawned = 0;
  appState.hits = 0;
  appState.misses = 0;
  appState.hitTimes = [];
  appState.hitStamps = [];
  appState.spawnDelayTotalMs = 0;
  appState.currentTargetIndex = 0;
  appState.gridPositions = gridPositions || [];
  appState.gridCooldownTimers = [];
  clearTargets();

  syncRunState();
  updateRunProgress();
  updateTimerInfo();

  if (settings.countdown) {
    let countdown = 3;
    setArenaVisual("idle", String(countdown), "Get ready...");
    playSound("countdown");
    appState.countdownTimer = setInterval(() => {
      countdown -= 1;
      if (countdown <= 0) {
        clearInterval(appState.countdownTimer);
        appState.countdownTimer = null;
        beginRunGameplay();
        return;
      }
      setArenaVisual("idle", String(countdown), "Get ready...");
      playSound("countdown");
    }, 1000);
    return;
  }

  beginRunGameplay();
}

function onTargetHit(event) {
  if (!appState.running || appState.phase !== "target-active") {
    return;
  }

  const target = event.target instanceof HTMLElement ? event.target.closest(".aim-target") : null;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  event.stopPropagation();
  event.preventDefault();

  const spawnedAt = Number.parseFloat(target.dataset.spawnedAt || "");
  const hitMs = Number.isFinite(spawnedAt) ? Math.max(0, performance.now() - spawnedAt) : NaN;
  appState.hits += 1;
  if (Number.isFinite(hitMs)) {
    appState.hitTimes.push(hitMs);
  }
  playSound("hit");
  appState.hitStamps.push(performance.now());
  const gridIndex = Number.parseInt(target.dataset.gridIndex || "", 10);
  target.remove();

  if (appState.settings.mode === "classic") {
    if (appState.hits >= appState.settings.targetCount) {
      finishRun("finished");
      return;
    }
    scheduleNextClassicTarget();
  } else if (appState.settings.mode === "grid") {
    const desiredActive = appState.gridPositions.length;
    if (dom.aimTargetsLayer.childElementCount < desiredActive && Number.isFinite(gridIndex)) {
      scheduleGridRespawn(gridIndex);
    }
  }
  updateRunProgress();
}

function onArenaPointerDown(event) {
  if (!appState.running) {
    if (performance.now() < appState.endLockUntil) {
      return;
    }
    event.preventDefault();
    startRun();
    return;
  }

  if (!appState.running || appState.phase !== "target-active") {
    return;
  }

  const clickedTarget = event.target instanceof HTMLElement && event.target.closest(".aim-target");
  if (clickedTarget) {
    return;
  }

  appState.misses += 1;
  setArenaVisual("false-start", "Miss", "Outside the target.");
  clearTimeout(appState.missFlashTimer);
  appState.missFlashTimer = setTimeout(() => {
    appState.missFlashTimer = null;
    if (appState.running && appState.phase === "target-active") {
      setArenaVisual("ready", "Target Live", "Hit the target.");
    }
  }, 120);
  updateRunProgress();
}

function getRunsDesc() {
  const data = loadPointerData();
  return [...data.runs].sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime());
}

function sessionDateKeys(runs) {
  return new Set(runs.map((run) => localDateKey(run.endedAt)).filter(Boolean));
}

function summarizeRuns(runs) {
  if (!runs.length) {
    return {
      count: 0,
      avgAccuracy: NaN,
      avgHitMs: NaN,
      bestHitMs: NaN,
    };
  }
  const summaries = runs.map((run) => run.summary);
  const hits = summaries.map((entry) => entry.avgHitMs).filter(Number.isFinite);
  const best = summaries.map((entry) => entry.bestHitMs).filter(Number.isFinite);
  return {
    count: runs.length,
    avgAccuracy: average(summaries.map((entry) => entry.accuracyPct).filter(Number.isFinite)),
    avgHitMs: average(hits),
    bestHitMs: best.length ? Math.min(...best) : NaN,
  };
}

function metricModeForCharts(scope) {
  if (scope === "classic" || scope === "timed" || scope === "grid") {
    return scope;
  }
  return "all";
}

function metricLabelForMode(metricMode) {
  return metricMode === "grid" ? "Avg Interval per Run" : "Avg Hit per Run";
}

function runsForMetricMode(runs, metricMode) {
  return runs.filter((run) => run.mode === metricMode);
}

function summarizeHistoryScope(runs, scope) {
  const summaries = runs.map((run) => run.summary);
  const totalHits = summaries.reduce((sum, entry) => sum + (Number.isFinite(entry.hits) ? entry.hits : 0), 0);
  const totalMisses = summaries.reduce((sum, entry) => sum + (Number.isFinite(entry.misses) ? entry.misses : 0), 0);
  const totalTimePlayedMs = summaries.reduce(
    (sum, entry) => sum + (Number.isFinite(entry.runDurationMs) ? entry.runDurationMs : 0),
    0,
  );
  const classicSummaries = runs
    .filter((run) => run.mode === "classic")
    .map((run) => run.summary);
  const timedSummaries = runs
    .filter((run) => run.mode === "timed")
    .map((run) => run.summary);
  const gridSummaries = runs
    .filter((run) => run.mode === "grid")
    .map((run) => run.summary);

  return {
    totalRuns: runs.length,
    totalTimePlayedMs,
    avgAccuracy: average(summaries.map((entry) => entry.accuracyPct).filter(Number.isFinite)),
    avgHitCl: average(classicSummaries.map((entry) => entry.avgHitMs).filter(Number.isFinite)),
    avgTpsTmd: average(timedSummaries.map((entry) => entry.tps).filter(Number.isFinite)),
    avgHitTmd: average(timedSummaries.map((entry) => entry.avgHitMs).filter(Number.isFinite)),
    avgTpsGrd: average(gridSummaries.map((entry) => entry.tps).filter(Number.isFinite)),
    avgIntervalGrd: average(gridSummaries.map((entry) => entry.avgHitMs).filter(Number.isFinite)),
    bestHitCl: (() => {
      const bestPool = classicSummaries.map((entry) => entry.bestHitMs).filter(Number.isFinite);
      return bestPool.length ? Math.min(...bestPool) : NaN;
    })(),
    hits: totalHits,
    misses: totalMisses,
    scope,
  };
}

function historyCardsForScope(summary, scope) {
  if (scope === "classic") {
    return [
      ["Avg Accuracy", formatPct(summary.avgAccuracy)],
      ["Avg Hit (CL)", formatMs(summary.avgHitCl)],
      ["Best Hit (CL)", formatMs(summary.bestHitCl)],
      ["Time Played", formatDurationMs(summary.totalTimePlayedMs)],
      ["Total Runs", String(summary.totalRuns)],
      ["Hits", String(summary.hits)],
      ["Misses", String(summary.misses)],
    ];
  }
  if (scope === "timed") {
    return [
      ["Avg Accuracy", formatPct(summary.avgAccuracy)],
      ["Avg TPS (TMD)", Number.isFinite(summary.avgTpsTmd) ? summary.avgTpsTmd.toFixed(2) : "-"],
      ["Avg Hit (TMD)", formatMs(summary.avgHitTmd)],
      ["Time Played", formatDurationMs(summary.totalTimePlayedMs)],
      ["Total Runs", String(summary.totalRuns)],
      ["Hits", String(summary.hits)],
      ["Misses", String(summary.misses)],
    ];
  }
  if (scope === "grid") {
    return [
      ["Avg Accuracy", formatPct(summary.avgAccuracy)],
      ["Avg TPS (GRD)", Number.isFinite(summary.avgTpsGrd) ? summary.avgTpsGrd.toFixed(2) : "-"],
      ["Avg Interval (GRD)", formatMs(summary.avgIntervalGrd)],
      ["Time Played", formatDurationMs(summary.totalTimePlayedMs)],
      ["Total Runs", String(summary.totalRuns)],
      ["Hits", String(summary.hits)],
      ["Misses", String(summary.misses)],
    ];
  }
  return [
    ["Avg Accuracy", formatPct(summary.avgAccuracy)],
    ["Avg Hit (CL)", formatMs(summary.avgHitCl)],
    ["Avg TPS (TMD)", Number.isFinite(summary.avgTpsTmd) ? summary.avgTpsTmd.toFixed(2) : "-"],
    ["Avg Hit (TMD)", formatMs(summary.avgHitTmd)],
    ["Avg TPS (GRD)", Number.isFinite(summary.avgTpsGrd) ? summary.avgTpsGrd.toFixed(2) : "-"],
    ["Avg Interval (GRD)", formatMs(summary.avgIntervalGrd)],
    ["Time Played", formatDurationMs(summary.totalTimePlayedMs)],
    ["Total Runs", String(summary.totalRuns)],
    ["Hits", String(summary.hits)],
    ["Misses", String(summary.misses)],
  ];
}

function renderCalendar(runs) {
  if (!dom.calendarGrid || !dom.calendarMonthLabel) {
    return;
  }
  if (!appState.calendarYear || !appState.calendarMonth) {
    const base = appState.compareDateKey ? new Date(appState.compareDateKey) : new Date();
    appState.calendarYear = base.getFullYear();
    appState.calendarMonth = base.getMonth() + 1;
  }

  const monthIndex = appState.calendarMonth - 1;
  dom.calendarMonthLabel.textContent = monthLabel(appState.calendarYear, monthIndex);
  const firstDay = new Date(appState.calendarYear, monthIndex, 1);
  const mondayIndex = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(appState.calendarYear, appState.calendarMonth, 0).getDate();
  const keys = sessionDateKeys(runs);
  const cells = [];

  for (let i = 0; i < mondayIndex; i += 1) {
    cells.push(`<button class="cal-day is-empty" type="button" tabindex="-1" aria-hidden="true"></button>`);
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

function renderComparison(runs) {
  if (!dom.compareMode || !dom.compareCards || !dom.compareMeta) {
    return;
  }

  const mode = dom.compareMode.value;
  dom.compareDateWrap?.classList.toggle("hidden", mode !== "date");
  dom.compareSessionWrap?.classList.toggle("hidden", mode !== "session");

  if (!runs.length) {
    dom.compareCards.innerHTML =
      '<article class="empty-state">No run data yet. Complete at least one run.</article>';
    dom.compareMeta.textContent = "";
    if (dom.compareSessionSelect) {
      dom.compareSessionSelect.innerHTML = "";
    }
    return;
  }

  const scope = dom.statsScope.value;
  const allSummary = summarizeHistoryScope(runs, scope);
  let selectedRuns = [];
  let selectedTitle = "";

  if (mode === "session") {
    if (dom.compareSessionSelect) {
      dom.compareSessionSelect.innerHTML = runs
        .map((run) => {
          const stamp = new Date(run.endedAt).toLocaleString();
          return `<option value="${run.id}">${stamp} • ${run.mode}</option>`;
        })
        .join("");
    }
    if (!appState.compareRunId || !runs.some((entry) => entry.id === appState.compareRunId)) {
      appState.compareRunId = runs[0].id;
    }
    if (dom.compareSessionSelect) {
      dom.compareSessionSelect.value = appState.compareRunId;
    }
    const run = runs.find((entry) => entry.id === appState.compareRunId);
    selectedRuns = run ? [run] : [];
    selectedTitle = run ? `Run ${new Date(run.endedAt).toLocaleDateString()}` : "Run";
  } else {
    if (!appState.compareDateKey) {
      appState.compareDateKey = localDateKey(runs[0].endedAt);
    }
    selectedRuns = runs.filter((run) => localDateKey(run.endedAt) === appState.compareDateKey);
    selectedTitle = `Date ${appState.compareDateKey}`;
  }

  const selectedSummary = summarizeHistoryScope(selectedRuns, scope);
  const cards = historyCardsForScope(selectedSummary, scope);

  dom.compareCards.innerHTML = cards
    .map(([k, v]) => `<article class="card"><div class="k">${k}</div><div class="v">${v}</div></article>`)
    .join("");

  const scopeLabel = scope === "classic" ? "CL" : scope === "timed" ? "TMD" : scope === "grid" ? "GRD" : "ALL";
  dom.compareMeta.textContent = `${selectedTitle} in ${scopeLabel} scope • baseline runs: ${allSummary.totalRuns}`;
}

function runsForScope(runs) {
  const scope = dom.statsScope.value;
  if (scope === "classic") {
    return runs.filter((run) => run.mode === "classic");
  }
  if (scope === "timed") {
    return runs.filter((run) => run.mode === "timed");
  }
  if (scope === "grid") {
    return runs.filter((run) => run.mode === "grid");
  }
  return runs;
}

function updateChartTitles(metricMode) {
  if (metricMode === "all") {
    if (dom.distributionTitle) {
      dom.distributionTitle.textContent = "Distribution (Combined CL + TMD + GRD)";
    }
    if (dom.timelineTitle) {
      dom.timelineTitle.textContent = "Run Timeline (CL Avg Hit vs TMD Avg Hit vs GRD Avg Interval)";
    }
    return;
  }
  const metric = metricLabelForMode(metricMode);
  const suffix = metricMode === "timed" ? "TMD" : metricMode === "grid" ? "GRD" : "CL";
  if (dom.distributionTitle) {
    dom.distributionTitle.textContent = `Distribution (${metric} • ${suffix})`;
  }
  if (dom.timelineTitle) {
    dom.timelineTitle.textContent = `Run Timeline (${metric} • ${suffix})`;
  }
}

function timelineValuesFromLimit(values) {
  const limit = dom.timelineLimit.value;
  if (limit === "all") {
    return values;
  }
  const max = Number.parseInt(limit, 10);
  if (!Number.isFinite(max) || max <= 0) {
    return values;
  }
  return values.slice(-max);
}

function renderStatsCards(runs) {
  if (!runs.length) {
    dom.cards.innerHTML = '<article class="empty-state">No run data yet. Complete at least one run.</article>';
    return;
  }

  const summaries = runs.map((entry) => entry.summary);
  const avgAccuracy = average(summaries.map((entry) => entry.accuracyPct).filter(Number.isFinite));
  const totalHits = summaries.reduce((sum, entry) => sum + (Number.isFinite(entry.hits) ? entry.hits : 0), 0);
  const totalMisses = summaries.reduce((sum, entry) => sum + (Number.isFinite(entry.misses) ? entry.misses : 0), 0);
  const totalTimePlayedMs = summaries.reduce(
    (sum, entry) => sum + (Number.isFinite(entry.runDurationMs) ? entry.runDurationMs : 0),
    0,
  );
  const classicRuns = runs.filter((entry) => entry.mode === "classic");
  const timedRuns = runs.filter((entry) => entry.mode === "timed");
  const gridRuns = runs.filter((entry) => entry.mode === "grid");
  const classicSummaries = classicRuns.map((entry) => entry.summary);
  const timedSummaries = timedRuns.map((entry) => entry.summary);
  const gridSummaries = gridRuns.map((entry) => entry.summary);
  const avgClassicHit = average(classicSummaries.map((entry) => entry.avgHitMs).filter(Number.isFinite));
  const avgTimedTps = average(timedSummaries.map((entry) => entry.tps).filter(Number.isFinite));
  const avgTimedHit = average(timedSummaries.map((entry) => entry.avgHitMs).filter(Number.isFinite));
  const avgGridTps = average(gridSummaries.map((entry) => entry.tps).filter(Number.isFinite));
  const avgGridInterval = average(gridSummaries.map((entry) => entry.avgHitMs).filter(Number.isFinite));
  const bestClassicPool = classicSummaries.map((entry) => entry.bestHitMs).filter(Number.isFinite);
  const bestClassicHit = bestClassicPool.length ? Math.min(...bestClassicPool) : NaN;
  const scope = dom.statsScope.value;
  const showAdvanced = dom.advancedMetricsInput?.checked;

  let primaryCards = [];
  let secondaryCards = [];
  if (scope === "classic") {
    primaryCards = [
      ["Avg Accuracy", formatPct(avgAccuracy)],
      ["Avg Hit (CL)", formatMs(avgClassicHit)],
      ["Time Played", formatDurationMs(totalTimePlayedMs)],
    ];
    if (showAdvanced) {
      secondaryCards = [
        ["Total Runs", String(runs.length)],
        ["Hits", String(totalHits)],
        ["Misses", String(totalMisses)],
        ["Best Hit (CL)", formatMs(bestClassicHit)],
      ];
    }
  } else if (scope === "timed") {
    primaryCards = [
      ["Avg Accuracy", formatPct(avgAccuracy)],
      ["Avg TPS (TMD)", Number.isFinite(avgTimedTps) ? avgTimedTps.toFixed(2) : "-"],
      ["Avg Hit (TMD)", formatMs(avgTimedHit)],
      ["Time Played", formatDurationMs(totalTimePlayedMs)],
    ];
    if (showAdvanced) {
      secondaryCards = [
        ["Total Runs", String(runs.length)],
        ["Hits", String(totalHits)],
        ["Misses", String(totalMisses)],
      ];
    }
  } else if (scope === "grid") {
    primaryCards = [
      ["Avg Accuracy", formatPct(avgAccuracy)],
      ["Avg TPS (GRD)", Number.isFinite(avgGridTps) ? avgGridTps.toFixed(2) : "-"],
      ["Avg Interval (GRD)", formatMs(avgGridInterval)],
      ["Time Played", formatDurationMs(totalTimePlayedMs)],
    ];
    if (showAdvanced) {
      secondaryCards = [
        ["Total Runs", String(runs.length)],
        ["Hits", String(totalHits)],
        ["Misses", String(totalMisses)],
      ];
    }
  } else {
    primaryCards = [
      ["Avg Accuracy", formatPct(avgAccuracy)],
      ["Avg Hit (CL)", formatMs(avgClassicHit)],
      ["Avg TPS (TMD)", Number.isFinite(avgTimedTps) ? avgTimedTps.toFixed(2) : "-"],
      ["Avg TPS (GRD)", Number.isFinite(avgGridTps) ? avgGridTps.toFixed(2) : "-"],
      ["Avg Interval (GRD)", formatMs(avgGridInterval)],
      ["Time Played", formatDurationMs(totalTimePlayedMs)],
    ];
    if (showAdvanced) {
      secondaryCards = [
        ["Total Runs", String(runs.length)],
        ["Hits", String(totalHits)],
        ["Misses", String(totalMisses)],
        ["Best Hit (CL)", formatMs(bestClassicHit)],
        ["Avg Hit (TMD)", formatMs(avgTimedHit)],
      ];
    }
  }

  const secondaryHtml = secondaryCards.length
    ? `
      <div class="stats-card-group stats-card-group-secondary">
        ${secondaryCards
          .map(([k, v]) => `<article class="card stats-card is-secondary"><div class="k">${k}</div><div class="v">${v}</div></article>`)
          .join("")}
      </div>
    `
    : "";

  dom.cards.innerHTML = `
    <div class="stats-card-group stats-card-group-primary">
      ${primaryCards
        .map(([k, v]) => `<article class="card stats-card is-primary"><div class="k">${k}</div><div class="v">${v}</div></article>`)
        .join("")}
    </div>
    ${secondaryHtml}
  `;
}

function renderStats() {
  document.body.dataset.pointerScope = dom.statsScope?.value || "all";
  const runs = getRunsDesc();
  const scoped = runsForScope(runs);
  const metricMode = metricModeForCharts(dom.statsScope.value);
  updateChartTitles(metricMode);

  const computed = getComputedStyle(document.body);
  const scopeColor = computed.getPropertyValue("--pointer-scope-accent").trim() || "#45b2ff";
  const classicColor = computed.getPropertyValue("--pointer-classic-accent").trim() || "#2fb6a3";
  const timedColor = computed.getPropertyValue("--pointer-timed-accent").trim() || "#ff6b6b";
  const gridColor = computed.getPropertyValue("--pointer-grid-accent").trim() || "#f5b84b";

  renderStatsCards(scoped);
  if (metricMode === "all") {
    const classicTimeline = timelineValuesFromLimit(
      [...runsForMetricMode(scoped, "classic")].reverse().map((entry) => entry.summary.avgHitMs).filter(Number.isFinite),
    );
    const timedTimeline = timelineValuesFromLimit(
      [...runsForMetricMode(scoped, "timed")].reverse().map((entry) => entry.summary.avgHitMs).filter(Number.isFinite),
    );
    const gridTimeline = timelineValuesFromLimit(
      [...runsForMetricMode(scoped, "grid")].reverse().map((entry) => entry.summary.avgHitMs).filter(Number.isFinite),
    );
    drawLineChart(dom.lineChart, [], {
      smoothTrend: dom.smoothTrendInput.checked,
      multiSeries: [
        { label: "Classic Avg Hit", color: classicColor, values: classicTimeline },
        { label: "Timed Avg Hit", color: timedColor, values: timedTimeline },
        { label: "Grid Avg Interval", color: gridColor, values: gridTimeline },
      ],
    });
    drawHistogram(
      dom.histChart,
      [...classicTimeline, ...timedTimeline, ...gridTimeline].filter(Number.isFinite),
      { color: scopeColor },
    );
  } else {
    const chartRunsChronological = [...runsForMetricMode(scoped, metricMode)].reverse();
    const timeline = timelineValuesFromLimit(chartRunsChronological.map((entry) => entry.summary.avgHitMs).filter(Number.isFinite));
    drawLineChart(dom.lineChart, timeline, { smoothTrend: dom.smoothTrendInput.checked, color: scopeColor });
    drawHistogram(
      dom.histChart,
      chartRunsChronological.map((entry) => entry.summary.avgHitMs).filter(Number.isFinite),
      { color: scopeColor },
    );
  }

  if (dom.historyContent?.classList.contains("hidden")) {
    if (dom.compareCards) {
      dom.compareCards.innerHTML =
        '<article class="empty-state">History is collapsed. Open "Show History" to compare runs or dates.</article>';
    }
    if (dom.compareMeta) {
      dom.compareMeta.textContent = "Choose a mode after opening History.";
    }
  } else {
    renderComparison(scoped);
    if (dom.compareMode?.value === "date") {
      renderCalendar(scoped);
    }
  }

}

function scheduleStatsRender() {
  if (appState.statsRenderQueued) {
    return;
  }
  appState.statsRenderQueued = true;
  requestAnimationFrame(() => {
    appState.statsRenderQueued = false;
    renderStats();
  });
}

function openClearModal() {
  dom.confirmModal.classList.remove("hidden");
}

function closeClearModal() {
  dom.confirmModal.classList.add("hidden");
}

function exportJson() {
  const json = exportPointerDataString();
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `reflexify-pointer-accuracy-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function importJson(file) {
  try {
    const text = await file.text();
    importPointerDataString(text);
    appState.lastRunId = "";
    appState.compareDateKey = "";
    appState.compareRunId = "";
    scheduleStatsRender();
    setArenaVisual("idle", "Import complete", "Saved pointer data loaded.");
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
    if (document.fullscreenElement || !document.documentElement.requestFullscreen) {
      return;
    }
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
    if (appState.running) {
      finishRun("aborted");
    }
    setActivePage("stats");
  });

  dom.focusModeBtn.addEventListener("click", () => setFocusMode(!appState.focusMode));
  dom.abortRunBtn.addEventListener("click", () => finishRun("aborted"));
  dom.aimTargetsLayer.addEventListener("pointerdown", onTargetHit);
  dom.aimArena.addEventListener("pointerdown", onArenaPointerDown);

  dom.modeInput.addEventListener("change", () => {
    updateModeVisibility();
    updateDelayInputsState();
    saveUiSettings();
  });
  [
    dom.targetCountInput,
    dom.runDurationInput,
    dom.timedSpawnInput,
    dom.targetSizeInput,
    dom.delayMinInput,
    dom.delayMaxInput,
    dom.gridRowsInput,
    dom.gridColsInput,
    dom.gridPaddingInput,
    dom.gridDurationInput,
    dom.gridCooldownInput,
    dom.countdownInput,
    dom.soundInput,
    dom.volumeInput,
    dom.hotkeysInput,
  ].forEach((element) => {
    const eventName = element.type === "checkbox" ? "change" : "input";
    element.addEventListener(eventName, saveUiSettings);
  });

  dom.hotkeysInput.addEventListener("change", updateHotkeyHint);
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
  dom.soundInput.addEventListener("change", updateSoundControlsVisibility);
  dom.settingsToggleBtn.addEventListener("click", () => toggleSettingsPanel());
  dom.resetDefaultsBtn.addEventListener("click", applyDefaultSettings);

  dom.statsScope.addEventListener("change", scheduleStatsRender);
  dom.advancedMetricsInput?.addEventListener("change", scheduleStatsRender);
  dom.timelineLimit.addEventListener("change", scheduleStatsRender);
  dom.smoothTrendInput.addEventListener("change", scheduleStatsRender);
  dom.historyToggleBtn?.addEventListener("click", () => toggleHistory());
  dom.compareMode?.addEventListener("change", scheduleStatsRender);
  dom.compareSessionSelect?.addEventListener("change", () => {
    appState.compareRunId = dom.compareSessionSelect.value || "";
    scheduleStatsRender();
  });
  dom.calendarPrevBtn?.addEventListener("click", () => {
    appState.calendarMonth -= 1;
    if (appState.calendarMonth < 1) {
      appState.calendarMonth = 12;
      appState.calendarYear -= 1;
    }
    scheduleStatsRender();
  });
  dom.calendarNextBtn?.addEventListener("click", () => {
    appState.calendarMonth += 1;
    if (appState.calendarMonth > 12) {
      appState.calendarMonth = 1;
      appState.calendarYear += 1;
    }
    scheduleStatsRender();
  });
  dom.calendarGrid?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const key = target.dataset.date;
    if (!key) {
      return;
    }
    appState.compareDateKey = key;
    scheduleStatsRender();
  });

  dom.clearDataBtn.addEventListener("click", openClearModal);
  dom.cancelClearBtn.addEventListener("click", closeClearModal);
  dom.confirmClearBtn.addEventListener("click", () => {
    clearPointerData();
    appState.lastRunId = "";
    appState.compareDateKey = "";
    appState.compareRunId = "";
    closeClearModal();
    scheduleStatsRender();
    renderSessionSummary(null);
    setArenaVisual("idle", "Ready", "Click here to start a run.");
  });
  dom.importSuccessCloseBtn?.addEventListener("click", closeImportSuccessModal);

  dom.exportBtn.addEventListener("click", exportJson);
  dom.importInput.addEventListener("change", () => {
    const file = dom.importInput.files?.[0];
    if (!file) {
      return;
    }
    importJson(file);
    dom.importInput.value = "";
  });

  document.addEventListener("keydown", (event) => {
    if (event.code === "Escape") {
      if (!dom.confirmModal.classList.contains("hidden")) {
        closeClearModal();
        return;
      }
      if (appState.page === "test" && appState.running) {
        finishRun("aborted");
      }
      return;
    }

    if (!dom.hotkeysInput.checked || appState.page !== "test") {
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      if (!appState.running) {
        startRun();
      }
    }
  });

  window.addEventListener("resize", () => {
    refreshGridLayout();
    if (appState.page === "stats") {
      scheduleStatsRender();
    }
  });

  window.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    if (appState.focusMode !== active) {
      appState.focusMode = active;
      document.body.classList.toggle("focus-mode", active);
      dom.focusModeBtn.textContent = active ? "Exit Focus" : "Focus Mode";
    }
    refreshGridLayout();
  });

  dom.confirmModal.addEventListener("click", (event) => {
    if (event.target === dom.confirmModal) {
      closeClearModal();
    }
  });

  dom.importSuccessModal?.addEventListener("click", (event) => {
    if (event.target === dom.importSuccessModal) {
      closeImportSuccessModal();
    }
  });

  setInterval(updateTimerInfo, 250);
}

async function init() {
  const now = new Date();
  appState.calendarYear = now.getFullYear();
  appState.calendarMonth = now.getMonth() + 1;
  await initPointerStorage();
  applyUiSettings(readUiSettings());
  updateModeVisibility();
  refreshGridLayout();
  updateDelayInputsState();
  updateVolumeLabel();
  updateSoundControlsVisibility();
  updateHotkeyHint();
  toggleHistory(false);
  syncRunState();
  setArenaVisual("idle", "Ready", "Click here to start a run.");
  updateRunInfoFromUi();
  dom.timerInfo.textContent = "";
  bindEvents();
  scheduleStatsRender();
}

void init();
