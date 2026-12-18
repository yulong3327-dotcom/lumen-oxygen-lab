import {projectBottleHeight} from "./bench-bottle-perspective.js?v=bottle-perspective-rotation-3";

const projectedBottles = new WeakMap();
const rimRatio = .20;
const halfMarkWidth = 40;
const scaleTop = 121;
const scaleBottom = 303;

function drawProjectedLines(graphics, levels, radius, view) {
  graphics.clear();
  graphics.lineStyle(4, 0xff0000, .9);
  const facing = view?.facing ?? 1;
  const verticalRadius = radius * rimRatio * facing;
  const rise = x => verticalRadius * (1 - Math.sqrt(1 - (x / radius) ** 2));
  const offset = view ? view.glassOrigin.y - graphics.y : 0;
  const top = Math.min(...levels) - offset;
  const span = Math.max(...levels) - offset - top;
  const displayedSpan = Math.min(span, scaleBottom - scaleTop);
  // The engine supplies equal-volume levels. Fit their relative spacing to
  // the cylindrical glass face when a fill level lands beyond the print area.
  const displayedTop = Math.max(scaleTop, Math.min(top, scaleBottom - displayedSpan));
  for (const mark of levels) {
    const height = displayedTop + (span > 0 ? (mark - offset - top) * displayedSpan / span : 0);
    const level = view ? offset + projectBottleHeight(height, view.depth) : mark;
    graphics.moveTo(-halfMarkWidth, level - rise(halfMarkWidth));
    for (let x = -30; x <= halfMarkWidth; x += 10) {
      graphics.lineTo(x, level - rise(x));
    }
  }
}

function readExistingLevels(graphics) {
  const data = graphics.graphicsData ?? graphics.geometry?.graphicsData;
  if (!Array.isArray(data) || data.length !== 5) return [];
  return data.flatMap(entry => {
    const points = entry.shape?.points ?? entry.points;
    if (points?.length !== 4 || points[0] !== -halfMarkWidth
        || points[2] !== halfMarkWidth || points[1] !== points[3]) return [];
    return Number.isFinite(points[1]) ? [points[1]] : [];
  });
}

export function projectBottleGraduations(item, view) {
  if (item.name !== "GasCollectingBottleOfDivide" || !item.partLine
      || typeof item.drawPartLine !== "function") return;
  let state = projectedBottles.get(item);
  if (!state) {
    const radius = item.localBounds?.width / 2;
    if (!(radius > halfMarkWidth)) return;
    state = {radius, levels: readExistingLevels(item.partLine), view};
    const nativeDraw = item.drawPartLine;
    item.drawPartLine = function (levels) {
      if (Array.isArray(levels) && levels.length === 5 && levels.every(Number.isFinite)) {
        state.levels = levels.slice();
        return drawProjectedLines(this.partLine, state.levels, radius, state.view);
      }
      state.levels = [];
      return nativeDraw.call(this, levels);
    };
    projectedBottles.set(item, state);
  }
  state.view = view;
  const facing = view ? Math.round(view.facing * 500) : null;
  if (state.facing === facing) return;
  state.facing = facing;
  if (state.levels.length === 5) drawProjectedLines(item.partLine, state.levels, state.radius, view);
}
