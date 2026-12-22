const views = new WeakMap();
const insertedEquipment = /^(?:GasCollectingBottle(?:OfDivide)?|(?:GasTailGlass|RotateGlass|StraightGlass|Glass)(?:Rubber)?Catheter|RubberCatheter)$/;
const basinItems = /^(?:Flume|WasteWaterVat)$/;
// The new Flume render has a lower front rim and a broader front panel than the
// legacy photo. Keep the panel in front of inserted equipment while attenuating
// only its clear glass area. WasteWaterVat keeps its original coordinates.
const frontFaceStart = {Flume: 146, WasteWaterVat: 112};
const frontGlass = {
  Flume: {left: 54, right: 659, top: 158, bottom: 372, edge: 18, clear: .72},
  WasteWaterVat: {left: 22, right: 483, top: 113, bottom: 188, edge: 14, clear: .30},
};

function backgroundSprite(basin) {
  if (basin.bg?.texture?.valid) return basin.bg;
  return basin.bg?.children?.find(child =>
    child.texture?.valid && child.name !== "lumen-flume-water-projection");
}

function createCanvasTexture(canvas) {
  // PIXI's default BaseTexture resolution follows the workbench backing store.
  // This detached panel uses texture pixels as source-local positions, so keep
  // it at native resolution to align its right edge and height with the shell.
  const base = new PIXI.BaseTexture(canvas, undefined, 1);
  return new PIXI.Texture(base);
}

function transparentFaceTexture(source, top, sourceHeight, config) {
  const frame = source.texture.frame;
  const canvas = document.createElement('canvas');
  canvas.width = frame.width;
  canvas.height = sourceHeight;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  const base = source.texture.baseTexture;
  const image = base.resource?.source ?? base.source;
  if (!context || !image) return new PIXI.Texture(base, new PIXI.Rectangle(
    frame.x, frame.y + top, frame.width, sourceHeight));
  const resolution = base.resolution || 1;
  context.drawImage(image,
    frame.x * resolution, (frame.y + top) * resolution,
    frame.width * resolution, sourceHeight * resolution,
    0, 0, frame.width, sourceHeight);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const {data} = pixels;
  const feather = (distance, width) => Math.max(0, Math.min(1, distance / width));
  for (let y = 0; y < canvas.height; y++) {
    const sourceY = y + top;
    for (let x = 0; x < canvas.width; x++) {
      const horizontal = feather(x - config.left, config.edge) *
        feather(config.right - x, config.edge);
      const vertical = feather(sourceY - config.top, config.edge) *
        feather(config.bottom - sourceY, config.edge * 1.5);
      const coverage = horizontal * vertical;
      if (coverage <= 0) continue;
      const index = (y * canvas.width + x) * 4;
      const luminance = data[index] * .2126 + data[index + 1] * .7152 + data[index + 2] * .0722;
      const highlight = Math.max(0, Math.min(1, (luminance - 230) / 25));
      const transmission = config.clear + highlight * .50;
      const blend = 1 - coverage * (1 - transmission);
      data[index + 3] = Math.round(data[index + 3] * blend);
    }
  }
  context.putImageData(pixels, 0, 0);
  return createCanvasTexture(canvas);
}

function makeFrontFace(basin, frame, start) {
  const source = backgroundSprite(basin);
  if (!source) return undefined;
  const box = source.texture.frame;
  const top = Math.min(start, box.height - 1);
  const sourceHeight = box.height - top;
  const config = frontGlass[basin.name] ?? frontGlass.Flume;
  const texture = transparentFaceTexture(source, top, sourceHeight, config);
  const sprite = new PIXI.Sprite(texture);
  sprite.name = 'lumen-basin-front-face';
  sprite.allowGetBounds = false;
  sprite.interactive = false;
  sprite.renderable = true;
  sprite.visible = false;
  frame.addChild(sprite);
  return {sprite, source, top, sourceHeight, signature: ''};
}

