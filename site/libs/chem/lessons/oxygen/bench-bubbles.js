const workbenches = new WeakMap();
const maxBubbles = 28;
const maxRipples = 8;
const white = 0xf8feff;
const blue = 0x487b93;
const nativeTextures = new Map();
const restyledTextures = new WeakSet();

function layer(parent, name) {
  const graphics = new PIXI.Graphics();
  graphics.name = name;
  graphics.allowGetBounds = false;
  graphics.interactive = false;
  parent.addChild(graphics);
  return graphics;
}

function liquidGeometry(vessel) {
  const polygon = vessel?.liquidVertex;
  if (!polygon || polygon.length < 3 ||
      !vessel.waterContainer?.parent || !vessel.liquidGraContainer?.parent) return null;
  // The engine's bubble emitter uses the first vertex as the waterline.
  const y = polygon[0].y;
  if (!Number.isFinite(y)) return null;
  const edge = polygon.filter(point => Math.abs(point.y - y) <= 1);
  if (edge.length < 2) return null;
  const left = Math.min(...edge.map(point => point.x));
  const right = Math.max(...edge.map(point => point.x));
  return right - left > 4 ? {y, left, right} : null;
}

function emitter(item) {
  const effect = item.bubbleParticle;
  // A glass outlet end emits when submerged and when native gas flow has
  // reached the engine's particle renderer. Other native effects keep their art.
  if (!item.isGlassCatheter || item.destroyed || !item.visible || !item.dripUnderWater ||
      !effect?.medicine || effect.particleRemoved || !(effect.mol > 1e-8) ||
      effect.lostBubbleCount > 0 || !effect.particle?.parent ||
      effect.tube?.medicine?.liquidAry?.vol) return null;
  const vessel = effect.containerParent ?? item.addedBottle;
  if (vessel?.soapBubbleBlow?.visible) return null;
  const waterline = liquidGeometry(vessel);
  const openEnd = item.ropePoint?.[1];
  if (!waterline || !openEnd) return null;
  const point = item.toGlobal(openEnd, undefined, true);
  if (!(point.y > waterline.y + .8) || !Number.isFinite(point.x)) return null;
  return {effect, vessel, waterline, point, pressure: Math.min(1, Math.sqrt(effect.mol / .00007))};
}

function boilingEmitter(vessel) {
  const group = vessel.bubbleGroup;
  // Some course packages omit the engine's boiling particle asset files.
  if (vessel.destroyed || !vessel.visible || !group?.visible ||
      !(vessel.boilingTimer > 0) || Object.values(group.particles).some(particle => particle.loaded)) return null;
  const waterline = liquidGeometry(vessel);
  if (!waterline) return null;
  const polygon = vessel.liquidVertex;
  const bottom = Math.max(...polygon.map(point => point.y));
  const y = .80 * bottom + .20 * waterline.y;
  const cross = [];
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    if ((a.y > y) !== (b.y > y)) cross.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
  }
  if (cross.length !== 2 || y - waterline.y < 2) return null;
  const left = Math.min(...cross);
  const right = Math.max(...cross);
  const x = (left + right) / 2 + (right - left) * randomBetween(-.32, .32);
  return {vessel, waterline, point: {x, y}, pressure: Math.min(1, .45 + vessel.boilingTimer / 100)};
}

function restoreParticles(tracked) {
  for (const [particle, renderable] of tracked) {
    if (!particle.destroyed && particle.parent) particle.renderable = renderable;
  }
  tracked.clear();
}

function hideNativeEffect(effect, tracked) {
  for (const particle of [effect.particle, effect.particle2, effect.particle3, effect.particle4]) {
    if (!particle?.parent) continue;
    if (!tracked.has(particle)) tracked.set(particle, particle.renderable);
    particle.renderable = false;
  }
}

function createState(vessel) {
  return {
    vessel, bubbles: [], ripples: [], nextBubble: 0, particles: new Map(),
    underwater: layer(vessel.waterContainer, "lumen-gas-bubbles"),
    surface: layer(vessel.liquidGraContainer, "lumen-bubble-ripples"),
  };
}

function dispose(state) {
  restoreParticles(state.particles);
  for (const graphics of [state.underwater, state.surface]) {
    if (!graphics.destroyed) graphics.destroy();
  }
}

function randomBetween(low, high) {
  return low + Math.random() * (high - low);
}

function addBubble(state, sample, now, pixels) {
  if (state.bubbles.length >= maxBubbles || now < state.nextBubble) return;
  const {pressure} = sample;
  // Freeze the release position relative to the receiving vessel. A moved
  // catheter starts a new trail while existing bubbles keep rising.
  const origin = state.vessel.toLocal(sample.point, undefined, undefined, true);
  const diameter = randomBetween(4.7, 7.7) * (1 + pressure * .33);
  state.bubbles.push({
    origin, start: now, diameter, drift: randomBetween(-1, 1),
    travel: randomBetween(34, 61) + 30 * pressure, phase: randomBetween(0, Math.PI * 2),
  });
  state.nextBubble = now + randomBetween(90, 155) + (1 - pressure) * 120;
  // For outlets just beneath the waterline, avoid repeatedly creating bubbles
  // large enough to straddle the surface before they have detached.
  state.bubbles.at(-1).diameter = Math.min(diameter, Math.max(3.5, (sample.point.y - sample.waterline.y) * pixels));
}

