const histogramState = new WeakMap();
const lineChartState = new WeakMap();
const FONT_BODY = '"Manrope", "Segoe UI", sans-serif';
const FONT_HEADING = '"Sora", "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono", "IBM Plex Mono", monospace';

function getUnitSuffix(options) {
  return typeof options?.unitSuffix === "string" ? options.unitSuffix : "ms";
}

function formatWithUnit(value, suffix, decimals = 0) {
  return `${Number(value).toFixed(decimals)}${suffix}`;
}

function prepareCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth || canvas.width;
  const cssHeight = canvas.clientHeight || canvas.height;
  canvas.width = Math.floor(cssWidth * ratio);
  canvas.height = Math.floor(cssHeight * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  return { ctx, width: cssWidth, height: cssHeight };
}

function drawEmpty(ctx, width, height, message) {
  ctx.fillStyle = "#89a0bd";
  ctx.font = `600 14px ${FONT_BODY}`;
  ctx.textAlign = "center";
  ctx.fillText(message, width / 2, height / 2);
}

function getHistogramState(canvas) {
  if (!histogramState.has(canvas)) {
    histogramState.set(canvas, {
      values: [],
      options: {},
      bars: [],
      ranges: [],
      hoverIndex: -1,
      bound: false,
    });
  }
  return histogramState.get(canvas);
}

function getLineChartState(canvas) {
  if (!lineChartState.has(canvas)) {
    lineChartState.set(canvas, {
      values: [],
      options: {},
      points: [],
      hoverIndex: -1,
      hoverable: false,
      bound: false,
    });
  }
  return lineChartState.get(canvas);
}

function drawTooltip(ctx, x, y, text, bounds) {
  ctx.font = `500 11px ${FONT_MONO}`;
  const padX = 8;
  const boxH = 24;
  const textWidth = ctx.measureText(text).width;
  const boxW = textWidth + padX * 2;
  const margin = 6;

  let boxX = x - boxW / 2;
  if (boxX < margin) {
    boxX = margin;
  }
  if (boxX + boxW > bounds.width - margin) {
    boxX = bounds.width - margin - boxW;
  }

  let boxY = y - boxH - 10;
  if (boxY < margin) {
    boxY = Math.min(bounds.height - margin - boxH, y + 10);
  }

  ctx.fillStyle = "rgba(6, 12, 20, 0.95)";
  ctx.strokeStyle = "#4b6585";
  ctx.lineWidth = 1;

  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeRect(boxX, boxY, boxW, boxH);
  }

  ctx.fillStyle = "#dce8f8";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2 + 0.5);
}

