// Visually project the liquid surface from the engine's measured fill line.
// The engine's actual fluid geometry, volume, mixing and vessel masks stay in use.
import {getBenchBottlePerspective, projectBottleHeight} from './bench-bottle-perspective.js?v=bottle-perspective-rotation-3';
import {drawFlumeWater, hideFlumeWater} from './bench-flume-water.js?v=1';

const roundVessel = /(?:Beaker|Flask|Tube|Cylinder|Burette|Bottle|Funnel|Crucible)(?:OfDivide|\d+ml|WithSideNeck|WithBalancedPressure)?$/i;
const ellipseRatios = new Map([
  ['SmallBeaker', .21], ['BigBeaker', .23], ['HugeBeaker', .23],
  ['PlasticHugeBeaker', .23], ['DirtCup', .22], ['InsulationBeaker', .21],
  ['GasCollectingBottle', .20], ['GasCollectingBottleOfDivide', .20],
]);
const surfaces = new WeakMap();
const styledWater = new WeakMap();
const bottleLiquidMasks = new WeakMap();
const collectionBottles = new Set(['GasCollectingBottle', 'GasCollectingBottleOfDivide']);
// Positions in the photographed glass frame. The upper edge leaves the native
// mouth and shoulders in control. The lower edge follows the rounded base.
const bottleLeftWall = [[7, 0], [7, 205], [9, 250], [11, 283], [12, 300], [16, 328],
  [24, 346], [35, 356], [52, 366], [73, 372], [91, 374]];
const bottleInterior = bottleLeftWall.concat(bottleLeftWall.slice().reverse().map(([x, y]) => [222 - x, y]));
const palette = {body: 0x9bdbef, basin: 0xb5deef, basinBack: 0xe7f7ff, back: 0xc6edfa, top: 0xbeebf7,
  rearEdge: 0xf1fbff, frontEdge: 0x77bacd, reflection: 0xf9fdff};

function clipToGlass(points, glass) {
  // The glass outline is convex and runs counterclockwise in texture space.
  for (let i = 0; i < glass.length && points.length; i++) {
    const [x, y] = glass[i];
    const [nextX, nextY] = glass[(i + 1) % glass.length];
    const distance = point => (nextY - y) * (point.x - x) - (nextX - x) * (point.y - y);
    const clipped = [];
    let previous = points.at(-1);
    let previousDistance = distance(previous);
    for (const point of points) {
      const currentDistance = distance(point);
      if ((previousDistance >= 0) !== (currentDistance >= 0)) {
        const ratio = previousDistance / (previousDistance - currentDistance);
        clipped.push({x: previous.x + (point.x - previous.x) * ratio,
          y: previous.y + (point.y - previous.y) * ratio});
      }
      if (currentDistance >= 0) clipped.push(point);
      previous = point;
      previousDistance = currentDistance;
    }
    points = clipped;
  }
  return points;
}

function maskBottleLiquid(item) {
  const {bg, liquidGraContainer, liquidGraBgContainer, localCapacityVertex} = item;
  if (bg?.parent !== item || !liquidGraContainer || !liquidGraBgContainer || !localCapacityVertex?.length) return;
  let state = bottleLiquidMasks.get(item);
  if (!state) {
    const mask = new PIXI.Graphics();
    mask.name = 'lumen-bottle-liquid-mask';
    mask.allowGetBounds = false;
    mask.interactive = false;
    item.addChildAt(mask, 0);
    state = {mask, x: null, y: null, depth: null, underside: null};
    bottleLiquidMasks.set(item, state);
  }
  const {mask} = state;
  const projection = getBenchBottlePerspective(item);
  const origin = projection?.glassOrigin ?? bg.position;
  const depth = projection?.depth ?? 1;
  const underside = projection?.base.undersideVisible ?? 0;
  if (depth !== state.depth || underside !== state.underside || origin.x !== state.x || origin.y !== state.y) {
    // Reserve the exterior glass heel when the underside is facing up.
    const glass = bottleInterior.map(([x, y]) => {
      const inset = Math.max(0, y - 327) * .28 * underside;
      return [origin.x + x, origin.y + projectBottleHeight(y - inset, depth)];
    });
    const points = clipToGlass(localCapacityVertex, glass);
    if (points.length < 3) return;
    mask.clear();
    mask.beginFill(0xffffff);
    mask.drawPolygon(points.flatMap(({x, y}) => [x, y]));
    mask.endFill();
    state.x = origin.x;
    state.y = origin.y;
    state.depth = depth;
    state.underside = underside;
  }
  if (!liquidGraContainer.mask || liquidGraContainer.mask === item.capacityMask) liquidGraContainer.mask = mask;
  if (!liquidGraBgContainer.mask || liquidGraBgContainer.mask === item.capacityMask) liquidGraBgContainer.mask = mask;
}

