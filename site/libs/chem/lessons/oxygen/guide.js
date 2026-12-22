import {heatingPoints, flameGap, tubeTilt, fit, constrainGuidedDrop, touchedTabletopEdge} from "./nb.js?v=guided-layout-42";
import {render} from "./guide-ui.js?v=guided-layout-42";
import {createHintCycle} from "./hint-cycle.js?v=2";

const contactCues = new Set(["wrap-towel", "take-powder", "fill-paper", "add-powder", "insert-paper",
  "add-cotton", "clamp-tube", "cover-bottle", "light-burner-with-match", "light-stick", "move-match", "test-oxygen"]);

const zone = document.querySelector("#lumen-canvas-zone");
const canvas = () => window.chemicalMain?.canvas;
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
  const surface = canvas();
  const rect = surface?.getBoundingClientRect();
  const area = zone.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  function hits(candidate) {
    if (!candidate) return false;
    const x = rect.left + candidate.x * rect.width / main.W;
    const y = rect.top + candidate.y * rect.height / main.H;
    if (x < area.left || x > area.right || y < area.top || y > area.bottom ||
        document.elementFromPoint(x, y) !== surface) return false;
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
  const tube = find("BigTestTube", "SmallTestTube");
  const plugs = objects.filter(item => /RubberPlug(?:Big|Small)$/.test(item.name));
  const attached = plugs.find(plug => tubeHasPlug(tube, plug));
  return {
    burner: find("AlcoholBurner"),
    platform: find("ElevatorPlatform"),
    support: find("IronSupport"),
    tube,
    flume: find("Flume"),
    outlet: find("GasTailGlassCatheter", "GasTailGlassCatheter120"),
    bottles: objects.filter(item => item.name === "GasCollectingBottle"),
    plate: find("GlassSheet"),
    stick: find("WoodenStick"),
    match: find("Match"),
    towel: find("HotTowel"),
    plug: attached ?? plugs.find(plug => plug === tube?.outsidePlug) ?? plugs[0],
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
function tubeHasPlug(tube, plug) {
  if (!tube || !plug || tube.isOpen === true) return false;
  const current = tube.currentPlug;
  return current === plug || plug.parent === tube || plug.currentContainer === tube ||
    (plug.uuid != null && (current === plug.uuid || current?.uuid === plug.uuid));
}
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
    ...place(main, plug, center(plug.bg ?? plug), target, center(plug.bg ?? plug)));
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
  if (items.plug && !tubeHasPlug(tube, items.plug)) return plugCue(main, items);
  if (!wet(outlet.currentContainer)) return immerseCue(main, items, "leak-water", "把导管口浸入水槽");
  if (towel?.currentContainer === tube) return wait("leak-bubbles",
    sample.leakBubbles ? "导管口正在冒泡，观察气泡从水中升起" : "观察导管口是否冒出气泡");
  return drag("wrap-towel", "用热毛巾捂住试管，观察导管口",
    ...place(main, towel, center(towel), center(tube, .5, .62)));
}

function loadingPrerequisiteCue(main, {tube, towel, outlet}, scale) {
  if (towel?.currentContainer === tube) {
    return drag("remove-towel", "移开热毛巾", ...remove(main, towel, center(towel), 310 * scale, 15 * scale));
  }
  if (wet(outlet.currentContainer)) {
    return drag("raise-check-tube", "把导管口移出水面", ...remove(main, outlet, outletGrab(outlet), -330 * scale, -210 * scale));
  }
  if (tubeHasPlug(tube, tube?.currentPlug) || tube.isOpen === false) {
    const plug = tube.currentPlug;
    if (!plug) return wait("missing-plug", "试管口仍然封闭，请重置台面后重试");
    return drag("open-tube", "拔下试管口的胶塞", ...remove(main, plug, center(plug.bg ?? plug), 42 * scale, -340 * scale));
  }
  return null;
}

function capReagentCue(main, chemical) {
  const cap = chemical.head;
  if (!cap) return wait("missing-reagent-cap", "没有找到试剂瓶瓶盖，请重置台面再试");
  if (!cap.lumenClosing) {
    cap.lumenClosing = true;
    const seat = cap.parent.toLocal(position(chemical, -.8, -135.5));
    window.TweenMax.to(cap, .65, {x: seat.x, y: seat.y, rotation: 0, onComplete() {
      cap.updateTransform();
      cap.emit(window.NBDrag.event.STOP_DRAG);
      cap.lumenClosing = false;
    }});
  }
  return wait("cap-reagent-auto", "取药完成，试剂瓶自动盖好");
}

