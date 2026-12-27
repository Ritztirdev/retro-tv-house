// 家の設計図。間取り・部屋・戸のつながりを、ここ1か所で決める。立体（house.js）・光（light.js）・音（audio.js）・歩く判定（walk.js）は、すべてこれを使う。
// 1 = 10cm。中京間のます目（半間 = 91cm）にそろえた。a は東から西、b は南から北へ数える。窓と縁側は南向き。
export const K = 9.1, OX = -13.6, OZ = -4.4, TOP = 23, HEAD = 17.6, GLASS = -14.2;
export const gx = a => OX + a * K, gz = b => OZ + b * K;

// a・b：ます目の範囲。floor：床の種類（足音と高さ）。y：床の高さ。rt：音の響きの長さ（秒）。lamp：照明の位置（高さ）
export const ROOMS = [
  { id: "en", name: "縁側", a: [0, 9], b: [-1, 0], floor: "deck", y: -0.38, rt: 0.25 },
  { id: "cha", name: "茶の間", a: [0, 4], b: [0, 4], floor: "tatami", y: 0, rt: 0.28, lamp: 16.3, power: 390, win: 1 },
  { id: "za", name: "座敷", a: [4, 8], b: [0, 4], floor: "tatami", y: 0, rt: 0.36, lamp: 16.3, power: 360, win: 1.6 },
  { id: "toko", name: "床の間", a: [8, 9], b: [0, 2], floor: "board", y: 1.4, rt: 0.3, of: "za" },
  { id: "oshiZ", name: "押し入れ", a: [8, 9], b: [2, 4], floor: "board", y: 0.25, rt: 0.12, of: "za" },
  { id: "dai", name: "台所", a: [0, 3], b: [4, 7], floor: "board", y: 0, rt: 0.5, lamp: 20.2, power: 330, win: 0.45 },
  { id: "rou", name: "廊下", a: [3, 9], b: [4, 5], floor: "board", y: 0, rt: 0.55, lamp: 20.4, power: 270, win: 0.1 },
  { id: "gen", name: "玄関", a: [9, 11], b: [4, 6], floor: "board", y: 0, rt: 0.6, lamp: 20.2, power: 200, win: 0.9 },
  { id: "sen", name: "洗面所", a: [3, 5], b: [5, 6], floor: "board", y: 0, rt: 0.5, lamp: 20.2, power: 150, win: 0.08 },
  { id: "fu", name: "風呂場", a: [3, 5], b: [6, 8], floor: "tile", y: -0.6, rt: 1.5, lamp: 19.4, power: 190, win: 0.4 },
  { id: "ben", name: "便所", a: [5, 6], b: [5, 7], floor: "tile", y: 0, rt: 0.6, lamp: 20.2, power: 90, win: 0.25 },
  { id: "ne", name: "寝間", a: [6, 9], b: [5, 9], floor: "tatami", y: 0, rt: 0.3, lamp: 16.6, power: 320, win: 0.6 },
  { id: "oshiN", name: "押し入れ", a: [6, 8], b: [9, 10], floor: "board", y: 0.25, rt: 0.12, of: "ne" }
];
for (const r of ROOMS) { r.x0 = gx(r.a[0]); r.x1 = gx(r.a[1]); r.z0 = gz(r.b[0]); r.z1 = gz(r.b[1]); r.cx = (r.x0 + r.x1) / 2; r.cz = (r.z0 + r.z1) / 2; }
export const ROOM = Object.fromEntries(ROOMS.map(r => [r.id, r]));
export const LAMPS = ROOMS.filter(r => r.lamp); // 照明のある部屋
export const GRID = { a0: 0, b0: -1, nx: 11, ny: 3, nz: 11 }; // 反射光を受け止める点の並び（ます目ごとに1つ、高さ3段）
export const roomAt = (x, z) => ROOMS.find(r => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) || null;
export const cellRoom = (i, k) => ROOMS.findIndex(r => i >= r.a[0] && i < r.a[1] && k + GRID.b0 >= r.b[0] && k + GRID.b0 < r.b[1]);

// 茶の間の寸法（テレビや小物の置き場所の基準）
const C = ROOM.cha;
export const PLAN = { X0: C.x0, X1: C.x1, Z0: C.z0, Z1: C.z1, TOP, HEAD, GLASS, WIN: { x0: 5.1, x1: 22.3, y0: 0.2, y1: HEAD }, WIN2: { x0: 23.9, x1: 58.3, y0: 0.2, y1: HEAD }, lamp: [C.cx, C.lamp, C.cz], cord: 10.9, screen: [0, 6.2, 0.6], porch: { z0: -15.9, z1: -4.9 }, HX0: gx(0), HX1: gx(9) };
