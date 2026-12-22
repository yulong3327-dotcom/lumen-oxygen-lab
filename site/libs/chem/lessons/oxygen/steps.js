export const collectionReminder = "当导管口气泡连续均匀时，再收集气体。";

export const steps = [
  {id: "leak", short: "查", title: "检查气密性", actions: [
    "把导管口浸入水槽。", "用热毛巾捂住试管，观察导管口是否冒泡。", "移回毛巾，再把导管口移出水面。",
  ]},
  {id: "load", short: "装", title: "将药品送入试管并放棉花", actions: [
    "拔下带导管的胶塞，将试管横放，管口朝右。",
    "打开试剂瓶，用药匙取 15 g 高锰酸钾，倒入纸槽。",
    "把纸槽送到试管底部，待试管竖起后，轻轻向上拖出纸槽。", "在试管口内侧放入棉花。",
  ]},
  {id: "secure", short: "定", title: "固定装置", actions: [
    "塞紧带导管的胶塞。", "把试管夹在铁架台上。", "转动铁夹，让试管口略向下。",
  ]},
  {id: "heat", short: "点", title: "调高度、点灯、预热", actions: [
    "调整升降台或酒精灯，使火焰对准试管底部。", "取下灯帽，用火柴点燃酒精灯。", "轻轻晃动酒精灯进行预热。",
  ]},
  {id: "collect", short: "收", title: "排水集气", note: collectionReminder, actions: [
    "将导管口伸入水槽排气。", `${collectionReminder} 此时把导管口伸入倒置的集气瓶。`,
    "待水位降到瓶口，把导管口挪到瓶口旁，保持在水中。", "用玻璃片盖严瓶口，取出集气瓶并正放在台面上。",
  ]},
  {id: "withdraw", short: "离", title: "移出导管", actions: ["确认集气瓶已正放在台面上，再把导管口移出水面。"]},
  {id: "stop", short: "熄", title: "熄灭酒精灯", actions: ["用灯帽盖灭酒精灯。"]},
];
