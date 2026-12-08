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
  let nextLoad = 0;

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

  async function loadScene(scene = "prepared") {
    const load = ++nextLoad;
    if (scene !== "blank" && !Object.hasOwn(scenePaths, scene)) throw new Error("找不到此 NB 场景");

    const sceneData = scene === "blank"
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

    if (scene === "test") {
      const stick = main.viewStack.eqChildren.find(item => item.name === "WoodenStick");
      stick?.createSpark({index: 0, alpha: 1});
    }
    if (data.children.length) fit();
    return snapshot();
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

  function heatingPoints(tube) {
    return {preheat: tube.toGlobal({x: 65, y: -165}), reagent: tube.toGlobal({x: 65, y: 0})};
  }

  function flameBelow(wick, target, scale, tolerance) {
    return Math.abs(wick.x - target.x) <= tolerance * scale &&
      wick.y - target.y >= 70 * scale && wick.y - target.y <= 205 * scale;
  }

  function observeRun(onEvidence, onSample, {mode = "guided", stepId} = {}) {
    const oxygenRich = .65;
    const purgeDuration = 900;
    const recorded = new Set();
    const completed = new Set();
    const burnersSeen = new WeakMap();
    const usedBurners = new WeakSet();
    const solidsSeen = new WeakMap();
    const reagentAdded = new WeakSet();
    const preheatedBurners = new WeakSet();
    const pointers = new Set();
    let observing = true;
    let ventingSince = null;
    let purgedOutlet = null;
    let collecting = null;
    let collectedOutlet = null;
    let withdrawnOutlet = null;
    let withdrawnWhileBurning = false;
    let priorTemperature = null;
    let priorOxygen = null;
    let checkedForLeaks = null;

    function report(id, result, details = {}) {
      const key = details.errorId ?? id;
      if (recorded.has(key) || (stepId && id !== stepId)) return;
      if (result === "error" && mode !== "free") return;
      const next = stepOrder.find(step => !completed.has(step));
      if (result === "pass" && mode === "guided" && !stepId && id !== next) return;
      recorded.add(key);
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
      const warm = burners.filter(item => item.isBurning);
      const scale = main.viewStack.scale.x;
      const targets = tube && heatingPoints(tube);
      const heatsReagent = burner => targets && flameBelow(burner.getLightOnPoint(), targets.reagent, scale, 100);
      const heating = warm.some(heatsReagent);
      const temperature = tube?.medicineData?.temp ?? null;
      const placement = readyToHeat(tube, outlet);
      const source = density(tube);
      const now = performance.now();
      const released = pointers.size === 0;
      const gasFlow = Boolean(outlet?.bubbleParticle && !outlet.bubbleParticle.particleRemoved);

      if (released && towel && flumeOutlet && placement.sealed && gasFlow && !warm.length) {
        checkedForLeaks = outlet;
        if (mode !== "guided") pass("leak", {observedBubbles: true});
      }
      if (released && mode === "guided" && checkedForLeaks === outlet && !towel && isDry(outlet)) {
        pass("leak", {observedBubbles: true, returnedToBench: true});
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
          if (reagentChange > 1e-8) reagentAdded.add(tube);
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
      if (released && charged && placement.cotton && reagentAdded.has(tube) && !warm.length) {
        pass("load", {reagent, unit: "mol"});
      }
      const secured = charged && placement.clamped && placement.downward && placement.cotton && placement.sealed;
      if (released && secured) pass("secure", placement);
      if (!warm.length) {
        priorTemperature = temperature;
        priorOxygen = source;
      }
      if (released && secured) {
        for (const burner of warm) {
          if (flameBelow(burner.getLightOnPoint(), targets.preheat, scale, 58)) preheatedBurners.add(burner);
        }
      }
      const warming = temperature !== null && priorTemperature !== null && temperature - priorTemperature > .15;
      const oxygenReleased = priorOxygen !== null && source - priorOxygen > .015;
      const preheated = warm.some(burner => preheatedBurners.has(burner));
      if (released && heating && secured && (mode !== "guided" || preheated) && (warming || oxygenReleased)) {
        pass("heat", {preheated, ...(warming ? {temperature} : {sourceOxygen: source})});
      }

      if (heating && source >= oxygenRich && flumeOutlet && gasFlow) ventingSince ??= now;
      else ventingSince = null;
      if (ventingSince !== null && now - ventingSince >= purgeDuration) purgedOutlet = flumeOutlet;
      if (!warm.length && !collectedOutlet) purgedOutlet = null;

      const bottle = outlet?.currentContainer;
      if (released && warm.length && isBottle(bottle) && !collectedOutlet) {
        const inverted = Math.cos(bottle.rotation) < -.98;
        if (collecting?.bottle !== bottle) {
          const inFlume = isFlume(bottle.currentContainer) || isFlume(bottle.parent);
          collecting = {bottle, waterAtEntry: water(bottle), purged: purgedOutlet === outlet && inverted && inFlume};
          if (!collecting.purged) error("collect", "early-collection", "导管接入集气瓶时，排气或倒置集气瓶的准备还未完成。");
        }
        if (collecting.purged && collecting.waterAtEntry - water(bottle) > .01 && density(bottle) > .9 && water(bottle) < 2) {
          collectedOutlet = outlet;
          pass("collect", {oxygen: density(bottle), water: water(bottle)});
        }
      } else if (!isBottle(bottle)) {
        collecting = null;
      }

      if (stepId === "withdraw" && wetOutlet && bottles.some(item => density(item) > .9 && water(item) < 2)) {
        collectedOutlet ??= wetOutlet;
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
          error("heat", "heat-before-setup", "开始加热时装置尚未准备好。请检查药品、棉花、试管朝向和气路。");
        }
        if (burner.isBurning || !usedBurners.has(burner)) continue;
        if (wetOutlet) {
          if (previous?.burning) error("stop", "heat-first", "熄灯时导管仍在水中。收尾时应先移出导管，再熄灭酒精灯。");
        } else if (released && burner.isCovered() && ((withdrawnWhileBurning && isDry(withdrawnOutlet)) ||
            (stepId === "stop" && isDry(outlet)))) {
          pass("stop");
        }
      }

      onSample?.({
        leakObserved: checkedForLeaks === outlet && Boolean(outlet),
        preheated,
        purged: purgedOutlet === outlet && Boolean(outlet),
        loaded: charged,
        cotton: placement.cotton,
        secured,
        heating,
        collectionWasEarly: Boolean(collecting && !collecting.purged),
        collected: Boolean(collectedOutlet),
        withdrawn: Boolean(withdrawnOutlet) || (stepId === "stop" && isDry(outlet)),
      });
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
      clearInterval(timer);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("blur", clear);
    };
  }

  window.LumenNB = Object.freeze({ fit, loadScene, observeRun, snapshot, heatingPoints, flameBelow });
})();
