import {createExperiment, loadScene, runtime} from "../oxygen/nb.js";
import {render} from "../oxygen/guide-ui.js";

const ironCopperReaction = "Fe+CuSO4==FeSO4+Cu";
const detectableMol = 1e-8;
const amount = medicine => medicine?.getMol?.() ?? medicine?.mol ?? 0;
const solid = (item, name) => amount(item?.medicineData?.solidAry?.[name]);
const dissolved = (item, name) => {
  const data = item?.medicineData;
  return Math.max(...[data?.ionMedicineAry, data?.dissolveAry, data?.liquidAry]
    .map(list => amount(list?.quickMap?.get(name))));
};
const ion = (item, name) => amount(item?.medicineData?.ionAry?.quickMap?.get(name));

const benchZone = document.querySelector("#lumen-canvas-zone");

function bottleCue(main, bottle, step) {
  const text = step.instruction;
  const wait = {id: step.id, kind: "wait", text};
  const cap = bottle?.head;
  if (!cap?.parent || bottle.isOpen || window.TweenMax?.isTweening(cap)) return wait;
  const canvas = main.canvas;
  const surface = canvas.getBoundingClientRect();
  const area = benchZone.getBoundingClientRect();
  const bounds = cap.getBounds();
  const width = bounds.width * surface.width / main.W;
  const height = bounds.height * surface.height / main.H;
  const left = surface.left + bounds.x * surface.width / main.W;
  const top = surface.top + bounds.y * surface.height / main.H;
  const from = {x: left + width / 2, y: top + height / 2};
  if (document.elementFromPoint(from.x, from.y) !== canvas) return wait;
  const hit = main.renderer.plugins.interaction.hitTest(
    new window.PIXI.Point(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2), main);
  let item = hit;
  while (item && item !== cap && item !== main) item = item.parent;
  if (item !== cap) return wait;
  const dx = from.x + 70 < area.right - 12 ? 64 : -64;
  const to = {x: from.x + dx, y: Math.max(area.top + 12, from.y - 42)};
  return {id: step.id, kind: "drag", text, from, to, focus: {left, top, width, height}};
}

export async function loadExperimentLesson(id) {
  const response = await fetch(new URL("./catalog.json", import.meta.url));
  if (!response.ok) throw new Error("课例目录加载失败。");
  const catalog = await response.json();
  if (catalog.version !== 1) throw new Error("课例版本与工作台不兼容。");
  const lesson = catalog.lessons.find(entry => entry.id === id && entry.kind === "engine-experiment");
  if (!lesson) throw new Error("找不到此引擎实验，请从课例目录重新选择。");

  const ironCopper = lesson.reactionId === ironCopperReaction &&
    lesson.bench?.solidProduct === "Cu" && lesson.bench.procedure?.length === 3;
  const steps = ironCopper ? [
    {id: "load-iron", short: "取", title: "将铁粉放入试管"},
    {id: "draw-solution", short: "吸", title: "用滴管吸取硫酸铜溶液"},
    {id: "react", short: "察", title: "滴加溶液并观察产物"},
  ].map((step, index) => ({...step, instruction: lesson.bench.procedure[index]})) : [];
  const questions = lesson.steps.map(question => ({
    prompt: question.prompt,
    options: question.options.map(label => ({label})),
    correct: question.answer,
    explanation: question.feedback,
  }));

  let apparatus = {};
  async function load(_scene, checkpoint) {
    if (checkpoint) {
      const ids = Object.fromEntries(Object.entries(apparatus).map(([key, item]) => [key, item?.getUUID?.()]));
      await loadScene("blank", checkpoint);
      const items = runtime().main.viewStack.eqChildren;
      apparatus = Object.fromEntries(Object.entries(ids).map(([key, uuid]) => [key,
        uuid && items.find(item => item.getUUID?.() === uuid)]));
      return;
    }

    await createExperiment({reactants: lesson.reactants, conditions: lesson.conditions});
    if (!ironCopper) return;
    const items = runtime().main.viewStack.eqChildren;
    apparatus = {
      tube: items.find(item => item.isTestTube),
      dropper: items.find(item => item.name === "ADropper"),
      ironBottle: items.find(item => item.isSolidMedBottle && solid(item, "Fe") > detectableMol),
      solutionBottle: items.find(item => item.isLiquidMedBottle &&
        ["CuSO4", "CuSO4_aq"].includes(item.medConfData?.chemical)),
    };
    if (!apparatus.tube || !apparatus.dropper) throw new Error("NB 未生成试管或滴管。");
  }

  function observeRun(record, observeSample, {mode = "guided", stepId, resume} = {}) {
    if (!ironCopper) return () => {};
    const completed = new Set(resume?.completed);
    let observing = true;
    function read() {
      const main = runtime()?.main;
      if (!main || main.isRestoring) return;
      const tube = apparatus.tube?.parent && apparatus.tube;
      const dropper = apparatus.dropper?.parent && apparatus.dropper;
      const ironMol = solid(tube, "Fe");
      const copperMol = solid(tube, lesson.bench.solidProduct);
      const dissolvedIronMol = Math.max(ion(tube, "Fe2"), dissolved(tube, "FeSO4"));
      const solutionMol = Math.max(ion(dropper, "Cu2"), dissolved(dropper, "CuSO4"));
      const reacted = copperMol > detectableMol && dissolvedIronMol > detectableMol;
      const sample = {
        loaded: ironMol > detectableMol || reacted,
        drawn: solutionMol > detectableMol || reacted,
        reacted,
      };
      observeSample?.(sample);
      const evidence = [
        sample.loaded && (ironMol > detectableMol ? {substance: "Fe", mol: ironMol} : {verifiedBy: "reaction"}),
        sample.drawn && (solutionMol > detectableMol ? {substance: "CuSO4", mol: solutionMol} : {verifiedBy: "reaction"}),
        sample.reacted && {substance: lesson.bench.solidProduct, mol: copperMol, dissolvedIronMol},
      ];
      for (const [index, step] of steps.entries()) {
        if (completed.has(step.id) || (stepId && step.id !== stepId)) continue;
        const details = evidence[index];
        if (!details) {
          if (mode === "guided") break;
          continue;
        }
        completed.add(step.id);
        queueMicrotask(() => {
          if (observing) record({id: step.id, result: "pass", ...details});
        });
      }
    }
    const timer = setInterval(read, 100);
    read();
    return () => {
      observing = false;
      clearInterval(timer);
    };
  }

  function startGuide({evidence}) {
    return {
      observe() {
        const main = runtime()?.main;
        const step = steps.find(entry => !evidence(entry.id));
        if (!main || !step || document.querySelector("#lab-dialog")?.open) return render(null);
        const bottle = step.id === "load-iron" ? apparatus.ironBottle
          : step.id === "draw-solution" ? apparatus.solutionBottle : undefined;
        if (main.viewStack.eqChildren.some(item => item.isDragging || item.head?.isDragging)) {
          return render({id: step.id, kind: "wait", text: step.instruction});
        }
        render(bottleCue(main, bottle, step));
      },
      stop() { render(null); },
    };
  }

  return {
    title: lesson.title,
    version: String(catalog.version),
    steps,
    questions,
    equipment: lesson.equipment ?? [],
    reagents: lesson.reagents ?? [],
    procedure: lesson.bench?.procedure ?? [],
    observations: lesson.observations ?? [],
    guidedText: lesson.objective,
    independentText: lesson.objective,
    workTitle: "在台面完成实验",
    startScene: () => "prepared",
    load,
    observeRun,
    startGuide,
  };
}
