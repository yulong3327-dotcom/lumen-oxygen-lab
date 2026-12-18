import assert from "node:assert/strict";
import test from "node:test";
import {trackPreheatSwing} from "./preheat-motion.js";

const target = {x: 300, y: 500};
const flameGap = 140;
const point = (x, scale = 1) => ({x, y: target.y + flameGap * scale});

test("requires a left-right swing under the tube midpoint", () => {
  const motions = new WeakMap();
  const burner = {};
  assert.equal(trackPreheatSwing(motions, burner, point(300), target, 1, 0, flameGap), false);
  assert.equal(trackPreheatSwing(motions, burner, point(270), target, 1, 1, flameGap), false);
  assert.equal(trackPreheatSwing(motions, burner, point(330), target, 1, 2, flameGap), true);
});

test("does not accept a single pass or motion outside the preheat zone", () => {
  const motions = new WeakMap();
  const burner = {};
  assert.equal(trackPreheatSwing(motions, burner, point(300), target, 1, 0, flameGap), false);
  assert.equal(trackPreheatSwing(motions, burner, point(360), target, 1, 1, flameGap), false);
  assert.equal(trackPreheatSwing(motions, burner, point(430), target, 1, 2, flameGap), false);
  assert.equal(trackPreheatSwing(motions, burner, {x: 300, y: 900}, target, 1, 3, flameGap), false);
  assert.equal(trackPreheatSwing(motions, burner, point(300), target, 1, 4, flameGap), false);
});

test("tracks each burner independently and scales its travel threshold", () => {
  const motions = new WeakMap();
  const first = {};
  const second = {};
  for (const x of [300, 320, 300, 280, 300]) {
    trackPreheatSwing(motions, first, point(x, .5), target, .5, x, flameGap);
  }
  assert.equal(motions.get(first).complete, true);
  assert.equal(trackPreheatSwing(motions, second, point(300, .5), target, .5, 10, flameGap), false);
});
