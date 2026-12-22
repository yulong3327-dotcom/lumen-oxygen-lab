export {drawTestTubeRim as drawTestTubeStopper} from "./bench-test-tube-rim.js?v=3";

const projectedGlassSheets = new WeakMap();

function projectSeatedGlassSheet(bottle, sheet, view) {
  let state = projectedGlassSheets.get(bottle);
  if (state && (state.sheet !== sheet || !view)) {
    if (!state.art.destroyed) state.art.alpha = state.alpha;
    if (!state.plate.destroyed) state.plate.destroy();
    projectedGlassSheets.delete(bottle);
    state = undefined;
  }
  const art = sheet?.bg0?.children.find(child => child.texture?.frame.width === 326);
  if (!art || !view) return;
  if (!state) {
    const plate = new PIXI.Sprite(art.texture);
    plate.name = "lumen-seated-glass-sheet";
    plate.allowGetBounds = false;
    plate.interactive = false;
    plate.anchor.copy(art.anchor);
    sheet.bg0.addChild(plate);
    state = {sheet, art, plate, alpha: art.alpha};
    projectedGlassSheets.set(bottle, state);
  }
  const inverted = view.mouth.side < 0;
  const depth = Math.max(.10, Math.abs(view.facing));
  // The panel's wide, thick edge stays nearest the viewer. Only the painted
  // surface changes so the seal, attachment and touch target stay seated.
  const {plate} = state;
  const scale = (inverted ? -1 : 1) * depth * art.scale.y;
  if (plate.texture !== art.texture) plate.texture = art.texture;
  plate.scale.set(art.scale.x, scale);
  plate.rotation = art.rotation;
  plate.position.set(art.x, art.y + (.5 - art.anchor.y) * (art.scale.y - scale) * art.texture.height);
  plate.alpha = state.alpha;
  art.alpha = 0;
}

export function drawBottleAttachments(bottle, view) {
  if (!view) {
    if (projectedGlassSheets.has(bottle)) projectSeatedGlassSheet(bottle);
    return;
  }
  const {rear, body, front} = view;
  const nodes = bottle.children.slice();

  // Place fitted glass tubes inside the bottle wall, with the far rim behind
  // them. The native attachment and positions still follow the bottle.
  for (const attached of nodes) {
    if (!attached.isGlassCatheter || attached.currentContainer !== bottle) continue;
    const index = bottle.getChildIndex(attached);
    const rearIndex = bottle.getChildIndex(rear);
    const bodyIndex = bottle.getChildIndex(body);
    if (index < rearIndex) bottle.setChildIndex(attached, rearIndex);
    else if (index > bodyIndex) bottle.setChildIndex(attached, bodyIndex);
  }

  // The near rim can cover a tube or water.
  const liquid = bottle.liquidGraContainer;
  const frontIndex = bottle.getChildIndex(front);
  if (liquid?.parent === bottle && bottle.getChildIndex(liquid) > frontIndex) {
    bottle.setChildIndex(front, bottle.getChildIndex(liquid));
  }
  const sheet = bottle.isCoverGS && nodes.find(child => child.name === "GlassSheet" && child.currentHitObj === bottle);
  projectSeatedGlassSheet(bottle, sheet, view);
  if (sheet) {
    const sheetIndex = bottle.getChildIndex(sheet);
    const rimIndex = bottle.getChildIndex(front);
    // From below, the glass rim crosses in front of the plate's seated edge.
    if ((view.mouth.side > 0 && sheetIndex < rimIndex)
        || (view.mouth.side < 0 && sheetIndex > rimIndex)) {
      bottle.setChildIndex(sheet, rimIndex);
    }
  }
}
