const equipmentId = item => item?.isEquipment ? item.getUUID?.() ?? item.name : null;
const number = value => Number.isFinite(value) ? Math.round(value * 100) : null;

const tube = ["BigTestTube", "SmallTestTube"];
const outlet = ["GasTailGlassCatheter", "GasTailGlassCatheter120"];
const stand = ["IronSupport", "IronClamp", ...tube];
const heater = ["ElevatorPlatform", "AlcoholBurner"];
const collector = ["Flume", "GasCollectingBottle", "GlassSheet", ...outlet];
const protectedByStep = {
  leak: [...tube, ...outlet, "Flume", "HotTowel"],
  load: [...tube, "PaperChannel", "LabSpoon", "Cotton"],
  secure: stand,
  heat: [...stand, ...heater],
  collect: [...stand, ...heater, ...collector],
  withdraw: [...stand, ...heater, ...collector],
  stop: [...stand, ...heater, ...collector],
};
const equipmentLabels = {
  IronSupport: "铁架台", IronClamp: "铁夹", BigTestTube: "试管", SmallTestTube: "试管",
  ElevatorPlatform: "升降台", AlcoholBurner: "酒精灯", Flume: "水槽",
  GasCollectingBottle: "集气瓶", GlassSheet: "玻璃片",
  GasTailGlassCatheter: "导管", GasTailGlassCatheter120: "导管",
  HotTowel: "热毛巾", PaperChannel: "纸槽", LabSpoon: "药匙", Cotton: "棉花",
};

export function lockedEquipment(step, hit, allowed) {
  if (allowed) return null;
  const names = protectedByStep[step];
  if (!names) return null;
  for (let node = hit; node; node = node.parent) {
    if (node.isEquipment && names.includes(node.name)) return equipmentLabels[node.name];
  }
  return null;
}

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
