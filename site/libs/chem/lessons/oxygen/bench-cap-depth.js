// The front rim of a seated glass stopper should draw over its shank.
// Trace the two halves of the photographed rim in the corresponding atlas frame.
const bottleRims = new Map([
  ['232,2,167,237', {x: 82, y: 12, radius: 36, depth: 8, band: 4}], // solid white
  ['166,2,173,289', {x: 84, y: 7, radius: 35, depth: 5, band: 4}], // liquid white
  ['88,2,173,289', {x: 84, y: 25, radius: 35, depth: 19, band: 4}], // narrow mouth
  ['75,2,167,237', {x: 82, y: 23, radius: 35, depth: 18, band: 4}], // wide mouth
  ['102,2,167,237', {x: 82, y: 23, radius: 36, depth: 18, band: 4}], // wide mouth
]);
const bottleTypes = new Set([
  'BaseSolidMedicine', 'BaseLiquidWhiteBottleMedicine', 'BaseLiquidSmallWhiteMedicine',
  'NarrowMouthedBottle', 'WideMouthedBottle', 'WildMouthedBottle',
]);
const layers = new WeakMap();
const origin = {x: 0, y: 0};
const screenPoint = {x: 0, y: 0};

function findBottleRim(item) {
  const type = item.medTypeName ?? item.name;
  if (type && !bottleTypes.has(type)) return;
  for (const glass of [...(item.bg?.children ?? []), ...item.children]) {
    if (!glass.visible || !glass.texture?.valid || glass.texture.rotate) continue;
    const {x, y, width, height} = glass.texture.frame;
    const rim = bottleRims.get([x, y, width, height].join(','));
    if (rim) return {glass, rim};
  }
}

function makeRimBand(texture, rim, side) {
  const sprite = new PIXI.Sprite(texture);
  sprite.allowGetBounds = false;
  const mask = new PIXI.Graphics();
  mask.allowGetBounds = false;
  const points = [];
  for (let offset = -1; offset <= 1.001; offset += .125) {
    const x = rim.x + offset * rim.radius;
    const y = rim.y + side * rim.depth * Math.sqrt(Math.max(0, 1 - offset * offset));
    points.push({x, y});
  }
  const path = points.flatMap(({x, y}) => [x, y - rim.band])
    .concat(points.slice().reverse().flatMap(({x, y}) => [x, y + rim.band]));
  mask.beginFill(0xffffff).drawPolygon(path).endFill();
  sprite.mask = mask;
  const band = new PIXI.Container();
  band.allowGetBounds = false;
  band.interactiveChildren = false;
  band.addChild(mask, sprite);
  return band;
}

function createRimLayer(item, glass, rim) {
  const root = new PIXI.Container();
  root.name = 'lumen-reagent-bottle-rim';
  root.allowGetBounds = false;
  root.interactiveChildren = false;
  const front = makeRimBand(glass.texture, rim, 1);
  const rear = makeRimBand(glass.texture, rim, -1);
  root.addChild(front, rear);
  item.addChild(root);
  return {root, front, rear, glass};
}

export function updateBenchCapDepth(item) {
  if (item.destroyed || !item.head) return;
  let layer = layers.get(item);
  if (!layer) {
    const match = findBottleRim(item);
    if (!match) return;
    layer = createRimLayer(item, match.glass, match.rim);
    layers.set(item, layer);
  }
  const {root, front, rear, glass} = layer;
  root.visible = item.head.parent === item && item.head.visible && item.head.alpha > 0
    && (item.head.currentFrame ?? 0) === 0 && glass.visible && glass.renderable
    && (glass.parent === item || glass.parent.visible);
  if (!root.visible) return;
  const headIndex = item.getChildIndex(item.head);
  if (item.getChildIndex(root) < headIndex) item.setChildIndex(root, headIndex);
  const parent = glass.parent;
  const nested = parent !== item;
  const scaleX = nested ? parent.scale.x : 1;
  const scaleY = nested ? parent.scale.y : 1;
  root.scale.set(glass.scale.x * scaleX, glass.scale.y * scaleY);
  root.position.set(
    (nested ? parent.x : 0) + glass.x * scaleX,
    (nested ? parent.y : 0) + glass.y * scaleY,
  );
  // NB can update equipment rotation between render passes. Synchronize the
  // transform before deciding which half of the opening faces the viewer.
  item.toGlobal(origin, screenPoint);
  const matrix = item.worldTransform;
  const facing = matrix.d / (Math.hypot(matrix.c, matrix.d) || 1);
  front.visible = facing >= 0;
  rear.visible = facing < 0;
  root.alpha = glass.alpha * (nested ? parent.alpha : 1) * Math.min(.86, Math.abs(facing) * 1.1);
}
