const bottleNames = new Set(['GasCollectingBottle', 'GasCollectingBottleOfDivide']);
const views = new WeakMap();
const undersideTextures = new WeakMap();
const remodeledTextures = new WeakMap();

// The coordinates refer to the 223 × 379 glass frame in both NB bottle atlases.
const mouthCenter = 21;
const neckStart = 39;
const shoulderStart = 92;
const baseStart = 283;
const baseCenter = 334;
const glassBottom = 379;
const minimumDepth = .12;
const shorterShoulder = 66;
const heelCenter = 347;
const heelDepth = .69;
const rimWidth = 1.18;
const rimRadius = 71 * rimWidth;
const rowWidths = [
  [0, rimWidth], [28, rimWidth], [40, 1.27], [61, 1.43], [77, 1.46],
  [92, 1.26], [109, 1.10], [131, 1.025], [146, 1],
];

function smoothstep(value, end) {
  const t = Math.max(0, Math.min(1, value / end));
  return t * t * (3 - 2 * t);
}

export function bottleProjection(item) {
  const matrix = item.worldTransform;
  const axis = Math.hypot(matrix.c, matrix.d);
  const facing = axis ? matrix.d / axis : Math.cos(item.rotation);
  const side = facing < 0 ? -1 : 1;
  return {side, facing, depth: minimumDepth + (1 - minimumDepth) * Math.abs(facing)};
}

export function projectBottleHeight(y, depth) {
  if (y < neckStart) return mouthCenter + (y - mouthCenter) * depth;
  if (y < shoulderStart) {
    const top = mouthCenter + (neckStart - mouthCenter) * depth;
    return top + (y - neckStart) * (shorterShoulder - top) / (shoulderStart - neckStart);
  }
  if (y < baseStart) {
    const bottom = heelCenter + (baseStart - baseCenter) * depth * heelDepth;
    return shorterShoulder + (y - shoulderStart) * (bottom - shorterShoulder) / (baseStart - shoulderStart);
  }
  return heelCenter + (y - baseCenter) * depth * heelDepth;
}

function frameForJar(texture) {
  if (remodeledTextures.has(texture)) return remodeledTextures.get(texture);
  const {frame, baseTexture} = texture;
  const image = baseTexture.resource?.source ?? baseTexture.source;
  const canvas = document.createElement('canvas');
  canvas.width = frame.width * 2;
  canvas.height = frame.height * 2;
  const paint = canvas.getContext('2d');
  if (!image || !paint) return texture;
  const authored = baseTexture.resolution || 1;
  let segment = 0;
  paint.scale(2, 2);
  // Keep the photographed glass walls and rolled rim. Redistribute just the
  // upper rows to broaden the neck without losing the curved shoulders.
  for (let y = 0; y < frame.height; y++) {
    while (segment < rowWidths.length - 1 && y >= rowWidths[segment + 1][0]) segment++;
    const [fromY, from] = rowWidths[segment];
    const [toY, to] = rowWidths[segment + 1] ?? rowWidths[segment];
    const progress = from === to ? 0 : (y - fromY) / (toY - fromY);
    const scale = from + (to - from) * progress;
    const opened = frame.width * scale;
    paint.drawImage(image, frame.x * authored, (frame.y + y) * authored, frame.width * authored, authored,
      (frame.width - opened) / 2, y, opened, 1);
  }
  const modified = new PIXI.Texture(new PIXI.BaseTexture(canvas, undefined, 2));
  remodeledTextures.set(texture, modified);
  return modified;
}

function layer(name) {
  const container = new PIXI.Container();
  container.name = name;
  container.allowGetBounds = false;
  container.interactiveChildren = false;
  return container;
}

function textureSlice(texture, top, bottom) {
  const frame = texture.frame;
  const area = new PIXI.Rectangle(frame.x, frame.y + top, frame.width, bottom - top);
  const sprite = new PIXI.Sprite(new PIXI.Texture(texture.baseTexture, area));
  sprite.allowGetBounds = false;
  return sprite;
}