function applyWaterColor(graphic, isWater, isBasin) {
  const previous = styledWater.get(graphic);
  if (!isWater) {
    if (previous) {
      graphic.blendMode = previous.blendMode;
      graphic.alpha = previous.alpha;
      graphic.tint = previous.tint;
      if (graphic.liquidBg) graphic.liquidBg.tint = previous.backgroundTint;
      styledWater.delete(graphic);
    }
    return;
  }
  if (!previous) {
    styledWater.set(graphic, {blendMode: graphic.blendMode, alpha: graphic.alpha,
      tint: graphic.tint, backgroundTint: graphic.liquidBg?.tint});
  }
  graphic.tint = isBasin ? palette.basin : palette.body;
  graphic.blendMode = PIXI.BLEND_MODES.NORMAL;
  if (isBasin) graphic.alpha = (styledWater.get(graphic).alpha ?? 1) * .78;
  if (graphic.liquidBg) graphic.liquidBg.tint = isBasin ? palette.basinBack : palette.back;
}

function horizontalEndpoints(graphic, vertices) {
  if (!vertices || vertices.length < 3) return null;
  // The engine can move the first point to the end when drawing its oscillation.
  const points = vertices.map(point => graphic.toGlobal(point, undefined, true));
  let widest = 0;
  let result = null;
  for (let index = 0; index < points.length; index++) {
    const first = points[index];
    const second = points[(index + 1) % points.length];
    const span = Math.abs(second.x - first.x);
    if (span <= widest || Math.abs(second.y - first.y) > .02 * span + .75) continue;
    widest = span;
    result = first.x < second.x ? [first, second] : [second, first];
  }
  if (!result || widest < 5) return null;
  // A side or bottom in a wedge can also be horizontal. The fluid line is the
  // highest adjacent pair in the filled polygon, within a small wave tolerance.
  const surfaceY = (result[0].y + result[1].y) / 2;
  if (points.some(point => point.y < surfaceY - Math.max(1.5, .025 * widest))) {
    // Prefer the original end points when the vessel grows wider below the line.
    const topY = Math.min(...points.map(point => point.y));
    const top = points.filter(point => point.y <= topY + 1).sort((a, b) => a.x - b.x);
    return top.length > 1 && top.at(-1).x - top[0].x >= 5 ? [top[0], top.at(-1)] : null;
  }
  return result;
}

function capacityOutline(item) {
  return (item.topGlobalAry || item.globalAry || []).filter(point => Number.isFinite(point?.x + point?.y));
}

function interiorAt(outline, x, y, allowance = 0) {
  if (outline.length < 3) return x;
  const intersections = [];
  for (let index = 0; index < outline.length; index++) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    if ((a.y > y) === (b.y > y)) continue;
    intersections.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
  }
  intersections.sort((a, b) => a - b);
  let nearest = null;
  for (let index = 0; index + 1 < intersections.length; index += 2) {
    const left = intersections[index] - allowance;
    const right = intersections[index + 1] + allowance;
    const candidate = Math.max(left, Math.min(right, x));
    if (nearest === null || Math.abs(candidate - x) < Math.abs(nearest - x)) nearest = candidate;
  }
  return nearest ?? x;
}

function roundSurface(left, right, y, depth) {
  const center = (left + right) / 2;
  const radius = (right - left) / 2;
  return [-1, 1].map(side => Array.from({length: 25}, (_, index) => {
    const angle = Math.PI * (1 - index / 24);
    return [center + Math.cos(angle) * radius, y + side * Math.sin(angle) * depth];
  }));
}

function basinSurface(left, right, y, depth) {
  const inset = depth * .62;
  return [
    [[left, y + 1], [left + inset, y - depth], [right - inset, y - depth], [right, y + 1]],
    [[left, y + 1], [right, y + 1]],
  ];
}

