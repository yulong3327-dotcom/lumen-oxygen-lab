const roundBody = /(?:Beaker|Flask|Bottle|Cylinder)(?:\d+ml)?$|^Base(?:Solid|Liquid|Gas)/i;
const linkParts = /Catheter|RubberPlug|^IronClamp$/;

export function benchFootprint(item) {
  if (item.name === "IronSupport") {
    return (item.plateSideIsCenter ? item.bg?.plateCenter : item.bg?.plate)?.getBounds();
  }
  if (item.name === "ElevatorPlatform") return item.bottomDown?.getBounds();
  if (roundBody.test(item.name)) return item.bg?.getBounds();
  return null;
}

export function benchContact(item, body) {
  const foot = benchFootprint(item) ?? body;
  const padding = item.name === "ElevatorPlatform" ? .20 : item.name === "Cotton" ? .46 : 0;
  return {x: foot.x, y: foot.y, width: foot.width, height: foot.height * (1 - padding)};
}

export function usesTabletop(item, layer) {
  return item.parent === layer && item.isEquipment && !linkParts.test(item.name) &&
    !item.currentContainer && !(item.currentHitObj?.isEquipment && item.currentHitObj !== layer) &&
    !item.ifPlugIn && !item.lumenLoading && !item.getMedicineFrom;
}

export function needsTabletopSupport(item, layer) {
  if (item.parent !== layer || item.name === "MatchStick" || /^RubberCatheter/.test(item.name)) return false;
  // A cap can be a bare display object. Connections to a vessel can also keep
  // an equipment reference after detaching, so check the parent for support.
  return Boolean((item.isEquipment || item.name === "head") && !item.currentContainer &&
    !item.ifPlugIn && !item.lumenLoading && !item.getMedicineFrom);
}

export function tabletopSupportY(item, bounds) {
  const base = benchFootprint(item);
  if (base && ["IronSupport", "ElevatorPlatform"].includes(item.name)) return base.y;
  // Keep the part that appears to rest on the table past the edge, leaving
  // vertical bodies free to extend in front of the wall.
  const body = base ?? (item.bg?.parent === item && item.bg.visible ? item.bg.getBounds() : bounds);
  return body.y + body.height * (/^(?:Cotton|GlassSheet|HotTowel|LabSpoon|PaperChannel|head)$/.test(item.name) ? .5 : .9);
}

export function restingBody(item, body, contact) {
  if (["IronSupport", "ElevatorPlatform", "Cotton"].includes(item.name)) body = contact;
  return inset(body, .08);
}

export function placementOwner(item, layer) {
  for (let part = item; part?.parent; part = part.parent) {
    if (part.parent === layer) return part;
  }
  return null;
}

export function strokeBodies(points, radius) {
  const boxes = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (!Number.isFinite(a.x + a.y + b.x + b.y)) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const steps = Math.max(1, Math.min(18, Math.ceil(Math.min(Math.abs(dx), Math.abs(dy)) / (radius * 2))));
    for (let j = 0; j < steps; j++) {
      const from = j / steps, to = (j + 1) / steps;
      boxes.push({x: a.x + Math.min(dx * from, dx * to) - radius,
        y: a.y + Math.min(dy * from, dy * to) - radius,
        width: Math.abs(dx) / steps + 2 * radius, height: Math.abs(dy) / steps + 2 * radius});
    }
  }
  return boxes;
}

function catheterBodies(item) {
  const mesh = item.ropeRubber;
  const source = mesh?.parent && mesh.alpha > 0 ? mesh : item.isGlassCatheter ? item : null;
  if (!source) return [];
  const path = source === mesh ? mesh.points ?? item.rubberPoint : source?.pointAry;
  if (!path?.length || path.length < 2) return [];
  const matrix = source.worldTransform;
  const scale = Math.hypot(matrix.a, matrix.b);
  if (!(scale > .001)) return [];
  const thickness = source === mesh ? (mesh.texture?.orig?.height ?? 16) * .42 : 6;
  return strokeBodies(path.map(point => source.toGlobal(point)), thickness * scale);
}

