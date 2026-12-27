// 部屋とテレビの質感（畳・土壁・木目・紙・布など）。画像ファイルは木目の1枚だけで、ほかはその場で描く。
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, NoColorSpace } from "../lib/three.js";

// 毎回同じ模様になる乱数
export function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function canvasOf(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); return c; }
export function textureOf(canvas, { repeat = null, color = true } = {}) {
  const t = new CanvasTexture(canvas);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace; t.anisotropy = 16;
  if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const make = (w, h, draw, options) => textureOf(canvasOf(w, h, draw), options);

// ざらざら（土壁・樹脂の表面）。scale：粒の大きさ、depth：濃淡の幅
function grain(g, w, h, base, depth, seed, blobs = 0) {
  const r = dice(seed), image = g.createImageData(w, h), d = image.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * depth; d[i] = base[0] + n; d[i + 1] = base[1] + n; d[i + 2] = base[2] + n; d[i + 3] = 255; }
  g.putImageData(image, 0, 0);
  for (let i = 0; i < blobs; i++) {
    const x = r() * w, y = r() * h, s = 20 + r() * 90, dark = r() < 0.5;
    for (const [ox, oy] of [[0, 0], [w, 0], [0, h], [-w, 0], [0, -h]]) {
      const c = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
      c.addColorStop(0, dark ? "rgba(90,60,25,.045)" : "rgba(255,245,215,.05)"); c.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = c; g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2);
    }
  }
}
export const wallTexture = () => make(512, 512, (g, w, h) => {
  grain(g, w, h, [209, 183, 139], 20, 11, 130);
  const r = dice(5); g.lineWidth = 1;
  for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, a = r() * 6.3, l = 4 + r() * 11; g.strokeStyle = `rgba(110,80,40,${0.1 + r() * 0.16})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } // すさ（わら）
}, { repeat: [1, 1] });
export const wallBump = () => make(256, 256, (g, w, h) => grain(g, w, h, [128, 128, 128], 110, 12), { repeat: [3, 3], color: false });

// 樹脂のシボ
export const plasticBump = () => make(256, 256, (g, w, h) => {
  g.fillStyle = "#808080"; g.fillRect(0, 0, w, h); const r = dice(21);
  for (let i = 0; i < 5200; i++) { const x = r() * w, y = r() * h, s = 0.8 + r() * 2; g.fillStyle = r() < 0.5 ? "rgba(40,40,40,.25)" : "rgba(220,220,220,.25)"; g.beginPath(); g.ellipse(x, y, s, s * 0.7, r() * 3, 0, 7); g.fill(); }
}, { repeat: [1.4, 1.4], color: false });

// 畳1枚（い草の目と縁）。長い辺が縦。bump：でこぼこ用の白黒
export const tatamiTexture = (bump = false) => make(1024, 2048, (g, w, h) => {
  const r = dice(31), row = h / 120; g.fillStyle = bump ? "#808080" : "#b3a468"; g.fillRect(0, 0, w, h);
  for (let j = 0; j < 120; j++) {
    const y = j * row, c = g.createLinearGradient(0, y, 0, y + row); if (bump) { c.addColorStop(0, "#303030"); c.addColorStop(0.45, "#d0d0d0"); c.addColorStop(1, "#303030"); } else { const v = r() * 0.10; c.addColorStop(0, `rgba(70,62,22,${0.24 + v})`); c.addColorStop(0.42, `rgba(236,220,150,${0.10 + v})`); c.addColorStop(1, `rgba(70,62,22,${0.24 + v})`); }
    g.fillStyle = c; g.fillRect(0, y, w, row + 1);
    for (let x = 0; x < w; x += 3) { const v = r(); g.fillStyle = bump ? `rgba(${v < 0.5 ? "0,0,0" : "255,255,255"},.10)` : v < 0.5 ? `rgba(84,82,32,${0.05 + v * 0.18})` : `rgba(240,226,150,${v * 0.10})`; g.fillRect(x + (j % 2), y + 1, 2, row - 2); }
  }
  if (!bump) for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, s = 90 + r() * 260, c = g.createRadialGradient(x, y, 0, x, y, s); c.addColorStop(0, r() < 0.5 ? "rgba(108,110,48,.12)" : "rgba(214,176,98,.13)"); c.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = c; g.fillRect(0, 0, w, h); }
  const edge = 36; for (const x of [0, w - edge]) {
    g.fillStyle = bump ? "#d8d8d8" : "#2f4030"; g.fillRect(x, 0, edge, h);
    if (!bump) { for (let y = 0; y < h; y += 3) { g.fillStyle = "rgba(255,255,255,.035)"; g.fillRect(x, y, edge, 1); } g.fillStyle = "rgba(196,176,104,.46)"; for (let y = 10; y < h; y += 34) { g.beginPath(); g.moveTo(x + 18, y); g.lineTo(x + 26, y + 9); g.lineTo(x + 18, y + 18); g.lineTo(x + 10, y + 9); g.fill(); g.fillRect(x + 4, y + 22, 4, 4); g.fillRect(x + 28, y + 22, 4, 4); } }
    g.fillStyle = bump ? "#101010" : "rgba(20,14,4,.45)"; g.fillRect(x ? x - 3 : edge, 0, 3, h);
  }
  g.fillStyle = bump ? "#000" : "rgba(16,10,2,.7)"; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h);
}, { color: !bump });

// 和紙（障子・照明のかさ・ふすま）。pattern：ふすまの銀の模様
export const paperTexture = (pattern = false) => make(512, 1024, (g, w, h) => {
  g.fillStyle = pattern ? "#e6dcc2" : "#f7f3e8"; g.fillRect(0, 0, w, h); const r = dice(61); g.lineCap = "round";
  for (let i = 0; i < 1500; i++) { const x = r() * w, y = r() * h, a = r() * 6.28, l = 8 + r() * 34; g.strokeStyle = r() < 0.5 ? `rgba(120,104,70,${r() * 0.10})` : `rgba(255,255,255,${r() * 0.35})`; g.lineWidth = 0.6 + r(); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 8, y + Math.sin(a) * l * 0.5 + r() * 8, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  if (pattern) { g.strokeStyle = "rgba(158,146,112,.55)"; g.lineWidth = 2; for (let j = 0; j < 9; j++) for (let i = 0; i < 5; i++) { const x = i * 128 + (j % 2) * 64, y = j * 128 + 30; for (let k = 1; k < 4; k++) { g.beginPath(); g.arc(x, y + 40, k * 18, Math.PI, 0); g.stroke(); } } const c = g.createLinearGradient(0, h * 0.66, 0, h); c.addColorStop(0, "rgba(150,150,120,0)"); c.addColorStop(1, "rgba(120,130,110,.30)"); g.fillStyle = c; g.fillRect(0, 0, w, h); }
});

// 木目。前回の版の walnut.jpg を、飴色の木に見えるよう明るく整えて使う。色味は材質の color で変える
let grainCanvas = null; const waiting = [];
export function woodTexture(repeat = [1, 1], turn = false) {
  if (!grainCanvas) {
    grainCanvas = canvasOf(1536, 1024, (g, w, h) => { g.fillStyle = "#a5774c"; g.fillRect(0, 0, w, h); });
    const image = new Image(); image.onload = () => { const g = grainCanvas.getContext("2d"); g.filter = "brightness(1.9) saturate(.42) contrast(.8) sepia(.38)"; g.drawImage(image, 0, 0, 1536, 1024); for (const t of waiting) t.needsUpdate = true; }; image.src = "assets/walnut.jpg";
  }
  const t = textureOf(grainCanvas, { repeat }); if (turn) t.rotation = Math.PI / 2; waiting.push(t); return t;
}

// 布（こたつ布団・座布団）：麻の葉風の幾何模様
export const futonTexture = (base, line, repeat) => make(256, 256, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h); g.strokeStyle = line; g.lineWidth = 2.4;
  for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) {
    const cx = x * 128 + (y & 1 ? 64 : 0) + 64, cy = y * 128 + 64;
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9); g.lineTo(cx + Math.cos(a) * (i % 2 ? 34 : 46), cy + Math.sin(a) * (i % 2 ? 34 : 46)); g.stroke(); }
    g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.stroke();
  }
  const r = dice(9); for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.05)" : "rgba(255,255,255,.05)"; g.fillRect(r() * w, r() * h, 2, 1); }
}, { repeat });
export const basketTexture = () => make(256, 256, (g, w, h) => {
  g.fillStyle = "#8a6b3c"; g.fillRect(0, 0, w, h);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const o = (x + y) % 2; g.fillStyle = o ? "#c9a86c" : "#ab8850"; g.fillRect(x * 16 + 1, y * 16 + (o ? 1 : 3), 14, o ? 14 : 10); }
}, { repeat: [3, 1] });

// 床や壁ぎわのやわらかい影
export const softShadow = () => make(128, 128, (g, w, h) => {
  const image = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = Math.abs(x / (w - 1) * 2 - 1), v = Math.abs(y / (h - 1) * 2 - 1), k = t => { const s = Math.min(1, Math.max(0, (1 - t) / 0.5)); return s * s * (3 - 2 * s); }; image.data[(y * w + x) * 4 + 3] = 255 * k(u) * k(v); }
  g.putImageData(image, 0, 0);
});
