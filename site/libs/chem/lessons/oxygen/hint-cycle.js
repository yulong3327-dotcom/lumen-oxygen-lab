const idleDelay = 5000;
const demonstration = {tap: 1650, drag: 2300, shake: 1450};
export const hintFadeMs = 400;
const renderAllowance = 120;

export function hintMotionMs(kind) {
  return demonstration[kind] ?? 0;
}

export function createHintCycle() {
  let target;
  let next = Infinity;
  let end = -Infinity;
  let requested = false;
  return {
    reset(now) {
      next = now + idleDelay;
      end = -Infinity;
      requested = false;
    },
    request(now) {
      next = now;
      end = -Infinity;
      requested = true;
    },
    visible(cue, now) {
      const motion = hintMotionMs(cue?.kind);
      const key = motion ? cue.id : undefined;
      if (target !== key) {
        target = key;
        end = -Infinity;
        if (!requested) next = now + idleDelay;
      }
      if (!motion) return false;
      if (now < end) return true;
      if (Number.isFinite(end)) {
        end = -Infinity;
        next = now + idleDelay;
        return false;
      }
      if (now < next) return false;
      end = now + motion + hintFadeMs + renderAllowance;
      requested = false;
      return true;
    },
  };
}
