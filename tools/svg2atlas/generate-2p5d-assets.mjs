#!/usr/bin/env node
/**
 * Rebuild oxygen-lab equipment atlases with Gemini-style 2.5D metallic SVGs.
 * Keeps TexturePacker frame rects identical so _conf.json / engine layout stay valid.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire("/tmp/svgtools/package.json");
const sharp = require("sharp");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const ASSIST = path.join(ROOT, "site/libs/chem/assets/assist");
const CONTAINER = path.join(ROOT, "site/libs/chem/assets/container");
const ICONS = path.join(ROOT, "site/assets/chemIcons/aid");
const OUT_PREVIEW = path.join(ROOT, "tools/svg2atlas/preview");

const STEEL = {
  rod: ["#687582", "#d7e0e8", "#8795a2", "#f7fafc", "#9aa7b3", "#6b7885", "#d9e1e8"],
  plate: ["#cfd8e1", "#eef3f7", "#9aa7b4", "#dce4eb", "#7f8c99"],
  dark: ["#171d23", "#414b55", "#151a20", "#303a44", "#11161b"],
  baseTop: ["#596675", "#323d49"],
  baseFace: ["#252e38", "#141a20", "#080c10"],
};

function stops(id, colors, vertical = false) {
  const coords = vertical
    ? `x1="0" y1="0" x2="0" y2="1"`
    : `x1="0" y1="0" x2="1" y2="0"`;
  return `<linearGradient id="${id}" ${coords}>${colors
    .map((c, i) => `<stop offset="${(i / (colors.length - 1)).toFixed(3)}" stop-color="${c}"/>`)
    .join("")}</linearGradient>`;
}

function noise(id = "grain") {
  return `<filter id="${id}" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9 0.08" numOctaves="2" stitchTiles="stitch" result="n"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.58  0 0 0 0 0.62  0 0 0 0.18 0" in="n" result="g"/>
    <feBlend in="SourceGraphic" in2="g" mode="soft-light"/>
  </filter>`;
}

function svg(w, h, body, extraDefs = "") {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    ${stops("rodSteel", STEEL.rod)}
    ${stops("plateSteel", STEEL.plate, true)}
    ${stops("plateSteelH", STEEL.plate)}
    ${stops("darkKnob", STEEL.dark)}
    ${stops("baseTop", STEEL.baseTop, true)}
    ${stops("baseFace", STEEL.baseFace, true)}
    ${stops("glassEdge", ["#ffffffcc", "#b8c7d688", "#6d7f9088", "#dfe8f0aa"], true)}
    ${stops("amber", ["#3a1d0c", "#8a4a18", "#5a2c0e", "#c48a3a", "#2a1408"], true)}
    ${stops("orange", ["#ff7a2f", "#ff9a4a", "#e85a12", "#ffb06a"], true)}
    ${noise()}
    <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="1.2" stdDeviation="1.1" flood-color="#182534" flood-opacity=".28"/>
    </filter>
    ${extraDefs}
  </defs>
  ${body}
</svg>`;
}

async function raster(svgText, w, h) {
  return sharp(Buffer.from(svgText))
    .resize(w, h, { fit: "fill" })
    .ensureAlpha()
    .png()
    .toBuffer();
}

/* ---------------- ElevatorPlatform frames ---------------- */

