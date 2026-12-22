// The template and its styles must be in place when Umi starts the editor.
(() => {
  const lessonId = new URLSearchParams(location.search).get("lesson") ?? "";
  const isOxygen = lessonId === "oxygen";
  const isExperiment = /^experiment-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lessonId);
  const isPractice = /^practice-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lessonId);
  const entry = new URL(document.currentScript.src);
  const lessonDirectory = new URL("./", entry);
  const assetUrl = path => {
    const url = new URL(path, lessonDirectory);
    url.search = entry.search;
    url.searchParams.set("lessonRevision", "guided-layout-46");
    return url;
  };

  if (!isOxygen && !isExperiment && !isPractice) {
    document.querySelector("#editor-manifest").href = "manifest.json";
    document.querySelector("#editor-favicon").href = "chem.ico";
    document.title = "化学虚拟实验室";
    return;
  }

  // NB reads this when it creates its renderer and applies it to the whole workbench.
  // Its logical canvas uses the 2048 × 1536 preset and expands to fit the viewport.
  if (!(Number(window.__nb_resolution) > 0)) {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const width = Math.min(4096, Math.max(2048, 1536 * aspect));
    const height = Math.min(4096, Math.max(1536, 2048 / aspect));
    const density = 1.2 * Math.sqrt(Math.max(1, window.devicePixelRatio || 1));
    // Limit the backing store on tall screens and high density displays.
    window.__nb_resolution = Math.min(density, 1.5, 4096 / Math.max(width, height),
      Math.sqrt(7_500_000 / (width * height)));
  }

  // Bump these when revised PNGs are referenced by cached equipment atlases.
  const assetVersions = [
    [/\/libs\/chem\/assets\/container\/(?:GasBottle|(?:Wide|Wild|Narrow)MouthedBottle|DryingBottle|DirtCup|PlasticWashBottle|Beaker|SmallBeaker|BigBeaker|HugeBeaker|PlasticHugeBeaker|ConicalFlask(?:100ml|250ml(?:WithSideNeck)?)|Acid(?:Brown|Glass)DroppingBottle|BasicDroppingBottle|NaClOBottle|ToiletCleaner)(?:_conf)?\.(?:json|png)$/i, "oval-bases-4"],
    [/\/libs\/chem\/assets\/liquidMedicine\/(?:brown|white)(?:_conf)?\.(?:json|png)$/i, "oval-bases-4"],
    [/\/libs\/chem\/assets\/assist\/(?:ADropper|AlcoholBurner|Cotton|ElevatorPlatform|Flume|GlassSheet|HotTowel|IronClamp|IronSupport|LabSpoon|Match|PaperChannel|RubberCatheter|WoodenStick)(?:_conf)?\.(?:json|png)$/i, "bench-equipment-6"],
    [/\/libs\/chem\/assets\/solidMedicine\/brown\.json$/i, "amber-light-1"],
    [/\/libs\/chem\/assets\/solidMedicine\/(?:brown|white|blockWhite)(?:_conf)?\.(?:json|png)$/i, "reagent-reference-3"],
    [/\/libs\/chem\/assets\/gasMedicine\/(?:gasBag|gasWhite)(?:_conf)?\.(?:json|png)$/i, "oval-bases-4"],
    [/\/libs\/chem\/allEquipmentMessage\.json$/i, "reagent-perspective-2"],
    [/\/assets\/chemIcons\/gas\/e15826d3(?:-v2)?\.png$/i, "reagent-perspective-2"],
    [/\/libs\/chem\/assets\/container\/GasCollectingBottle(?:OfDivide)?(?:_conf)?\.(?:json|png)$/i, "oval-bases-4"],
    [/\/libs\/chem\/assets\/assist\/(?:NonPorousRubberPlug(?:Big|Small|Huge)|(?:Single|Double)HoleRubberPlug(?:Big|Small))(?:_conf)?\.(?:json|png)$/i, "material-reference-3"],
    [/\/libs\/chem\/assets\/assist\/(?:RubberCatheterBrown|CatheterSoft|RotateGlassCatheter|GasTailGlassCatheter(?:120)?|GlassCatheter(?:Left|Right)?|GlassRubberCatheter|StraightGlassCatheter(?:Short|Virtual)?)(?:_conf)?\.(?:json|png)$/i, "material-reference-1"],
    [/\/libs\/chem\/assets\/catheterSoft(?:Left)?\.png$/i, "material-reference-1"],
    [/\/assets\/chemIcons\/aid\/(?:423017cc|dcbe1213)\.png$/i, "material-reference-3"],
    [/\/assets\/chemIcons\/aid\/(?:04f184c1|17c7b42c|bd41e82e|e7f010b3|a31d8f56|cfdf0c17|d85e0495)\.png$/i, "material-reference-1"],
    [/\/assets\/chemIcons\/aid\/(?:2ad16231|9c08e492|35b6210a)\.png$/i, "oxygen-equipment-refs-1"],
    [/\/assets\/chemIcons\/(?:aid\/f7651dd6|reactor\/(?:c4db6b11|b3fd337a))\.png$/i, "clear-glass-ref-2"],
    [/\/assets\/chemIcons\/aid\/(?:36d3de17|383965a0|3e4034b6|5e8be307|671a8da4)\.png$/i, "bench-front-reference-2"],
    [/\/assets\/chemIcons\/aid\/(?:403ee81b|b7671e43|e0888ae7)\.png$/i, "bench-equipment-6"],
    [/\/assets\/chemIcons\/solid\/70c9920b\.png$/i, "amber-light-1"],
    [/\/assets\/chemIcons\/solid\/(?:2a883a0c|2e18462c|423f99d2|7716da2c|d6503a8b|f57c499f)\.png$/i, "amber-photo-3"],
  ];
  const openRequest = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...parameters) {
    if (typeof method === "string" && method.toUpperCase() === "GET") {
      const requestUrl = new URL(url, document.baseURI);
      if (requestUrl.origin === location.origin) {
        const version = assetVersions.find(([pattern]) => pattern.test(requestUrl.pathname))?.[1];
        if (version) {
          requestUrl.searchParams.set("v", version);
          url = requestUrl.href;
        }
      }
    }
    return openRequest.call(this, method, url, ...parameters);
  };

  document.documentElement.classList.add("oxygen-entry");
  document.body.classList.add("lumen-oxygen");
  document.querySelector("#editor-favicon").href = "data:,";
  document.title = isOxygen ? "高锰酸钾制氧气 · 虚拟实验室" : "虚拟实验课例";

  if (isOxygen) {
    // Umi also writes the title when its editor route mounts.
    const oxygenTitle = document.title;
    new MutationObserver(() => {
      if (document.title !== oxygenTitle) document.title = oxygenTitle;
    }).observe(document.querySelector("title"), {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  const styles = isPractice
    ? ["lesson.css", "bench-depth.css"]
    : ["lesson.css", "bench-depth.css", "equipment-touch.css", "guide-ui.css"];
  for (const filename of styles) {
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = assetUrl("oxygen/" + filename);
    document.head.append(style);
  }

  const template = document.querySelector("#lab-workbench-ui");
  const layout = template.content.cloneNode(true);
  if (!isOxygen) layout.querySelector(".lumen-title h1").textContent = "虚拟实验课例";
  if (isPractice) {
    document.body.classList.add("equipment-closed");
    for (const selector of [".mode-picker", "#toggle-equipment", "#end-run", "#lumen-guide-layer"]) {
      layout.querySelector(selector).remove();
    }
    layout.querySelector("#reset-lab span").textContent = "重新开始";
  }
  document.body.append(layout);

  const lighting = document.createElement("script");
  lighting.type = "module";
  lighting.src = assetUrl("oxygen/bench-depth.js");
  document.body.append(lighting);

  const lessonScript = document.createElement("script");
  lessonScript.type = "module";
  lessonScript.src = assetUrl(isPractice ? "studio/lesson.js" : "workbench.js");
  document.body.append(lessonScript);
})();

