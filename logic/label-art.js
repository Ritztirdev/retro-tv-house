// テープのラベルの絵。紙の色・文字（行ごとのフォント・色・大きさ・寄せ方、横書き／縦書き）・お絵かき（ペン・消しゴム・塗りつぶし）を1枚の画像にして、
// 棚の背・拡大表示・説明欄の見本・運ぶテープ・取り出すテープ・デッキのどこでも同じ絵で見せる。
// 文字やフォントの設定はテープの記録（tapes.js の look）、お絵かきと出来上がった画像はブラウザー内のデータベース（IndexedDB）に保存する。

// ラベルの紙の大きさ（spine-h.webp の紙の部分 1771×198 と同じ縦横比）。横向きはこの大きさ、縦向きは縦横を入れ替えた大きさで作る。
export const LABEL_SIZE = { width: 1200, height: 134 };
export const labelSizeOf = orientation => orientation === "v" ? { width: LABEL_SIZE.height, height: LABEL_SIZE.width } : { ...LABEL_SIZE };
// フォント：[id, 表示名, CSS の font-family, 太さ]。ファイルは assets/fonts、@font-face は tv.css。ライセンスは assets/fonts/licenses。
export const LABEL_FONTS = [
  ["standard", "標準（ゴシック）", '"Yu Gothic UI", "Meiryo", sans-serif', 600],
  ["tegaki851", "851手書き雑フォント", '"RTV 851Tegaki"', 400],
  ["tachibana", "たちばなふぉんと", '"RTV Tachibana"', 400],
  ["tekitou", "適当ポエム", '"RTV TekitouPoem"', 400],
  ["yomogi", "Yomogi（鉛筆）", '"RTV Yomogi"', 400],
  ["kurenaido", "Zen Kurenaido（筆ペン）", '"RTV ZenKurenaido"', 400],
  ["hachimaru", "Hachi Maru Pop（丸文字）", '"RTV HachiMaruPop"', 400],
  ["yusei", "Yusei Magic（マジック）", '"RTV YuseiMagic"', 400],
  ["dot", "DotGothic16（ワープロのドット文字）", '"RTV DotGothic16"', 400],
  ["mincho", "BIZ UD明朝（ワープロの明朝）", '"RTV BIZUDMincho"', 400]
];
// フォントにない文字（たちばなふぉんとは第2水準の漢字が一部だけなど）は、ここに並べたフォントで書く。
const FALLBACK_FONTS = ', "Yu Gothic UI", "Meiryo", sans-serif';
// 文字とペンの色の候補（色は自由にも選べる）。
export const LABEL_INKS = [["#1e1a16", "黒"], ["#1f2f6b", "紺"], ["#2156a8", "青"], ["#b3261e", "赤"], ["#1f6b35", "緑"], ["#6a4325", "茶"], ["#f7f4ec", "白"]];
// 紙の色。"" は塗らない（テープの絵の生成りの紙のまま）。
export const LABEL_PAPERS = [["", "生成り"], ["#fbf8f0", "白"], ["#f3df86", "黄色"], ["#b9dcf0", "水色"], ["#f4c3cf", "桃色"], ["#cde5b0", "若草"], ["#2a2a2e", "黒"]];
// 文字の大きさ（行ごとの、ほかの行に対する大きさ）。全体は、見切れないいちばん大きな大きさに自動で合わせる。
export const LABEL_SIZES = [["large", "大きく", 1.35], ["auto", "ふつう", 1], ["smaller", "少し小さく", 0.75], ["small", "小さく", 0.55]];
// 寄せ方。縦書きでは 左＝上、中央＝中央、右＝下 として使う。
export const LABEL_ALIGNS = [["left", "左（縦書きは上）"], ["center", "中央"], ["right", "右（縦書きは下）"]];
export const LABEL_ORIENTATIONS = [["h", "横書き"], ["v", "縦書き"]];
export const DEFAULT_LOOK = { orientation: "h", font: "standard", ink: "#2b2016", paper: "#fbf8f0", align: "center", size: "auto", lines: [] };  // 紙は最初は白
// 描き方を変えたら上げる（保存してある画像を作り直す）。2：紙の色の初期値を白に、縦書きの2桁の数字を横並びに。
const ART_VERSION = 2;
const LAYOUT = {
  padLong: 0.025,   // 長い向きの余白（紙の長さに対する割合）
  padShort: 0.06,   // 短い向きの余白（紙の幅に対する割合）
  lineShare: 0.74,  // 「ふつう」の文字の大きさの上限（紙の短い向きに対する割合）
  lineHeight: 1.12, // 行の間隔（文字の大きさに対する倍率）
  minPx: 7,         // 「ふつう」の文字をこれより小さくはしない（画像のピクセル）
  steps: 12,        // 文字の大きさを探す回数
  fillTolerance: 90 // 塗りつぶしで「同じ色」とみなす差（RGBA の差の合計）
};
// 縦書きで横に倒して書く文字（長音・括弧・波線など）と、右上に寄せる文字（句読点）。
const VERTICAL_TURN = new Set(Array.from("ー－−～〜…‥()（）「」『』[]［］{}｛｝<>＜＞〈〉《》【】-—–=＝~:："));
const VERTICAL_SHIFT = new Set(Array.from("、。，．,.ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ"));
const DB = { name: "retrotv", version: 1, store: "labels" };