const elevatorFrames = {
  "4d4cc856.png": () => {
    const w = 360, h = 53;
    return svg(w, h, `
      <g filter="url(#softShadow)">
        <rect x="2" y="14" width="356" height="37" rx="6" fill="url(#plateSteel)" stroke="#6f7d8a" stroke-width="1"/>
        <rect x="0" y="2" width="360" height="16" rx="3" fill="url(#plateSteelH)" stroke="#8a98a6" stroke-width="1"/>
        <rect x="1" y="3" width="358" height="3" rx="1.5" fill="#ffffff" opacity=".55"/>
        <rect x="18" y="26" width="78" height="12" rx="6" fill="#0d1218" stroke="#3a4550" stroke-width=".8"/>
        <rect x="20" y="28" width="74" height="2" fill="#ffffff" opacity=".18"/>
        <circle cx="318" cy="33" r="9" fill="url(#rodSteel)" stroke="#5d6975" stroke-width="1"/>
        <path d="M312 33h12M318 27v12" stroke="#2a333c" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="318" cy="33" r="9" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>
      </g>`);
  },
  "17ff65b3.png": () => {
    const w = 284, h = 28;
    return svg(w, h, `
      <rect x="0" y="2" width="284" height="24" rx="5" fill="url(#plateSteel)" stroke="#5d6975" stroke-width="1"/>
      <rect x="1" y="3" width="282" height="3" fill="#fff" opacity=".4"/>
      <rect x="14" y="9" width="70" height="10" rx="5" fill="#0b1016" stroke="#3a4550" stroke-width=".7"/>
      <rect x="16" y="11" width="66" height="1.5" fill="#fff" opacity=".15"/>`);
  },
  "d007c069.png": () => {
    const w = 360, h = 45;
    return svg(w, h, `
      <path d="M8 18 L352 18 L348 43 L12 43 Z" fill="url(#baseFace)" stroke="#11171d" stroke-width="1"/>
      <path d="M4 4 L356 4 L352 20 L8 20 Z" fill="url(#baseTop)" stroke="#4b5865" stroke-width="1"/>
      <path d="M10 5 L350 5" stroke="#aab5bf" stroke-opacity=".45" stroke-width="1.2"/>
      <rect x="92" y="10" width="176" height="22" rx="8" fill="#0a0e13" stroke="#3a4550" stroke-width=".8"/>
      <rect x="94" y="12" width="172" height="2" fill="#fff" opacity=".12"/>`);
  },
  "931d0e2d.png": () => {
    const w = 336, h = 32;
    return svg(w, h, `
      <rect x="0" y="2" width="336" height="28" rx="5" fill="url(#plateSteel)" stroke="#5d6975" stroke-width="1" filter="url(#grain)"/>
      <rect x="1" y="3" width="334" height="3" fill="#fff" opacity=".42"/>
      <rect x="16" y="10" width="86" height="12" rx="6" fill="#0b1016"/>
      <circle cx="300" cy="16" r="8" fill="url(#rodSteel)" stroke="#5d6975"/>
      <path d="M295 16h10M300 11v10" stroke="#2a333c" stroke-width="1.5" stroke-linecap="round"/>`);
  },
  "09dd8c26.png": axleArm,
  "10fb15c7.png": axleArm,
  "4a47a0db.png": axleArm,
  "fb5c81ed.png": axleArm,
  "b0f995a3.png": () => {
    const w = 316, h = 68;
    return svg(w, h, `
      <g filter="url(#softShadow)">
        <rect x="2" y="24" width="232" height="14" rx="7" fill="url(#rodSteel)" stroke="#687582"/>
        <line x1="10" y1="27" x2="220" y2="27" stroke="#fff" stroke-opacity=".75" stroke-width="1.2"/>
        <rect x="220" y="18" width="28" height="26" rx="6" fill="url(#plateSteel)" stroke="#5d6975"/>
        <rect x="242" y="8" width="66" height="52" rx="12" fill="url(#rodSteel)" stroke="#5d6975"/>
        <line x1="250" y1="14" x2="250" y2="54" stroke="#fff" stroke-opacity=".55"/>
        <line x1="300" y1="14" x2="300" y2="54" stroke="#586673" stroke-opacity=".55"/>
        ${Array.from({ length: 9 }, (_, i) => {
          const x = 248 + i * 6.5;
          return `<line x1="${x}" y1="12" x2="${x}" y2="56" stroke="#2f3944" stroke-opacity=".35" stroke-width="1"/>`;
        }).join("")}
      </g>`);
  },
  "79071510.png": () => {
    const w = 13, h = 128;
    const ribs = Array.from({ length: 32 }, (_, i) => {
      const y = i * 4;
      return `<rect x="1" y="${y}" width="11" height="3" rx="1" fill="${i % 2 ? "#8e9aa6" : "#c5ced6"}"/>`;
    }).join("");
    return svg(w, h, `<rect width="13" height="128" fill="#6b7885"/>${ribs}`);
  },
  "5e6298e9.png": () => {
    const w = 22, h = 22;
    return svg(w, h, `
      <circle cx="11" cy="11" r="10" fill="url(#rodSteel)" stroke="#5d6975"/>
      <circle cx="11" cy="11" r="10" fill="none" stroke="#fff" stroke-opacity=".35"/>
      <path d="M6 11h10M11 6v10" stroke="#2a333c" stroke-width="2" stroke-linecap="round"/>`);
  },
};

function axleArm() {
  const w = 315, h = 30;
  return svg(w, h, `
    <g filter="url(#softShadow)">
      <rect x="0" y="3" width="315" height="24" rx="12" fill="url(#plateSteel)" stroke="#5d6975" stroke-width="1"/>
      <rect x="2" y="5" width="311" height="4" rx="2" fill="#fff" opacity=".45"/>
      <circle cx="157" cy="15" r="5.5" fill="#1a222a" stroke="#9aa7b3" stroke-width="1.2"/>
      <circle cx="157" cy="15" r="2.2" fill="#d7e0e8"/>
      <circle cx="292" cy="15" r="9" fill="url(#rodSteel)" stroke="#5d6975"/>
      <path d="M286.5 15h11M292 9.5v11" stroke="#2a333c" stroke-width="1.7" stroke-linecap="round"/>
      <circle cx="292" cy="15" r="9" fill="none" stroke="#fff" stroke-opacity=".3"/>
    </g>`);
}

/* ---------------- IronSupport frames ---------------- */

