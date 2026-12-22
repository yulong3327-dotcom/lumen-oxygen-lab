// The four inside corners of the opening and floor in the 713 by 374 atlas
// frame. Matching corners define the visible edges of the inner glass walls.
const mouth = [[56, 12], [657, 12], [685, 144], [28, 144]];
const floor = [[69, 267], [644, 267], [674, 335], [39, 335]];
const nativeTop = .5;
const nativeBottom = 343.25;

function between([x, y], [nextX, nextY], amount) {
  return [x + (nextX - x) * amount, y + (nextY - y) * amount];
}

export function projectFlumeWater(nativeY) {
  if (!Number.isFinite(nativeY)) return null;
  const amount = Math.min(1, Math.max(0, (nativeY - nativeTop) / (nativeBottom - nativeTop)));
  return {
    surface: mouth.map((point, index) => between(point, floor[index], amount)),
    floor: floor.map(point => [...point]),
    opacity: Math.min(1, (1 - amount) * 10),
  };
}
