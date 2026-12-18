const styledLabels = new WeakMap();

function fitReagentLabelLine(line, value, centerX, centerY, maxWidth, maxHeight) {
  line.text = value;
  line.visible = Boolean(value);
  if (!line.visible) return;
  const bounds = line.getLocalBounds();
  const scale = Math.min(1, maxWidth / bounds.width, maxHeight / bounds.height);
  line.scale.set(scale);
  line.position.set(centerX - (bounds.x + bounds.width / 2) * scale,
    centerY - (bounds.y + bounds.height / 2) * scale);
}

export function styleSolidReagentLabel(item) {
  const amber = item.name === "BaseSolidBrownMedicine";
  if ((!amber && item.name !== "BaseSolidMedicine") || !item.isCreationComplete) return;
  const label = item.label?.lableBg;
  const text = item.label?.txt;
  if (!label || !text) return;
  if (styledLabels.has(label)) {
    styledLabels.get(label)?.();
    return;
  }
  if (!text.text) return;

  const {width, height} = label.getLocalBounds();
  if (width < 24 || height < 24) return;
  const right = width - 4;
  const bottom = height - 4;
  if (amber) {
    item.bg.alpha = .90;
    item.head.alpha = .94;
  }
  label.alpha = 1;
  text.style.fill = 0x182432;
  text.style.fontFamily = ["Microsoft YaHei", "Arial", "sans-serif"];
  text.style.fontSize = 24;
  text.style.lineHeight = 27;
  text.style.align = "center";
  const centerX = label.x + right / 2;
  let updateLines;
  if (item.medConfData?.chemical === "KMnO4") {
    const lines = new PIXI.Container();
    lines.name = "lumen-potassium-permanganate-label";
    lines.interactiveChildren = false;
    const nameStyle = text.style.clone();
    nameStyle.fontSize = 33;
    nameStyle.fontWeight = "700";
    nameStyle.lineHeight = 35;
    const formulaStyle = text.style.clone();
    formulaStyle.fontSize = 22;
    formulaStyle.lineHeight = 24;
    const nameLine = new PIXI.Text("", nameStyle);
    const formulaLine = new PIXI.Text("", formulaStyle);
    nameLine.anchor.set(.5);
    formulaLine.anchor.set(.5);
    lines.addChild(nameLine, formulaLine);
    item.label.addChild(lines);
    let previousText;
    updateLines = () => {
      text.renderable = false;
      lines.visible = text.visible;
      if (text.text === previousText) return;
      previousText = text.text;
      const [name, ...remainingLines] = previousText.split("\n");
      const formula = remainingLines.join("\n");
      fitReagentLabelLine(nameLine, name, centerX, label.y + bottom * (formula ? .34 : .53),
        right - 16, bottom * .45);
      fitReagentLabelLine(formulaLine, formula, centerX, label.y + bottom * (name ? .73 : .53),
        right - 22, bottom * .31);
    };
    updateLines();
  } else {
    text.anchor.set(.5);
    const ink = text.getLocalBounds();
    const centerY = ink.y + ink.height / 2;
    // The curved blue border needs enough room for both lines of the label.
    const scale = Math.min(1, (right - 22) / ink.width, (bottom - 20) / ink.height);
    text.scale.set(scale);
    text.position.set(centerX - (ink.x + ink.width / 2) * scale,
      label.y + bottom * .53 - centerY * scale);
  }
  label.clear();
  label.lineStyle(4, 0x1179d9, .97);
  label.beginFill(0xf0f5fc, .98);
  label.moveTo(9, 2);
  label.quadraticCurveTo(right * .5, 12, right - 9, 2);
  label.quadraticCurveTo(right, 1, right, 13);
  label.lineTo(right, bottom - 16);
  label.quadraticCurveTo(right, bottom - 6, right - 10, bottom - 5);
  label.quadraticCurveTo(right * .5, bottom + 5, 10, bottom - 5);
  label.quadraticCurveTo(0, bottom - 6, 0, bottom - 16);
  label.lineTo(0, 13);
  label.quadraticCurveTo(0, 1, 9, 2);
  label.endFill();
  styledLabels.set(label, updateLines);
}