const ironSupportFrames = {
  "底座.png": () => {
    const w = 1174, h = 219;
    // Adapted from 化学素材 reference: perspective dark base
    return svg(w, h, `
      <ellipse cx="587" cy="200" rx="520" ry="16" fill="#24364a" opacity=".25"/>
      <g filter="url(#softShadow)">
        <path d="M70 120 L160 42 Q170 30 196 30 L978 30 Q1004 30 1014 44 L1104 120 L1090 188 Q1086 208 1058 208 L116 208 Q88 208 94 188 Z" fill="url(#baseFace)" stroke="#11171d" stroke-width="3"/>
        <path d="M70 120 L160 42 Q170 30 196 30 L978 30 Q1004 30 1014 44 L1104 120 L1090 150 L84 150 Z" fill="url(#baseTop)" stroke="#4b5865" stroke-width="2.4"/>
        <path d="M160 42 Q170 30 196 30 L978 30 Q1004 30 1014 44" fill="none" stroke="#aab5bf" stroke-opacity=".5" stroke-width="2.4"/>
        <path d="M74 150 L1090 150" fill="none" stroke="#75818d" stroke-opacity=".34" stroke-width="2"/>
        <path d="M100 196 Q587 210 1074 196" fill="none" stroke="#06090c" stroke-opacity=".7" stroke-width="2.5"/>
        <!-- mounting hole suggestion near rod seat -->
        <ellipse cx="587" cy="88" rx="28" ry="10" fill="#0c1117" opacity=".55"/>
        <ellipse cx="587" cy="86" rx="18" ry="6" fill="url(#rodSteel)" opacity=".85"/>
      </g>`);
  },
  "铁杆.png": () => {
    const w = 46, h = 2491;
    return svg(w, h, `
      <rect x="4" y="18" width="38" height="2465" rx="16" fill="url(#rodSteel)" stroke="#687582" stroke-width="2"/>
      <line x1="12" y1="30" x2="12" y2="2470" stroke="#ffffff" stroke-opacity=".88" stroke-width="3"/>
      <line x1="32" y1="34" x2="32" y2="2468" stroke="#586673" stroke-opacity=".58" stroke-width="2.2"/>
      <ellipse cx="23" cy="16" rx="17" ry="10" fill="#eaf0f5" stroke="#65727e" stroke-width="1.6"/>
      <ellipse cx="23" cy="14" rx="10" ry="4" fill="#fff" opacity=".55"/>`);
  },
  "Bitmap 5": () => {
    const w = 451, h = 270;
    return svg(w, h, `
      <g filter="url(#softShadow)">
        <path d="M30 110 L70 40 Q78 28 96 28 L355 28 Q373 28 381 40 L421 110 L412 210 Q408 236 380 236 L71 236 Q43 236 39 210 Z" fill="url(#baseFace)" stroke="#11171d" stroke-width="2"/>
        <path d="M30 110 L70 40 Q78 28 96 28 L355 28 Q373 28 381 40 L421 110 L412 140 L39 140 Z" fill="url(#baseTop)" stroke="#4b5865" stroke-width="1.8"/>
        <path d="M70 40 Q78 28 96 28 L355 28 Q373 28 381 40" fill="none" stroke="#aab5bf" stroke-opacity=".45" stroke-width="1.8"/>
        <rect x="214" y="8" width="22" height="120" rx="9" fill="url(#rodSteel)" stroke="#687582"/>
        <line x1="219" y1="14" x2="219" y2="120" stroke="#fff" stroke-opacity=".8" stroke-width="1.4"/>
        <ellipse cx="225" cy="10" rx="10" ry="5" fill="#eaf0f5" stroke="#65727e"/>
      </g>`);
  },
};

/* ---------------- IronClamp frames ---------------- */

function ironClampMain() {
  const w = 200, h = 102;
  return svg(w, h, `
    <g filter="url(#softShadow)">
      <rect x="78" y="8" width="18" height="86" rx="8" fill="url(#rodSteel)" stroke="#687582"/>
      <line x1="82" y1="14" x2="82" y2="88" stroke="#fff" stroke-opacity=".8"/>
      <rect x="18" y="40" width="164" height="14" rx="6" fill="url(#plateSteel)" stroke="#5d6975"/>
      <line x1="28" y1="43" x2="172" y2="43" stroke="#fff" stroke-opacity=".75"/>
      <rect x="4" y="32" width="28" height="30" rx="7" fill="url(#darkKnob)" stroke="#11171c"/>
      <ellipse cx="6" cy="47" rx="5" ry="12" fill="#141a20" stroke="#4a5560"/>
      <rect x="168" y="32" width="28" height="30" rx="7" fill="url(#darkKnob)" stroke="#11171c"/>
      <ellipse cx="194" cy="47" rx="5" ry="12" fill="#141a20" stroke="#4a5560"/>
      ${[10, 16, 22].map((x) => `<line x1="${x}" y1="36" x2="${x}" y2="58" stroke="#7d8994" stroke-opacity=".65"/>`).join("")}
      ${[174, 180, 186].map((x) => `<line x1="${x}" y1="36" x2="${x}" y2="58" stroke="#7d8994" stroke-opacity=".65"/>`).join("")}
      <path d="M70 54 L52 68 L52 78 L72 78" fill="none" stroke="#454f59" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="M46 66 Q46 62 52 62 L78 62 Q84 62 84 68 L84 90 Q84 96 78 96 L48 94 Q42 94 42 88 Z" fill="url(#darkKnob)" stroke="#182027"/>
    </g>`);
}

const ironClampFrames = {
  "4a47a0db.png copy 2": ironClampMain,
  "Bitmap 1": clampKnobSide,
  "4a47a0db.png copy": clampKnobSide,
  "fb5c81ed.png copy": clampKnobSide,
};

