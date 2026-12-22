const equipmentId = item => item?.isEquipment ? item.getUUID?.() ?? item.name : null;
const number = value => Number.isFinite(value) ? Math.round(value * 100) : null;

// A drag can move several nested pieces together. Ignore coordinates, visual
// state and reaction quantities. Keep the attachments and controls the student
// can actually operate.
export function interactionState(main, {caps = new Set(), animated = new Set()} = {}) {
  const state = new Map();
  const owner = node => {
    while (node && node !== main.viewStack.eqLayer) {
      if (node.isEquipment) return equipmentId(node);
      node = node.parent;
    }
    return null;
  };
  for (const item of main.viewStack.eqChildren) {
    if (item.destroyed || !item.parent || animated.has(item)) continue;
    const id = item.getUUID();
    if (item.name === "MatchStick") {
      state.set(id, {match: true});
      continue;
    }
    const cap = item.head;
    const values = [
      item.name,
      owner(item.parent),
      equipmentId(item.currentContainer),
      equipmentId(item.currentHitObj),
      equipmentId(item.currentPlug),
      equipmentId(item.hitTube),
      equipmentId(item.addedCotton),
      Boolean(item.isUnderLiquid || item.dripUnderWater),
      caps.has(item) ? null : item.isOpen,
      item.isCoverGS,
      item.openArea ? Math.round(item.openArea * 100) : 0,
      item.isBurning,
      item.medicineAmount,
      item.ifPlugIn,
      item.catheterIsStoped,
      item.Paralleling,
      item.addedNode?.map(equipmentId).filter(Boolean).sort(),
      cap && !caps.has(item) ? owner(cap.parent) : null,
      item.name === "ElevatorPlatform" ? number(item.axle3?.rotation) : null,
      item.name === "IronClamp" ? number(item.clamp?.rotation) : null,
      item.rotateSpriteIcon ? number(item.rotation) : null,
    ];
    state.set(id, {values: JSON.stringify(values)});
  }
  return state;
}

export function interactionChanged(before, after) {
  for (const [id, value] of before) {
    if (!value.match && after.get(id)?.values !== value.values) return true;
  }
  for (const id of after.keys()) {
    if (!before.has(id)) return true;
  }
  return false;
}