function glassSurface() {
  const graphic = new PIXI.Graphics();
  graphic.allowGetBounds = false;
  return graphic;
}

function makeOutsideLip() {
  const lip = glassSurface();
  lip.beginFill(0xdbe6f3, .25);
  lip.moveTo(41, 21);
  lip.bezierCurveTo(41, 18, 56, 14, 76, 13);
  lip.bezierCurveTo(95, 11, 127, 11, 146, 13);
  lip.bezierCurveTo(167, 14, 181, 18, 181, 21);
  lip.bezierCurveTo(181, 29, 171, 32, 163, 35);
  lip.bezierCurveTo(138, 41, 83, 41, 59, 35);
  lip.bezierCurveTo(49, 32, 41, 29, 41, 21);
  lip.endFill();
  lip.beginFill(0xf0f7fd, .18);
  lip.moveTo(43, 21);
  lip.bezierCurveTo(65, 28, 153, 28, 179, 21);
  lip.bezierCurveTo(177, 27, 170, 31, 165, 34);
  lip.bezierCurveTo(132, 39, 95, 39, 57, 34);
  lip.bezierCurveTo(50, 32, 45, 26, 43, 21);
  lip.endFill();
  lip.lineStyle(2.7, 0x687787, .27);
  lip.moveTo(42, 21);
  lip.bezierCurveTo(63, 10, 159, 9, 180, 21);
  lip.lineStyle(2.6, 0xfcfdff, .64);
  lip.moveTo(43, 25);
  lip.bezierCurveTo(68, 34, 154, 35, 179, 24);
  return lip;
}

function makeOuterBase(texture) {
  let undersideTexture = undersideTextures.get(texture);
  if (!undersideTexture) {
    const {baseTexture, frame} = texture;
    const canvas = document.createElement('canvas');
    const resolution = 2;
    const height = glassBottom - baseStart;
    canvas.width = frame.width * resolution;
    canvas.height = height * resolution;
    const paint = canvas.getContext('2d');
    paint.scale(resolution, resolution);
    const source = baseTexture.resource?.source ?? baseTexture.source;
    if (source) {
      const pixelRatio = baseTexture.resolution || 1;
      paint.drawImage(source, frame.x * pixelRatio, (frame.y + baseStart) * pixelRatio,
        frame.width * pixelRatio, height * pixelRatio, 0, 0, frame.width, height);
      // Retain the photographed side walls up to the heel and fade the old
      // inner floor into the new exterior surface.
      const fade = paint.createLinearGradient(0, 0, 0, height);
      fade.addColorStop(0, 'rgba(255,255,255,1)');
      fade.addColorStop(.20, 'rgba(255,255,255,1)');
      fade.addColorStop(.48, 'rgba(255,255,255,.36)');
      fade.addColorStop(.70, 'rgba(255,255,255,0)');
      paint.globalCompositeOperation = 'destination-in';
      paint.fillStyle = fade;
      paint.fillRect(0, 0, frame.width, height);
      paint.globalCompositeOperation = 'source-over';
    }
    // The exposed face is a solid glass heel with a rounded bevel. Keep the
    // tint transparent so the bottle still reads as clear glass.
    const centerY = baseCenter - baseStart + 11;
    const ellipse = (x, y, radiusX, radiusY, start = 0, end = 2 * Math.PI) => {
      paint.beginPath();
      paint.ellipse(x, y, radiusX, radiusY, 0, start, end);
    };
    const surface = paint.createLinearGradient(0, centerY - 32, 0, centerY + 32);
    surface.addColorStop(0, 'rgba(213,225,239,0)');
    surface.addColorStop(.28, 'rgba(234,242,251,.14)');
    surface.addColorStop(.69, 'rgba(214,231,246,.25)');
    surface.addColorStop(.90, 'rgba(250,253,255,.46)');
    surface.addColorStop(1, 'rgba(135,155,178,.38)');
    ellipse(111, centerY, 101, 32);
    paint.fillStyle = surface;
    paint.fill();
    const bevel = paint.createLinearGradient(11, 0, 211, 0);
    bevel.addColorStop(0, 'rgba(103,124,145,.60)');
    bevel.addColorStop(.19, 'rgba(249,252,255,.94)');
    bevel.addColorStop(.50, 'rgba(250,254,255,.65)');
    bevel.addColorStop(.80, 'rgba(247,252,255,.90)');
    bevel.addColorStop(1, 'rgba(104,126,149,.62)');
    const stroke = (style, width) => {
      paint.strokeStyle = style;
      paint.lineWidth = width;
      paint.stroke();
    };
    ellipse(111, centerY, 100, 31, 0, Math.PI);
    stroke('rgba(87,112,137,.38)', 5);
    ellipse(111, centerY + .4, 98, 29, .02, Math.PI - .02);
    stroke(bevel, 5);
    ellipse(111, centerY, 91, 25, .15, Math.PI - .15);
    stroke('rgba(94,124,151,.29)', 2.6);
    ellipse(111, centerY, 83, 21, .35, Math.PI - .35);
    stroke('rgba(246,252,255,.69)', 3);
    ellipse(111, centerY, 90, 24, Math.PI + .20, 2 * Math.PI - .25);
    stroke('rgba(120,143,165,.37)', 2.7);
    ellipse(110, centerY, 79, 18, Math.PI + .45, Math.PI + 1.55);
    stroke('rgba(255,255,255,.63)', 3);
    undersideTexture = PIXI.Texture.fromCanvas(canvas);
    undersideTextures.set(texture, undersideTexture);
  }
  const heel = new PIXI.Sprite(undersideTexture);
  heel.allowGetBounds = false;
  heel.width = texture.width;
  heel.interactive = false;
  return heel;
}