function clampKnobSide() {
  const w = 81, h = 56;
  return svg(w, h, `
    <rect x="8" y="18" width="50" height="14" rx="6" fill="url(#plateSteel)" stroke="#5d6975"/>
    <rect x="48" y="10" width="26" height="30" rx="7" fill="url(#darkKnob)" stroke="#11171c"/>
    <ellipse cx="72" cy="25" rx="5" ry="12" fill="#141a20" stroke="#4a5560"/>
    ${[54, 60, 66].map((x) => `<line x1="${x}" y1="14" x2="${x}" y2="36" stroke="#7d8994" stroke-opacity=".65"/>`).join("")}
  `);
}

/* ---------------- Alcohol burner / glassware ---------------- */

const alcoholBurnerFrames = {
  "图层 2.png": () => {
    const w = 459, h = 446;
    return svg(w, h, `
      <defs>
        <radialGradient id="bulb" cx="45%" cy="40%" r="60%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".35"/>
          <stop offset=".45" stop-color="#c9d7e4" stop-opacity=".22"/>
          <stop offset="1" stop-color="#6d8194" stop-opacity=".4"/>
        </radialGradient>
      </defs>
      <ellipse cx="230" cy="410" rx="120" ry="14" fill="#24364a" opacity=".2"/>
      <!-- body -->
      <path d="M140 210 C120 260 118 330 150 380 Q230 420 310 380 C342 330 340 260 320 210 Q290 160 230 158 Q170 160 140 210 Z"
        fill="url(#bulb)" stroke="#8aa0b4" stroke-width="3" stroke-opacity=".75"/>
      <path d="M155 220 C145 270 148 330 168 370" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="6" stroke-linecap="round"/>
      <path d="M300 230 C310 280 308 330 292 365" fill="none" stroke="#5d7388" stroke-opacity=".35" stroke-width="4" stroke-linecap="round"/>
      <!-- neck -->
      <rect x="198" y="110" width="64" height="60" rx="10" fill="#d7e4ef" fill-opacity=".35" stroke="#9bb0c2" stroke-width="2.5"/>
      <rect x="205" y="118" width="10" height="44" rx="4" fill="#fff" opacity=".45"/>
      <!-- ceramic wick holder -->
      <rect x="208" y="96" width="44" height="28" rx="8" fill="#f4f1ea" stroke="#c9c2b4"/>
      <rect x="214" y="100" width="32" height="8" rx="3" fill="#fff" opacity=".7"/>
      <!-- wick -->
      <path d="M230 88 C236 120 236 170 230 210 C220 270 240 320 228 360" fill="none" stroke="#f7f4ee" stroke-width="10" stroke-linecap="round" opacity=".9"/>
      <path d="M230 78 C234 70 226 62 230 54" fill="none" stroke="#fff8e8" stroke-width="7" stroke-linecap="round"/>
      <!-- base ring -->
      <ellipse cx="230" cy="392" rx="92" ry="18" fill="none" stroke="#cfe0ee" stroke-width="5" opacity=".7"/>
      <ellipse cx="230" cy="388" rx="92" ry="10" fill="none" stroke="#fff" stroke-width="2" opacity=".4"/>
    `);
  },
  "09073f6e.png": () => alcoholBurnerFrames["图层 2.png"]().replace('width="459" height="446" viewBox="0 0 459 446"', 'width="229" height="223" viewBox="0 0 459 446"'),
  "ae4aa8d9.png": () => {
    const w = 82, h = 125;
    return svg(w, h, `
      <rect x="18" y="8" width="46" height="40" rx="8" fill="#f4f1ea" stroke="#c9c2b4"/>
      <rect x="24" y="48" width="34" height="70" rx="8" fill="#d7e4ef" fill-opacity=".4" stroke="#9bb0c2"/>
      <rect x="28" y="54" width="6" height="58" rx="3" fill="#fff" opacity=".45"/>`);
  },
  "Bitmap 1": () => alcoholBurnerFrames["ae4aa8d9.png"]().replace('width="82" height="125"', 'width="77" height="119"').replace('viewBox="0 0 82 125"', 'viewBox="0 0 82 125"'),
  "图层 3.png": () => {
    const w = 454, h = 318;
    return svg(w, h, `
      <ellipse cx="227" cy="280" rx="140" ry="18" fill="#24364a" opacity=".18"/>
      <path d="M90 120 C70 180 80 250 130 280 Q227 310 324 280 C374 250 384 180 364 120 Q320 60 227 58 Q134 60 90 120 Z"
        fill="url(#glassEdge)" stroke="#8aa0b4" stroke-width="3" opacity=".85"/>
      <path d="M110 130 C100 180 108 240 130 270" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="7" stroke-linecap="round"/>
    `);
  },
};

