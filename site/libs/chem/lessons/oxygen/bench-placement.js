const roundBody = /(?:Beaker|Flask|Bottle|Cylinder)(?:\d+ml)?$|^Base(?:Solid|Liquid|Gas)/i;
const linkParts = /Catheter|RubberPlug|^IronClamp$/;
const guidedContacts = new WeakMap();

export function allowGuidedContact(item) {
  guidedContacts.set(item, performance.now() + 500);
}

export function consumeGuidedContact(item) {
  const until = guidedContacts.get(item);
  guidedContacts.delete(item);
  return until > performance.now();
}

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

export function restingBody(item, body, contact) {
  if (["IronSupport", "ElevatorPlatform", "Cotton"].includes(item.name)) body = contact;
  return inset(body, .08);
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

export function placementLimits(bounds, contact, area, tabletop = area.top) {
  let minX = area.left - bounds.x;
  let maxX = area.right - right(bounds);
  if (minX > maxX) minX = maxX = (minX + maxX) / 2;
  let minY = Math.max(area.top - bounds.y, tabletop - bottom(contact));
  const maxY = area.bottom - bottom(bounds);
  // Keep the foot on the tabletop even when a tall object cannot fit the viewport.
  if (minY > maxY) minY = Math.max(maxY, tabletop - bottom(contact));
  return {minX, maxX, minY, maxY: Math.max(minY, maxY)};
}

export function limitPlacement(limits, x = 0, y = 0) {
  return {x: clamp(x, limits.minX, limits.maxX), y: clamp(y, limits.minY, limits.maxY)};
}

export function findRestingPlacement(body, blockers, limits, gap, origin) {
  const desired = limitPlacement(limits);
  const clear = ({x, y}) => !blockers.some(box => overlaps(offsetBox(body, x, y), box));
  if (clear(desired)) return desired;

  // The nearest open slot can lie beside one instrument and in front of another.
  const xs = new Set([desired.x]);
  const ys = new Set([desired.y]);
  for (const box of blockers) {
    xs.add(clamp(box.x - right(body) - gap, limits.minX, limits.maxX));
    xs.add(clamp(right(box) - body.x + gap, limits.minX, limits.maxX));
    ys.add(clamp(box.y - bottom(body) - gap, limits.minY, limits.maxY));
    ys.add(clamp(bottom(box) - body.y + gap, limits.minY, limits.maxY));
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
