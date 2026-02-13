import {
  clearAllData,
  createSession,
  exportDataString,
  importDataString,
  initStorage,
  loadData,
  saveSessionSummary,
} from "./storage.js";
import { drawHistogram, drawLineChart } from "./charts.js";
import { formatMs, getAllRuns, getSessionRun, summarizeRuns } from "./stats.js";

const CHEAT_THRESHOLD_MS = 40;
const FALSE_START_FLASH_MS = 170;
const UI_SETTINGS_KEY = "reaction-tester-ui-settings-v1";

const appState = {
  phase: "idle",
  running: false,
  focusMode: false,
  page: "test",
  round: 0,
  rounds: 0,
  lastRoundMs: null,
  activeSessionId: null,
  signalAt: 0,
  missedRuntime: 0,
  sessionMissedTotal: 0,
  sessionFalseStarts: 0,
  sessionValues: [],
  sessionGameplayStartedAt: 0,
  compareDateKey: "",
  calendarYear: 0,
  calendarMonth: 0,
  statsRenderQueued: false,
  settings: null,
  timers: {
    wait: null,
    timeout: null,
    countdown: null,
    falseFlash: null,
    falseAdvance: null,
  },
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
  navTestBtn: document.getElementById("navTestBtn"),
  navStatsBtn: document.getElementById("navStatsBtn"),
  pageLead: document.getElementById("pageLead"),
  brandTitle: document.getElementById("brandTitle"),
  appRoot: document.querySelector(".app"),
  pageTest: document.getElementById("pageTest"),
  pageStats: document.getElementById("pageStats"),
  focusModeBtn: document.getElementById("focusModeBtn"),
  abortRunBtn: document.getElementById("abortRunBtn"),
  clearDataBtn: document.getElementById("clearDataBtn"),
  confirmModal: document.getElementById("confirmModal"),
  confirmClearBtn: document.getElementById("confirmClearBtn"),
  cancelClearBtn: document.getElementById("cancelClearBtn"),
  cheatModal: document.getElementById("cheatModal"),
  cheatAcknowledgeBtn: document.getElementById("cheatAcknowledgeBtn"),
  importSuccessModal: document.getElementById("importSuccessModal"),
  importSuccessCloseBtn: document.getElementById("importSuccessCloseBtn"),
  exportBtn: document.getElementById("exportBtn"),
  importInput: document.getElementById("importInput"),
  testZone: document.getElementById("testZone"),
  zoneTitle: document.getElementById("zoneTitle"),
  zoneSubtitle: document.getElementById("zoneSubtitle"),
  roundInfo: document.getElementById("roundInfo"),
  settingsError: document.getElementById("settingsError"),
  sessionSummaryPanel: document.getElementById("sessionSummaryPanel"),
  sessionSummaryMeta: document.getElementById("sessionSummaryMeta"),
  sessionSummaryCards: document.getElementById("sessionSummaryCards"),
  cards: document.getElementById("cards"),
  statsScope: document.getElementById("statsScope"),
  timelineLimit: document.getElementById("timelineLimit"),
  smoothTrendInput: document.getElementById("smoothTrendInput"),
  advancedMetricsInput: document.getElementById("advancedMetricsInput"),
  lineChart: document.getElementById("lineChart"),
  histChart: document.getElementById("histChart"),
  roundsInput: document.getElementById("roundsInput"),
  delayMinInput: document.getElementById("delayMinInput"),
  delayMaxInput: document.getElementById("delayMaxInput"),
  timeoutInput: document.getElementById("timeoutInput"),
  resetDefaultsBtn: document.getElementById("resetDefaultsBtn"),
  settingsToggleBtn: document.getElementById("settingsToggleBtn"),
  settingsContent: document.getElementById("settingsContent"),
  countdownInput: document.getElementById("countdownInput"),
  autoAdvanceInput: document.getElementById("autoAdvanceInput"),
  soundInput: document.getElementById("soundInput"),
  hotkeysInput: document.getElementById("hotkeysInput"),
  hotkeyHint: document.getElementById("hotkeyHint"),
  soundControls: document.getElementById("soundControls"),
  volumeSliderPanel: document.getElementById("volumeSliderPanel"),
  volumeInput: document.getElementById("volumeInput"),
  volumeValue: document.getElementById("volumeValue"),
  compareMode: document.getElementById("compareMode"),
  compareDateWrap: document.getElementById("compareDateWrap"),
  calendarPrevBtn: document.getElementById("calendarPrevBtn"),
  calendarNextBtn: document.getElementById("calendarNextBtn"),
  calendarMonthLabel: document.getElementById("calendarMonthLabel"),
  calendarGrid: document.getElementById("calendarGrid"),
  compareSessionWrap: document.getElementById("compareSessionWrap"),
  compareSessionSelect: document.getElementById("compareSessionSelect"),
  compareCards: document.getElementById("compareCards"),
  compareMeta: document.getElementById("compareMeta"),
  historyToggleBtn: document.getElementById("historyToggleBtn"),
  historyContent: document.getElementById("historyContent"),
};

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, num));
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