const bigTestTubeFrames = {
  "Bitmap 2": () => {
    const w = 71, h = 571;
    return svg(w, h, `
      <defs>
        <linearGradient id="tube" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#9eb4c6" stop-opacity=".55"/>
          <stop offset=".22" stop-color="#ffffff" stop-opacity=".55"/>
          <stop offset=".5" stop-color="#c7d7e4" stop-opacity=".22"/>
          <stop offset=".78" stop-color="#7f96a8" stop-opacity=".4"/>
          <stop offset="1" stop-color="#dce8f2" stop-opacity=".5"/>
        </linearGradient>
      </defs>
      <path d="M8 8 H63 V500 Q63 560 35.5 566 Q8 560 8 500 Z" fill="url(#tube)" stroke="#8aa0b4" stroke-width="2.2" stroke-opacity=".8"/>
      <path d="M16 16 V500 Q16 548 35.5 554" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="4" stroke-linecap="round"/>
      <rect x="8" y="4" width="55" height="10" rx="3" fill="#e8f1f8" fill-opacity=".45" stroke="#9bb0c2"/>
    `);
  },
  "30b80036.png": () => bigTestTubeFrames["Bitmap 2"]().replace('width="71" height="571"', 'width="73" height="532"').replace('viewBox="0 0 71 571"', 'viewBox="0 0 71 571"'),
  "Bitmap 6": () => {
    const w = 64, h = 438;
    return svg(w, h, `
      <defs>
        <linearGradient id="tube" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#9eb4c6" stop-opacity=".5"/>
          <stop offset=".25" stop-color="#ffffff" stop-opacity=".5"/>
          <stop offset=".7" stop-color="#7f96a8" stop-opacity=".35"/>
          <stop offset="1" stop-color="#dce8f2" stop-opacity=".45"/>
        </linearGradient>
      </defs>
      <path d="M6 6 H58 V380 Q58 430 32 434 Q6 430 6 380 Z" fill="url(#tube)" stroke="#8aa0b4" stroke-width="2"/>
      <path d="M14 14 V380" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3.5" stroke-linecap="round"/>
    `);
  },
  "Bitmap 1": () => svg(1, 1, `<rect width="1" height="1" fill="#0000"/>`),
  "in.png": () => svg(3, 3, `<rect width="3" height="3" fill="#0f0" opacity=".01"/>`),
  "out.png": () => svg(4, 4, `<rect width="4" height="4" fill="#f00" opacity=".01"/>`),
};

const gasBottleFrames = {
  "7c503410.png copy 2": () => {
    const w = 223, h = 379;
    return svg(w, h, `
      <defs>
        <linearGradient id="jar" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#a8bdce" stop-opacity=".5"/>
          <stop offset=".2" stop-color="#ffffff" stop-opacity=".55"/>
          <stop offset=".55" stop-color="#c5d6e4" stop-opacity=".18"/>
          <stop offset=".82" stop-color="#7f96a8" stop-opacity=".38"/>
          <stop offset="1" stop-color="#e4eef6" stop-opacity=".48"/>
        </linearGradient>
      </defs>
      <ellipse cx="111" cy="360" rx="88" ry="12" fill="#24364a" opacity=".18"/>
      <path d="M28 48 H195 V320 Q195 360 111 368 Q28 360 28 320 Z" fill="url(#jar)" stroke="#8aa0b4" stroke-width="3" stroke-opacity=".8"/>
      <path d="M42 60 V318 Q42 348 111 356" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="6" stroke-linecap="round"/>
      <path d="M40 40 H183 Q195 40 195 52 H28 Q28 40 40 40 Z" fill="#e8f1f8" fill-opacity=".4" stroke="#9bb0c2" stroke-width="2.5"/>
      <ellipse cx="111" cy="48" rx="78" ry="10" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>
    `);
  },
  "Bitmap 2": () => {
    const w = 223, h = 152;
    return svg(w, h, `
      <ellipse cx="111" cy="80" rx="90" ry="55" fill="#c5d6e4" fill-opacity=".2" stroke="#8aa0b4" stroke-width="2"/>
      <ellipse cx="111" cy="80" rx="70" ry="40" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
    `);
  },
  "line.png": () => {
    const w = 87, h = 168;
    return svg(w, h, `
      <line x1="20" y1="8" x2="20" y2="160" stroke="#9bb0c2" stroke-width="2" stroke-dasharray="4 6" opacity=".7"/>
      <line x1="44" y1="8" x2="44" y2="160" stroke="#9bb0c2" stroke-width="2" stroke-dasharray="4 6" opacity=".5"/>
      <line x1="68" y1="8" x2="68" y2="160" stroke="#9bb0c2" stroke-width="2" stroke-dasharray="4 6" opacity=".35"/>
    `);
  },
  "Bitmap 1": () => svg(1, 1, `<rect width="1" height="1" fill="#0000"/>`),
  "in.png": () => svg(4, 4, `<rect width="4" height="4" fill="#0f0" opacity=".01"/>`),
  "out.png": () => svg(4, 4, `<rect width="4" height="4" fill="#f00" opacity=".01"/>`),
};

