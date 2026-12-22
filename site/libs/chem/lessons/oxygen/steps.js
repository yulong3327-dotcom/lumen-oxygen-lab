export const collectionReminder = "当导管口气泡连续均匀时，再收集气体。";

export const steps = [
  {id: "leak", short: "查", title: "检查气密性", actions: [
    ["check-immerse", "把导管口浸入水槽。"],
    ["check-bubbles", "用热毛巾捂住试管，观察导管口冒泡。"],
    ["check-remove-towel", "移开热毛巾。"],
    ["check-remove-outlet", "把导管口移出水面。"],
  ]},
  {id: "load", short: "装", title: "将药品送入试管并放棉花", actions: [
    ["load-unplug", "拔下带导管的胶塞。"],
    ["load-horizontal", "转动试管，使试管横放、管口朝右。"],
    ["load-open-reagent", "打开高锰酸钾试剂瓶。"],
    ["load-scoop", "用药匙取 15 g 高锰酸钾。"],
    ["load-fill-paper", "把药品倒入纸槽。"],
    ["load-insert-paper", "把纸槽送到试管底部，等待试管自动竖起。"],
    ["load-remove-paper", "轻轻向上拖出纸槽。"],
    ["load-cotton", "在试管口内侧放入棉花。"],
  ]},
  {id: "secure", short: "定", title: "固定装置", actions: [
    ["setup-plug", "塞紧带导管的胶塞。"],
    ["setup-clamp", "把试管夹在铁架台上。"],
    ["setup-tilt", "转动铁夹，让试管口略向下。"],
  ]},
  {id: "heat", short: "点", title: "调高度、点灯、预热", actions: [
    ["heat-align", "调整升降台或酒精灯，使火焰对准试管底部。"],
    ["heat-uncap", "取下酒精灯的灯帽。"],
    ["heat-match", "取出并点燃一根火柴。"],
    ["heat-ignite", "用火柴点燃酒精灯。"],
    ["heat-preheat", "轻轻晃动酒精灯进行预热。"],
  ]},
  {id: "collect", short: "收", title: "排水集气", note: collectionReminder, actions: [
    ["collect-immerse", "将导管口伸入水槽排气。"],
    ["collect-purge", "等待导管口冒出连续均匀的气泡。"],
    ["collect-enter", "把导管口伸入倒置的集气瓶。"],
    ["collect-full", "等瓶内水位降到瓶口。"],
    ["collect-clear-mouth", "把导管口挪到瓶口旁，保持在水中。"],
    ["collect-seal", "用玻璃片盖严瓶口。"],
    ["collect-lift", "从水槽中取出盖好的集气瓶。"],
    ["collect-upright", "把集气瓶转正并放在台面上。"],
  ]},
  {id: "withdraw", short: "离", title: "移出导管", actions: [
    ["withdraw-outlet", "确认集气瓶已正放在台面上，再把导管口移出水面。"],
  ]},
  {id: "stop", short: "熄", title: "熄灭酒精灯", actions: [
    ["stop-flame", "用灯帽盖灭酒精灯。"],
  ]},
];
