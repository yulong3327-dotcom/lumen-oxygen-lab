import {projectFlumeWater} from "./flume-water-projection.js?v=1";

const projections = new WeakMap();

function path(context, points, close = true) {
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  if (close) context.closePath();
}

function fill(context, points, color) {
  path(context, points);
  context.fillStyle = color;
  context.fill();
}

function stroke(context, points, color, width) {
  path(context, points, false);
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function gradient(context, top, bottom, stops) {
  const paint = context.createLinearGradient(0, top, 0, Math.max(bottom, top + 1));
  for (const [offset, color] of stops) paint.addColorStop(offset, color);
  return paint;
}

function paintWater(context, projection) {
  const {surface: [rearLeft, rearRight, frontRight, frontLeft],
    floor: [floorRearLeft, floorRearRight, floorFrontRight, floorFrontLeft], opacity} = projection;
  const rear = rearLeft[1];
  const front = frontLeft[1];
  const bottom = floorFrontLeft[1];
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  if (!opacity) return;
  context.save();
  context.globalAlpha = opacity;

  // Tint the volume toward the floor, with a little more refraction at the
  // sides. The existing glass artwork still supplies the rim and highlights.
  fill(context, [rearLeft, rearRight, frontRight, floorFrontRight, floorFrontLeft, frontLeft],
    gradient(context, rear, bottom, [
      [0, "rgba(131, 197, 215, 0.13)"],
      [.50, "rgba(130, 196, 218, 0.19)"],
      [1, "rgba(166, 222, 235, 0.28)"],
    ]));
  fill(context, [rearLeft, frontLeft, floorFrontLeft, floorRearLeft], "rgba(113, 179, 199, 0.09)");
  fill(context, [rearRight, frontRight, floorFrontRight, floorRearRight], "rgba(106, 177, 197, 0.10)");
  fill(context, [frontLeft, frontRight, floorFrontRight, floorFrontLeft],
    gradient(context, front, bottom, [
      [0, "rgba(119, 186, 208, 0.11)"],
      [1, "rgba(132, 193, 213, 0.03)"],
    ]));

  const plane = [rearLeft, rearRight, frontRight, frontLeft];
  fill(context, plane, gradient(context, rear, front, [
    [0, "rgba(189, 233, 246, 0.42)"],
    [.58, "rgba(205, 241, 250, 0.24)"],
    [1, "rgba(155, 215, 230, 0.40)"],
  ]));

  context.save();
  path(context, plane);
  context.clip();
  const reflected = gradient(context, rear, front, [
    [.16, "rgba(255, 255, 255, 0)"],
    [.38, "rgba(255, 255, 255, 0.12)"],
    [.58, "rgba(255, 255, 255, 0)"],
  ]);
  context.fillStyle = reflected;
  context.fillRect(0, rear, context.canvas.width, front - rear);
  context.restore();

  context.lineJoin = "round";
  stroke(context, [frontLeft, rearLeft, rearRight, frontRight], "rgba(238, 253, 255, 0.66)", 1.7);
  // The near meniscus is restrained so it does not resemble another glass rim.
  stroke(context, [frontLeft, frontRight], "rgba(72, 144, 168, 0.46)", 1.8);
  context.restore();
}

function sourceSprite(flume) {
  return flume.bg?.children?.find(child => child.texture?.valid &&
    child.name !== "lumen-flume-water-projection" &&
    child.texture.orig.width === 713 && child.texture.orig.height === 374);
}

function createProjection(source) {
  const canvas = document.createElement("canvas");
  canvas.width = source.texture.orig.width;
  canvas.height = source.texture.orig.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const texture = new PIXI.Texture(new PIXI.BaseTexture(canvas, PIXI.SCALE_MODES.LINEAR, 1));
  const sprite = new PIXI.Sprite(texture);
  sprite.name = "lumen-flume-water-projection";
  sprite.allowGetBounds = false;
  sprite.interactive = false;
  sprite.interactiveChildren = false;
  sprite.visible = false;
  source.parent.addChildAt(sprite, source.parent.getChildIndex(source));
  return {sprite, context, source, native: new Map(), level: NaN};
}

function restoreNative(view, keep = null) {
  for (const [node, renderable] of view.native) {
    if (keep?.has(node)) continue;
    if (!node.destroyed) node.renderable = renderable;
    view.native.delete(node);
  }
}

export function hideFlumeWater(flume) {
  const view = projections.get(flume);
  if (!view) return;
  view.sprite.visible = false;
  restoreNative(view);
}

export function drawFlumeWater(flume, fills, line) {
  const source = sourceSprite(flume);
  if (!source?.parent || !line || !fills.length) return false;
  const [start, end] = line.map(point => source.toLocal(point, undefined, undefined, true));
  // If the trough is tilted, keep NB's gravity-aligned drawing.
  if (Math.abs(start.y - end.y) > 8) return false;
  const level = Math.round((start.y + end.y) * 2) / 4;
  let view = projections.get(flume);
  if (!view || view.sprite.destroyed || view.source !== source) {
    if (view) {
      restoreNative(view);
      if (!view.sprite.destroyed) view.sprite.destroy({texture: true, baseTexture: true});
    }
    view = createProjection(source);
    if (!view) return false;
    projections.set(flume, view);
  }
  if (view.level !== level) {
    const projection = projectFlumeWater(level);
    if (!projection) return false;
    paintWater(view.context, projection);
    view.sprite.texture.baseTexture.update();
    view.level = level;
  }
  const {sprite} = view;
  sprite.position.copy(source.position);
  sprite.scale.copy(source.scale);
  sprite.skew.copy(source.skew);
  sprite.pivot.copy(source.pivot);
  sprite.rotation = source.rotation;
  sprite.alpha = source.alpha;
  sprite.visible = source.visible;

  // Preserve liquid polygons and their parent containers. The outlet uses them
  // for contact and bubbles, and only the flat colored fills are replaced.
  const native = new Set(fills.flatMap(fill => [fill, fill.liquidBg]).filter(Boolean));
  restoreNative(view, native);
  for (const node of native) {
    if (!view.native.has(node)) view.native.set(node, node.renderable);
    node.renderable = false;
  }
  return true;
}
