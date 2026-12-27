// 家そのもの。壁・柱・天井・畳・障子・ガラス戸・ふすま・板戸・窓。寸法は資料（昭和の平屋）に合わせた：
// 茶の間8畳・座敷8畳・寝間6畳・台所4.5畳、鴨居の高さ約176cm、天井230cm、上がり框の段差24cm。
// 置いてある物は props.js と rooms.js、光は light.js、外の景色は outside.js。
import { Group, MeshStandardMaterial, MeshPhysicalMaterial, BoxGeometry, PlaneGeometry, CylinderGeometry, RoundedBoxGeometry, Color, Vector3, DoubleSide } from "../lib/three.js";
import * as T from "./textures.js";
import { flatUV } from "./world.js";
import { SHOW } from "./light.js";
import { tween, ease } from "./motion.js";
import { K, TOP, HEAD, GLASS, PLAN, ROOM, gx, gz } from "./plan.js";

const { X0, X1, Z0, Z1, WIN, WIN2, HX0, HX1 } = PLAN;
export function makeHouse(world, audio) {
  const { put, plank, wood, paint, thing } = world, base = world.base, blocks = [], portals = [];
  const post = wood("post", "#c39a68", 0.5), beam = wood("beam", "#b88c5c", 0.52), cedar = wood("cedar", "#dcb585", 0.62), lattice = wood("lattice", "#d2ad7c", 0.5), floorW = wood("floorw", "#8f6540", 0.36), lacquer = paint("#171110", 0.16);
  const plaster = new MeshStandardMaterial({ map: T.wallTexture(), bumpMap: T.wallBump(), bumpScale: 0.55, roughness: 0.95 }), tone = c => { const m = plaster.clone(); m.color.set(c); return m; }, green = tone("#b3b896"), white = new MeshStandardMaterial({ color: "#e6e2d4", bumpMap: T.wallBump(), bumpScale: 0.35, roughness: 0.9 }), sand = tone("#d8c9a4");
  const tileMat = (a, b, n = 8) => new MeshStandardMaterial({ roughness: 0.22, map: T.textureOf(T.canvasOf(512, 512, g => { const r = T.dice(n * 31), s = 512 / n; g.fillStyle = b; g.fillRect(0, 0, 512, 512); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = a[r() * a.length | 0]; g.beginPath(); g.roundRect(x * s + 2, y * s + 2, s - 4, s - 4, 3); g.fill(); g.fillStyle = `rgba(255,255,255,${r() * 0.12})`; g.fillRect(x * s + 5, y * s + 5, s - 12, 3); } }), { repeat: [1, 1] }) });
  const tiles = { wall: tileMat(["#dfe8e6", "#d3dfdd", "#e6ecea"], "#b8c2bf", 8), floor: tileMat(["#7fa0a6", "#6f939b", "#8fb0b4", "#a9c2c4"], "#cdd3cf", 16), kitchen: tileMat(["#eef0e6", "#e4e9dd"], "#c6c9bd", 6), earth: tileMat(["#8d8880", "#969086", "#857f77"], "#6e6961", 4) };
  const knock = kind => ({ click: hit => { audio.at(hit?.point || [0, 0, 0]).knock(kind); return null; }, quiet: true });
  const wallT = thing("wall", { tip: "", ...knock("wall") }), woodT = thing("beam", { tip: "", ...knock("wood") }), ceilT = thing("ceiling", { tip: "", ...knock("wood") }), tileT = thing("tiles", { tip: "", ...knock("tile") });
  const block = (x0, x1, z0, z1, y0 = -3, y1 = TOP) => { const b = { x0, x1, z0, z1, y0, y1 }; blocks.push(b); return b; };

  // 壁の板。run："x" なら東西に、"z" なら南北に伸びる。from〜to がその範囲、at が位置
  function wall(run, at, from, to, y0 = 0, y1 = TOP, material = plaster, depth = 1, owner = wallT) {
    const w = to - from, h = y1 - y0; if (w <= 0.01 || h <= 0.01) return; const c = (from + to) / 2, y = (y0 + y1) / 2, box = run === "x" ? [w, h, depth] : [depth, h, w], p = run === "x" ? [c, y, at] : [at, y, c];
    put(flatUV(new BoxGeometry(...box), 10, p), material, p, { to: owner }); if (y0 < 15) run === "x" ? block(from, to, at - depth / 2, at + depth / 2, y0, y1) : block(at - depth / 2, at + depth / 2, from, to, y0, y1);
  }
  const bar = (w, h, d, at, axis = "x", m = beam, o = {}) => plank(w, h, d, m, at, axis, { to: woodT, ...o });
  const pillar = (x, z, s = 1.15) => { plank(s, TOP + 3, s, post, [x, TOP / 2 - 1.5, z], "y", { to: woodT }); block(x - s / 2, x + s / 2, z - s / 2, z + s / 2); };
  // 開口：上に小壁、鴨居と敷居をつける
  function gap(run, at, from, to, sill = true, depth = 1, material = plaster) { wall(run, at, from, to, HEAD + 0.4, TOP, material, depth); const w = to - from + 0.2, c = (from + to) / 2; const p = y => run === "x" ? [c, y, at] : [at, y, c]; if (run === "x") { bar(w, 0.42, depth + 0.3, p(HEAD + 0.2)); if (sill) bar(w, 0.3, depth + 0.3, p(0.12)); } else { bar(depth + 0.3, 0.42, w, p(HEAD + 0.2), "z"); if (sill) bar(depth + 0.3, 0.3, w, p(0.12), "z"); } }

  // ── 畳と床 ──
  const floorT = thing("floor", { tip: "", walk: true, quiet: true }), tat = T.tatamiTexture(), tatB = T.tatamiTexture(true), tatami = new MeshStandardMaterial({ map: tat, bumpMap: tatB, bumpScale: 0.55, roughness: 0.8 });
  const mat = (room, c, r, turned) => { const w = turned ? 2 * K : K, d = turned ? K : 2 * K, m = put(new RoundedBoxGeometry(9.06, 0.3, 18.14, 1, 0.03), tatami, [room.x0 + c * K + w / 2, -0.15, room.z0 + r * K + d / 2], { to: floorT, rot: [0, turned ? Math.PI / 2 : 0, 0], cast: false }), g = m.geometry, p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 9.06 + 0.5, p.getZ(i) / 18.14 + 0.5); };
  for (const id of ["cha", "za"]) for (const [c, r, t] of [[0, 0, 1], [2, 0, 1], [0, 1, 0], [3, 1, 0], [1, 1, 1], [1, 2, 1], [0, 3, 1], [2, 3, 1]]) mat(ROOM[id], c, r, t); // 祝儀敷き（4枚の角を1点に集めない）
  for (const [c, r, t] of [[0, 0, 1], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 2, 0], [0, 3, 1]]) mat(ROOM.ne, c, r, t);
  const boards = (room, axis, x0 = room.x0, x1 = room.x1, z0 = room.z0, z1 = room.z1, y = 0) => { const span = axis === "x" ? z1 - z0 : x1 - x0, n = Math.round(span / 1.52), d = span / n; for (let i = 0; i < n; i++) axis === "x" ? plank(x1 - x0, 0.3, d - 0.03, floorW, [(x0 + x1) / 2, y - 0.15, z0 + d * (i + 0.5)], "x", { to: floorT, cast: false, sharp: true }) : plank(d - 0.03, 0.3, z1 - z0, floorW, [x0 + d * (i + 0.5), y - 0.15, (z0 + z1) / 2], "z", { to: floorT, cast: false, sharp: true }); };
  boards(ROOM.dai, "x"); boards(ROOM.rou, "x"); boards(ROOM.sen, "z");
  const G = ROOM.gen, DOMA = G.x0 + K * 0.95; ROOM.gen.doma = DOMA; ROOM.gen.domaY = -2.4; boards(G, "x", G.x0, DOMA); plank(0.9, 1.1, G.z1 - G.z0, post, [DOMA - 0.2, -0.5, G.cz], "z", { to: floorT, round: 0.1 }); // 上がり框
  put(new BoxGeometry(0.4, 1.9, G.z1 - G.z0), floorW, [DOMA - 0.25, -1.9, G.cz], { to: woodT }); plank(5, 1.15, 2.4, post, [DOMA + 1.4, -1.85, G.cz], "z", { to: floorT, round: 0.08 }).rotation.y = Math.PI / 2; // 式台
  const tileFloor = (room, y, m, x0 = room.x0, x1 = room.x1, s = 7) => put(flatUV(new BoxGeometry(x1 - x0, 0.3, room.z1 - room.z0), s), m, [(x0 + x1) / 2, y - 0.15, room.cz], { to: floorT, cast: false }); tileFloor(G, -2.4, tiles.earth, DOMA, G.x1 + 6, 9); tileFloor(ROOM.fu, -0.6, tiles.floor); tileFloor(ROOM.ben, 0, tiles.floor);
  put(new BoxGeometry(124, 0.3, 108), paint("#2a2016", 1), [37, -3.4, 41], { cast: true });

  // ── 外の壁・中の壁 ──
  const zb = Z0 - 0.25, eastW = X0 - 0.25, westW = HX1 + 0.25, ext = (run, at, a, b, y0 = 0, y1 = TOP, m = plaster) => wall(run, at, a, b, y0, y1, m, 0.5);
  ext("x", zb, X0 - 0.5, 4.2); ext("x", zb, 4.2, X1 + 0.6, HEAD + 0.4); ext("x", zb, X1 + 0.6, gx(8), HEAD + 0.4); ext("x", zb, gx(8) - 0.4, HX1 + 0.5, 0, TOP, green);
  ext("z", eastW, Z0 - 0.5, gz(4)); ext("z", eastW, gz(4), gz(7), 0, 8.4, white); ext("z", eastW, gz(4), gz(7), 8.4, TOP, white);
  const kitW = [gx(0) + 5, gx(3) - 5, 11.2, 17.2]; // 台所の窓
  const holeX = (at, a, b, [x0, x1, y0, y1], m, owner) => { wall("x", at, a, x0, 0, TOP, m, 0.5, owner); wall("x", at, x1, b, 0, TOP, m, 0.5, owner); wall("x", at, x0, x1, 0, y0, m, 0.5, owner); wall("x", at, x0, x1, y1, TOP, m, 0.5, owner); };
  holeX(gz(7) + 0.25, gx(0) - 0.5, gx(3) + 0.5, kitW, white); put(flatUV(new BoxGeometry(gx(3) - gx(0) - 0.6, 3.6, 0.08), 6), tiles.kitchen, [ROOM.dai.cx, 9.4, gz(7) - 0.05], { to: tileT, cast: false });
  // 茶の間・座敷の北と、あいだ
  const nb = gz(4), wx = (b, a0, a1, m, d) => wall("x", gz(b), a0, a1, 0, TOP, m, d), wz = (a, b0, b1, m, d) => wall("z", gx(a), b0, b1, 0, TOP, m, d);
  gap("x", nb, gx(0), gx(2)); wx(4, gx(2), gx(3)); gap("x", nb, gx(3), gx(4)); wx(4, gx(4), gx(5)); gap("x", nb, gx(5), gx(7)); wx(4, gx(7), gx(9));
  wz(4, gz(0) - 0.4, gz(1)); gap("z", gx(4), gz(1), gz(3)); wz(4, gz(3), gz(4));
  // 廊下の北
  wx(5, gx(3), gx(4), sand); gap("x", gz(5), gx(4), gx(5), false, 1, sand); gap("x", gz(5), gx(5), gx(6), false, 1, sand); gap("x", gz(5), gx(6), gx(8), true, 1); wx(5, gx(8), gx(9), sand);
  gap("z", gx(3), gz(4), gz(5), false, 1, white); wz(3, gz(5), gz(8), white); wz(5, gz(5), gz(8), white); wz(6, gz(5), gz(9)); gap("z", gx(9), gz(4), gz(5), false, 1, sand); wz(9, gz(5), gz(6), sand);
  gap("x", gz(6), gx(3), gx(4), false, 1, white); wx(6, gx(4), gx(5), white);
  const bathW = [gx(3) + 4.5, gx(5) - 4.5, 12.4, 17], benW = [gx(5) + 2.6, gx(6) - 2.6, 13.6, 17.6]; holeX(gz(8) + 0.25, gx(3), gx(5), bathW, white); holeX(gz(7) + 0.25, gx(5), gx(6), benW, white);
  // 風呂と便所のタイル
  { const f = ROOM.fu, t = (w, d, x, z, h = 12) => put(flatUV(new BoxGeometry(w, h, d), 6, [x, 0, z]), tiles.wall, [x, h / 2 - 0.6, z], { to: tileT, cast: false }); t(0.1, f.z1 - f.z0 - 1, f.x0 + 0.55, f.cz + 0.2); t(0.1, f.z1 - f.z0 - 1, f.x1 - 0.55, f.cz + 0.2); t(f.x1 - f.x0 - 1, 0.1, f.cx, f.z1 - 0.05); t(K - 0.5, 0.1, gx(4.5), f.z0 + 0.55); const b = ROOM.ben; t(0.1, 2 * K - 1, b.x0 + 0.55, b.cz, 8.6); t(0.1, 2 * K - 1, b.x1 - 0.55, b.cz, 8.6); t(K - 1, 0.1, b.cx, b.z1 - 0.05, 8.6); }
  for (const x of [gx(5) + 0.53, gx(6) - 0.53]) put(new BoxGeometry(0.06, TOP - 8, 2 * K - 1), white, [x, 8 + (TOP - 8) / 2, ROOM.ben.cz], { to: wallT, cast: false });
  // 寝間・玄関・外の西側
  const neW = [gz(6.75), gz(8.35), 7.6, HEAD]; ext("z", westW, Z0 - 0.5, gz(4), 0, TOP, green); ext("z", westW, gz(6), neW[0]); ext("z", westW, neW[1], gz(9) + 0.5); ext("z", westW, neW[0], neW[1], 0, neW[2]); ext("z", westW, neW[0], neW[1], neW[3], TOP);
  gap("x", gz(9), gx(6), gx(8)); wx(9, gx(8), gx(9)); ext("x", gz(4) - 0.25, gx(9), gx(11) + 0.5, -2.5, TOP, sand); ext("x", gz(6) + 0.25, gx(9) + 0.4, gx(11) + 0.5, -2.5, TOP, sand); ext("z", gx(11) + 0.25, gz(4), gz(6), 15.4, TOP, sand);
  // 押し入れの中と床の間
  gap("z", gx(8), gz(2), gz(4)); wall("x", gz(2), gx(8), gx(9), 0, TOP, green, 1); wall("x", gz(4) - 0.6, gx(8), gx(9), 0, TOP, green, 0.3); wall("x", gz(10) + 0.15, gx(6), gx(8), 0, TOP, sand, 0.3); for (const a of [6, 8]) wall("z", gx(a), gz(9), gz(10) + 0.3, 0, TOP, sand, 0.6);
  const inW = paint("#9b7a50", 0.9), closet = (r, run) => { const w = r.x1 - r.x0 - 0.5, d = r.z1 - r.z0 - 0.5, shelf = [r.cx, 8.2, r.cz]; put(new BoxGeometry(w, 0.3, d), inW, [r.cx, 0.1, r.cz], { to: woodT }); put(new BoxGeometry(w, 0.4, d - (run === "x" ? 0.6 : 0)), inW, shelf, { to: woodT }); put(new BoxGeometry(w, 0.3, d), inW, [r.cx, 18.4, r.cz], { to: woodT }); block(r.x0 + 0.5, r.x1, r.z0, r.z1); }; closet(ROOM.oshiZ, "z"); closet(ROOM.oshiN, "x");
  { const t = ROOM.toko, l = t.z1 - t.z0 - 0.5, tokoT = thing("toko", { tip: "", ...knock("wood") }); plank(8.6, 0.5, l, wood("tokoboard", "#a4744a", 0.2), [t.cx + 0.1, 1.15, t.cz - 0.2], "z", { to: tokoT }); put(new RoundedBoxGeometry(0.75, 1.35, l, 3, 0.09), lacquer, [t.x0 + 0.1, 0.72, t.cz - 0.2], { to: tokoT }); bar(0.7, 1, l, [t.x0, HEAD - 0.4, t.cz], "z", post); wall("z", t.x0, t.z0, t.z1, HEAD, TOP, green, 0.5); block(t.x0 - 0.3, t.x1, t.z0, t.z1); world.weld(tokoT); }
  put(new CylinderGeometry(0.66, 0.7, TOP, 28), wood("log", "#caa06c", 0.28), [gx(8) - 0.1, TOP / 2, gz(2)], { to: woodT }); // 床柱（みがき丸太）

  put(new BoxGeometry(0.36, TOP, 0.36), green, [HX1 - 0.06, TOP / 2, Z0 + 0.06], { to: wallT, cast: false }); // 床の間の隅
  put(new BoxGeometry(K, TOP, 0.1), green, [HX1 - K / 2 + 0.2, TOP / 2, Z0 - 0.33], { to: wallT }); // 壁の中の影用の板（隅から日が漏れない）

  // ── 柱・長押・幅木 ──
  for (const [x, z] of [[X0, Z0], [4.65, Z0], [X1, Z0], [X0, Z1], [gx(2), nb], [gx(3), nb], [X1, nb], [X1, gz(1)], [X1, gz(3)], [gx(5), nb], [gx(7), nb], [gx(8), nb], [gx(8), Z0], [gx(8), gz(3)], [gx(4), gz(5)], [gx(5), gz(5)], [gx(6), gz(5)], [gx(8), gz(5)], [gx(9), gz(5)], [gx(9), nb], [gx(3), gz(5)], [gx(3), gz(7)], [gx(0), gz(7)], [gx(6), gz(9)], [gx(8), gz(9)], [gx(9), gz(9)], [gx(9), gz(6)], [gx(11), nb], [gx(11), gz(6)]]) pillar(x, z);
  const rail = (r, s = 0.62) => { for (const z of [r.z0 + (r.b[0] === 0 ? 0.12 : s), r.z1 - s]) bar(r.x1 - r.x0 - 0.8, 0.95, 0.42, [r.cx, HEAD + 0.9, z]); for (const x of [r.x0 + (r.a[0] === 0 ? 0.12 : s), r.x1 - (r.a[1] === 9 ? 0.12 : s)]) bar(0.42, 0.95, r.z1 - r.z0 - 0.8, [x, HEAD + 0.9, r.cz], "z"); }; rail(ROOM.cha); rail(ROOM.za); rail(ROOM.ne);
  const base2 = (run, at, a, b, m = beam) => run === "x" ? bar(b - a, 0.42, 0.24, [(a + b) / 2, 0.21, at], "x", m) : bar(0.24, 0.42, b - a, [at, 0.21, (a + b) / 2], "z", m);
  base2("x", Z0 + 0.1, X0, 4.2); base2("z", X0 + 0.1, Z0, Z1); base2("x", nb - 0.6, gx(2), gx(3)); base2("z", gx(4) - 0.6, gz(0), gz(1)); base2("z", gx(4) - 0.6, gz(3), gz(4)); base2("z", gx(4) + 0.6, gz(0), gz(1)); base2("z", gx(4) + 0.6, gz(3), gz(4)); base2("x", nb - 0.6, gx(4), gx(5)); base2("x", nb - 0.6, gx(7), gx(8)); base2("x", nb + 0.6, gx(4), gx(5)); base2("x", nb + 0.6, gx(7), gx(9)); base2("z", gx(6) + 0.6, gz(5), gz(9)); base2("z", HX1 - 0.1, gz(6), gz(9)); base2("x", gz(5) + 0.6, gx(8), gx(9)); base2("x", gz(9) - 0.6, gx(8), gx(9));

  // ── 天井 ──
  const ceil = (r, kind, y = TOP) => { const w = r.x1 - r.x0, d = r.z1 - r.z0; if (kind === "white") { put(flatUV(new BoxGeometry(w, 0.3, d), 10), white, [r.cx, y + 0.1, r.cz], { to: ceilT }); return; } const n = Math.round(w / 4.55); for (let i = 0; i < n; i++) plank(w / n + 0.14, 0.12, d + 0.2, cedar, [r.x0 + w / n * (i + 0.5), y + 0.1 + (i % 2) * 0.05, r.cz], "z", { to: ceilT, sharp: true }); for (let z = r.z0 + 4.55; z < r.z1 - 1; z += 4.55) bar(w, 0.34, 0.36, [r.cx, y - 0.12, z], "x", beam, { to: ceilT }); for (const x of [r.x0 + 0.5, r.x1 - 0.5]) bar(0.5, 0.55, d, [x, y - 0.2, r.cz], "z"); for (const z of [r.z0 + 0.4, r.z1 - 0.5]) bar(w, 0.55, 0.5, [r.cx, y - 0.2, z]); };
  for (const id of ["cha", "za", "ne", "toko", "rou"]) ceil(ROOM[id]); for (const id of ["dai", "sen", "ben", "gen", "oshiZ", "oshiN"]) ceil(ROOM[id], "white"); ceil(ROOM.fu, "white", 21);
  put(new BoxGeometry(124, 0.6, 106), paint("#3a2c1e", 1), [37, TOP + 1.2, 44.5], {}); // 屋根裏（光を通さない）
  for (const [y, n] of [[9.4, 5], [10.2, 4], [11.1, 6]]) for (let i = 0; i < 2; i++) put(new BoxGeometry(0.34 + n * 0.03, 0.028, 0.012), paint("#4d3018", 1), [4.62 + i * 0.05, y + i * 0.09, Z0 + 0.585], { small: true, cast: false, to: woodT }); // 背くらべの印
  for (const [x, z, ry] of [[-3.96, Z0 + 0.03, 0], [gx(4) - 0.53, 26, -Math.PI / 2], [X0 + 0.03, 4.4, Math.PI / 2], [gx(4) + 0.53, 26, Math.PI / 2], [gx(6) + 0.53, gz(8.6), Math.PI / 2], [gx(0) + 0.03, gz(6.7), Math.PI / 2]]) { const g = new Group(); g.position.set(x, 2.1, z); g.rotation.y = ry; base.add(g); put(new RoundedBoxGeometry(0.72, 1.16, 0.08, 2, 0.03), paint("#e8e0cc", 0.4), [0, 0, 0.02], { to: g, small: true, cast: false }); for (const y of [-0.26, 0.26]) for (const s of [-0.09, 0.09]) put(new BoxGeometry(0.05, 0.22, 0.02), paint("#17120e", 0.8), [s, y, 0.065], { to: g, small: true, cast: false }); }

  // ── 縁側と軒 ──
  const pw = wood("deck", "#a87b4e", 0.34), porchT = thing("porch", { tip: "", walk: true, quiet: true }), pz = PLAN.porch, hw = HX1 - HX0, hc = (HX0 + HX1) / 2;
  for (let i = 0; i < 10; i++) { const d = (pz.z1 - pz.z0) / 10; plank(hw + 1.6, 0.35, d - 0.035, pw, [hc, -0.55, pz.z0 + d * (i + 0.5)], "x", { to: porchT, cast: true }); }
  put(flatUV(new BoxGeometry(hw + 2, 0.2, 10.4), 13), beam, [hc, 19.4, -9.7], { to: woodT }); for (let x = HX0; x <= HX1; x += 3.03) put(new BoxGeometry(0.4, 0.5, 9.4), beam, [x, 19.1, -9.7], { to: woodT });
  for (const x of [HX0 - 0.7, HX1 + 0.7]) { put(flatUV(new BoxGeometry(0.4, 20.5, 11.2), 10), plaster, [x, 9.4, -10.3], { to: wallT }); block(x - 0.3, x + 0.3, -16, Z0); } put(flatUV(new BoxGeometry(hw + 1.4, 1.5, 0.3), 10), plaster, [hc, 18.7, GLASS - 0.3], { to: wallT });
  put(flatUV(new BoxGeometry(17.7, 20, 0.12), 10), plaster, [-4.7, 9.4, Z0 - 0.7], { to: wallT }); put(flatUV(new BoxGeometry(gx(8) - 4.2, 1.6, 0.12), 10), plaster, [(gx(8) + 4.2) / 2, 18.7, Z0 - 0.7], { to: wallT }); put(flatUV(new BoxGeometry(K + 0.6, 20, 0.12), 10), plaster, [gx(8.5), 9.4, Z0 - 0.7], { to: wallT });
  const eave = new Group(); eave.position.set(hc, 20.4, -14.6); eave.rotation.x = -0.24; base.add(eave); put(flatUV(new BoxGeometry(hw + 12, 0.4, 17.4), 13), beam, [0, 0, 0], { to: eave }); for (let x = -hw / 2 - 4; x <= hw / 2 + 4; x += 3.03) put(new BoxGeometry(0.45, 0.55, 17), beam, [x, -0.45, 0], { to: eave });
  put(new CylinderGeometry(0.55, 0.55, hw + 12, 12, 1, true, 0, Math.PI), paint("#5d6462", 0.5, 0.3, { side: DoubleSide }), [hc, 18.1, -22.9]).rotation.set(Math.PI, 0, Math.PI / 2);

  // ── 戸の共通の動き ──
  const slides = [], shadeAt = []; let onSlide = () => {};
  // t.value：0＝閉じた位置、1＝いっぱいに開けた位置。half：戸の幅の半分（当たり判定用）
  function slider(id, tip, at, axis, travel, sound, half, extra = {}) {
    const home = new Vector3(...at), t = thing(id, { tip, slide: { axis, travel }, value: 0, sound, half, ...extra }, at), b = block(0, 0, 0, 0, at[1], HEAD); t.block = b;
    const place = () => { const p = t.root.position; if (axis === "x") Object.assign(b, { x0: p.x - half, x1: p.x + half, z0: p.z - 0.15, z1: p.z + 0.15 }); else Object.assign(b, { z0: p.z - half, z1: p.z + half, x0: p.x - 0.15, x1: p.x + 0.15 }); };
    t.set = v => { t.value = Math.min(1, Math.max(0, v)); t.root.position.copy(home); t.root.position[axis] += travel * t.value; place(); onSlide(t); }; place();
    t.go = v => { const from = t.value; audio.at(t).slide(sound, Math.abs(v - from)); return tween(240 + 460 * Math.abs(v - from), k => t.set(from + (v - from) * k), ease.both); };
    t.click = () => { t.go(t.value > 0.5 ? 0 : 1); return null; }; slides.push(t); return t;
  }
  // ちょうつがいの戸（便所）
  function swing(id, tip, at, w, dir, build) { const t = thing(id, { tip, hinge: true, value: 0, sound: "door" }, at), b = block(0, 0, 0, 0, 0, HEAD); build(t); t.block = b; t.set = v => { t.value = v; t.root.rotation.y = dir * v * 1.62; const a = t.root.rotation.y, ex = Math.cos(a) * w, ez = -Math.sin(a) * w, x = at[0], z = at[2]; Object.assign(b, { x0: Math.min(x, x + ex) - 0.2, x1: Math.max(x, x + ex) + 0.2, z0: Math.min(z, z + ez) - 0.2, z1: Math.max(z, z + ez) + 0.2 }); onSlide(t); }; t.go = v => { const f = t.value; audio.at(t).slide("door", Math.abs(v - f)); return tween(520 * Math.abs(v - f) + 120, k => t.set(f + (v - f) * k), ease.both); }; t.click = () => { t.go(t.value > 0.5 ? 0 : 1); return null; }; t.set(0); slides.push(t); return t; }
  // 部屋どうしのつながり。音と光の漏れ方に使う。shut：閉じたときに通る割合と、こもり方（通る高さ Hz）
  const SHUT = { shoji: [0.42, 2600], fusuma: [0.24, 1100], board: [0.22, 900], glass: [0.2, 1000], door: [0.18, 800], open: [1, 20000] };
  function portal(a, b, axis, at, from, to, kind, doors) { const c = (from + to) / 2, p = { a, b, kind, doors, pos: new Vector3(axis === "x" ? c : at, 9, axis === "x" ? at : c), shut: SHUT[kind], get open() { if (!doors.length) return 1; if (doors[0].hinge) return doors[0].value; let free = 0; const n = 14; for (let i = 0; i < n; i++) { const u = from + (to - from) * (i + 0.5) / n; if (!doors.some(d => Math.abs(d.root.position[axis] - u) < d.half)) free++; } return free / n; } }; portals.push(p); return p; }

  // ── 障子 ──
  const sun = { dir: { value: new Vector3(0, 1, 0) }, sunPaper: { value: new Color(0, 0, 0) } }, fiber = T.paperTexture(), kickW = wood("kick", "#c49762", 0.5);
  const paperMat = world.glow(new MeshStandardMaterial({ map: fiber, emissiveMap: fiber, emissive: "#000", roughness: 0.95 }));
  // 日の当たっている所を、軒・ガラス戸の桟の位置から割り出して、障子紙の裏から明るく見せる
  world.extend(paperMat, s => { Object.assign(s.uniforms, sun); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 wp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
    varying vec3 wp; uniform vec3 dir, sunPaper; float edge(float a,float b,float x,float s){ return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x)); }
    float hits(vec3 p){ if(dir.z>-.02) return 0.; float a=(p.z+14.2)/-dir.z, b=(p.z+22.8)/-dir.z; vec2 g=p.xy+dir.xy*a; float e=p.y+dir.y*b, s=.05+a*.012; float x=mod(g.x+13.6,9.1); return (1.-smoothstep(18.3-s*2.,18.3+s*2.,e))*edge(.55,17.2,g.y,s)*edge(.5,8.6,x,s)*(1.-edge(4.9,5.5,g.y,s))*edge(-13.6,${HX1.toFixed(1)},g.x,s); }`).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sunPaper*hits(wp)*texture2D(emissiveMap,vEmissiveMapUv).rgb*(emissive.r+emissive.g+emissive.b>0.?1.:0.);"); }, "paper");
  function shojiPanel(t, w, h, k, cols = 5) {
    const g = t.root, kick = 3.4, stile = 0.32;
    for (const s of [-1, 1]) plank(stile, h, 0.27, lattice, [s * (w - stile) / 2, h / 2, 0], "y", { to: g }); for (const [y, q] of [[0.25, 0.5], [kick, 0.36], [h - 0.18, 0.36]]) plank(w - stile * 2, q, 0.25, lattice, [0, y, 0], "x", { to: g });
    plank(w - stile * 2, kick - 0.6, 0.1, kickW, [0, kick / 2 + 0.03, -0.02], "x", { to: g });
    const H = h - kick - 0.36, y0 = kick + 0.18, iw = w - stile * 2, sheet = new PlaneGeometry(iw, H), uv = sheet.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6 + k * 0.3, uv.getY(i) * 1.25);
    put(sheet, paperMat, [0, y0 + H / 2, -0.055], { to: g }); put(sheet.clone(), paperMat, [0, y0 + H / 2, -0.06], { to: g, rot: [0, Math.PI, 0], pick: false });
    // 日の光をさえぎる面（見えない）。桟のすき間から光が漏れないようにする
    const blind = put(new PlaneGeometry(w + 0.5, h + 0.7), new MeshStandardMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide }), [0, h / 2, -0.32], { to: g, receive: false, pick: false }); blind.material.shadowSide = DoubleSide; blind.userData.loose = true;
    for (let i = 1; i < cols; i++) put(new BoxGeometry(0.085, H, 0.14), lattice, [-iw / 2 + iw * i / cols, y0 + H / 2, 0.02], { to: g, small: true }); for (let i = 1; i < 9; i++) put(new BoxGeometry(iw, 0.085, 0.14), lattice, [0, y0 + H * i / 9, 0.024], { to: g, small: true });
    for (const s of [-1, 1]) put(new BoxGeometry(0.17, 0.85, 0.02), paint("#5a3a1e", 0.7), [s * (w / 2 - 0.16), 8.2, 0.137], { to: g, small: true, cast: false }); world.weld(g);
  }
  const half = (WIN.x1 - WIN.x0) / 2, sh = HEAD - 0.18, shoji = [0, 1].map(k => { const w = half + 0.3, t = slider("shoji" + k, "障子（引いて開ける）", [WIN.x0 + half / 2 + k * half + (k ? -0.15 : 0.15), 0.3, Z0 - 0.18 - k * 0.33], "x", k ? -half * 2 + 0.3 : -half - 0.15, "shoji", w / 2); shojiPanel(t, w, sh, k); return t; }); // 2枚とも、テレビの後ろの壁の中へ引き込める
  const q = (WIN2.x1 - WIN2.x0) / 4, shojiZ = [0, 1, 2, 3].map(k => { const w = q + 0.3, t = slider("shojiz" + k, "障子（引いて開ける）", [WIN2.x0 + q * (k + 0.5), 0.3, Z0 - 0.18 - (k === 1 || k === 2 ? 0 : 0.33)], "x", k % 2 ? -q : q, "shoji", w / 2); shojiPanel(t, w, sh, k); return t; }); shojiZ[0].slide.travel = q; shojiZ[2].slide.travel = q;
  for (const [a, b] of [[WIN.x0, WIN.x1], [WIN2.x0, WIN2.x1]]) { const c = (a + b) / 2, w = b - a; bar(w + 1, 0.42, 1.1, [c, HEAD + 0.2, Z0 - 0.25]); bar(w + 1, 0.3, 1.1, [c, 0.12, Z0 - 0.25]); for (const z of [Z0 - 0.18, Z0 - 0.51]) put(new BoxGeometry(w, 0.012, 0.09), paint("#5b3c20", 0.8), [c, 0.276, z], { small: true, cast: false }); }
  portal("en", "cha", "x", Z0, WIN.x0, WIN.x1, "shoji", shoji); portal("en", "za", "x", Z0, WIN2.x0, WIN2.x1, "shoji", shojiZ);

  // ── ガラス戸（縁側。溝が別々なので、左へ寄せられる） ──
  const glassMat = new MeshPhysicalMaterial({ color: "#dfeee8", roughness: 0.03, transparent: true, opacity: 0.085, envMapIntensity: 1.4, depthWrite: false }), gw = K, frameM = wood("sash", "#8a6038", 0.45), brassK = paint("#b59a5c", 0.3, 0.8);
  const glass = Array.from({ length: 9 }, (_, k) => {
    const u = k % 4, travel = k === 8 ? -gw : u ? -gw * u : gw, w = gw + 0.2, h = 17.9, t = slider("glass" + k, "ガラス戸（引いて開ける）", [HX0 + gw * (k + 0.5), -0.35, GLASS - u * 0.32], "x", travel, "glass", w / 2), g = t.root;
    for (const s of [-1, 1]) plank(0.42, h, 0.26, frameM, [s * (w - 0.42) / 2, h / 2, 0], "y", { to: g }); for (const [y, p] of [[0.32, 0.64], [5.55, 0.36], [h - 0.2, 0.4]]) plank(w - 0.84, p, 0.24, frameM, [0, y, 0], "x", { to: g });
    const pane = put(new BoxGeometry(w - 0.84, h - 1, 0.04), glassMat, [0, h / 2 + 0.1, 0], { to: g, cast: false, receive: false }); pane.renderOrder = 5; put(new CylinderGeometry(0.09, 0.09, 0.06, 16), brassK, [(k % 2 ? 1 : -1) * (w / 2 - 0.21), 8.4, 0.14], { to: g, rot: [Math.PI / 2, 0, 0], small: true }); world.weld(g); return t;
  });
  for (let a = 0; a <= 9; a += 2) { const x = Math.min(gx(a), HX1); put(new BoxGeometry(a % 4 ? 0.4 : 0.8, 19, 0.8), beam, [a === 8 ? HX1 : x, 9, GLASS - 1.75], { to: woodT }); } put(new BoxGeometry(hw, 0.5, 1.9), beam, [hc, 17.75, GLASS - 0.5], { to: woodT }); put(new BoxGeometry(hw, 0.12, 1.5), beam, [hc, -0.38, GLASS - 0.5], { to: woodT }); block(HX0, HX1, -17.4, -15.2);
  portal("out", "en", "x", GLASS, HX0, HX1, "glass", glass);

  // ── ふすま ──
  const fuPaper = new MeshStandardMaterial({ map: T.paperTexture(true), roughness: 0.82 }), brass = paint("#8c6a34", 0.35, 0.85), W2 = 9.35;
  function fusuma(id, tip, at, axis, travel, w = W2) { const t = slider(id, tip, at, axis, travel, "fusuma", w / 2), g = new Group(); if (axis === "z") g.rotation.y = Math.PI / 2; t.root.add(g); const h = HEAD - 0.18;
    put(new BoxGeometry(w - 0.3, h - 0.3, 0.2), fuPaper, [0, h / 2, 0], { to: g }); for (const s of [-1, 1]) { put(new RoundedBoxGeometry(0.2, h, 0.27, 2, 0.05), lacquer, [s * (w - 0.2) / 2, h / 2, 0], { to: g }); put(new RoundedBoxGeometry(w, 0.2, 0.27, 2, 0.05), lacquer, [0, s < 0 ? 0.1 : h - 0.1, 0], { to: g }); }
    const side = (axis === "z" ? 1 : -1) * Math.sign(travel), px = side * (w / 2 - 0.75); for (const s of [1, -1]) { put(new CylinderGeometry(0.34, 0.34, 0.05, 28), brass, [px, 8.4, s * 0.11], { to: g, rot: [Math.PI / 2, 0, 0], small: true }); put(new CylinderGeometry(0.25, 0.25, 0.055, 28), paint("#2a1c0e", 0.5), [px, 8.4, s * 0.112], { to: g, rot: [Math.PI / 2, 0, 0], small: true }); } world.weld(g); return t; }
  // 2枚の引き違い。at：壁の位置、from：始まり、片方ずつ溝が違う
  const pair = (id, tip, axis, at, from, make = fusuma) => [0, 1].map(k => { const c = from + K * (k + 0.5) + (k ? -0.12 : 0.12), o = at + (k ? 0.17 : -0.17); return make(id + k, tip, axis === "x" ? [c, 0.3, o] : [o, 0.3, c], axis, k ? -K + 0.24 : K - 0.24); });
  // ── 板戸・すりガラスの戸 ──
  const frost = world.day(new MeshStandardMaterial({ color: "#cfdcd8", emissive: "#000", roughness: 0.5 })), frostIn = new MeshPhysicalMaterial({ color: "#dbe6e2", roughness: 0.6, transparent: true, opacity: 0.94 });
  function board(id, tip, at, axis, travel, w = W2, glazed = true) { const t = slider(id, tip, at, axis, travel, "board", w / 2), g = new Group(); if (axis === "z") g.rotation.y = Math.PI / 2; t.root.add(g); const h = HEAD - 0.3, y1 = glazed ? 7 : h; for (const s of [-1, 1]) plank(0.7, h, 0.3, frameM, [s * (w - 0.7) / 2, h / 2, 0], "y", { to: g }); for (const y of glazed ? [0.4, 7, h - 0.35] : [0.4, 5.6, 11.4, h - 0.35]) plank(w - 1.4, 0.7, 0.28, frameM, [0, y, 0], "x", { to: g }); plank(w - 1.4, y1 - 0.5, 0.12, floorW, [0, y1 / 2, 0], "y", { to: g }); if (glazed) { put(new BoxGeometry(w - 1.4, h - 7.6, 0.07), frostIn, [0, (h + 7) / 2, 0], { to: g }); for (const x of [-1, 1]) plank(0.14, h - 7.6, 0.16, frameM, [x * (w - 1.4) / 6, (h + 7) / 2, 0], "y", { to: g, small: true }); } for (const s of [-1, 1]) put(new RoundedBoxGeometry(0.34, 1.1, 0.04, 2, 0.02), brass, [s * (w / 2 - 0.36), 8.4, 0.155], { to: g, small: true }); world.weld(g); return t; }

  portal("cha", "za", "z", gx(4), gz(1), gz(3), "fusuma", pair("chaza", "座敷とのあいだのふすま", "z", gx(4), gz(1)));
  portal("cha", "dai", "x", nb, gx(0), gx(2), "board", pair("chadai", "台所の戸", "x", nb, gx(0), (id, tip, at, axis, tr) => board(id, tip, at, axis, tr)));
  portal("cha", "rou", "x", nb, gx(3), gx(4), "fusuma", [fusuma("charou", "廊下へ出るふすま", [gx(3.5), 0.3, nb - 0.72], "x", -K + 0.3, 9.5)]);
  portal("za", "rou", "x", nb, gx(5), gx(7), "fusuma", pair("zarou", "廊下へ出るふすま", "x", nb, gx(5)));
  portal("ne", "rou", "x", gz(5), gx(6), gx(8), "fusuma", pair("nerou", "寝間のふすま", "x", gz(5), gx(6)));
  portal("dai", "rou", "z", gx(3), gz(4), gz(5), "board", [board("dairou", "廊下への戸", [gx(3) - 0.72, 0.3, gz(4.5)], "z", K - 0.3, 9.5)]);
  portal("sen", "rou", "x", gz(5), gx(4), gx(5), "board", [board("senrou", "洗面所の戸", [gx(4.5), 0.3, gz(5) - 0.72], "x", -K + 0.3, 9.5)]);
  portal("sen", "fu", "x", gz(6), gx(3), gx(4), "glass", [board("furo", "風呂場の戸", [gx(3.5), 0.3, gz(6) - 0.72], "x", K - 0.3, 9.5)]);
  portal("ben", "rou", "x", gz(5), gx(5), gx(6), "door", [swing("benjo", "便所の戸", [gx(5) + 0.75, 0.1, gz(5) - 0.3], 7.6, 1, t => { const w = 7.6, h = HEAD - 0.15; plank(w, h, 0.36, floorW, [w / 2, h / 2, 0], "y", { to: t }); for (const y of [1, 9, h - 1]) plank(w - 0.2, 1.1, 0.42, frameM, [w / 2, y, 0], "x", { to: t }); put(new CylinderGeometry(0.24, 0.24, 0.9, 20), brassK, [w - 0.8, 8.6, 0], { to: t, rot: [Math.PI / 2, 0, 0] }); world.weld(t); })]);
  portal("gen", "rou", "z", gx(9), gz(4), gz(5), "open", []); portal("za", "toko", "z", gx(8), gz(0), gz(2), "open", []);
  portal("za", "oshiZ", "z", gx(8), gz(2), gz(4), "fusuma", pair("oshiz", "押し入れのふすま", "z", gx(8), gz(2))); portal("ne", "oshiN", "x", gz(9), gx(6), gx(8), "fusuma", pair("oshin", "押し入れのふすま", "x", gz(9), gx(6)));
  // 玄関の引き戸（格子とすりガラス）
  const entry = [0, 1].map(k => { const w = K + 0.2, h = 17.4, t = slider("genkan" + k, "玄関の戸", [gx(11) + 0.1 + k * 0.4, -2.3, gz(4) + K * (k + 0.5)], "z", k ? -K + 0.3 : K - 0.3, "glass", w / 2), g = new Group(); g.rotation.y = Math.PI / 2; t.root.add(g); for (const s of [-1, 1]) plank(0.6, h, 0.32, frameM, [s * (w - 0.6) / 2, h / 2, 0], "y", { to: g }); for (const y of [0.5, 3.6, h - 0.3]) plank(w - 1.2, 0.6, 0.3, frameM, [0, y, 0], "x", { to: g }); plank(w - 1.2, 3, 0.14, floorW, [0, 2, 0], "x", { to: g }); const H = h - 4.4, pane = put(new BoxGeometry(w - 1.2, H, 0.06), frost, [0, 3.9 + H / 2, 0], { to: g }); pane.userData.loose = true; for (let i = 1; i < 9; i++) plank(0.16, H, 0.2, frameM, [-w / 2 + 0.6 + (w - 1.2) * i / 9, 3.9 + H / 2, 0.02], "y", { to: g, small: true }); world.weld(g); return t; });
  bar(1.1, 0.5, 2 * K, [gx(11) + 0.25, 15.3, G.cz], "z"); bar(1.1, 0.25, 2 * K, [gx(11) + 0.25, -2.35, G.cz], "z"); block(gx(11) + 0.8, gx(11) + 4, gz(4), gz(6)); portal("out", "gen", "z", gx(11), gz(4), gz(6), "glass", entry);
  // 北と西の窓（すりガラス）。windows：音の出入り口にもなる
  const windows = []; function win(run, at, a, b, y0, y1, room, cols = 2) { const w = b - a, h = y1 - y0, c = (a + b) / 2, y = (y0 + y1) / 2, g = new Group(); g.position.set(run === "x" ? c : at, y, run === "x" ? at : c); if (run === "z") g.rotation.y = Math.PI / 2; base.add(g); put(new BoxGeometry(w, h, 0.06), frost, [0, 0, 0], { to: g }).userData.loose = true; for (const s of [-1, 1]) { plank(0.36, h, 0.7, frameM, [s * w / 2, 0, 0], "y", { to: g }); plank(w + 0.36, 0.36, 0.7, frameM, [0, s * h / 2, 0], "x", { to: g }); } for (let i = 1; i < cols; i++) plank(0.3, h, 0.3, frameM, [-w / 2 + w * i / cols, 0, 0], "y", { to: g }); plank(w, 0.14, 0.16, frameM, [0, h * 0.12, 0], "x", { to: g, small: true }); windows.push({ room, pos: g.position.clone() }); }
  win("x", gz(7) + 0.2, ...kitW, "dai", 4); win("x", gz(8) + 0.2, ...bathW, "fu"); win("x", gz(7) + 0.2, ...benW, "ben", 2); win("z", HX1 + 0.2, ...neW, "ne", 2);
  { // 寝間の窓の障子（はめ殺し）
    const w = neW[1] - neW[0], h = neW[3] - neW[2], g = new Group(); g.position.set(HX1 - 0.12, (neW[2] + neW[3]) / 2, (neW[0] + neW[1]) / 2); g.rotation.y = -Math.PI / 2; base.add(g); for (let i = 0; i <= 8; i++) put(new BoxGeometry(0.12, h, 0.16), lattice, [-w / 2 + w * i / 8, 0, 0], { to: g, small: true }); for (let i = 0; i <= 5; i++) put(new BoxGeometry(w, 0.12, 0.16), lattice, [0, -h / 2 + h * i / 5, 0], { to: g, small: true }); plank(w + 1, 0.4, 1.1, beam, [0, -h / 2 - 0.2, 0.2], "x", { to: g }); plank(w + 1, 0.4, 0.6, beam, [0, h / 2 + 0.2, 0.1], "x", { to: g }); }
  // 欄間（茶の間と座敷のあいだ）
  const ran = new Group(); ran.position.set(gx(4), 20.6, ROOM.cha.cz); ran.rotation.y = Math.PI / 2; base.add(ran); for (const s of [-0.56, 0.56]) { for (const y of [-1.3, 1.3]) plank(15, 0.24, 0.2, lattice, [0, y, s], "x", { to: ran }); for (let i = 0; i <= 40; i++) put(new BoxGeometry(0.1, 2.5, 0.12), lattice, [-7.4 + i * 0.37, 0, s], { to: ran, small: true }); }
  // 玄関の外：ひさし・敷石・ブロックべい・植え込み
  { const x = gx(11), z = G.cz, stone = paint("#9a968c", 0.95), blockM = tileMat(["#a7a49b", "#9d9a91", "#b0ada3"], "#837f77", 4); put(new BoxGeometry(12, 0.5, 26), beam, [x + 6, 17.6, z], { rot: [0, 0, -0.16] }); put(new BoxGeometry(60, 0.4, 90), paint("#8b7f66", 1), [x + 32, -4.7, z], { cast: false }); for (let i = 0; i < 5; i++) put(new RoundedBoxGeometry(4.6, 0.5, 6.4 - (i % 2) * 1.2, 2, 0.15), stone, [x + 6 + i * 5.4, -4.4, z + (i % 2 ? 0.8 : -0.6)]); for (const s of [-1, 1]) { put(flatUV(new BoxGeometry(1.2, 16, 26), 8), blockM, [x + 34, 3.4, z + s * 20]); for (let i = 0; i < 6; i++) { const m = put(new CylinderGeometry(0.1, 2.2, 5 + (i % 3), 9, 3), paint(i % 2 ? "#4c6a3a" : "#5a7a42", 1), [x + 8 + i * 3.6, -1.6, z + s * (9.5 + (i % 2))]); m.rotation.y = i; } } }

  for (const t of [wallT, woodT, ceilT, floorT, porchT, tileT]) world.weld(t); world.weld(base);

  // 窓を横に2つずつの面の光に分け、開き具合を割合に直す（茶の間2・座敷2）
  const PANES = [[WIN.x0, (WIN.x0 + WIN.x1) / 2], [(WIN.x0 + WIN.x1) / 2, WIN.x1], [WIN2.x0, (WIN2.x0 + WIN2.x1) / 2], [(WIN2.x0 + WIN2.x1) / 2, WIN2.x1]];
  const opening = () => PANES.map(([a, b], i) => { const list = i < 2 ? shoji : shojiZ; let free = 0; for (let k = 0; k < 16; k++) { const x = a + (b - a) * (k + 0.5) / 16; if (!list.some(s => Math.abs(x - s.root.position.x) < s.half)) free++; } return free / 16; });
  return {
    shoji, shojiZ, glass, entry, slides, portals, blocks, windows, PANES, opening, tiles, knock, mats: { white, sand, green, plaster, floorW, post, beam, frameM, lattice, frostIn }, onSlide(f) { onSlide = f; },
    get glassOpen() { return Math.max(...glass.map(g => g.value)); }, get shojiOpen() { return Math.max(...shoji.map(s => s.value)); },
    // 光の計算で決まった明るさを、障子紙とすりガラスの見た目に反映する
    setLook(light, air) { paperMat.emissive.setRGB(...air.diffuse.map(v => 0.40 / Math.PI * v * 1.5 * SHOW)); sun.sunPaper.value.setRGB(...air.light.map(v => 0.40 / Math.PI * v * air.onPaper * SHOW * 0.8)); sun.dir.value.set(...air.dir); frost.emissive.setRGB(...air.diffuse.map((v, i) => (v * 0.24 + air.light[i] * 0.004) * SHOW)); }
  };
}
