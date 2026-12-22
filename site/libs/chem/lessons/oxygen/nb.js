import {benchContact, findRestingPlacement, limitPlacement, needsTabletopSupport, placementLimits,
  placementBodies, placementOwner, tabletopSupportY, usesTabletop} from "./bench-placement.js?v=5";
import {lockGlassShape} from "./rigid-glass.js?v=1";
import {liftSnapOffset} from "./heating-geometry.js?v=guided-layout-50";

const lessonAssets = "/libs/chem/lessons/oxygen/";
const workbenchColor = 0xcbdcf0;
const liftSceneVersion = "?v=guided-layout-50";
const scenePaths = Object.freeze({
  prepared: `${lessonAssets}scene-leak.json${liftSceneVersion}`,
  equipment: `${lessonAssets}scene-equipment.json${liftSceneVersion}`,
  display: `${lessonAssets}scene-free.json?v=guided-layout-50`,
  leak: `${lessonAssets}scene-leak.json${liftSceneVersion}`,
  load: `${lessonAssets}scene-load.json${liftSceneVersion}`,
  secure: `${lessonAssets}scene-secure.json${liftSceneVersion}`,
  heat: `${lessonAssets}scene-heat.json${liftSceneVersion}`,
  collect: `${lessonAssets}scene-collect.json${liftSceneVersion}`,
  withdraw: `${lessonAssets}scene-stop.json${liftSceneVersion}`,
  stop: `${lessonAssets}scene-extinguish.json${liftSceneVersion}`,
});
const portraitWorkbench = matchMedia("(max-width: 900px) and (orientation: portrait)");
const portraitDisplayScene = `${lessonAssets}scene-free-mobile.json?v=guided-layout-50`;
// Default mass for one guided scoop of potassium permanganate.
const oxygenScoopGrams = 15;
const liftRange = {min: .05, max: 1.05};
// The glass foot sits forward of the center of the lift's top face.
const burnerSeatY = -70;
const burnersWithLiftSeat = new WeakSet();
const bottlesWithManualRotation = new WeakSet();
const classroomMatchboxes = new WeakSet();
const classroomMatches = new WeakMap();
const matchBurnTime = 12000;
const pendingReagentCaps = new WeakMap();
export const reagentCapPending = bottle => pendingReagentCaps.has(bottle);
export const tubeTilt = 95 * Math.PI / 180;
const benchZone = document.querySelector("#lumen-canvas-zone");
const tabletopEdge = benchZone?.querySelector(".lumen-tabletop-edge");
const isOxygen = new URLSearchParams(location.search).get("lesson") === "oxygen";
let nextLoad = 0;
let removeLiftControl;
let stopBenchBounds;
let constrainDrop;
const wallContacts = new WeakSet();
let generatedScene = false;
let showingPortraitDisplay = false;

export function runtime() {
  const main = window.chemicalMain;
  const commands = window.NBCommand;
  if (!main?.viewStack || !main.W || !main.H || !commands?.SAVE_DATA || !commands.RESTORE_DATA) return null;
  return { main, commands };
}

export function constrainGuidedDrop(item) {
  constrainDrop?.(item, {feedback: true});
}

export function touchedTabletopEdge(item) {
  return wallContacts.has(item);
}

export async function createExperiment({reactants, conditions = []}) {
  if (!Array.isArray(reactants) || reactants.length === 0 || !Array.isArray(conditions)) {
    throw new Error("引擎实验的反应物或反应条件无效");
  }
  const {main, commands} = await waitFor(runtime, "NB 化学引擎加载超时");
  if (!commands.CREATE_EXPERIMENT) throw new Error("当前 NB 化学引擎不支持生成反应实验");
  await waitFor(() => !main.isRestoring && main.medicineManager?.medData?.H2O,
    "NB 药品资料加载超时");
  stopBenchBounds?.();
  stopBenchBounds = undefined;
  generatedScene = true;
  showingPortraitDisplay = false;
  main.setScaleAndDragAble(false);
  main.setSingleTouchStageMove(false);
  main.execute(commands.CREATE_EXPERIMENT, {reactant: reactants, condition: conditions});
  const view = main.viewStack;
  let lastItems = [];
  let stableSince = performance.now();
  await waitFor(() => {
    const items = view.eqChildren;
    if (items.length !== lastItems.length || items.some((item, i) => item !== lastItems[i]) ||
        items.some(item => !item.isCreationComplete) || window.TweenMax?.isTweening(view)) {
      lastItems = [...items];
      stableSince = performance.now();
      return false;
    }
    return items.length > 0 && performance.now() - stableSince >= 300 && items.some(item => {
      const {width, height} = item.getBounds();
      return width > 0 && height > 0;
    });
  }, "NB 实验器材生成超时");
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  fit();
  const stopDragBounds = enforceBenchBounds(main, false);
  let resizeFrame;
  const refit = () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(fit);
  };
  const resize = new ResizeObserver(refit);
  resize.observe(benchZone);
  const rendererResize = new MutationObserver(refit);
  rendererResize.observe(main.canvas, {attributes: true, attributeFilter: ["width", "height"]});
  stopBenchBounds = () => {
    resize.disconnect();
    rendererResize.disconnect();
    cancelAnimationFrame(resizeFrame);
    stopDragBounds();
  };
}

