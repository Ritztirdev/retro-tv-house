// ビデオテープ（立体）。棚の好きな段に差したり、部屋のどこにでも置いたり、デッキに入れたりする。
// 基準の向きは「寝かせて背をこちらに向けた姿」。棚では時計回りに90度回して立てる。
import { Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, PlaneGeometry, BoxGeometry, CircleGeometry, Vector3, Euler, Quaternion, RoundedBoxGeometry } from "../lib/three.js";
import { canvasOf, textureOf, plasticBump } from "./textures.js";
import { tween, ease } from "./motion.js";
import { ensureLabelImage, lookOf } from "../logic/label-art.js";
import { SHELF as B } from "./props.js";

export const TAPE = { w: 2.82, h: 0.365, d: 1.56 };
const STEP = 0.396, STAND = new Quaternion().setFromEuler(new Euler(0, 0, -Math.PI / 2)), COUNT = B.rows * B.per;
let shared = null;
function parts() {
  if (shared) return shared; const bump = plasticBump(), black = new MeshStandardMaterial({ color: "#1b1a1c", roughness: 0.5, bumpMap: bump, bumpScale: 0.35 });
  const topCanvas = canvasOf(1440, 800, g => {
    g.fillStyle = "#1c1b1d"; g.fillRect(0, 0, 1440, 800); g.strokeStyle = "#0a0a0b"; g.lineWidth = 6; g.strokeRect(14, 14, 1412, 772); g.fillStyle = "#121113"; g.fillRect(0, 676, 1440, 124); g.fillStyle = "#29272a"; g.fillRect(0, 670, 1440, 6); // 手前のふた
    for (const x of [96, 1040]) { g.fillStyle = "#070707"; g.beginPath(); g.roundRect(x, 190, 304, 330, 22); g.fill(); g.strokeStyle = "#333135"; g.lineWidth = 5; g.stroke(); }
    g.fillStyle = "#ece6d5"; g.beginPath(); g.roundRect(440, 170, 560, 380, 14); g.fill(); for (const [y, h, c] of [[206, 30, "#b4532f"], [242, 18, "#d79a3b"], [266, 12, "#3e6f70"]]) { g.fillStyle = c; g.fillRect(440, y, 560, h); } g.fillStyle = "#33261a"; g.font = "600 56px Georgia, serif"; g.textAlign = "center"; g.fillText("VIDEO CASSETTE", 720, 350); g.font = "600 40px Georgia, serif"; g.fillText("T-120　標準 120分", 720, 408); g.fillStyle = "rgba(60,40,20,.4)"; for (const y of [450, 490, 530]) g.fillRect(480, y, 480, 3);
    for (const [x, y] of [[40, 40], [1400, 40], [40, 620], [1400, 620], [720, 620]]) { g.fillStyle = "#0b0b0c"; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); g.strokeStyle = "#3a383c"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7); g.stroke(); } for (let i = 0; i < 14; i++) { g.fillStyle = "#2c2a2e"; g.fillRect(560 + i * 24, 590, 10, 46); }
  });
  const hub = new MeshStandardMaterial({ roughness: 0.5, transparent: true, map: textureOf(canvasOf(128, 128, g => { g.fillStyle = "#e6e1d6"; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.fillStyle = "#151416"; g.beginPath(); g.arc(64, 64, 34, 0, 7); g.fill(); g.fillStyle = "#e6e1d6"; for (let i = 0; i < 6; i++) { g.save(); g.translate(64, 64); g.rotate(i * Math.PI / 3); g.fillRect(-5, 20, 10, 18); g.restore(); } })) });
  return shared = { body: new RoundedBoxGeometry(TAPE.w, TAPE.h, TAPE.d, 2, 0.03), label: new PlaneGeometry(TAPE.w * 0.915, TAPE.h * 0.8), pick: new BoxGeometry(TAPE.w, TAPE.h, TAPE.d), top: new PlaneGeometry(TAPE.w * 0.985, TAPE.d * 0.98), disc: new CircleGeometry(1, 36), notch: new BoxGeometry(0.05, TAPE.h * 0.5, 0.5), black, dark: new MeshStandardMaterial({ color: "#0b0a0b", roughness: 0.8 }), topM: new MeshStandardMaterial({ roughness: 0.45, map: textureOf(topCanvas), bumpMap: textureOf(topCanvas, { color: false }), bumpScale: 0.4 }), wound: new MeshStandardMaterial({ color: "#2a1a12", roughness: 0.22 }), hub, none: new MeshBasicMaterial({ visible: false }) };
}
export function makeTapes(world, room, placing, audio, touch, hooks) {
  const items = new Map(), scene = world.scene; let hovered = null, selected = null, plus = null, free = -1;
  const slotAt = i => new Vector3(B.x - B.w / 2 + 0.38 + (i % B.per) * STEP, room.floors[Math.floor(i / B.per)] + TAPE.w / 2, B.z + 0.22);
  function paintLabel(item) {
    const tape = item.tape, key = tape.id + ":" + (tape.rev || 0) + ":" + tape.label; if (item.labelKey === key) return; item.labelKey = key;
    ensureLabelImage(tape).then(url => { const image = new Image(); image.onload = () => { if (item.labelKey !== key) return; const vertical = lookOf(tape).orientation === "v", canvas = canvasOf(1200, 134, g => { g.fillStyle = "#efe6d2"; g.fillRect(0, 0, 1200, 134); if (vertical) { g.translate(0, 134); g.rotate(-Math.PI / 2); g.drawImage(image, 0, 0, 134, 1200); } else g.drawImage(image, 0, 0, 1200, 134); }); item.label.material.map?.dispose(); item.label.material.map = textureOf(canvas); item.label.material.needsUpdate = true; }; image.src = url; });
  }
  function build(tape) {
    const S = parts(), root = new Group(), mesh = (g, m, x, y, z, o = {}) => { const q = new Mesh(g, m); q.position.set(x, y, z); if (o.flat) q.rotation.x = -Math.PI / 2; if (o.small) q.layers.set(1); q.castShadow = Boolean(o.cast); q.receiveShadow = true; root.add(q); return q; };
    mesh(S.body, S.black, 0, 0, 0, { cast: true }); const label = mesh(S.label, new MeshStandardMaterial({ color: "#fff", roughness: 0.8 }), 0, 0, TAPE.d / 2 + 0.003); const detail = [mesh(S.top, S.topM, 0, TAPE.h / 2 + 0.002, 0, { flat: true, small: true }), mesh(S.disc, S.wound, -0.93, TAPE.h / 2 + 0.004, -0.08, { flat: true, small: true }), mesh(S.disc, S.wound, 0.93, TAPE.h / 2 + 0.004, -0.08, { flat: true, small: true }), mesh(S.disc, S.hub, -0.93, TAPE.h / 2 + 0.006, -0.08, { flat: true, small: true }), mesh(S.disc, S.hub, 0.93, TAPE.h / 2 + 0.006, -0.08, { flat: true, small: true })]; for (const i of [3, 4]) detail[i].scale.setScalar(0.115); mesh(S.notch, S.dark, -TAPE.w / 2, 0, -0.3, { small: true }); mesh(S.notch, S.dark, TAPE.w / 2, 0, -0.3, { small: true });
    const pick = mesh(S.pick, S.none, 0, 0, 0); pick.userData.pick3 = true; pick.userData.pick = { id: "tape", tape: tape.id }; scene.add(root);
    const item = placing.add({ id: tape.id, tape, root, label, pick, detail, kind: "tape", out: 0, busy: false, labelKey: "", pose: 0, ry: 0, size: pose => pose === 1 ? [TAPE.h, TAPE.w, TAPE.d] : [TAPE.w, TAPE.h, TAPE.d], base: pose => pose === 1 ? TAPE.w / 2 : TAPE.h / 2, loose: () => Boolean(item.tape.spot), save: spot => { item.tape = { ...item.tape, spot, slot: null }; hooks.spot(item.id, { spot, slot: null }); } }); world.solids.push(pick); return item;
  }
  function look(item) { const t = item.tape, k = t.seconds > 0 && !t.live ? Math.min(1, (t.position || 0) / t.seconds) : 0, r = v => 0.13 + 0.30 * Math.sqrt(v * 0.86 + 0.02); item.detail[1].scale.setScalar(t.blank ? r(1) : r(1 - k)); item.detail[2].scale.setScalar(t.blank ? r(0) : r(k)); }
  const pose = item => { const t = item.tape; if (t.spot) { if (item.at === t.spot) return; item.at = t.spot; item.pose = t.spot.pose || 0; placing.restore(item, t.spot); item.root.quaternion.copy(placing.turn({ ...item, ry: t.spot.r })); item.ry = t.spot.r; item.out = 0; } else { item.at = null; if (item.root.parent !== scene) scene.add(item.root); item.root.position.copy(slotAt(t.slot)).z += item.out; item.root.quaternion.copy(STAND); item.pose = 0; } for (const d of item.detail) d.visible = Boolean(t.spot) || item.out > 0.3; };

  const api = {
    // 棚の並びをテープの一覧に合わせる。置き場所が決まっていないテープは、棚の空いている所へ
    sync(tapes, inDeck, max) {
      const alive = new Set(tapes.map(t => t.id)); for (const [id, item] of items) if (!alive.has(id)) { item.root.parent?.remove(item.root); item.label.material.map?.dispose(); world.solids.splice(world.solids.indexOf(item.pick), 1); placing.remove(id); items.delete(id); }
      const used = new Set(tapes.filter(t => !t.spot && Number.isInteger(t.slot) && t.slot < COUNT).map(t => t.slot)), next = () => { for (let i = 0; i < COUNT; i++) if (!used.has(i)) { used.add(i); return i; } return -1; }, taken = new Set();
      for (const tape of tapes) { if (!tape.spot && (!Number.isInteger(tape.slot) || tape.slot >= COUNT || taken.has(tape.slot))) { const s = next(); tape.slot = s < 0 ? COUNT - 1 : s; hooks.spot(tape.id, { slot: tape.slot }); } if (!tape.spot) taken.add(tape.slot); let item = items.get(tape.id); if (!item) { item = build(tape); items.set(tape.id, item); item.out = tape.made > Date.now() - 1500 ? 2.2 : 0; } item.tape = tape; look(item); paintLabel(item); if (!item.busy) { item.root.visible = tape.id !== inDeck; pose(item); } }
      if (!plus) { plus = new Mesh(new PlaneGeometry(TAPE.h, TAPE.w * 0.98), new MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.6, map: textureOf(canvasOf(64, 480, g => { g.setLineDash([12, 9]); g.lineWidth = 4; g.strokeStyle = "rgba(255,244,214,.85)"; g.strokeRect(5, 5, 54, 470); g.setLineDash([]); g.lineWidth = 6; g.beginPath(); g.moveTo(32, 222); g.lineTo(32, 258); g.moveTo(14, 240); g.lineTo(50, 240); g.stroke(); })) })); plus.layers.set(1); plus.userData.pick3 = true; plus.userData.pass = true; plus.userData.pick = { id: "blank", tip: "空のテープを出す" }; scene.add(plus); world.solids.push(plus); }
      free = -1; for (let i = 0; i < COUNT; i++) if (!taken.has(i)) { free = i; break; } plus.visible = tapes.length < max && free >= 0; if (plus.visible) { plus.position.copy(slotAt(free)); plus.position.z += 0.6; } touch();
    },
    // 指した所が棚の中なら、いちばん近い空きの番号
    slotNear(p, id) { if (Math.abs(p.x - B.x) > B.w / 2 + 0.1 || p.y > B.h - 0.05 || p.z > B.z + B.d / 2 + 0.5) return -1; const used = new Set([...items.values()].filter(i => i.id !== id && !i.tape.spot).map(i => i.tape.slot)); let best = -1, far = 1e9; for (let i = 0; i < COUNT; i++) { if (used.has(i)) continue; const s = slotAt(i), d = Math.hypot(s.x - p.x, (s.y - p.y) * 0.5); if (d < far) { far = d; best = i; } } return best; },
    slotAt, hover(id) { hovered = id; }, select(id) { selected = id; }, get: id => items.get(id),
    get plus() { return plus; }, glow(v) { if (plus) plus.material.color.setScalar(Math.min(1, v)); },
    tick(dt) { let moving = false; for (const item of items.values()) { if (item.busy) { moving = true; continue; } if (item.tape.spot) continue; const want = item.id === selected ? 0.85 : item.id === hovered ? 0.42 : 0; if (Math.abs(item.out - want) > 0.002) { item.out += (want - item.out) * (1 - Math.exp(-dt * 12)); moving = true; pose(item); } } if (moving) touch(); },
    toShelf(id, slot) { const item = items.get(id); item.tape = { ...item.tape, spot: null, slot }; hooks.spot(id, { spot: null, slot }); return api.home(id, 340); },
    async home(id, ms = 520) {
      const item = items.get(id); if (!item) return; item.busy = true; item.root.visible = true; placing.lift(item); const t = item.tape, from = item.root.position.clone(), q = item.root.quaternion.clone(), shelf = !t.spot, end = new Vector3(), turn = new Quaternion(); if (shelf) { end.copy(slotAt(t.slot)); turn.copy(STAND); } else { const p = t.spot.on && world.things.get(t.spot.on); end.set(...t.spot.p); if (p) p.root.localToWorld(end); turn.copy(placing.turn({ kind: "tape", pose: t.spot.pose, ry: t.spot.r })); }
      await tween(ms, k => { item.root.position.lerpVectors(from, end, k); if (shelf) item.root.position.z += (1 - k) * 1.4 * Math.min(1, from.distanceTo(end) / 3) + Math.sin(k * Math.PI) * Math.min(1.2, from.distanceTo(end) * 0.2); else item.root.position.y += Math.sin(k * Math.PI) * 1.2; item.root.quaternion.slerpQuaternions(q, turn, Math.min(1, k * 1.3)); }, ease.both); item.out = 0; item.at = null; item.busy = false; pose(item); audio.at(item.root).put(); touch();
    },
    async insert(id, slot, tv) {
      const item = items.get(id); item.busy = true; placing.lift(item); const from = item.root.position.clone(), q = item.root.quaternion.clone(), flat = new Quaternion(), front = slot.clone(); front.z += TAPE.d / 2 + 0.12; for (const d of item.detail) d.visible = true;
      tv.openFlap(1, 200); await tween(Math.min(900, 240 + from.distanceTo(front) * 45), t => { item.root.position.lerpVectors(from, front, t); item.root.position.z += Math.sin(t * Math.PI) * Math.min(1.4, from.distanceTo(front) * 0.14); item.root.position.y += Math.sin(t * Math.PI) * Math.min(3, Math.max(0, from.distanceTo(front) - 4) * 0.25); item.root.quaternion.slerpQuaternions(q, flat, Math.min(1, t * 1.2)); }, ease.both);
      return { async go() { await tween(520, t => { item.root.position.z = front.z - t * (TAPE.d + 0.24); }, ease.both); tv.openFlap(0, 180); item.root.visible = false; item.busy = false; item.out = 0; item.at = null; if (item.tape.spot) { item.tape = { ...item.tape, spot: null, slot: null }; hooks.spot(id, { spot: null, slot: null }); } placing.settle(); touch(); }, async refuse() { for (const d of [0.2, 0.12]) await tween(210, t => { item.root.position.z = front.z - Math.sin(t * Math.PI) * d; }, ease.line); tv.openFlap(0, 180); await api.home(id); } };
    },
    async eject(id, slot, tv) {
      const item = items.get(id); if (!item) { tv.openFlap(1, 180).then(() => tv.openFlap(0, 300)); return; } item.busy = true; scene.add(item.root); item.root.visible = true; for (const d of item.detail) d.visible = true; item.root.quaternion.identity(); item.root.position.copy(slot); const back = slot.z - TAPE.d / 2 - 0.2, out = slot.z + TAPE.d * 0.32; item.root.position.z = back;
      tv.openFlap(1, 200); await tween(620, t => { item.root.position.z = back + (out - back) * t; }, ease.out, 160); const from = item.root.position.clone(); await tween(430, t => { item.root.position.set(from.x - t * 0.6, from.y + t * 0.5, from.z + t * 1.7); }, ease.both, 180); tv.openFlap(0, 220); if (!item.tape.spot && !Number.isInteger(item.tape.slot)) { item.tape = { ...item.tape, slot: Math.max(0, free) }; hooks.spot(id, { slot: item.tape.slot }); } await api.home(id, 800);
    }
  };
  return api;
}