function placeFrontFace(view, basin, layer) {
  const {sprite, source, top, sourceHeight} = view;
  const upperLeft = layer.toLocal(source.toGlobal(new PIXI.Point(0, top)));
  const upperRight = layer.toLocal(source.toGlobal(
    new PIXI.Point(source.texture.frame.width, top)));
  const lowerLeft = layer.toLocal(source.toGlobal(
    new PIXI.Point(0, top + sourceHeight)));
  const width = Math.hypot(upperRight.x - upperLeft.x, upperRight.y - upperLeft.y);
  const height = Math.hypot(lowerLeft.x - upperLeft.x, lowerLeft.y - upperLeft.y);
  const rotation = Math.atan2(upperRight.y - upperLeft.y, upperRight.x - upperLeft.x);
  const signature = [upperLeft.x, upperLeft.y, width, height, rotation, sprite.parent === layer]
    .map(value => typeof value === 'number' ? value.toFixed(2) : value).join('/');
  if (signature === view.signature) return;
  view.signature = signature;
  if (sprite.parent !== layer) layer.addChild(sprite);
  sprite.position.set(upperLeft.x, upperLeft.y);
  sprite.rotation = rotation;
  sprite.scale.set(width / source.texture.frame.width, height / sourceHeight);
  sprite.alpha = source.worldAlpha;
}

function collectInserted(basin, layer) {
  const found = [];
  const pending = [...basin.children];
  const seen = new Set();
  while (pending.length) {
    const item = pending.pop();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    if (insertedEquipment.test(item.name)) found.push(item);
    pending.push(...(item.children ?? []));
  }
  for (const item of layer.children) {
    if (insertedEquipment.test(item.name) && item.currentContainer === basin && !seen.has(item)) {
      found.push(item);
      seen.add(item);
    }
  }
  return found;
}

function boundsOverlap(first, second) {
  return first.left < second.right && first.right > second.left &&
    first.top < second.bottom && first.bottom > second.top;
}

export function updateBenchBasinDepth(main) {
  const layer = main.viewStack?.eqLayer;
  if (!layer) return;
  for (const basin of main.viewStack.eqChildren) {
    if (!basinItems.test(basin.name) || !backgroundSprite(basin) || basin.destroyed) continue;
    let view = views.get(basin);
    if (!view || view.sprite.destroyed) {
      view = makeFrontFace(basin, layer, frontFaceStart[basin.name] ?? 0);
      if (!view) continue;
      views.set(basin, view);
    }
    const basinBounds = basin.getBounds();
    const inserted = collectInserted(basin, layer);
    const looseBottles = layer.children.filter(item => {
      if (!/^GasCollectingBottle(?:OfDivide)?$/.test(item.name) || !item.visible ||
          !boundsOverlap(item.getBounds(), basinBounds)) return false;
      // Use the actual projected bottle axis so +90°, -90°, and 180° rotations
      // are classified by their visible orientation instead of angle magnitude.
      const matrix = item.worldTransform;
      const axis = Math.hypot(matrix.c, matrix.d);
      return axis > 0 && matrix.d / axis < -.08;
    });
    const bottleInside = inserted.some(item => /^GasCollectingBottle(?:OfDivide)?$/.test(item.name));
    const tubeInside = inserted.some(item => /Catheter$/.test(item.name));
    const relatedChild = inserted.length > 0 || basin.children.some(item => insertedEquipment.test(item.name)
      || item.isGlassCatheter || item.isRubberCatheter);
    const required = relatedChild || bottleInside || tubeInside || looseBottles.length > 0;
    const candidates = [...new Set([basin, ...looseBottles, ...inserted.filter(item => item.parent === layer)])];
    const background = backgroundSprite(basin);
    view.sprite.visible = required && basin.visible && background.visible && background.alpha > 0;
    if (!view.sprite.visible) continue;
    // Inserted vessels and tubes sit between the basin glass and its front lip.
    let insertionPoint = basin.getChildIndex(basin.bg);
    for (const child of basin.children.slice()) {
      if (!insertedEquipment.test(child.name) && !child.isGlassCatheter && !child.isRubberCatheter) continue;
      if (basin.getChildIndex(child) < insertionPoint) basin.setChildIndex(child, insertionPoint);
      insertionPoint = basin.getChildIndex(child) + 1;
    }
    placeFrontFace(view, basin, layer);
    const face = view.sprite.getBounds();
    let insertion = layer.getChildIndex(basin);
    for (const item of candidates) {
      if (!boundsOverlap(face, item.getBounds())) continue;
      insertion = Math.max(insertion, layer.getChildIndex(item));
    }
    insertion = Math.min(insertion + 1, layer.children.length - 1);
    if (layer.getChildIndex(view.sprite) !== insertion) layer.setChildIndex(view.sprite, insertion);
  }
}