function createView(item, glass) {
  const texture = frameForJar(glass.texture);
  const rear = layer('lumen-bottle-rear-rims');
  const body = layer('lumen-bottle-body');
  const front = layer('lumen-bottle-front-rims');
  const rearMouth = textureSlice(texture, 0, mouthCenter);
  const frontMouth = textureSlice(texture, mouthCenter, neckStart);
  const neck = textureSlice(texture, neckStart, shoulderStart);
  const walls = textureSlice(texture, shoulderStart, baseStart);
  const rearBase = textureSlice(texture, baseStart, baseCenter);
  const frontBase = textureSlice(texture, baseCenter, glassBottom);
  const outsideCollar = textureSlice(texture, 27, neckStart);
  const outsideLip = makeOutsideLip();
  outsideLip.scale.x = rimWidth;
  outsideLip.x = 111 * (1 - rimWidth);
  const outerBase = makeOuterBase(texture);
  rear.addChild(rearMouth, rearBase);
  body.addChild(neck, walls);
  front.addChild(frontMouth, frontBase, outsideCollar, outsideLip, outerBase);
  const background = item.liquidGraBgContainer;
  item.addChildAt(rear, background?.parent === item ? item.getChildIndex(background) : 0);
  item.addChildAt(body, item.getChildIndex(item.bg));
  item.addChildAt(front, item.getChildIndex(item.bg) + 1);
  return {glass, rear, body, front, rearMouth, frontMouth, neck, walls, rearBase, frontBase,
    outsideCollar, outsideLip, outerBase};
}

function place(sprite, top, bottom) {
  sprite.y = top;
  sprite.scale.y = (bottom - top) / sprite.texture.height;
}

export function getBenchBottlePerspective(item) {
  const view = views.get(item);
  return view?.front.visible ? view : undefined;
}

