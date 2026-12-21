import {flameBelow, heatingPoints, runtime, liftOf, seatBurnerOnLift} from "./nb.js?v=guided-layout-24";
import {steps} from "./steps.js?v=guided-layout-24";

export function observeRun(onEvidence, onSample, {mode = "guided", stepId, resume} = {}) {
  const oxygenRich = .65;
  const purgeDuration = 900;
  const waterAtBottleMouth = 2;
  const collectionStallTime = 18000;
  const completed = new Set(resume?.completed ?? []);
  const burnersSeen = new WeakMap();
  const usedBurners = new WeakSet();
  const preheatHomes = new WeakMap();
  const preheatSides = new WeakMap();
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
  let bubbleUntil = 0;
  let previousClamp = null;
  let previousVessel = null;
  let previousWet = false;
  let observed = false;
  let activeBurner = null;
  let activeBurnerPointer = null;
  let activePreheatRail = false;
  let activePreheatStartX = 0;

  function report(id, result, details = {}) {
    if (stepId && id !== stepId) return;
    if (result === "error" && mode !== "free") return;
    if (result === "pass" && completed.has(id)) return;
    const next = steps.find(step => !completed.has(step.id))?.id;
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

  function burnerUnderPointer(main, event) {
    const rect = main.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const point = new window.PIXI.Point(
      (event.clientX - rect.left) * main.W / rect.width,
      (event.clientY - rect.top) * main.H / rect.height,
    );
    let hit = main.renderer?.plugins?.interaction?.hitTest(point, main);
    while (hit && hit !== main) {
      if (hit.name === "AlcoholBurner") return hit;
      hit = hit.parent;
    }
    return null;
  }

  function restoreBurnerHome(burner, home) {
    if (!home?.parent || home.parent.destroyed) return;
    if (burner.parent !== home.parent) home.parent.addChild(burner);
    burner.position.set(home.x, home.y);
    burner.rotation = home.rotation;
  }

  function preheatRailRadius(main) {
    const width = main?.canvas?.getBoundingClientRect().width;
    return width && main.viewStack.scale.x
      ? 48 * main.W / width / main.viewStack.scale.x
      : 30;
  }

  function constrainPreheatRail(burner, home, main) {
    if (!home?.parent || !burner.parent || !main) return false;
    const origin = burner.parent === home.parent ? home : burner.parent.toLocal(home.global);
    const delta = burner.x - origin.x;
    const limit = preheatRailRadius(main);
    burner.x = origin.x + Math.max(-limit, Math.min(limit, delta));
    burner.y = origin.y;
    burner.rotation = home.rotation;
    return Math.abs(delta) >= limit * .78;
  }

  function recordPreheatEndpoint(event) {
    if (event.pointerId !== activeBurnerPointer || !activePreheatRail || !activeBurner) return;
    const main = runtime()?.main;
    const rect = main?.canvas?.getBoundingClientRect();
    if (!rect?.width) return;
    const delta = event.clientX - activePreheatStartX;
    const threshold = 18;
    const sides = preheatSides.get(activeBurner);
    if (!sides) return;
    if (delta <= -threshold) sides.left = true;
    if (delta >= threshold) sides.right = true;
  }

  function moveOnPreheatRail(event) {
    recordPreheatEndpoint(event);
    if (event.pointerId !== activeBurnerPointer || !activePreheatRail || !activeBurner) return;
    requestAnimationFrame(() => {
      if (event.pointerId !== activeBurnerPointer || !activePreheatRail || !activeBurner) return;
      const main = runtime()?.main;
      if (main && pointers.has(event.pointerId)) {
        constrainPreheatRail(activeBurner, preheatHomes.get(activeBurner), main);
      }
    });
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
    const heatsReagent = burner => targets && flameBelow(burner.getLightOnPoint(), targets.reagent, scale, 78, 46);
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
      if (resume.sample.collected) collectedOutlet = outlet;
      if (resume.sample.withdrawn) {
        withdrawnOutlet = outlet;
        withdrawnWhileBurning = true;
      }
      if (resume.sample.preheated) warm.forEach(burner => preheatedBurners.add(burner));
      if (resume.sample.heating) warm.forEach(burner => usedBurners.add(burner));
      if (resume.sample.loaded && tube) reagentAdded.add(tube);
    }

    const testingSeal = towel && flumeOutlet && placement.sealed && !warm.length;
    if (testingSeal && gasFlow && checkedForLeaks !== outlet) {
      checkedForLeaks = outlet;
      bubbleUntil = now + 1800;
    }
    const showingBubbles = testingSeal && (gasFlow || now < bubbleUntil);
    if (released && mode === "free" && showingBubbles) pass("leak", {observedBubbles: true});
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
    const reagentBottle = objects.find(item => item.medConfData?.chemical === "KMnO4");
    const canFinishLoading = mode !== "guided" || !reagentBottle?.isOpen;
    if (released && charged && placement.cotton && reagentAdded.has(tube) && !warm.length && canFinishLoading) {
      pass("load", {reagent, unit: "mol"});
    }
    if (released && observed && placement.clamped && !previousClamp && (!charged || !placement.cotton)) {
      error("load", "clamped-before-loading", "固定试管前，请先加入高锰酸钾并在试管口内侧放上棉花。");
    }
    if (released) previousClamp = placement.clamped;
    const secured = charged && placement.clamped && placement.downward && placement.cotton && placement.sealed;
    if (released && secured) pass("secure", placement);
    if (!warm.length) {
      priorTemperature = temperature;
      priorOxygen = source;
    }
    if (activeBurner && activeBurnerPointer !== null && pointers.has(activeBurnerPointer) &&
        activePreheatRail && secured && activeBurner.isBurning) {
      constrainPreheatRail(activeBurner, preheatHomes.get(activeBurner), main);
    }
    const warming = temperature !== null && priorTemperature !== null && temperature - priorTemperature > .15;
    const oxygenReleased = priorOxygen !== null && source - priorOxygen > .015;
    const preheated = warm.some(burner => preheatedBurners.has(burner));
    const guidedHeater = warm.some(burner => preheatedBurners.has(burner) && heatsReagent(burner));
    if (released && heating && secured && (mode === "guided" ? guidedHeater : (warming || oxygenReleased))) {
      pass("heat", {preheated, ...(warming ? {temperature} : {sourceOxygen: source})});
    }

    if (heating && source >= oxygenRich && flumeOutlet && gasFlow) ventingSince ??= now;
    else ventingSince = null;
    if (ventingSince !== null && now - ventingSince >= purgeDuration) purgedOutlet = flumeOutlet;
    if (!warm.length && !collectedOutlet) purgedOutlet = null;

    const bottle = outlet?.currentContainer;
    const waterRemaining = isBottle(bottle) ? water(bottle) : null;
    if (released && isBottle(bottle) && !collectedOutlet) {
      const inverted = Math.cos(bottle.rotation) < -.98;
      if (collecting?.bottle !== bottle) {
        const inFlume = isFlume(bottle.currentContainer) || isFlume(bottle.parent);
        collecting = {bottle, waterAtEntry: waterRemaining,
          lastWater: waterRemaining, lastProgressAt: now,
          purged: heating && purgedOutlet === outlet && inverted && inFlume};
        if (observed && previousVessel !== bottle && !collecting.purged) {
          error("collect", "early-collection", "请把装满水的集气瓶倒置在水槽内，等加热排气后再接入导管。");
        }
      }
      if (collecting.lastWater - waterRemaining >= .025) {
        collecting.lastWater = waterRemaining;
        collecting.lastProgressAt = now;
      }
      if (collecting.purged && collecting.waterAtEntry - waterRemaining > .01 &&
          density(bottle) > .9 && waterRemaining < waterAtBottleMouth) {
        collectedOutlet = outlet;
        pass("collect", {oxygen: density(bottle), water: waterRemaining});
      }
    } else if (!isBottle(bottle)) {
      if (collecting && !collectedOutlet) {
        purgedOutlet = null;
        ventingSince = null;
      }
      collecting = null;
    }
    if (released && observed && heating && !collectedOutlet && isBottle(previousVessel) && previousWet && isDry(outlet)) {
      error("withdraw", "early-withdrawal", "集气还未完成。等瓶内水位下降到瓶口，再移出导管。");
    }
    if (released) {
      previousVessel = bottle;
      previousWet = Boolean(wetOutlet);
    }

    if (stepId === "withdraw" && wetOutlet && bottles.some(item => density(item) > .9 && water(item) < waterAtBottleMouth)) {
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
        error("secure", "heat-before-setup", "开始加热时装置尚未准备好。请检查药品、棉花、试管朝向和气路。");
      } else if (previous && underTube && burner.isBurning && secured &&
          (!previous.burning || !previous.underTube) && !preheatedBurners.has(burner)) {
        error("heat", "skipped-preheat", "请先用外焰在试管中段预热，再移到有药品的一端集中加热。");
      }
      if (burner.isBurning || !usedBurners.has(burner)) continue;
      if (wetOutlet) {
        if (previous?.burning) error("stop", "heat-first", "熄灯时导管仍在水中。收尾时应先移出导管，再熄灭酒精灯。");
      } else if (released && burner.isCovered() && ((withdrawnWhileBurning && isDry(withdrawnOutlet)) ||
          (stepId === "stop" && isDry(outlet)))) {
        pass("stop");
      } else if (previous?.burning && !collectedOutlet) {
        error("stop", "early-stop", "集气尚未完成，请在集气结束并移出导管后再熄灯。");
      }
    }

    const preheatProgress = warm.map(burner => preheatSides.get(burner)).find(Boolean);
    const pendingCollection = !collectedOutlet && collecting?.purged && collecting.bottle === bottle;
    const collectionProgress = pendingCollection ? Math.max(0, Math.min(99, Math.floor(
      100 * (collecting.waterAtEntry - waterRemaining) /
        Math.max(.01, collecting.waterAtEntry - waterAtBottleMouth),
    ))) : null;
    onSample?.({
      leakObserved: checkedForLeaks === outlet && Boolean(outlet) && now >= bubbleUntil,
      leakBubbles: Boolean(showingBubbles),
      preheated,
      preheatLeft: Boolean(preheatProgress?.left),
      preheatRight: Boolean(preheatProgress?.right),
      purged: purgedOutlet === outlet && Boolean(outlet),
      loaded: charged,
      cotton: placement.cotton,
      secured,
      heating,
      collectionWasEarly: Boolean(collecting && !collecting.purged),
      collectionProgress,
      collectionStalled: Boolean(pendingCollection && now - collecting.lastProgressAt >= collectionStallTime),
      collected: Boolean(collectedOutlet),
      withdrawn: Boolean(withdrawnOutlet) || (stepId === "stop" && isDry(outlet)),
    });
    observed = true;
  }

  const down = event => {
    if (!(event.target instanceof HTMLCanvasElement)) return;
    pointers.add(event.pointerId);
    const main = runtime()?.main;
    activeBurner = main ? burnerUnderPointer(main, event) : null;
    activeBurnerPointer = activeBurner ? event.pointerId : null;
    activePreheatStartX = event.clientX;
    activePreheatRail = false;
    if (activeBurner) {
      preheatHomes.set(activeBurner, {
        parent: activeBurner.parent,
        x: activeBurner.x,
        y: activeBurner.y,
        rotation: activeBurner.rotation,
        global: activeBurner.toGlobal({x: 0, y: 0}),
        platform: liftOf(activeBurner),
      });
      if (mode === "guided" && activeBurner.isBurning && !preheatedBurners.has(activeBurner) && main) {
        const objects = main.viewStack.eqChildren;
        const tube = objects.find(item => item.name === "BigTestTube" || item.name === "SmallTestTube");
        const outlet = objects.find(item =>
          (item.name === "GasTailGlassCatheter" || item.name === "GasTailGlassCatheter120") && pipeConnects(tube, item));
        const setup = readyToHeat(tube, outlet);
        const charged = (tube?.medicineData?.solidAry?.KMnO4?.getMol?.() ?? 0) > 1e-8;
        const scale = main.viewStack.scale.x;
        const target = tube && heatingPoints(tube).reagent;
        activePreheatRail = charged && setup.clamped && setup.downward && setup.cotton && setup.sealed &&
          target && flameBelow(activeBurner.getLightOnPoint(), target, scale, 72, 46);
        if (activePreheatRail && !preheatSides.has(activeBurner)) preheatSides.set(activeBurner, {left: false, right: false});
      }
    }
  };
  const up = event => {
    pointers.delete(event.pointerId);
    if (event.pointerId === activeBurnerPointer && activeBurner) {
      const home = preheatHomes.get(activeBurner);
      const burner = activeBurner;
      const main = runtime()?.main;
      const railDrag = activePreheatRail;
      if (railDrag) recordPreheatEndpoint(event);
      if (railDrag) constrainPreheatRail(burner, home, main);
      const sides = preheatSides.get(burner);
      if (railDrag && burner.isBurning && sides?.left && sides?.right) {
        preheatedBurners.add(burner);
      }
      activeBurner = null;
      activeBurnerPointer = null;
      activePreheatRail = false;
      activePreheatStartX = 0;
      if (mode === "guided" && railDrag) {
        setTimeout(() => {
          if (!observing || burner.destroyed) return;
          if (preheatedBurners.has(burner) && home.platform) seatBurnerOnLift(burner, home.platform);
          else restoreBurnerHome(burner, home);
          read();
        }, 0);
      } else {
        read();
      }
    }
  };
  const cancel = event => {
    pointers.delete(event.pointerId);
    if (event.pointerId === activeBurnerPointer && activeBurner) {
      const burner = activeBurner;
      const home = preheatHomes.get(burner);
      const railDrag = activePreheatRail;
      activeBurner = null;
      activeBurnerPointer = null;
      activePreheatRail = false;
      activePreheatStartX = 0;
      if (mode === "guided" && railDrag) {
        setTimeout(() => restoreBurnerHome(burner, home), 0);
      }
    }
  };
  const clear = () => pointers.clear();
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", moveOnPreheatRail, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("blur", clear);
  const timer = setInterval(read, 100);
  read();
  return () => {
    observing = false;
    clearInterval(timer);
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", moveOnPreheatRail, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("blur", clear);
  };
}
