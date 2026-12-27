// テレビデオ本体。前回の本体の絵（body.webp、1312×1199）の寸法に合わせて立体にした。座標は P(x, y) で絵の位置から直す。
import { Group, Mesh, TorusGeometry, InstancedMesh, MeshStandardMaterial, MeshBasicMaterial, ShapeGeometry, CircleGeometry, PlaneGeometry, BoxGeometry, CylinderGeometry, SphereGeometry, Matrix4, PointLight, DoubleSide } from "../lib/three.js";
import { RoundedBoxGeometry } from "../lib/three.js";
import { contour, loft, shapeOf } from "./shapes.js";
import { canvasOf, textureOf, plasticBump } from "./textures.js";
import { tween, ease } from "./motion.js";
import { makeCrt, SCREEN } from "./crt.js";

const S = 5 / 1146, FOOT = 0.17;
const P = (x, y) => [(x - 655) * S, (1140 - y) * S + FOOT];
export const TV_SIZE = { w: 5.05, h: 5.07, screen: P(655, 468), slot: P(656, 941) };
export const SLOT_Z = 0.02;

// ボタンの絵柄
function icon(kind) {
  return textureOf(canvasOf(128, 96, g => {
    g.translate(64, 48); g.fillStyle = g.strokeStyle = "#d8d2ca"; g.lineWidth = 7; g.lineCap = "round";
    const tri = (x, s, d = 1) => { g.beginPath(); g.moveTo(x - s * d, -s); g.lineTo(x + s * 0.8 * d, 0); g.lineTo(x - s * d, s); g.fill(); };
    const up = (y, s, d = 1) => { g.beginPath(); g.moveTo(-s, y + s * 0.6 * d); g.lineTo(0, y - s * 0.7 * d); g.lineTo(s, y + s * 0.6 * d); g.fill(); };
    if (kind === "power") { g.beginPath(); g.arc(0, 3, 21, -0.95, Math.PI + 0.95); g.stroke(); g.beginPath(); g.moveTo(0, -25); g.lineTo(0, -3); g.stroke(); }
    if (kind === "play") tri(0, 19);
    if (kind === "stop") g.fillRect(-16, -16, 32, 32);
    if (kind === "ff") { tri(-13, 16); tri(15, 16); }
    if (kind === "rew") { tri(13, 16, -1); tri(-15, 16, -1); }
    if (kind === "eject") { up(-5, 23); g.fillRect(-23, 15, 46, 7); }
    if (kind === "ch-up") up(0, 25); if (kind === "ch-down") up(0, 25, -1);
    if (kind === "vol-up" || kind === "vol-down") { g.fillRect(-23, -4, 46, 8); if (kind === "vol-up") g.fillRect(-4, -23, 8, 46); }
  }));
}
const BUTTONS = [
  ["power", 283, 1067, 64, 64, "電源"], ["rew", 434, 1067, 78, 52, "巻き戻し"], ["play", 520, 1067, 78, 52, "再生"], ["stop", 607, 1067, 78, 52, "停止"], ["ff", 693, 1067, 78, 52, "早送り"], ["eject", 793, 1067, 84, 52, "取り出し"],
  ["ch-up", 943, 1050, 61, 36, "チャンネルを上げる"], ["ch-down", 943, 1091, 61, 36, "チャンネルを下げる"], ["vol-up", 1025, 1050, 61, 36, "音量を上げる"], ["vol-down", 1025, 1091, 61, 36, "音量を下げる"]
];

