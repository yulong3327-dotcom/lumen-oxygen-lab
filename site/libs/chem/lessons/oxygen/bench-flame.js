const flames = new Map();
const frameCount = 48;
const fieldWidth = 144;
const fieldHeight = 176;
const rootY = 160;
const profiles = {
  AlcoholBurner: {length: 132, radius: 27, sway: 8, speed: 36, blueTop: .33, blueAlpha: .74},
  MatchStick: {length: 88, radius: 20, sway: 8, speed: 36, blueTop: .33, blueAlpha: .74},
};

function smooth(low, high, value) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function createFlameFrame(index, profile) {
  const canvas = document.createElement('canvas');
  canvas.width = fieldWidth;
  canvas.height = fieldHeight;
  const context = canvas.getContext('2d');
  const frame = context.createImageData(fieldWidth, fieldHeight);
  const phase = 2 * Math.PI * index / frameCount;
  const height = profile.length * (1 + .08 * Math.sin(phase * 3) + .055 * Math.cos(phase * 7));
  const centerX = fieldWidth / 2;

  for (let y = Math.max(0, Math.floor(rootY - height)); y < rootY + 8; y++) {
    const axial = (rootY - y) / height;
    const rising = Math.max(0, axial);
    const tipFade = 1 - smooth(.78, 1, axial);
    const rootFade = smooth(-.052, .024, axial);
    const drift = Math.pow(rising, 1.35) * profile.sway *
      (.72 * Math.sin(phase * 2 - rising * 3.5) + .55 * Math.sin(phase * 5 - rising * 7));
    const swell = Math.sin(Math.PI * (.12 + .88 * rising)) * .78 + .21 * (1 - rising);
    const ripple = .10 * Math.sin(rising * 12 - phase * 3) + .045 * Math.sin(rising * 22 - phase * 8);
    const radius = Math.max(1.4, profile.radius * (swell + ripple));
    const coreHeight = 1 - smooth(.62, .88, axial);
    const blueDepth = (1 - smooth(profile.blueTop * .52, profile.blueTop, axial)) * rootFade;
    const warmDepth = smooth(profile.blueTop * .50, profile.blueTop * 1.03, axial) * tipFade;
    const left = Math.max(0, Math.floor(centerX + drift - radius * 2));
    const right = Math.min(fieldWidth - 1, Math.ceil(centerX + drift + radius * 2));

    for (let x = left; x <= right; x++) {
      const lateral = Math.abs(x - centerX - drift) / radius;
      const envelope = Math.exp(-1.3 * lateral * lateral) * (1 - smooth(.90, 1.82, lateral));
      const core = (1 - smooth(.02, .88, lateral)) * coreHeight;
      const blueCone = Math.exp(-Math.pow((lateral - .55) * 1.45, 2));
      const blue = envelope * blueDepth * (.46 + .54 * blueCone) * profile.blueAlpha;
      const warm = warmDepth * Math.min(.97, envelope * (.76 + .45 * core));
      const opacity = warm + blue * (1 - warm);
      if (opacity < .007) continue;

      const warmWeight = warm / opacity;
      const hot = .30 + .70 * core;
      const blueLight = Math.max(0, 1 - lateral * .66);
      const offset = 4 * (y * fieldWidth + x);
      frame.data[offset] = warmWeight * (248 + 7 * hot) + (1 - warmWeight) * (45 + 64 * blueLight);
      frame.data[offset + 1] = warmWeight * (137 + 111 * hot) + (1 - warmWeight) * (100 + 69 * blueLight);
      frame.data[offset + 2] = warmWeight * (48 + 167 * hot) + (1 - warmWeight) * (222 + 29 * blueLight);
      frame.data[offset + 3] = opacity * 255;
    }
  }
  context.putImageData(frame, 0, 0);
  return PIXI.Texture.fromCanvas(canvas);
}

function flameTexture(profile, frame) {
  profile.textures ??= [];
  return profile.textures[frame] ??= createFlameFrame(frame, profile);
}

function equipmentLayer(item) {
  return item.getEqLayer?.() ?? item.getViewStack?.()?.eqLayer ?? null;
}

function topLevelEquipment(item, layer) {
  let top = item;
  while (top?.parent && top.parent !== layer) top = top.parent;
  return top?.parent === layer ? top : null;
}

function overlaps(first, second) {
  return first.x < second.x + second.width && first.x + first.width > second.x &&
    first.y < second.y + second.height && first.y + first.height > second.y;
}

function flameBounds(effect) {
  const width = effect.texture.orig.width;
  const height = effect.texture.orig.height;
  const left = -effect.anchor.x * width;
  const top = -effect.anchor.y * height;
  const corners = [
    [left, top],
    [left + width, top],
    [left + width, top + height],
    [left, top + height],
  ].map(([x, y]) => effect.toGlobal(new PIXI.Point(x, y)));
  const xs = corners.map(point => point.x);
  const ys = corners.map(point => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y};
}