const flumeFrames = {
  "bac8b5ef.png": () => {
    const w = 713, h = 374;
    return svg(w, h, `
      <defs>
        <linearGradient id="trough" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#dceaf4" stop-opacity=".55"/>
          <stop offset=".5" stop-color="#9eb8cc" stop-opacity=".28"/>
          <stop offset="1" stop-color="#6d8aa0" stop-opacity=".4"/>
        </linearGradient>
        <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#8ec8e8" stop-opacity=".45"/>
          <stop offset="1" stop-color="#3e7ea8" stop-opacity=".55"/>
        </linearGradient>
      </defs>
      <ellipse cx="356" cy="350" rx="300" ry="16" fill="#24364a" opacity=".16"/>
      <path d="M40 40 L673 40 L700 320 L20 320 Z" fill="url(#trough)" stroke="#8aa0b4" stroke-width="4" stroke-opacity=".75"/>
      <path d="M70 70 L643 70 L660 280 L50 280 Z" fill="url(#water)" stroke="#6aa0c4" stroke-width="2" stroke-opacity=".5"/>
      <path d="M80 90 L630 90" stroke="#fff" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"/>
      <path d="M48 48 L665 48" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
      <path d="M40 40 L20 320" stroke="#5d7388" stroke-opacity=".35" stroke-width="3"/>
      <path d="M673 40 L700 320" stroke="#5d7388" stroke-opacity=".35" stroke-width="3"/>
    `);
  },
  "nb.pourLiquidImg": () => svg(35, 35, `<circle cx="17" cy="17" r="14" fill="#5eb0e0" opacity=".7"/>`),
};

const labSpoonFrames = {
  "飞书20220823-145011.png": () => {
    const w = 959, h = 68;
    return svg(w, h, `
      <g filter="url(#softShadow)">
        <path d="M20 34 C40 8 90 8 120 34 C90 60 40 60 20 34 Z" fill="url(#orange)" stroke="#c44a10" stroke-width="2"/>
        <path d="M28 30 C48 16 80 16 100 30" fill="none" stroke="#ffe0c0" stroke-width="3" stroke-opacity=".7"/>
        <rect x="110" y="26" width="820" height="16" rx="8" fill="url(#orange)" stroke="#c44a10"/>
        <line x1="130" y1="30" x2="900" y2="30" stroke="#ffe0c0" stroke-opacity=".55" stroke-width="2"/>
        <ellipse cx="940" cy="34" rx="14" ry="10" fill="#ffb06a" stroke="#c44a10"/>
      </g>`);
  },
  "a37fbdfa.png": () => {
    const w = 87, h = 23;
    return svg(w, h, `<rect x="2" y="6" width="83" height="11" rx="5" fill="url(#orange)" stroke="#c44a10"/>`);
  },
  "Bitmap 1": () => {
    // two frames share name in atlas — handled by key path below
    return svg(76, 31, `
      <path d="M4 15 C12 4 30 4 40 15 C30 26 12 26 4 15 Z" fill="url(#orange)" stroke="#c44a10"/>
      <rect x="36" y="10" width="36" height="10" rx="5" fill="url(#orange)" stroke="#c44a10"/>`);
  },
};

const matchFrames = {
  "火柴盒-英文.png": () => {
    const w = 322, h = 260;
    return svg(w, h, `
      <defs>
        <linearGradient id="box" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f3e6cf"/>
          <stop offset="1" stop-color="#d8c29a"/>
        </linearGradient>
        <linearGradient id="red" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#e85a4a"/>
          <stop offset="1" stop-color="#b02820"/>
        </linearGradient>
      </defs>
      <rect x="24" y="30" width="274" height="200" rx="10" fill="url(#box)" stroke="#a8895c" stroke-width="2"/>
      <rect x="24" y="30" width="274" height="58" rx="10" fill="url(#red)"/>
      <rect x="24" y="70" width="274" height="18" fill="url(#red)"/>
      <text x="161" y="66" text-anchor="middle" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="28" font-weight="700" fill="#fff">安全火柴</text>
      <text x="161" y="140" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="#6a4e2a">SAFETY MATCHES</text>
      <rect x="54" y="160" width="214" height="44" rx="6" fill="#efe0c4" stroke="#c4a574"/>
    `);
  },
  "3ae88d63.png": () => matchFrames["火柴盒-英文.png"]().replace('width="322" height="260"', 'width="161" height="130"').replace('viewBox="0 0 322 260"', 'viewBox="0 0 322 260"'),
  "Bitmap 32": () => {
    const w = 80, h = 121;
    return svg(w, h, `
      <rect x="34" y="18" width="12" height="90" rx="3" fill="#e8d2a8" stroke="#b89a68"/>
      <ellipse cx="40" cy="18" rx="10" ry="12" fill="#c62828" stroke="#8b1a1a"/>
      <ellipse cx="40" cy="14" rx="5" ry="4" fill="#ff8a80" opacity=".7"/>`);
  },
  "Bitmap 61": () => svg(105, 13, `<rect x="0" y="3" width="105" height="7" rx="3" fill="#e8d2a8"/><rect x="0" y="1" width="14" height="11" rx="4" fill="#c62828"/>`),
  "Bitmap 64": () => svg(105, 13, `<rect x="0" y="3" width="105" height="7" rx="3" fill="#e8d2a8"/><rect x="0" y="1" width="14" height="11" rx="4" fill="#ff7043"/>`),
  "Bitmap 63": () => svg(43, 21, `<ellipse cx="21" cy="10" rx="18" ry="8" fill="#ff7043" opacity=".85"/>`),
};

