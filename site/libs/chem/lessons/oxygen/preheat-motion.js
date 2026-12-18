export function trackPreheatSwing(motions, burner, wick, target, scale, now, flameGap) {
  if (!wick || Math.abs(wick.x - target.x) > 88 * scale ||
      Math.abs(wick.y - target.y - flameGap * scale) > 56 * scale) {
    motions.delete(burner);
    return false;
  }
  let motion = motions.get(burner);
  if (!motion) {
    motion = {lastX: wick.x, minX: wick.x, maxX: wick.x, direction: 0, reversals: 0, complete: false};
    motions.set(burner, motion);
  }
  const delta = wick.x - motion.lastX;
  if (Math.abs(delta) >= 5 * scale) {
    const direction = Math.sign(delta);
    if (motion.direction && direction !== motion.direction) motion.reversals++;
    motion.direction = direction;
    motion.lastX = wick.x;
  }
  motion.minX = Math.min(motion.minX, wick.x);
  motion.maxX = Math.max(motion.maxX, wick.x);
  motion.complete ||= motion.maxX - motion.minX >= 32 * scale && motion.reversals >= 1;
  motion.lastAt = now;
  return motion.complete;
}
