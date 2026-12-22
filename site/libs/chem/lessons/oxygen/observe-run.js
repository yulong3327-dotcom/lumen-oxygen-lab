import {flameBelow, heatingPoints, runtime} from "./nb.js?v=guided-layout-42";
import {steps} from "./steps.js?v=guided-layout-42";

export function observeRun(onEvidence, onSample, {
  mode: initialMode = "guided", currentMode, stepId, resume,
  correctMistakes: initialCorrection, paused, preheatActivity,
} = {}) {
  const getMode = () => currentMode?.() ?? initialMode;
  const shouldCorrect = mode => currentMode ? mode === "guided" : initialCorrection;
  const oxygenRich = .65;
  const purgeDuration = 900;
  const waterAtBottleMouth = 2;
  const collectionStallTime = 18000;
  const completed = new Set(resume?.completed ?? []);
  const burnersSeen = new WeakMap();
  const usedBurners = new WeakSet();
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
  let collectedBottle = null;
  let withdrawnOutlet = null;
  let withdrawnWhileBurning = false;
  let priorTemperature = null;
  let priorOxygen = null;
  let checkedForLeaks = null;
  let bubbleUntil = 0;
  let previousClamp = null;
  let previousVessel = null;
  let previousWet = false;
  let previousSetup;
  let observed = false;
  let swing = null;
  let returning = null;

  function report(id, result, details = {}) {
    const mode = getMode();
    if (stepId && id !== stepId) return;
    if (result === "error" && mode !== "free" && !shouldCorrect(mode)) return;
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

  const intercept = event => {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  };

  function moveBurner(event) {
    if (event.pointerId !== swing?.pointerId) return;
    intercept(event);
    const {burner, canvas, main, startX, x, sides} = swing;
    const width = canvas.getBoundingClientRect().width;
    if (!width || !burner.parent) return;
    const delta = event.clientX - startX;
    const dx = Math.max(-48, Math.min(48, delta)) * main.W / width;
    const origin = burner.parent.toLocal({x: 0, y: 0});
    const displaced = burner.parent.toLocal({x: dx, y: 0});
    burner.x = x + displaced.x - origin.x;
    if (delta <= -18) sides.left = true;
    if (delta >= 18) sides.right = true;
  }

  function returnBurner(complete) {
    const motion = swing;
    swing = null;
    preheatActivity?.(false, motion.pointerId);
    const {burner, x} = motion;
    if (burner.destroyed || !burner.parent) return;
    const finish = () => {
      returning = null;
      delete burner.lumenPreheatReturning;
      if (!observing || burner.destroyed) return;
      burner.x = x;
      if (complete && burner.isBurning && motion.sides.left && motion.sides.right) {
        preheatedBurners.add(burner);
      }
      read();
    };
    if (Math.abs(burner.x - x) < .01) {
      finish();
      return;
    }
    const start = burner.x;
    let lastTime = performance.now();
    let elapsed = 0;
    burner.lumenPreheatReturning = true;
    const tick = now => {
      elapsed += Math.max(0, Math.min(50, now - lastTime));
      lastTime = now;
      const progress = Math.min(1, elapsed / 220);
      burner.x = x + (start - x) * (1 - progress) ** 2;
      if (progress === 1) finish();
      else returning.frame = requestAnimationFrame(tick);
    };
    returning = {burner, frame: requestAnimationFrame(tick)};
  }

  function read() {
    const main = runtime()?.main;
    if (!main || main.isRestoring || paused?.()) return;
    const mode = getMode();
    const correctMistakes = shouldCorrect(mode);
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
      if (resume.sample.collectedBottle) {
        collectedBottle = bottles.find(item => item.getUUID() === resume.sample.collectedBottle);
      }
      if (resume.sample.withdrawn) {
        withdrawnOutlet = outlet;
        withdrawnWhileBurning = true;
      }
      if (resume.sample.preheated) warm.forEach(burner => preheatedBurners.add(burner));
      if (resume.sample.preheatLeft || resume.sample.preheatRight) {
        warm.forEach(burner => preheatSides.set(burner, {
          left: Boolean(resume.sample.preheatLeft), right: Boolean(resume.sample.preheatRight),
        }));
      }
      if (resume.sample.heating) warm.forEach(burner => usedBurners.add(burner));
      if (resume.sample.loaded && tube) reagentAdded.add(tube);
      if (resume.sample.collection && isBottle(outlet.currentContainer)) {
        collecting = {...resume.sample.collection, bottle: outlet.currentContainer, lastProgressAt: now};
      }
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
    if (released && observed && placement.clamped && !previousClamp) {
      if (!charged || !placement.cotton) {
        error("load", "clamped-before-loading", "固定试管前，请先加入高锰酸钾并在试管口内侧放上棉花。");
      } else if (correctMistakes && !placement.sealed) {
        error("secure", "clamped-before-sealing", "固定试管前，请先把带导管的胶塞塞紧试管口。");
      }
    }
    if (released) previousClamp = placement.clamped;
    const secured = (charged || completed.has("heat")) && placement.clamped && placement.downward && placement.cotton && placement.sealed;
    if (released) {
      const currentSetup = {towel: Boolean(towel), flume: Boolean(flumeOutlet), sealed: placement.sealed, secured};
      if (correctMistakes && previousSetup) {
        if (!completed.has("leak") && previousSetup.sealed && !currentSetup.sealed && checkedForLeaks !== outlet) {
          error("leak", "opened-before-leak-test", "还没有完成气密性检查。试管口应先保持密封，把导管口浸入水槽再用热毛巾捂住试管。");
        } else if (!completed.has("leak") && !previousSetup.towel && currentSetup.towel && !currentSetup.flume) {
          error("leak", "warmed-before-immersion", "导管口还没有浸入水槽。先把导管口放入水，再用热毛巾捂住试管，才能观察气泡。");
        } else if (!completed.has("leak") && previousSetup.flume && !currentSetup.flume && checkedForLeaks !== outlet) {
          error("leak", "removed-before-bubbles", "还没有观察到气泡。请先完成气密性检查，再移出导管。");
        } else if (completed.has("secure") && previousSetup.secured && !secured) {
          error("secure", "disturbed-assembly", "试管或气路的位置发生了变化。请保持试管夹紧、管口略向下，胶塞和导管连接完好。");
        }
      }
      previousSetup = currentSetup;
    }
    if (released && secured) pass("secure", placement);
    if (!warm.length) {
      priorTemperature = temperature;
      priorOxygen = source;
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
        if (observed && previousVessel !== bottle && (!collecting.purged ||
            (correctMistakes && !preheated))) {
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
        collectedBottle = bottle;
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

    if (released && collectedBottle && !collectedBottle.destroyed && collectedBottle.isCoverGS &&
        collectedBottle.children?.some(item => item.name === "GlassSheet") &&
        !isFlume(collectedBottle.currentContainer) && !isFlume(collectedBottle.parent) &&
        Math.cos(collectedBottle.rotation) >= .98 && density(collectedBottle) > .9) {
      pass("collect", {oxygen: density(collectedBottle), water: water(collectedBottle), sealed: true, upright: true});
    }

    if (stepId === "withdraw" && wetOutlet && bottles.some(item => density(item) > .9 && water(item) < waterAtBottleMouth)) {
      collectedOutlet ??= wetOutlet;
    }
    if (released && isDry(collectedOutlet) && withdrawnOutlet !== collectedOutlet &&
        (completed.has("collect") || stepId === "withdraw" || stepId === "stop")) {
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
      if (correctMistakes && previous && !previous.burning && burner.isBurning) {
        if (!secured) {
          error("secure", "heat-before-setup", "点灯前，请先装好药品和棉花，塞紧胶塞，并固定好试管。");
        } else if (!underTube) {
          error("heat", "ignited-before-adjusting-lift", "酒精灯的位置还没调好。点燃前先调整升降台，让外焰能对准试管里的药品。");
        }
      } else if (!correctMistakes && previous && underTube && burner.isBurning && !secured && (!previous.burning || !previous.underTube)) {
        error("secure", "heat-before-setup", "开始加热时装置尚未准备好。请检查药品、棉花、试管朝向和气路。");
      } else if (!correctMistakes && previous && underTube && burner.isBurning && secured &&
          (!previous.burning || !previous.underTube) && !preheatedBurners.has(burner)) {
        error("heat", "skipped-preheat", "请先用外焰在试管中段预热，再移到有药品的一端集中加热。");
      }
      if (burner.isBurning || (!correctMistakes && !usedBurners.has(burner))) continue;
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
      collection: pendingCollection ? {purged: true, waterAtEntry: collecting.waterAtEntry, lastWater: collecting.lastWater} : null,
      collectionStalled: Boolean(pendingCollection && now - collecting.lastProgressAt >= collectionStallTime),
      collected: Boolean(collectedOutlet),
      collectedBottle: collectedBottle?.getUUID(),
      withdrawn: Boolean(withdrawnOutlet) || (stepId === "stop" && isDry(outlet)),
    });
    observed = true;
  }

  const down = event => {
    const main = runtime()?.main;
    if (event.target !== main?.canvas || event.button !== 0) return;
    pointers.add(event.pointerId);
    if (getMode() !== "guided" || swing || returning) return;
    const burner = burnerUnderPointer(main, event);
    if (!burner?.isBurning || preheatedBurners.has(burner)) return;
    const objects = main.viewStack.eqChildren;
    const tube = objects.find(item => item.name === "BigTestTube" || item.name === "SmallTestTube");
    const outlet = objects.find(item =>
      (item.name === "GasTailGlassCatheter" || item.name === "GasTailGlassCatheter120") && pipeConnects(tube, item));
    const setup = readyToHeat(tube, outlet);
    const charged = (tube?.medicineData?.solidAry?.KMnO4?.getMol?.() ?? 0) > 1e-8;
    const target = tube && heatingPoints(tube).reagent;
    if (!charged || !setup.clamped || !setup.downward || !setup.cotton || !setup.sealed ||
        !target || !flameBelow(burner.getLightOnPoint(), target, main.viewStack.scale.x, 72, 46)) return;
    const sides = preheatSides.get(burner) ?? {left: false, right: false};
    preheatSides.set(burner, sides);
    // Leave the burner attached to the lift so the general equipment drag cannot move it too.
    swing = {burner, sides, main, canvas: main.canvas, pointerId: event.pointerId,
      x: burner.x, startX: event.clientX};
    preheatActivity?.(true, event.pointerId);
    main.canvas.setPointerCapture(event.pointerId);
    intercept(event);
  };
  const nativeStart = event => {
    if (swing && event.target === swing.canvas) intercept(event);
  };
  function igniteAtDrop() {
    const main = runtime()?.main;
    if (!main || main.isRestoring || paused?.()) return;
    const items = main.viewStack.eqChildren;
    const match = items.find(item => item.name === "MatchStick" && item.isDragging && item.checkIsFire?.());
    if (!match) return;
    const tip = match.getLightOnPoint();
    const radius = 42 * main.viewStack.scale.x;
    const burner = items.find(item => {
      if (item.name !== "AlcoholBurner" || item.isBurning || item.isCovered() || item.addedTowel) return false;
      const wick = item.getLightOnPoint();
      return Math.hypot(wick.x - tip.x, wick.y - tip.y) <= radius;
    });
    if (burner) {
      burner.lightOn();
      match.lightOff();
    }
  }
  const up = event => {
    const onBench = pointers.delete(event.pointerId);
    if (event.pointerId !== swing?.pointerId) {
      // Check contact before NB and the workbench can move the match to a free spot.
      if (onBench && !pointers.size) igniteAtDrop();
      return;
    }
    moveBurner(event);
    returnBurner(true);
  };
  const cancel = event => {
    pointers.delete(event.pointerId);
    if (event.pointerId !== swing?.pointerId) return;
    intercept(event);
    returnBurner(false);
  };
  const clear = () => {
    pointers.clear();
    if (swing) returnBurner(false);
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("touchstart", nativeStart, {capture: true, passive: false});
  window.addEventListener("mousedown", nativeStart, true);
  window.addEventListener("pointermove", moveBurner, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("blur", clear);
  const timer = setInterval(read, 100);
  read();
  return () => {
    observing = false;
    clearInterval(timer);
    if (returning) {
      cancelAnimationFrame(returning.frame);
      delete returning.burner.lumenPreheatReturning;
    }
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("touchstart", nativeStart, true);
    window.removeEventListener("mousedown", nativeStart, true);
    window.removeEventListener("pointermove", moveBurner, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("blur", clear);
  };
}