function collectUiSettings() {
  return {
    rounds: clampNumber(dom.roundsInput.value, 1, 200, 10),
    delayMinMs: clampNumber(dom.delayMinInput.value, 200, 10000, 1000),
    delayMaxMs: clampNumber(dom.delayMaxInput.value, 300, 12000, 3500),
    timeoutMs: clampNumber(dom.timeoutInput.value, 300, 3000, 1000),
    countdown: dom.countdownInput.checked,
    autoAdvance: dom.autoAdvanceInput.checked,
    soundCue: dom.soundInput.checked,
    hotkeys: dom.hotkeysInput.checked,
    volumePct: clampNumber(dom.volumeInput.value, 0, 100, 50),
    settingsOpen: !dom.settingsContent.classList.contains("hidden"),
  };
}

function saveUiSettings() {
  try {
    localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(collectUiSettings()));
  } catch {
    // Ignore quota or storage access issues.
  }
}

function applyUiSettings(settings) {
  if (!settings || typeof settings !== "object") {
    return;
  }
  if (settings.rounds !== undefined) dom.roundsInput.value = String(clampNumber(settings.rounds, 1, 200, 10));
  if (settings.delayMinMs !== undefined) dom.delayMinInput.value = String(clampNumber(settings.delayMinMs, 200, 10000, 1000));
  if (settings.delayMaxMs !== undefined) dom.delayMaxInput.value = String(clampNumber(settings.delayMaxMs, 300, 12000, 3500));
  if (settings.timeoutMs !== undefined) dom.timeoutInput.value = String(clampNumber(settings.timeoutMs, 300, 3000, 1000));
  if (settings.countdown !== undefined) dom.countdownInput.checked = !!settings.countdown;
  if (settings.autoAdvance !== undefined) dom.autoAdvanceInput.checked = !!settings.autoAdvance;
  if (settings.soundCue !== undefined) dom.soundInput.checked = !!settings.soundCue;
  if (settings.hotkeys !== undefined) dom.hotkeysInput.checked = !!settings.hotkeys;
  if (settings.volumePct !== undefined) dom.volumeInput.value = String(clampNumber(settings.volumePct, 0, 100, 50));
  if (settings.settingsOpen !== undefined) toggleSettingsPanel(!!settings.settingsOpen, false);
}

function clearTimers() {
  clearTimeout(appState.timers.wait);
  clearTimeout(appState.timers.timeout);
  clearTimeout(appState.timers.falseFlash);
  clearTimeout(appState.timers.falseAdvance);
  clearInterval(appState.timers.countdown);
  clearTimeout(appState.volumeHintTimer);
  clearTimeout(appState.volumePanelHideTimer);
  appState.timers.wait = null;
  appState.timers.timeout = null;
  appState.timers.falseFlash = null;
  appState.timers.falseAdvance = null;
  appState.timers.countdown = null;
  appState.volumeHintTimer = null;
  appState.volumePanelHideTimer = null;
}

function toggleHistory(explicitOpen) {
  const shouldOpen = typeof explicitOpen === "boolean" ? explicitOpen : dom.historyContent.classList.contains("hidden");
  dom.historyContent.classList.toggle("hidden", !shouldOpen);
  dom.historyToggleBtn.setAttribute("aria-expanded", String(shouldOpen));
  dom.historyToggleBtn.textContent = shouldOpen ? "Hide History" : "Show History";
  scheduleStatsRender();
}

function isAnyModalOpen() {
  return !dom.confirmModal.classList.contains("hidden") || !dom.cheatModal.classList.contains("hidden");
}

