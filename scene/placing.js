// つかんで、好きな所に置く仕組み。棚・床・こたつ・引き出しの中・縁側・ほかの物の上など、上を向いた面ならどこにでも置ける。
import { Raycaster, Vector3, Quaternion, Euler, Matrix3 } from "../lib/three.js";
import { tween, ease } from "./motion.js";
import { roomAt } from "./plan.js";

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
export function makePlacing(world, audio, touch) {
  const items = new Map(), ray = new Raycaster(), n3 = new Matrix3(), scene = world.scene; ray.layers.enableAll(); let saved = {}; try { saved = JSON.parse(localStorage.getItem("props3d") || "{}"); } catch { saved = {}; }
  let hidden = {}; try { hidden = JSON.parse(localStorage.getItem("stowed3d") || "{}"); } catch { hidden = {}; } const keepHidden = () => { try { localStorage.setItem("stowed3d", JSON.stringify(hidden)); } catch { /* 保存できなくても続ける */ } };
  const store = () => { try { localStorage.setItem("props3d", JSON.stringify(saved)); } catch { /* 保存できなくても続ける */ } };
  // 置いた音は、物の重さと、置いた所の材質で変わる
  const clunk = i => { const p = i.root.getWorldPosition(new Vector3()), room = roomAt(p.x, p.z), [w, h, d] = i.size(i.pose), low = room && p.y - i.base(i.pose) < room.y + 0.4; audio.at(i.root).put(i.soft, low ? (room.id === "gen" && p.x > room.doma ? "earth" : room.floor) : "wood", Math.min(1, w * h * d / 14)); };
  const inside = (o, root) => { while (o) { if (o === root) return true; o = o.parent; } return false; };
  const itemOf = o => { while (o) { if (o.userData.item) return o.userData.item; o = o.parent; } return null; };
  const seen = o => { while (o) { if (!o.visible && !o.userData.ghostBox) return false; o = o.parent; } return true; };
  function cast(from, dir, far, skip) { ray.set(from, dir); ray.near = 0; ray.far = far; for (const h of ray.intersectObjects(world.solids, false)) { if (skip && inside(h.object, skip.root) || h.object.userData.pass || !seen(h.object)) continue; h.up = h.face ? h.face.normal.clone().applyMatrix3(n3.getNormalMatrix(h.object.matrixWorld)).normalize() : UP; return h; } return null; }
  // その場所に置いたときの高さ：真ん中と四すみから下を見て、いちばん高い面に載せる
  function rest(item, x, y, z, ry, pose) {
    const [w, , d] = item.size(pose), c = Math.cos(ry), s = Math.sin(ry); let best = null; for (const [i, j] of [[0, 0], [0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]]) { const a = i * w, b = j * d, h = cast(new Vector3(x + a * c + b * s, y + 1.6, z - a * s + b * c), DOWN, 40, item); if (h && (!best || h.point.y > best.point.y + 1e-3)) best = h; } return best;
  }
  // 引き出しなど、動く物の中に置いたら、いっしょに動くようにする
  const trayOf = o => { while (o) { const t = o.userData.thing; if (t?.tray) return t; o = o.parent; } return null; };
  const api = {
    items, cast, seen,
    add(item) { item.root.userData.item = item; items.set(item.id, item); return item; }, remove(id) { items.delete(id); },
    // 動かせる小物（props.js の move: true）を登録し、前に置いた場所へ戻す
    addProps() {
      scene.updateMatrixWorld(true); for (const t of world.things.values()) { if (!t.move) continue; const b = world.sizeOf(t), q = t.root.rotation.y, at = t.root.position.clone(); const w = b.max.x - b.min.x, d = b.max.z - b.min.z, k = Math.abs(Math.sin(q)) > 0.6; const item = api.add({ id: t.id, root: t.root, thing: t, kind: "prop", ry: q, pose: 0, soft: t.soft, size: () => [k ? d : w, b.max.y - at.y, k ? w : d], base: () => Math.max(0, at.y - b.min.y), start: { p: at.toArray(), r: q, parent: t.root.parent } }); const s = saved[t.id]; if (s) api.restore(item, s); }
    },
    restore(item, s) { const tray = s.on && world.things.get(s.on); (tray ? tray.root : scene).add(item.root); item.root.position.set(...s.p); item.ry = s.r; item.on = s.on || null; item.root.rotation.set(0, s.r, 0); },
    resetProps() { for (const i of items.values()) if (i.kind === "prop") { i.start.parent.add(i.root); i.root.position.set(...i.start.p); i.root.rotation.set(0, i.start.r, 0); i.ry = i.start.r; i.on = null; } saved = {}; store(); touch(); }, forget(id) { delete saved[id]; store(); const i = items.get(id); if (i) { i.start.parent.add(i.root); i.on = null; } },
    // ── 片付け ── 手で選んだ物はその選択を、選んでいない物は季節に合わせる
    season: "winter", auto: true, stowList: () => [...world.things.values()].filter(t => t.stow), isStowed: t => !t.root.visible,
    wants(t) { return Object.hasOwn(hidden, t.id) ? hidden[t.id] : api.auto && t.stow.season ? !t.stow.season.includes(api.season) : false; },
    show(t, on) { for (const x of [t, ...(t.stow.with || []).map(id => world.things.get(id))]) if (x) x.root.visible = on; },
    stow(id, away) { const t = world.things.get(id); if (!t?.stow) return false; hidden[id] = away; keepHidden(); if (away) t.stow.off?.(); const from = t.root.scale.clone(); audio.at(t).rustle(); if (away) tween(260, k => { t.root.scale.copy(from).multiplyScalar(1 - k * 0.9); touch(); }, ease.in).then(() => { api.show(t, false); t.root.scale.copy(from); api.settle(); touch(); }); else { api.show(t, true); tween(300, k => { t.root.scale.copy(from).multiplyScalar(0.1 + 0.9 * k); touch(); }, ease.back).then(() => { t.root.scale.copy(from); clunk({ root: t.root, soft: t.soft, pose: 0, size: () => [2, 2, 2], base: () => 0 }); }); } return true; },
    applyStow() { for (const t of api.stowList()) { const away = api.wants(t); if (away === t.root.visible) { if (away) t.stow.off?.(); api.show(t, !away); } } touch(); },
    bySeason() { for (const k of Object.keys(hidden)) if (world.things.get(k)?.stow?.season) delete hidden[k]; keepHidden(); api.applyStow(); }, allOut() { for (const t of api.stowList()) hidden[t.id] = false; keepHidden(); api.applyStow(); },
    // 指した先（ray）から、置ける場所を探す
    find(pointer, item) {
      let hit = null; pointer.near = 0; pointer.far = 90; for (const h of pointer.intersectObjects(world.solids, false)) { if (inside(h.object, item.root) || h.object.userData.pass || !seen(h.object)) continue; h.up = h.face ? h.face.normal.clone().applyMatrix3(n3.getNormalMatrix(h.object.matrixWorld)).normalize() : UP; hit = h; break; } if (!hit) return null;
      let p = hit.point.clone(); const size = item.size(item.pose); if (hit.up.y < 0.75) { const out = Math.max(size[0], size[2]) * 0.5 + 0.08; p.addScaledVector(new Vector3(hit.up.x, 0, hit.up.z).normalize(), out); if (hit.up.y < -0.5) return { hit, spot: null }; }
      const r = rest(item, p.x, p.y, p.z, item.ry, item.pose); if (!r || r.up.y < 0.75) return { hit, spot: null }; if (r.point.y > p.y + 3.2) return { hit, spot: null };
      return { hit, spot: { p: new Vector3(p.x, r.point.y + item.base(item.pose), p.z), ry: item.ry, tray: trayOf(r.object) } };
    },
    turn: item => new Quaternion().setFromEuler(item.kind === "tape" && item.pose === 1 ? new Euler(0, item.ry, -Math.PI / 2, "YXZ") : new Euler(0, item.ry, 0)),
    async drop(item, spot) {
      const from = item.root.position.clone(), q = item.root.quaternion.clone(), to = api.turn(item); await tween(150 + Math.min(160, from.distanceTo(spot.p) * 40), t => { item.root.position.lerpVectors(from, spot.p, t); item.root.quaternion.slerpQuaternions(q, to, t); touch(); }, ease.in); clunk(item);
      if (spot.tray) spot.tray.root.attach(item.root); item.on = spot.tray?.id || null; const s = { p: item.root.position.toArray().map(v => +v.toFixed(3)), r: +item.root.rotation.y.toFixed(3), on: item.on, pose: item.pose }; if (item.kind === "prop") { s.r = +new Euler().setFromQuaternion(item.root.quaternion, "YXZ").y.toFixed(3); saved[item.id] = s; store(); } item.save?.(s); world.sort(); api.settle(); touch(); return s;
    },
    lift(item) { scene.attach(item.root); item.on = null; },
    // 支えがなくなった物は、下の面まで落ちる
    settle(depth = 0) {
      scene.updateMatrixWorld(true); let fell = false; for (const i of [...items.values()].sort((a, b) => a.root.position.y - b.root.position.y)) { if (i.on || i.busy || !i.loose?.() && i.kind === "tape" || !i.root.visible) continue; if (i.kind === "prop" && !saved[i.id]) continue; const p = i.root.position, r = rest(i, p.x, p.y - i.base(i.pose) - 1.2, p.z, i.ry, i.pose); if (!r) continue; const y = r.point.y + i.base(i.pose); if (p.y - y > 0.06) { fell = true; const a = p.y, s = { p: [p.x, y, p.z].map(v => +v.toFixed(3)), r: i.ry, on: null, pose: i.pose }; if (i.kind === "prop") { saved[i.id] = s; store(); } i.save?.(s); tween(1000 * Math.sqrt(2 * (a - y) / 98), t => { i.root.position.y = a + (y - a) * t * t; touch(); }, ease.line).then(() => { clunk(i); if (depth < 4) api.settle(depth + 1); }); break; } } return fell;
    }
  };
  return api;
}
