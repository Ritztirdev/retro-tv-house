// 「ラベルを書く」画面。横書き／縦書き、行ごとの文字（フォント・色・大きさ・寄せ方）、紙の色、
// マウスや指やペンでのお絵かき（ペン・消しゴム・塗りつぶし、太さはペンと消しゴムで別々、ひとつ戻す・絵を全部消す）。
// 見本はラベルの画像と同じ描き方（label-art.js の drawLabel）で描く。
import { tr } from "./i18n.js";
import { LABEL_FONTS, LABEL_INKS, LABEL_PAPERS, LABEL_SIZES, LABEL_ALIGNS, LABEL_ORIENTATIONS, labelSizeOf, lookOf, lineStyle, strokesOf, drawLabel, loadLookFonts, turnStrokes } from "./label-art.js";

const $ = id => document.getElementById(id);
const SETTINGS = {
  maxLines: 3,                     // ラベルの行数の上限（tapes.js の labelLines と同じ）
  widthRange: [1, 40],             // 太さのつまみの範囲（ラベルの短い向き134ピクセルに対するピクセル）
  penWidth: 8, eraserWidth: 18,    // 最初の太さ
  minMove: 0.002                   // これより小さな動きは線の点に足さない（紙の長さに対する割合）
};
const STYLE_FIELDS = ["font", "ink", "size", "align"];

let draft = null, onSave = null, tool = "pen", penColor = LABEL_INKS[0][0], drawing = null, editLine = "all", zoom = 1;
const ZOOMS = [1, 1.5, 2, 3, 4];  // 見本の拡大の段階（お絵かきで細かい所を描くため）
const widths = { pen: SETTINGS.penWidth, eraser: SETTINGS.eraserWidth };
const canvas = () => $("label-canvas");

function repaint() {
  if (!draft) return;
  drawLabel(canvas(), draft.text, draft.look, draft.strokes);
  $("label-undo").disabled = $("label-clear").disabled = draft.strokes.length === 0;
}
// フォントを読み込んでから描く（使っているフォントだけ）。
async function repaintWithFonts() {
  if (!draft) return;
  await loadLookFonts(draft.look, draft.text);
  repaint();
}
// 向きに合わせて見本の大きさと置き方を変える。
function applyOrientation() {
  const size = labelSizeOf(draft.look.orientation), sharp = Math.min(4, Math.min(3, zoom) * (devicePixelRatio || 1));
  canvas().width = Math.round(size.width * sharp); canvas().height = Math.round(size.height * sharp);
  $("label-editor").dataset.orient = draft.look.orientation;
  $("label-editor").style.setProperty("--zoom", zoom);
  $("label-zoom-value").textContent = Math.round(zoom * 100) + "%";
  $("label-zoom-out").disabled = zoom === ZOOMS[0];
  $("label-zoom-in").disabled = zoom === ZOOMS.at(-1);
}
// ズームを1段変える（step：+1で拡大、-1で縮小）。見ていた所が真ん中に残るようにする。
function setZoom(step) {
  const view = document.querySelector(".label-viewport");
  const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(zoom) + step))];
  if (next === zoom) return;
  const centerX = (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth, centerY = (view.scrollTop + view.clientHeight / 2) / view.scrollHeight;
  zoom = next;
  applyOrientation();
  repaint();
  view.scrollLeft = centerX * view.scrollWidth - view.clientWidth / 2;
  view.scrollTop = centerY * view.scrollHeight - view.clientHeight / 2;
}

// 文字の書き方を変える（「すべての行」なら全体の設定にし、行ごとの同じ項目は消す。行を選んでいればその行だけ）。
function setStyle(field, value) {
  if (editLine === "all") {
    draft.look[field] = value;
    draft.look.lines = draft.look.lines.map(line => { const copy = { ...(line || {}) }; delete copy[field]; return copy; });
  } else {
    const i = Number(editLine);
    draft.look.lines[i] = { ...(draft.look.lines[i] || {}), [field]: value };
  }
}
const currentStyle = () => editLine === "all" ? lineStyle({ ...draft.look, lines: [] }, 0) : lineStyle(draft.look, Number(editLine));

