// 部屋を組み立てる道具。物（thing）ごとにまとめ、動かない所は材質ごとに1つの形へつないで軽くする。
import { Group, Mesh, MeshStandardMaterial, Box3, Vector3, Float32BufferAttribute, BoxGeometry, RoundedBoxGeometry, mergeGeometries, Color } from "../lib/three.js";
import { woodTexture, dice } from "./textures.js";

const r = dice(404);
// 木目を、部材の長い向きに、どの部材でも同じ細かさでそろえる。axis：木目の向き
export function grainUV(geometry, axis = "x", scale = 13) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position, uv = new Float32Array(p.count * 2), a = "xyz".indexOf(axis), ox = r() * 7, oy = r() * 7, A = new Vector3(), B = new Vector3(), C = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1); C.fromBufferAttribute(p, i + 2); const n = B.clone().sub(A).cross(C.clone().sub(A)).toArray().map(Math.abs), k = n.indexOf(Math.max(...n)), rest = [0, 1, 2].filter(q => q !== k), u = k === a ? rest[0] : a, v = rest.find(q => q !== u);
    [A, B, C].forEach((P, j) => { uv[(i + j) * 2] = P.getComponent(u) / scale + ox; uv[(i + j) * 2 + 1] = P.getComponent(v) / (scale * 0.66) + oy; });
  }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2)); return g;
}
// 面の大きさどおりに模様を貼る（壁・布）
export function flatUV(geometry, scale, offset = [0, 0, 0]) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + offset[0], y = p.getY(i) + offset[1], z = p.getZ(i) + offset[2], ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); const [u, v] = ay > ax && ay > az ? [x, z] : ax > az ? [z, y] : [x, y]; uv[i * 2] = u / scale; uv[i * 2 + 1] = v / scale; }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2)); return g;
}
const plain = g => { let q = g.index ? g.toNonIndexed() : g; if (q === g) q = g.clone(); for (const k of Object.keys(q.attributes)) if (!["position", "normal", "uv"].includes(k)) q.deleteAttribute(k); if (!q.attributes.uv) q.setAttribute("uv", new Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); q.morphAttributes = {}; return q; };

