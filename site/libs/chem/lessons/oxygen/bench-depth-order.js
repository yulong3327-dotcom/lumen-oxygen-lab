// NB assigns its own draw order to connected equipment, active experiments, and tools.
// Independent vessels can overlap according to their projected position on the desk.
const standaloneVessels = /(?:Beaker|Flask|TestTube|Bottle|MeasuringCylinder)(?:\d+ml)?$/i;
const attachmentFields = [
  "currentContainer", "outsideContainer", "currentPlug", "outsidePlug", "currentArea",
  "currentHitObj", "hitObj", "holdObj", "holdParent",
];

function canSort(item) {
  return item.isEquipment && item.visible && !item.destroyed &&
    standaloneVessels.test(item.name) && !item.addedNode?.length &&
    !attachmentFields.some(key => item[key]) &&
    !item.isTouchDown && !item.isDragging && !item.isMoving && !item.plugAnimation;
}

function overlaps(first, second) {
  return first.x < second.x + second.width && first.x + first.width > second.x &&
    first.y < second.y + second.height && first.y + first.height > second.y;
}

export function updateBenchOverlap(layer, measure, contactTolerance) {
  const children = layer.children;
  const candidates = children.filter(canSort);
  if (candidates.length < 2 || children.some(item => item.isTouchDown || item.isDragging || item.isMoving)) return;
  // PIXI may still have the previous frame's world transforms after a move.
  const positions = new Map(candidates.map(item => [item, item.getBounds()]));
  const eligible = new Set(candidates);
  // Reverse overlapping pairs only when doing so cannot change a connected object's layer.
  for (let next = 1; next < children.length; next++) {
    let near = children[next];
    if (!eligible.has(near)) continue;
    let nearBox = positions.get(near);
    for (let prev = next - 1; prev >= 0; prev--) {
      const far = children[prev];
      if (!eligible.has(far)) {
        if (far.visible && overlaps(nearBox, measure(far))) break;
        continue;
      }
      const farBox = positions.get(far);
      if (nearBox.y + nearBox.height > farBox.y + farBox.height - contactTolerance ||
          !overlaps(nearBox, farBox)) continue;
      const blocked = children.slice(prev + 1, next).some(item => !eligible.has(item) &&
        item.visible && overlaps(farBox, measure(item)));
      if (blocked) continue;
      layer.swapChildren(near, far);
      near = far;
      nearBox = farBox;
    }
  }
}