function setActivePage(page) {
  appState.page = page;
  const isTest = page === "test";
  dom.pageTest.classList.toggle("hidden", !isTest);
  dom.pageStats.classList.toggle("hidden", isTest);
  dom.navTestBtn.classList.toggle("is-active", isTest);
  dom.navStatsBtn.classList.toggle("is-active", !isTest);
  if (dom.brandTitle) {
    dom.brandTitle.textContent = isTest ? "Click Speed" : "Statistics";
  }
  if (dom.pageLead) {
    dom.pageLead.textContent = isTest
      ? "Run a click-reaction test and tune your settings before each run."
      : "Review trends, compare runs and inspect your long-term consistency.";
  }

  if (!isTest) {
    scheduleStatsRender();
  }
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

function updateSoundControlsVisibility() {
  dom.soundControls.classList.toggle("hidden", !dom.soundInput.checked);
  if (!dom.soundInput.checked) {
    hideVolumeHint();
    setVolumePanelOpen(false);
  }
}

function toggleSettingsPanel(explicitOpen, persist = true) {
  if (!dom.settingsContent || !dom.settingsToggleBtn) {
    return;
  }
  const shouldOpen =
    typeof explicitOpen === "boolean" ? explicitOpen : dom.settingsContent.classList.contains("hidden");
  dom.settingsContent.classList.toggle("hidden", !shouldOpen);
  dom.settingsToggleBtn.setAttribute("aria-expanded", String(shouldOpen));
  dom.settingsToggleBtn.textContent = shouldOpen ? "Hide Settings" : "Show Settings";
  if (persist) {
    saveUiSettings();
  }
}

function updateHotkeyHint() {
  if (!dom.hotkeyHint) {
    return;
  }
  dom.hotkeyHint.textContent = dom.hotkeysInput.checked
    ? "Hotkeys: SPACE to start, ESC to abort run"
    : "Hotkeys disabled.";
}

function updateAbortButtonVisibility() {
  if (!dom.abortRunBtn) {
    return;
  }
  const visible = appState.running;
  dom.abortRunBtn.classList.toggle("hidden", !visible);
  dom.abortRunBtn.disabled = !visible;
}

function syncSessionActiveState() {
  document.body.classList.toggle("session-active", appState.running);
  updateAbortButtonVisibility();
}

function setFocusMode(enabled) {
  appState.focusMode = enabled;
  document.body.classList.toggle("focus-mode", enabled);
  dom.focusModeBtn.textContent = enabled ? "Exit Focus" : "Focus Mode";

  if (enabled) {
    if (document.fullscreenElement || !dom.appRoot?.requestFullscreen) {
      return;
    }
    void dom.appRoot.requestFullscreen().catch(() => {});
    return;
  }

  if (document.fullscreenElement && document.exitFullscreen) {
    void document.exitFullscreen().catch(() => {});
  }
}

function setZoneVisual(mode, title, subtitle) {
  dom.testZone.className = `test-zone ${mode}`;
  dom.zoneTitle.textContent = title;
  dom.zoneSubtitle.textContent = subtitle;
}

function triggerFalseStartFlash() {
  if (!dom.testZone || appState.phase !== "result") {
    return 0;
  }
  clearTimeout(appState.timers.falseFlash);
  setZoneVisual("false-start-flash", "Too soon", "You clicked before the signal.");
  appState.timers.falseFlash = setTimeout(() => {
    if (appState.phase === "result" && appState.running) {
      setZoneVisual("false-start", "Too soon", "You clicked before the signal.");
    }
    appState.timers.falseFlash = null;
  }, FALSE_START_FLASH_MS);
  return FALSE_START_FLASH_MS;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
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

function localMonthKey(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.valueOf())) {
    return "";
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function localYearKey(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.valueOf())) {
    return "";
  }
  return String(date.getFullYear());
}