// テープの見た目の設定（古いテープの textSize も引き継ぐ）。
export const lookOf = tape => ({ ...DEFAULT_LOOK, size: tape?.textSize || "auto", ...(tape?.look || {}), lines: [...(tape?.look?.lines || [])] });
// i 行目の書き方（行ごとの設定がなければ全体の設定）。
export const lineStyle = (look, i) => ({ font: look.font, ink: look.ink, size: look.size, align: look.align, ...(look.lines?.[i] || {}) });
const fontOf = id => LABEL_FONTS.find(([key]) => key === id) || LABEL_FONTS[0];
const scaleOf = size => (LABEL_SIZES.find(([key]) => key === size) || LABEL_SIZES[1])[2];
const fontString = (style, px) => { const [, , family, weight] = fontOf(style.font); return `${weight} ${px}px ${family}${FALLBACK_FONTS}`; };

// ── 保存（IndexedDB） ──
let dbPromise = null;
function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB.name, DB.version);
    request.onupgradeneeded = () => request.result.createObjectStore(DB.store, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}
async function dbDo(mode, work) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const store = db.transaction(DB.store, mode).objectStore(DB.store), request = work(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// 起動したときに読んでおく（すぐ見せられるように）。id → { rev, image, strokes }
const art = new Map();
export async function loadLabelArt() {
  try { for (const record of await dbDo("readonly", store => store.getAll())) art.set(record.id, record); }
  catch (error) { console.warn("[レトロTV] ラベルの絵を読めませんでした（文字だけで描きます）。", error); }
}
export const strokesOf = id => art.get(id)?.strokes || [];
export async function forgetLabelArt(id) {
  art.delete(id);
  try { await dbDo("readwrite", store => store.delete(id)); } catch (error) { console.warn("[レトロTV] ラベルの絵を消せませんでした。", error); }
}

// ── 描く ──
// フォントを使う前に読み込む（使うフォントだけ。全部で約26MBあるので、使うときに読む）。
export async function loadFont(id, text = "あア亜Aa1") {
  const [, , family, weight] = fontOf(id);
  try { await document.fonts.load(`${weight} 40px ${family}`, text || "あ"); }
  catch (error) { console.warn("[レトロTV] フォントを読み込めませんでした：" + id, error); }
}
export async function loadLookFonts(look, text) {
  const ids = new Set([look.font, ...(look.lines || []).map(line => line?.font).filter(Boolean)]);
  await Promise.all([...ids].map(id => loadFont(id, text)));
}
// 横書き：1行ずつ、幅に収まるように折り返す（日本語は1文字ずつ）。
function wrapH(pen, line, width) {
  const out = [];
  let current = "";
  for (const char of Array.from(line)) {
    if (current && pen.measureText(current + char).width > width) { out.push(current); current = char; }
    else current += char;
  }
  out.push(current);
  return out;
}
// 縦書きの1行を「1マス」ずつに分ける。2桁の数字（例：12）は1マスに横に並べる（縦中横）。3桁以上は1字ずつ縦に並べる。
function cellsOf(line) {
  const cells = [];
  for (const part of line.match(/[0-9]+|[^0-9]+/g) || []) {
    if (/^[0-9]{2}$/.test(part)) cells.push(part);
    else cells.push(...Array.from(part));
  }
  return cells;
}
// 縦書き：1行を、紙の長さに収まる列に分ける（1マス＝文字の大きさ1つ分の高さ）。
function wrapV(line, size, length) {
  const chars = cellsOf(line), per = Math.max(1, Math.floor(length / size)), out = [];
  for (let i = 0; i < chars.length; i += per) out.push(chars.slice(i, i + per));
  return out.length ? out : [[]];
}
// 文字を、見切れないいちばん大きな大きさで書く。lines：行の配列、look：書き方。
function drawText(pen, text, look, width, height) {
  const vertical = look.orientation === "v";
  const long = vertical ? height : width, short = vertical ? width : height;
  const boxLong = long * (1 - LAYOUT.padLong * 2), boxShort = short * (1 - LAYOUT.padShort * 2);
  const lines = String(text || "").split("\n");
  const styles = lines.map((_, i) => lineStyle(look, i));
  // base：「ふつう」の文字の大きさ。各行はそれに行ごとの倍率をかける。全部の行が収まる最大の base を探す。
  const layout = base => {
    let total = 0;
    const rows = lines.map((line, i) => {
      const size = base * scaleOf(styles[i].size);
      pen.font = fontString(styles[i], size);
      const parts = vertical ? wrapV(line, size, boxLong) : wrapH(pen, line, boxLong);
      const fits = vertical || parts.every(part => pen.measureText(part).width <= boxLong + 0.5);
      total += parts.length * size * LAYOUT.lineHeight;
      return { parts, size, style: styles[i], fits };
    });
    return total <= boxShort + 0.5 && rows.every(row => row.fits) ? { rows, total } : null;
  };
  let high = short * LAYOUT.lineShare, low = LAYOUT.minPx;
  let result = layout(high);
  if (!result) {
    for (let i = 0; i < LAYOUT.steps; i++) { const middle = (high + low) / 2; if (layout(middle)) low = middle; else high = middle; }
    result = layout(low) || layout(LAYOUT.minPx * 0.6);
  }
  if (!result) return 0;
  pen.textBaseline = "middle";
  // 横書きは上から下へ行を重ね、縦書きは右から左へ列を並べる。
  let cursor = short / 2 - result.total / 2;
  for (const row of result.rows) {
    pen.font = fontString(row.style, row.size);
    pen.fillStyle = row.style.ink;
    for (const part of row.parts) {
      const across = cursor + row.size * LAYOUT.lineHeight / 2;
      if (!vertical) {
        pen.textAlign = row.style.align;
        const x = row.style.align === "left" ? width * LAYOUT.padLong : row.style.align === "right" ? width * (1 - LAYOUT.padLong) : width / 2;
        pen.fillText(part, x, across);
      } else {
        drawColumn(pen, part, row.size, width - across, row.style.align, height);
      }
      cursor += row.size * LAYOUT.lineHeight;
    }
  }
  return result.rows[0]?.size || 0;
}
// 縦書きの1列（x：列の中心、寄せ方で上・中央・下にそろえる）。
function drawColumn(pen, chars, size, x, align, height) {
  const length = chars.length * size;
  const top = align === "left" ? height * LAYOUT.padLong : align === "right" ? height * (1 - LAYOUT.padLong) - length : (height - length) / 2;
  pen.textAlign = "center";
  chars.forEach((char, i) => {
    const y = top + size * (i + 0.5);
    if (char.length > 1) {
      // 縦中横：横に並べ、1マスの幅を超えるときは横だけ縮める。
      const width = pen.measureText(char).width, squeeze = Math.min(1, size * 0.96 / width);
      pen.save(); pen.translate(x, y); pen.scale(squeeze, 1); pen.fillText(char, 0, 0); pen.restore();
    } else if (VERTICAL_TURN.has(char)) {
      pen.save(); pen.translate(x, y); pen.rotate(Math.PI / 2); pen.fillText(char, 0, 0); pen.restore();
    } else if (VERTICAL_SHIFT.has(char)) {
      pen.fillText(char, x + size * 0.32, y - size * 0.3);
    } else pen.fillText(char, x, y);
  });
}
// 塗りつぶし：(x, y) の色とつながっている同じような色の所を、color で塗る（下書き＝紙と文字と、それまでの絵を合わせた見た目で判断する）。
function floodFill(layer, base, op) {
  const width = layer.canvas.width, height = layer.canvas.height;
  const sx = Math.min(width - 1, Math.max(0, Math.floor(op.points[0][0] * width))), sy = Math.min(height - 1, Math.max(0, Math.floor(op.points[0][1] * height)));
  const top = layer.getImageData(0, 0, width, height), seen = new Uint8Array(width * height);
  const look = index => { const t = index * 4; return top.data[t + 3] > 0 ? [top.data[t], top.data[t + 1], top.data[t + 2], top.data[t + 3]] : [base[t], base[t + 1], base[t + 2], base[t + 3]]; };
  const target = look(sy * width + sx);
  const same = index => { const c = look(index); return Math.abs(c[0] - target[0]) + Math.abs(c[1] - target[1]) + Math.abs(c[2] - target[2]) + Math.abs(c[3] - target[3]) <= LAYOUT.fillTolerance; };
  const stack = [sy * width + sx], region = [];
  seen[stack[0]] = 1;
  while (stack.length) {
    const index = stack.pop(), x = index % width;
    region.push(index);
    for (const next of [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width]) {
      if (next < 0 || next >= width * height || seen[next]) continue;
      seen[next] = 1;
      if (same(next)) stack.push(next);
    }
  }
  // 境目のにじみ（文字や線のふちの中間の色）に隙間が残らないよう、1ピクセル広げて塗る。
  const color = op.color.replace("#", ""), r = parseInt(color.slice(0, 2), 16), g = parseInt(color.slice(2, 4), 16), b = parseInt(color.slice(4, 6), 16);
  const paint = index => { const t = index * 4; top.data[t] = r; top.data[t + 1] = g; top.data[t + 2] = b; top.data[t + 3] = 255; };
  for (const index of region) {
    paint(index);
    const x = index % width;
    if (x > 0 && !same(index - 1)) paint(index - 1);
    if (x < width - 1 && !same(index + 1)) paint(index + 1);
    if (index - width >= 0 && !same(index - width)) paint(index - width);
    if (index + width < width * height && !same(index + width)) paint(index + width);
  }
  layer.putImageData(top, 0, 0);
}
// お絵かき（座標は紙に対する割合、太さは紙の短い向きに対する割合）。消しゴムは絵だけを消す（文字は消さない）。
let layerCanvas = null;
function drawStrokes(pen, strokes, width, height) {
  if (!strokes?.length) return;
  layerCanvas ??= document.createElement("canvas");
  layerCanvas.width = width; layerCanvas.height = height;
  const g = layerCanvas.getContext("2d", { willReadFrequently: true });
  g.clearRect(0, 0, width, height);
  g.lineCap = "round"; g.lineJoin = "round";
  const short = Math.min(width, height);
  let base = null;
  for (const stroke of strokes) {
    if (stroke.fill) {
      base ??= pen.getImageData(0, 0, width, height).data;  // 紙と文字だけの下書き
      floodFill(g, base, stroke);
      continue;
    }
    g.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
    g.strokeStyle = g.fillStyle = stroke.color || "#000";
    g.lineWidth = stroke.width * short;
    const points = stroke.points;
    if (points.length === 1) { g.beginPath(); g.arc(points[0][0] * width, points[0][1] * height, g.lineWidth / 2, 0, Math.PI * 2); g.fill(); continue; }
    g.beginPath();
    g.moveTo(points[0][0] * width, points[0][1] * height);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i][0] * width, points[i][1] * height);
    g.stroke();
  }
  g.globalCompositeOperation = "source-over";
  pen.drawImage(layerCanvas, 0, 0);
}
// ラベルを canvas に描く（フォントは読み込み済みであること。canvas の大きさは向きに合わせておく）。
export function drawLabel(canvas, text, look, strokes) {
  const width = canvas.width, height = canvas.height, pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.clearRect(0, 0, width, height);
  if (look.paper) {
    pen.fillStyle = look.paper;
    pen.beginPath();
    pen.roundRect(0, 0, width, height, Math.min(width, height) * 0.06);
    pen.fill();
  }
  const size = drawText(pen, text, look, width, height);
  drawStrokes(pen, strokes, width, height);
  return size;
}
// 横向き↔縦向きを切り替えたとき、絵を90度回して合わせる（横→縦は右回り）。
export function turnStrokes(strokes, toVertical) {
  return strokes.map(stroke => ({ ...stroke, points: stroke.points.map(([x, y]) => toVertical ? [1 - y, x] : [y, 1 - x]) }));
}
// テープのラベルの画像を作る（出来上がりは data URL）。
export async function renderLabel(tape, strokes = strokesOf(tape.id)) {
  const look = lookOf(tape);
  await loadLookFonts(look, tape.label);
  const canvas = document.createElement("canvas"), size = labelSizeOf(look.orientation);
  canvas.width = size.width; canvas.height = size.height;
  drawLabel(canvas, tape.label, look, strokes);
  return canvas.toDataURL("image/png");
}