function localScale(graphics, pixels) {
  const matrix = graphics.worldTransform;
  return Math.max(.01, Math.hypot(matrix.a, matrix.b) * pixels);
}

function arc(graphics, x, y, rx, ry, start, end) {
  for (let step = 0; step <= 12; step++) {
    const angle = start + (end - start) * step / 12;
    const px = x + rx * Math.cos(angle);
    const py = y + ry * Math.sin(angle);
    if (step === 0) graphics.moveTo(px, py);
    else graphics.lineTo(px, py);
  }
}

function drawBubble(graphics, x, y, radius, stretch, opacity, unit) {
  const rx = radius / stretch;
  const ry = radius * stretch;
  graphics.lineStyle(0);
  graphics.beginFill(white, .14 * opacity);
  graphics.drawEllipse(x, y, rx, ry);
  graphics.endFill();
  graphics.lineStyle(1.05 / unit, blue, .74 * opacity);
  arc(graphics, x, y, rx, ry, -.26, 2.25);
  graphics.lineStyle(.83 / unit, white, .77 * opacity);
  arc(graphics, x, y, rx, ry, 2.1, 6.05);
  graphics.lineStyle(1.05 / unit, white, .98 * opacity);
  arc(graphics, x, y, rx * .70, ry * .72, 3.63, 4.79);
  if (radius * unit > 2.5) {
    graphics.lineStyle(.48 / unit, 0xc0ecfa, .64 * opacity);
    arc(graphics, x, y, rx * .76, ry * .77, .43, 1.38);
  }
}

function riseAndBurst(state, waterline, now, pixels) {
  const {vessel, underwater, surface} = state;
  const bubbleUnit = localScale(underwater, pixels);
  const rippleUnit = localScale(surface, pixels);
  underwater.clear();
  surface.clear();

  state.bubbles = state.bubbles.filter(bubble => {
    const origin = vessel.toGlobal(bubble.origin, undefined, true);
    const age = (now - bubble.start) / 1000;
    if (!(origin.y > waterline.y) || age > 4.5) return false;
    const span = (origin.y - waterline.y) * pixels;
    const rise = bubble.travel * (age - .11 * (1 - Math.exp(-age * 10)));
    const progress = Math.max(0, Math.min(1, rise / span));
    const sway = (Math.sin(age * 8 + bubble.phase) - Math.sin(bubble.phase)) *
      (1.9 + bubble.diameter * .31) * Math.min(1, age * 3);
    const x = origin.x + (sway + bubble.drift * age * 5) / pixels;
    const y = origin.y - Math.max(0, rise) / pixels;
    if (progress >= 1) {
      if (state.ripples.length < maxRipples && x > waterline.left && x < waterline.right) {
        const ripplePosition = vessel.toLocal({x, y: waterline.y}, undefined, undefined, true);
        state.ripples.push({position: ripplePosition, start: now, diameter: bubble.diameter});
      }
      return false;
    }
    const position = underwater.toLocal({x, y}, undefined, undefined, true);
    const radius = bubble.diameter * (.31 + .24 * Math.min(1, age * 8) + .12 * progress) / bubbleUnit;
    const stretch = 1 + Math.sin(bubble.phase + age * 14) * .13 - .24 * Math.max(0, (progress - .87) / .13);
    drawBubble(underwater, position.x, position.y, radius, stretch, Math.min(1, .6 + age * 9), bubbleUnit);
    return true;
  });

  state.ripples = state.ripples.filter(ripple => {
    const age = (now - ripple.start) / 470;
    if (age > 1) return false;
    const point = vessel.toGlobal(ripple.position, undefined, true);
    const radius = Math.min(ripple.diameter * (.6 + age * 1.9) / pixels,
      point.x - waterline.left, waterline.right - point.x);
    if (radius <= 0) return false;
    const y = waterline.y - .25 / pixels;
    const ry = radius * (vessel.name === "Flume" ? .24 : .18);
    const opacity = (1 - age) ** 1.6;
    const trace = () => {
      for (let step = 0; step <= 24; step++) {
        const angle = Math.PI * step / 12;
        const local = surface.toLocal({x: point.x + radius * Math.cos(angle),
          y: y + ry * Math.sin(angle)}, undefined, undefined, true);
        if (step === 0) surface.moveTo(local.x, local.y);
        else surface.lineTo(local.x, local.y);
      }
    };
    surface.lineStyle(1.35 / rippleUnit, blue, opacity * .17);
    trace();
    surface.lineStyle(.66 / rippleUnit, white, opacity * .50);
    trace();
    return true;
  });
}