function formatSignedMs(value) {
  if (!Number.isFinite(value)) {
    return "-";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)} ms`;
}

function formatDurationMs(value) {
  if (!Number.isFinite(value) || value <= 0) {
    return "-";
  }
  const totalSec = Math.round(value / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

function deltaClassName(value) {
  if (!Number.isFinite(value) || value === 0) {
    return "";
  }
  return value < 0 ? "delta-negative" : "delta-positive";
}

function monthLabel(year, monthZeroBased) {
  const date = new Date(year, monthZeroBased, 1);
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function collectRuns(data) {
  return getAllRuns(data);
}

function sessionDateKeys(data) {
  const keys = new Set();
  data.sessions.forEach((session) => {
    const key = localDateKey(session.startedAt);
    if (key) {
      keys.add(key);
    }
  });
  return keys;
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

function beep() {
  playSound("start");
}

function validateSettings() {
  const settings = {
    rounds: Number(dom.roundsInput.value),
    delayMinMs: Number(dom.delayMinInput.value),
    delayMaxMs: Number(dom.delayMaxInput.value),
    timeoutMs: Number(dom.timeoutInput.value),
    countdown: dom.countdownInput.checked,
    autoAdvance: dom.autoAdvanceInput.checked,
    soundCue: dom.soundInput.checked,
    hotkeysEnabled: dom.hotkeysInput.checked,
    audioVolume: Number(dom.volumeInput.value) / 100,
  };

  if (!Number.isFinite(settings.rounds) || settings.rounds < 1 || settings.rounds > 200) {
    return { error: "Rounds must be between 1 and 200." };
  }
  if (!Number.isFinite(settings.delayMinMs) || !Number.isFinite(settings.delayMaxMs) || settings.delayMinMs < 200) {
    return { error: "Delay values are invalid." };
  }
  if (settings.delayMaxMs <= settings.delayMinMs) {
    return { error: "Delay Max must be greater than Delay Min." };
  }
  if (!Number.isFinite(settings.timeoutMs) || settings.timeoutMs < 300 || settings.timeoutMs > 3000) {
    return { error: "Timeout must be between 300 and 3000 ms." };
  }
  if (!Number.isFinite(settings.audioVolume) || settings.audioVolume < 0 || settings.audioVolume > 1) {
    return { error: "Volume must be between 0 and 100%." };
  }

  return { settings };
}

function applyDefaultSettings() {
  dom.roundsInput.value = "10";
  dom.delayMinInput.value = "1000";
  dom.delayMaxInput.value = "3500";
  dom.timeoutInput.value = "1000";
  dom.countdownInput.checked = true;
  dom.autoAdvanceInput.checked = true;
  dom.soundInput.checked = true;
  dom.hotkeysInput.checked = true;
  dom.volumeInput.value = "50";
  updateVolumeLabel();
  updateSoundControlsVisibility();
  updateHotkeyHint();
  saveUiSettings();
}

function setSettingsDisabled(disabled) {
  [
    dom.roundsInput,
    dom.delayMinInput,
    dom.delayMaxInput,
    dom.timeoutInput,
    dom.resetDefaultsBtn,
    dom.countdownInput,
    dom.autoAdvanceInput,
    dom.soundInput,
    dom.hotkeysInput,
    dom.volumeInput,
  ].forEach((element) => {
    element.disabled = disabled;
  });
}

function updateProgress() {
  dom.roundInfo.textContent = `Round ${appState.round} / ${appState.rounds}`;
}

function currentScopeRuns(data) {
  return getAllRuns(data);
}

function timelineValuesFromLimit(values) {
  if (!Array.isArray(values) || !values.length) {
    return [];
  }
  const limitValue = dom.timelineLimit?.value ?? "100";
  if (limitValue === "all") {
    return values;
  }
  const limit = Number(limitValue);
  if (!Number.isFinite(limit) || limit <= 0) {
    return values;
  }
  return values.slice(-limit);
}

function renderBaseStatsCards(summary) {
  const missedDisplay = String(summary.missed ?? 0);
  const primaryCards = [
    ["Average", formatMs(summary.average)],
    ["Best", formatMs(summary.best)],
    ["Runs", String(summary.validCount)],
    ["Time Played", formatDurationMs(summary.totalTimePlayedMs)],
  ];
  const secondaryCards = [["Missed", missedDisplay]];

  if (dom.advancedMetricsInput.checked) {
    secondaryCards.push(["Median", formatMs(summary.median)]);
    secondaryCards.push(["Worst", formatMs(summary.worst)]);
    secondaryCards.push(["Std Dev", formatMs(summary.stdDev)]);
    secondaryCards.push(["Stored Runs", String(summary.totalStoredAttempts)]);
    secondaryCards.push(["Valid Clicks", String(summary.totalValidClicks ?? 0)]);
    secondaryCards.push(["False Starts", String(summary.falseStarts)]);
  }

  dom.cards.innerHTML = `
    <div class="stats-card-group stats-card-group-primary">
      ${primaryCards
        .map(([k, v]) => `<article class="card stats-card is-primary"><div class="k">${k}</div><div class="v">${v}</div></article>`)
        .join("")}
    </div>
    <div class="stats-card-group stats-card-group-secondary">
      ${secondaryCards
        .map(([k, v]) => `<article class="card stats-card is-secondary"><div class="k">${k}</div><div class="v">${v}</div></article>`)
        .join("")}
    </div>
  `;
}

function renderRecentAttempts(trials) {
  void trials;
}

function hideSessionSummary() {
  dom.sessionSummaryPanel.classList.add("hidden");
}

function renderSessionSummary() {
  if (!appState.activeSessionId) {
    hideSessionSummary();
    return;
  }

  const data = loadData();
  const run = getSessionRun(data, appState.activeSessionId);
  if (!run) {
    hideSessionSummary();
    return;
  }
  const allSummary = summarizeRuns(getAllRuns(data));
  const avgDelta =
    Number.isFinite(run.average) && Number.isFinite(allSummary.average) ? run.average - allSummary.average : NaN;
  const avgDeltaClass = deltaClassName(avgDelta);

  const completedRounds = run.validCount + run.falseStarts + run.missed;
  const cards = [
    { key: "Average", value: formatMs(run.average), valueClass: avgDeltaClass, primary: true },
    { key: "Best", value: formatMs(run.best), valueClass: "", primary: true },
    { key: "Worst", value: formatMs(run.worst), valueClass: "", primary: true },
    { key: "Time Played", value: formatDurationMs(run.timePlayedMs), valueClass: "", primary: false },
    { key: "Valid", value: String(run.validCount), valueClass: "", primary: false },
    { key: "False Starts", value: String(run.falseStarts), valueClass: "", primary: false },
    { key: "Missed", value: String(run.missed), valueClass: "", primary: false },
  ];
  const primaryCards = cards
    .filter((entry) => entry.primary)
    .map(
      ({ key, value, valueClass }) =>
        `<article class="card summary-card is-primary"><div class="k">${key}</div><div class="${`v ${valueClass}`.trim()}">${value}</div></article>`,
    )
    .join("");
  const secondaryCards = cards
    .filter((entry) => !entry.primary)
    .map(
      ({ key, value, valueClass }) =>
        `<article class="card summary-card is-secondary"><div class="k">${key}</div><div class="${`v ${valueClass}`.trim()}">${value}</div></article>`,
    )
    .join("");

  dom.sessionSummaryCards.innerHTML = `
    <div class="summary-card-group summary-card-group-primary">${primaryCards}</div>
    <div class="summary-card-group summary-card-group-secondary">${secondaryCards}</div>
  `;
  dom.sessionSummaryMeta.textContent = `Completed rounds: ${completedRounds}`;
  dom.sessionSummaryPanel.classList.remove("hidden");
}

function renderComparison(data) {
  const allRuns = getAllRuns(data);
  const allSummary = summarizeRuns(allRuns);

  dom.compareDateWrap.classList.toggle("hidden", dom.compareMode.value !== "date");
  dom.compareSessionWrap.classList.toggle("hidden", dom.compareMode.value !== "session");

  const sessionOptions = allRuns
    .map((run) => {
      const stamp = new Date(run.startedAt).toLocaleString();
      return { id: run.sessionId, label: `${stamp} (${run.validCount} valid)` };
    })
    .reverse();

  const previous = dom.compareSessionSelect.value;
  dom.compareSessionSelect.innerHTML = sessionOptions.length
    ? sessionOptions.map((entry) => `<option value="${entry.id}">${entry.label}</option>`).join("")
    : `<option value="">No runs available</option>`;
  if (sessionOptions.some((entry) => entry.id === previous)) {
    dom.compareSessionSelect.value = previous;
  }

  if (!appState.compareDateKey && allRuns.length) {
    appState.compareDateKey = localDateKey(allRuns[allRuns.length - 1].startedAt);
  }

  let selectedRuns = [];
  let selectedTitle = "Selection";

  if (dom.compareMode.value === "date") {
    const key = appState.compareDateKey;
    selectedTitle = key ? `Date ${key}` : "Selected date";
    selectedRuns = allRuns.filter((run) => localDateKey(run.startedAt) === key);
    renderCalendar(data);
  } else {
    const sessionId = dom.compareSessionSelect.value;
    selectedTitle = "Selected run";
    const run = allRuns.find((entry) => entry.sessionId === sessionId);
    selectedRuns = run ? [run] : [];
  }

  const selectedSummary = summarizeRuns(selectedRuns);
  const delta =
    Number.isFinite(selectedSummary.average) && Number.isFinite(allSummary.average) ? selectedSummary.average - allSummary.average : null;

  const cards = [
    ["Avg", formatMs(selectedSummary.average)],
    ["Runs", String(selectedSummary.validCount)],
    ["Time Played", formatDurationMs(selectedSummary.totalTimePlayedMs)],
    ["Delta vs All", formatSignedMs(delta)],
  ];

  dom.compareCards.innerHTML = cards
    .map(([k, v]) => {
      const valueClass = k === "Delta vs All" ? `v ${deltaClassName(delta)}`.trim() : "v";
      return `<article class="card"><div class="k">${k}</div><div class="${valueClass}">${v}</div></article>`;
    })
    .join("");

  dom.compareMeta.textContent = Number.isFinite(allSummary.average)
    ? `${selectedTitle} compared to all-time baseline: ${formatMs(allSummary.average)}`
    : "All-time average baseline: -";
}

function renderCalendar(data) {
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

  const daysInMonth = new Date(appState.calendarYear, appState.calendarMonth, 0).getDate();
  const firstDay = new Date(appState.calendarYear, monthIndex, 1);
  const mondayIndex = (firstDay.getDay() + 6) % 7;
  const sessionKeys = sessionDateKeys(data);

  const cells = [];
  for (let i = 0; i < mondayIndex; i += 1) {
    cells.push(`<button class="cal-day is-empty" type="button" tabindex="-1" aria-hidden="true"></button>`);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${appState.calendarYear}-${pad(appState.calendarMonth)}-${pad(day)}`;
    const isSelected = key === appState.compareDateKey;
    const hasSession = sessionKeys.has(key);
    const classes = ["cal-day"];
    if (isSelected) classes.push("is-selected");
    if (hasSession) classes.push("has-session");
    cells.push(`<button class="${classes.join(" ")}" type="button" data-date="${key}">${day}</button>`);
  }

  dom.calendarGrid.innerHTML = cells.join("");
}