async function waitFor(read, errorMessage) {
  const deadline = performance.now() + 45000;
  while (performance.now() < deadline) {
    const value = read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  throw new Error(errorMessage);
}

export async function loadScene(scene = "prepared", checkpoint, sceneUrl) {
  const load = ++nextLoad;
  const usePortraitDisplay = !sceneUrl && scene === "display" && portraitWorkbench.matches;
  const defaultSource = Object.hasOwn(scenePaths, scene) ? scenePaths[scene] : null;
  const source = sceneUrl ?? (usePortraitDisplay ? portraitDisplayScene : defaultSource);
  if (scene !== "blank" && !source) throw new Error("找不到此 NB 场景");

  const sceneData = checkpoint ? Promise.resolve(checkpoint.data) : scene === "blank"
    ? Promise.resolve({
        moduleId: 9,
        viewStack: { x: 0, y: 0, scaleX: 1, scaleY: 1 },
        children: [],
      })
    : fetch(source).then(async response => {
        if (!response.ok) throw new Error("无法读取 NB 场景文件");
        const data = await response.json();
        return data.chemData || data;
      });
  const [engine, data] = await Promise.all([
    waitFor(runtime, "NB 实验台加载超时"),
    sceneData,
  ]);
  if (load !== nextLoad) throw new Error("NB 实验台已重新载入");
  if (!Array.isArray(data.children)) throw new Error("NB 场景内容不完整");

  const { main, commands } = engine;
  removeLiftControl?.();
  removeLiftControl = undefined;
  stopBenchBounds?.();
  generatedScene = false;
  main.setScaleAndDragAble(false);
  main.setSingleTouchStageMove(false);
  if (main.canvasProp) main.canvasProp.showVersion = false;
  if (main.versionTxt) main.versionTxt.visible = false;
  const hasReagentBottle = data.children.some(item => item.name === "id_92");
  const hasSpoon = data.children.some(item => item.name === "LabSpoon");
  const savedHose = (checkpoint || (scene === "prepared" && !sceneUrl)) &&
    data.children.find(item => item.name === "RubberCatheter");
  await waitFor(() => !main.isRestoring &&
    (!hasReagentBottle || main.medicineManager?.getMedicineData?.("KMnO4")), "NB 器材初始化超时");

  async function restore() {
    if (load !== nextLoad) throw new Error("NB 实验台已重新载入");
    main.execute(commands.RESTORE_DATA, {...data, chemBackGroundColor: workbenchColor});
    await waitFor(() => !main.isRestoring, "NB 器材恢复超时");
    if (load !== nextLoad) throw new Error("NB 实验台已重新载入");
    const equipment = main.viewStack.eqChildren;
    const bottleLoaded = !hasReagentBottle || equipment.some(item =>
      (item.name === "BaseSolidBrownMedicine" || item.name === "id_92") &&
      item.medicineData?.solidAry?.KMnO4?.getMol?.() > 0);
    const spoonLoaded = !hasSpoon || equipment.some(item =>
      item.name === "LabSpoon" && item.setJSONCompleted && item.dragArea?.interactive);
    if (!bottleLoaded || !spoonLoaded) return false;
    if (savedHose?.leftEquipment && savedHose.rightEquipment) {
      // NB restores hose ends asynchronously, after the equipment itself can appear.
      const deadline = performance.now() + 11000;
      while (load === nextLoad && performance.now() < deadline) {
        const hose = main.viewStack.eqChildren.find(item => item.name === "RubberCatheter");
        if (hose?.leftHead?.equipment?.getUUID() === savedHose.leftEquipment &&
            hose?.rightHead?.equipment?.getUUID() === savedHose.rightEquipment) return true;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      return false;
    }
    return true;
  }

  // NB can finish its first restore before the reagent bottle is available.
  if (!(await restore()) && !(await restore())) throw new Error("NB 药品或制氧装置恢复失败");

  const objects = main.viewStack.eqChildren;
  const stand = objects.find(item => item.name === "IronSupport");
  if (stand?.parent === main.viewStack.eqLayer) {
    // The stand remains behind loose tools and the lift, even after being moved.
    stand.parent.setChildIndex(stand, 0);
    stand.bringToFront = false;
    if (stand.__$conf) stand.__$conf.bringToFront = false;

    if (!checkpoint && ["prepared", "equipment", "leak", "load", "secure"].includes(scene)) {
      const paper = objects.find(item => item.name === "PaperChannel");
      if (paper?.parent === stand.parent) {
        const layer = stand.parent;
        const standBounds = stand.getBounds();
        const standRight = layer.toLocal(new window.PIXI.Point(standBounds.right, standBounds.top)).x;
        const paperBounds = paper.getLocalBounds();
        paper.x = Math.max(paper.x, standRight + 28 - paperBounds.x);
      }
    }
  }
  const spoon = objects.find(item => item.name === "LabSpoon");
  if (spoon) calibrateScoop(spoon);
  const platform = objects.find(item => item.name === "ElevatorPlatform");
  if (platform) {
    // Start low enough for the learner to adjust the height before ignition.
    const percent = checkpoint?.lift ?? (scene === "display" ? .67
      : ["withdraw", "stop"].includes(scene) ? .431
      : scene === "heat" ? .83 : scene === "collect" ? .33 : .83);
    platform.setPercent(percent);
    platform.movePointingButton.setPercent(percent);
    platform.movePointingButton.setBtnPosition();
    removeLiftControl = setupLiftControl(main, platform);
    if (!checkpoint) {
      const burner = objects.find(item => item.name === "AlcoholBurner");
      if (burner) seatBurnerOnLift(burner, platform);
    }
  }
  if (checkpoint?.paper?.amount) {
    const paper = objects.find(item => item.name === "PaperChannel");
    if (paper) {
      paper.setData(checkpoint.paper.solids);
      paper.medicineAmount = checkpoint.paper.amount;
    }
  }
  if (isOxygen && checkpoint && spoon?.medicineAmount > 0) {
    const reagent = objects.find(item => item.medConfData?.chemical === "KMnO4");
    if (reagent?.isOpen) pendingReagentCaps.set(reagent, spoon);
  }
  showingPortraitDisplay = usePortraitDisplay;
  if (data.children.length && !checkpoint) fit();
  if (checkpoint?.data.viewStack) {
    const {x, y, scaleX, scaleY} = checkpoint.data.viewStack;
    main.viewStack.position.set(x, y);
    main.viewStack.scale.set(scaleX, scaleY);
    main.viewStack.setTagetPosAndScale({targetPos: {x, y}, targetScale: {x: scaleX, y: scaleY}});
  }
  // The equipment bounds reflect the camera after PIXI has rendered the new transform.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (load !== nextLoad) throw new Error("NB 实验台已重新载入");
  const stopBounds = enforceBenchBounds(main, true, !checkpoint);
  const stopPaperSnap = !sceneUrl && scene !== "blank" ? setupPaperSnap(main) : null;
  stopBenchBounds = () => {
    stopPaperSnap?.();
    stopBounds();
  };
  return snapshot();
}

function setupPaperSnap(main) {
  const view = main.viewStack;
  const paper = view.eqChildren.find(item => item.name === "PaperChannel");
  if (!paper) return;
  let loadingTube;
  let insertion;
  // Keep the grip stable when the powder disappears and the paper becomes a tube child.
  const previousArea = paper.hitArea;
  const bounds = paper.localBounds;
  paper.hitArea = new window.PIXI.Rectangle(bounds.x, bounds.y - 10, bounds.width, bounds.height + 20);

  function snap() {
    if (main.isRestoring || !paper.isDragging || paper.parent !== view.eqLayer ||
        paper.lumenLoading || paper.ifPlugIn || paper.hitTube || paper.moveOuted || paper.isEmpty()) return;
    // Measure from the mouth to the loaded end, including the visible powder.
    // Use the paper's own axes so a rotated tube or a resized view still works.
    const canvasWidth = main.canvas.getBoundingClientRect().width;
    const scale = Math.hypot(paper.worldTransform.a, paper.worldTransform.b) * canvasWidth / main.W;
    if (!(scale > 0)) return;
    const radius = Math.min(60, Math.max(26, 135 * scale)) / scale;
    let nearest;
    let distance = radius;
    for (const tube of view.eqChildren) {
      if ((tube.name !== "BigTestTube" && tube.name !== "SmallTestTube") ||
          !tube.parent || !tube.isOpen || tube.noInteract || tube.ifExistPaper ||
          tube.addCotton || tube.isDragging || Math.abs(tube.rotation - Math.PI / 2) > .05) continue;
      const mouth = paper.toLocal(tube.getPutMedicinePoint());
      const x = Math.max(0, Math.min(mouth.x, paper.medicine.x));
      const gap = Math.hypot(mouth.x - x, mouth.y);
      if (gap <= distance) {
        distance = gap;
        nearest = tube;
      }
    }
    // Keep the loading animation in this lesson adaptation.
    if (nearest) {
      paper.lumenLoading = true;
      loadingTube = nearest;
      window.NBDrag.removeDrag(paper);
      window.NBDrag.removeDrag(nearest);
      // The learner has laid the tube flat before inserting the loaded paper.
      {
        nearest.updateTransform();
        const bounds = nearest.localBounds;
        const bottomY = bounds.y + bounds.height * .91;
        const mouth = paper.parent.toLocal(nearest.getPutMedicinePoint());
        const bottom = paper.parent.toLocal(nearest.toGlobal({x: 0, y: bottomY}));
        paper.hitTube = nearest;
        paper.ifPlugIn = true;
        nearest.ifExistPaper = true;
        paper.on("outTopBounds", paper.moveOutTube);
        paper.on(window.NBDrag.event.STOP_DRAG, paper.dragEnd);
        insertion = new window.TimelineMax()
          .to(paper, .5, {x: mouth.x, y: mouth.y, rotation: 0})
          .to(paper, .8, {x: bottom.x, y: bottom.y, onComplete() {
            nearest.addChildAt(paper, 0);
            paper.position.set(0, bottomY);
            paper.rotation = -Math.PI / 2;
            paper.obj = {hitObj: nearest, dragObj: paper};
            paper.listenDrop = true;
            window.TweenMax.to(nearest, 1.1, {rotation: 0, onComplete() {
              paper.lumenLoading = false;
              window.NBDrag.addDrag(paper);
              window.NBDrag.addDrag(nearest);
              paper.execute(window.NBCommand.CALCULATE_DRAG_RECT, {
                hitObj: nearest, target: paper, bounds: "local", type: 0,
              });
            }});
          }});
      }
    }
  }
  paper.on("dragMove", snap);
  return () => {
    paper.off("dragMove", snap);
    insertion?.kill();
    if (loadingTube) window.TweenMax.killTweensOf(loadingTube);
    if (paper.lumenLoading) window.TweenMax.killTweensOf(paper);
    paper.lumenLoading = false;
    paper.hitArea = previousArea;
  };
}

function enforceBenchBounds(main, constrainAtRest = true, tidyLooseTools = false) {
  const tracked = new Map();
  const trackedHoses = new Map();
  const layer = main.viewStack.eqLayer;
  const events = window.NBDrag?.event;
  const start = events?.START_DRAG ?? "startDrag";
  const move = events?.DRAG_MOVE ?? "dragMove";
  const stop = events?.STOP_DRAG ?? "stopDrag";
  const usePlacement = isOxygen && Boolean(tabletopEdge);
  let active = true;
  let initialized = false;
  let hintTimer;

  function hint(kind, text) {
    benchZone.dataset.placement = kind;
    benchZone.dataset.placementNote = text;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => {
      delete benchZone.dataset.placement;
      delete benchZone.dataset.placementNote;
    }, 1600);
  }

  function idle(item) {
    return !item.isTouchDown && !item.isDragging && !item.isMoving && !item.plugAnimation &&
      !window.TweenMax?.isTweening(item);
  }

  function constrain(item, {separate = false, feedback = false, moving = false, hoseEnd = false, home} = {}) {
    if (!item.parent || /^RubberCatheter/.test(item.name)) return;
    if (usePlacement ? !hoseEnd && item.parent !== layer : item.getEqLayer && item.parent !== item.getEqLayer()) return;
    const area = benchZone.getBoundingClientRect();
    const canvas = main.canvas.getBoundingClientRect();
    if (!area.width || !area.height || !canvas.width || !canvas.height) return;
    const scaleX = main.W / canvas.width;
    const scaleY = main.H / canvas.height;
    const surface = {
      left: (area.left + 6 - canvas.left) * scaleX,
      right: (area.right - 6 - canvas.left) * scaleX,
      top: (area.top + 6 - canvas.top) * scaleY,
      bottom: (area.bottom - 6 - canvas.top) * scaleY,
    };
    const body = item.getBounds();
    const onTable = usePlacement && usesTabletop(item, layer);
    const contact = onTable ? benchContact(item, body) : body;
    const needsSupport = usePlacement && (hoseEnd || needsTabletopSupport(item, layer));
    const tabletop = needsSupport ? (tabletopEdge.getBoundingClientRect().top + 3 - canvas.top) * scaleY : surface.top;
    const supportY = needsSupport ? tabletopSupportY(item, body) : undefined;
    const limits = placementLimits(body, contact, surface, tabletop, supportY);
    let shift = limitPlacement(limits);
    if (moving && usePlacement) {
      if (Math.abs(shift.x) > .1 || Math.abs(shift.y) > .1) wallContacts.add(item);
      else wallContacts.delete(item);
    }
    const origin = item.toGlobal({x: 0, y: 0});
    if (separate && onTable && body.width && body.height) {
      const group = [];
      const blockers = [];
      for (const other of main.viewStack.eqChildren) {
        const owner = placementOwner(other, layer);
        if (!owner || (owner !== item && (!idle(owner) || !idle(other)))) continue;
        (owner === item ? group : blockers).push(...placementBodies(other));
      }
      const last = home && layer.toGlobal(home);
      const clear = findRestingPlacement(group.length ? group : [contact], blockers, limits, 3 * scaleY,
        last && {x: last.x - origin.x, y: last.y - origin.y});
      if (clear) {
        if (feedback && Math.hypot(clear.x - shift.x, clear.y - shift.y) > 2 * scaleY) {
          hint("overlap", "已将器材放到旁边的空位");
        }
        shift = clear;
      } else if (last) {
        shift = limitPlacement(limits, last.x - origin.x, last.y - origin.y);
        if (feedback) hint("overlap", "这里没有空位，器材已放回原处");
      }
    }
    if (Math.abs(shift.x) < .1 && Math.abs(shift.y) < .1) return;
    item.position.copy(item.parent.toLocal({x: origin.x + shift.x, y: origin.y + shift.y}));
    if (item.isDragging) item.checkCollision?.();
  }

  function settle(item, entry, separate, home, feedback) {
    cancelAnimationFrame(entry.frame);
    const deadline = performance.now() + 850;
    function check() {
      if (!active || main.isRestoring || !item.parent || item.destroyed) return;
      if (!idle(item)) {
        if (performance.now() < deadline) entry.frame = requestAnimationFrame(check);
        return;
      }
      if (isOxygen && home && item.name === "ElevatorPlatform") {
        const shift = snapLiftOffset(main, item);
        if (shift?.x) {
          const origin = item.toGlobal({x: 0, y: 0});
          item.position.copy(item.parent.toLocal({x: origin.x + shift.x, y: origin.y}));
        }
      }
      constrain(item, {separate, home, feedback});
    }
    entry.frame = requestAnimationFrame(check);
  }

  function trackHose(item) {
    const ends = [item.leftHead, item.rightHead];
    const rope = item.ropeRubber;
    if (!rope || ends.some(end => !end) || trackedHoses.has(item)) return;
    const listeners = [];
    const listen = (part, event, run) => {
      part.on(event, run);
      listeners.push(() => part.off(event, run));
    };
    const keepInside = end => end.equipment ? constrain(end.equipment, {moving: true}) :
      constrain(end, {moving: true, hoseEnd: true});
    for (const end of ends) listen(end, move, () => keepInside(end));
    listen(rope, move, () => ends.forEach(keepInside));
    trackedHoses.set(item, () => listeners.forEach(dispose => dispose()));
  }

  function scan() {
    if (main.isRestoring) return;
    for (const item of main.viewStack.eqChildren) {
      if (isOxygen) lockGlassShape(item);
      if (usePlacement && /^RubberCatheter/.test(item.name)) trackHose(item);
      if (isOxygen && pendingReagentCaps.has(item)) closeReagentAfterScoop(item);
      installBurnerLiftSeat(item);
      if (isOxygen && item.name === "Match") installMatchbox(item);
      if (isOxygen && item.name === "MatchStick") clearSpentMatch(main, item);
      if (isOxygen && item.name === "GasCollectingBottle" && !bottlesWithManualRotation.has(item)) {
        // NB restores loose equipment to zero on drop if it remembers a prior
        // attachment angle. Keep a sealed bottle at the angle the student held it.
        item.on("stopDragNoPerfectObj", () => {
          if (item.isCoverGS && item.parent === item.getEqLayer()) item.lastRotation = undefined;
        });
        bottlesWithManualRotation.add(item);
      }
      for (const object of [item, item.head]) {
        if (!object?.on || !object.parent || tracked.has(object)) continue;
        const entry = {home: null, frame: 0};
        entry.begin = () => {
          cancelAnimationFrame(entry.frame);
          wallContacts.delete(object);
          entry.home = layer.toLocal(object.toGlobal({x: 0, y: 0}));
        };
        entry.move = () => constrain(object, {moving: true});
        entry.stop = () => {
          // Wait for NB to finish attaching or transferring. Loose equipment then
          // follows the same placement rules in guided and free operation.
          if (usePlacement) settle(object, entry, true, entry.home, true);
          else constrain(object);
          entry.home = null;
        };
        object.on(start, entry.begin).on(move, entry.move).on(stop, entry.stop);
        tracked.set(object, entry);
        if (usePlacement && initialized && object === item && idle(object)) settle(object, entry, true);
      }
    }
    for (const [hose, dispose] of trackedHoses) {
      if (!hose.parent || hose.destroyed) {
        dispose();
        trackedHoses.delete(hose);
      }
    }
    for (const [object, entry] of tracked) {
      if (!object.parent || object.destroyed) {
        cancelAnimationFrame(entry.frame);
        tracked.delete(object);
      } else if (constrainAtRest && object.parent === layer && idle(object)) {
        constrain(object);
      }
    }
    initialized = true;
  }
  if (usePlacement) constrainDrop = constrain;
  scan();
  if (usePlacement && tidyLooseTools) {
    for (const item of main.viewStack.eqChildren) {
      if (["HotTowel", "LabSpoon", "PaperChannel", "Match", "GlassSheet"].includes(item.name) &&
          usesTabletop(item, layer) && idle(item)) {
        constrain(item, {separate: true});
      }
    }
  }
  const timer = setInterval(scan, 100);
  return () => {
    active = false;
    if (constrainDrop === constrain) constrainDrop = undefined;
    clearInterval(timer);
    clearTimeout(hintTimer);
    delete benchZone.dataset.placement;
    delete benchZone.dataset.placementNote;
    for (const dispose of trackedHoses.values()) dispose();
    for (const [item, entry] of tracked) {
      cancelAnimationFrame(entry.frame);
      item.off(start, entry.begin).off(move, entry.move).off(stop, entry.stop);
    }
  };
}

export function fit() {
  const main = runtime()?.main;
  const area = document.querySelector("#lumen-canvas-zone")?.getBoundingClientRect();
  const canvas = document.querySelector("canvas")?.getBoundingClientRect();
  const view = main?.viewStack;
  if (!view?.eqChildren.length || !area?.width || !area.height || !canvas?.width || !canvas.height) return;

  const viewScale = view.scale.x;
  const bounds = view.eqChildren.reduce((box, item) => {
    const rect = item.getBounds();
    if (rect.width <= 0 && rect.height <= 0) return box;
    return {
      left: Math.min(box.left, (rect.x - view.x) / viewScale),
      top: Math.min(box.top, (rect.y - view.y) / viewScale),
      right: Math.max(box.right, (rect.x + rect.width - view.x) / viewScale),
      bottom: Math.max(box.bottom, (rect.y + rect.height - view.y) / viewScale),
    };
  }, { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
  if (!Number.isFinite(bounds.left)) return;

  const pixelsX = main.W / canvas.width;
  const pixelsY = main.H / canvas.height;
  const guideInset = generatedScene && area.height < 260 &&
    document.querySelector('[data-mode="guided"][aria-pressed="true"]') ? 66 : 0;
  // The upper part of the portrait background is the wall behind the bench.
  const tabletopInset = showingPortraitDisplay && portraitWorkbench.matches ? area.height * .20 : 0;
  const topInset = guideInset + tabletopInset;
  const availableHeight = Math.max(1, area.height - topInset);
  const margin = Math.min(36, area.width * 0.075, availableHeight * 0.075);
  const width = (area.width - 2 * margin) * pixelsX;
  const height = (availableHeight - 2 * margin) * pixelsY;
  const sceneWidth = Math.max(1, bounds.right - bounds.left);
  const sceneHeight = Math.max(1, bounds.bottom - bounds.top);
  const scale = Math.min(1, width / sceneWidth, height / sceneHeight);
  const x = (area.left - canvas.left + area.width / 2) * pixelsX - (bounds.left + bounds.right) / 2 * scale;
  const y = (area.top - canvas.top + topInset + availableHeight / 2) * pixelsY - (bounds.top + bounds.bottom) / 2 * scale;
  view.position.set(x, y);
  view.scale.set(scale);
  view.setTagetPosAndScale({ targetPos: { x, y }, targetScale: { x: scale, y: scale } });
}

export function snapshot() {
  const engine = runtime();
  if (!engine || engine.main.isRestoring) return null;
  const payload = engine.main.execute(engine.commands.SAVE_DATA, { noImgData: true });
  const data = typeof payload === "string" ? JSON.parse(payload) : payload;
  const burners = new Map(engine.main.viewStack.eqChildren
    .filter(item => item.name === "AlcoholBurner").map(item => [item.getUUID(), item.isBurning]));
  function recordFlames(items) {
    for (const item of items ?? []) {
      if (item.name === "AlcoholBurner" && burners.has(item.uuid)) {
        // The extinguished flame's particles can outlast the actual flame.
        item.lightOn = burners.get(item.uuid);
      }
      recordFlames(item.children);
    }
  }
  recordFlames(data?.children);
  return data;
}

export function checkpoint() {
  const data = snapshot();
  if (!data) return null;
  const objects = runtime().main.viewStack.eqChildren;
  const paper = objects.find(item => item.name === "PaperChannel");
  const platform = objects.find(item => item.name === "ElevatorPlatform");
  return {data, lift: platform ? liftRange.max - platform.axle3.rotation : undefined,
    paper: paper?.medicineAmount ? {amount: paper.medicineAmount,
      solids: paper.getData().map(solid => solid.deepClone())} : null};
}

const lastReagentCenter = new WeakMap();

export function heatingPoints(tube) {
  // The engine stores each crystal in tube-local coordinates as it settles.
  const grains = tube.medicineNBGraphicMap?.get("KMnO4");
  if (grains?.size) {
    let x = 0;
    let y = 0;
    for (const grain of grains) {
      x += grain.x;
      y += grain.y;
    }
    lastReagentCenter.set(tube, {x: x / grains.size, y: y / grains.size});
  }
  // Retain the heat location as the last crystals react and the gas is collected.
  const reagent = tube.toGlobal(lastReagentCenter.get(tube) ?? {x: 24, y: 235});
  return {bottom: tube.toGlobal({x: 0, y: 250}), reagent};
}

export function liftOf(burner) {
  const platform = burner.parent?.parent;
  return platform?.name === "ElevatorPlatform" && burner.parent === platform.topUp ? platform : null;
}

export function seatBurnerOnLift(burner, platform) {
  if (!burner?.parent || !platform?.topUp || platform.destroyed || burner.destroyed) return;
  window.TweenMax.killTweensOf(burner);
  platform.topUp.addChild(burner);
  burner.position.set(9, burnerSeatY);
  burner.rotation = 0;
  burner.currentHitObj = platform;
  burner.calculateDragRect?.();
}

function installBurnerLiftSeat(burner) {
  if (burner.name !== "AlcoholBurner" || burnersWithLiftSeat.has(burner)) return;
  // The lesson uses a match taken from the matchbox to light the wick.
  if (isOxygen) burner.autoLightOn = () => {};
  const adsorbEq = burner.adsorbEq;
  burner.adsorbEq = function (surface, placement, ...args) {
    if (surface?.name === "topUp" && surface.parent?.name === "ElevatorPlatform") {
      placement = {...placement, y: burnerSeatY};
    }
    return adsorbEq.call(this, surface, placement, ...args);
  };
  burnersWithLiftSeat.add(burner);
}

function installMatchbox(box) {
  const match = box.match;
  const begin = window.TouchEvent.TOUCH_BEGIN;
  if (!box.isCreationComplete || !match?.off || classroomMatchboxes.has(box)) return;
  classroomMatchboxes.add(box);
  // Taking a match and dragging it are separate actions. NB's simulated
  // pointerdown can otherwise arrive after the student already tapped and let go.
  match.off(begin, box.createMatch);
  match.on(begin, event => {
    event.stopPropagation();
    if (!match.visible) return;
    match.visible = false;
    const position = box.root.viewStack.toLocal(match, box);
    const stick = box.root.execute(window.NBCommand.ADD_EQUIPMENT, {
      name: "MatchStick",
      constructorAttribute: {autoLightOn: true},
    });
    stick.once("creationComplete", () => {
      stick.position.copy(position);
      if (!box.destroyed) match.visible = true;
    });
  });
}

export function consumeMatch(stick) {
  stick.lightOff(true);
  stick.starOff?.();
  classroomMatches.set(stick, {spent: true});
}

function clearSpentMatch(main, stick) {
  if (!stick.isCreationComplete || stick.destroyed || !stick.parent) return;
  let state = classroomMatches.get(stick);
  const burning = Boolean(stick.checkIsFire?.());
  if (!state && burning) {
    state = {expires: performance.now() + matchBurnTime};
    classroomMatches.set(stick, state);
  }
  if (!state || state.fading || stick.isDragging || stick.isTouchDown) return;
  if (burning && !state.spent && performance.now() < state.expires) return;
  if (burning) stick.lightOff(true);
  stick.starOff?.();
  state.fading = true;
  stick.interactive = false;
  stick.interactiveChildren = false;
  window.TweenMax.to(stick, .35, {alpha: 0, onComplete() {
    if (!main.isRestoring && !stick.destroyed && stick.parent) {
      main.execute(window.NBCommand.DELETE_EQUIPMENT, {eq: [stick]});
    }
  }});
}

function calibrateScoop(spoon) {
  const finishScoop = spoon.getMedicineOver;
  spoon.getMedicineOver = function (takeFromBottle) {
    const bottle = this.getMedicineFrom;
    if (!takeFromBottle && bottle?.medConfData?.chemical === "KMnO4") {
      this.medicineAmount = oxygenScoopGrams;
      for (const solid of this.getData()) {
        if (bottle.medicineNBGraphicMap.get(solid.name)) {
          this.updateMedicineInBottle(bottle, solid.name, solid.getMol());
        } else {
          const supply = bottle.medicineData.solidAry[solid.name];
          supply.setMol(Math.max(0, supply.getMol() - solid.getMol()));
        }
      }
    }
    const result = finishScoop.call(this, takeFromBottle);
    if (isOxygen && bottle?.medConfData?.chemical === "KMnO4" && this.medicineAmount > 0) {
      pendingReagentCaps.set(bottle, this);
    }
    return result;
  };
}

function closeReagentAfterScoop(bottle) {
  if (bottle.isCovered()) {
    pendingReagentCaps.delete(bottle);
    return;
  }
  const cap = bottle.head;
  const spoon = pendingReagentCaps.get(bottle);
  const tween = window.TweenMax;
  if (!cap?.parent || cap.isTouchDown || cap.isDragging || bottle.isDragging ||
      tween.isTweening(cap) || tween.isTweening(spoon)) return;
  const socket = {x: -.8, y: -135.5};
  const destination = () => cap.parent.toLocal(socket, bottle);
  const seat = destination();
  tween.to(cap, .38, {x: seat.x, y: seat.y, rotation: 0, onComplete() {
    if (bottle.destroyed || cap.destroyed || !cap.parent || bottle.root.isRestoring) return;
    cap.position.copy(destination());
    cap.updateTransform();
    cap.emit(window.NBDrag.event.STOP_DRAG);
    if (!bottle.isCovered()) {
      // A completed scoop should seal even if the engine's manual hit test misses.
      if (cap.saveIndex && cap.saveIndex <= bottle.children.length) bottle.addChildAt(cap, cap.saveIndex);
      else bottle.addChild(cap);
      cap.position.copy(socket);
      cap.rotation = 0;
      cap._reverse = false;
      cap.gotoAndStop?.(2);
      bottle.addCoverBody?.();
      bottle.emit("change", {isCoverd: true});
      cap.emit("updateCoverGlow");
      bottle.root.resetPascalNode();
    }
    pendingReagentCaps.delete(bottle);
  }});
}

export function bottleOnTabletop(main, bottle) {
  if (bottle.parent !== main.viewStack.eqLayer || bottle.isTouchDown || bottle.isDragging) return false;
  const rect = main.canvas.getBoundingClientRect();
  if (!rect.height || !tabletopEdge) return false;
  const edge = (tabletopEdge.getBoundingClientRect().top - rect.top) * main.H / rect.height;
  const foot = benchContact(bottle, bottle.getBounds());
  return foot.y + foot.height >= edge;
}

function snapLiftOffset(main, platform) {
  const items = main.viewStack.eqChildren;
  const burner = items.find(item => item.name === "AlcoholBurner" && item.parent === platform.topUp);
  const tube = items.find(item => ["BigTestTube", "SmallTestTube"].includes(item.name) &&
    (item.parent?.parent?.name === "IronClamp" || item.currentHitObj?.name === "IronClamp"));
  if (!burner || !tube || main.isRestoring) return null;
  const {scale} = main.viewStack;
  return liftSnapOffset(burner.getLightOnPoint(), heatingPoints(tube), scale.x);
}

function setupLiftControl(main, platform) {
  const canvas = main.canvas;
  const knob = platform.rotateAxleControl;
  const surface = platform.topUp;
  const support = main.viewStack.eqChildren.find(item => item.name === "IronSupport");
  if (support?.parent === main.viewStack.eqLayer && platform.parent === support.parent) {
    const layer = support.parent;
    // The lift carries the burner, but it must stay behind the stand and its
    // clamped test tube after the engine sorts equipment following a drag.
    platform.bringToFront = false;
    if (platform.__$conf) platform.__$conf.bringToFront = false;
    const first = Math.min(layer.getChildIndex(support), layer.getChildIndex(platform));
    layer.setChildIndex(platform, first);
    layer.setChildIndex(support, first + 1);
  }
  platform.setChildIndex(knob, platform.children.length - 1);
  platform.setChildIndex(surface, platform.children.length - 1);
  // The scene restores the lamp before the surface graphics. Dragging it back appends it.
  const burner = surface.children.find(item => item.name === "AlcoholBurner");
  if (burner) {
    burner.y = burnerSeatY;
    surface.setChildIndex(burner, surface.children.length - 1);
  }
  const baseGrip = new window.PIXI.Graphics();
  baseGrip.beginFill(0xffffff, 0.001);
  baseGrip.drawRect(-158, 222, 310, 90);
  baseGrip.endFill();
  baseGrip.interactive = true;
  baseGrip.cursor = "grab";
  platform.addChildAt(baseGrip, 1);
  platform.lumenBaseGrip = baseGrip;
  knob.hitArea = new window.PIXI.Rectangle(-32, -48, 64, 96);
  const begin = window.TouchEvent.TOUCH_BEGIN;
  knob.removeAllListeners(begin);
  knob.on(begin, event => event.stopPropagation());
  const listeners = new AbortController();
  const options = {capture: true, signal: listeners.signal};
  let drag;

  canvas.addEventListener("pointerdown", event => {
    if (drag || event.button !== 0 || !platform.parent) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * main.W / rect.width;
    const y = (event.clientY - rect.top) * main.H / rect.height;
    const hit = main.renderer.plugins.interaction.hitTest(new window.PIXI.Point(x, y), main);
    let hitNode = hit;
    while (hitNode && hitNode !== knob) hitNode = hitNode.parent;
    if (hitNode !== knob) return;
    const units = rect.height * platform.worldTransform.d / main.H;
    drag = {id: event.pointerId, y: event.clientY, units, sine: Math.sin(platform.axle3.rotation)};
  }, options);

  function setSine(value) {
    const sine = Math.min(Math.sin(liftRange.max), Math.max(Math.sin(liftRange.min), value));
    const percent = liftRange.max - Math.asin(sine);
    platform.setPercent(percent);
    platform.movePointingButton.setPercent(percent);
    platform.movePointingButton.setBtnPosition();
  }
  window.addEventListener("pointermove", event => {
    if (event.pointerId !== drag?.id) return;
    const rise = (drag.y - event.clientY) / drag.units;
    setSine(drag.sine + rise / (2 * platform.l));
  }, options);

  function stop(event) {
    if (event.pointerId !== drag?.id) return;
    if (isOxygen && event.type === "pointerup" && Math.abs(event.clientY - drag.y) >= 3) {
      const shift = snapLiftOffset(main, platform);
      const scaleY = platform.worldTransform.d;
      if (shift?.y && scaleY > 0) setSine(Math.sin(platform.axle3.rotation) - shift.y / (2 * platform.l * scaleY));
    }
    drag = undefined;
  }
  window.addEventListener("pointerup", stop, options);
  window.addEventListener("pointercancel", stop, options);
  window.addEventListener("blur", () => { drag = undefined; }, options);
  return () => listeners.abort();
}
