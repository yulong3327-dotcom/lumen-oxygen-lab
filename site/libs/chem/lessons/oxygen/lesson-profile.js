import {loadScene} from "./nb.js?v=guided-layout-52";
import {observeRun} from "./observe-run.js?v=guided-layout-52";
import {start as startGuide} from "./guide.js?v=guided-layout-52";
import {steps} from "./steps.js?v=guided-layout-52";

const transferQuestion = {
  prompt: "另一套制氧装置改用向上排空气法收集。怎样判断氧气已经收集满？",
  options: [
    {label: "带火星的木条在瓶口复燃"},
    {label: "带火星的木条在瓶底复燃"},
    {label: "导管口开始有气体逸出"},
  ],
  correct: 0,
  explanation: "在瓶口检验。木条在瓶口复燃，说明氧气已充满集气瓶。",
};
export const oxygenLesson = {
  title: "高锰酸钾制氧气",
  workTitle: "在台面完成制氧",
  guidedText: "连续 5 秒未操作，小手会短暂提示，并间隔出现。闲置器材可以移动，当前装置请按提示操作。进行步骤以外的交互时，需退回操作前再试。",
  independentText: "在台面独立完成制氧和排水集气，完成后收好装置。",
  steps,
  questions: [transferQuestion],
  startScene: mode => mode === "guided" ? "prepared" : "display",
  load: loadScene,
  observeRun,
  startGuide,
};