function renderStatsDashboard() {
  const data = loadData();
  if (appState.page !== "stats") {
    return;
  }

  const scopedRuns = currentScopeRuns(data);
  const summary = summarizeRuns(scopedRuns);
  const hasScopedData = summary.validCount > 0;

  if (hasScopedData) {
    renderBaseStatsCards(summary);
  } else {
    dom.cards.innerHTML =
      '<article class="empty-state">No run data in this scope yet. Start and complete at least one run.</article>';
  }

  const timelineValues = timelineValuesFromLimit(summary.values);
  drawLineChart(dom.lineChart, timelineValues, { smoothTrend: dom.smoothTrendInput?.checked !== false });
  drawHistogram(dom.histChart, summary.values);
  renderRecentAttempts(scopedRuns);

  if (dom.historyContent.classList.contains("hidden")) {
    dom.compareCards.innerHTML =
      '<article class="empty-state">History is collapsed. Open "Show History" to compare runs or dates.</article>';
    dom.compareMeta.textContent = "Choose a mode after opening History.";
  } else {
    renderComparison(data);
  }

}

function scheduleStatsRender() {
  if (appState.statsRenderQueued) {
    return;
  }
  appState.statsRenderQueued = true;
  requestAnimationFrame(() => {
    appState.statsRenderQueued = false;
    renderStatsDashboard();
  });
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

function buildSessionSummary() {
  const values = appState.sessionValues.filter(Number.isFinite);
  const timePlayedMs =
    appState.sessionGameplayStartedAt > 0 ? Math.max(0, performance.now() - appState.sessionGameplayStartedAt) : null;
  if (!values.length) {
    return {
      average: null,
      median: null,
      best: null,
      worst: null,
      stdDev: null,
      timePlayedMs,
      validCount: 0,
      falseStarts: appState.sessionFalseStarts,
      missed: appState.sessionMissedTotal,
    };
  }
  const avg = values.reduce((sum, value) => sum + value, 0) / values.length;
  const med = median(values);
  const best = Math.min(...values);
  const worst = Math.max(...values);
  const sd = stdDev(values, avg);
  return {
    average: avg,
    median: med,
    best,
    worst,
    stdDev: sd,
    timePlayedMs,
    validCount: values.length,
    falseStarts: appState.sessionFalseStarts,
    missed: appState.sessionMissedTotal,
  };
}

function finishSession() {
  appState.running = false;
  appState.phase = "finished";
  clearTimers();
  playSound("finish");
  appState.endLockUntil = performance.now() + 1000;

  if (appState.settings) {
    const session = createSession(appState.settings);
    const summary = buildSessionSummary();
    saveSessionSummary(session.id, summary);
    appState.activeSessionId = session.id;
  }

  syncSessionActiveState();
  setZoneVisual("idle", "Run complete", "Click here to run again.");
  updateProgress("Finished");
  setSettingsDisabled(false);
  renderSessionSummary();
  scheduleStatsRender();
}

function abortCurrentSession() {
  clearTimers();
  appState.running = false;
  appState.phase = "finished";
  appState.endLockUntil = performance.now() + 1000;
  appState.round = 0;
  appState.rounds = 0;
  appState.lastRoundMs = null;
  appState.missedRuntime = 0;
  appState.sessionFalseStarts = 0;
  appState.sessionValues = [];
  appState.sessionGameplayStartedAt = 0;
  syncSessionActiveState();
  setSettingsDisabled(false);
  renderSessionSummary();
  setZoneVisual("idle", "Run aborted", "Press here to start a new run.");
  updateProgress("Idle");
  scheduleStatsRender();
}

function openStatisticsPage() {
  if (appState.page === "test" && appState.running) {
    abortCurrentSession();
  }
  setActivePage("stats");
}

function nextRound(delay = 520) {
  if (!appState.running) {
    return;
  }

  if (appState.round >= appState.rounds) {
    finishSession();
    return;
  }

  appState.round += 1;
  appState.phase = "waiting";
  updateProgress("Waiting for signal");
  const waitingSubtitle =
    appState.round >= 2 && Number.isFinite(appState.lastRoundMs)
      ? `Last result: ${appState.lastRoundMs.toFixed(1)} ms`
      : "Do not click yet.";
  setZoneVisual("waiting", "Wait...", waitingSubtitle);

  const waitMs = randomInt(appState.settings.delayMinMs, appState.settings.delayMaxMs);
  appState.timers.wait = setTimeout(() => {
    appState.phase = "ready";
    appState.signalAt = performance.now();
    updateProgress("Click now");
    setZoneVisual("ready", "CLICK!", `You have ${appState.settings.timeoutMs} ms.`);

    appState.timers.timeout = setTimeout(() => {
      if (appState.phase !== "ready") {
        return;
      }
      appState.phase = "result";
      appState.missedRuntime += 1;
      appState.sessionMissedTotal += 1;
      updateProgress("Missed window");
      setZoneVisual("result", "Too slow", "Missed attempts are ignored and not saved.");
      scheduleStatsRender();

      if (appState.settings.autoAdvance) {
        nextRound(420);
      }
    }, appState.settings.timeoutMs);
  }, Math.max(120, delay + waitMs));
}

function onZoneClick() {
  if (appState.page !== "test") {
    return;
  }

  if (!appState.running) {
    if (isAnyModalOpen()) {
      return;
    }
    if (performance.now() < appState.endLockUntil) {
      return;
    }
    startSession();
    return;
  }

  if (appState.phase === "waiting") {
    clearTimers();
    appState.phase = "result";
    appState.lastRoundMs = null;
    updateProgress("False start");
    const flashMs = triggerFalseStartFlash();
    appState.sessionFalseStarts += 1;
    scheduleStatsRender();
    if (appState.settings.autoAdvance) {
      clearTimeout(appState.timers.falseAdvance);
      appState.timers.falseAdvance = setTimeout(() => {
        appState.timers.falseAdvance = null;
        if (appState.running && appState.phase === "result") {
          nextRound(650);
        }
      }, flashMs + 90);
    }
    return;
  }

  if (appState.phase === "ready") {
    clearTimeout(appState.timers.timeout);
    appState.phase = "result";
    const clickAt = performance.now();
    const reactionMs = clickAt - appState.signalAt;

    if (reactionMs < CHEAT_THRESHOLD_MS) {
      appState.lastRoundMs = null;
      updateProgress("Cheat detected");
      setZoneVisual("false-start", "Cheat detected", "Round aborted and not saved.");
      playSound("anticheat");
      openCheatModal();
      scheduleStatsRender();
      return;
    }

    if (reactionMs > appState.settings.timeoutMs) {
      appState.missedRuntime += 1;
      appState.sessionMissedTotal += 1;
      appState.lastRoundMs = null;
      updateProgress("Missed window");
      setZoneVisual("result", "Too slow", "Missed attempts are ignored and not saved.");
      scheduleStatsRender();
      if (appState.settings.autoAdvance) {
        nextRound(420);
      }
      return;
    }

    updateProgress("Recorded");
    appState.lastRoundMs = reactionMs;
    setZoneVisual(
      "result",
      `${reactionMs.toFixed(1)} ms`,
      "Valid attempt saved.",
    );
    appState.sessionValues.push(reactionMs);
    playSound("hit");
    scheduleStatsRender();
    if (appState.settings.autoAdvance) {
      nextRound(520);
    }
  }
}

function startSession() {
  if (appState.running) {
    return;
  }

  const { settings, error } = validateSettings();
  dom.settingsError.textContent = error || "";
  if (error) {
    return;
  }

  appState.sessionMissedTotal = 0;
  appState.sessionFalseStarts = 0;
  appState.sessionValues = [];
  appState.sessionGameplayStartedAt = 0;
  appState.running = true;
  appState.phase = "idle";
  appState.round = 0;
  appState.rounds = settings.rounds;
  appState.lastRoundMs = null;
  appState.settings = settings;
  appState.missedRuntime = 0;
  syncSessionActiveState();

  setSettingsDisabled(true);
  initSounds();

  const startGameplay = () => {
    appState.sessionGameplayStartedAt = performance.now();
    nextRound(0);
  };

  if (settings.countdown) {
    setZoneVisual("idle", "3", "Get ready...");
    updateProgress("Countdown");
    playSound("countdown");
    let countdown = 3;
    appState.timers.countdown = setInterval(() => {
      countdown -= 1;
      if (countdown <= 0) {
        clearInterval(appState.timers.countdown);
        appState.timers.countdown = null;
        playSound("start");
        startGameplay();
        return;
      }
      setZoneVisual("idle", String(countdown), "Get ready...");
      playSound("countdown");
    }, 1000);
    return;
  }

  startGameplay();
}

function clearAll() {
  clearTimers();
  clearAllData();
  appState.running = false;
  appState.phase = "idle";
  appState.round = 0;
  appState.rounds = 0;
  appState.lastRoundMs = null;
  appState.missedRuntime = 0;
  appState.sessionMissedTotal = 0;
  appState.sessionFalseStarts = 0;
  appState.sessionValues = [];
  appState.sessionGameplayStartedAt = 0;
  appState.activeSessionId = null;
  syncSessionActiveState();
  setSettingsDisabled(false);
  hideSessionSummary();
  setZoneVisual("idle", "Ready", "Click here to start a run.");
  updateProgress("Idle");
  scheduleStatsRender();
}

function openClearModal() {
  dom.confirmModal.classList.remove("hidden");
  dom.cancelClearBtn.focus();
}

function closeClearModal() {
  dom.confirmModal.classList.add("hidden");
}

function openCheatModal() {
  dom.cheatModal.classList.remove("hidden");
  dom.cheatAcknowledgeBtn.focus();
}

function closeCheatModal() {
  dom.cheatModal.classList.add("hidden");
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

function exportJson() {
  const json = exportDataString();
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reflexify-click-speed-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importJson(file) {
  try {
    const text = await file.text();
    importDataString(text);
    appState.activeSessionId = null;
    appState.missedRuntime = 0;
    appState.sessionMissedTotal = 0;
    appState.sessionFalseStarts = 0;
    appState.sessionValues = [];
    appState.sessionGameplayStartedAt = 0;
    appState.lastRoundMs = null;
    appState.running = false;
    syncSessionActiveState();
    hideSessionSummary();
    scheduleStatsRender();
    setZoneVisual("idle", "Import complete", "Loaded saved dataset.");
    openImportSuccessModal();
  } catch {
    dom.settingsError.textContent = "Import failed: invalid JSON format.";
  }
}

function bindEvents() {
  dom.navTestBtn.addEventListener("click", () => setActivePage("test"));
  dom.navStatsBtn.addEventListener("click", openStatisticsPage);

  dom.testZone.addEventListener("pointerdown", (event) => {
    // React on press-down, not release, for precise click timing.
    event.preventDefault();
    onZoneClick();
  });
  dom.focusModeBtn.addEventListener("click", () => setFocusMode(!appState.focusMode));
  dom.abortRunBtn.addEventListener("click", () => {
    if (appState.running) {
      abortCurrentSession();
    }
  });
  dom.clearDataBtn.addEventListener("click", openClearModal);
  dom.cancelClearBtn.addEventListener("click", closeClearModal);
  dom.confirmClearBtn.addEventListener("click", () => {
    clearAll();
    closeClearModal();
  });
  dom.cheatAcknowledgeBtn.addEventListener("click", () => {
    closeCheatModal();
    if (appState.running && appState.phase === "result") {
      nextRound(520);
    }
  });
  dom.importSuccessCloseBtn?.addEventListener("click", closeImportSuccessModal);

  dom.exportBtn.addEventListener("click", exportJson);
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
  dom.resetDefaultsBtn.addEventListener("click", applyDefaultSettings);
  [
    dom.roundsInput,
    dom.delayMinInput,
    dom.delayMaxInput,
    dom.timeoutInput,
    dom.countdownInput,
    dom.autoAdvanceInput,
    dom.soundInput,
    dom.hotkeysInput,
  ].forEach((element) => {
    const eventName = element.type === "checkbox" ? "change" : "input";
    element.addEventListener(eventName, saveUiSettings);
  });
  dom.soundInput.addEventListener("change", updateSoundControlsVisibility);
  dom.settingsToggleBtn.addEventListener("click", () => toggleSettingsPanel());
  dom.hotkeysInput.addEventListener("change", updateHotkeyHint);
  dom.historyToggleBtn.addEventListener("click", () => toggleHistory());
  dom.timelineLimit.addEventListener("change", scheduleStatsRender);
  dom.smoothTrendInput.addEventListener("change", scheduleStatsRender);
  dom.advancedMetricsInput.addEventListener("change", scheduleStatsRender);
  dom.compareMode.addEventListener("change", scheduleStatsRender);
  dom.compareSessionSelect.addEventListener("change", scheduleStatsRender);
  if (dom.calendarPrevBtn) {
    dom.calendarPrevBtn.addEventListener("click", () => {
      appState.calendarMonth -= 1;
      if (appState.calendarMonth < 1) {
        appState.calendarMonth = 12;
        appState.calendarYear -= 1;
      }
      scheduleStatsRender();
    });
  }
  if (dom.calendarNextBtn) {
    dom.calendarNextBtn.addEventListener("click", () => {
      appState.calendarMonth += 1;
      if (appState.calendarMonth > 12) {
        appState.calendarMonth = 1;
        appState.calendarYear += 1;
      }
      scheduleStatsRender();
    });
  }
  if (dom.calendarGrid) {
    dom.calendarGrid.addEventListener("click", (event) => {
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
  }

  dom.importInput.addEventListener("change", () => {
    const file = dom.importInput.files?.[0];
    if (!file) {
      return;
    }
    importJson(file);
    dom.importInput.value = "";
  });

  window.addEventListener("resize", () => {
    if (appState.page === "stats") {
      scheduleStatsRender();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!dom.hotkeysInput.checked) {
      return;
    }
    if (event.code === "Escape") {
      if (!dom.confirmModal.classList.contains("hidden")) {
        closeClearModal();
        return;
      }
      if (!dom.cheatModal.classList.contains("hidden")) {
        closeCheatModal();
        return;
      }
      if (appState.page === "test" && appState.running) {
        abortCurrentSession();
        return;
      }
    }

    if (isAnyModalOpen()) {
      return;
    }

    if (event.code === "Space") {
      if (appState.page !== "test") {
        return;
      }
      event.preventDefault();
      onZoneClick();
    }
  });

  document.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    if (appState.focusMode !== active) {
      appState.focusMode = active;
      document.body.classList.toggle("focus-mode", active);
      dom.focusModeBtn.textContent = active ? "Exit Focus" : "Focus Mode";
    }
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
  dom.cheatModal.addEventListener("click", (event) => {
    if (event.target === dom.cheatModal) {
      closeCheatModal();
    }
  });
}

function init() {
  const now = new Date();
  appState.calendarYear = now.getFullYear();
  appState.calendarMonth = now.getMonth() + 1;
  const savedUiSettings = readUiSettings();
  applyUiSettings(savedUiSettings);
  bindEvents();
  updateVolumeLabel();
  updateSoundControlsVisibility();
  updateHotkeyHint();
  syncSessionActiveState();
  setActivePage("test");
  toggleHistory(false);
  setZoneVisual("idle", "Ready", "Click here to start a run.");
  updateProgress("Idle");
  scheduleStatsRender();

  void initStorage().then(() => {
    updateProgress("Idle");
    scheduleStatsRender();
  });
}

init();



