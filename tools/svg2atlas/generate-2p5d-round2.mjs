#!/usr/bin/env node
/** Round 2: KMnO4 amber bottle + remaining oxygen assist gear. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire("/tmp/svgtools/package.json");
const sharp = require("sharp");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const ASSIST = path.join(ROOT, "site/libs/chem/assets/assist");
const SOLID = path.join(ROOT, "site/libs/chem/assets/solidMedicine");
const ICONS = path.join(ROOT, "site/assets/chemIcons/aid");
const SOLID_ICONS = path.join(ROOT, "site/assets/chemIcons/solid");
const OUT_PREVIEW = path.join(ROOT, "tools/svg2atlas/preview");

function stops(id, colors, vertical = false) {
  const coords = vertical ? `x1="0" y1="0" x2="0" y2="1"` : `x1="0" y1="0" x2="1" y2="0"`;
  return `<linearGradient id="${id}" ${coords}>${colors
    .map((c, i) => `<stop offset="${(i / (colors.length - 1)).toFixed(3)}" stop-color="${c}"/>`)
    .join("")}</linearGradient>`;
}

function svg(w, h, body, extraDefs = "") {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    ${stops("amber", ["#2a1408", "#6b3412", "#8a4a18", "#c48a3a", "#5a2c0e", "#3a1d0c"])}
    ${stops("amberV", ["#3a1d0c", "#8a4a18", "#5a2c0e", "#c48a3a", "#2a1408"], true)}
    ${stops("cork", ["#6b4423", "#c4a06a", "#8a6238", "#d4b888", "#5a3818"])}
    ${stops("glass", ["#9eb4c6aa", "#ffffffcc", "#c7d7e466", "#7f96a8aa", "#dce8f0bb"])}
    ${stops("rubber", ["#5a3a22", "#a87848", "#7a5028", "#c49868", "#4a2e18"])}
    ${stops("wood", ["#c9a46a", "#e8d2a8", "#b8894e", "#f0e0c0", "#9a6e3a"])}
    ${stops("blueCloth", ["#1e6bb8", "#3d9adf", "#2a7fc9", "#5eb0ef", "#185896"], true)}
    ${stops("rodSteel", ["#687582", "#d7e0e8", "#8795a2", "#f7fafc", "#9aa7b3", "#6b7885"])}
    <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="1.4" stdDeviation="1.2" flood-color="#182534" flood-opacity=".28"/>
    </filter>
    ${extraDefs}
  </defs>
  ${body}
</svg>`;
}

async function raster(svgText, w, h) {
  return sharp(Buffer.from(svgText)).resize(w, h, { fit: "fill" }).ensureAlpha().png().toBuffer();
}

async function rebuildAtlas(atlasDir, atlasName, frameBuilders, { preserveUnknown = true } = {}) {
  const jsonPath = path.join(atlasDir, `${atlasName}.json`);
  const pngPath = path.join(atlasDir, `${atlasName}.png`);
  const meta = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const size = meta.meta.size;
  const base = preserveUnknown && fs.existsSync(pngPath)
    ? await sharp(pngPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    : await sharp({
        create: { width: size.w, height: size.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      }).raw().toBuffer({ resolveWithObject: true });
  const data = Buffer.from(base.data);
  const previewDir = path.join(OUT_PREVIEW, atlasName);
  fs.mkdirSync(previewDir, { recursive: true });
  let replaced = 0;
  for (const [frameKey, info] of Object.entries(meta.frames)) {
    const short = frameKey.split("/").pop();
    const builder =
      frameBuilders[short] ||
      frameBuilders[short.replace(/\.png$/i, "")] ||
      frameBuilders[`${short}.png`];
    if (!builder) {
      console.log(`  keep original: ${frameKey}`);
      continue;
    }
    const { x, y, w, h } = info.frame;
    const buf = await raster(builder(), w, h);
    fs.writeFileSync(
      path.join(previewDir, (short.endsWith(".png") ? short : `${short}.png`).replace(/[^\w.\u4e00-\u9fff-]+/g, "_")),
      buf,
    );
    const frame = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        const di = ((y + row) * size.w + (x + col)) * 4;
        const si = (row * w + col) * 4;
        data[di] = frame.data[si];
        data[di + 1] = frame.data[si + 1];
        data[di + 2] = frame.data[si + 2];
        data[di + 3] = frame.data[si + 3];
      }
    }
    replaced += 1;
    console.log(`  replace ${short} (${w}x${h})`);
  }
  if (!replaced) return;
  fs.writeFileSync(
    pngPath,
    await sharp(data, { raw: { width: size.w, height: size.h, channels: 4 } }).png().toBuffer(),
  );
  console.log(`wrote ${pngPath}`);
}

const brownFrames = {
  "广口瓶棕.png": () => {
    const w = 330, h = 471;
    return svg(w, h, `
      <ellipse cx="165" cy="450" rx="110" ry="14" fill="#24364a" opacity=".2"/>
      <defs>
        <linearGradient id="body" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#2a1408"/>
          <stop offset=".18" stop-color="#c48a3a" stop-opacity=".85"/>
          <stop offset=".38" stop-color="#5a2c0e"/>
          <stop offset=".55" stop-color="#8a4a18"/>
          <stop offset=".72" stop-color="#3a1d0c"/>
          <stop offset=".88" stop-color="#d4a060" stop-opacity=".7"/>
          <stop offset="1" stop-color="#2a1408"/>
        </linearGradient>
      </defs>
      <path d="M70 140 C55 190 50 280 58 360 Q62 420 165 435 Q268 420 272 360 C280 280 275 190 260 140 Q230 70 165 68 Q100 70 70 140 Z"
        fill="url(#body)" stroke="#3a1d0c" stroke-width="2"/>
      <path d="M90 150 C80 220 78 300 88 360" fill="none" stroke="#f0d4a0" stroke-opacity=".45" stroke-width="10" stroke-linecap="round"/>
      <path d="M240 160 C250 230 252 300 242 350" fill="none" stroke="#1a0c04" stroke-opacity=".35" stroke-width="8" stroke-linecap="round"/>
      <!-- neck -->
      <path d="M125 68 H205 V115 Q205 130 165 132 Q125 130 125 115 Z" fill="url(#body)" stroke="#3a1d0c" stroke-width="1.5"/>
      <ellipse cx="165" cy="68" rx="42" ry="12" fill="#5a2c0e" stroke="#c48a3a" stroke-width="2"/>
      <ellipse cx="165" cy="66" rx="28" ry="7" fill="#1a0c04" opacity=".55"/>
      <ellipse cx="165" cy="64" rx="28" ry="5" fill="none" stroke="#f0d4a0" stroke-opacity=".35" stroke-width="1.5"/>
      <!-- label like reference photo -->
      <rect x="95" y="210" width="140" height="92" rx="6" fill="#f7f4ee" stroke="#d8d0c4" stroke-width="1.5"/>
      <rect x="102" y="218" width="126" height="76" rx="3" fill="#fff" stroke="#e8e2d8"/>
      <text x="165" y="250" text-anchor="middle" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="20" font-weight="700" fill="#1d2b3b">高锰酸钾</text>
      <text x="165" y="278" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="18" font-weight="700" fill="#1d2b3b">KMnO₄</text>
    `);
  },
  "盖子.png": () => {
    const w = 185, h = 109;
    return svg(w, h, `
      <ellipse cx="92" cy="88" rx="70" ry="14" fill="#24364a" opacity=".15"/>
      <path d="M30 55 Q30 30 92 28 Q154 30 154 55 L148 85 Q148 98 92 100 Q36 98 36 85 Z" fill="url(#cork)" stroke="#5a3818" stroke-width="1.5"/>
      <ellipse cx="92" cy="40" rx="58" ry="16" fill="#e8d2a8" stroke="#8a6238"/>
      <ellipse cx="92" cy="36" rx="40" ry="8" fill="#fff" opacity=".35"/>
      <path d="M40 58 Q92 68 144 58" fill="none" stroke="#5a3818" stroke-opacity=".35" stroke-width="2"/>
    `);
  },
  "大号无孔塞.png": () => {
    const w = 153, h = 143;
    return svg(w, h, `
      <path d="M28 40 L125 40 L115 130 Q76 140 38 130 Z" fill="url(#cork)" stroke="#5a3818"/>
      <ellipse cx="76" cy="40" rx="50" ry="18" fill="#e8d2a8" stroke="#8a6238"/>
      <ellipse cx="76" cy="36" rx="32" ry="8" fill="#fff" opacity=".4"/>
      <path d="M40 70 L112 70" stroke="#fff" stroke-opacity=".2" stroke-width="3"/>
    `);
  },
  "747e3a79.png": () => {
    const w = 128, h = 114;
    return svg(w, h, `
      <path d="M24 30 L104 30 L96 100 Q64 108 32 100 Z" fill="url(#cork)" stroke="#5a3818"/>
      <ellipse cx="64" cy="30" rx="42" ry="14" fill="#e8d2a8" stroke="#8a6238"/>
    `);
  },
  "Bitmap 2": () => svg(64, 45, `
    <ellipse cx="32" cy="22" rx="28" ry="16" fill="url(#cork)" stroke="#5a3818"/>
    <ellipse cx="32" cy="16" rx="22" ry="8" fill="#e8d2a8"/>
  `),
  "Bitmap 1": () => svg(1, 1, `<rect width="1" height="1" fill="#0000"/>`),
  "Bitmap 1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1-1.png": () =>
    svg(1, 1, `<rect width="1" height="1" fill="#0000"/>`),
  "nb.pourLiquidOutImg": () => svg(32, 32, `<circle cx="16" cy="16" r="12" fill="#8a4a18" opacity=".5"/>`),
};

const plugFrames = {
  "5c07216c.png": () => {
    const w = 76, h = 71;
    return svg(w, h, `
      <path d="M12 18 L64 18 L58 62 Q38 68 18 62 Z" fill="url(#rubber)" stroke="#4a2e18"/>
      <ellipse cx="38" cy="18" rx="28" ry="12" fill="#c49868" stroke="#7a5028"/>
      <ellipse cx="38" cy="14" rx="16" ry="5" fill="#fff" opacity=".35"/>
    `);
  },
};

const catheterFrames = {
  "Bitmap 2": () => {
    const w = 141, h = 321;
    return svg(w, h, `
      <defs>
        <linearGradient id="tubeH" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#7f96a8" stop-opacity=".7"/>
          <stop offset=".3" stop-color="#ffffff" stop-opacity=".75"/>
          <stop offset=".55" stop-color="#c5d6e4" stop-opacity=".25"/>
          <stop offset=".8" stop-color="#6d8194" stop-opacity=".55"/>
          <stop offset="1" stop-color="#dce8f2" stop-opacity=".6"/>
        </linearGradient>
      </defs>
      <!-- vertical stem -->
      <path d="M55 8 H85 V220 Q85 250 70 255 Q55 250 55 220 Z" fill="url(#tubeH)" stroke="#8aa0b4" stroke-width="2"/>
      <path d="M60 14 V220" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/>
      <!-- bend to lower right -->
      <path d="M55 220 Q55 280 95 295 L125 305 Q135 308 132 298 L100 275 Q70 255 70 230" fill="url(#tubeH)" stroke="#8aa0b4" stroke-width="2"/>
      <ellipse cx="70" cy="10" rx="16" ry="6" fill="#e8f1f8" fill-opacity=".5" stroke="#9bb0c2"/>
      <ellipse cx="128" cy="300" rx="10" ry="6" fill="#e8f1f8" fill-opacity=".45" stroke="#9bb0c2"/>
      <!-- rubber sleeve near bend -->
      <path d="M58 200 H82 V235 Q70 242 58 235 Z" fill="url(#rubber)" stroke="#4a2e18"/>
    `);
  },
};

const rotateCatheterFrames = {
  rope: () => svg(100, 18, `
    <rect x="2" y="4" width="96" height="10" rx="5" fill="url(#glass)" stroke="#8aa0b4"/>
    <line x1="8" y1="7" x2="90" y2="7" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>
  `),
  oldRope: () => svg(33, 18, `
    <rect x="2" y="4" width="29" height="10" rx="5" fill="url(#rubber)" stroke="#4a2e18"/>
  `),
};

const rubberCatheterFrames = {
  "catheterSoftRubber.png": () => svg(128, 22, `
    <rect x="2" y="5" width="124" height="12" rx="6" fill="url(#rubber)" stroke="#4a2e18"/>
    <line x1="10" y1="8" x2="118" y2="8" stroke="#e8c898" stroke-opacity=".4" stroke-width="2"/>
  `),
  "a6bc04c7.png": () => svg(48, 24, `
    <rect x="2" y="6" width="44" height="12" rx="6" fill="url(#rubber)" stroke="#4a2e18"/>
  `),
  "c7d30e8e.png": () => svg(48, 24, `
    <rect x="2" y="6" width="44" height="12" rx="6" fill="#8a6238" stroke="#4a2e18"/>
  `),
};

const woodenStickFrames = {
  "faa2f5bc.png": () => svg(452, 14, `
    <rect x="0" y="2" width="452" height="10" rx="3" fill="url(#wood)" stroke="#9a6e3a"/>
    <line x1="8" y1="4" x2="440" y2="4" stroke="#fff8e8" stroke-opacity=".45" stroke-width="1.5"/>
  `),
  "Bitmap 2": () => svg(51, 14, `
    <rect x="0" y="2" width="51" height="10" rx="3" fill="url(#wood)" stroke="#9a6e3a"/>
  `),
  "Bitmap 4": () => svg(64, 53, `
    <ellipse cx="32" cy="26" rx="26" ry="20" fill="#c62828" stroke="#8b1a1a"/>
    <ellipse cx="32" cy="18" rx="12" ry="8" fill="#ff8a80" opacity=".55"/>
    <rect x="26" y="30" width="12" height="20" rx="2" fill="url(#wood)"/>
  `),
};

const paperChannelFrames = {
  "2667bb1d.png": () => svg(742, 24, `
    <path d="M8 4 L734 4 L728 20 L14 20 Z" fill="#e8eef4" stroke="#9bb0c2" stroke-width="1.5"/>
    <path d="M8 4 L734 4 L730 10 L12 10 Z" fill="#f7fbfe"/>
    <path d="M14 20 L728 20" stroke="#6d8194" stroke-opacity=".4"/>
  `),
  "a37fbdfa-1.png": () => svg(87, 23, `
    <rect x="2" y="6" width="83" height="11" rx="3" fill="#e8eef4" stroke="#9bb0c2"/>
  `),
};

const matchStickFrames = {
  "Bitmap 61.png": () => svg(105, 13, `
    <rect x="0" y="3" width="105" height="7" rx="2" fill="url(#wood)" stroke="#9a6e3a"/>
    <rect x="0" y="1" width="14" height="11" rx="4" fill="#c62828"/>
  `),
  "Bitmap 64": () => svg(105, 13, `
    <rect x="0" y="3" width="105" height="7" rx="2" fill="url(#wood)"/>
    <rect x="0" y="1" width="14" height="11" rx="4" fill="#ff7043"/>
  `),
  "Bitmap 63": () => svg(43, 21, `<ellipse cx="21" cy="10" rx="18" ry="8" fill="#ff7043" opacity=".85"/>`),
  "火柴头.png": () => svg(55, 13, `
    <rect x="12" y="3" width="43" height="7" rx="2" fill="url(#wood)"/>
    <ellipse cx="10" cy="6.5" rx="9" ry="6" fill="#c62828"/>
  `),
  "火柴头黑色.png": () => svg(55, 13, `
    <rect x="12" y="3" width="43" height="7" rx="2" fill="url(#wood)"/>
    <ellipse cx="10" cy="6.5" rx="9" ry="6" fill="#222"/>
  `),
};

const glassSheetFrames = {
  "3f3fd19e.png copy 2": () => svg(326, 35, `
    <path d="M10 6 L316 6 L310 28 L16 28 Z" fill="url(#glass)" stroke="#8aa0b4" stroke-width="1.5"/>
    <path d="M14 8 L312 8" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
    <path d="M16 28 L310 28" stroke="#5d7388" stroke-opacity=".35"/>
  `),
  // keep watermark-like chinese glyph frames mostly intact shape but clearer glass
  "人.png": () => svg(602, 676, `
    <rect x="40" y="40" width="522" height="596" rx="8" fill="url(#glass)" stroke="#8aa0b4" stroke-width="3"/>
    <path d="M60 60 L540 60" stroke="#fff" stroke-opacity=".4" stroke-width="4"/>
  `),
  "气.png": () => svg(106, 77, `
    <ellipse cx="53" cy="38" rx="40" ry="28" fill="#8ec8e8" fill-opacity=".35" stroke="#6aa0c4"/>
  `),
  "水珠.png": () => svg(280, 52, `
    ${Array.from({ length: 8 }, (_, i) => {
      const x = 20 + i * 32;
      return `<ellipse cx="${x}" cy="26" rx="8" ry="10" fill="#8ec8e8" fill-opacity=".55" stroke="#6aa0c4"/>`;
    }).join("")}
  `),
};

const hotTowelFrames = {
  "毛巾1.png": () => {
    const w = 735, h = 341;
    return svg(w, h, `
      <defs>
        <pattern id="terry" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.2" fill="#ffffff55"/>
          <circle cx="6" cy="6" r="1" fill="#0a3a7055"/>
        </pattern>
      </defs>
      <g filter="url(#softShadow)">
        <path d="M40 80 L680 40 L700 260 L60 300 Z" fill="url(#blueCloth)" stroke="#185896" stroke-width="2"/>
        <path d="M40 80 L680 40 L670 120 L50 160 Z" fill="#5eb0ef" opacity=".55"/>
        <path d="M40 80 L680 40 L700 260 L60 300 Z" fill="url(#terry)"/>
        <path d="M80 250 L640 210" stroke="#fff" stroke-opacity=".25" stroke-width="10"/>
        <path d="M100 120 L620 90" stroke="#0a3a70" stroke-opacity=".2" stroke-width="6"/>
      </g>
    `);
  },
  "Bitmap 2": () => svg(137, 199, `
    <path d="M20 20 L120 10 L125 170 L25 180 Z" fill="url(#blueCloth)" stroke="#185896"/>
    <path d="M20 20 L120 10 L118 40 L22 50 Z" fill="#5eb0ef" opacity=".5"/>
  `),
  "Mask group (3).png": () => svg(404, 581, `
    <path d="M40 40 L360 20 L380 520 L60 540 Z" fill="url(#blueCloth)" stroke="#185896"/>
    <path d="M40 40 L360 20 L355 80 L45 100 Z" fill="#5eb0ef" opacity=".45"/>
  `),
  "毛巾烧杯.png": () => svg(530, 505, `
    <path d="M60 80 L470 50 L490 420 L80 450 Z" fill="url(#blueCloth)" stroke="#185896"/>
    <ellipse cx="265" cy="250" rx="90" ry="110" fill="#dceaf4" fill-opacity=".35" stroke="#8aa0b4"/>
  `),
  "毛巾锥形瓶.png": () => svg(410, 460, `
    <path d="M40 60 L370 40 L385 390 L55 410 Z" fill="url(#blueCloth)" stroke="#185896"/>
    <path d="M160 120 L250 120 L280 340 L130 340 Z" fill="#dceaf4" fill-opacity=".3" stroke="#8aa0b4"/>
  `),
};

function iconCanvas(body) {
  return svg(128, 128, `
    <rect width="128" height="128" rx="18" fill="#edf3f9"/>
    <ellipse cx="64" cy="108" rx="40" ry="6" fill="#24364a" opacity=".12"/>
    ${body}`);
}

const moreIcons = {
  "f7651dd6.png": () => iconCanvas(`
    <path d="M28 48 L100 40 L104 78 L32 86 Z" fill="url(#glass)" stroke="#8aa0b4"/>
    <path d="M30 50 L98 42" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>
  `),
  "383965a0.png": () => iconCanvas(`
    <path d="M28 48 L100 36 L108 84 L36 96 Z" fill="url(#blueCloth)" stroke="#185896"/>
    <path d="M28 48 L100 36 L98 52 L30 64 Z" fill="#5eb0ef" opacity=".5"/>
  `),
  "423017cc.png": () => iconCanvas(`
    <path d="M40 40 L88 40 L80 96 Q64 104 48 96 Z" fill="url(#rubber)" stroke="#4a2e18"/>
    <ellipse cx="64" cy="40" rx="26" ry="10" fill="#c49868"/>
  `),
  "d85e0495.png": () => iconCanvas(`
    <path d="M58 24 H72 V78 Q72 96 88 102" fill="none" stroke="url(#rodSteel)" stroke-width="10" stroke-linecap="round"/>
    <path d="M58 24 H72 V78 Q72 96 88 102" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="3" stroke-linecap="round"/>
  `),
  "04f184c1.png": () => iconCanvas(`
    <path d="M30 64 H70 Q90 64 98 48" fill="none" stroke="url(#glass)" stroke-width="8" stroke-linecap="round"/>
    <rect x="28" y="58" width="18" height="12" rx="4" fill="url(#rubber)"/>
  `),
  "17c7b42c.png": () => iconCanvas(`
    <rect x="24" y="58" width="80" height="12" rx="6" fill="url(#rubber)" stroke="#4a2e18"/>
  `),
  "9c08e492.png": () => iconCanvas(`
    <path d="M20 56 L108 48 L104 72 L24 80 Z" fill="#e8eef4" stroke="#9bb0c2"/>
    <path d="M20 56 L108 48 L106 56 L22 64 Z" fill="#f7fbfe"/>
  `),
  "2ad16231.png": () => iconCanvas(`
    <rect x="30" y="30" width="10" height="70" rx="3" fill="url(#wood)" stroke="#9a6e3a"/>
    <line x1="33" y1="34" x2="33" y2="96" stroke="#fff8e8" stroke-opacity=".45"/>
  `),
};

async function writeIcon(dir, file, builder) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), await raster(builder(), 128, 128));
  console.log(`icon ${file}`);
}

async function main() {
  fs.mkdirSync(OUT_PREVIEW, { recursive: true });
  console.log("brown (KMnO4 bottle)");
  await rebuildAtlas(SOLID, "brown", brownFrames, { preserveUnknown: false });
  console.log("NonPorousRubberPlugBig");
  await rebuildAtlas(ASSIST, "NonPorousRubberPlugBig", plugFrames, { preserveUnknown: false });
  console.log("GasTailGlassCatheter");
  await rebuildAtlas(ASSIST, "GasTailGlassCatheter", catheterFrames, { preserveUnknown: false });
  console.log("RotateGlassCatheter");
  await rebuildAtlas(ASSIST, "RotateGlassCatheter", rotateCatheterFrames, { preserveUnknown: false });
  console.log("RubberCatheter");
  await rebuildAtlas(ASSIST, "RubberCatheter", rubberCatheterFrames, { preserveUnknown: false });
  console.log("WoodenStick");
  await rebuildAtlas(ASSIST, "WoodenStick", woodenStickFrames, { preserveUnknown: false });
  console.log("PaperChannel");
  await rebuildAtlas(ASSIST, "PaperChannel", paperChannelFrames, { preserveUnknown: false });
  console.log("MatchStick");
  await rebuildAtlas(ASSIST, "MatchStick", matchStickFrames, { preserveUnknown: false });
  console.log("GlassSheet");
  await rebuildAtlas(ASSIST, "GlassSheet", glassSheetFrames, { preserveUnknown: true });
  console.log("HotTowel");
  await rebuildAtlas(ASSIST, "HotTowel", hotTowelFrames, { preserveUnknown: false });
  for (const [file, builder] of Object.entries(moreIcons)) {
    await writeIcon(ICONS, file, builder);
  }
  // KMnO4 medicon — amber bottle with label
  await writeIcon(SOLID_ICONS, "70c9920b.png", () =>
    iconCanvas(`
      <path d="M44 48 C40 70 42 96 48 108 Q64 116 80 108 C86 96 88 70 84 48 Q76 34 64 34 Q52 34 44 48 Z" fill="url(#amber)" stroke="#3a1d0c"/>
      <rect x="48" y="68" width="32" height="22" rx="2" fill="#f7f4ee"/>
      <text x="64" y="83" text-anchor="middle" font-size="7" font-weight="700" fill="#1d2b3b" font-family="sans-serif">KMnO₄</text>
      <ellipse cx="64" cy="36" rx="10" ry="4" fill="#c4a06a"/>
    `),
  );
  console.log("done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
