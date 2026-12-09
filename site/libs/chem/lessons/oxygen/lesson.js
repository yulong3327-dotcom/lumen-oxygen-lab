"use strict";

(() => {
  const steps = [
    {id: "leak", short: "查", title: "检查气密性"},
    {id: "load", short: "装", title: "装药和棉花"},
    {id: "secure", short: "定", title: "固定装置"},
    {id: "heat", short: "点", title: "点灯、预热"},
    {id: "collect", short: "收", title: "排水集气"},
    {id: "withdraw", short: "离", title: "移出导管"},
    {id: "stop", short: "熄", title: "熄灯并放好氧气瓶"},
  ];
  const stepIds = new Set(steps.map(step => step.id));
  const transfer = {
    prompt: "另一套制氧装置改用向上排空气法收集。怎样判断氧气已经收集满？",
    options: [
      {label: "带火星的木条在瓶口复燃"},
      {label: "带火星的木条在瓶底复燃"},
      {label: "导管口开始有气体逸出"},
    ],
    correct: 0,
    explanation: "在瓶口检验。木条在瓶口复燃，说明氧气已充满集气瓶。",
  };
  const bench = window.LumenNB;
  const panel = document.querySelector("#panel");
  const taskToggle = document.querySelector("#toggle-panel");
  const equipmentToggle = document.querySelector("#toggle-equipment");
  const reset = document.querySelector("#reset-lab");
  const end = document.querySelector("#end-run");
  const dialog = document.querySelector("#lab-dialog");
  const compact = matchMedia("(max-width: 900px)");
  const warning = document.createElement("aside");
  warning.className = "lumen-operation-warning";
  warning.hidden = true;
  warning.innerHTML = `<div role="alert"><strong></strong><p></p></div>
    <div class="lumen-warning-actions">
      <button type="button" class="secondary" data-recovery="continue">继续操作</button>
      <button type="button" class="primary" data-recovery="undo">撤销这次操作</button>
    </div>`;
  document.querySelector("#lumen-canvas-zone").append(warning);
  let mode = "guided";
  let phase = "work";
  let scene = "prepared";
  let busy = false;
  let sceneError = false;
  let firstEvidence = new Map();
  let errors = [];
  let corrections = new Map();
  let reviewQueue = [];
  let deadline = 0;
  let stopObserving;
  let guide;
  let finalSnapshot = null;
  let transferChoice = null;
  let retrySceneActive = false;
  let latestAction = null;
  let latestSample = {};
  let currentWarning = null;

  function drawer(name, open) {
    const isTask = name === "task";
    (isTask ? taskToggle : equipmentToggle).setAttribute("aria-expanded", String(open));
    document.body.classList.toggle(name + "-closed", !open);
    if (isTask) panel.hidden = !open;
    if (open && compact.matches) {
      const opposite = isTask ? equipmentToggle : taskToggle;
      if (opposite.getAttribute("aria-expanded") === "true") drawer(isTask ? "equipment" : "task", false);
    }
    requestAnimationFrame(bench.fit);
  }

  function render() {
    document.body.dataset.phase = phase;
    document.querySelectorAll("[data-mode]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
      button.disabled = busy;
    });
    const canOperate = phase === "work" || (phase === "retry" && retrySceneActive);
    const canvas = document.querySelector("canvas");
    if (canvas) canvas.inert = !canOperate || busy || sceneError || Boolean(currentWarning);
    reset.hidden = !canOperate && !sceneError;
    reset.disabled = busy;
    end.hidden = phase !== "work";
    end.disabled = busy || sceneError;
    end.lastElementChild.textContent = mode === "exam" ? "交卷" : "结束实验";
    document.querySelector("#timer").hidden = mode !== "exam" || phase !== "work";
    if (phase === "work") renderWork();
    if (phase === "diagnose") renderDiagnosis();
    if (phase === "retry") renderRetry();
    if (phase === "transfer") renderQuestion("换一种收集方法", transfer, transferChoice, "查看实验报告");
    if (phase === "report") renderReport();
    updateTimer();
  }

  function renderQuestion(title, question, selected, submitLabel) {
    panel.innerHTML = `<h2>${title}</h2>
      <p class="notice">本轮完成 ${firstEvidence.size} / ${steps.length} 步</p>
      <p class="lede" id="lesson-question">${question.prompt}</p>
      <div class="cluster" role="group" aria-labelledby="lesson-question">
        ${question.options.map(({label}, index) => `
          <button type="button" data-choice="${index}" aria-pressed="${index === selected}" class="${index === selected ? "primary" : "secondary"}">
            ${label}
          </button>`).join("")}
        <button type="button" id="submit-lesson-choice" class="primary"${selected === null || busy || sceneError ? " disabled" : ""}>${submitLabel}</button>
      </div>`;
  }

  function setChoice(option) {
    transferChoice = Number(option.dataset.choice);
    for (const button of panel.querySelectorAll("[data-choice]")) {
      const selected = button === option;
      button.setAttribute("aria-pressed", String(selected));
      button.className = selected ? "primary" : "secondary";
    }
    panel.querySelector("#submit-lesson-choice").disabled = busy || sceneError;
  }

  function stepRows() {
    const current = steps.find(step => !firstEvidence.has(step.id));
    return steps.map(step => {
      const passed = firstEvidence.has(step.id);
      return `<li${step === current ? ' class="current" aria-current="step"' : passed ? ' class="done"' : ""}>
        <div><b>${step.short}</b><strong>${step.title}</strong></div><span>${passed ? "已完成" : step === current ? "进行中" : "待操作"}</span></li>`;
    }).join("");
  }

  function renderWork() {
    panel.innerHTML = `<h2>${mode === "exam" ? "模拟操作考" : "在台面完成制氧"}</h2>
      <p class="lede">${mode === "guided"
        ? "跟着台面上的小手，点按或拖动器材，观察实验现象。"
        : "在台面独立完成制氧和排水集气，完成后收好装置。"} </p>
      ${mode !== "exam" ? `<ol class="experiment-steps" aria-label="实验操作步骤">${stepRows()}</ol>` : ""}`;
  }

  function errorText(error) {
    return error.text ?? "观察到操作顺序有误。";
  }

  function renderDiagnosis() {
    const cards = reviewQueue.map(({step, events}) => {
      return `<article class="diagnosis warning"><h3>${step.short} · ${step.title}</h3>${events.map(error => `<p>${errorText(error)}</p>`).join("")}</article>`;
    }).join("");
    panel.innerHTML = `<h2>实验诊断</h2><div class="cluster">
      ${cards}
      <button type="button" id="review-diagnosis" class="primary">修正实验步骤</button>
      </div>`;
  }

  function renderRetry() {
    const step = reviewQueue[0]?.step;
    if (!retrySceneActive) {
      panel.innerHTML = `<h2>修正实验步骤</h2><div class="cluster">
        ${step
          ? `<p>下一项需重做的步骤为「${step.title}」。</p><button type="button" id="repeat-step" class="primary">重做「${step.title}」</button>`
          : `<p>${corrections.size ? "待修正的步骤均已验证。" : "本轮无需重做。"}</p><button type="button" id="start-transfer" class="primary">开始迁移练习</button>`}
        </div>`;
      return;
    }
    panel.innerHTML = `<h2>重做 · ${step.title}</h2><p class="lede">在台面上重新操作，观察器材的变化。</p>`;
  }

  function renderReport() {
    panel.innerHTML = `<h2>实验报告</h2>
      <p class="report-status">首轮完成 ${firstEvidence.size} / ${steps.length} 步</p>
      <div class="cluster">
      ${steps.map(step => {
        const passed = firstEvidence.has(step.id);
        const repaired = corrections.has(step.id);
        const issues = errors.filter(error => error.id === step.id);
        return `<article class="report-block ${passed || repaired ? "pass" : ""}"><h3>${step.short} · ${step.title}</h3>
          <p>${passed ? "首轮已验证" : "首轮未验证"}${repaired ? " · 重做已验证" : ""}</p>
          ${issues.map(error => `<p>${errorText(error)}</p>`).join("")}</article>`;
      }).join("")}
      <article class="report-block ${transferChoice === transfer.correct ? "pass" : ""}"><h3>迁移练习 · ${transferChoice === transfer.correct ? "答对" : "待巩固"}</h3><p>你选的是${transfer.options[transferChoice].label}。</p><p>${transfer.explanation}</p></article>
      <button id="save-report" class="secondary">保存实验报告</button><button id="repeat-run" class="primary">再做一轮</button></div>`;
  }

  function stopTracking() {
    stopObserving?.();
    stopObserving = undefined;
    guide?.stop();
    guide = undefined;
  }

  function startTracking() {
    const retry = phase === "retry";
    if (mode === "guided" || retry) {
      guide = window.LumenOxygenGuide.start({scene, evidence: id => (retry ? corrections : firstEvidence).get(id)});
    }
    const resume = latestAction?.resume;
    stopObserving = bench.observeRun(record, sample => {
      latestSample = sample;
      guide?.observe(sample);
    }, {
      mode: !retry && mode === "free" ? "free" : "guided",
      stepId: retry ? reviewQueue[0]?.step.id : undefined,
      resume,
    });
  }

  async function load(nextScene = scene, undo) {
    stopTracking();
    latestAction = undo ?? null;
    latestSample = {};
    currentWarning = null;
    warning.hidden = true;
    scene = nextScene;
    busy = true;
    sceneError = false;
    const cover = document.querySelector("#lab-cover");
    const status = document.querySelector(".lumen-scene-status");
    cover.hidden = false;
    status.hidden = true;
    document.querySelector("#lab-cover-title").textContent = "正在布置实验台";
    document.querySelector("#lab-cover-text").textContent = "";
    render();
    try {
      await bench.loadScene(scene, undo?.checkpoint);
      if (phase === "work" || (phase === "retry" && retrySceneActive)) startTracking();
    } catch (error) {
      sceneError = true;
      status.querySelector("#scene-note").textContent = "实验台加载失败，点「重置」重试。";
      status.hidden = false;
      console.error(error);
    } finally {
      busy = false;
      cover.hidden = true;
      render();
    }
  }

  function finish() {
    if (phase !== "work") return;
    stopTracking();
    deadline = 0;
    try {
      finalSnapshot = bench.snapshot();
    } catch (error) {
      console.error(error);
      finalSnapshot = null;
    }
    reviewQueue = steps.map(step => ({step, events: errors.filter(error => error.id === step.id)}))
      .filter(entry => entry.events.length);
    phase = reviewQueue.length ? "diagnose" : "transfer";
    drawer("task", true);
    render();
  }

  function record(evidence) {
    if (!stepIds.has(evidence.id)) return;
    if (phase === "work") {
      if (evidence.result === "error" && mode === "free") {
        errors.push(evidence);
        if (!currentWarning) {
          currentWarning = {evidence, undo: latestAction};
          const step = steps.find(entry => entry.id === evidence.id);
          warning.querySelector("strong").textContent = `${step.short} · ${step.title}`;
          warning.querySelector("p").textContent = errorText(evidence);
          warning.querySelector('[data-recovery="undo"]').hidden = !latestAction;
          warning.hidden = false;
          render();
        }
      }
      if (evidence.result !== "pass") return;
      firstEvidence.set(evidence.id, evidence);
      if (mode === "guided" && firstEvidence.size === steps.length) finish();
      else render();
      return;
    }
    if (phase !== "retry" || !retrySceneActive || evidence.id !== reviewQueue[0]?.step.id || evidence.result !== "pass") return;
    corrections.set(evidence.id, evidence);
    stopTracking();
    reviewQueue.shift();
    retrySceneActive = false;
    drawer("task", true);
    render();
  }

  function restart(nextMode) {
    mode = nextMode;
    phase = "work";
    transferChoice = null;
    retrySceneActive = false;
    deadline = 0;
    finalSnapshot = null;
    firstEvidence = new Map();
    errors = [];
    corrections = new Map();
    reviewQueue = [];
    drawer("task", !matchMedia("(orientation: portrait)").matches || !compact.matches || mode !== "guided");
    void load(mode === "guided" ? "prepared" : "equipment");
  }

  function ask(title, message, label) {
    dialog.querySelector("#lab-dialog-title").textContent = title;
    dialog.querySelector("#lab-dialog-message").textContent = message;
    dialog.querySelector("#lab-dialog-confirm").textContent = label;
    dialog.returnValue = "cancel";
    return new Promise(resolve => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), {once: true});
      dialog.showModal();
    });
  }

  function updateTimer() {
    const timer = document.querySelector("#timer");
    if (!deadline || phase !== "work") {
      timer.textContent = "触碰台面开始计时 · 6 分钟";
      return;
    }
    const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    timer.textContent = `剩余 ${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    if (seconds === 0) finish();
  }

  function downloadReport() {
    const report = {lesson: "高锰酸钾制氧气", version: "0.6.1", mode,
      evidenceSource: "nb-apparatus", firstAttempt: [...firstEvidence.values()], errors,
      corrections: [...corrections.values()], snapshot: finalSnapshot,
      transfer: {...transfer.options[transferChoice], correct: transferChoice === transfer.correct}};
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], {type: "application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "高锰酸钾制氧气-实验报告.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  panel.addEventListener("click", event => {
    const option = event.target.closest("[data-choice]");
    if (option && phase === "transfer") setChoice(option);

    if (event.target.id === "submit-lesson-choice" && phase === "transfer" && transferChoice !== null) {
      phase = "report";
      render();
    }
    if (event.target.id === "review-diagnosis" && phase === "diagnose") {
      phase = "retry";
      render();
    }
    if (event.target.id === "repeat-step" && !busy && phase === "retry" && !retrySceneActive && reviewQueue.length) {
      retrySceneActive = true;
      if (compact.matches && matchMedia("(orientation: portrait)").matches) drawer("task", false);
      void load(reviewQueue[0].step.id);
    }
    if (event.target.id === "start-transfer" && phase === "retry" && !reviewQueue.length) {
      phase = "transfer";
      render();
    }
    if (event.target.id === "save-report") downloadReport();
    if (event.target.id === "repeat-run") restart(mode);
  });
  document.querySelector(".mode-picker").addEventListener("click", async event => {
    const next = event.target.closest("[data-mode]")?.dataset.mode;
    if (!next || next === mode || busy) return;
    if (phase === "report" || await ask("切换实验模式", "切换后将开始一轮新的实验。", "切换")) restart(next);
  });
  reset.addEventListener("click", async () => {
    if (!sceneError && !await ask("重置台面", "器材将回到当前实验的起点。", "重置")) return;
    if (phase === "work") {
      firstEvidence.clear();
    }
    void load();
  });
  warning.addEventListener("click", event => {
    const action = event.target.closest("[data-recovery]")?.dataset.recovery;
    if (!action || !currentWarning || busy) return;
    const {undo} = currentWarning;
    currentWarning = null;
    warning.hidden = true;
    if (action === "undo" && undo) {
      firstEvidence = new Map(undo.evidence);
      void load(scene, undo);
    } else {
      render();
    }
  });
  end.addEventListener("click", async () => {
    if (await ask("结束本轮实验", "结束后将查看本轮的实验记录。", "结束实验")) finish();
  });
  taskToggle.addEventListener("click", () => drawer("task", panel.hidden));
  equipmentToggle.addEventListener("click", () => drawer("equipment", equipmentToggle.getAttribute("aria-expanded") === "false"));
  document.querySelector("#close-equipment").addEventListener("click", () => {
    drawer("equipment", false);
    equipmentToggle.focus();
  });
  compact.addEventListener("change", event => {
    if (event.matches && !panel.hidden) drawer("equipment", false);
    requestAnimationFrame(bench.fit);
  });
  document.addEventListener("pointerdown", event => {
    if (busy || sceneError || phase !== "work" || !(event.target instanceof HTMLCanvasElement)) return;
    if (mode === "exam" && !deadline) deadline = Date.now() + 360_000;
    if (mode === "free" && event.isPrimary && event.button === 0 && !currentWarning) {
      const checkpoint = bench.checkpoint();
      if (checkpoint) latestAction = {checkpoint, evidence: [...firstEvidence],
        resume: {completed: [...firstEvidence.keys()], sample: latestSample}};
    }
    updateTimer();
  }, true);
  drawer("equipment", false);
  restart(mode);
  setInterval(updateTimer, 300);
})();
