// 画質の設定（つまみとおすすめ設定）。crt.js（重ねる模様）と奥のプレーヤーの色調整に渡す。
import { tr } from "./i18n.js";
// つまみの一覧。value は 0〜100 などの目盛り、to は実際の効果の強さへの換算。
export const CONTROLS = [
  { key: "curve",      label: "画面の丸み",   min: 0,  max: 100, step: 5, to: v => v / 100 * 0.12 },  // ふくらみの量（画面幅に対する割合）
  { key: "scan",       label: "走査線",       min: 0,  max: 100, step: 5, to: v => v / 100 * 0.5 },   // 横縞の濃さ
  { key: "vignette",   label: "周辺の暗さ",   min: 0,  max: 100, step: 5, to: v => v / 100 * 0.85 },  // 四隅の暗さ
  { key: "glare",      label: "ガラスの反射", min: 0,  max: 100, step: 5, to: v => v / 100 * 0.35 },  // 左上の映り込み
  { key: "blur",       label: "にじみ",       min: 0,  max: 100, step: 5, to: v => v / 100 * 1.6 },   // ぼかしの半径（px）
  { key: "saturation", label: "色の濃さ",     min: 0,  max: 200, step: 5, to: v => v / 100 },
  { key: "brightness", label: "明るさ",       min: 50, max: 150, step: 5, to: v => v / 100 },
  { key: "contrast",   label: "コントラスト", min: 50, max: 150, step: 5, to: v => v / 100 },
  { key: "fade",       label: "色あせ",       min: 0,  max: 100, step: 5, to: v => v / 100 * 0.6 },   // 黄ばんだ色味
  { key: "mono",       label: "白黒",         min: 0,  max: 100, step: 5, to: v => v / 100 },
  { key: "flicker",    label: "ちらつき",     min: 0,  max: 100, step: 5, to: v => v / 100 * 0.06 },  // 明るさの揺れ幅。強い点滅にならないよう上限を低くしている
];

// おすすめ設定。最初は「標準」。画質と音質は別々に選べる（画質のボタンは画質のつまみだけ、音質のボタンは音質のつまみだけを変える）。
// soundRow: false は、音質のボタンの列に出さないもの（音質の値がほかと同じため）。
export const PRESETS = [
  { name: "標準",       values: { curve: 35, scan: 30, vignette: 40, glare: 35, blur: 15, saturation: 95,  brightness: 100, contrast: 100, fade: 0,  mono: 0,   flicker: 0,  tone: 25, box: 20, drive: 5,  single: 0,   hiss: 5,  hum: 0 } },
  { name: "古いテレビ", values: { curve: 60, scan: 55, vignette: 65, glare: 45, blur: 40, saturation: 80,  brightness: 95,  contrast: 110, fade: 35, mono: 0,   flicker: 20, tone: 65, box: 60, drive: 30, single: 100, hiss: 30, hum: 20 } },
  { name: "白黒テレビ", values: { curve: 60, scan: 50, vignette: 65, glare: 40, blur: 35, saturation: 100, brightness: 100, contrast: 115, fade: 10, mono: 100, flicker: 15, tone: 90, box: 75, drive: 45, single: 100, hiss: 45, hum: 30 } },
  { name: "くっきり",   soundRow: false, values: { curve: 15, scan: 10, vignette: 15, glare: 10, blur: 0,  saturation: 100, brightness: 100, contrast: 100, fade: 0,  mono: 0,   flicker: 0,  tone: 0,  box: 0,  drive: 0,  single: 0,   hiss: 0,  hum: 0 } },
  { name: "テレビデオ", values: { curve: 25, scan: 20, vignette: 30, glare: 25, blur: 10, saturation: 105, brightness: 100, contrast: 105, fade: 0,  mono: 0, flicker: 0, tone: 40, box: 55, drive: 5,  single: 100, hiss: 5,  hum: 0 } },
  { name: "ビデオテープ", values: { curve: 25, scan: 25, vignette: 35, glare: 25, blur: 45, saturation: 80, brightness: 98, contrast: 95, fade: 20, mono: 0, flicker: 5, tone: 55, box: 55, drive: 10, single: 100, hiss: 30, hum: 10 } },
  { name: "効果なし",   values: { curve: 0,  scan: 0,  vignette: 0,  glare: 0,  blur: 0,  saturation: 100, brightness: 100, contrast: 100, fade: 0,  mono: 0,   flicker: 0,  tone: 0,  box: 0,  drive: 0,  single: 0,   hiss: 0,  hum: 0 } }
];


