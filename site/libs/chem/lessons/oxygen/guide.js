import {heatingPoints, tubeTilt, fit, constrainGuidedDrop, touchedTabletopEdge, bottleOnTabletop, reagentCapPending} from "./nb.js?v=guided-layout-54";
import {flameAlignment, flameCoreRise, flameBelow} from "./heating-geometry.js?v=guided-layout-54";
import {render} from "./guide-ui.js?v=guided-layout-54";
import {createHintCycle} from "./hint-cycle.js?v=2";
import {collectionReminder, steps} from "./steps.js?v=guided-layout-54";
import {interactionChanged, interactionState, interactionWithinStep, lockedEquipment} from "./guided-interaction.js?v=guided-layout-54";

const contactCues = new Set(["wrap-towel", "take-powder", "fill-paper", "add-powder", "insert-paper",
  "add-cotton", "clamp-tube", "cover-bottle", "light-burner-with-match"]);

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
const tap = (id, label, from, item) => ({id, kind: "tap", text: label, from, focus: item?.getBounds?.(), item});
const drag = (id, label, from, to, focus, destination, item) =>
  ({id, kind: "drag", text: label, from, to, focus, destination, item});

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
  return [from, translatedGrab(from, contact, target), item?.getBounds?.(), target, item];
}

function remove(main, item, preferred, dx, dy) {
  const from = hitPoint(main, item, preferred);
  return [from, offset(from, dx, dy), item?.getBounds?.(), undefined, item];
}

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
  if (towel?.currentContainer === tube && sample.retryLeakTowel) {
    return drag("retry-leak-towel", "暂未看到气泡，先移开热毛巾，再重新捂住试管试一次",
      ...remove(main, towel, center(towel), 310 * scale, 15 * scale));
  }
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
      from, offset(from, 0, -72 * scale), paper.getBounds(), undefined, paper);
  }
  if (spoon && window.TweenMax?.isTweening(spoon)) {
    return wait("moving-powder", "观察药匙里的药品");
  }
  if (chemical?.isOpen && reagentCapPending(chemical)) {
    return wait("cap-reagent-auto", "取药完成，试剂瓶正在自动盖好");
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
        hitPoint(main, dial.button, handle), target, dial.button.getBounds(), undefined, dial.button);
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
    return drag("tilt-tube", "拖动铁夹的旋转手柄，让试管口略向下倾斜", from, target, focus, undefined, rotate);
  }
  dial?.hideButton();
  return wait("check-setup", "观察试管口略向下倾斜，确认装置稳固");
}

function collectStageCue(main, items, sample, scale) {
  return heatCue(main, items, sample, scale) ?? collectCue(main, items, sample);
}

function liftCue(main, platform, id, label, dx, dy) {
  const control = id === "adjust-lift-height" ? platform.rotateAxleControl : platform.lumenBaseGrip ?? platform.bottomDown;
  const from = hitPoint(main, control, center(control));
  return {...drag(id, label, from, offset(from, dx, dy), control.getBounds(), undefined, control),
    alternatives: [platform, platform.rotateAxleControl], adjustable: true};
}

function heatAlignmentCue(main, burner, platform, {bottom, reagent}, scale) {
  const wick = burner.getLightOnPoint();
  const label = "调整升降台的高度或位置，也可以移动酒精灯，让火焰对准试管底部";
  const {horizontal, vertical} = flameAlignment(wick, reagent, scale);
  const x = horizontal ? 0 : reagent.x - wick.x;
  const y = vertical ? 0 : bottom.y + flameCoreRise * scale - wick.y;
  if (platform && burner.parent === platform.topUp) {
    return !vertical
      ? liftCue(main, platform, "adjust-lift-height", `${label}。接近时松手可自动对准`, 0, y)
      : liftCue(main, platform, "align-lift", `${label}。接近时松手可自动对准`, x, 0);
  }
  return {...drag("align-burner", label,
    ...place(main, burner, wick, point(wick.x + x, wick.y + y), center(burner, .5, .82))), adjustable: true};
}