export function updateBenchBottlePerspective(item) {
  if (!bottleNames.has(item.name) || item.destroyed || !item.bg) return;
  let view = views.get(item);
  const glass = view?.glass ?? item.bg.children?.find(child => child.texture?.frame.width === 223
    && child.texture?.frame.height === glassBottom && !child.texture.rotate);
  if (!glass?.texture?.valid) return;
  if (!view) {
    view = createView(item, glass);
    views.set(item, view);
    view.glassAlpha = glass.alpha;
  }
  const broken = item.breakImg?.visible && item.breakImg.alpha > 0;
  const enabled = item.bg.visible && glass.visible && item.bg.alpha > 0 && view.glassAlpha > 0 && !broken;
  view.rear.visible = view.body.visible = view.front.visible = enabled;
  glass.alpha = enabled ? 0 : view.glassAlpha;
  if (!enabled) return;
  const {side, facing, depth} = bottleProjection(item);
  const originX = item.bg.x + glass.x;
  const originY = item.bg.y + glass.y;
  const alpha = item.bg.alpha * view.glassAlpha;
  const signature = [Math.round(facing * 500), originX, originY, alpha].join('/');
  if (signature === view.signature) return;
  view.signature = signature;
  for (const part of [view.rear, view.body, view.front]) {
    part.position.set(originX, originY);
    part.alpha = alpha;
  }
  if (side !== view.side) {
    // The projected halves stay joined to the glass. Inversion exchanges which
    // half is closer to the viewer and determines which one overlaps a fitting.
    const upper = side > 0 ? view.rear : view.front;
    const lower = side > 0 ? view.front : view.rear;
    upper.addChild(view.rearMouth, view.rearBase);
    lower.addChild(view.frontMouth, view.frontBase);
    view.side = side;
  }
  place(view.rearMouth, projectBottleHeight(0, depth), mouthCenter);
  place(view.frontMouth, mouthCenter, projectBottleHeight(neckStart, depth) + .1);
  const neckTop = projectBottleHeight(neckStart, depth);
  const bodyBottom = projectBottleHeight(baseStart, depth);
  place(view.neck, neckTop - .2, shorterShoulder + .2);
  place(view.walls, shorterShoulder, bodyBottom + .2);
  place(view.rearBase, bodyBottom, heelCenter);
  place(view.frontBase, heelCenter - .1, projectBottleHeight(glassBottom, depth));
  // The opening disappears as its normal turns away from the camera. Show
  // the glass lip from the side and the bottle's outer foot from above.
  const openingVisible = smoothstep(facing, .42);
  const undersideVisible = smoothstep(-facing, .63);
  const rimDepth = (3.5 + 16.5 * openingVisible) * depth;
  view.rearMouth.alpha = openingVisible;
  view.frontMouth.alpha = openingVisible;
  view.rearBase.alpha = 1 - undersideVisible;
  view.frontBase.alpha = 1 - undersideVisible;
  const exteriorWeight = 1 - openingVisible;
  view.outsideCollar.alpha = exteriorWeight;
  place(view.outsideCollar, projectBottleHeight(11, depth), neckTop + .25);
  view.outsideLip.alpha = exteriorWeight;
  view.outsideLip.y = mouthCenter * (1 - depth);
  view.outsideLip.scale.y = depth;
  view.outerBase.alpha = undersideVisible;
  place(view.outerBase, bodyBottom, projectBottleHeight(glassBottom, depth));
  const front = view.front;
  if (front.children.at(-1) !== view.outerBase) {
    for (const detail of [view.outsideCollar, view.outsideLip, view.outerBase]) {
      front.setChildIndex(detail, front.children.length - 1);
    }
  }
  view.mouth = {x: originX + 111, y: originY + mouthCenter, radius: rimRadius, depth: 20 * depth, side, openingVisible, rimDepth};
  view.base = {x: originX + 111, y: originY + heelCenter, radius: 100, depth: 45 * depth * heelDepth, side, undersideVisible};
  view.glassOrigin = {x: originX, y: originY};
  view.depth = depth;
  view.facing = facing;
}
