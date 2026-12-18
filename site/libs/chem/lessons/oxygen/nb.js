const lessonAssets = "/libs/chem/lessons/oxygen/";
const workbenchColor = 0xcbdcf0;
const liftSceneVersion = "?v=guided-layout-21";
const scenePaths = Object.freeze({
  prepared: `${lessonAssets}scene-leak.json${liftSceneVersion}`,
  equipment: `${lessonAssets}scene-equipment.json${liftSceneVersion}`,
  display: `${lessonAssets}scene-free.json?v=guided-layout-21`,
  leak: `${lessonAssets}scene-leak.json${liftSceneVersion}`,
  load: `${lessonAssets}scene-load.json${liftSceneVersion}`,
  secure: `${lessonAssets}scene-secure.json${liftSceneVersion}`,
  heat: `${lessonAssets}scene-heat.json${liftSceneVersion}`,
  collect: `${lessonAssets}scene-collect.json${liftSceneVersion}`,
  withdraw: `${lessonAssets}scene-stop.json${liftSceneVersion}`,
  stop: `${lessonAssets}scene-extinguish.json${liftSceneVersion}`,
  test: `${lessonAssets}scene-test.json${liftSceneVersion}`,
});
const portraitWorkbench = matchMedia("(max-width: 900px) and (orientation: portrait)");
const portraitDisplayScene = `${lessonAssets}scene-free-mobile.json?v=guided-layout-21`;
// Calibrate the virtual scoop to the water-filled collection bottle.
const oxygenScoopGrams = 6;
export const flameGap = 140;
const liftRange = {min: .05, max: 1.05};
// The glass foot sits forward of the center of the lift's top face.
const burnerSeatY = -70;
const burnersWithLiftSeat = new WeakSet();
export const tubeTilt = 95 * Math.PI / 180;
const benchZone = document.querySelector("#lumen-canvas-zone");
let nextLoad = 0;
let removeLiftControl;
let stopBenchBounds;
let generatedScene = false;
let showingPortraitDisplay = false;