// 色の候補を並べる（押すと選ばれる。最後の欄で自由に選べる）。
function swatches(holder, list, current, choose) {
  holder.replaceChildren();
  for (const [value, name] of list) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.style.setProperty("--swatch", value || "transparent");
    if (!value) button.classList.add("plain");
    button.setAttribute("aria-label", tr(name));
    button.title = tr(name);
    button.setAttribute("aria-pressed", value === current);
    button.onclick = () => { choose(value); swatches(holder, list, value, choose); };
    holder.append(button);
  }
  const picker = document.createElement("input");
  picker.type = "color";
  picker.value = /^#[0-9a-f]{6}$/i.test(current) ? current : "#000000";
  picker.setAttribute("aria-label", tr("ほかの色"));
  picker.title = tr("ほかの色");
  picker.oninput = () => choose(picker.value);
  holder.append(picker);
}
// 行の選択欄（すべての行・1行目…）を、いまの文字の行数に合わせる。
function paintLineChoices() {
  const count = Math.min(SETTINGS.maxLines, Math.max(1, draft.text.split("\n").length));
  const select = $("label-line");
  select.replaceChildren(new Option(tr("すべての行"), "all"));
  for (let i = 0; i < count; i++) select.add(new Option(tr("{0}行目", i + 1), String(i)));
  if (editLine !== "all" && Number(editLine) >= count) editLine = "all";
  select.value = editLine;
}
function paintStyleControls() {
  const style = currentStyle();
  $("label-font").value = style.font;
  $("label-size").value = style.size;
  for (const input of document.querySelectorAll("input[name=label-align]")) input.checked = input.value === style.align;
  swatches($("label-inks"), LABEL_INKS, style.ink, value => { setStyle("ink", value); repaint(); });
}
function paintControls() {
  const look = draft.look;
  $("label-text").value = draft.text;
  for (const input of document.querySelectorAll("input[name=label-orient]")) input.checked = input.value === look.orientation;
  paintLineChoices();
  paintStyleControls();
  swatches($("label-papers"), LABEL_PAPERS, look.paper, value => { draft.look.paper = value; repaint(); });
  swatches($("label-pen-colors"), LABEL_INKS, penColor, value => { penColor = value; });
  paintTool();
}
// 道具（ペン・消しゴム・塗りつぶし）と、その太さのつまみ。
function paintTool() {
  for (const input of document.querySelectorAll("input[name=label-tool]")) input.checked = input.value === tool;
  canvas().dataset.tool = tool;
  const width = $("label-width");
  width.disabled = tool === "fill";
  width.value = tool === "fill" ? widths.pen : widths[tool];
  $("label-width-value").textContent = width.disabled ? "—" : width.value;
}

// お絵かき：画面上の位置を、紙の上の割合（0〜1）に直す。
function pointOf(event) {
  const box = canvas().getBoundingClientRect();
  return [Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))];
}
const shortSide = () => { const size = labelSizeOf(draft.look.orientation); return Math.min(size.width, size.height); };
function startStroke(event) {
  if (!draft || event.button > 0) return;
  event.preventDefault();
  if (tool === "fill") {
    draft.strokes.push({ fill: true, color: penColor, points: [pointOf(event)] });
    repaint();
    return;
  }
  canvas().setPointerCapture(event.pointerId);
  const erase = tool === "eraser";
  drawing = { erase, color: penColor, width: widths[tool] / shortSide(), points: [pointOf(event)] };
  draft.strokes.push(drawing);
  repaint();
}
function moveStroke(event) {
  if (!drawing) return;
  const point = pointOf(event), last = drawing.points.at(-1), size = labelSizeOf(draft.look.orientation);
  if (Math.hypot((point[0] - last[0]) * size.width, (point[1] - last[1]) * size.height) / Math.max(size.width, size.height) < SETTINGS.minMove) return;
  drawing.points.push(point);
  repaint();
}
function endStroke() { drawing = null; }