export function makeTv() {
  const root = new Group(), bump = plasticBump();
  const shell = new MeshStandardMaterial({ color: "#5b524f", roughness: 0.56, bumpMap: bump, bumpScale: 0.9 });
  const inner = new MeshStandardMaterial({ color: "#3a3433", roughness: 0.6, bumpMap: bump, bumpScale: 0.6 });
  const dark = new MeshStandardMaterial({ color: "#0d0c0c", roughness: 0.9 }), key = new MeshStandardMaterial({ color: "#453e3c", roughness: 0.42 });
  const add = (geometry, material, x = 0, y = 0, z = 0, shadow = true) => { const m = new Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; root.add(m); return m; };

  // 外側：正面の角を丸め、後ろへ向かってすぼまる
  const [cx, cy] = [0, P(0, 578)[1]], body = (inset, w = 5, h = 4.9) => contour(w - inset * 2, h - inset * 2, 0.42 - inset * 0.5, 0.05, cx, cy);
  const round = 0.13, rim = [0, 1, 2, 3, 4, 5].map(i => { const t = i / 5 * Math.PI / 2; return { pts: body(round * (1 - Math.sin(t))), z: -round * (1 - Math.cos(t)) }; });
  add(loft([...rim, { pts: body(0), z: -1.55 }]), shell);
  add(loft([{ pts: body(0), z: -1.55 }, { pts: body(0.05), z: -1.56 }, { pts: body(0.05), z: -1.62 }]), dark);
  const back = (k, dy) => contour(5 * k, 4.9 * k, 0.42, 0.05, 0, cy + dy);
  add(loft([{ pts: body(0.03), z: -1.62 }, { pts: back(0.97, -0.02), z: -2.1 }, { pts: back(0.74, -0.42), z: -3.7 }, { pts: back(0.7, -0.46), z: -4 }]), shell);
  const cap = add(new ShapeGeometry(shapeOf(back(0.7, -0.46))), shell, 0, 0, -4); cap.material = shell.clone(); cap.material.side = DoubleSide;
  for (let i = 0; i < 9; i++) add(new BoxGeometry(2.6, 0.045, 0.02), dark, 0, 4.55 - i * 0.12, -2.35 - i * 0.135, false).rotation.x = -0.45; // 放熱の穴

  // 正面：画面と差し込み口の穴をあけた面
  const [sx, sy] = TV_SIZE.screen, [dx, dy] = TV_SIZE.slot;
  const bezelOut = contour(4.13, 3.01, 0.2, 0.0, sx, sy), bezelIn = contour(3.86, 2.8, 0.3, 0.07, sx, sy), slotOut = contour(3.06, 0.52, 0.07, 0, dx, dy);
  add(new ShapeGeometry(shapeOf(body(round), [bezelOut, slotOut])), shell);
  add(loft([{ pts: bezelOut, z: 0 }, { pts: contour(4.09, 2.97, 0.2, 0, sx, sy), z: -0.03 }, { pts: bezelIn, z: -0.24 }], true), inner);
  add(loft([{ pts: bezelIn, z: -0.24 }, { pts: contour(3.8, 2.75, 0.3, 0.075, sx, sy), z: -0.3 }, { pts: contour(3.8, 2.75, 0.3, 0.075, sx, sy), z: -0.6 }], true), dark, 0, 0, 0, false);
  const crt = makeCrt(); crt.mesh.position.set(sx, sy, -0.42); crt.mesh.userData.pick = { id: "screen" }; root.add(crt.mesh);

  // 細い溝（パネルの合わせ目）とデッキの枠
  const line = (x, y, w, h) => add(new BoxGeometry(w, h, 0.006), dark, x, y, 0.001, false);
  const seamY = P(0, 868)[1]; line(0, seamY, 4.86, 0.014);
  const frame = (x0, y0, x1, y1) => { const [l, t] = P(x0, y0), [r, b] = P(x1, y1), w = r - l, h = t - b; add(new ShapeGeometry(shapeOf(contour(w, h, 0.06, 0, (l + r) / 2, (t + b) / 2), [contour(w - 0.02, h - 0.02, 0.05, 0, (l + r) / 2, (t + b) / 2)])), dark, 0, 0, 0.002, false); };
  frame(256, 868, 1055, 1016);

  // スピーカーの穴
  const holes = new InstancedMesh(new CircleGeometry(0.0155, 8), new MeshBasicMaterial({ color: "#0b0909" }), 2 * 12 * 25), m4 = new Matrix4(); let n = 0;
  for (const x0 of [142, 1080]) for (let j = 0; j < 25; j++) for (let i = 0; i < 12; i++) { const [x, y] = P(x0 + i * 8 + (j % 2) * 4, 888 + j * 7.9); m4.makeTranslation(x, y, 0.003); holes.setMatrixAt(n++, m4); }
  root.add(holes);

  // デッキ：奥まで続く差し込み口と、内側へ倒れるふた
  add(loft([{ pts: slotOut, z: 0 }, { pts: contour(3, 0.47, 0.05, 0, dx, dy), z: -0.05 }, { pts: contour(3, 0.47, 0.05, 0, dx, dy), z: -1.9 }], true), dark, 0, 0, 0, false);
  add(new PlaneGeometry(3.1, 0.6), dark, dx, dy, -1.9, false);
  const flap = new Group(); flap.position.set(dx, dy + 0.225, -0.06); root.add(flap);
  const lid = new Mesh(new RoundedBoxGeometry(2.97, 0.44, 0.04, 2, 0.015), new MeshStandardMaterial({ color: "#4a4240", roughness: 0.42, bumpMap: bump, bumpScale: 0.3 })); lid.position.set(0, -0.225, 0); lid.receiveShadow = true; flap.add(lid);
  const vhs = new Mesh(new PlaneGeometry(0.62, 0.1), new MeshStandardMaterial({ transparent: true, opacity: 0.55, roughness: 0.6, map: textureOf(canvasOf(496, 80, g => { g.fillStyle = "#d8d2ca"; g.font = "700 46px 'Arial Narrow', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.letterSpacing = "12px"; g.fillText("VIDEO", 254, 42); })) })); vhs.position.set(0, -0.225, 0.0215); flap.add(vhs);
  const slotPick = new Mesh(new PlaneGeometry(3.2, 0.62), new MeshBasicMaterial({ visible: false })); slotPick.position.set(dx, dy, 0.03); slotPick.userData.pick = { id: "slot", tip: "ビデオの差し込み口（棚を開く）" }; root.add(slotPick);

  // ボタン
  const buttons = {};
  for (const [id, x, y, w, h, tip] of BUTTONS) {
    const [bx, by] = P(x, y), g = new Group(); g.position.set(bx, by, 0);
    const wide = w * S, tall = h * S, round = id === "power";
    const cup = new Mesh(new ShapeGeometry(shapeOf(contour(wide + 0.045, tall + 0.045, round ? wide / 2 : 0.05))), dark); cup.position.z = 0.002; g.add(cup);
    const cap = new Mesh(round ? new CylinderGeometry(wide / 2 - 0.012, wide / 2, 0.11, 32) : new RoundedBoxGeometry(wide, tall, 0.11, 3, 0.028), key.clone()); if (round) cap.rotation.x = Math.PI / 2; cap.position.z = 0.045; cap.castShadow = true; g.add(cap);
    const face = new Mesh(new PlaneGeometry(Math.min(wide, tall * 1.33) * 0.9, Math.min(wide * 0.75, tall) * 0.9), new MeshStandardMaterial({ map: icon(id), transparent: true, opacity: 0.85, roughness: 0.6 })); face.position.z = 0.102; g.add(face);
    const pick = new Mesh(new PlaneGeometry(wide + 0.05, tall + 0.03), new MeshBasicMaterial({ visible: false })); pick.position.z = 0.115; pick.userData.pick = { id: "button", button: id, tip }; g.add(pick);
    root.add(g); buttons[id] = { cap, face, base: 0.045 };
  }
  const press = id => { const b = buttons[id]; if (!b) return; tween(200, t => { const d = Math.sin(Math.min(1, t) * Math.PI) * 0.055; b.cap.position.z = b.base - d; b.face.position.z = 0.102 - d; }, ease.line); };

  // 電源ランプ・リモコンの受光部・足・銘板
  const ledMat = new MeshStandardMaterial({ color: "#1d3a10", emissive: "#6dff2a", emissiveIntensity: 0, roughness: 0.3 });
  const led = add(new SphereGeometry(0.043, 16, 12), ledMat, ...P(339, 1068), 0.012, false); led.scale.z = 0.6;
  const ledGlow = add(new PlaneGeometry(0.42, 0.42), new MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, map: textureOf(canvasOf(64, 64, g => { const c = g.createRadialGradient(32, 32, 0, 32, 32, 32); c.addColorStop(0, "rgba(140,255,70,.8)"); c.addColorStop(0.3, "rgba(110,255,50,.22)"); c.addColorStop(1, "rgba(90,255,40,0)"); g.fillStyle = c; g.fillRect(0, 0, 64, 64); })) }), ...P(339, 1068), 0.05, false);
  add(new CircleGeometry(0.045, 20), new MeshStandardMaterial({ color: "#1a0808", roughness: 0.15 }), ...P(881, 1068), 0.004, false);
  for (const [x, z] of [[-1.98, -0.55], [1.98, -0.55], [-1.3, -3.2], [1.3, -3.2]]) add(new RoundedBoxGeometry(0.52, 0.3, 0.52, 3, 0.05), dark, x, 0.13, z);
  add(new PlaneGeometry(0.9, 0.115), new MeshStandardMaterial({ transparent: true, opacity: 0.7, roughness: 0.6, map: textureOf(canvasOf(720, 92, g => { g.fillStyle = "#cfc6bb"; g.font = "600 58px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.letterSpacing = "8px"; g.fillText("Retro TV", 364, 48); })) }), 0, P(0, 839)[1], 0.003, false);

  // ボタンの上下の小さな印字
  const words = (list, x0, y0, w, h, size = 15) => { const [l, t] = P(x0, y0); add(new PlaneGeometry(w * S, h * S), new MeshStandardMaterial({ transparent: true, opacity: 0.62, roughness: 0.6, map: textureOf(canvasOf(w * 4, h * 4, g => { g.fillStyle = "#d8d0c4"; g.font = `600 ${size * 4}px "Yu Gothic UI", Meiryo, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; for (const [s, x] of list) g.fillText(s, (x - x0) * 4, h * 2); })) }), l + w * S / 2, t - h * S / 2, 0.004, false); };
  words([["電源", 283], ["巻戻し", 434], ["再生", 520], ["停止", 607], ["早送り", 693], ["取出し", 793], ["チャンネル", 943], ["音量", 1025]], 240, 1106, 840, 20, 13); words([["カラーテレビデオ　リモコン付き", 655]], 430, 1021, 450, 16, 11);
  // 背面：ねじ・端子・銘板・放熱の穴
  const by = cy - 0.46; for (const [x, y] of [[-1.5, 1.35], [1.5, 1.35], [-1.5, -1.35], [1.5, -1.35]]) { const m = add(new CylinderGeometry(0.06, 0.06, 0.03, 14), dark, x, by + y, -4.01, false); m.rotation.x = Math.PI / 2; }
  add(new RoundedBoxGeometry(1.5, 0.7, 0.05, 2, 0.02), dark, -0.55, by - 0.95, -4.01, false); for (const [i, c] of [["#d8b13a"], ["#e8e4da"], ["#b8392c"]].entries()) { const m = add(new TorusGeometry(0.075, 0.03, 8, 18), new MeshStandardMaterial({ color: c[0], roughness: 0.4 }), -1.0 + i * 0.3, by - 0.95, -4.045, false); m.rotation.y = Math.PI; } add(new CylinderGeometry(0.07, 0.07, 0.2, 14), new MeshStandardMaterial({ color: "#c9a765", metalness: 0.9, roughness: 0.3 }), -0.1, by - 0.95, -4.1, false).rotation.x = Math.PI / 2;
  { const m = add(new PlaneGeometry(1.1, 0.7), new MeshStandardMaterial({ roughness: 0.5, map: textureOf(canvasOf(440, 280, g => { g.fillStyle = "#c9c6bd"; g.fillRect(0, 0, 440, 280); g.fillStyle = "#24211e"; g.font = "600 30px 'Yu Gothic UI', sans-serif"; g.fillText("カラーテレビデオ RT-14V", 20, 50); g.font = "22px 'Yu Gothic UI', sans-serif"; ["電源 100V 50-60Hz", "消費電力 84W", "高圧注意・裏ぶたを開けないこと"].forEach((t, i) => g.fillText(t, 20, 110 + i * 48)); })) }), 0.85, by - 0.9, -4.012, false); m.rotation.y = Math.PI; }
  for (let j = 0; j < 7; j++) for (const sx of [-1, 1]) add(new BoxGeometry(1.15, 0.05, 0.03), dark, sx * 0.72, by + 0.95 - j * 0.16, -4.005, false); for (const sx of [-1, 1]) for (let j = 0; j < 8; j++) { const m = add(new BoxGeometry(0.02, 0.9, 0.05), dark, sx * 2.49, cy + 0.9, -0.75 - j * 0.09, false); m.position.x = sx * 2.535; }

  // 画面の光（ふちだけを照らす弱い光。部屋への光は light.js）
  const rimLight = new PointLight("#ffffff", 0, 3.2, 1.6); rimLight.position.set(sx, sy, 0.75); root.add(rimLight);

  // つなげて軽くする必要のない細かい部品は、反射光の計算から外す
  root.traverse(o => { if (!o.isMesh) return; o.userData.pick3 = !o.isInstancedMesh; o.geometry.computeBoundingSphere?.(); const r = o.geometry.boundingSphere?.radius ?? 1; if (r < 0.7) o.layers.set(1); }); crt.mesh.layers.set(2); rimLight.layers.enableAll();
  let flapOpen = 0, ledOn = 0;
  const openFlap = (to, ms = 220) => { const from = flapOpen; flapOpen = to; return tween(ms, t => { flap.rotation.x = -(from + (to - from) * t) * 1.5; }, ease.both); };
  return { root, crt, buttons, press, openFlap, slotPick, rimLight, setLed(on) { ledOn = on ? 1 : 0; },
    // ランプは自分で光るので、部屋の明るさの調整に合わせて見え方をそろえる
    fitLight(exposure) { ledMat.emissiveIntensity = ledOn * 0.9 / exposure; ledGlow.material.opacity = ledOn * 0.55; ledGlow.material.color.setScalar(0.32 / exposure); } };
}