function drawSurface(item, graphic, line, isBasin, isWater) {
  const [start, end] = line;
  const width = end.x - start.x;
  const centerY = (start.y + end.y) / 2;
  const outline = capacityOutline(item);
  const top = outline.length ? Math.min(...outline.map(point => point.y)) : centerY - width;
  const bottom = outline.length ? Math.max(...outline.map(point => point.y)) : centerY + width;
  const nominal = width * (isBasin ? .058 : (ellipseRatios.get(item.name) ?? .20) / 2);
  const depth = Math.min(nominal, Math.max(0, (centerY - top) * .8),
    Math.max(0, (bottom - centerY) * (isBasin ? 2 : .9)));
  if (depth < .45) return null;

  const parent = graphic.parent;
  let state = surfaces.get(item);
  if (!state || state.graphic.destroyed || state.graphic.parent !== parent) {
    if (state?.graphic.parent) state.graphic.destroy();
    const surface = new PIXI.Graphics();
    surface.name = 'lumen-liquid-surface';
    surface.allowGetBounds = false;
    surface.interactive = false;
    parent.addChild(surface);
    state = {graphic: surface, signature: ''};
    surfaces.set(item, state);
  }
  state.graphic.visible = true;
  const matrix = parent.worldTransform;
  const signature = [start.x, end.x, centerY, depth, matrix.a, matrix.b, matrix.c, matrix.d,
    matrix.tx, matrix.ty, isWater, graphic.liquidColor, graphic.liquidAlpha]
    .map(value => typeof value === 'number' ? Number(value.toFixed(3)) : value).join('/');
  if (signature === state.signature) return state;
  state.signature = signature;
  const [back, front] = isBasin ? basinSurface(start.x, end.x, centerY, depth)
    : roundSurface(start.x + .3, end.x - .3, centerY, depth);
  const projected = points => points.map(([x, y]) => parent.toLocal({
    x: interiorAt(outline, x, y, .2), y,
  }, undefined, undefined, true));
  const rear = projected(back);
  const near = projected(front);
  const trace = (graphics, points) => {
    graphics.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) graphics.lineTo(point.x, point.y);
  };
  const surface = state.graphic;
  const color = isWater ? palette.top : graphic.liquidColor ?? 0xe1e6e9;
  const paint = isWater ? (isBasin ? .30 : .26) : Math.min(.48, .22 + (graphic.liquidAlpha || 0) * .25);
  surface.clear();
  surface.beginFill(color, paint);
  trace(surface, rear.concat([...near].reverse()));
  surface.closePath();
  surface.endFill();
  const stroke = Math.min(3, Math.max(1, width * .006)) / Math.max(.1, Math.hypot(matrix.a, matrix.b));
  surface.lineStyle(stroke, palette.rearEdge, isWater ? .80 : .42);
  trace(surface, rear);
  surface.lineStyle(stroke * .8, isWater ? palette.frontEdge : color, isWater ? .59 : .46);
  trace(surface, near);
  if (width > 28) {
    const reflectionY = centerY - depth * .31;
    surface.lineStyle(stroke * .66, palette.reflection, isWater ? .62 : .24);
    trace(surface, projected([[start.x + width * .19, reflectionY],
      [start.x + width * (isBasin ? .54 : .43), reflectionY - depth * .07]]));
    if (isBasin && isWater) {
      surface.lineStyle(stroke * .5, palette.reflection, .48);
      trace(surface, projected([[start.x + width * .63, centerY - depth * .59],
        [start.x + width * .85, centerY - depth * .64]]));
    }
  }
  return state;
}

export function updateBenchWater(items) {
  for (const item of items) {
    const isFlume = item.name === 'Flume';
    const isBasin = isFlume || item.name === 'WasteWaterVat';
    const eligible = isBasin || roundVessel.test(item.name) || ellipseRatios.has(item.name);
    if (!eligible || !item.visible || !item.liquidGra?.length) {
      if (isFlume) hideFlumeWater(item);
      const state = surfaces.get(item);
      if (state) state.graphic.visible = false;
      continue;
    }
    const fills = item.liquidGra.filter(graphic => graphic?.parent && graphic.visible && graphic.graphicsData?.length);
    if (fills.length && collectionBottles.has(item.name)) maskBottleLiquid(item);
    const exposed = fills.at(-1);
    const volume = item.getCurrentCapacity?.();
    const total = item.getTotalCapacity?.();
    const stableFill = exposed && volume > .02 && !item.isPourOut;
    const canShowSurface = stableFill && (!total || volume < total * .985);
    const line = (canShowSurface || (isFlume && stableFill)) &&
      horizontalEndpoints(exposed, exposed.curLocalVertex || exposed.vertex || item.localLiquidVertex);
    for (const layer of fills) {
      const isWater = layer.med?.name === 'H2O' && (layer.solute?.capacity || 0) < 1e-8
        && layer.liquidColor === 0xffffff;
      applyWaterColor(layer, isWater, isBasin);
    }
    if (isFlume) {
      if (fills.length === 1 && styledWater.has(exposed) && drawFlumeWater(item, fills, line)) {
        const state = surfaces.get(item);
        if (state) state.graphic.visible = false;
        continue;
      }
      hideFlumeWater(item);
    }
    if (!canShowSurface || !line || !drawSurface(item, exposed, line, isBasin, styledWater.has(exposed))) {
      const state = surfaces.get(item);
      if (state) state.graphic.visible = false;
    }
  }
}
