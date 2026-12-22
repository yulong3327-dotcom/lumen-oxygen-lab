const locked = new WeakSet();

export function lockGlassShape(item) {
  if (item.name !== "RotateGlassCatheter" || locked.has(item) ||
      !item.RGCRotateSpriteIcon || !item.extendSprite || !Number.isFinite(item.rotateAngle)) return;

  // Keep the shape restored with the apparatus, including its preformed bend.
  const angle = item.rotateAngle;
  const updateCurve = item.updateCurveGlass;
  item.updateCurveGlass = function () {
    return updateCurve.call(this, angle);
  };
  for (const control of [item.RGCRotateSpriteIcon, item.extendSprite]) {
    control.setEnabled(false);
    if (control.button) control.button.interactive = false;
  }
  locked.add(item);
}
