const mouthProfiles = {
  MiniTestTube: { width: 73, height: 532, diameter: 73, center: .24, sag: .17 },
  SmallTestTube: { width: 48, height: 362, diameter: 48, center: .30, sag: .25 },
  BigTestTube: { width: 73, height: 532, diameter: 73, center: .32, sag: .225 },
  TestTubeWithSideNeck: { width: 158, height: 590, diameter: 78, center: .14, sag: .105 },
};
const rims = new WeakMap();
const textures = new Map();
const resolution = 256;
const depthSteps = 10;

function drawFrontLip(profile, facing) {
  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext("2d");
  ctx.scale(resolution, resolution);

  // The transparent front wall lies over the inserted end of the stopper.
  // Its edge follows the projected ellipse of the glass opening.
  const radius = .475;
  const left = .5 - radius;
  const right = .5 + radius;
  const base = .80;
  const curvature = facing * profile.sag;
  function frontArc(y) {
    ctx.moveTo(left, y);
    if (Math.abs(curvature) < .001) ctx.lineTo(right, y);
    else ctx.ellipse(.5, y, radius, Math.abs(curvature), 0, Math.PI, 0, curvature > 0);
  }

  ctx.beginPath();
  frontArc(profile.center);
  ctx.lineTo(right - .012, base);
  ctx.lineTo(left + .012, base);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  const reflection = ctx.createLinearGradient(0, 0, 1, 0);
  reflection.addColorStop(0, "rgba(151, 182, 202, 0)");
  reflection.addColorStop(.055, "rgba(190, 215, 232, .39)");
  reflection.addColorStop(.128, "rgba(244, 251, 255, .30)");
  reflection.addColorStop(.25, "rgba(219, 238, 249, .15)");
  reflection.addColorStop(.72, "rgba(217, 235, 247, .13)");
  reflection.addColorStop(.90, "rgba(238, 250, 255, .28)");
  reflection.addColorStop(.958, "rgba(139, 170, 191, .28)");
  reflection.addColorStop(1, "rgba(139, 170, 191, 0)");
  ctx.fillStyle = reflection;
  ctx.fillRect(0, 0, 1, base);
  const fade = ctx.createLinearGradient(0, .37, 0, base);
  fade.addColorStop(0, "transparent");
  fade.addColorStop(1, "black");
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 1, base);
  ctx.restore();

  ctx.lineCap = "round";
  ctx.beginPath();
  frontArc(profile.center + .011);
  ctx.strokeStyle = "rgba(81, 108, 128, .21)";
  ctx.lineWidth = .023;
  ctx.stroke();
  ctx.beginPath();
  frontArc(profile.center);
  const highlight = ctx.createLinearGradient(0, 0, 1, 0);
  highlight.addColorStop(0, "rgba(220, 241, 253, 0)");
  highlight.addColorStop(.08, "rgba(220, 241, 253, .44)");
  highlight.addColorStop(.20, "rgba(248, 253, 255, .54)");
  highlight.addColorStop(.44, "rgba(226, 243, 253, .32)");
  highlight.addColorStop(.71, "rgba(237, 248, 255, .42)");
  highlight.addColorStop(.94, "rgba(243, 251, 255, .48)");
  highlight.addColorStop(1, "rgba(240, 252, 255, 0)");
  ctx.strokeStyle = highlight;
  ctx.lineWidth = .015;
  ctx.stroke();

  // A power-of-two texture gives WebGL filtered samples of the thin glass
  // edge even when the whole opening is drawn only a few pixels across.
  const texture = PIXI.Texture.fromCanvas(canvas, PIXI.SCALE_MODES.LINEAR);
  texture.baseTexture.mipmap = true;
  return texture;
}

function textureAtDepth(profile, depth) {
  const step = Math.round(depth * depthSteps);
  const name = `${profile.center}/${profile.sag}/${step}`;
  if (!textures.has(name)) textures.set(name, drawFrontLip(profile, step / depthSteps));
  return textures.get(name);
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
  const texture = textureAtDepth(profile, depth);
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

  // Match the true source sprite coordinates, including its scaled parent.
  // The rendered overlay does not change attachment geometry or hit testing.
  const x = -glass.anchor.x * glass.texture.orig.width;
  const y = -glass.anchor.y * glass.texture.orig.height;
  const left = item.toLocal({x, y}, glass, undefined, true);
  const right = item.toLocal({x: x + profile.diameter, y}, glass, undefined, true);
  const below = item.toLocal({x, y: y + profile.diameter}, glass, undefined, true);
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  const vx = below.x - left.x;
  const vy = below.y - left.y;
  rim.position.set(left.x, left.y);
  rim.rotation = Math.atan2(dy, dx);
  rim.scale.set(Math.hypot(dx, dy) / texture.orig.width,
    Math.sign(dx * vy - dy * vx) * Math.hypot(vx, vy) / texture.orig.width);
  rim.alpha = bg.alpha * glass.alpha * stopper.alpha;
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
