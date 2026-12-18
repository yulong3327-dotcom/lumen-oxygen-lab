const rearRows = new WeakMap();
const rearWidth = .86;
const rearOffsetY = -30;
const rearSteel = 0xaab5c1;

function steelSprite(part) {
  const artwork = part?.children.find(child => child.texture?.valid);
  if (!artwork) return;
  const sprite = new PIXI.Sprite(artwork.texture);
  sprite.anchor.copy(artwork.anchor);
  sprite.position.copy(artwork.position);
  sprite.scale.copy(artwork.scale);
  sprite.tint = rearSteel;
  return sprite;
}

function copyPart(part) {
  const sprite = steelSprite(part);
  if (!sprite) return;
  const copy = new PIXI.Container();
  copy.name = part.name;
  copy.addChild(sprite);
  return copy;
}

function shadePin(pins, x, y, dx, dy) {
  for (const [width, color, shift] of [[13, 0x505b67, 0], [9, 0x98a5b1, -1], [3, 0xc2cad2, -3]]) {
    pins.lineStyle(width, color);
    pins.moveTo(x + dx + shift, y + dy);
    pins.lineTo(x + shift, y);
  }
}

function syncRearRow(lift, row) {
  const {projection, arms, upperGuide, lowerGuide, pins} = row;
  for (const [front, rear] of arms) {
    rear.position.copy(front.position);
    rear.rotation = front.rotation;
  }
  upperGuide.position.copy(lift.topDown.position);
  lowerGuide.position.set(lift.bottomDown.x, lift.axle3.y);

  // The two ends of the screw travel on transverse shafts between the rows.
  const xLeft = lift.axle4.x;
  const xRight = lift.axle3.x;
  const y = lift.rotateAxle.y;
  pins.clear();
  for (const x of [xLeft, xRight]) {
    shadePin(pins, x, y, projection.x + x * rearWidth - x, rearOffsetY);
  }
}

export function installBenchLiftDepth(lift) {
  if (lift.name !== 'ElevatorPlatform' || lift.destroyed || rearRows.has(lift) ||
      lift.bottomUp?.parent !== lift || lift.rotateAxle?.parent !== lift) return;
  const frontArms = [lift.axle3, lift.axle1, lift.axle2, lift.axle4];
  const arms = frontArms.map(part => [part, copyPart(part)]);
  const upperGuide = copyPart(lift.topDown);
  const lowerGuide = copyPart(lift.topDown);
  if (!upperGuide || !lowerGuide || arms.some(([, arm]) => !arm)) return;

  const rack = new PIXI.Container();
  rack.name = 'lumen-lift-rear-row';
  rack.allowGetBounds = false;
  rack.interactiveChildren = false;
  const projection = new PIXI.Container();
  projection.name = 'rear-perspective';
  // A centered view moves the rear pivots up and inward behind the near row.
  projection.scale.x = rearWidth;
  projection.position.set(lift.topUp.x * (1 - rearWidth), rearOffsetY);
  projection.addChild(...arms.map(([, arm]) => arm), lowerGuide, upperGuide);

  const pins = new PIXI.Graphics();
  pins.name = 'cross-shafts';
  rack.addChild(projection, pins);
  lift.addChildAt(rack, lift.getChildIndex(lift.rotateAxle));
  const row = {projection, arms, upperGuide, lowerGuide, pins};
  rearRows.set(lift, row);

  // Both the knob drag and the height control use this same native calculation.
  const updateFront = lift.checkAxles;
  lift.checkAxles = function (...args) {
    const result = updateFront.apply(this, args);
    syncRearRow(this, row);
    return result;
  };
  syncRearRow(lift, row);
}