// 画面を用意する（tv.js から一度だけ呼ぶ）。save：保存を押したときに (id, { text, look, strokes }) を受け取る。
export function initLabelEditor(save) {
  onSave = save;
  for (const [id, name] of LABEL_FONTS) $("label-font").add(new Option(tr(name), id));
  for (const [id, name] of LABEL_SIZES) $("label-size").add(new Option(tr(name), id));
  const radios = (holder, name, list, change) => {
    for (const [value, label] of list) {
      const wrap = document.createElement("label"), input = document.createElement("input");
      input.type = "radio"; input.name = name; input.value = value;
      input.onchange = () => change(value);
      wrap.append(input, " " + tr(label));
      holder.append(wrap);
    }
  };
  radios($("label-aligns"), "label-align", LABEL_ALIGNS, value => { setStyle("align", value); repaint(); });
  radios($("label-orients"), "label-orient", LABEL_ORIENTATIONS, value => {
    if (value === draft.look.orientation) return;
    draft.strokes = turnStrokes(draft.strokes, value === "v");  // 絵も一緒に90度回す
    draft.look.orientation = value;
    applyOrientation();
    repaint();
  });
  radios($("label-tools"), "label-tool", [["pen", "ペン"], ["eraser", "消しゴム"], ["fill", "塗りつぶし"]], value => { tool = value; paintTool(); });
  $("label-width").min = SETTINGS.widthRange[0];
  $("label-width").max = SETTINGS.widthRange[1];
  $("label-width").oninput = () => { if (tool !== "fill") widths[tool] = Number($("label-width").value); $("label-width-value").textContent = $("label-width").value; };
  $("label-text").oninput = () => {
    // 行は最大3行まで。
    const lines = $("label-text").value.split("\n");
    if (lines.length > SETTINGS.maxLines) $("label-text").value = lines.slice(0, SETTINGS.maxLines).join("\n");
    draft.text = $("label-text").value;
    paintLineChoices();
    repaintWithFonts();
  };
  $("label-line").onchange = () => { editLine = $("label-line").value; paintStyleControls(); };
  $("label-font").onchange = () => { setStyle("font", $("label-font").value); repaintWithFonts(); };
  $("label-size").onchange = () => { setStyle("size", $("label-size").value); repaint(); };
  $("label-zoom-in").onclick = () => setZoom(1);
  $("label-zoom-out").onclick = () => setZoom(-1);
  // Ctrl（Mac は ⌘）を押しながらホイールでもズームする。
  document.querySelector(".label-viewport").addEventListener("wheel", event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setZoom(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  $("label-undo").onclick = () => { draft.strokes.pop(); repaint(); };
  $("label-clear").onclick = () => { draft.strokes = []; repaint(); };
  canvas().addEventListener("pointerdown", startStroke);
  canvas().addEventListener("pointermove", moveStroke);
  canvas().addEventListener("pointerup", endStroke);
  canvas().addEventListener("pointercancel", endStroke);
  $("label-close").onclick = $("label-cancel").onclick = () => $("label-editor").close();
  $("label-save").onclick = async () => {
    // 空の行を除き、行ごとの書き方も残った行に合わせて詰める。
    const kept = draft.text.split("\n").map((line, i) => [line.replace(/\s+/g, " ").trim(), i]).filter(([line]) => line).slice(0, SETTINGS.maxLines);
    const look = { ...draft.look, lines: kept.map(([, i]) => draft.look.lines[i] || {}) };
    $("label-save").disabled = true;
    try { await onSave(draft.id, { text: kept.map(([line]) => line).join("\n"), look, strokes: draft.strokes }); $("label-editor").close(); }
    finally { $("label-save").disabled = false; }
  };
}
// テープのラベルを書く画面を開く（いまの設定とお絵かきから始める）。
export async function openLabelEditor(tape) {
  const look = lookOf(tape);
  draft = { id: tape.id, text: tape.label, look, strokes: strokesOf(tape.id).map(stroke => ({ ...stroke, points: stroke.points.map(point => [...point]) })) };
  tool = "pen"; editLine = "all"; zoom = 1;
  applyOrientation();
  paintControls();
  $("label-editor").showModal();
  $("label-text").focus();
  await repaintWithFonts();
}