function heatCue(main, {burner, platform, tube, match, matchStick}, sample, scale) {
  const points = heatingPoints(tube);
  if (sample.preheated) return null;
  if (burner.lumenPreheatReturning) return wait("return-burner", "酒精灯正在回到加热位置");
  if (!flameBelow(burner.getLightOnPoint(), points.reagent, scale)) return heatAlignmentCue(main, burner, platform, points, scale);
  if (burner.isCovered()) {
    return drag("uncap", "取下灯帽，准备点燃酒精灯", ...remove(main, burner.head, center(burner.head), -180 * scale, -115 * scale));
  }
  if (!burner.isBurning) {
    if (!burner.interactive || !burner.interactiveChildren) return wait("igniting", "酒精灯正在点燃，请稍候");
    return ignitionCue(main, burner, match, matchStick);
  }
  const from = hitPoint(main, burner, center(burner, .5, .82));
  const text = platform && burner.parent === platform.topUp
    ? "轻轻晃动酒精灯进行预热，松手后酒精灯会自动回到升降台上"
    : "轻轻晃动酒精灯进行预热，松手后酒精灯会自动回到加热位置";
  return {id: "swing-preheat", kind: "shake", text,
    from, to: offset(from, 36 * main.W / main.canvas.getBoundingClientRect().width, 0), focus: burner.getBounds(), item: burner};
}