import { roomAt } from "./plan.js";
export function makeWorld(scene) {
  const base = new Group(), things = new Map(), solids = [], glows = [], dayGlows = [], materials = new Map(); base.name = "base"; scene.add(base);
  const wood = (name, color, rough = 0.55, extra = {}) => { if (!materials.has(name)) { const map = woodTexture([1, 1]); materials.set(name, new MeshStandardMaterial({ color, map, bumpMap: map, bumpScale: 0.35, roughness: rough, ...extra })); } return materials.get(name); };
  const paint = (color, rough = 0.6, metal = 0, extra = {}) => { const key = [color, rough, metal, JSON.stringify(extra)].join(); if (!materials.has(key)) materials.set(key, new MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })); return materials.get(key); };
  const rooms = new Map();
  const W = {
    scene, base, things, solids, glows, dayGlows, wood, paint,
    // 物を1つ作る。tip：指したときの説明、click：押したときの動き、move：動かせる物（w,d,h＝大きさ）、drag：戸や引き出しのように決まった向きに動く物
    thing(id, options = {}, at = [0, 0, 0], ry = 0, parent = scene) { const g = new Group(); g.name = id; g.position.set(...at); g.rotation.y = ry; parent.add(g); const t = { id, root: g, ...options }; g.userData.thing = t; things.set(id, t); return t; },
    // 形を足す。to：入れ先、small：細かい部品（反射光の計算では無視）、cast：影を落とすか
    put(geometry, material, at = [0, 0, 0], { to = base, rot = null, cast = true, receive = true, small = false, pick = true, thing = null, scale = null } = {}) {
      const m = new Mesh(geometry, material); m.position.set(...at); if (rot) m.rotation.set(...rot); if (scale) m.scale.set(...scale); m.castShadow = cast; m.receiveShadow = receive; if (small) m.layers.set(1); if (thing) m.userData.thing = thing; m.userData.pick3 = pick; (to.root || to).add(m); return m;
    },
    // 角をわずかに丸めた木の部材
    plank(w, h, d, material, at, axis = "x", options = {}) { const s = Math.min(w, h, d), g = options.sharp || s < 0.09 ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, options.round ? 3 : 1, options.round || Math.min(0.045, s * 0.2)); return W.put(grainUV(g, axis), material, at, options); },
    glow(material) { glows.push(material); return material; },
    // すりガラスのように、外の明るさで光る材質。昼の反射光の計算では、窓明かりの光源になる
    day(material) { dayGlows.push(material); return material; },
    // 材質のシェーダーに手を加える（家じゅうの照明の計算は残したまま）
    extend(material, change, key) { const shared = MeshStandardMaterial.prototype.onBeforeCompile; material.onBeforeCompile = s => { shared.call(material, s); change(s); }; material.customProgramCacheKey = () => key; },
    // 部屋ごとの物の一覧。見えない部屋の物を描かないために使う
    sort() { rooms.clear(); const p = new Vector3(); for (const t of things.values()) { if (t.root.parent !== scene || ["wall", "beam", "ceiling", "floor", "porch", "tiles", "toko"].includes(t.id)) continue; t.root.getWorldPosition(p); const id = t.room || (t.slide || t.hinge ? null : roomAt(p.x, p.z)?.id); if (!id) continue; if (!rooms.has(id)) rooms.set(id, []); rooms.get(id).push(t.root); } },
    only(ids, work) { const off = []; for (const [id, list] of rooms) if (!ids.has(id)) for (const g of list) if (g.visible && !g.userData.item?.busy) { g.visible = false; off.push(g); } try { return work(); } finally { for (const g of off) g.visible = true; } },
    // まとめる：同じ材質の形を1つにつなぐ。押す判定には元の形を使う
    weld(root, skip = null) {
      root = root.root || root; root.updateWorldMatrix(true, true); const inverse = root.matrixWorld.clone().invert(), sets = new Map(), old = [];
      root.traverse(o => { if (o.isMesh && !o.userData.ghost && !o.userData.welded && !o.isInstancedMesh && !Array.isArray(o.material) && !o.userData.loose && !(skip && skip(o))) { let q = o.parent, own = true; while (q && q !== root) { if (q.userData.thing || q.userData.loose) own = false; q = q.parent; } if (!own) return; const key = [o.material.uuid, o.castShadow, o.receiveShadow, o.layers.mask, o.renderOrder].join(); if (!sets.has(key)) sets.set(key, []); sets.get(key).push(o); old.push(o); } });
      for (const list of sets.values()) { if (list.length < 2) continue; const parts = list.map(o => plain(o.geometry).applyMatrix4(inverse.clone().multiply(o.matrixWorld))), merged = mergeGeometries(parts); if (!merged) continue; const m = new Mesh(merged, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.layers.mask = list[0].layers.mask; m.renderOrder = list[0].renderOrder; m.userData.welded = true; root.add(m); for (const o of list) { o.userData.ghost = true; } }
      if (!old.some(o => o.userData.ghost)) return; // 元の形は、押す判定のためだけに、描かない入れ物へ移す
      let box = root.children.find(c => c.userData.ghostBox); if (!box) { box = new Group(); box.visible = false; box.userData.ghostBox = true; root.add(box); box.updateWorldMatrix(true, false); }
      for (const o of old) if (o.userData.ghost && o.parent !== box) { const t = W.owner(o); box.attach(o); o.updateMatrix(); o.matrixAutoUpdate = false; o.castShadow = false; if (t && t !== W.owner(box)) o.userData.thing = t; }
    },
    // 指した先を調べる形の一覧（見えない元の形も含む）
    collect() { solids.length = 0; scene.traverse(o => { if (o.isMesh && !o.userData.welded && o.userData.pick3) solids.push(o); }); return solids; },
    owner(o) { while (o) { if (o.userData.thing) return o.userData.thing; o = o.parent; } return null; },
    sizeOf(t) { const b = new Box3(); t.root.updateWorldMatrix(true, true); t.root.traverse(o => { if (o.isMesh && !o.userData.welded && o.userData.pick3) b.expandByObject(o); }); return b; }
  };
  return W;
}
export const tint = (c, k) => new Color(c).multiplyScalar(k);