const cottonFrames = {
  "Bitmap 1": () => fluffy(175, 78),
  "Bitmap 2": () => fluffy(130, 81),
  "Bitmap 4": () => fluffy(167, 74),
  "Bitmap 5": () => fluffy(159, 71),
  "Bitmap 6": () => fluffy(151, 67),
  "Bitmap 7": () => fluffy(143, 64),
  "Bitmap 8": () => fluffy(134, 60),
  "Bitmap 9": () => fluffy(126, 56),
  "Bitmap 10": () => fluffy(118, 53),
  "Bitmap 11": () => fluffy(110, 49),
  "Bitmap 12": () => fluffy(102, 46),
  "Bitmap 13": () => fluffy(94, 42),
  "Bitmap 15": () => fluffy(130, 81),
  "Bitmap 16": () => fluffy(126, 79),
  "Bitmap 18": () => fluffy(119, 74),
  "Bitmap 19": () => fluffy(115, 72),
  "Bitmap 20": () => fluffy(112, 70),
  "Bitmap 21": () => fluffy(108, 67),
  "Bitmap 22": () => fluffy(104, 65),
  "Bitmap 23": () => fluffy(101, 63),
  "Bitmap 24": () => fluffy(97, 60),
  "Bitmap 25": () => fluffy(93, 58),
  "Bitmap 3": () => fluffy(75, 34),
  "2dbc2163.png": () => fluffy(83, 73),
  "afd18c17.png": () => fluffy(90, 88),
};

function fluffy(w, h) {
  const blobs = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const cx = w * (0.2 + (i / (n - 1)) * 0.6);
    const cy = h * (0.35 + ((i % 3) - 1) * 0.12);
    const rx = w * (0.16 + (i % 3) * 0.03);
    const ry = h * (0.28 + (i % 2) * 0.08);
    blobs.push(`<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="#f7f9fc" stroke="#d5dde6" stroke-width="1" opacity=".95"/>`);
  }
  return svg(w, h, `<g filter="url(#softShadow)">${blobs.join("")}<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * 0.22}" ry="${h * 0.2}" fill="#fff" opacity=".55"/></g>`);
}

/* ---------------- Icons (tray) ---------------- */

const iconSvgs = {
  "36d3de17.png": () => iconLift(), // ElevatorPlatform
  "b7671e43.png": () => iconStand(), // IronSupport
  "9f411cb3.png": () => iconClamp(), // IronClamp
  "403ee81b.png": () => iconBurner(), // AlcoholBurner
  "583f57a6.png": () => iconTube(), // BigTestTube
  "c4db6b11.png": () => iconJar(), // GasCollectingBottle
  "671a8da4.png": () => iconFlume(), // Flume
  "35b6210a.png": () => iconSpoon(), // LabSpoon
  "3e4034b6.png": () => iconMatch(), // Match
  "e0888ae7.png": () => iconCotton(), // Cotton
};

function iconCanvas(body) {
  return svg(128, 128, `
    <rect width="128" height="128" rx="18" fill="#edf3f9"/>
    <ellipse cx="64" cy="108" rx="40" ry="6" fill="#24364a" opacity=".12"/>
    ${body}`);
}

function iconLift() {
  return iconCanvas(`
    <rect x="28" y="34" width="72" height="12" rx="2" fill="url(#plateSteelH)" stroke="#6f7d8a"/>
    <path d="M34 46 L58 78 L34 92" fill="none" stroke="url(#rodSteel)" stroke-width="6" stroke-linecap="round"/>
    <path d="M94 46 L70 78 L94 92" fill="none" stroke="url(#rodSteel)" stroke-width="6" stroke-linecap="round"/>
    <rect x="26" y="92" width="76" height="10" rx="2" fill="url(#baseTop)" stroke="#4b5865"/>
    <rect x="96" y="58" width="18" height="14" rx="4" fill="url(#rodSteel)" stroke="#5d6975"/>
  `);
}

function iconStand() {
  return iconCanvas(`
    <rect x="60" y="18" width="8" height="78" rx="3" fill="url(#rodSteel)" stroke="#687582"/>
    <line x1="62" y1="20" x2="62" y2="92" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/>
    <path d="M28 96 L40 78 L88 78 L100 96 L96 108 L32 108 Z" fill="url(#baseFace)" stroke="#11171d"/>
    <path d="M28 96 L40 78 L88 78 L100 96 L32 96 Z" fill="url(#baseTop)"/>
    <rect x="42" y="48" width="44" height="8" rx="3" fill="url(#plateSteel)" stroke="#5d6975"/>
    <rect x="34" y="44" width="12" height="16" rx="3" fill="url(#darkKnob)"/>
    <rect x="82" y="44" width="12" height="16" rx="3" fill="url(#darkKnob)"/>
  `);
}

function iconClamp() {
  return iconCanvas(`
    <rect x="58" y="24" width="10" height="70" rx="4" fill="url(#rodSteel)"/>
    <rect x="30" y="54" width="68" height="8" rx="3" fill="url(#plateSteel)"/>
    <rect x="22" y="48" width="14" height="20" rx="4" fill="url(#darkKnob)"/>
    <rect x="92" y="48" width="14" height="20" rx="4" fill="url(#darkKnob)"/>
  `);
}