const $ = id => document.getElementById(id);
const START = PRESETS.find(p => p.name === "テレビデオ").values;
let values = { ...START }, crt = null;
try { const saved = JSON.parse(localStorage.getItem("picture") || "null"); if (saved) for (const c of CONTROLS) { const v = Number(saved[c.key]); if (Number.isFinite(v) && saved[c.key] !== null) values[c.key] = Math.min(c.max, Math.max(c.min, v)); } } catch { /* 壊れた記録は使わない */ }
const strength = key => CONTROLS.find(c => c.key === key).to(values[key]);

function apply() {
  for (const key of ["scan", "vignette", "glare", "flicker", "curve", "blur", "fade", "mono"]) crt.set(key, strength(key));
  crt.set("sat", strength("saturation")); crt.set("bright", strength("brightness")); crt.set("contrast", strength("contrast"));
  // 奥のプレーヤーには、同じ色調整を CSS でかける
  const f = []; if (values.blur) f.push(`blur(${(strength("blur") * 0.8).toFixed(2)}px)`); if (values.saturation !== 100) f.push(`saturate(${strength("saturation")})`); if (values.brightness !== 100) f.push(`brightness(${strength("brightness")})`); if (values.contrast !== 100) f.push(`contrast(${strength("contrast")})`); if (values.fade) f.push(`sepia(${strength("fade").toFixed(3)})`); if (values.mono) f.push(`grayscale(${strength("mono")})`);
  $("socket").style.filter = f.join(" ");
}
function refresh() {
  for (const c of CONTROLS) { $("picture-" + c.key).value = values[c.key]; $("picture-" + c.key + "-value").textContent = values[c.key]; }
  PRESETS.forEach((preset, i) => { for (const group of ["picture", "sound"]) $(group + "-preset-" + i)?.setAttribute("aria-pressed", CONTROLS.filter(c => (c.group || "picture") === group).every(c => preset.values[c.key] === values[c.key])); });
}
function changed() { try { localStorage.setItem("picture", JSON.stringify(values)); } catch { /* 保存できなくても続ける */ } apply(); refresh(); }
export function initPicture(target) {
  crt = target;
  const presets = (group, holder) => PRESETS.forEach((preset, i) => {
    if (group === "sound" && preset.soundRow === false) return;
    const b = document.createElement("button"); b.type = "button"; b.id = group + "-preset-" + i; b.textContent = tr(preset.name);
    b.onclick = () => { for (const c of CONTROLS) if ((c.group || "picture") === group) values[c.key] = preset.values[c.key]; changed(); }; holder.append(b);
  });
  presets("picture", $("picture-presets")); 
  for (const c of CONTROLS) {
    const row = document.createElement("div"), label = document.createElement("label"), input = document.createElement("input"), output = document.createElement("output");
    row.className = "picture-row"; input.type = "range"; input.id = "picture-" + c.key; input.min = c.min; input.max = c.max; input.step = c.step; label.htmlFor = input.id; label.textContent = tr(c.label); output.id = input.id + "-value"; output.htmlFor = input.id;
    input.oninput = () => { values[c.key] = Number(input.value); changed(); }; row.append(label, output, input); $(c.group === "sound" ? "sound-controls" : "picture-controls").append(row);
  }
  apply(); refresh();
}
export const pictureValues = () => ({ ...values });
