import {updateBenchOverlap} from "./bench-depth-order.js?v=bench-art-4";
import {updateBenchWater} from "./bench-water.js?v=bottle-rotation-3";
import {projectBottleGraduations} from "./bench-graduation.js?v=bottle-rotation-3";
import {drawBottleAttachments, drawTestTubeStopper} from "./bench-attachments.js?v=bottle-rotation-3";
import {installBenchEquipmentScale, restoreBenchEquipmentScale} from "./bench-equipment-scale.js?v=funnel-fit-3";
import {pruneBenchFlames, updateBenchFlame} from "./bench-flame.js?v=flame-occlusion-4";
import {installBenchLiftDepth} from "./bench-lift-depth.js?v=1";
import {styleSolidReagentLabel} from "./bench-reagent-label.js?v=6";
import {updateBenchBubbles} from "./bench-bubbles.js?v=bench-effects-3";
import {getBenchBottlePerspective, updateBenchBottlePerspective} from "./bench-bottle-perspective.js?v=bottle-perspective-rotation-3";
import {updateBenchCapDepth} from "./bench-cap-depth.js?v=1";
import {updateBenchBasinDepth} from "./bench-basin-depth.js?v=basin-glass-10";

const roundContainer = /^(?:(?:Gas(?:Collecting)?Bottle(?:OfDivide)?|(?:Wide|Wild|Narrow)MouthedBottle|DryingBottle|DirtCup|PlasticWashBottle|(?:Small|Big|Huge|PlasticHuge)?Beaker|ConicalFlask\d+ml(?:WithSideNeck)?|(?:AcidBrown|AcidGlass|Basic)DroppingBottle|NaClOBottle|ToiletCleaner)|Base(?:GasMedicine|(?:Liquid|Solid)\w*BottleMedicine))$/;

// Render lighting behind the NB canvas in the same screen space as the workbench.
function addBenchLighting(main, stage) {
  installBenchEquipmentScale(main);

  const layer = document.createElement("div");
  layer.className = "lumen-bench-lighting";
  layer.setAttribute("aria-hidden", "true");
  stage.append(layer);
  const shadows = [];
  const free = document.querySelector('[data-mode="free"]');
  let lastFrame = -Infinity;

  function renderFrame(now) {
    if (!stage.isConnected) return;
    requestAnimationFrame(renderFrame);
    if (now - lastFrame < 32) return;
    lastFrame = now;
    const desktop = layer.getBoundingClientRect();
    const renderer = main.canvas.getBoundingClientRect();
    const scaleX = renderer.width / main.W;
    const scaleY = renderer.height / main.H;
    const front = desktop.height;
    const equipmentLayer = main.viewStack.eqLayer;
    if (!main.isRestoring && main.renderer?.gl) {
      for (const item of main.viewStack.eqChildren) updateBenchBottlePerspective(item);
      updateBenchWater(main.viewStack.eqChildren);
      for (const item of main.viewStack.eqChildren) {
        drawBottleAttachments(item, getBenchBottlePerspective(item));
        updateBenchCapDepth(item);
      }
      updateBenchBasinDepth(main);
    }
    updateBenchBubbles(main, now);
    const bounds = new Map();
    const measure = item => {
      if (!bounds.has(item)) bounds.set(item, item.getBounds(true));
      return bounds.get(item);
    };
    let count = 0;

    if (!main.isRestoring && scaleY && free?.getAttribute("aria-pressed") === "true") {
      updateBenchOverlap(equipmentLayer, measure, 2 / scaleY);
    }

    const equipment = main.isRestoring ? [] : main.viewStack.eqChildren;
    pruneBenchFlames(equipment);
    for (const item of equipment) {
      restoreBenchEquipmentScale(item);
      styleSolidReagentLabel(item);
      installBenchLiftDepth(item);
      projectBottleGraduations(item, getBenchBottlePerspective(item));
      drawTestTubeStopper(item);
      updateBenchFlame(item, now);
      if (item.parent !== equipmentLayer || item.destroyed || !item.visible ||
          /Catheter|Clamp|RubberPlug/.test(item.name)) continue;
      const roundFoot = roundContainer.test(item.name);
      const footprint = item.name === 'IronSupport'
        ? (item.plateSideIsCenter ? item.bg?.plateCenter : item.bg?.plate)
        : item.name === 'ElevatorPlatform' ? item.bottomDown : roundFoot ? item.bg : null;
      const rect = footprint?.getBounds(true) ?? measure(item);
      const width = rect.width * scaleX;
      const height = rect.height * scaleY;
      const x = renderer.left - desktop.left + (rect.x + rect.width / 2) * scaleX;
      const emptyBelow = item.name === 'ElevatorPlatform' ? height * .20
        : item.name === 'Cotton' ? height * .46 : 0;
      const y = renderer.top - desktop.top + rect.y * scaleY + height - emptyBelow;
      if (!Number.isFinite(x + y + width + height) || width < 3 || height < 3 ||
          y < 0 || y > front || x < 0 || x > desktop.width) continue;

      const depth = y / front;
      const spread = Math.max(10, width * .96);
      const thickness = Math.max(6, Math.min(37, spread * (.12 + .07 * depth)));
      const shadow = shadows[count] ?? document.createElement("span");
      if (!shadows[count]) {
        shadows.push(shadow);
        layer.append(shadow);
      }
      shadow.hidden = false;
      const contactOffset = .40;
      shadow.style.transform = `translate(${Math.round(x - spread / 2 + 2)}px, ${Math.round(y - thickness * contactOffset)}px)`;
      shadow.style.width = `${Math.round(spread)}px`;
      shadow.style.height = `${Math.round(thickness)}px`;
      shadow.style.opacity = String(.47 + .32 * depth);
      count++;
    }

    for (let index = count; index < shadows.length; index++) shadows[index].hidden = true;
  }

  requestAnimationFrame(renderFrame);
}

function waitForCanvas() {
  const stage = document.getElementById("chem-canvas-div");
  const main = window.chemicalMain;
  if (!stage?.contains(main?.canvas) || !main?.viewStack) {
    requestAnimationFrame(waitForCanvas);
    return;
  }
  addBenchLighting(main, stage);
}

requestAnimationFrame(waitForCanvas);





