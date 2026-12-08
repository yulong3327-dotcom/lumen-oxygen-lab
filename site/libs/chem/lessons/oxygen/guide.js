"use strict";

(() => {
  const zone = document.querySelector("#lumen-canvas-zone");
  const canvas = () => document.querySelector("canvas");
  const {heatingPoints, flameBelow, flameGap, liftOf, tubeTilt} = window.LumenNB;
  const position = (item, x = 0, y = 0) => item?.toGlobal?.({x, y});
  const center = (item, x = .5, y = .5) => {
    const bounds = item?.getBounds?.();
    return bounds && {x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y};
  };
  const point = (x, y) => ({x, y});
  const offset = (from, x, y) => from && point(from.x + x, from.y + y);
  const translatedGrab = (grab, contact, target) =>
    grab && contact && target && offset(grab, target.x - contact.x, target.y - contact.y);
  const wait = (id, label) => ({id, kind: "wait", text: label});
  const tap = (id, label, from, item) => ({id, kind: "tap", text: label, from, focus: item?.getBounds?.()});
  const drag = (id, label, from, to, focus, destination) =>
    ({id, kind: "drag", text: label, from, to, focus, destination});

  function hitPoint(main, item, preferred = center(item)) {
    if (!item || !preferred) return null;
    const interaction = main.renderer?.plugins?.interaction;
    if (!interaction) return preferred;
    function hits(candidate) {
      if (!candidate) return false;
      let hit = interaction.hitTest(new window.PIXI.Point(candidate.x, candidate.y), main);
      while (hit && hit !== main) {
        if (hit === item) return true;
        hit = hit.parent;
      }
      return false;
    }
    if (hits(preferred)) return preferred;
    const candidates = [.2, .35, .5, .65, .8].flatMap(x =>
      [.2, .35, .5, .65, .8].map(y => center(item, x, y)));
    candidates.sort((a, b) =>
      Math.hypot(a.x - preferred.x, a.y - preferred.y) - Math.hypot(b.x - preferred.x, b.y - preferred.y));
    return candidates.find(hits) ?? null;
  }

  function equipment(main) {
    const objects = main.viewStack.eqChildren;
    const find = (...names) => objects.find(item => names.includes(item.name));
    return {
      burner: find("AlcoholBurner"),
      platform: find("ElevatorPlatform"),
      tube: find("BigTestTube", "SmallTestTube"),
      flume: find("Flume"),
      outlet: find("GasTailGlassCatheter", "GasTailGlassCatheter120"),
      bottles: objects.filter(item => item.name === "GasCollectingBottle"),
      plate: find("GlassSheet"),
      stick: find("WoodenStick"),
      match: find("Match"),
      towel: find("HotTowel"),
      plug: find("NonPorousRubberPlugBig"),
      cotton: find("Cotton"),
      clamp: find("IronClamp"),
      spoon: find("LabSpoon"),
      paper: find("PaperChannel"),
      chemical: objects.find(item => item.medConfData?.chemical === "KMnO4"),
      matchStick: objects.find(item => item.name === "MatchStick" && item.checkIsFire?.()),
    };
  }

  function place(main, item, contact, target, preferred = center(item)) {
    const from = hitPoint(main, item, preferred);
    return [from, translatedGrab(from, contact, target), item?.getBounds?.(), target];
  }

  function remove(main, item, preferred, dx, dy) {
    const from = hitPoint(main, item, preferred);
    return [from, offset(from, dx, dy), item?.getBounds?.()];
  }

  const gas = bottle => bottle?.getGasDensity?.("O2") ?? 0;
  const isInverted = bottle => bottle && Math.cos(bottle.rotation) < -.98;
  const wet = vessel => vessel?.name === "Flume" || vessel?.parent?.name === "Flume";
  const outletGrab = outlet => position(outlet, 12, 162);

  const tubeMouth = tube => tube.getPutMedicinePoint();
  const cottonIn = (tube, cotton) => cotton?.currentContainer === tube || cotton?.parent === tube || tube.addCotton;
  const drugAmount = tube => tube.medicineData?.solidAry?.KMnO4?.getMol?.() ?? 0;
  const supportOf = item => {
    for (let parent = item.parent; parent; parent = parent.parent) {
      if (parent.name === "IronClamp") return parent;
    }
  };
  function immerseCue(main, {outlet, flume}, id, label) {
    const target = position(flume, 210, 190);
    return drag(id, label, ...place(main, outlet, position(outlet.dripArea), target, outletGrab(outlet)));
  }

  function plugCue(main, {plug, tube}) {
    const target = tubeMouth(tube);
    return drag("seal-tube", "把带导管的胶塞塞紧试管口",
      ...place(main, plug, center(plug.bg), target, center(plug.bg)));
  }

  function leakCue(main, items, sample, scale) {
    const {towel, tube, outlet} = items;
    if (sample.leakObserved) {
      if (towel?.currentContainer === tube) {
        return drag("remove-towel", "看到导管口冒泡后，把热毛巾移回台面",
          ...remove(main, towel, center(towel), 310 * scale, 15 * scale));
      }
      if (wet(outlet.currentContainer) || wet(outlet.parent)) {
        return drag("raise-check-tube", "把导管口移出水面，结束气密性检查",
          ...remove(main, outlet, outletGrab(outlet), -295 * scale, -170 * scale));
      }
      return wait("leak-checked", "已观察到气泡，气密性检查完成");
    }
    if (!tube.currentPlug && items.plug) return plugCue(main, items);
    if (!wet(outlet.currentContainer)) return immerseCue(main, items, "leak-water", "把导管口浸入水槽");
    if (towel?.currentContainer === tube) return wait("leak-bubbles",
      sample.leakBubbles ? "导管口正在冒泡，观察气泡从水中升起" : "观察导管口是否冒出气泡");
    return drag("wrap-towel", "用热毛巾捂住试管，观察导管口",
      ...place(main, towel, center(towel), center(tube, .5, .62)));
  }

  function loadCue(main, items, scale) {
    const {tube, towel, outlet, plug, cotton, spoon, paper, chemical} = items;
    if (towel?.currentContainer === tube) {
      return drag("remove-towel", "移开热毛巾", ...remove(main, towel, center(towel), 310 * scale, 15 * scale));
    }
    if (wet(outlet.currentContainer)) {
      return drag("raise-check-tube", "把导管口移出水面", ...remove(main, outlet, outletGrab(outlet), -330 * scale, -210 * scale));
    }
    if (tube.currentPlug === plug) {
      return drag("open-tube", "拔下试管口的胶塞", ...remove(main, plug, center(plug.bg), 42 * scale, -340 * scale));
    }
    const amount = drugAmount(tube);
    if (spoon && window.TweenMax?.isTweening(spoon)) {
      return wait("moving-powder", "观察药匙里的药品");
    }
    if (paper?.ifPlugIn && paper.hitTube === tube && paper.medicineAmount === 0) {
      const mouth = tubeMouth(tube);
      const from = hitPoint(main, paper);
      const base = position(tube, 0, 265);
      const direction = Math.atan2(mouth.y - base.y, mouth.x - base.x);
      return drag("remove-paper", "握住露在外面的纸槽，沿试管口抽出",
        from, offset(from, Math.cos(direction) * 550 * scale, Math.sin(direction) * 550 * scale), paper.getBounds());
    }
    if (!(amount > 0)) {
      if (paper?.medicineAmount > 0) {
        if (paper.ifPlugIn) return wait("empty-paper", "观察纸槽里的药品滑进试管");
        return drag("insert-paper", "握住纸槽，把装有药品的一端送到试管口",
          ...place(main, paper, paper.getSpoonPourInfo().p0, position(tube, 0, -227), position(paper, 490, -20)));
      }
      if (!spoon || !chemical) return wait("restore-loading-tools", "请补齐高锰酸钾和药匙，或重置台面");
      if (!(spoon.medicineAmount > 0) && !chemical.isOpen && chemical.head) {
        return drag("open-powder", "移开高锰酸钾试剂瓶的瓶塞",
          ...remove(main, chemical.head, center(chemical.head), 165 * scale, -105 * scale));
      }
      if (!(spoon?.medicineAmount > 0)) {
        return drag("take-powder", "用药匙从试剂瓶取高锰酸钾",
          ...place(main, spoon, position(spoon), center(chemical), position(spoon, 425, 0)));
      }
      if (paper) {
        return drag("fill-paper", "把药匙里的高锰酸钾倒进纸槽",
          ...place(main, spoon, position(spoon), paper.getSpoonPourInfo().p0, position(spoon, 470, 0)));
      }
      return drag("add-powder", "把药匙移到试管口，将高锰酸钾送进试管",
        ...place(main, spoon, position(spoon), position(tube, 0, -125), position(spoon, 470, 0)));
    }
    if (cotton && !cottonIn(tube, cotton)) {
      return drag("add-cotton", "把棉花放在试管口内侧",
        ...place(main, cotton, center(cotton), position(tube, 0, -220)));
    }
    return wait("loaded", "观察药品与棉花在试管里的位置");
  }

  function secureCue(main, items) {
    const {tube, clamp, plug} = items;
    if (!supportOf(tube) && clamp) {
      const jaws = center(clamp.clamp ?? clamp, .5, .57);
      return drag("clamp-tube", "把试管拖进铁夹，固定在铁架台上",
        ...place(main, tube, position(tube), jaws, center(tube, .5, .72)));
    }
    const dial = clamp?.ClampRotateButton;
    if (dial && Math.abs(clamp.clamp.rotation - tubeTilt) > .001) {
      if (!dial.lumenSnapping) {
        const nativeSnap = dial.getAdsorbedAngle;
        dial.getAdsorbedAngle = function (angle) {
          const delta = Math.atan2(Math.sin(angle - tubeTilt), Math.cos(angle - tubeTilt));
          return Math.abs(delta) < 12 * Math.PI / 180 ? tubeTilt : nativeSnap.call(this, angle);
        };
        dial.lumenSnapping = true;
      }
      dial.showButton();
      const rotate = dial.button;
      const radius = clamp.BUTTONDISTANCE;
      const pivot = clamp.clamp;
      const target = position(clamp, pivot.x + Math.sin(tubeTilt) * radius, pivot.y - Math.cos(tubeTilt) * radius);
      const handle = position(rotate);
      const from = hitPoint(main, rotate, handle);
      const size = 66 * main.viewStack.scale.x;
      const focus = {x: handle.x - size / 2, y: handle.y - size / 2, width: size, height: size};
      return drag("tilt-tube", "拖动铁夹的旋转手柄，让试管口略向下倾斜", from, target, focus);
    }
    dial?.hideButton();
    if (tube.currentPlug !== plug && plug) return plugCue(main, items);
    return wait("check-setup", "观察试管口略向下倾斜，确认装置稳固");
  }

  function collectStageCue(main, items, sample, scale) {
    return heatCue(main, items, sample, scale) ?? collectCue(main, items, sample);
  }

  function heatCue(main, {burner, platform, tube}, sample, scale) {
    const wick = burner.getLightOnPoint();
    if (!platform) return wait("find-lift", "从器材库添加升降台");
    if (!liftOf(burner)) {
      return drag("mount-burner", "把酒精灯放到升降台的台面上",
        ...place(main, burner, position(burner, 0, 110), position(platform.topUp, 0, -25), position(burner, 0, 45)));
    }
    if (burner.isCovered()) {
      return drag("uncap", "拿开酒精灯的灯帽", ...remove(main, burner.head, center(burner.head), 200 * scale, -85 * scale));
    }
    const points = heatingPoints(tube);
    const target = sample.preheated ? points.reagent : points.preheat;
    if (Math.abs(wick.x - target.x) > 38 * scale) {
      const label = sample.preheated ? "拖动升降台底座，把火焰移到药品下方" : "拖动升降台底座，把酒精灯移到试管中段下方";
      const grip = platform.lumenBaseGrip ?? platform;
      return drag("slide-lift", label, ...remove(main, grip, center(grip), target.x - wick.x, 0));
    }
    if (!flameBelow(wick, target, scale, 38)) {
      const knob = platform.rotateAxleControl;
      const from = hitPoint(main, knob, position(knob));
      const travel = target.y + flameGap * scale - wick.y;
      const label = travel < 0 ? "向上拖升降台摇柄，使火焰外焰对准试管" : "向下拖升降台摇柄，给火焰外焰留出距离";
      return drag("adjust-lift", label, from, offset(from, 0, travel), knob.getBounds());
    }
    if (!burner.isBurning) return tap("ignite", "点按灯芯，用火柴点燃酒精灯", wick, burner.lightOnRef);
    return null;
  }

  function collectCue(main, {outlet, flume, bottles}, sample) {
    const vessel = outlet.currentContainer;
    if (vessel && bottles.includes(vessel)) {
      if (sample.collectionWasEarly) {
        return immerseCue(main, {outlet, flume}, "resume-purge", "把导管口移回水槽排气，等气泡连续冒出");
      }
      return wait("collecting", "观察气体进入集气瓶，瓶内水位逐渐下降");
    }
    const source = outletGrab(outlet);
    const tip = position(outlet.dripArea);
    if (!wet(vessel)) {
      const waterTarget = position(flume, 210, 190);
      return drag("vent-in-water", "把导管口放进水槽，先排出装置里的空气", ...place(main, outlet, tip, waterTarget, source));
    }
    if (!sample.purged) return wait("venting", "观察水槽里的气泡，等气泡连续冒出");
    const bottle = bottles.find(isInverted);
    if (!bottle) return wait("need-inverted-bottle", "把装满水的集气瓶倒立在水槽里");
    const mouth = position(bottle, 112, 20);
    return drag("collect-bottle", "把导管口移入倒置的集气瓶", ...place(main, outlet, tip, mouth, source));
  }

  function stopCue(main, {outlet, burner}, scale) {
    if (outlet && (wet(outlet.currentContainer) || outlet.currentContainer?.name === "GasCollectingBottle" || wet(outlet.parent))) {
      return drag("withdraw", "先把导管移出水面", ...remove(main, outlet, outletGrab(outlet), -330 * scale, -190 * scale));
    }
    if (burner?.isBurning) {
      const cap = burner.head;
      const seat = position(burner, -2.5, -87.45);
      return drag("extinguish", "盖上灯帽，熄灭酒精灯",
        ...place(main, cap, position(cap), seat, center(cap)));
    }
    return null;
  }

  function testCue(main, {bottles, plate, stick, burner, match, matchStick}, scale) {
    const bottle = bottles.find(item => gas(item) > .4) ?? bottles[0];
    if (!bottle || !stick) return wait("need-test-tools", "准备收集好的氧气和木条");
    if (isInverted(bottle) || wet(bottle.currentContainer)) {
      const plateAttached = plate?.parent === bottle;
      if (isInverted(bottle) && !plateAttached && plate && bottle.currentContainer?.name === "Flume") {
        const mouth = position(bottle, 112, 20);
        return drag("cover-bottle", "把玻璃片移到瓶口盖住集气瓶", ...place(main, plate, position(plate, 155, 0), mouth, position(plate, 155, 0)));
      }
      if (wet(bottle.currentContainer)) {
        return drag("lift-bottle", "将盖好的集气瓶移出水槽", ...remove(main, bottle, offset(position(bottle, 112, 190), 0, -36 * scale), 336 * scale, -410 * scale));
      }
      return wait("upright-bottle", "用集气瓶的旋转手柄把瓶口转向上方");
    }
    const sparkIndex = stick.secData?.findIndex(segment => segment.burnStatus === 0 && segment.spark?.alpha > .05) ?? -1;
    if (sparkIndex < 0) {
      const litIndex = stick.secData?.findIndex(segment => segment.burnStatus === 1) ?? -1;
      if (litIndex >= 0) {
        const from = hitPoint(main, stick, position(stick, 180, 5));
        return {id: "blow-stick", kind: "shake", text: "按住木条快速左右晃动，熄灭明火，留下火星",
          from, to: offset(from, 250 * scale, 0), focus: stick.getBounds()};
      }
      if (burner?.isBurning) {
        const tip = position(stick, ...stickPoint(stick, 0));
        const flame = offset(burner.getLightOnPoint(), 0, -67 * scale);
        if (Math.hypot(tip.x - flame.x, tip.y - flame.y) < 44 * scale) {
          return wait("warming-stick", "观察木条，等木条点燃");
        }
        return drag("light-stick", "把木条的一端移到火焰上，点燃木条",
          ...place(main, stick, tip, flame, position(stick, 180, 5)));
      }
      if (burner) {
        if (burner.isCovered()) {
          return drag("uncap-for-stick", "把灯帽拖到一旁，准备点燃木条", ...remove(main, burner.head, center(burner.head), 230 * scale, -105 * scale));
        }
        return tap("ignite-for-stick", "点按灯芯，点燃酒精灯", burner.getLightOnPoint(), burner.lightOnRef);
      }
      if (matchStick) {
        const tip = position(stick, ...stickPoint(stick, 0));
        return drag("move-match", "把燃烧的火柴移到木条一端",
          ...place(main, matchStick, matchStick.getLightOnPoint(), tip));
      }
      if (match?.match) return tap("light-match", "点按火柴盒取用火柴", hitPoint(main, match.match), match.match);
      return wait("prepare-spark", "将木条点燃后熄去明火，留下火星");
    }
    if (burner?.isBurning) {
      return tap("extinguish-after-stick", "木条已有火星，点按灯芯熄灯", burner.getLightOnPoint(), burner.lightOnRef);
    }
    if (plate?.parent === bottle) {
      return drag("open-bottle", "把瓶口的玻璃片移开", ...remove(main, plate, position(plate, 155, 0), 350 * scale, -35 * scale));
    }
    const tip = position(stick, ...stickPoint(stick, sparkIndex));
    return drag("test-oxygen", "把带火星的一端伸进集气瓶", ...place(main, stick, tip, center(bottle, .5, .42), position(stick, 180, 5)));
  }

  function stickPoint(stick, index) {
    const tip = stick.getSecPoint({index}, true);
    return [tip.x, tip.y];
  }

  function activeCue(main, scene, sample, evidence) {
    const items = equipment(main);
    const scale = main.viewStack.scale.x;
    if (scene === "test") return testCue(main, items, scale);
    const stages = {
      leak: () => leakCue(main, items, sample, scale),
      load: () => loadCue(main, items, scale),
      secure: () => secureCue(main, items),
      heat: () => heatCue(main, items, sample, scale) ?? wait("heating", "观察药品受热，等导管开始排气"),
      collect: () => collectStageCue(main, items, sample, scale),
      withdraw: () => stopCue(main, items, scale),
      stop: () => stopCue(main, items, scale),
    };
    const isFullRun = scene === "prepared" || scene === "equipment";
    const step = isFullRun ? Object.keys(stages).find(id => evidence(id)?.result !== "pass") : scene;
    if (!step) return null;
    if (!items.tube || !items.outlet || !items.flume || !items.burner) {
      return wait("restore-tools", "请补齐制氧装置，也可以重置台面再试");
    }
    return stages[step]?.();
  }

  function viewportCue(main, cue) {
    if (!cue || cue.kind === "wait") return cue;
    const surface = canvas()?.getBoundingClientRect();
    const area = zone.getBoundingClientRect();
    if (!surface?.width || !surface.height) return null;
    const screen = value => value && point(surface.left + value.x * surface.width / main.W, surface.top + value.y * surface.height / main.H);
    const from = screen(cue.from);
    const to = screen(cue.to);
    const destination = screen(cue.destination);
    const visible = value => value &&
      value.x >= area.left && value.x <= area.right && value.y >= area.top && value.y <= area.bottom;
    if (!visible(from) || document.elementFromPoint(from.x, from.y) !== canvas() ||
        (cue.kind !== "tap" && !to)) {
      return wait(cue.id, cue.text);
    }
    if (destination && (!visible(to) || !visible(destination))) {
      return wait(cue.id, "把相关器材移到台面中央，再继续操作");
    }
    if (cue.kind === "shake") {
      const room = Math.min(from.x - area.left, area.right - from.x) - 8;
      to.x = from.x + Math.max(0, Math.min(to.x - from.x, room));
    }
    if (to && !destination) {
      to.x = Math.max(area.left + 8, Math.min(area.right - 8, to.x));
      to.y = Math.max(area.top + 8, Math.min(area.bottom - 8, to.y));
    }
    let focus;
    if (cue.focus?.width > 0 && cue.focus.height > 0) {
      const start = screen(cue.focus);
      const end = screen(point(cue.focus.x + cue.focus.width, cue.focus.y + cue.focus.height));
      const left = Math.max(area.left + 2, start.x - 7);
      const top = Math.max(area.top + 2, start.y - 7);
      const right = Math.min(area.right - 2, end.x + 7);
      const bottom = Math.min(area.bottom - 2, end.y + 7);
      if (right > left && bottom > top) focus = {left, top, width: right - left, height: bottom - top};
    }
    const preferLeft = (to?.x ?? from.x) < from.x;
    const leftRoom = Math.min(from.x, to?.x ?? from.x) - area.left;
    const rightRoom = area.right - Math.max(from.x, to?.x ?? from.x);
    const mirrored = preferLeft ? rightRoom >= 66 || rightRoom > leftRoom : leftRoom < 66 && rightRoom > leftRoom;
    return {...cue, from, to, focus, mirrored, destination};
  }

  function start({scene, evidence}) {
    let sample = {};
    let lastCue;
    let settleUntil = 0;
    const pointers = new Set();
    const render = window.LumenGuideUI.render;
    const isEquipmentCard = target => target.closest?.(".ChemistryContainer___3dJ2g [data-testid='item_btn']");
    const block = event => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    function allowed(x, y) {
      if (!lastCue?.from) return false;
      const rect = canvas().getBoundingClientRect();
      const main = window.chemicalMain;
      const mainPoint = p => new window.PIXI.Point((p.x - rect.left) * main.W / rect.width, (p.y - rect.top) * main.H / rect.height);
      const hitTest = point => main.renderer.plugins.interaction.hitTest(mainPoint(point), main);
      const target = hitTest(lastCue.from);
      const actual = hitTest({x, y});
      return Boolean(target && actual === target && Math.hypot(x - lastCue.from.x, y - lastCue.from.y) <= 30);
    }
    const down = event => {
      if (isEquipmentCard(event.target)) return block(event);
      if (event.target !== canvas()) return;
      if (pointers.size || !allowed(event.clientX, event.clientY)) return block(event);
      pointers.add(event.pointerId);
      if (lastCue) render(wait(lastCue.id, lastCue.text));
    };
    const nativeDown = event => {
      if (isEquipmentCard(event.target)) return block(event);
      if (event.target !== canvas()) return;
      const point = event.changedTouches?.[0] ?? event;
      if ((event.touches?.length ?? 1) > 1 || !allowed(point.clientX, point.clientY)) block(event);
    };
    const nativeClick = event => {
      if (isEquipmentCard(event.target)) block(event);
    };
    const up = event => {
      if (pointers.delete(event.pointerId)) settleUntil = performance.now() + 360;
    };
    const clear = () => {
      pointers.clear();
      settleUntil = 0;
    };
    const update = () => {
      const main = window.chemicalMain;
      const paused = pointers.size || performance.now() < settleUntil || document.querySelector("#lab-dialog")?.open;
      const ready = main?.viewStack && !main.isRestoring && !paused;
      if (ready) {
        lastCue = viewportCue(main, activeCue(main, scene, sample, evidence));
        render(lastCue);
      } else if (!paused) {
        render(null);
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("touchstart", nativeDown, {capture: true, passive: false});
    window.addEventListener("mousedown", nativeDown, true);
    window.addEventListener("click", nativeClick, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("blur", clear);
    const timer = setInterval(update, 100);
    return {
      observe(value) { sample = value; },
      stop() {
        clearInterval(timer);
        window.removeEventListener("pointerdown", down, true);
        window.removeEventListener("touchstart", nativeDown, true);
        window.removeEventListener("mousedown", nativeDown, true);
        window.removeEventListener("click", nativeClick, true);
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("pointercancel", up, true);
        window.removeEventListener("blur", clear);
        render(null);
      },
    };
  }

  window.LumenOxygenGuide = Object.freeze({start});
})();

