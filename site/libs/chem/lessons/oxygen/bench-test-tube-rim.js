const mouthProfiles = {
  MiniTestTube: { width: 73, height: 532, mouthFraction: 1 },
  SmallTestTube: { width: 48, height: 362, mouthFraction: 1 },
  BigTestTube: { width: 73, height: 532, mouthFraction: 1 },
  TestTubeWithSideNeck: { width: 158, height: 590, mouthFraction: .5 },
};
const rims = new WeakMap();
const textures = new Map();
const resolution = 320;
const depthSteps = 12;

function drawGlassCollar(depth) {
  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = Math.ceil(resolution * .80);
  const ctx = canvas.getContext("2d");
  ctx.scale(resolution, resolution);

  // Coordinate system is one mouth diameter. This is the front half of the
  // lip and the transparent wall immediately below it. The atlas supplies the
  // tube behind the stopper and the glass farther down the tube.
  const left = .012;
  const right = 1 - left;
  const center = .225;
  const rise = .145 * depth;
  function nearEdge(y) {
    ctx.moveTo(left, y);
    ctx.bezierCurveTo(.09, y + rise * 1.28, .30, y + rise * 1.32, .5, y + rise);
    ctx.bezierCurveTo(.70, y + rise * 1.32, .91, y + rise * 1.28, right, y);
  }

  ctx.beginPath();
  nearEdge(center);
  ctx.lineTo(right - .015, .78);
  ctx.lineTo(left + .015, .78);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  const body = ctx.createLinearGradient(0, .11, 0, .76);
  body.addColorStop(0, "rgba(223, 235, 243, .46)");
  body.addColorStop(.55, "rgba(205, 224, 236, .31)");
  body.addColorStop(1, "rgba(215, 233, 245, 0)");
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, 1, .8);
  ctx.beginPath();
  nearEdge(center);
  ctx.lineTo(right - .025, .77);
  ctx.lineTo(left + .025, .77);
  ctx.closePath();
  const reflection = ctx.createLinearGradient(.02, 0, .98, 0);
  reflection.addColorStop(0, "rgba(175, 197, 212, .08)");
  reflection.addColorStop(.065, "rgba(245, 252, 255, .44)");
  reflection.addColorStop(.15, "rgba(232, 246, 255, .19)");
  reflection.addColorStop(.27, "rgba(231, 247, 255, 0)");
  reflection.addColorStop(.74, "rgba(188, 213, 231, 0)");
  reflection.addColorStop(.91, "rgba(244, 251, 255, .26)");
  reflection.addColorStop(1, "rgba(164, 193, 210, .11)");
  ctx.fillStyle = reflection;
  ctx.fill();
  // Fade the reflections into the rest of the glass tube.
  const fade = ctx.createLinearGradient(0, .37, 0, .78);
  fade.addColorStop(0, "rgba(0, 0, 0, 0)");
  fade.addColorStop(1, "black");
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 1, .8);
  ctx.restore();

  ctx.lineCap = "round";
  ctx.beginPath();
  nearEdge(center + .035);
  ctx.strokeStyle = "rgba(94, 112, 131, .45)";
  ctx.lineWidth = .031;
  ctx.stroke();
  ctx.beginPath();
  nearEdge(center);
  const highlight = ctx.createLinearGradient(0, 0, 1, 0);
  highlight.addColorStop(0, "rgba(242, 250, 255, .48)");
  highlight.addColorStop(.15, "rgba(249, 253, 255, .83)");
  highlight.addColorStop(.49, "rgba(239, 247, 251, .44)");
  highlight.addColorStop(.76, "rgba(242, 250, 255, .63)");
  highlight.addColorStop(.93, "rgba(247, 252, 255, .86)");
  highlight.addColorStop(1, "rgba(242, 250, 255, .48)");
  ctx.strokeStyle = highlight;
  ctx.lineWidth = .032;
  ctx.stroke();
  ctx.beginPath();
  nearEdge(center - .022);
  ctx.strokeStyle = "rgba(221, 232, 240, .36)";
  ctx.lineWidth = .017;
  ctx.stroke();

  return PIXI.Texture.fromCanvas(canvas, PIXI.SCALE_MODES.LINEAR);
}

function textureAtDepth(depth) {
  const step = Math.round(depth * depthSteps);
  if (!textures.has(step)) textures.set(step, drawGlassCollar(step / depthSteps));
  return textures.get(step);
}

export function drawTestTubeRim(item) {
  const profile = mouthProfiles[item.name];
  if (!profile || item.destroyed) return;
  let rim = rims.get(item);
  const {bg, currentPlug: stopper, breakImg} = item;
  const covered = bg?.parent === item && bg.visible && bg.alpha > 0 &&
    stopper?.parent === item && stopper.isRubberPlug && stopper.visible && stopper.alpha > 0;
  if (!covered || (breakImg?.visible && breakImg.alpha > 0)) {
    if (rim) rim.visible = false;
    return;
  }

  const glass = bg.children.find(child => {
    const size = child.texture?.orig;
    return size && Math.abs(size.width / size.height - profile.width / profile.height) < .005;
  });
  if (!glass?.texture?.valid || !glass.visible || glass.alpha <= 0) {
    if (rim) rim.visible = false;
    return;
  }
  const world = glass.worldTransform;
  const axis = Math.hypot(world.c, world.d);
  const depth = axis ? world.d / axis : Math.cos(item.rotation);
  const texture = textureAtDepth(depth);
  if (!rim) {
    rim = new PIXI.Sprite(texture);
    rim.name = "lumen-test-tube-glass-over-stopper";
    rim.allowGetBounds = false;
    rim.interactive = false;
    rim.interactiveChildren = false;
    rims.set(item, rim);
    item.addChild(rim);
  } else if (rim.texture !== texture) {
    rim.texture = texture;
  }

  // The rim follows the tube. Glass and rubber keep their native geometry,
  // transforms, connection points, and pointer events.
  const diameter = glass.width * profile.mouthFraction;
  rim.position.set(bg.x + glass.x, bg.y + glass.y);
  // PIXI adjusts the logical size of generated textures to its renderer
  // resolution. Match the actual glass artwork diameter at every DPI.
  const rimScale = diameter / texture.orig.width;
  rim.scale.set(rimScale);
  rim.alpha = bg.alpha * glass.alpha;
  rim.visible = true;
  if (item.getChildIndex(stopper) < item.getChildIndex(bg)) {
    item.setChildIndex(stopper, item.getChildIndex(bg));
  }
  const stopperIndex = item.getChildIndex(stopper);
  const rimIndex = item.getChildIndex(rim);
  if (rimIndex !== stopperIndex + 1) {
    item.setChildIndex(rim, rimIndex < stopperIndex ? stopperIndex : stopperIndex + 1);
  }
}