function nativeBubbleTexture(texture, onSurface) {
  if (!texture.orig) return null;
  const {width, height} = texture.orig;
  if (!(width > 1 && height > 1)) return null;
  const key = [width, height, onSurface].join("/");
  if (nativeTextures.has(key)) return nativeTextures.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const painter = canvas.getContext("2d");
  painter.scale(canvas.width / 64, canvas.height / 64);
  const ellipse = (width, height, color, line, start = 0, end = Math.PI * 2) => {
    painter.beginPath();
    painter.ellipse(32, 32, width, height, 0, start, end);
    painter.strokeStyle = color;
    painter.lineWidth = line;
    painter.stroke();
  };
  if (onSurface) {
    ellipse(25, 11, "rgba(62, 113, 137, .48)", 3, .05, Math.PI * 1.1);
    ellipse(25, 11, "rgba(244, 253, 255, .83)", 2.1, Math.PI * 1.02, Math.PI * 2.05);
    ellipse(17, 7, "rgba(224, 247, 254, .48)", 1.2, 3.44, 4.76);
  } else {
    const fill = painter.createRadialGradient(24, 19, 1, 32, 32, 27);
    fill.addColorStop(0, "rgba(244, 253, 255, .29)");
    fill.addColorStop(.54, "rgba(245, 252, 255, .04)");
    fill.addColorStop(1, "rgba(126, 178, 202, .18)");
    painter.beginPath();
    painter.ellipse(32, 32, 24, 25, 0, 0, Math.PI * 2);
    painter.fillStyle = fill;
    painter.fill();
    ellipse(24, 25, "rgba(72, 122, 148, .79)", 3, -.31, 2.38);
    ellipse(24, 25, "rgba(239, 251, 255, .88)", 2.8, 2.33, 6);
    ellipse(17, 18, "rgba(255, 255, 255, .9)", 3.2, 3.6, 4.93);
    ellipse(19.5, 20, "rgba(197, 235, 251, .58)", 1.6, .50, 1.45);
  }
  const bitmap = PIXI.BaseTexture.fromCanvas(canvas, PIXI.SCALE_MODES.LINEAR);
  const styled = new PIXI.Texture(bitmap);
  restyledTextures.add(styled);
  nativeTextures.set(key, styled);
  return styled;
}

function restyleNativeBubbles(owner) {
  const boiling = owner.bubbleGroup?.visible ? owner.bubbleGroup.particles : null;
  const solids = owner.solidBubbleCount >= 10 ? owner.solidBubbleGroup : null;
  const reaction = owner.bubble?.visible && owner.bubble.isReacting > 0 ? owner.bubble : null;
  const replace = (emitter, onSurface) => {
    if (!emitter?.visible || !emitter.loaded) return;
    for (const sprite of emitter.children) {
      if (!sprite.texture || restyledTextures.has(sprite.texture)) continue;
      const texture = nativeBubbleTexture(sprite.texture, onSurface);
      if (texture) sprite.texture = texture;
    }
  };
  if (reaction) replace(reaction, false);
  for (const group of [boiling, solids]) {
    if (!group) continue;
    for (const [name, emitter] of Object.entries(group)) {
      replace(emitter, /^bubbleTop[12]?$/.test(name));
    }
  }
}

export function updateBenchBubbles(main, now) {
  let states = workbenches.get(main);
  if (!states) {
    states = new Map();
    workbenches.set(main, states);
  }
  const pixels = main.canvas.getBoundingClientRect().width / main.W;
  const items = main.viewStack?.eqChildren;
  if (main.isRestoring || !(pixels > 0) || !items) {
    for (const state of states.values()) dispose(state);
    states.clear();
    return;
  }
  const active = new Set();
  for (const item of items) {
    restyleNativeBubbles(item);
    const sample = emitter(item) ?? boilingEmitter(item);
    if (!sample) continue;
    let state = states.get(item);
    if (!state || state.vessel !== sample.vessel || state.underwater.destroyed || state.surface.destroyed) {
      if (state) dispose(state);
      state = createState(sample.vessel);
      states.set(item, state);
    }
    if (state.effect !== sample.effect) {
      restoreParticles(state.particles);
      state.effect = sample.effect;
    }
    if (sample.effect) hideNativeEffect(sample.effect, state.particles);
    addBubble(state, sample, now, pixels);
    active.add(item);
  }

  for (const [item, state] of states) {
    const waterline = liquidGeometry(state.vessel);
    if (!waterline || item.destroyed || state.vessel.destroyed || state.underwater.destroyed ||
        state.surface.destroyed || !state.vessel.visible) {
      dispose(state);
      states.delete(item);
      continue;
    }
    riseAndBurst(state, waterline, now, pixels);
    if (!active.has(item) && state.bubbles.length === 0 && state.ripples.length === 0) {
      dispose(state);
      states.delete(item);
    }
  }
}