function ignitionCue(main, burner, match, matchStick) {
  if (matchStick) {
    const tip = matchStick.getLightOnPoint();
    return drag("light-burner-with-match", "把燃烧的火柴移到酒精灯灯芯旁，点燃酒精灯后火柴会自动消失",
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
  return drag("upright-bottle", "拖动集气瓶的旋转手柄，把瓶口转到上方，将集气瓶正放在台面上",
    hitPoint(main, dial.button, handle), target, dial.button.getBounds(), undefined, dial.button);
}

function finishCollectionCue(main, items, sample) {
  const {outlet, flume, bottles, plate} = items;
  const bottle = bottles.find(item => item.getUUID() === sample.collectedBottle);
  if (!bottle) return null;
  const scale = main.viewStack.scale.x;
  if (outlet.currentContainer === bottle) {
    return immerseCue(main, {outlet, flume}, "clear-bottle-mouth",
      "集气瓶已充满氧气，把导管口挪到瓶口旁，先留在水中。集气瓶正放到台面后，才能把导管口移出水面");
  }
  if (!bottle.isCoverGS || bottle.openArea || plate?.parent !== bottle) {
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
  if (!bottleOnTabletop(main, bottle)) {
    const edge = zone.querySelector(".lumen-tabletop-edge").getBoundingClientRect().top;
    const rect = main.canvas.getBoundingClientRect();
    const bottom = bottle.getBounds().bottom;
    const dy = Math.max(45 * scale, (edge + 12 - rect.top) * main.H / rect.height - bottom);
    return drag("place-bottle-on-table", "把正立的集气瓶放到台面上", ...remove(main, bottle, center(bottle), 0, dy));
  }
  return wait("oxygen-ready", "已得到一瓶氧气，保持玻璃片盖住瓶口");
}

function collectCue(main, items, sample) {
  const {outlet, flume, bottles, burner, platform, tube} = items;
  if (sample.collected) {
    const finishing = finishCollectionCue(main, items, sample);
    if (finishing) return finishing;
  }
  if (sample.preheated && !sample.heating && burner.isBurning) {
    return heatAlignmentCue(main, burner, platform, heatingPoints(tube), main.viewStack.scale.x);
  }
  const vessel = outlet.currentContainer;
  if (vessel && bottles.includes(vessel)) {
    if (sample.collectionWasEarly || sample.collectionStalled) {
      const instruction = sample.collectionStalled
        ? `集气水位暂未变化。把导管口移回水槽。${collectionReminder}`
        : `把导管口移回水槽排气。${collectionReminder}`;
      return immerseCue(main, {outlet, flume}, "resume-purge", instruction);
    }
    const progress = sample.collectionProgress;
    return wait("collecting", progress == null ? "观察气体进入集气瓶，瓶内水位逐渐下降"
      : `正在排水集气（${progress}%），请等水位降至瓶口，导管口保持在水中`);
  }
  const source = outletGrab(outlet);
  const tip = position(outlet.dripArea);
  if (!wet(vessel)) {
    const waterTarget = position(flume, 210, 190);
    return drag("vent-in-water", `把导管口放进水槽，先排出装置里的空气。${collectionReminder}`, ...place(main, outlet, tip, waterTarget, source));
  }
  if (!sample.purged) return wait("venting", `观察水槽里的气泡。${collectionReminder}`);
  const bottle = bottles.find(isInverted);
  if (!bottle) return wait("reset-prepared-bottle", "重置台面，恢复预设的满水倒置集气瓶");
  const mouth = position(bottle, 112, 20);
  return drag("collect-bottle", "导管口气泡已连续均匀，把导管口移入倒置的集气瓶", ...place(main, outlet, tip, mouth, source));
}

function stopCue(main, {outlet, burner, flume}, scale, collected) {
  if (outlet && (wet(outlet.currentContainer) || outlet.currentContainer?.name === "GasCollectingBottle" || wet(outlet.parent))) {
    return drag("withdraw", collected ? "集气瓶已正放在台面上。现在把导管口移出水面" : "先把导管移出水面",
      ...remove(main, outlet, outletGrab(outlet), -330 * scale, -190 * scale));
  }
  if (collected) {
    return immerseCue(main, {outlet, flume}, "restore-outlet-before-withdrawal", "导管提前离开了水面。请先把导管口放回水槽，再按顺序移出水面");
  }
  if (burner?.isBurning) {
    const cap = burner.head;
    const seat = position(burner, -2.5, -87.45);
    return drag("extinguish", "盖上灯帽，熄灭酒精灯",
      ...place(main, cap, position(cap), seat, center(cap)));
  }
  return null;
}

function currentStep(scene, evidence) {
  return scene === "prepared" || scene === "equipment"
    ? steps.find(({id}) => evidence(id)?.result !== "pass")?.id : scene;
}

function activeCue(main, scene, sample, evidence) {
  const items = equipment(main);
  const scale = main.viewStack.scale.x;
  const isFullRun = scene === "prepared" || scene === "equipment";
  const stages = {
    leak: () => leakCue(main, items, sample, scale),
    load: () => loadCue(main, items, scale),
    secure: () => secureCue(main, items),
    heat: () => heatCue(main, items, sample, scale) ?? wait("heating", "观察药品受热，等导管开始排气"),
    collect: () => sample.collected || (isFullRun && evidence("heat")?.result === "pass" && sample.preheated)
      ? collectCue(main, items, sample) : collectStageCue(main, items, sample, scale),
    withdraw: () => {
      if (isFullRun && sample.collected && !sample.bottlePlaced) {
        return finishCollectionCue(main, items, sample) ?? stopCue(main, items, scale, true);
      }
      return stopCue(main, items, scale, evidence("collect")?.upright);
    },
    stop: () => stopCue(main, items, scale),
  };
  const step = currentStep(scene, evidence);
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

export function start({scene, evidence, revealBench, independent = false, showImmediately = false, paused: isPaused, onInvalid}) {
  let sample = {};
  let lastCue;
  let settleUntil = 0;
  const pointers = new Set();
  let guidedDrag = null;
  let attemptedAction;
  let checkingAction;
  let lockedDrag;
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
  function hitAt(main, x, y) {
    const rect = canvas().getBoundingClientRect();
    const point = new window.PIXI.Point((x - rect.left) * main.W / rect.width, (y - rect.top) * main.H / rect.height);
    return main.renderer?.plugins?.interaction?.hitTest(point, main);
  }

  function hitWithin(node, target) {
    for (; node; node = node.parent) {
      if (node === target) return true;
      if (node.isEquipment) return false;
    }
    return false;
  }

  function operationAt(main, x, y) {
    const cue = activeCue(main, scene, sample, evidence);
    const hit = hitAt(main, x, y);
    let recognized = Boolean(cue?.item && hitWithin(hit, cue.item) || cue?.alternatives?.some(item => hitWithin(hit, item)));
    let action = cue;
    const {burner, platform} = equipment(main);
    const liftControl = platform && (hitWithin(hit, platform.rotateAxleControl) || hitWithin(hit, platform));
    const lampBody = burner && hitWithin(hit, burner) && !hitWithin(hit, burner.head);
    if ((liftControl || lampBody) && (cue?.adjustable ||
        ["uncap", "take-lit-match", "light-burner-with-match", "lighting-match"].includes(cue?.id))) {
      recognized = true;
      action = {...cue, adjustable: true};
    }
    const step = currentStep(scene, evidence);
    const label = lockedEquipment(step, hit, recognized);
    return {cue, action, recognized, label, step};
  }

  function rotationFor(main, cue) {
    const items = equipment(main);
    if (cue?.id === "lay-tube-flat") return [items.tube.rotation, Math.PI / 2];
    if (cue?.id === "tilt-tube") return [items.clamp.clamp.rotation, tubeTilt];
    if (cue?.id === "upright-bottle") {
      const bottle = items.bottles.find(item => item.getUUID() === sample.collectedBottle);
      if (bottle) return [bottle.rotation, 0];
    }
    return null;
  }

  function actionSucceeded(main, action, next) {
    const {cue, recognized, rotation} = action;
    if (!recognized) return false;
    if (cue.adjustable) return true;
    if (cue.id === "swing-preheat") return sample.preheated;
    if (rotation) {
      const current = rotationFor(main, cue);
      const gap = angle => Math.abs(Math.atan2(Math.sin(angle - rotation[1]), Math.cos(angle - rotation[1])));
      return current && gap(current[0]) + .035 < gap(rotation[0]);
    }
    const {tube, spoon, paper, burner, matchStick} = equipment(main);
    if (cue.id === "take-powder") return spoon?.medicineAmount > 0;
    if (cue.id === "fill-paper") return paper?.medicineAmount > 0;
    if (cue.id === "insert-paper") return paper?.lumenLoading || paper?.ifPlugIn || drugAmount(tube) > 0;
    if (cue.id === "take-lit-match") return Boolean(matchStick);
    if (cue.id === "light-burner-with-match") return Boolean(burner?.isBurning);
    return next?.id !== cue.id;
  }

  function inspectAction(main, now, final = false) {
    const action = checkingAction;
    if (!action) return false;
    const after = interactionState(main, action.ignore);
    const changed = interactionChanged(action.before, after);
    if (!changed && now < action.until && !final) return false;
    const cue = activeCue(main, scene, sample, evidence);
    if (changed && (actionSucceeded(main, action, cue) ||
        interactionWithinStep(action.step, action.before, after))) {
      checkingAction = null;
      return false;
    }
    if (changed && action.recognized && now < action.until && !final) return true;
    checkingAction = null;
    if (changed) {
      const instruction = action.cue?.text || cue?.text || "请完成当前步骤";
      onInvalid?.(`这个操作不符合当前步骤。请按提示操作：${instruction.replace(/[。！]$/, "")}。`);
      return true;
    }
    return false;
  }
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
    if (isEquipmentCard(event.target)) {
      block(event);
      if (onInvalid && !isPaused?.() && event.button === 0) {
        onInvalid("带学模式请使用台面上已有的器材，按当前步骤操作。", true);
      }
      return;
    }
    if (event.target !== canvas()) return;
    if (event.button !== 0 || pointers.size || (!independent && !allowed(event.clientX, event.clientY))) return block(event);
    const main = window.chemicalMain;
    if (onInvalid && (isPaused?.() || inspectAction(main, performance.now(), !checkingAction?.recognized))) return block(event);
    if (lockedDrag) return block(event);
    const operation = onInvalid ? operationAt(main, event.clientX, event.clientY) : {};
    const {cue: raw, action, recognized, label, step} = operation;
    if (label) {
      lockedDrag = {id: event.pointerId, x: event.clientX, y: event.clientY, label, step};
      return block(event);
    }
    pointers.add(event.pointerId);
    if (onInvalid) {
      const caps = new Set(main.viewStack.eqChildren.filter(reagentCapPending));
      const animated = new Set(Array.from(caps, bottle => bottle.head));
      const items = equipment(main);
      if (items.paper?.lumenLoading) {
        animated.add(items.paper);
        animated.add(items.tube);
      }
      const ignore = {caps, animated};
      attemptedAction = {pointer: event.pointerId, cue: action, recognized, step,
        before: interactionState(main, ignore), rotation: rotationFor(main, action), ignore,
      };
    }
    const visibleCue = raw ? viewportCue(main, raw) : lastCue;
    guidedDrag = visibleCue?.kind === "drag" && !visibleCue.adjustable &&
        (onInvalid ? recognized : allowed(event.clientX, event.clientY)) ? {
      item: draggableEquipmentAt(main, event.clientX, event.clientY),
      startX: event.clientX,
      startY: event.clientY,
      cue: visibleCue,
    } : null;
    if (visibleCue?.id === "insert-paper" && guidedDrag?.item?.name === "PaperChannel") {
      const paper = guidedDrag.item;
      if (!paperHomes.has(paper)) paperHomes.set(paper, {x: paper.x, y: paper.y});
    }
    if (lastCue && !independent) render(wait(lastCue.id, lastCue.text));
  };
  const nativeDown = event => {
    if (isEquipmentCard(event.target)) return block(event);
    if (event.target !== canvas()) return;
    const point = event.changedTouches?.[0] ?? event;
    if (lockedDrag || (event.button ?? 0) !== 0 || (event.touches?.length ?? 1) > 1 ||
        (!independent && !allowed(point.clientX, point.clientY))) block(event);
  };
  const nativeClick = event => {
    if (isEquipmentCard(event.target)) {
      block(event);
      if (onInvalid && !isPaused?.()) onInvalid("带学模式请使用台面上已有的器材，按当前步骤操作。", true);
    }
  };
  const keydown = event => {
    registerActivity();
    if (onInvalid && ["Delete", "Backspace"].includes(event.key) &&
        !event.target.closest?.("input, textarea, [contenteditable], dialog")) {
      block(event);
      if (!isPaused?.()) onInvalid("带学模式请保留当前器材，按当前步骤操作。", true);
    }
  };
  const contextMenu = event => {
    if (onInvalid && event.target === canvas()) block(event);
  };
  const move = event => {
    if (event.pointerId !== lockedDrag?.id) return;
    block(event);
    if (Math.hypot(event.clientX - lockedDrag.x, event.clientY - lockedDrag.y) >= 5) lockedDrag.moved = true;
  };
  const up = event => {
    registerActivity();
    if (event.pointerId === lockedDrag?.id) {
      move(event);
      const {label, step, moved} = lockedDrag;
      lockedDrag = null;
      if (moved) {
        const title = steps.find(item => item.id === step)?.title ?? "当前操作";
        onInvalid?.(`「${title}」期间需要保持${label}的位置。请按当前提示操作。`, true);
      }
      return;
    }
    if (!pointers.delete(event.pointerId)) return;
    snapGuidedDrag(event);
    settleUntil = performance.now() + 360;
    if (attemptedAction?.pointer === event.pointerId) {
      checkingAction = {...attemptedAction, until: performance.now() + 1950};
      attemptedAction = null;
    }
  };
  const cancel = event => {
    registerActivity();
    if (event.pointerId === lockedDrag?.id) {
      lockedDrag = null;
      return;
    }
    if (!pointers.delete(event.pointerId)) return;
    settleUntil = performance.now() + 360;
    guidedDrag = null;
    attemptedAction = null;
  };
  const clear = () => {
    pointers.clear();
    guidedDrag = null;
    attemptedAction = null;
    lockedDrag = null;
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
    if (pointers.size || lockedDrag || now < settleUntil) return;
    if (onInvalid && inspectAction(main, now)) return;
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
  window.addEventListener("pointermove", move, true);
  window.addEventListener("touchstart", nativeDown, {capture: true, passive: false});
  window.addEventListener("mousedown", nativeDown, true);
  window.addEventListener("click", nativeClick, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("keydown", keydown, true);
  window.addEventListener("contextmenu", contextMenu, true);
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
        if (attemptedAction?.pointer === pointerId) attemptedAction = null;
        settleUntil = performance.now() + 360;
      }
      registerActivity();
    },
    stop() {
      clearInterval(timer);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("touchstart", nativeDown, true);
      window.removeEventListener("mousedown", nativeDown, true);
      window.removeEventListener("click", nativeClick, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("contextmenu", contextMenu, true);
      window.removeEventListener("wheel", registerActivity, true);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", onVisibility);
      recover?.removeEventListener("click", recoverCue);
      if (recover) recover.hidden = true;
      render(null);
    },
  };
}
