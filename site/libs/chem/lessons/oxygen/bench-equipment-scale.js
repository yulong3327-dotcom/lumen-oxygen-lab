const compactFunnelScale = .8;
const outletSeats = new Map([
  ["DroppingFunnel", 460],
  ["DroppingFunnelWithBalancedPressure", 460],
  ["SeparatingFunnelStraight", 575],
]);
const fittedFunnels = new WeakSet();

function fitFunnel(item) {
  const seat = outletSeats.get(item.name);
  if (!seat || Math.abs(item.scale.y - compactFunnelScale) > .0001) return;

  // The native drop position places the long tube against the receiving neck.
  // Scale around that point so its position also holds in a rotated side neck.
  item.pivot.y = seat * (1 - 1 / compactFunnelScale);

  if (fittedFunnels.has(item)) return;
  fittedFunnels.add(item);

  // NB measures liquid and gas polygons in world coordinates. Their area
  // shrinks with the sprite, so adjust the volume per unit of world area.
  const areaFactor = () => Math.abs(item.scale.x * item.scale.y) || 1;
  let capacityScale = item.capacityScale;
  Object.defineProperty(item, "capacityScale", {
    configurable: true,
    enumerable: true,
    get: () => capacityScale / areaFactor(),
    set: value => { capacityScale = value; },
  });

  // The rated capacity uses the original local polygon, which keeps its area.
  for (const method of ["getTotalCapacity", "getSpecialTotalCapacity"]) {
    const getCapacity = item[method];
    item[method] = function () {
      return getCapacity.call(this) * areaFactor();
    };
  }
  return true;
}

export function installBenchEquipmentScale(main) {
  const execute = main.execute;
  main.execute = function (command, ...parameters) {
    const item = execute.call(this, command, ...parameters);
    if (command === window.NBCommand?.ADD_EQUIPMENT && !this.isRestoring && outletSeats.has(item?.name)) {
      item.scale.set(compactFunnelScale);
      fitFunnel(item);
    }
    return item;
  };
}

export function restoreBenchEquipmentScale(item) {
  // NB saves an item's scale. Its pivot and volume conversion are runtime state.
  if (fitFunnel(item)) item.forceUpdateLiquidGra = true;
}
