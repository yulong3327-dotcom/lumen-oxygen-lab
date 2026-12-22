const roundBody = /(?:Beaker|Flask|Bottle|Cylinder)(?:\d+ml)?$|^Base(?:Solid|Liquid|Gas)/i;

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
  return needsTabletopSupport(item, layer);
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

export function isOwnHose(item, owner, layer) {
  return Boolean(item.ropeRubber && [item.leftHead, item.rightHead].some(end =>
    end?.equipment && placementOwner(end.equipment, layer) === owner));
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
  if (item.destroyed || !item.visible || item.alpha === 0 || item.name === "MatchStick" ||
      (!item.isEquipment && item.name !== "head")) return [];
  if (/Catheter/.test(item.name)) return catheterBodies(item);
  const measure = part => part?.visible && part.alpha !== 0 && part.allowGetBounds !== false ? part.getBounds() : null;
  const valid = box => box && box.width > 0 && box.height > 0;
  const total = item.getBounds();
  if (!valid(total)) return [];
  let parts;
  if (item.name === "IronSupport") {
    parts = [benchFootprint(item), ...(item.bg?.children ?? [])
      .filter(part => !part.isEquipment && part !== item.bg.plate && part !== item.bg.plateCenter).map(measure)];
  } else if (item.name === "ElevatorPlatform") {
    parts = [measure(item.bottomDown), measure(item.topDown),
      ...(item.topUp?.children ?? []).filter(part => !part.isEquipment && part !== item.lumenBaseGrip).map(measure),
      ...[item.axle1, item.axle2, item.axle3, item.axle4].map(measure)];
  } else if (item.name === "Cotton") {
    parts = [benchContact(item, total)];
  } else if (item.name === "PaperChannel") {
    parts = [measure(item.bg), item.medicineAmount > 0 ? measure(item.medicine) : null];
  } else {
    // Use the visible body where it is part of the instrument. Some assets
    // keep their source artwork detached and draw a different sprite.
    const body = item.bg?.parent ? measure(item.bg) : null;
    parts = [valid(body) ? body : total];
  }
  const bodies = parts.filter(valid);
  // The metal shaft, paper edges and shallow glass pane are visible all the
  // way to their bounds. Insetting their boxes hid partial overlaps.
  return bodies.length ? bodies : [total];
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

export function findRestingPlacement(body, blockers, limits, gap, origin, maxNudge = Infinity) {
  const bodies = Array.isArray(body) ? body : [body];
  const desired = limitPlacement(limits);
  const clear = ({x, y}) => !bodies.some(part => {
    const shifted = offsetBox(part, x, y);
    return blockers.some(box => overlaps(shifted, box));
  });
  if (clear(desired)) return desired;

  // Each pair creates a rectangle of disallowed offsets. At each possible x,
  // find the nearest y outside those rectangles without testing a full grid.
  const xs = new Set([desired.x]);
  const ranges = [];
  for (const part of bodies) {
    for (const box of blockers) {
      const x1 = box.x - right(part) - gap, x2 = right(box) - part.x + gap;
      const y1 = box.y - bottom(part) - gap, y2 = bottom(box) - part.y + gap;
      if (x1 >= limits.maxX || x2 <= limits.minX || y1 >= limits.maxY || y2 <= limits.minY) continue;
      ranges.push({x1, x2, y1, y2});
      xs.add(clamp(x1, limits.minX, limits.maxX));
      xs.add(clamp(x2, limits.minX, limits.maxX));
    }
  }
  ranges.sort((a, b) => a.y1 - b.y1);
  let nearest;
  let best = maxNudge ** 2;
  const consider = (x, y) => {
    if (y < limits.minY || y > limits.maxY) return;
    const distance = (x - desired.x) ** 2 + (y - desired.y) ** 2;
    if (distance > best || (nearest && distance === best)) return;
    nearest = {x, y};
    best = distance;
  };
  for (const x of xs) {
    if ((x - desired.x) ** 2 > best) continue;
    let lo = Infinity, hi = -Infinity;
    for (const {x1, x2, y1, y2} of ranges) {
      if (x <= x1 || x >= x2) continue;
      if (y1 >= hi) {
        if (lo < desired.y && desired.y < hi || y1 >= desired.y) break;
        lo = y1;
      }
      hi = Math.max(hi, y2);
    }
    if (lo < desired.y && desired.y < hi) {
      consider(x, lo);
      consider(x, hi);
    } else {
      consider(x, desired.y);
    }
  }
  if (nearest && clear(nearest)) return nearest;
  // A slot can fit exactly even when the preferred breathing room does not.
  if (gap) return findRestingPlacement(body, blockers, limits, 0, origin, maxNudge);
  const last = origin && limitPlacement(limits, origin.x, origin.y);
  return last && clear(last) ? last : undefined;
}