// ── 見せる ──
const revOf = tape => (tape.rev || 0) + "." + ART_VERSION;
const pending = new Map();
// 画像を用意する。手元にあり、テープの更新番号が同じならそれを使う。なければ（別のタブで書き直したときも）作り直して保存する。
export async function ensureLabelImage(tape) {
  const held = art.get(tape.id);
  if (held?.image && held.rev === revOf(tape)) return held.image;
  const key = tape.id + ":" + revOf(tape);
  if (pending.has(key)) return pending.get(key);
  const job = (async () => {
    try {
      const stored = await dbDo("readonly", store => store.get(tape.id));
      if (stored) art.set(tape.id, stored);
      if (stored?.image && stored.rev === revOf(tape)) return stored.image;
    } catch (error) { console.warn("[レトロTV] ラベルの絵を読めませんでした。", error); }
    const record = { id: tape.id, rev: revOf(tape), strokes: art.get(tape.id)?.strokes || [], image: await renderLabel(tape, art.get(tape.id)?.strokes || []) };
    art.set(tape.id, record);
    try { await dbDo("readwrite", store => store.put(record)); } catch (error) { console.warn("[レトロTV] ラベルの絵を保存できませんでした。", error); }
    return record.image;
  })().finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}
// 書き直したラベル（文字の設定・お絵かき）を保存する。tape は更新番号を上げたあとのもの。
export async function saveLabelArt(tape, strokes) {
  const record = { id: tape.id, rev: revOf(tape), strokes, image: await renderLabel(tape, strokes) };
  art.set(tape.id, record);
  try { await dbDo("readwrite", store => store.put(record)); }
  catch (error) { console.warn("[レトロTV] ラベルの絵を保存できませんでした。", error); }
  return record.image;
}
// 箱（.label-box）の中の img にラベルの画像を入れる。まだなければ用意できしだい入れる。
// 箱には向き（data-orient）を付け、置き場所の向きと違えば tv.css が90度回して見せる。
export function paintLabel(box, tape) {
  if (!box || !tape) return;
  let image = box.querySelector("img");
  if (!image) { image = document.createElement("img"); image.alt = ""; image.draggable = false; box.replaceChildren(image); }
  const key = tape.id + ":" + revOf(tape);
  box.dataset.label = key;
  box.dataset.orient = lookOf(tape).orientation;
  const held = art.get(tape.id);
  if (held?.image && held.rev === revOf(tape)) { image.src = held.image; return; }
  ensureLabelImage(tape).then(url => { if (box.dataset.label === key) image.src = url; });
}
