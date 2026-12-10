# 2.5D 化学器材素材

用 Gemini 风格金属/玻璃 SVG，按原 TexturePacker 帧矩形栅格化后写回图集，保持 `_conf.json` 与引擎布局不变。

## 生成

```bash
npm install --prefix /tmp/svgtools sharp
node tools/svg2atlas/generate-2p5d-assets.mjs
```

会更新氧气课例用到的器材图集与 `site/assets/chemIcons/aid/` 托盘图标。

参考：

- `reference-iron-support.html`：铁架台正视 SVG
- `reference-lab-photo.png`：2.5D 器材参考图

Round 2 (remaining oxygen gear + amber KMnO₄ bottle):

```bash
node tools/svg2atlas/generate-2p5d-round2.mjs
```
