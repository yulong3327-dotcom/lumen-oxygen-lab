import {hintFadeMs, hintMotionMs} from "./hint-cycle.js?v=2";

const layer = document.querySelector("#lumen-guide-layer");
const cursor = layer.querySelector(".lumen-guide-cursor");
const highlight = layer.querySelector(".lumen-guide-highlight");
const arrow = layer.querySelector(".lumen-guide-arrow");
const targetRing = layer.querySelector(".lumen-guide-target");
const railTrack = layer.querySelector(".lumen-guide-rail-track");
const railLeft = layer.querySelector(".lumen-guide-rail-left");
const railRight = layer.querySelector(".lumen-guide-rail-right");
const receiver = document.createElement("div");
receiver.className = "lumen-guide-receiver";
receiver.hidden = true;
layer.append(receiver);
const note = document.querySelector("#lumen-guide-note");
const noteText = note.querySelector("p");
const announcement = document.querySelector("#lumen-guide-announcement");
let lastCue = null;

function position(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
}

function updateGeometry(from, to) {
  const dx = to ? to.x - from.x : 0;
  const dy = to ? to.y - from.y : 0;
  const distance = Math.hypot(dx, dy);
  layer.style.setProperty("--guide-x", `${from.x}px`);
  layer.style.setProperty("--guide-y", `${from.y}px`);
  layer.style.setProperty("--guide-to-x", `${to?.x ?? from.x}px`);
  layer.style.setProperty("--guide-to-y", `${to?.y ?? from.y}px`);
  layer.style.setProperty("--guide-dx", `${dx}px`);
  layer.style.setProperty("--guide-dy", `${dy}px`);
  layer.style.setProperty("--guide-length", `${Math.max(0, distance - 28)}px`);
  layer.style.setProperty("--guide-swing-width", `${distance * 2}px`);
  layer.style.setProperty("--guide-rail-left-x", `${from.x - Math.abs(dx)}px`);
  layer.style.setProperty("--guide-rail-right-x", `${from.x + Math.abs(dx)}px`);
  layer.style.setProperty("--guide-angle", `${Math.atan2(dy, dx)}rad`);
  targetRing.hidden = !to;
  arrow.hidden = distance <= 32;
}

export function render(cue, timed = false) {
  if (!cue && !lastCue) return;
  const kind = cue?.kind;
  const text = cue?.text || "";
  const key = cue?.id ?? cue?.key;
  const from = kind === "tap" || kind === "drag" || kind === "shake" ? position(cue.from) : null;
  const to = from && (kind === "drag" || kind === "shake") ? position(cue.to) : null;
  const animation = to ? kind : "tap";
  const stepChanged = cue && (!lastCue || key !== lastCue.key || kind !== lastCue.kind);
  const showingCursor = from && layer.hidden;
  const timedHint = Boolean(timed && from);
  if (timedHint && (showingCursor || stepChanged)) {
    for (const element of [layer, note]) {
      element.style.setProperty("--guide-motion-time", `${hintMotionMs(animation)}ms`);
      element.style.setProperty("--guide-fade-time", `${hintFadeMs}ms`);
    }
  }

  if (text !== (lastCue?.text || "")) {
    noteText.textContent = text;
    if (key !== "collecting" || lastCue?.key !== key) announcement.textContent = text;
    note.hidden = !text;
  }

  if (from && (from.x !== lastCue?.fromX || from.y !== lastCue?.fromY ||
      to?.x !== lastCue?.toX || to?.y !== lastCue?.toY)) {
    updateGeometry(from, to);
  }
  const rail = cue?.rail;
  railTrack.hidden = !rail;
  railLeft.hidden = !rail;
  railRight.hidden = !rail;
  if (rail) {
    layer.style.setProperty("--guide-rail-left-x", `${rail.x - rail.reach}px`);
    layer.style.setProperty("--guide-rail-right-x", `${rail.x + rail.reach}px`);
    layer.style.setProperty("--guide-rail-y", `${rail.y}px`);
    layer.style.setProperty("--guide-rail-width", `${rail.reach * 2}px`);
  }
  railLeft.classList.toggle("is-reached", Boolean(cue?.leftReached));
  railRight.classList.toggle("is-reached", Boolean(cue?.rightReached));
  const destination = to && position(cue.destination);
  // The finger follows the grip. The dot separately marks where the equipment itself lands.
  const showReceiver = destination && Math.hypot(to.x - destination.x, to.y - destination.y) > 20;
  receiver.hidden = !showReceiver;
  if (showReceiver) {
    receiver.style.left = `${destination.x}px`;
    receiver.style.top = `${destination.y}px`;
  }
  const focus = from ? cue.focus : null;
  const focusBox = focus && `${focus.left}px ${focus.top}px ${focus.width}px ${focus.height}px`;
  if (focus) {
    if (focusBox !== lastCue?.focus) {
      Object.assign(highlight.style, {
        left: `${focus.left}px`, top: `${focus.top}px`,
        width: `${focus.width}px`, height: `${focus.height}px`,
      });
    }
    highlight.hidden = false;
  } else {
    highlight.hidden = true;
  }
  layer.classList.toggle("is-mirrored", !!cue?.mirrored);
  layer.classList.toggle("is-timed", timedHint);
  note.classList.toggle("is-timed", timedHint);
  layer.hidden = !from;
  if (layer.dataset.animation !== animation) layer.dataset.animation = animation;
  if (animation === "shake") arrow.hidden = Math.abs(to.x - from.x) < 14;
  if (from && (stepChanged || showingCursor)) {
    for (const effect of cursor.getAnimations({subtree: true})) effect.currentTime = 0;
  }

  lastCue = cue ? {
    key, kind, text, fromX: from?.x, fromY: from?.y, toX: to?.x, toY: to?.y,
    focus: focusBox,
  } : null;
}
