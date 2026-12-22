export const flameCoreRise = 96;

// The lesson checks the projected height of the flame core. The physical
// heating check additionally needs the flame to reach the reagent.
export function flameAtTubeHeight(wick, bottom, scale) {
  return Math.abs(wick.y - bottom.y - flameCoreRise * scale) <= 35 * scale;
}

export function flameBelow(wick, target, scale) {
  const height = (wick.y - target.y) / scale;
  return Math.abs(wick.x - target.x) <= 78 * scale && height >= 48 && height <= 172;
}
