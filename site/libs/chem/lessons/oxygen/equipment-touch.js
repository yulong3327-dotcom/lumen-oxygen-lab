export function setupEquipmentTouch() {
  const trayTitle = document.querySelector("#lumen-equipment-title");
  const workArea = document.querySelector("#lumen-canvas-zone");
  if (!trayTitle || !workArea) return;

  const hint = document.createElement("span");
  hint.className = "lumen-equipment-touch-hint";
  hint.textContent = "轻点添加或拖到台面";
  trayTitle.querySelector("strong")?.after(hint);

  const cardSelector = ".ChemistryContainer___3dJ2g [data-testid='item_btn']";
  let gesture;

  function endGesture(event) {
    if (!gesture || !Array.from(event.changedTouches).some(touch => touch.identifier === gesture.id)) return;
    gesture.card.classList.remove("lumen-equipment-pressed");
    workArea.classList.remove("lumen-touch-drop-target");
    gesture = undefined;
  }

  // NB already handles the native touch gesture and creates the equipment.
  // Observe the gesture without changing its delivery to the equipment library.
  const listen = { capture: true, passive: true };
  document.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) return;
    const card = event.target.closest?.(cardSelector);
    if (!card) return;
    gesture = { id: event.changedTouches[0].identifier, card };
    card.classList.add("lumen-equipment-pressed");
  }, listen);

  document.addEventListener("touchmove", event => {
    if (!gesture) return;
    const touch = Array.from(event.changedTouches).find(point => point.identifier === gesture.id);
    if (!touch) return;
    const { clientX, clientY } = touch;
    const area = workArea.getBoundingClientRect();
    const overWorkArea = clientX >= area.left && clientX < area.right
      && clientY >= area.top && clientY < area.bottom;
    workArea.classList.toggle("lumen-touch-drop-target", overWorkArea);
  }, listen);

  document.addEventListener("touchend", endGesture, listen);
  document.addEventListener("touchcancel", endGesture, listen);
}
