export const flameCoreRise = 96;

export function liftSnapOffset(wick, {bottom, reagent}, scale) {
  const x = reagent.x - wick.x;
  const y = bottom.y + flameCoreRise * scale - wick.y;
  return {x: Math.abs(x) <= 124 * scale ? x : 0,
    y: Math.abs(y) <= 64 * scale ? y : 0};
}

export function flameAlignment(wick, target, scale) {
  const height = (wick.y - target.y) / scale;
  return {horizontal: Math.abs(wick.x - target.x) <= 78 * scale, vertical: height >= 48 && height <= 172};
}

// Use the same flame position for guidance, preheating and gas collection.
export function flameBelow(wick, target, scale) {
  const {horizontal, vertical} = flameAlignment(wick, target, scale);
  return horizontal && vertical;
}