function withAlpha(color, alpha) {
  if (!color) {
    return `rgba(69, 178, 255, ${alpha})`;
  }
  const hex = color.trim();
  if (hex.startsWith("#") && hex.length === 7) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (hex.startsWith("rgb(")) {
    return hex.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
  }
  if (hex.startsWith("rgba(")) {
    return hex.replace(/rgba\(([^)]+)\)/, (_, inner) => {
      const parts = inner.split(",").map((p) => p.trim());
      if (parts.length >= 3) {
        return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`;
      }
      return `rgba(69, 178, 255, ${alpha})`;
    });
  }
  return `rgba(69, 178, 255, ${alpha})`;
}

function bindHistogramEvents(canvas) {
  const state = getHistogramState(canvas);
  if (state.bound) {
    return;
  }
  state.bound = true;

  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    let nextHover = -1;
    state.bars.forEach((bar, index) => {
      if (x >= bar.x && x <= bar.x + bar.w && y >= bar.y && y <= bar.y + bar.h) {
        nextHover = index;
      }
    });

    if (nextHover !== state.hoverIndex) {
      state.hoverIndex = nextHover;
      drawHistogram(canvas, state.values, state.options);
    }
  });

  canvas.addEventListener("mouseleave", () => {
    if (state.hoverIndex !== -1) {
      state.hoverIndex = -1;
      drawHistogram(canvas, state.values, state.options);
    }
  });
}

function bindLineChartEvents(canvas) {
  const state = getLineChartState(canvas);
  if (state.bound) {
    return;
  }
  state.bound = true;

  canvas.addEventListener("mousemove", (event) => {
    if (!state.hoverable || !state.points.length) {
      canvas.style.cursor = "default";
      if (state.hoverIndex !== -1) {
        state.hoverIndex = -1;
        drawLineChart(canvas, state.values, state.options);
      }
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const maxDistance = 10;
    let nextHover = -1;
    let bestDistance = maxDistance;

    state.points.forEach((point, index) => {
      const dx = x - point.x;
      const dy = y - point.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= bestDistance) {
        bestDistance = distance;
        nextHover = index;
      }
    });

    canvas.style.cursor = nextHover >= 0 ? "crosshair" : "default";
    if (nextHover !== state.hoverIndex) {
      state.hoverIndex = nextHover;
      drawLineChart(canvas, state.values, state.options);
    }
  });

  canvas.addEventListener("mouseleave", () => {
    canvas.style.cursor = "default";
    if (state.hoverIndex !== -1) {
      state.hoverIndex = -1;
      drawLineChart(canvas, state.values, state.options);
    }
  });
}

export function drawLineChart(canvas, values, options = {}) {
  bindLineChartEvents(canvas);
  const lineState = getLineChartState(canvas);
  lineState.values = [...values];
  lineState.options = { ...options };

  const { ctx, width, height } = prepareCanvas(canvas);
  const unitSuffix = getUnitSuffix(options);
  const multiSeries = Array.isArray(options.multiSeries)
    ? options.multiSeries.filter(
        (series) =>
          series &&
          Array.isArray(series.values) &&
          series.values.some((value) => Number.isFinite(value)),
      )
    : [];

  if (multiSeries.length) {
    lineState.points = [];
    lineState.hoverable = false;
    lineState.hoverIndex = -1;
    canvas.style.cursor = "default";

    const pad = { top: 24, right: 20, bottom: 30, left: 46 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const allValues = multiSeries.flatMap((series) => series.values).filter(Number.isFinite);
    if (!allValues.length) {
      drawEmpty(ctx, width, height, "No valid reaction data yet");
      return;
    }
    const min = Math.min(...allValues);
    const max = Math.max(...allValues);
    const range = Math.max(20, max - min);

    ctx.strokeStyle = "#2a3d57";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, height - pad.bottom);
    ctx.lineTo(width - pad.right, height - pad.bottom);
    ctx.stroke();

    ctx.fillStyle = "#8aa3bf";
    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.textAlign = "right";
    ctx.fillText(formatWithUnit(max, unitSuffix, 0), pad.left - 8, pad.top + 4);
    ctx.fillText(formatWithUnit(min, unitSuffix, 0), pad.left - 8, height - pad.bottom);

    const smoothTrend = options.smoothTrend === true;
    const windowSize = 7;

    multiSeries.forEach((series, seriesIndex) => {
      const points = series.values
        .map((value) => (Number.isFinite(value) ? value : NaN))
        .filter((value) => Number.isFinite(value));
      if (!points.length) {
        return;
      }
      const drawValues = smoothTrend
        ? points.map((_, index) => {
            const start = Math.max(0, index - windowSize + 1);
            const slice = points.slice(start, index + 1);
            return slice.reduce((sum, entry) => sum + entry, 0) / slice.length;
          })
        : points;
      const color = series.color || (seriesIndex === 0 ? "#45b2ff" : "#3ddc97");

      ctx.strokeStyle = color;
      ctx.lineWidth = smoothTrend ? 2.6 : 2.1;
      ctx.beginPath();
      drawValues.forEach((value, index) => {
        const x = pad.left + (index / Math.max(drawValues.length - 1, 1)) * innerW;
        const y = pad.top + ((max - value) / range) * innerH;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    const legendItems = multiSeries.map((series, index) => ({
      label: series.label || `Series ${index + 1}`,
      color: series.color || (index === 0 ? "#45b2ff" : "#3ddc97"),
    }));

    const lineW = 16;
    const itemGap = 14;
    const textGap = 6;
    ctx.font = `600 11px ${FONT_HEADING}`;
    const itemWidths = legendItems.map((item) => lineW + textGap + ctx.measureText(item.label).width);
    const totalLegendW = itemWidths.reduce((sum, entry) => sum + entry, 0) + itemGap * Math.max(0, legendItems.length - 1);
    let legendX = width - pad.right - totalLegendW;
    if (legendX < pad.left + 8) {
      legendX = pad.left + 8;
    }
    const legendY = pad.top - 8;

    legendItems.forEach((item, index) => {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(legendX, legendY);
      ctx.lineTo(legendX + lineW, legendY);
      ctx.stroke();
      ctx.fillStyle = "#cfe0f3";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(item.label, legendX + lineW + textGap, legendY);
      legendX += itemWidths[index] + itemGap;
    });

    return;
  }

  if (!values.length) {
    lineState.points = [];
    lineState.hoverable = false;
    lineState.hoverIndex = -1;
    canvas.style.cursor = "default";
    drawEmpty(ctx, width, height, "No valid reaction data yet");
    return;
  }

  const pad = { top: 20, right: 20, bottom: 30, left: 46 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(20, max - min);

  ctx.strokeStyle = "#2a3d57";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, height - pad.bottom);
  ctx.lineTo(width - pad.right, height - pad.bottom);
  ctx.stroke();

  ctx.fillStyle = "#8aa3bf";
  ctx.font = `500 12px ${FONT_MONO}`;
  ctx.textAlign = "right";
  ctx.fillText(formatWithUnit(max, unitSuffix, 0), pad.left - 8, pad.top + 4);
  ctx.fillText(formatWithUnit(min, unitSuffix, 0), pad.left - 8, height - pad.bottom);

  const smoothTrend = options.smoothTrend === true;
  const linePoints = values.map((value, index) => ({
    x: pad.left + (index / Math.max(values.length - 1, 1)) * innerW,
    y: pad.top + ((max - value) / range) * innerH,
  }));
  lineState.points = linePoints;
  lineState.hoverable = !smoothTrend;

  const baseLineColor = options.color || "#45b2ff";

  if (smoothTrend) {
    lineState.hoverIndex = -1;
    canvas.style.cursor = "default";
    // Raw line stays visible but subtle; smoothed line carries the main trend.
    ctx.strokeStyle = withAlpha(baseLineColor, 0.3);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    linePoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();

    const windowSize = 7;
    const smoothed = values.map((_, index) => {
      const start = Math.max(0, index - windowSize + 1);
      const slice = values.slice(start, index + 1);
      return slice.reduce((sum, entry) => sum + entry, 0) / slice.length;
    });

    ctx.strokeStyle = baseLineColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    smoothed.forEach((value, index) => {
      const x = linePoints[index].x;
      const y = pad.top + ((max - value) / range) * innerH;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  } else {
    ctx.strokeStyle = baseLineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    linePoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
  }

  const avg = values.reduce((sum, value) => sum + value, 0) / values.length;
  const avgY = pad.top + ((max - avg) / range) * innerH;
  ctx.strokeStyle = "#ff9f43";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(pad.left, avgY);
  ctx.lineTo(width - pad.right, avgY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#ffbf86";
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.textAlign = "left";
  ctx.fillText(`Avg ${formatWithUnit(avg, unitSuffix, 0)}`, pad.left + 6, Math.max(pad.top + 12, avgY - 6));

  if (!smoothTrend) {
    ctx.fillStyle = withAlpha(baseLineColor, 0.7);
    linePoints.forEach((point) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
      ctx.fill();
    });

    if (lineState.hoverIndex >= 0 && lineState.hoverIndex < linePoints.length) {
      const hoveredPoint = linePoints[lineState.hoverIndex];
      const hoveredValue = values[lineState.hoverIndex];
      ctx.strokeStyle = withAlpha(baseLineColor, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hoveredPoint.x, hoveredPoint.y, 5, 0, Math.PI * 2);
      ctx.stroke();
      drawTooltip(ctx, hoveredPoint.x, hoveredPoint.y - 4, formatWithUnit(hoveredValue, unitSuffix, 1), { width, height });
    }
  }
}

export function drawHistogram(canvas, values, options = {}) {
  bindHistogramEvents(canvas);
  const state = getHistogramState(canvas);
  state.values = [...values];
  state.options = { ...options };

  const { ctx, width, height } = prepareCanvas(canvas);
  const unitSuffix = getUnitSuffix(options);
  if (!values.length) {
    state.bars = [];
    state.ranges = [];
    state.hoverIndex = -1;
    drawEmpty(ctx, width, height, "No valid reaction data yet");
    return;
  }

  const bins = 8;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const step = span / bins;
  const counts = Array.from({ length: bins }, () => 0);

  values.forEach((value) => {
    const index = Math.min(bins - 1, Math.floor((value - min) / step));
    counts[index] += 1;
  });

  const pad = { top: 20, right: 18, bottom: 35, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const maxCount = Math.max(...counts);
  const barW = innerW / bins;
  const bars = [];
  const ranges = [];

  ctx.strokeStyle = "#2a3d57";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, height - pad.bottom);
  ctx.lineTo(width - pad.right, height - pad.bottom);
  ctx.stroke();

  const barColor = options.color || "#3ddc97";
  const barHoverColor = options.hoverColor || withAlpha(barColor, 0.9);

  counts.forEach((count, i) => {
    const h = maxCount ? (count / maxCount) * innerH : 0;
    const x = pad.left + i * barW + 4;
    const y = height - pad.bottom - h;
    const w = Math.max(4, barW - 8);

    const isHover = i === state.hoverIndex;
    ctx.fillStyle = isHover ? barHoverColor : barColor;
    ctx.fillRect(x, y, w, h);

    bars.push({ x, y, w, h });
    const from = min + step * i;
    const to = i === bins - 1 ? max : min + step * (i + 1);
    ranges.push({ from, to, count });
  });

  state.bars = bars;
  state.ranges = ranges;

  ctx.fillStyle = "#8aa3bf";
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(formatWithUnit(min, unitSuffix, 0), pad.left, height - 12);
  ctx.fillText(formatWithUnit(max, unitSuffix, 0), width - pad.right, height - 12);

  if (state.hoverIndex >= 0 && state.hoverIndex < ranges.length) {
    const hoveredBar = bars[state.hoverIndex];
    const hovered = ranges[state.hoverIndex];
    const label = `${formatWithUnit(hovered.from, unitSuffix, 0)}-${formatWithUnit(hovered.to, unitSuffix, 0)}`;
    drawTooltip(ctx, hoveredBar.x + hoveredBar.w / 2, hoveredBar.y, label, { width, height });
  }
}
