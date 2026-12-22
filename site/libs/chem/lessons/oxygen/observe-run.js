import {bottleOnTabletop, consumeMatch, heatingPoints, runtime} from "./nb.js?v=guided-layout-54";
import {flameBelow} from "./heating-geometry.js?v=guided-layout-54";
import {collectionReminder, steps} from "./steps.js?v=guided-layout-54";

export function observeRun(onEvidence, onSample, {
  mode: initialMode = "guided", currentMode, stepId, resume,
  paused, preheatActivity,
} = {}) {
  const getMode = () => currentMode?.() ?? initialMode;
  const oxygenRich = .65;
  const purgeDuration = 1500;
  const waterAtBottleMouth = 2;
  const collectionStallTime = 18000;
  const completed = new Set(resume?.completed ?? []);
  const burnersSeen = new WeakMap();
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
  let checkedForLeaks = null;
  let loadedWithPaper = resume?.operations?.includes("load-insert-paper") ?? false;
  let waitingForLeakBubbles = null;
  let bubbleUntil = 0;
  let previousClamp = null;
  let previousVessel = null;
  let previousWet = false;
  let previousCollectionBottle;
  let previousSetup;
  let observed = false;
  let swing = null;
  let returning = null;

  function report(id, result, details = {}) {
    const mode = getMode();
    if (stepId && id !== stepId) return;
    if (result === "error" && stepId) return;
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
  const bottleInFlume = bottle => isFlume(bottle.currentContainer) || isFlume(bottle.parent);
  const bottleSealed = bottle => bottle.isCoverGS && !bottle.openArea &&
    bottle.children?.some(item => item.name === "GlassSheet");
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
    const {burner, canvas, main, startX, startY, x, y} = swing;
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height || !burner.parent) return;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;
    const dx = Math.max(-48, Math.min(48, deltaX)) * main.W / width;
    const dy = Math.max(-14, Math.min(14, deltaY)) * main.H / height;
    const origin = burner.parent.toLocal({x: 0, y: 0});
    const displaced = burner.parent.toLocal({x: dx, y: dy});
    burner.x = x + displaced.x - origin.x;
    burner.y = y + displaced.y - origin.y;
    if (Math.hypot(deltaX, deltaY) >= 8) swing.moved = true;
  }

  function returnBurner(complete) {
    const motion = swing;
    swing = null;
    preheatActivity?.(false, motion.pointerId);
    const {burner, x, y} = motion;
    if (burner.destroyed || !burner.parent) return;
    const finish = () => {
      returning = null;
      delete burner.lumenPreheatReturning;
      if (!observing || burner.destroyed) return;
      burner.x = x;
      burner.y = y;
      if (complete && burner.isBurning && motion.moved) {
        preheatedBurners.add(burner);
      }
      read();
    };
    if (Math.hypot(burner.x - x, burner.y - y) < .01) {
      finish();
      return;
    }
    const {x: startX, y: startY} = burner;
    let lastTime = performance.now();
    let elapsed = 0;
    burner.lumenPreheatReturning = true;
    const tick = now => {
      elapsed += Math.max(0, Math.min(50, now - lastTime));
      lastTime = now;
      const progress = Math.min(1, elapsed / 220);
      burner.x = x + (startX - x) * (1 - progress) ** 2;
      burner.y = y + (startY - y) * (1 - progress) ** 2;
      if (progress === 1) finish();
      else returning.frame = requestAnimationFrame(tick);
    };
    returning = {burner, frame: requestAnimationFrame(tick)};
  }

  function read() {
    const main = runtime()?.main;
    if (!main || main.isRestoring || paused?.()) return;
    const objects = main.viewStack.eqChildren;
    const bottles = objects.filter(isBottle);
    const outlets = objects.filter(item => item.name === "GasTailGlassCatheter" || item.name === "GasTailGlassCatheter120");
    const burners = objects.filter(item => item.name === "AlcoholBurner");
    const tube = objects.find(item => item.name === "BigTestTube" || item.name === "SmallTestTube");
    const outlet = outlets.find(item => pipeConnects(tube, item)) ?? outlets[0];
    const flumeOutlet = outlet && isFlume(outlet.currentContainer) && inWater(outlet) ? outlet : null;
    const wetOutlet = outlet && (inWater(outlet) || isBottle(outlet.currentContainer)) ? outlet : null;
    const towelAttached = tube && objects.find(item => item.name === "HotTowel" && item.currentContainer === tube);
    const towel = towelAttached?.canHeat ? towelAttached : null;
    const warm = burners.filter(item => item.isBurning);
    const scale = main.viewStack.scale.x;
    const targets = tube && heatingPoints(tube);
    const heatsReagent = burner => targets && flameBelow(burner.getLightOnPoint(), targets.reagent, scale);
    const heating = warm.some(heatsReagent);
    const temperature = tube?.medicineData?.temp ?? null;
    const placement = readyToHeat(tube, outlet);
    const source = density(tube);
    const now = performance.now();
    const released = pointers.size === 0;
    const effect = outlet?.bubbleParticle;
    const gasFlow = Boolean(effect && !effect.particleRemoved);
    const bubbling = gasFlow && effect.mol > 1e-8 && !effect.lostBubbleCount;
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
      if (resume.sample.loaded && tube) reagentAdded.add(tube);
      if (resume.sample.collection && isBottle(outlet.currentContainer)) {
        collecting = {...resume.sample.collection, bottle: outlet.currentContainer, lastProgressAt: now};
      }
    }

    const checkingSeal = towelAttached && flumeOutlet && placement.sealed && !warm.length;
    const testingSeal = towel && checkingSeal;
    if (checkingSeal) waitingForLeakBubbles ??= now;
    else waitingForLeakBubbles = null;
    if (testingSeal && gasFlow && checkedForLeaks !== outlet) {
      checkedForLeaks = outlet;
      bubbleUntil = now + 1800;
    }
    const showingBubbles = testingSeal && (gasFlow || now < bubbleUntil);
    if (released && checkedForLeaks === outlet && !towelAttached && isDry(outlet)) {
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
    if (released && charged && placement.cotton && reagentAdded.has(tube) && !warm.length) {
      pass("load", {reagent, unit: "mol"});
    }
    if (released && observed && placement.clamped && !previousClamp) {
      if (!charged || !placement.cotton) {
        error("load", "clamped-before-loading", "固定试管前，请先加入高锰酸钾并在试管口内侧放上棉花。");
      } else if (!placement.sealed) {
        error("secure", "clamped-before-sealing", "固定试管前，请先把带导管的胶塞塞紧试管口。");
      }
    }
    if (released) previousClamp = placement.clamped;
    const secured = (charged || completed.has("heat")) && placement.clamped && placement.downward && placement.cotton && placement.sealed;
    if (released) {
      const currentSetup = {towel: Boolean(towel), flume: Boolean(flumeOutlet), sealed: placement.sealed, secured};
      if (previousSetup) {
        const diagnoseLeakOrder = getMode() === "free" && !completed.has("leak");
        if (diagnoseLeakOrder && previousSetup.sealed && !currentSetup.sealed && checkedForLeaks !== outlet) {
          error("leak", "opened-before-leak-test", "还没有完成气密性检查。试管口应先保持密封，把导管口浸入水槽再用热毛巾捂住试管。");
        } else if (diagnoseLeakOrder && !previousSetup.towel && currentSetup.towel && !currentSetup.flume) {
          error("leak", "warmed-before-immersion", "导管口还没有浸入水槽。先把导管口放入水，再用热毛巾捂住试管，才能观察气泡。");
        } else if (diagnoseLeakOrder && previousSetup.flume && isDry(outlet) && checkedForLeaks !== outlet) {
          error("leak", "removed-before-bubbles", "还没有观察到气泡。请先完成气密性检查，再移出导管。");
        } else if (completed.has("secure") && previousSetup.secured && !secured) {
          error("secure", "disturbed-assembly", "试管或气路的位置发生了变化。请保持试管夹紧、管口略向下，胶塞和导管连接完好。");
        }
      }
      previousSetup = currentSetup;
    }
    if (released && secured) pass("secure", placement);
    if (!warm.length) priorTemperature = temperature;
    const warming = temperature !== null && priorTemperature !== null && temperature - priorTemperature > .15;
    const preheated = warm.some(burner => preheatedBurners.has(burner));
    if (released && secured && preheated) {
      pass("heat", {preheated, ...(warming ? {temperature} : {sourceOxygen: source})});
    }

    if (flumeOutlet && heating && source >= oxygenRich && bubbling) {
      ventingSince ??= now;
      if (now - ventingSince >= purgeDuration) purgedOutlet = flumeOutlet;
    } else {
      ventingSince = null;
      if (released && flumeOutlet) purgedOutlet = null;
    }
    if (!warm.length && !collectedOutlet) purgedOutlet = null;

    const bottle = outlet?.currentContainer;
    const waterRemaining = isBottle(bottle) ? water(bottle) : null;
    const activeBottle = collecting?.purged && !collectedOutlet ? collecting.bottle : null;
    const stalled = activeBottle && now - collecting.lastProgressAt >= collectionStallTime;
    let collectionInterrupted = false;
    if (released && activeBottle) {
      const inPosition = bottleInFlume(activeBottle) && Math.cos(activeBottle.rotation) < -.98;
      const sealed = bottleSealed(activeBottle);
      if (!inPosition && !collecting.positionLost) {
        collectionInterrupted = true;
        error("collect", "bottle-moved-before-full", "集气瓶还未集满。请让瓶口朝下并留在水中，等瓶内水位降到瓶口再取瓶。");
      } else if (sealed && !collecting.sealedEarly) {
        collectionInterrupted = true;
        error("collect", "sealed-before-full", "集气瓶还未集满。请等瓶内水位降到瓶口，再将导管口移到瓶口旁的水中，用玻璃片盖严瓶口。");
      } else if (bottle !== activeBottle && inPosition && !sealed && !stalled) {
        collectionInterrupted = true;
        error("collect", "outlet-moved-before-full", `导管口已移出集气瓶，瓶内的水还未排完。请把导管口移到瓶口旁的水中。${collectionReminder}`);
      }
      collecting.positionLost = !inPosition;
      collecting.sealedEarly = sealed;
    }
    if (released && isBottle(bottle) && !collectedOutlet) {
      const inverted = Math.cos(bottle.rotation) < -.98;
      if (collecting?.bottle !== bottle) {
        let issue;
        if (!inverted || !bottleInFlume(bottle)) {
          issue = ["bottle-position", "集气瓶的瓶口需要朝下并浸在水槽里。调整好后再把导管口伸入瓶口。"];
        } else if (!preheated) {
          issue = ["collection-before-preheat", `导管口提前伸进了集气瓶。请先在「点」这一步完成预热，再把导管口放在瓶口旁的水中排气。${collectionReminder}`];
        } else if (!heating) {
          issue = ["collection-before-heating", `导管口提前伸进了集气瓶。请先让试管内的药品受热，再把导管口移到瓶口旁的水中排气。${collectionReminder}`];
        } else if (purgedOutlet !== outlet) {
          issue = ["collection-before-purge", `导管口提前伸进了集气瓶。请先把导管口移到瓶口旁的水中。${collectionReminder}`];
        }
        collecting = {bottle, waterAtEntry: waterRemaining,
          lastWater: waterRemaining, lastProgressAt: now,
          purged: !issue};
        if (observed && previousVessel !== bottle && issue) {
          error("collect", ...issue);
        }
      }
      if (collecting.lastWater - waterRemaining >= .025) {
        collecting.lastWater = waterRemaining;
        collecting.lastProgressAt = now;
      }
      if (collecting.purged && !collecting.positionLost && !collecting.sealedEarly && collecting.waterAtEntry - waterRemaining > .01 &&
          density(bottle) > .9 && waterRemaining < waterAtBottleMouth) {
        collectedOutlet = outlet;
        collectedBottle = bottle;
      }
    } else if (released && !isBottle(bottle)) {
      if (collecting && !collectedOutlet) {
        purgedOutlet = null;
        ventingSince = null;
      }
      collecting = null;
    }
    const justWithdrew = released && observed && previousWet && isDry(outlet);
    const bottlePlaced = Boolean(collectedBottle && !collectedBottle.destroyed &&
      bottleSealed(collectedBottle) && !bottleInFlume(collectedBottle) &&
      Math.cos(collectedBottle.rotation) >= .98 && bottleOnTabletop(main, collectedBottle) && density(collectedBottle) > .9);
    if (justWithdrew && !stepId && collectedBottle && !bottlePlaced) {
      error("withdraw", "withdraw-before-bottle-placed", "请先用玻璃片盖好集气瓶，把它取出并正放在台面上，再把导管口移出水面。");
    } else if (justWithdrew && !collectionInterrupted && heating && !collectedOutlet && (isBottle(previousVessel) || completed.has("heat"))) {
      error("withdraw", "early-withdrawal", isBottle(previousVessel)
        ? "集气还未完成。请等瓶内水位下降到瓶口，再把导管口移到瓶口旁的水中。"
        : "排水集气还没完成。请把导管口留在水中，排气后再移入倒扣的集气瓶。");
    }
    if (released) {
      previousVessel = bottle;
      previousWet = Boolean(wetOutlet);
    }

    if (released && collectedBottle && !collectedBottle.destroyed) {
      const sealed = bottleSealed(collectedBottle);
      const inFlume = bottleInFlume(collectedBottle);
      if (previousCollectionBottle?.inFlume && !inFlume && !sealed) {
        error("collect", "lifted-before-sealing", "集气瓶离开水槽前，请先用玻璃片盖严瓶口，以免氧气逸出。");
      } else if (previousCollectionBottle?.sealed && !sealed && !inFlume && !completed.has("stop")) {
        error("collect", "opened-collected-bottle", "玻璃片移开后氧气会逸出，请保持集气瓶封好。");
      }
      previousCollectionBottle = {sealed, inFlume};
      if (bottlePlaced) {
        pass("collect", {oxygen: density(collectedBottle), water: water(collectedBottle), sealed: true, upright: true});
      }
    }

    if (stepId === "withdraw" && wetOutlet && bottles.some(item => density(item) > .9 && water(item) < waterAtBottleMouth)) {
      collectedOutlet ??= wetOutlet;
    }
    if (released && isDry(collectedOutlet) && withdrawnOutlet !== collectedOutlet &&
        ((bottlePlaced && justWithdrew) || stepId === "withdraw" || stepId === "stop")) {
      withdrawnOutlet = collectedOutlet;
      withdrawnWhileBurning = warm.length > 0;
      if (withdrawnWhileBurning) pass("withdraw");
    } else if (withdrawnOutlet && !isDry(withdrawnOutlet)) {
      withdrawnOutlet = null;
      withdrawnWhileBurning = false;
    }

    for (const burner of released ? burners : []) {
      const previous = burnersSeen.get(burner);
      const underTube = heatsReagent(burner);
      burnersSeen.set(burner, {burning: burner.isBurning, underTube});
      if (previous && !previous.burning && burner.isBurning) {
        if (!secured) {
          error("secure", "heat-before-setup", "点灯前，请先装好药品和棉花，塞紧胶塞，并固定好试管。");
        } else if (!underTube) {
          error("heat", "ignited-before-adjusting-lift", "点灯前请调整升降台或酒精灯，让火焰对准试管底部。");
        }
      } else if (previous?.burning && burner.isBurning && underTube && !previous.underTube && !secured) {
        error("secure", "heat-before-setup", "开始加热前，请检查药品、棉花、试管朝向和气路。");
      } else if (previous?.underTube && burner.isBurning && !heating && collecting?.purged && !collectedOutlet && getMode() !== "guided") {
        error("collect", "heating-interrupted-during-collection", "集气还未完成，酒精灯的外焰已离开加热位置。请恢复加热，观察瓶内水位。");
      }
      if (burner.isBurning) continue;
      if (wetOutlet) {
        if (previous?.burning) error("stop", "heat-first", "熄灯时导管仍在水中。收尾时应先移出导管，再熄灭酒精灯。");
      } else if (burner.isCovered() && ((withdrawnWhileBurning && isDry(withdrawnOutlet)) ||
          (stepId === "stop" && isDry(outlet)))) {
        pass("stop");
      } else if (previous?.burning && !collectedOutlet) {
        error("stop", "early-stop", "集气尚未完成，请在集气结束并移出导管后再熄灯。");
      } else if (previous?.burning && !completed.has("withdraw")) {
        error("stop", "stop-before-withdrawal", "请先把盖好的集气瓶正放在台面上，再把导管口移出水面，最后熄灯。");
      }
    }

    const pendingCollection = !collectedOutlet && collecting?.purged && collecting.bottle === bottle;
    const collectionProgress = pendingCollection ? Math.max(0, Math.min(99, Math.floor(
      100 * (collecting.waterAtEntry - waterRemaining) /
        Math.max(.01, collecting.waterAtEntry - waterAtBottleMouth),
    ))) : null;
    // Give the checklist physical evidence from settled operations. The workbench
    // keeps completed actions across later moves and restores them on undo.
    const operations = [];
    if (released) {
      const done = (id, confirmed) => { if (confirmed) operations.push(id); };
      const leakTested = Boolean(outlet && checkedForLeaks === outlet);
      if (!completed.has("heat")) {
        done("check-immerse", (flumeOutlet && placement.sealed) || leakTested);
        done("check-bubbles", leakTested);
        done("check-remove-towel", leakTested && !towelAttached);
        done("check-remove-outlet", leakTested && !towelAttached && isDry(outlet));
      }
      if (completed.has("leak") && !completed.has("secure")) {
        const spoon = objects.find(item => item.name === "LabSpoon");
        const paper = objects.find(item => item.name === "PaperChannel");
        const jar = objects.find(item => item.medConfData?.chemical === "KMnO4");
        const paperInTube = paper?.ifPlugIn && paper.hitTube === tube;
        done("load-unplug", tube?.isOpen === true);
        done("load-horizontal", tube?.isOpen && Math.abs(tube.rotation - Math.PI / 2) <= .05);
        done("load-open-reagent", jar?.isOpen);
        done("load-scoop", spoon?.medicineAmount > 0);
        done("load-fill-paper", paper?.medicineAmount > 0);
        if (charged && paperInTube && !paper.lumenLoading && Math.cos(tube.rotation) >= .998) {
          loadedWithPaper = true;
          done("load-insert-paper", true);
        }
        done("load-remove-paper", charged && loadedWithPaper && paper && !paperInTube && !paper.lumenLoading);
        done("load-cotton", charged && placement.cotton);
      }
      if (charged && placement.cotton) {
        done("setup-plug", placement.sealed);
        done("setup-clamp", placement.sealed && placement.clamped);
        done("setup-tilt", secured);
      }
      if (secured) {
        const aligned = burners.find(heatsReagent);
        done("heat-align", aligned);
        done("heat-uncap", aligned && !aligned.isCovered?.());
        done("heat-match", objects.some(item => item.name === "MatchStick" && item.checkIsFire?.()));
        done("heat-ignite", heating);
        done("heat-preheat", preheated);
      }
      if (preheated || collectedBottle) {
        const sealed = collectedBottle && bottleSealed(collectedBottle);
        const lifted = sealed && !bottleInFlume(collectedBottle);
        done("collect-immerse", flumeOutlet);
        done("collect-purge", outlet && purgedOutlet === outlet);
        done("collect-enter", collecting?.purged || collectedOutlet);
        done("collect-full", collectedOutlet);
        done("collect-clear-mouth", collectedOutlet && flumeOutlet);
        done("collect-seal", sealed);
        done("collect-lift", lifted);
        done("collect-upright", bottlePlaced);
      }
      const withdrawnSafely = withdrawnWhileBurning && isDry(withdrawnOutlet);
      done("withdraw-outlet", withdrawnSafely);
      done("stop-flame", withdrawnSafely && burners.some(burner => !burner.isBurning && burner.isCovered?.()));
    }
    onSample?.({
      operations,
      leakObserved: checkedForLeaks === outlet && Boolean(outlet) && now >= bubbleUntil,
      leakBubbles: Boolean(showingBubbles),
      retryLeakTowel: waitingForLeakBubbles !== null && checkedForLeaks !== outlet &&
        now - waitingForLeakBubbles >= 4500,
      preheated,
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
      bottlePlaced,
      withdrawn: Boolean(withdrawnOutlet) || (stepId === "stop" && isDry(outlet)),
    });
    observed = true;
  }

  const down = event => {
    const main = runtime()?.main;
    if (event.target !== main?.canvas || event.button !== 0) return;
    pointers.add(event.pointerId);
    if (swing || returning) return;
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
        !target || !flameBelow(burner.getLightOnPoint(), target, main.viewStack.scale.x)) return;
    // Keep the burner in its current mount during the short preheating motion.
    swing = {burner, moved: false, main, canvas: main.canvas, pointerId: event.pointerId,
      x: burner.x, y: burner.y, startX: event.clientX, startY: event.clientY};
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
      if (burner.isBurning) consumeMatch(match);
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
  document.addEventListener("pointerdown", down, true);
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
    document.removeEventListener("pointerdown", down, true);
    window.removeEventListener("touchstart", nativeStart, true);
    window.removeEventListener("mousedown", nativeStart, true);
    window.removeEventListener("pointermove", moveBurner, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("blur", clear);
  };
}