export function runtime() {
  const main = window.chemicalMain;
  const commands = window.NBCommand;
  if (!main?.viewStack || !main.W || !main.H || !commands?.SAVE_DATA || !commands.RESTORE_DATA) return null;
  return { main, commands };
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
    return bottleLoaded && spoonLoaded;
  }

  // NB can finish its first restore before the reagent bottle is available.
  if (!(await restore()) && !(await restore())) throw new Error("NB 药品或药匙恢复失败");

  const objects = main.viewStack.eqChildren;
  const stand = objects.find(item => item.name === "IronSupport");
  if (stand?.parent === main.viewStack.eqLayer) {
    // The stand remains behind loose tools and the lift, even after being moved.
    stand.parent.setChildIndex(stand, 0);
    stand.bringToFront = false;
    if (stand.__$conf) stand.__$conf.bringToFront = false;

    if (["prepared", "equipment", "leak", "load", "secure"].includes(scene)) {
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
    // Align the lift to the final reagent-heating height before the preheat swing.
    const percent = checkpoint?.lift ?? (scene === "display" ? .67
      : ["withdraw", "stop", "test"].includes(scene) ? .431
      : scene === "heat" ? .83 : scene === "collect" ? .33 : .83);
    platform.setPercent(percent);
    platform.movePointingButton.setPercent(percent);
    platform.movePointingButton.setBtnPosition();
    removeLiftControl = setupLiftControl(main, platform);
    if (["prepared", "equipment", "secure", "heat"].includes(scene)) {
      const burner = objects.find(item => item.name === "AlcoholBurner");
      if (burner?.parent === platform.topUp) {
        const layer = main.viewStack.eqLayer;
        const wick = burner.toLocal(burner.getLightOnPoint());
        const liftBounds = platform.getLocalBounds();
        const burnerBounds = burner.getLocalBounds();
        const liftScaleX = platform.scale?.x ?? 1;
        const liftScaleY = platform.scale?.y ?? 1;
        const burnerScaleX = burner.scale?.x ?? 1;
        const burnerScaleY = burner.scale?.y ?? 1;
        const liftLeft = platform.x + liftBounds.x * liftScaleX;
        const liftBottom = platform.y + (liftBounds.y + liftBounds.height) * liftScaleY;
        const burnerRight = burnerBounds.x + burnerBounds.width;
        const burnerBottom = burnerBounds.y + burnerBounds.height;
        const gap = 28;
        // Place the lamp on the table immediately to the lift's left, with its
        // base aligned to the table plane. The learner moves it to preheat.
        layer.addChild(burner);
        const home = new window.PIXI.Point(
          liftLeft - gap - burnerRight * burnerScaleX + wick.x * burnerScaleX,
          liftBottom - burnerBottom * burnerScaleY + wick.y * burnerScaleY,
        );
        burner.position.set(home.x - wick.x * burnerScaleX, home.y - wick.y * burnerScaleY);
      }
    }
  }
  if (checkpoint?.paper?.amount) {
    const paper = objects.find(item => item.name === "PaperChannel");
    if (paper) {
      paper.setData(checkpoint.paper.solids);
      paper.medicineAmount = checkpoint.paper.amount;
    }
  }
  if (scene === "test") {
    const stick = main.viewStack.eqChildren.find(item => item.name === "WoodenStick");
    stick?.createSpark({index: 0, alpha: 1});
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
  const stopBounds = enforceBenchBounds(main);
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
          tube.addCotton || tube.isDragging) continue;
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
      // Lay the tube flat, insert the paper to the bottom, then raise it slowly.
      window.TweenMax.to(nearest, .8, {rotation: Math.PI / 2, onComplete() {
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
      }});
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

function enforceBenchBounds(main, constrainAtRest = true) {
  const tracked = new Map();
  const constrain = item => {
    if (!item.parent || (item.getEqLayer && item.parent !== item.getEqLayer()) || item.name === "RubberCatheter") return;
    const area = benchZone.getBoundingClientRect();
    const canvas = main.canvas.getBoundingClientRect();
    if (!area.width || !canvas.width) return;
    const bound = item.getBounds();
    const left = (area.left + 6 - canvas.left) * main.W / canvas.width;
    const right = (area.right - 6 - canvas.left) * main.W / canvas.width;
    const top = (area.top + 6 - canvas.top) * main.H / canvas.height;
    const bottom = (area.bottom - 6 - canvas.top) * main.H / canvas.height;
    const shift = (start, size, min, max) => size > max - min
      ? (min + max) / 2 - start - size / 2
      : Math.max(min - start, Math.min(0, max - start - size));
    const dx = shift(bound.x, bound.width, left, right);
    const dy = shift(bound.y, bound.height, top, bottom);
    if (Math.abs(dx) < .1 && Math.abs(dy) < .1) return;
    const origin = item.toGlobal({x: 0, y: 0});
    item.position.copy(item.parent.toLocal({x: origin.x + dx, y: origin.y + dy}));
    if (item.isDragging) item.checkCollision?.();
  };
  function scan() {
    if (main.isRestoring) return;
    for (const item of main.viewStack.eqChildren) {
      installBurnerLiftSeat(item);
      for (const object of [item, item.head]) {
        if (!object?.on || !object.parent || tracked.has(object)) continue;
        const check = () => constrain(object);
        object.on("dragMove", check);
        object.on("stopDrag", check);
        tracked.set(object, check);
      }
    }
    for (const [object, check] of tracked) {
      if (!object.parent || object.destroyed) {
        tracked.delete(object);
      } else if (constrainAtRest && !object.isDragging && object.parent === main.viewStack.eqLayer &&
          !window.TweenMax?.isTweening(object)) {
        check();
      }
    }
  }
  scan();
  const timer = setInterval(scan, 100);
  return () => {
    clearInterval(timer);
    for (const [item, check] of tracked) {
      item.off("dragMove", check);
      item.off("stopDrag", check);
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
  return typeof payload === "string" ? JSON.parse(payload) : payload;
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
  return {preheat: tube.toGlobal({x: 40, y: -85}), reagent};
}

export function flameBelow(wick, target, scale, tolerance, verticalTolerance = 36) {
  return Math.abs(wick.x - target.x) <= tolerance * scale &&
    Math.abs(wick.y - target.y - flameGap * scale) <= verticalTolerance * scale;
}

export function liftOf(burner) {
  const platform = burner.parent?.parent;
  return platform?.name === "ElevatorPlatform" && burner.parent === platform.topUp ? platform : null;
}

function installBurnerLiftSeat(burner) {
  if (burner.name !== "AlcoholBurner" || burnersWithLiftSeat.has(burner)) return;
  const adsorbEq = burner.adsorbEq;
  burner.adsorbEq = function (surface, placement, ...args) {
    if (surface?.name === "topUp" && surface.parent?.name === "ElevatorPlatform") {
      placement = {...placement, y: burnerSeatY};
    }
    return adsorbEq.call(this, surface, placement, ...args);
  };
  burnersWithLiftSeat.add(burner);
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
    return finishScoop.call(this, takeFromBottle);
  };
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

  window.addEventListener("pointermove", event => {
    if (event.pointerId !== drag?.id) return;
    const rise = (drag.y - event.clientY) / drag.units;
    const sine = Math.min(Math.sin(liftRange.max), Math.max(Math.sin(liftRange.min), drag.sine + rise / (2 * platform.l)));
    const percent = liftRange.max - Math.asin(sine);
    platform.setPercent(percent);
    platform.movePointingButton.setPercent(percent);
    platform.movePointingButton.setBtnPosition();
  }, options);

  function stop(event) {
    if (event.pointerId === drag?.id) drag = undefined;
  }
  window.addEventListener("pointerup", stop, options);
  window.addEventListener("pointercancel", stop, options);
  window.addEventListener("blur", () => { drag = undefined; }, options);
  return () => listeners.abort();
}
