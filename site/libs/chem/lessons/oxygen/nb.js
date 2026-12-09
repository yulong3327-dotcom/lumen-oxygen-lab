"use strict";

(() => {
  const lessonAssets = "/libs/chem/lessons/oxygen/";
  const workbenchColor = 0xcbdcf0;
  const scenePaths = Object.freeze({
    prepared: `${lessonAssets}scene-leak.json`,
    equipment: `${lessonAssets}scene-equipment.json`,
    leak: `${lessonAssets}scene-leak.json`,
    load: `${lessonAssets}scene-load.json`,
    secure: `${lessonAssets}scene-secure.json`,
    heat: `${lessonAssets}scene-heat.json`,
    collect: `${lessonAssets}scene-collect.json`,
    withdraw: `${lessonAssets}scene-stop.json`,
    stop: `${lessonAssets}scene-extinguish.json`,
    test: `${lessonAssets}scene-test.json`,
  });
  const stepOrder = ["leak", "load", "secure", "heat", "collect", "withdraw", "stop"];
  // Calibrate the virtual scoop to the water-filled collection bottle.
  const oxygenScoopGrams = 6;
  const flameGap = 140;
  const liftRange = {min: .05, max: 1.05};
  const liftStart = .46;
  const preheatReversalsRequired = 3;
  const tubeTilt = 95 * Math.PI / 180;
  const benchZone = document.querySelector("#lumen-canvas-zone");
  const leakBubbles = document.createElement("div");
  leakBubbles.className = "lumen-leak-bubbles";
  leakBubbles.setAttribute("aria-hidden", "true");
  leakBubbles.hidden = true;
  for (let i = 0; i < 5; i++) leakBubbles.append(document.createElement("i"));
  benchZone.append(leakBubbles);
  let nextLoad = 0;
  let removeLiftControl;
  let stopBenchBounds;

  function runtime() {
    const main = window.chemicalMain;
    const commands = window.NBCommand;
    if (!main?.viewStack || !main.W || !main.H || !commands?.SAVE_DATA || !commands.RESTORE_DATA) return null;
    return { main, commands };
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

  async function loadScene(scene = "prepared", checkpoint) {
    const load = ++nextLoad;
    if (scene !== "blank" && !Object.hasOwn(scenePaths, scene)) throw new Error("找不到此 NB 场景");

    const sceneData = checkpoint ? Promise.resolve(checkpoint.data) : scene === "blank"
      ? Promise.resolve({
          moduleId: 9,
          viewStack: { x: 0, y: 0, scaleX: 1, scaleY: 1 },
          children: [],
        })
      : fetch(scenePaths[scene]).then(async response => {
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
    for (const burner of objects.filter(item => item.name === "AlcoholBurner")) {
      // Leave the lower body available for dragging and enlarge the wick's touch area.
      burner.lightOnRef.hitArea = new window.PIXI.Rectangle(-200, -170, 400, 238);
    }
    for (const outlet of objects.filter(item => item.name === "GasTailGlassCatheter" || item.name === "GasTailGlassCatheter120")) {
      if (outlet.name === "GasTailGlassCatheter") widenCollectionDrop(outlet);
      delayLeakParticles(outlet, main);
    }
    const stand = objects.find(item => item.name === "IronSupport");
    if (stand?.parent === main.viewStack.eqLayer) {
      // The stand remains behind loose tools and the lift, even after being moved.
      stand.parent.setChildIndex(stand, 0);
      stand.bringToFront = false;
      if (stand.__$conf) stand.__$conf.bringToFront = false;
    }
    const spoon = objects.find(item => item.name === "LabSpoon");
    if (spoon) calibrateScoop(spoon);
    const platform = objects.find(item => item.name === "ElevatorPlatform");
    if (platform) {
      const percent = checkpoint?.lift ?? (["prepared", "equipment", "leak", "load", "secure"].includes(scene) ? liftStart : .5);
      setLiftHeight(platform, percent);
      removeLiftControl = setupLiftControl(main, platform);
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
    stopBenchBounds = enforceBenchBounds(main);
    return snapshot();
  }

  function enforceBenchBounds(main) {
    const tracked = new Map();
    const constrain = item => {
      if (!item.parent || (item.getEqLayer && item.parent !== item.getEqLayer()) || item.name === "RubberCatheter") return;
      const area = benchZone.getBoundingClientRect();
      const canvas = main.canvas.getBoundingClientRect();
      if (!area.width || !canvas.width) return;
      // Attached paper extends past the tube; only the glass body must stay on the bench.
      const bound = item.ifExistPaper && item.bg ? item.bg.getBounds() : item.getBounds();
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
      const layer = main.viewStack.eqLayer;
      const stand = main.viewStack.eqChildren.find(item => item.name === "IronSupport");
      if (stand?.parent === layer && layer.getChildIndex(stand) !== 0) layer.setChildIndex(stand, 0);
      for (const item of main.viewStack.eqChildren) {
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
        } else if (!object.isDragging && object.parent === main.viewStack.eqLayer &&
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

  function fit() {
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
    const margin = Math.min(36, area.width * 0.075, area.height * 0.075);
    const width = (area.width - 2 * margin) * pixelsX;
    const height = (area.height - 2 * margin) * pixelsY;
    const sceneWidth = Math.max(1, bounds.right - bounds.left);
    const sceneHeight = Math.max(1, bounds.bottom - bounds.top);
    const scale = Math.min(1, width / sceneWidth, height / sceneHeight);
    const x = (area.left - canvas.left + area.width / 2) * pixelsX - (bounds.left + bounds.right) / 2 * scale;
    const y = (area.top - canvas.top + area.height / 2) * pixelsY - (bounds.top + bounds.bottom) / 2 * scale;
    view.position.set(x, y);
    view.scale.set(scale);
    view.setTagetPosAndScale({ targetPos: { x, y }, targetScale: { x: scale, y: scale } });
  }

  function snapshot() {
    const engine = runtime();
    if (!engine || engine.main.isRestoring) return null;
    const payload = engine.main.execute(engine.commands.SAVE_DATA, { noImgData: true });
    return typeof payload === "string" ? JSON.parse(payload) : payload;
  }

  function checkpoint() {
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

  function heatingPoints(tube) {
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

  function flameBelow(wick, target, scale, tolerance, verticalTolerance = 36) {
    return Math.abs(wick.x - target.x) <= tolerance * scale &&
      Math.abs(wick.y - target.y - flameGap * scale) <= verticalTolerance * scale;
  }

  function liftOf(burner) {
    const platform = burner.parent?.parent;
    return platform?.name === "ElevatorPlatform" && burner.parent === platform.topUp ? platform : null;
  }

  function widenCollectionDrop(outlet) {
    const nativeHit = outlet.getPerfectHitObj;
    outlet.getPerfectHitObj = function (items) {
      const tip = this.dripArea.toGlobal({x: 0, y: 0});
      const scale = this.getViewStack().scale.x;
      for (const bottle of items) {
        if (bottle.name !== "GasCollectingBottle" || bottle.parent?.name !== "Flume" ||
            Math.cos(bottle.rotation) >= -.98) continue;
        const mouth = bottle.toGlobal({x: 112, y: 20});
        if (Math.abs(mouth.x - tip.x) <= 120 * scale && Math.abs(mouth.y - tip.y) <= 90 * scale) {
          // Reuse the engine's bottle attachment, which requires exactly 180°.
          bottle.rotation = Math.sign(bottle.rotation) * Math.PI;
          return bottle;
        }
      }
      return nativeHit.call(this, items);
    };
  }

  function delayLeakParticles(outlet, main) {
    const update = outlet.updateBubbleParticle;
    let revealAt = 0;
    outlet.updateBubbleParticle = function (delta) {
      const objects = main.viewStack.eqChildren;
      const checking = this.currentContainer?.name === "Flume" &&
        objects.some(item => item.name === "HotTowel" && item.canHeat && item.currentContainer?.addedTowel) &&
        !objects.some(item => item.name === "AlcoholBurner" && item.isBurning);
      const now = performance.now();
      revealAt = checking ? revealAt || now + 1000 : 0;
      update.call(this, delta);
      const bubbles = this.bubbleParticle;
      if (!bubbles || bubbles.particleRemoved) return;
      // The engine draws these sprites in the vessel, outside the particle controller.
      for (const sprite of [bubbles.particle, bubbles.particle2, bubbles.particle3, bubbles.particle4]) {
        if (sprite) sprite.renderable = now >= revealAt;
      }
    };
  }

  function setLiftHeight(platform, percent) {
    platform.movePointingButton.setPercent(percent);
    platform.movePointingButton.setBtnPosition();
  }

  function positionLiftUnderReagent(tube, burner, platform) {
    const target = heatingPoints(tube).reagent;
    const scale = runtime().main.viewStack.scale.x;
    const steps = 40;
    let bestPercent = liftStart;
    let closest = Infinity;
    for (let index = 0; index <= steps; index++) {
      const percent = liftRange.min + (liftRange.max - liftRange.min) * index / steps;
      setLiftHeight(platform, percent);
      const wick = burner.getLightOnPoint();
      const distance = Math.abs(wick.y - target.y - flameGap * scale);
      if (distance < closest) {
        closest = distance;
        bestPercent = percent;
      }
    }
    setLiftHeight(platform, bestPercent);

    const wick = burner.getLightOnPoint();
    const origin = platform.toGlobal({x: 0, y: 0});
    platform.position.copy(platform.parent.toLocal({
      x: origin.x + target.x - wick.x,
      y: origin.y,
    }));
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
    platform.setChildIndex(knob, platform.children.length - 1);
    platform.setChildIndex(surface, platform.children.length - 1);
    // The scene restores the lamp before the surface graphics. Dragging it back appends it.
    const burner = surface.children.find(item => item.name === "AlcoholBurner");
    if (burner) surface.setChildIndex(burner, surface.children.length - 1);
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
      if (hit !== knob) return;
      const units = rect.height * platform.worldTransform.d / main.H;
      drag = {id: event.pointerId, y: event.clientY, units, sine: Math.sin(platform.axle3.rotation)};
    }, options);

    window.addEventListener("pointermove", event => {
      if (event.pointerId !== drag?.id) return;
      const rise = (drag.y - event.clientY) / drag.units;
      const sine = Math.min(Math.sin(liftRange.max), Math.max(Math.sin(liftRange.min), drag.sine + rise / (2 * platform.l)));
      const percent = liftRange.max - Math.asin(sine);
      setLiftHeight(platform, percent);
    }, options);

    function stop(event) {
      if (event.pointerId === drag?.id) drag = undefined;
    }
    window.addEventListener("pointerup", stop, options);
    window.addEventListener("pointercancel", stop, options);
    window.addEventListener("blur", () => { drag = undefined; }, options);
    return () => listeners.abort();
  }

  function observeRun(onEvidence, onSample, {mode = "guided", stepId, resume} = {}) {
    const oxygenRich = .65;
    const purgeDuration = 900;
    const completed = new Set(resume?.completed ?? []);
    const burnersSeen = new WeakMap();
    const usedBurners = new WeakSet();
    const solidsSeen = new WeakMap();
    const reagentAdded = new WeakSet();
    const preheatedBurners = new WeakSet();
    const preheatMotion = new WeakMap();
    const heatingPositioned = new WeakSet();
    const pointers = new Set();
    let observing = true;
    let ventingSince = null;
    let purgedOutlet = null;
    let collecting = null;
    let collectedOutlet = null;
    let collectedBottle = null;
    let lampExtinguished = false;
    let insertedPaper = null;
    let withdrawnOutlet = null;
    let withdrawnWhileBurning = false;
    let priorTemperature = null;
    let priorOxygen = null;
    let checkedForLeaks = null;
    let leakStartedAt = null;
    let leakFlowSeen = false;
    let bubbleUntil = 0;
    let observedSpoon;
    let spoonUntil = 0;
    let previousClamp = null;
    let previousVessel = null;
    let previousWet = false;
    let observed = false;

    function report(id, result, details = {}) {
      if (stepId && id !== stepId) return;
      if (result === "error" && mode !== "free") return;
      if (result === "pass" && completed.has(id)) return;
      const next = stepOrder.find(step => !completed.has(step));
      if (result === "pass" && mode === "guided" && !stepId && id !== next) return;
      if (result === "pass") completed.add(id);
      queueMicrotask(() => {
        if (observing) onEvidence({id, result, ...details});
      });
    }

    const pass = (id, details) => report(id, "pass", details);
    const error = (id, errorId, text) => report(id, "error", {errorId, text});
    const density = item => item?.getGasDensity?.("O2") ?? 0;
    const water = item => item?.medicineData?.liquidAry?.quickMap?.get("H2O")?.getMol() ?? 0;
    const isBottle = item => item?.name === "GasCollectingBottle";
    const isFlume = item => item?.name === "Flume";
    const inWater = outlet => Boolean(outlet?.addedBottle && (outlet.isUnderLiquid || outlet.dripUnderWater));
    const isDry = outlet => Boolean(outlet && !inWater(outlet) && !outlet.currentContainer && !isFlume(outlet.parent) && !isBottle(outlet.parent));

    function pipeConnects(tube, outlet) {
      const rubber = outlet?.addedNode?.find(item => item.name === "RubberCatheter");
      return Boolean(rubber && !rubber.catheterIsStoped &&
        tube?.currentPlug?.children?.some(item => item.addedNode?.includes(rubber)));
    }

    function readyToHeat(tube, outlet) {
      const clamp = tube?.parent;
      const clamped = clamp?.parent?.name === "IronClamp" || tube?.currentHitObj?.name === "IronClamp";
      const mouth = tube?.toGlobal?.({x: 0, y: -265});
      const bottom = tube?.toGlobal?.({x: 0, y: 265});
      const slope = mouth && bottom ? (mouth.y - bottom.y) / (Math.hypot(mouth.x - bottom.x, mouth.y - bottom.y) || 1) : 0;
      const downward = slope >= .025 && slope <= .30;
      const cotton = tube?.addCotton || tube?.addedCotton || tube?.children?.some(item => item.name === "Cotton");
      return {clamped, downward, cotton: Boolean(cotton), sealed: pipeConnects(tube, outlet)};
    }

    function read() {
      const main = runtime()?.main;
      if (!main || main.isRestoring) return;
      const objects = main.viewStack.eqChildren;
      const bottles = objects.filter(isBottle);
      const outlets = objects.filter(item => item.name === "GasTailGlassCatheter" || item.name === "GasTailGlassCatheter120");
      const burners = objects.filter(item => item.name === "AlcoholBurner");
      const tube = objects.find(item => item.name === "BigTestTube" || item.name === "SmallTestTube");
      const outlet = outlets.find(item => pipeConnects(tube, item)) ?? outlets[0];
      const flumeOutlet = outlet && isFlume(outlet.currentContainer) && inWater(outlet) ? outlet : null;
      const wetOutlet = outlet && (inWater(outlet) || isBottle(outlet.currentContainer)) ? outlet : null;
      const towel = objects.find(item => item.name === "HotTowel" && item.currentContainer === tube && item.canHeat);
      const spoon = objects.find(item => item.name === "LabSpoon");
      const paper = objects.find(item => item.name === "PaperChannel");
      const reagentBottle = objects.find(item => item.medConfData?.chemical === "KMnO4");
      const warm = burners.filter(item => item.isBurning);
      const scale = main.viewStack.scale.x;
      const targets = tube && heatingPoints(tube);
      const heatsReagent = burner => targets && flameBelow(burner.getLightOnPoint(), targets.reagent, scale, 68);
      const heating = warm.some(heatsReagent);
      const temperature = tube?.medicineData?.temp ?? null;
      const placement = readyToHeat(tube, outlet);
      const source = density(tube);
      const now = performance.now();
      const released = pointers.size === 0;
      const gasFlow = Boolean(outlet?.bubbleParticle && !outlet.bubbleParticle.particleRemoved);
      if (!observed && resume && outlet) {
        if (resume.sample.leakObserved) checkedForLeaks = outlet;
        if (resume.sample.purged) purgedOutlet = outlet;
        if (resume.sample.collected) {
          collectedOutlet = outlet;
          collectedBottle = bottles.find(item => item.uuid === resume.sample.collectedBottleId);
        }
        lampExtinguished = Boolean(resume.sample.lampExtinguished);
        if (resume.sample.withdrawn) {
          withdrawnOutlet = outlet;
          withdrawnWhileBurning = true;
        }
        if (resume.sample.preheated) warm.forEach(burner => preheatedBurners.add(burner));
        if (resume.sample.heating) warm.forEach(burner => usedBurners.add(burner));
        if (resume.sample.loaded && tube) reagentAdded.add(tube);
      }

      const testingSeal = towel && flumeOutlet && placement.sealed && !warm.length;
      if (testingSeal) {
        leakStartedAt ??= now;
        leakFlowSeen ||= gasFlow;
      } else {
        leakStartedAt = null;
        leakFlowSeen = false;
      }
      const waitingForLeak = testingSeal && now - leakStartedAt < 1000;
      if (testingSeal && !waitingForLeak && leakFlowSeen && checkedForLeaks !== outlet) {
        checkedForLeaks = outlet;
        bubbleUntil = now + 1800;
      }
      const showingBubbles = testingSeal && !waitingForLeak && (gasFlow || now < bubbleUntil);
      leakBubbles.hidden = !showingBubbles;
      if (showingBubbles) {
        const tip = outlet.toGlobal(outlet.ropePoint?.[1] ?? {x: 133, y: 252});
        const canvas = main.canvas.getBoundingClientRect();
        const area = benchZone.getBoundingClientRect();
        leakBubbles.style.left = `${canvas.left - area.left + tip.x * canvas.width / main.W}px`;
        leakBubbles.style.top = `${canvas.top - area.top + tip.y * canvas.height / main.H}px`;
      }
      if (released && mode === "free" && showingBubbles) pass("leak", {observedBubbles: true});
      if (released && mode === "guided" && checkedForLeaks === outlet && !towel && isDry(outlet)) {
        pass("leak", {observedBubbles: true, returnedToBench: true});
      }

      if (released && paper?.ifPlugIn && paper.hitTube === tube && paper !== insertedPaper) {
        insertedPaper = paper;
        if (Math.abs(Math.cos(tube.rotation)) >= .10) {
          error("load", "tube-not-horizontal", "装药前先将试管横放，再将纸槽送到管底。");
        }
      } else if (!paper?.ifPlugIn) {
        insertedPaper = null;
      }
      if (tube) {
        const solids = new Map();
        for (const material of Object.values(tube.medicineData?.solidAry ?? {})) {
          if (!material?.name) continue;
          solids.set(material.name, (solids.get(material.name) ?? 0) + (material.getMol?.() ?? material.mol ?? 0));
        }
        const before = solidsSeen.get(tube);
        if (before && !warm.length) {
          const reagent = solids.get("KMnO4") ?? 0;
          const reagentChange = reagent - (before.get("KMnO4") ?? 0);
          if (reagentChange > 1e-8) {
            reagentAdded.add(tube);
            if (!completed.has("leak") && !towel) {
              error("leak", "skipped-leak", "装药前还没有完成气密性检查。请先把导管口浸入水中，再用热毛巾捂住试管观察气泡。");
            }
          }
          const wrongSolid = [...solids].some(([name, mol]) => {
            const decomposed = reagentChange < -1e-8 && (name === "K2MnO4" || name === "MnO2");
            return !decomposed && name !== "KMnO4" && mol > (before.get(name) ?? 0) + 1e-8;
          });
          if (wrongSolid) {
            error("load", "wrong-reagent", "试管内加入了其他固体药品。请核对制氧时使用的高锰酸钾。");
          }
        }
        solidsSeen.set(tube, solids);
      }
      const reagent = solidsSeen.get(tube)?.get("KMnO4") ?? 0;
      const charged = reagent > 1e-8;
      if (spoon?.medicineAmount > 0 && !window.TweenMax?.isTweening(spoon)) {
        if (observedSpoon !== spoon) {
          observedSpoon = spoon;
          spoonUntil = now + 2400;
        }
      } else if (!spoon?.medicineAmount) {
        observedSpoon = null;
        spoonUntil = 0;
      }
      if (released && charged && placement.cotton && reagentAdded.has(tube) && !warm.length &&
          (mode !== "guided" || (!paper?.ifPlugIn && Math.cos(tube.rotation) >= .995 && !reagentBottle?.isOpen))) {
        pass("load", {reagent, unit: "mol"});
      }
      if (released && observed && placement.clamped && !previousClamp && (!charged || !placement.cotton)) {
        error("load", "clamped-before-loading", "固定试管前，请先加入高锰酸钾并在试管口内侧放上棉花。");
      } else if (released && observed && placement.clamped && !previousClamp && !placement.sealed) {
        error("secure", "clamped-before-sealing", "固定试管前，请先塞紧带导管的橡胶塞。");
      }
      if (released) previousClamp = placement.clamped;
      const secured = charged && placement.clamped && placement.downward && placement.cotton && placement.sealed;
      if (released && secured) pass("secure", placement);
      if (!resume && released && secured && completed.has("secure")) {
        for (const burner of burners) {
          const platform = liftOf(burner);
          if (!platform || heatingPositioned.has(burner)) continue;
          positionLiftUnderReagent(tube, burner, platform);
          heatingPositioned.add(burner);
        }
      }
      if (!warm.length) {
        priorTemperature = temperature;
        priorOxygen = source;
      }
      let preheatReversalCount = 0;
      let preheatDirection = 0;
      for (const burner of warm) {
        const platform = liftOf(burner);
        const x = platform?.toGlobal({x: 0, y: 0}).x;
        let motion = preheatMotion.get(burner);
        if (!platform) {
          preheatMotion.delete(burner);
          continue;
        }
        if (!motion || !burnersSeen.get(burner)?.burning) {
          motion = {x, direction: 0, distance: 0, reversals: 0};
          preheatMotion.set(burner, motion);
        }
        if (!released && secured && flumeOutlet) {
          const delta = x - motion.x;
          if (Math.abs(delta) >= 2 * scale) {
            const direction = Math.sign(delta);
            if (motion.direction && direction !== motion.direction) {
              if (motion.distance >= 45 * scale) motion.reversals++;
              motion.distance = 0;
            }
            motion.direction = direction;
            motion.distance += Math.abs(delta);
          }
        }
        motion.x = x;
        preheatReversalCount = Math.max(preheatReversalCount, motion.reversals);
        preheatDirection ||= motion.direction;
        if (motion.reversals >= preheatReversalsRequired) preheatedBurners.add(burner);
      }
      const warming = temperature !== null && priorTemperature !== null && temperature - priorTemperature > .15;
      const oxygenReleased = priorOxygen !== null && source - priorOxygen > .015;
      const preheated = warm.some(burner => preheatedBurners.has(burner));
      const guidedHeater = warm.some(burner => liftOf(burner) && preheatedBurners.has(burner) && heatsReagent(burner));
      if (released && heating && secured && flumeOutlet && (mode !== "guided" || guidedHeater) && (warming || oxygenReleased)) {
        pass("heat", {preheated, ...(warming ? {temperature} : {sourceOxygen: source})});
      }

      if (heating && source >= oxygenRich && flumeOutlet && gasFlow) ventingSince ??= now;
      else ventingSince = null;
      if (ventingSince !== null && now - ventingSince >= purgeDuration) purgedOutlet = flumeOutlet;
      if (!warm.length && !collectedOutlet) purgedOutlet = null;

      const bottle = outlet?.currentContainer;
      if (released && isBottle(bottle) && !collectedOutlet) {
        const inverted = Math.cos(bottle.rotation) < -.98;
        if (collecting?.bottle !== bottle) {
          const inFlume = isFlume(bottle.currentContainer) || isFlume(bottle.parent);
          collecting = {bottle, waterAtEntry: water(bottle),
            purged: warm.length > 0 && purgedOutlet === outlet && inverted && inFlume};
          if (observed && previousVessel !== bottle && !collecting.purged) {
            error("collect", "early-collection", "请把装满水的集气瓶倒置在水槽内，等加热排气后再接入导管。");
          }
        }
        if (collecting.purged && collecting.waterAtEntry - water(bottle) > .01 && density(bottle) > .9 && water(bottle) < 2) {
          collectedOutlet = outlet;
          collectedBottle = bottle;
          pass("collect", {oxygen: density(bottle), water: water(bottle)});
        }
      } else if (!isBottle(bottle)) {
        collecting = null;
      }
      if (released && observed && heating && !collectedOutlet && isBottle(previousVessel) && previousWet && isDry(outlet)) {
        error("withdraw", "early-withdrawal", "集气还未完成。等瓶内水位下降到瓶口，再移出导管。");
      }
      if (released) {
        previousVessel = bottle;
        previousWet = Boolean(wetOutlet);
      }

      if (stepId === "withdraw" && wetOutlet) {
        collectedBottle ??= bottles.find(item => density(item) > .9 && water(item) < 2);
        if (collectedBottle) collectedOutlet ??= wetOutlet;
      }
      if (stepId === "stop" && !collectedBottle) {
        collectedBottle = bottles.find(item => density(item) > .9 && water(item) < 2);
      }
      if (released && isDry(collectedOutlet) && withdrawnOutlet !== collectedOutlet) {
        withdrawnOutlet = collectedOutlet;
        withdrawnWhileBurning = warm.length > 0;
        if (withdrawnWhileBurning) pass("withdraw");
      } else if (withdrawnOutlet && !isDry(withdrawnOutlet)) {
        withdrawnOutlet = null;
        withdrawnWhileBurning = false;
      }

      for (const burner of burners) {
        const previous = burnersSeen.get(burner);
        const underTube = heatsReagent(burner);
        burnersSeen.set(burner, {burning: burner.isBurning, underTube});
        if (burner.isBurning && underTube) usedBurners.add(burner);
        if (previous && underTube && burner.isBurning && !secured && (!previous.burning || !previous.underTube)) {
          error("secure", "heat-before-setup", "开始加热时装置尚未准备好。请检查药品、棉花、试管朝向和气路。");
        } else if (previous && underTube && burner.isBurning && secured && !wetOutlet && !collectedOutlet &&
            (!previous.burning || !previous.underTube)) {
          error("heat", "heat-before-immersion", "点灯前，请先把导管口浸入水槽。");
        } else if (previous && underTube && burner.isBurning && secured &&
            (!previous.burning || !previous.underTube) && !preheatedBurners.has(burner)) {
          error("heat", "skipped-preheat", "请先用外焰在试管中段预热，再移到有药品的一端集中加热。");
        }
        if (burner.isBurning || !usedBurners.has(burner)) continue;
        if (wetOutlet) {
          if (previous?.burning) error("stop", "heat-first", "熄灯时导管仍在水中。收尾时应先移出导管，再熄灭酒精灯。");
        } else if (released && burner.isCovered() && ((withdrawnWhileBurning && isDry(withdrawnOutlet)) ||
            (stepId === "stop" && isDry(outlet)))) {
          lampExtinguished = true;
        } else if (previous?.burning && !collectedOutlet) {
          error("stop", "early-stop", "集气尚未完成，请在集气结束并移出导管后再熄灯。");
        }
      }

      const storedBottle = collectedBottle && collectedBottle.isCoverGS &&
        collectedBottle.children.some(item => item.name === "GlassSheet") &&
        collectedBottle.parent === main.viewStack.eqLayer && Math.cos(collectedBottle.rotation) >= .995;
      if (released && lampExtinguished && storedBottle && !warm.length) pass("stop", {storedBottle: true});

      onSample?.({
        leakObserved: checkedForLeaks === outlet && Boolean(outlet) && now >= bubbleUntil,
        leakBubbles: Boolean(showingBubbles),
        spoonObservation: Boolean(spoon?.medicineAmount > 0 &&
          (window.TweenMax?.isTweening(spoon) || now < spoonUntil)),
        outletInWater: Boolean(flumeOutlet),
        preheated,
        preheatReversalCount,
        preheatDirection,
        purged: purgedOutlet === outlet && Boolean(outlet),
        loaded: charged,
        cotton: placement.cotton,
        secured,
        heating,
        collectionWasEarly: Boolean(collecting && !collecting.purged),
        collectionWater: collecting ? water(collecting.bottle) : null,
        gasFlow,
        collected: Boolean(collectedOutlet),
        collectedBottleId: collectedBottle?.uuid,
        lampExtinguished,
        withdrawn: Boolean(withdrawnOutlet) || (stepId === "stop" && isDry(outlet)),
      });
      observed = true;
    }

    const down = event => { if (event.target instanceof HTMLCanvasElement) pointers.add(event.pointerId); };
    const up = event => pointers.delete(event.pointerId);
    const clear = () => pointers.clear();
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("blur", clear);
    const timer = setInterval(read, 100);
    read();
    return () => {
      observing = false;
      leakBubbles.hidden = true;
      clearInterval(timer);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("blur", clear);
    };
  }

  window.LumenNB = Object.freeze({ fit, loadScene, observeRun, snapshot, checkpoint, heatingPoints, flameBelow, flameGap, liftOf, tubeTilt, preheatReversalsRequired });
})();