function loadCue(main, items, scale) {
  const {tube, towel, outlet, plug, cotton, spoon, paper, chemical} = items;
  if (towel?.currentContainer === tube) {
    return drag("remove-towel", "移开热毛巾", ...remove(main, towel, center(towel), 310 * scale, 15 * scale));
  }
  if (wet(outlet.currentContainer)) {
    return drag("raise-check-tube", "把导管口移出水面", ...remove(main, outlet, outletGrab(outlet), -330 * scale, -210 * scale));
  }
  if (tubeHasPlug(tube, plug) || tube.isOpen === false) {
    if (!plug) return wait("missing-plug", "试管口仍然封闭，请重置台面后重试");
    return drag("open-tube", "拔下试管口的胶塞", ...remove(main, plug, center(plug.bg ?? plug), 42 * scale, -340 * scale));
  }
  if (paper?.lumenLoading) return wait("loading-paper", "观察纸槽伸入试管底部，试管再慢慢竖起");
  const amount = drugAmount(tube);
  if (paper?.ifPlugIn && paper.hitTube === tube && paper.medicineAmount === 0) {
    const bounds = paper.getLocalBounds();
    const from = hitPoint(main, paper, position(paper,
      bounds.x + bounds.width * .92, bounds.y + bounds.height / 2));
    return drag("remove-paper", "向上拖动纸槽一点，自动抽出",
      from, offset(from, 0, -72 * scale), paper.getBounds());
  }
  if (spoon && window.TweenMax?.isTweening(spoon)) {
    return wait("moving-powder", "观察药匙里的药品");
  }
  if (chemical?.isOpen && (spoon?.medicineAmount > 0 || paper?.medicineAmount > 0 || amount > 0)) {
    return capReagentCue(main, chemical);
  }
  if (!(amount > 0)) {
    if (!paper?.ifPlugIn && Math.abs(tube.rotation - Math.PI / 2) > .05) {
      const dial = tube.rotateSpriteIcon;
      if (!dial) return wait("find-tube-rotation", "请重置台面，恢复试管旋转手柄");
      if (!dial.lumenHorizontalSnap) {
        const nativeSnap = dial.getAdsorbedAngle;
        dial.getAdsorbedAngle = function (angle) {
          return Math.abs(angle - Math.PI / 2) < 12 * Math.PI / 180
            ? Math.PI / 2 : nativeSnap.call(this, angle);
        };
        dial.lumenHorizontalSnap = true;
      }
      dial.showButton();
      const handle = position(dial.button);
      const pivot = position(tube, dial.centerPosition.x, dial.centerPosition.y);
      const angle = Math.PI / 2 - tube.rotation;
      const dx = handle.x - pivot.x;
      const dy = handle.y - pivot.y;
      const target = point(pivot.x + dx * Math.cos(angle) - dy * Math.sin(angle),
        pivot.y + dx * Math.sin(angle) + dy * Math.cos(angle));
      return drag("lay-tube-flat", "拖动试管的旋转手柄，将试管横放，管口朝右",
        hitPoint(main, dial.button, handle), target, dial.button.getBounds());
    }
    tube.rotateSpriteIcon?.hideButton();
    if (paper?.medicineAmount > 0) {
      if (paper.lumenLoading || paper.ifPlugIn) return wait("empty-paper", "观察纸槽伸入试管底部，试管再慢慢竖起");
      return drag("insert-paper", "把装有药品的纸槽送入横放的试管，送至底部后试管自动竖起",
        ...place(main, paper, position(paper), tubeMouth(tube), position(paper, 490, -20)));
    }
    if (!spoon || !chemical) return wait("restore-loading-tools", "请补齐高锰酸钾和药匙，或重置台面");
    if (!(spoon.medicineAmount > 0) && !chemical.isOpen && chemical.head) {
      return drag("open-powder", "移开高锰酸钾试剂瓶的瓶塞",
        ...remove(main, chemical.head, center(chemical.head), 165 * scale, -105 * scale));
    }
    if (!(spoon?.medicineAmount > 0)) {
      return drag("take-powder", "用药匙从试剂瓶取 15 g 高锰酸钾",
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
  if (plug && !tubeHasPlug(tube, plug)) return plugCue(main, items);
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
  return wait("check-setup", "观察试管口略向下倾斜，确认装置稳固");
}

function collectStageCue(main, items, sample, scale) {
  return heatCue(main, items, sample, scale) ?? collectCue(main, items, sample);
}

function heatCue(main, {burner, platform, tube, match, matchStick}, sample, scale) {
  if (!platform) return wait("find-lift", "请准备升降台");
  const points = heatingPoints(tube);
  if (sample.preheated) return null;
  if (burner.lumenPreheatReturning) return wait("return-burner", "酒精灯正在回到升降台");
  const wick = burner.getLightOnPoint();
  if (burner.parent !== platform.topUp) {
    return drag("seat-burner", "把酒精灯放到升降台上",
      ...place(main, burner, position(burner), position(platform.topUp, 9, -70), center(burner, .5, .82)));
  }
  const horizontalTravel = points.reagent.x - wick.x;
  if (Math.abs(horizontalTravel) > 60 * scale) {
    const grip = platform.lumenBaseGrip ?? platform.bottomDown;
    const from = hitPoint(main, grip, center(grip));
    return drag("align-lift", "左右移动升降台底座，让酒精灯对准试管里的药品",
      from, offset(from, horizontalTravel, 0), platform.getBounds());
  }
  const travel = points.reagent.y + flameGap * scale - wick.y;
  if (!burner.isBurning && Math.abs(travel) > 14 * scale) {
    const knob = platform.rotateAxleControl;
    const from = hitPoint(main, knob, position(knob));
    return drag("adjust-lift-height", "上下调整升降台高度，使外焰能对准试管内的药品",
      from, offset(from, 0, travel), knob.getBounds());
  }
  if (burner.isCovered()) {
    return drag("uncap", "取下灯帽，准备点燃酒精灯", ...remove(main, burner.head, center(burner.head), -180 * scale, -115 * scale));
  }
  if (!burner.isBurning) {
    if (!burner.interactive || !burner.interactiveChildren) return wait("igniting", "酒精灯正在点燃，请稍候");
    return ignitionCue(main, burner, match, matchStick);
  }
  const from = hitPoint(main, burner, center(burner, .5, .82));
  return {id: "swing-preheat", kind: "shake", text: "左右移动酒精灯进行预热，完成后松手，酒精灯会自动回到升降台上",
    from, to: offset(from, 36 * main.W / main.canvas.getBoundingClientRect().width, 0), focus: burner.getBounds()};
}

function ignitionCue(main, burner, match, matchStick) {
  if (matchStick) {
    const tip = matchStick.getLightOnPoint();
    return drag("light-burner-with-match", "把燃烧的火柴移到酒精灯灯芯旁，点燃酒精灯",
      ...place(main, matchStick, tip, burner.getLightOnPoint(), center(matchStick, .65)));
  }
  if (match?.match && !match.match.visible) return wait("lighting-match", "火柴正在点燃");
  if (match?.match) return tap("take-lit-match", "点按火柴盒上的火柴，取出并点燃一根火柴",
    hitPoint(main, match.match, center(match.match)), match.match);
  return wait("find-matches", "请在器材库中取用火柴");
}

function uprightBottleCue(main, bottle) {
  const dial = bottle.rotateSpriteIcon;
  if (!dial?.button) return wait("upright-bottle", "把集气瓶旋转至瓶口朝上");
  dial.showButton();
  const handle = position(dial.button);
  const pivot = position(bottle, dial.centerPosition.x, dial.centerPosition.y);
  // Show a quarter turn first if the handle is directly opposite the target.
  const normalized = Math.atan2(Math.sin(bottle.rotation), Math.cos(bottle.rotation));
  const angle = -Math.sign(normalized) * Math.min(Math.abs(normalized), Math.PI / 2);
  const dx = handle.x - pivot.x, dy = handle.y - pivot.y;
  const target = point(pivot.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    pivot.y + dx * Math.sin(angle) + dy * Math.cos(angle));
  return drag("upright-bottle", "拖动集气瓶的旋转手柄，把瓶口转到上方",
    hitPoint(main, dial.button, handle), target, dial.button.getBounds());
}

function finishCollectionCue(main, items, sample) {
  const {outlet, flume, bottles, plate} = items;
  const bottle = bottles.find(item => item.getUUID() === sample.collectedBottle);
  if (!bottle) return null;
  const scale = main.viewStack.scale.x;
  if (outlet.currentContainer === bottle) {
    return immerseCue(main, {outlet, flume}, "clear-bottle-mouth", "集气瓶已充满氧气，把导管口移到瓶口旁，继续留在水中");
  }
  if (!bottle.isCoverGS || plate?.parent !== bottle) {
    if (!plate) return wait("find-glass-sheet", "请取用玻璃片盖住集气瓶口");
    const mouth = position(bottle, 112, 30);
    return drag("cover-bottle", "用玻璃片盖严集气瓶口", ...place(main, plate, position(plate, 155, 20), mouth));
  }
  if (wet(bottle.currentContainer) || wet(bottle.parent)) {
    const edge = flume.getBounds();
    const grab = center(bottle, .5, .45);
    const bounds = bottle.getBounds();
    const surface = main.canvas.getBoundingClientRect();
    const area = zone.getBoundingClientRect();
    const roomAbove = grab.y - (area.top - surface.top + 8) * main.H / surface.height;
    const dy = -Math.min(bounds.bottom - edge.top + 36 * scale, roomAbove);
    const maxX = (area.right - surface.left) * main.W / surface.width;
    const dx = edge.right + bounds.width + 30 * scale < maxX ? bounds.width + 45 * scale : -bounds.width * .55;
    return drag("lift-bottle", "把盖好的集气瓶从水槽取出", ...remove(main, bottle, grab, dx, dy));
  }
  if (Math.cos(bottle.rotation) < .98) return uprightBottleCue(main, bottle);
  bottle.rotateSpriteIcon?.hideButton();
  return wait("oxygen-ready", "已得到一瓶氧气，保持玻璃片盖住瓶口");
}

function collectCue(main, items, sample) {
  const {outlet, flume, bottles} = items;
  if (sample.collected) {
    const finishing = finishCollectionCue(main, items, sample);
    if (finishing) return finishing;
  }
  const vessel = outlet.currentContainer;
  if (vessel && bottles.includes(vessel)) {
    if (sample.collectionWasEarly || sample.collectionStalled) {
      const instruction = sample.collectionStalled
        ? "集气水位暂未变化。把导管口移回水槽，观察气泡后再接入集气瓶"
        : "把导管口移回水槽排气，等气泡连续冒出";
      return immerseCue(main, {outlet, flume}, "resume-purge", instruction);
    }
    const progress = sample.collectionProgress;
    return wait("collecting", progress == null ? "观察气体进入集气瓶，瓶内水位逐渐下降"
      : `正在排水集气（${progress}%），待水位降至瓶口再移出导管`);
  }
  const source = outletGrab(outlet);
  const tip = position(outlet.dripArea);
  if (!wet(vessel)) {
    const waterTarget = position(flume, 210, 190);
    return drag("vent-in-water", "把导管口放进水槽，先排出装置里的空气", ...place(main, outlet, tip, waterTarget, source));
  }
  if (!sample.purged) return wait("venting", "观察水槽里的气泡，等气泡连续冒出");
  const bottle = bottles.find(isInverted);
  if (!bottle) return wait("reset-prepared-bottle", "重置台面，恢复预设的满水倒置集气瓶");
  const mouth = position(bottle, 112, 20);
  return drag("collect-bottle", "把导管口移入倒置的集气瓶", ...place(main, outlet, tip, mouth, source));
}

function stopCue(main, {outlet, burner}, scale, collected) {
  if (outlet && (wet(outlet.currentContainer) || outlet.currentContainer?.name === "GasCollectingBottle" || wet(outlet.parent))) {
    return drag("withdraw", collected ? "已得到一瓶氧气。现在把导管移出水面" : "先把导管移出水面",
      ...remove(main, outlet, outletGrab(outlet), -330 * scale, -190 * scale));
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
        return drag("uncap-for-stick", "把灯帽取下并放到酒精灯左上方，准备点燃木条", ...remove(main, burner.head, center(burner.head), -180 * scale, -115 * scale));
      }
      return ignitionCue(main, burner, match, matchStick);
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
  const isFullRun = scene === "prepared" || scene === "equipment";
  const stages = {
    leak: () => leakCue(main, items, sample, scale),
    load: () => loadCue(main, items, scale),
    secure: () => secureCue(main, items),
    heat: () => heatCue(main, items, sample, scale) ?? wait("heating", "观察药品受热，等导管开始排气"),
    collect: () => sample.collected || (isFullRun && evidence("heat")?.result === "pass" && sample.heating)
      ? collectCue(main, items, sample) : collectStageCue(main, items, sample, scale),
    withdraw: () => stopCue(main, items, scale, evidence("collect")?.upright),
    stop: () => stopCue(main, items, scale),
  };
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
    if (document.querySelector('#toggle-panel[aria-expanded="true"], #toggle-equipment[aria-expanded="true"]')) {
      return {...wait(cue.id, "请收起侧栏，或点「找回操作提示」。"), blocked: true};
    }
    return {...wait(cue.id, "暂时够不到提示的器材。可点「找回操作提示」调整台面。"), blocked: true};
  }
  if (destination && (!visible(to) || !visible(destination))) {
    return {...wait(cue.id, "操作位置超出台面。可点「找回操作提示」调整台面。"), blocked: true};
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

export function start({scene, evidence, revealBench, independent = false, showImmediately = false, paused: isPaused}) {
  let sample = {};
  let lastCue;
  let settleUntil = 0;
  const pointers = new Set();
  let guidedDrag = null;
  let waitingSince;
  let waitingKey;
  const cycle = independent ? createHintCycle() : null;
  if (showImmediately) cycle?.request(performance.now());
  function registerActivity() {
    if (!cycle) return;
    cycle.reset(performance.now());
    render(null);
  }
  const recover = document.querySelector("#recover-guided-cue");
  const isEquipmentCard = target => target.closest?.(".ChemistryContainer___3dJ2g [data-testid='item_btn']");
  const block = event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  function draggableEquipmentAt(main, clientX, clientY) {
    const rect = canvas().getBoundingClientRect();
    const point = new window.PIXI.Point(
      (clientX - rect.left) * main.W / rect.width,
      (clientY - rect.top) * main.H / rect.height,
    );
    let node = main.renderer?.plugins?.interaction?.hitTest(point, main);
    for (; node && node !== main; node = node.parent) {
      if (/rotateAxleControl|ClampRotateButton|rotateButton|button/i.test(node.name ?? "")) return null;
      if (node.isEquipment) return node;
    }
    return null;
  }
  const paperHomes = new WeakMap();
  function completePaperRemoval(paper) {
    if (paper.destroyed || !paper.parent || paper.medicineAmount > 0) return;
    const layer = window.chemicalMain.viewStack.eqLayer;
    if (paper.ifPlugIn && paper.hitTube) {
      paper.moveOutTube();
      paper.dragEnd();
    }
    if (paper.parent !== layer) layer.addChildWithSamePos(paper);
    paper.currentContainer = null;
    const home = paperHomes.get(paper);
    if (home) window.TweenMax.to(paper, .4, {x: home.x, y: home.y});
  }
  function snapGuidedDrag(event) {
    const drag = guidedDrag;
    guidedDrag = null;
    const cue = drag?.cue;
    if (!drag?.item || cue?.kind !== "drag") return;
    if (Math.hypot(drag.startX - event.clientX, drag.startY - event.clientY) < 3) return;
    if (cue.id === "remove-paper") {
      if (drag.startY - event.clientY >= 3) {
        const paper = drag.item;
        setTimeout(() => completePaperRemoval(paper), 0);
      }
      return;
    }
    if (!cue.to) return;
    const distance = Math.hypot(event.clientX - cue.to.x, event.clientY - cue.to.y);
    if (distance > 72 || drag.item.destroyed || !drag.item.parent) return;
    if (touchedTabletopEdge(drag.item) && !contactCues.has(cue.id)) return;
    const rect = canvas().getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const main = window.chemicalMain;
    const desired = new window.PIXI.Point(
      (cue.to.x - rect.left) * main.W / rect.width,
      (cue.to.y - rect.top) * main.H / rect.height,
    );
    const released = new window.PIXI.Point(
      (event.clientX - rect.left) * main.W / rect.width,
      (event.clientY - rect.top) * main.H / rect.height,
    );
    const origin = drag.item.toGlobal(new window.PIXI.Point(0, 0));
    const local = drag.item.parent.toLocal(new window.PIXI.Point(
      origin.x + desired.x - released.x,
      origin.y + desired.y - released.y,
    ));
    drag.item.position.set(local.x, local.y);
    if (!contactCues.has(cue.id)) constrainGuidedDrop(drag.item);
  }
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
    registerActivity();
    if (isEquipmentCard(event.target)) return block(event);
    if (event.target !== canvas()) return;
    if (event.button !== 0 || pointers.size || (!independent && !allowed(event.clientX, event.clientY))) return block(event);
    pointers.add(event.pointerId);
    const main = window.chemicalMain;
    guidedDrag = lastCue?.kind === "drag" && allowed(event.clientX, event.clientY) ? {
      item: draggableEquipmentAt(main, event.clientX, event.clientY),
      startX: event.clientX,
      startY: event.clientY,
      cue: lastCue,
    } : null;
    if (lastCue?.id === "insert-paper" && guidedDrag?.item?.name === "PaperChannel") {
      const paper = guidedDrag.item;
      if (!paperHomes.has(paper)) paperHomes.set(paper, {x: paper.x, y: paper.y});
    }
    if (lastCue && !independent) render(wait(lastCue.id, lastCue.text));
  };
  const nativeDown = event => {
    if (isEquipmentCard(event.target)) return block(event);
    if (event.target !== canvas()) return;
    const point = event.changedTouches?.[0] ?? event;
    if ((event.touches?.length ?? 1) > 1 || (!independent && !allowed(point.clientX, point.clientY))) block(event);
  };
  const nativeClick = event => {
    if (isEquipmentCard(event.target)) block(event);
  };
  const up = event => {
    registerActivity();
    if (!pointers.delete(event.pointerId)) return;
    snapGuidedDrag(event);
    settleUntil = performance.now() + 360;
  };
  const cancel = event => {
    registerActivity();
    if (!pointers.delete(event.pointerId)) return;
    settleUntil = performance.now() + 360;
    guidedDrag = null;
  };
  const clear = () => {
    pointers.clear();
    guidedDrag = null;
    settleUntil = 0;
    registerActivity();
  };
  const onVisibility = () => clear();
  const recoverCue = () => {
    clear();
    revealBench?.();
    cycle?.request(performance.now());
    requestAnimationFrame(fit);
  };
  const update = () => {
    const main = window.chemicalMain;
    const unavailable = !main?.viewStack || main.isRestoring || document.hidden ||
      document.querySelector("#lab-cover:not([hidden]), #lab-dialog[open]") || isPaused?.();
    if (unavailable) {
      cycle?.reset(performance.now());
      render(null);
      if (recover) recover.hidden = true;
      return;
    }
    const now = performance.now();
    if (pointers.size || now < settleUntil) return;
    lastCue = viewportCue(main, activeCue(main, scene, sample, evidence));
    if (lastCue?.id === "collecting" || lastCue?.kind !== "wait" || waitingKey !== lastCue.id) {
      waitingKey = lastCue?.id;
      waitingSince = now;
    }
    if (recover) recover.hidden = !lastCue?.blocked && now - waitingSince < 15000;
    const visible = cycle?.visible(lastCue, now);
    render(!cycle || lastCue?.kind === "wait" || visible ? lastCue : null, Boolean(cycle));
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("touchstart", nativeDown, {capture: true, passive: false});
  window.addEventListener("mousedown", nativeDown, true);
  window.addEventListener("click", nativeClick, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("keydown", registerActivity, true);
  window.addEventListener("wheel", registerActivity, {capture: true, passive: true});
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", onVisibility);
  recover?.addEventListener("click", recoverCue);
  const timer = setInterval(update, 100);
  return {
    observe(value) { sample = value; },
    nativeActivity(held, pointerId) {
      if (!cycle) return;
      if (held) {
        pointers.add(pointerId);
      } else {
        pointers.delete(pointerId);
        settleUntil = performance.now() + 360;
      }
      registerActivity();
    },
    stop() {
      clearInterval(timer);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("touchstart", nativeDown, true);
      window.removeEventListener("mousedown", nativeDown, true);
      window.removeEventListener("click", nativeClick, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("keydown", registerActivity, true);
      window.removeEventListener("wheel", registerActivity, true);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", onVisibility);
      recover?.removeEventListener("click", recoverCue);
      if (recover) recover.hidden = true;
      render(null);
    },
  };
}