export function placementBodies(item) {
  if (item.destroyed || !item.visible || !item.isEquipment) return [];
  if (/Catheter/.test(item.name)) return catheterBodies(item);
  const measure = part => part?.visible && part.allowGetBounds !== false ? part.getBounds() : null;
  const valid = box => box && box.width > 0 && box.height > 0;
  const total = item.getBounds();
  if (!valid(total)) return [];
  let parts;
  if (item.name === "IronSupport") {
    parts = [benchFootprint(item), ...(item.bg?.children ?? [])
      .filter(part => part !== item.bg.plate && part !== item.bg.plateCenter).map(measure)];
  } else if (item.name === "ElevatorPlatform") {
    parts = [benchContact(item, total), measure(item.topDown),
      ...(item.topUp?.children ?? []).filter(part => !part.isEquipment).map(measure),
      ...[item.axle1, item.axle2, item.axle3, item.axle4].map(measure)];
  } else if (item.name === "Cotton") {
    parts = [benchContact(item, total)];
  } else {
    // Use the visible body where it is part of the instrument. Some assets
    // keep their source artwork detached and draw a different sprite.
    const body = item.bg?.parent ? measure(item.bg) : null;
    parts = [valid(body) ? body : total];
  }
  const bodies = parts.filter(valid);
  return (bodies.length ? bodies : [total]).map(box => inset(box, .06));
}

function inset(box, fraction) {
  const dx = box.width * fraction;
  const dy = box.height * fraction;
  return {x: box.x + dx, y: box.y + dy, width: box.width - 2 * dx, height: box.height - 2 * dy};
}

const right = box => box.x + box.width;
const bottom = box => box.y + box.height;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function offsetBox(box, x, y) {
  return {x: box.x + x, y: box.y + y, width: box.width, height: box.height};
}

export function overlaps(a, b) {
  return a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;
}

export function placementLimits(bounds, contact, area, tabletop = area.top, supportY = bottom(contact)) {
  let minX = area.left - bounds.x;
  let maxX = area.right - right(bounds);
  if (minX > maxX) minX = maxX = (minX + maxX) / 2;
  let minY = Math.max(area.top - bounds.y, tabletop - supportY);
  const maxY = area.bottom - bottom(bounds);
  // Keep the foot on the tabletop even when a tall object cannot fit the viewport.
  if (minY > maxY) minY = Math.max(maxY, tabletop - supportY);
  return {minX, maxX, minY, maxY: Math.max(minY, maxY)};
}

export function limitPlacement(limits, x = 0, y = 0) {
  return {x: clamp(x, limits.minX, limits.maxX), y: clamp(y, limits.minY, limits.maxY)};
}

export function findRestingPlacement(body, blockers, limits, gap, origin) {
  const bodies = Array.isArray(body) ? body : [body];
  const desired = limitPlacement(limits);
  const clear = ({x, y}) => !bodies.some(part => {
    const shifted = offsetBox(part, x, y);
    return blockers.some(box => overlaps(shifted, box));
  });
  if (clear(desired)) return desired;

  // The nearest open slot can lie beside one instrument and in front of another.
  const xs = new Set([desired.x]);
  const ys = new Set([desired.y]);
  for (const part of bodies) {
    for (const box of blockers) {
      xs.add(clamp(box.x - right(part) - gap, limits.minX, limits.maxX));
      xs.add(clamp(right(box) - part.x + gap, limits.minX, limits.maxX));
      ys.add(clamp(box.y - bottom(part) - gap, limits.minY, limits.maxY));
      ys.add(clamp(bottom(box) - part.y + gap, limits.minY, limits.maxY));
    }
  }
  let nearest = origin && limitPlacement(limits, origin.x, origin.y);
  if (nearest && !clear(nearest)) nearest = null;
  let best = nearest ? Math.hypot(nearest.x - desired.x, nearest.y - desired.y) : Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const distance = Math.hypot(x - desired.x, y - desired.y);
      if (distance >= best || !clear({x, y})) continue;
      nearest = {x, y};
      best = distance;
    }
  }
  return nearest;
}