function placeFlame(effect, item, layer, wick) {
  if (!layer) return;
  const root = topLevelEquipment(item, layer);
  if (!root) return;
  // The engine sorts equipment by z_index after several interactions. Keep the
  // flame at the source equipment's depth so sorting cannot send it to z=0.
  effect.z_index = item.z_index ?? root.z_index ?? 0;
  if (effect.parent !== layer) layer.addChild(effect);

  layer.removeChild(effect);
  const children = layer.children;
  const rootIndex = children.indexOf(root);
  if (rootIndex < 0) {
    layer.addChild(effect);
    return;
  }

  const bounds = flameBounds(effect);
  let targetIndex = rootIndex + 1;
  for (let index = targetIndex; index < children.length; index++) {
    const candidate = children[index];
    if (candidate === root || candidate === effect || !candidate.isEquipment ||
        !candidate.visible || candidate.destroyed) continue;
    // Lower-depth equipment is already behind the flame after the engine's
    // z_index sort, so moving the flame below it would only create flicker.
    if ((candidate.z_index ?? 0) < effect.z_index) continue;
    const candidateBounds = candidate.getBounds();
    if (!overlaps(bounds, candidateBounds) ||
        candidateBounds.y + candidateBounds.height <= wick.y + 2) continue;
    targetIndex = index;
    break;
  }

  const boundedIndex = Math.max(0, Math.min(targetIndex, layer.children.length));
  layer.addChildAt(effect, boundedIndex);
}

function removeFlame(state) {
  if (!state) return;
  if (state.effect.parent) state.effect.parent.removeChild(state.effect);
  state.effect.destroy({children: true, texture: false, baseTexture: false});
}

function createFlame(item, profile) {
  const phase = Math.floor(Math.random() * frameCount);
  const effect = new PIXI.Sprite(flameTexture(profile, phase));
  effect.name = item.name === 'MatchStick' ? 'lumen-match-flame' : 'lumen-alcohol-flame';
  effect.anchor.set(.5, rootY / fieldHeight);
  effect.allowGetBounds = false;
  effect.interactive = false;
  const layer = equipmentLayer(item);
  if (layer) layer.addChild(effect);
  else item.addChild(effect);
  const state = {effect, phase, layer, lean: 0, lastX: 0, lastTime: 0};
  flames.set(item, state);
  return state;
}

export function updateBenchFlame(item, now) {
  const profile = profiles[item.name];
  if (!profile) return;
  if (item.destroyed) {
    removeFlame(flames.get(item));
    flames.delete(item);
    return;
  }
  if (!item.getLightOnPoint) return;
  const match = item.name === 'MatchStick';
  const burning = item.visible && (match
    ? item.fireStyle === 'onFire'
    : item.isBurning && !item.isCovered());

  // Keep the native emitter active for ignition and heat transfer.
  if (item.particle && !item.particle.destroyed) item.particle.renderable = false;
  let state = flames.get(item);
  if (!burning) {
    if (state) {
      state.effect.visible = false;
      state.lastTime = 0;
      state.lean = 0;
    }
    return;
  }

  state ??= createFlame(item, profile);
  const {effect, phase} = state;
  const origin = item.getLightOnPoint();
  const wick = item.toLocal(origin);
  const up = item.toLocal({x: origin.x, y: origin.y - 1});
  const layer = equipmentLayer(item) ?? state.layer;
  if (!layer) return;
  const wickInLayer = layer.toLocal(item.toGlobal(wick));
  const upInLayer = layer.toLocal(item.toGlobal(up));
  const axisX = upInLayer.x - wickInLayer.x;
  const axisY = upInLayer.y - wickInLayer.y;
  const axisScale = Math.hypot(axisX, axisY);
  const angle = Math.atan2(axisX, -axisY);
  const elapsed = now - state.lastTime;
  if (match && state.lastTime && elapsed > 0 && elapsed < 140) {
    const speed = (origin.x - state.lastX) / elapsed;
    const target = Math.max(-.34, Math.min(.34, -.21 * speed));
    state.lean += (target - state.lean) * (1 - Math.exp(-elapsed / 55));
  } else {
    state.lean = 0;
  }
  state.lastX = origin.x;
  state.lastTime = now;
  effect.rotation = angle + state.lean;
  const offsetX = match ? 5 * Math.max(0, 1 - item.moveTime / 90) : -Math.sin(angle) * 3;
  const offsetY = match ? 7 : Math.cos(angle) * 3;
  const offsetScale = axisScale * (match ? .90 : 1);
  const rotationCos = Math.cos(angle);
  const rotationSin = Math.sin(angle);
  effect.position.set(
    wickInLayer.x + (offsetX * rotationCos - offsetY * rotationSin) * axisScale,
    wickInLayer.y + (offsetX * rotationSin + offsetY * rotationCos) * axisScale,
  );

  const fuel = match ? Math.max(.37, Math.min(1, (item.totalLine - item.frame) / 7)) : 1;
  const oxygen = match && item.currentContainer && item.checkEnvironment() === 'inO2' ? 1.22 : 1;
  effect.scale.set(offsetScale * (.68 + .32 * fuel) * oxygen, offsetScale * fuel * oxygen);
  effect.alpha = .68 + .32 * fuel;
  const frame = (Math.floor(now / profile.speed) + phase) % frameCount;
  effect.texture = flameTexture(profile, frame);
  effect.visible = true;
  placeFlame(effect, item, layer, origin);
}

export function pruneBenchFlames(items) {
  const active = new Set(items);
  for (const [item, state] of flames) {
    if (!item.destroyed && active.has(item)) continue;
    removeFlame(state);
    flames.delete(item);
  }
}
