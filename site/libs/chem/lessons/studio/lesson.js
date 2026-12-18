import {fit, loadScene, runtime} from "../oxygen/nb.js";

const panel = document.querySelector("#panel");
const heading = document.querySelector(".lumen-title h1");
const cover = document.querySelector("#lab-cover");
const reset = document.querySelector("#reset-lab");
const taskToggle = document.querySelector("#toggle-panel");
const progress = document.createElement("p");
const prompt = document.createElement("h2");
const feedback = document.createElement("p");
feedback.setAttribute("role", "status");
feedback.className = "notice";
const options = document.createElement("div");
options.className = "cluster";
const next = document.createElement("button");
next.type = "button";
next.className = "primary";
const catalogLink = document.createElement("a");
catalogLink.href = "lessons.html";
catalogLink.textContent = "返回课例目录";
const actions = document.createElement("div");
actions.className = "cluster";
actions.append(feedback, next, catalogLink);
panel.replaceChildren(progress, prompt, options, actions);

let lesson;
let index = 0;
let answered = false;
let mistakes = 0;

function answer(correct) {
  if (answered || reset.disabled) return;
  if (!correct) {
    mistakes++;
    feedback.textContent = "再根据器材的特点和用途试一次。";
    return;
  }
  answered = true;
  feedback.textContent = lesson.steps[index].feedback;
  next.textContent = index + 1 === lesson.steps.length ? "查看结果" : "下一题";
  next.hidden = false;
  options.querySelectorAll("button").forEach(button => { button.disabled = true; });
  if (panel.hidden) taskToggle.click();
  next.focus();
}

function showStep() {
  const step = lesson.steps[index];
  progress.textContent = step ? `第 ${index + 1} / ${lesson.steps.length} 题` : "";
  prompt.textContent = step?.prompt ?? "练习完成";
  feedback.textContent = !step ? `已完成 ${lesson.steps.length} 题，重试 ${mistakes} 次。`
    : step.kind === "choice" ? "" : "在台面上点击对应器材。";
  next.hidden = true;
  answered = false;
  options.replaceChildren();
  step?.options.forEach((label, choice) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = label;
    button.addEventListener("click", () => answer(choice === step.answer));
    options.append(button);
  });
}

async function start() {
  reset.disabled = true;
  cover.hidden = false;
  next.hidden = true;
  document.querySelector("#lab-cover-title").textContent = "正在布置实验台";
  try {
    if (!lesson) {
      const id = new URLSearchParams(location.search).get("lesson");
      const response = await fetch(new URL("./catalog.json", import.meta.url));
      if (!response.ok) throw new Error("课例目录加载失败。");
      const catalog = await response.json();
      if (catalog.version !== 1) throw new Error("课例版本与工作台不兼容。");
      lesson = catalog.lessons.find(entry => entry.id === id);
      if (!lesson) throw new Error("课例不存在，请从目录重新选择。");
      heading.textContent = lesson.title;
      document.title = `${lesson.title} · 虚拟实验室`;
    }
    const sceneUrl = new URL("../oxygen/" + lesson.sceneFile, import.meta.url);
    await loadScene(lesson.scene, undefined, sceneUrl);
    index = 0;
    mistakes = 0;
    showStep();
  } catch (error) {
    progress.textContent = "";
    prompt.textContent = "课例加载失败";
    feedback.textContent = error.message;
    options.replaceChildren();
  } finally {
    reset.disabled = false;
    cover.hidden = true;
  }
}

function selectEquipment(event) {
  const step = lesson?.steps[index];
  const main = runtime()?.main;
  if (event.target !== main?.canvas || event.button !== 0) return;
  // The practice scene is fixed so learners can retry with the same apparatus layout.
  event.stopImmediatePropagation();
  if (step?.kind !== "select-equipment" || answered || reset.disabled) return;
  const rect = main.canvas.getBoundingClientRect();
  const point = new window.PIXI.Point((event.clientX - rect.left) * main.W / rect.width,
    (event.clientY - rect.top) * main.H / rect.height);
  let item = main.renderer.plugins.interaction.hitTest(point, main);
  while (item && item !== main && item.name !== step.nbTarget) item = item.parent;
  answer(Boolean(item && item !== main));
}

taskToggle.addEventListener("click", () => {
  panel.hidden = !panel.hidden;
  taskToggle.setAttribute("aria-expanded", String(!panel.hidden));
  document.body.classList.toggle("task-closed", panel.hidden);
  requestAnimationFrame(fit);
});

next.addEventListener("click", () => {
  index++;
  showStep();
  const focus = options.querySelector("button") ?? prompt;
  if (focus === prompt) prompt.tabIndex = -1;
  focus.focus();
});

reset.addEventListener("click", () => { void start(); });
window.addEventListener("pointerdown", selectEquipment, true);
void start();