function iconBurner() {
  return iconCanvas(`
    <path d="M40 70 C36 88 44 104 64 108 C84 104 92 88 88 70 Q78 52 64 52 Q50 52 40 70 Z" fill="url(#glassEdge)" stroke="#8aa0b4"/>
    <rect x="54" y="40" width="20" height="18" rx="4" fill="#f4f1ea" stroke="#c9c2b4"/>
    <path d="M64 34 v20" stroke="#fff8e8" stroke-width="4" stroke-linecap="round"/>
  `);
}

function iconTube() {
  return iconCanvas(`
    <path d="M52 22 H76 V92 Q76 110 64 112 Q52 110 52 92 Z" fill="url(#glassEdge)" stroke="#8aa0b4"/>
    <path d="M56 28 V92" stroke="#fff" stroke-opacity=".5" stroke-width="3"/>
  `);
}

function iconJar() {
  return iconCanvas(`
    <path d="M40 36 H88 V96 Q88 110 64 112 Q40 110 40 96 Z" fill="url(#glassEdge)" stroke="#8aa0b4"/>
    <path d="M38 30 H90 Q94 30 94 36 H34 Q34 30 38 30 Z" fill="#e8f1f8" fill-opacity=".5" stroke="#9bb0c2"/>
  `);
}

function iconFlume() {
  return iconCanvas(`
    <path d="M24 40 H104 L110 92 H18 Z" fill="url(#glassEdge)" stroke="#8aa0b4"/>
    <path d="M30 52 H98 L100 80 H28 Z" fill="#8ec8e8" fill-opacity=".45"/>
  `);
}

function iconSpoon() {
  return iconCanvas(`
    <path d="M28 64 C36 48 56 48 64 64 C56 80 36 80 28 64 Z" fill="url(#orange)" stroke="#c44a10"/>
    <rect x="60" y="58" width="44" height="10" rx="5" fill="url(#orange)" stroke="#c44a10"/>
  `);
}

function iconMatch() {
  return iconCanvas(`
    <rect x="34" y="36" width="60" height="56" rx="6" fill="#f3e6cf" stroke="#a8895c"/>
    <rect x="34" y="36" width="60" height="18" fill="#e85a4a"/>
    <text x="64" y="50" text-anchor="middle" font-size="9" font-weight="700" fill="#fff" font-family="sans-serif">火柴</text>
  `);
}

function iconCotton() {
  return iconCanvas(`
    <ellipse cx="50" cy="64" rx="18" ry="16" fill="#f7f9fc" stroke="#d5dde6"/>
    <ellipse cx="70" cy="60" rx="20" ry="18" fill="#fff" stroke="#d5dde6"/>
    <ellipse cx="62" cy="74" rx="16" ry="12" fill="#eef2f6" stroke="#d5dde6"/>
  `);
}

/* ---------------- Atlas rebuild ---------------- */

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
    const fileName = short.endsWith(".png") ? short : `${short}.png`;
    fs.writeFileSync(path.join(previewDir, fileName.replace(/[^\w.\u4e00-\u9fff-]+/g, "_")), buf);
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

  if (!replaced) {
    console.log(`  nothing to replace in ${atlasName}`);
    return;
  }

  const out = await sharp(data, { raw: { width: size.w, height: size.h, channels: 4 } }).png().toBuffer();
  fs.writeFileSync(pngPath, out);
  console.log(`wrote ${pngPath}`);
}

async function writeIcons() {
  fs.mkdirSync(ICONS, { recursive: true });
  for (const [file, builder] of Object.entries(iconSvgs)) {
    const buf = await raster(builder(), 128, 128);
    const dest = path.join(ICONS, file);
    fs.writeFileSync(dest, buf);
    console.log(`icon ${file}`);
  }
}

async function main() {
  fs.mkdirSync(OUT_PREVIEW, { recursive: true });
  console.log("ElevatorPlatform");
  await rebuildAtlas(ASSIST, "ElevatorPlatform", elevatorFrames, { preserveUnknown: false });
  console.log("IronSupport");
  await rebuildAtlas(ASSIST, "IronSupport", ironSupportFrames, { preserveUnknown: false });
  console.log("IronClamp");
  await rebuildAtlas(ASSIST, "IronClamp", ironClampFrames, { preserveUnknown: false });
  console.log("AlcoholBurner");
  await rebuildAtlas(ASSIST, "AlcoholBurner", alcoholBurnerFrames, { preserveUnknown: true });
  console.log("BigTestTube");
  await rebuildAtlas(CONTAINER, "BigTestTube", bigTestTubeFrames, { preserveUnknown: true });
  console.log("GasCollectingBottle");
  await rebuildAtlas(CONTAINER, "GasCollectingBottle", gasBottleFrames, { preserveUnknown: true });
  console.log("Flume");
  await rebuildAtlas(ASSIST, "Flume", flumeFrames, { preserveUnknown: true });
  console.log("LabSpoon");
  await rebuildAtlas(ASSIST, "LabSpoon", labSpoonFrames, { preserveUnknown: true });
  console.log("Match");
  await rebuildAtlas(ASSIST, "Match", matchFrames, { preserveUnknown: true });
  console.log("Cotton");
  await rebuildAtlas(ASSIST, "Cotton", cottonFrames, { preserveUnknown: true });
  console.log("Icons");
  await writeIcons();
  console.log("done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
