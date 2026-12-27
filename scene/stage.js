// 舞台：描画、カメラ、YouTube を置く奥の層と、2通りの操作。
//  ・歩く（walking）：画面の中央の点で狙う。マウスで見回し、WASD で歩く　・矢印：マウスの矢印や指で、押す・引く・つかむ
import { Scene, Group, PerspectiveCamera, WebGLRenderer, Raycaster, Vector2, Vector3, Plane, Color, CubeCamera, WebGLCubeRenderTarget, WebGLRenderTarget, HalfFloatType, NoToneMapping, PCFShadowMap, LinearMipmapLinearFilter, CSS3DRenderer, CSS3DObject, MathUtils, REVISION } from "../lib/three.js";
import { makeWorld } from "./world.js";
import { makeHouse } from "./house.js";
import { PLAN, ROOMS, ROOM, roomAt } from "./plan.js";
import { makeRooms } from "./rooms.js";
import { makeWalker, EYE } from "./walk.js";
import { makeMirrors } from "./mirror.js";
import { makeLight } from "./light.js";
import { makeProps, SHELF, STAND } from "./props.js";
import { makeOutside, PLACES } from "./outside.js";
import { makePost } from "./post.js";
import { makePlacing } from "./placing.js";
import { makeTv, TV_SIZE, SLOT_Z } from "./tvset.js";
import { makeTapes } from "./tapes3d.js";
import { audio } from "./audio.js";
import { airFor, blendAir } from "./air.js";
import { runMotion, calm, tween, ease } from "./motion.js";
import { MODE, SCREEN } from "./crt.js";

const TV_Z = 0.6, [SX, SY] = TV_SIZE.screen, SCREEN_AT = new Vector3(SX, STAND + SY, TV_Z - 0.3), SLOT_AT = new Vector3(TV_SIZE.slot[0], STAND + TV_SIZE.slot[1], TV_Z + SLOT_Z), { X0, X1, Z0, Z1, WIN } = PLAN, clamp = MathUtils.clamp, RAD = Math.PI / 180;
// 見る場所。at と w・h：その範囲が収まる距離まで下がる。from と to：その場所に立って、そちらを見る
const VIEWS = {
  room:   { from: [16.6, 13.6, 29.6], to: [0.4, 6.6, 0], fov: 58 }, window: { from: [13.4, 12.4, 6.5], to: [13.9, 10.6, -14], fov: 58 },
  tv:     { at: [0, STAND + 2.62, TV_Z], w: 6.3, h: 6.5, pitch: 0.035, fov: 30 }, screen: { at: [SX, STAND + SY, TV_Z - 0.2], w: 4.0, h: 3.0, pitch: 0, fov: 30, still: true },
  shelf:  { at: [SHELF.x, SHELF.h / 2 + 0.25, SHELF.z + 1], w: 8.9, h: 11.4, pitch: 0.03, fov: 30, side: 0.34 }, carry: { from: [-1.2, 11.5, 22], to: [-2.2, 5.0, 0], fov: 50 }
};

export function makeStage(host, glassElement, { onPick, onHover, onDragTape, onSpot, say, quality = "standard", setting = {} }) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: false, powerPreference: "high-performance" }); renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const back = new CSS3DRenderer(); back.domElement.id = "back-layer"; renderer.domElement.id = "front-layer"; host.append(back.domElement, renderer.domElement); const canvas = renderer.domElement;
  const scene = new Scene(), backScene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.25, 3200); camera.layers.enable(1); camera.layers.enable(2);
  // 影の絵は、反射光や映り込みの計算より先に作る。何も映らない向きの小さなカメラで描き、影の分だけを更新する
  const shadowEye = new PerspectiveCamera(1, 1, 0.1, 0.2), shadowOut = new WebGLRenderTarget(1, 1); shadowEye.position.set(0, 9000, 0); shadowEye.rotation.x = Math.PI / 2; shadowEye.layers.enable(1); shadowEye.layers.enable(2);
  const drawShadows = () => { renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(shadowOut); renderer.render(scene, shadowEye); renderer.setRenderTarget(null); };
  let bornAt = performance.now();
  let shadowsDirty = true, shadowAt = 0; const touch = () => { shadowsDirty = true; };
  const world = makeWorld(scene), house = makeHouse(world, audio), light = makeLight(world, renderer, house, quality), outside = makeOutside(scene), post = makePost(renderer), hooks = {}; light.moved = touch; audio.setHouse(house); house.onSlide(() => {});
  const inner = { blank: () => hooks.blank?.(), remote: () => hooks.remote?.(), stowed: () => hooks.stowed?.(), sit: t => sitOn(t), moved: touch, lamp: (id, l) => hooks.lamp?.(id, l), near: id => near(id), reset: id => placing.forget(id), wind: () => { const o = house.glassOpen; return o * (0.45 + 0.35 * Math.sin(time * 0.21) + 0.2 * Math.sin(time * 0.9)) + (setting.weather === "rain" ? 0.4 * o : 0); } };
  const props = makeProps(world, house, light, audio, inner); const mirrors = makeMirrors(world, renderer); makeRooms(world, house, light, props, inner, mirrors);
  const tv = makeTv(); tv.root.position.set(0, STAND, TV_Z); tv.root.userData.thing = { id: "tvbody", tip: "", quiet: true, root: tv.root, click: () => { audio.at(tv.root).knock("box"); return null; } }; scene.add(tv.root); scene.attach(tv.rimLight); /* 光は場面に直接置く。テレビと一緒に隠すと、光の数が変わるたびにシェーダーを作り直して画面が止まる */ tv.crt.uniforms.room.value = null;
  // 家具の当たり判定。しまった物は当たらない
  scene.updateMatrixWorld(true); for (const t of world.things.values()) if (t.block === true || ["stand", "shelf", "tansu", "table", "bookcase"].includes(t.id)) { const b = world.sizeOf(t); house.blocks.push({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, y0: b.min.y, y1: b.max.y, owner: t }); }
  house.blocks.push({ x0: PLAN.lamp[0] - 6.4, x1: PLAN.lamp[0] + 6.4, z0: PLAN.lamp[2] - 6.4, z1: PLAN.lamp[2] + 6.4, y0: 0, y1: 3.4, owner: world.things.get("kotatsu") }); // こたつ布団の広がり（コードは含めない）
  const placing = makePlacing(world, audio, touch); world.collect(); placing.addProps(); const tapes = makeTapes(world, props, placing, audio, touch, { spot: (id, patch) => onSpot(id, patch) }); world.sort(); const walker = makeWalker(house);

  // YouTube の層：画面と同じ位置・大きさに置く
  const glass = new CSS3DObject(glassElement); glass.position.copy(SCREEN_AT); backScene.add(glass); let glassPx = 0;
  function sizeGlass(px) { const h = Math.round(clamp(px, 300, 1440) / 4) * 4; if (h === glassPx) return; glassPx = h; glassElement.style.width = h * 4 / 3 + "px"; glassElement.style.height = h + "px"; glass.scale.setScalar(SCREEN.h / h); } sizeGlass(720);
  // ガラスに映る部屋
  const mirrorTarget = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }), mirror = new CubeCamera(0.4, 3200, mirrorTarget); mirror.layers.enable(1); mirror.position.copy(SCREEN_AT).z += 0.6; scene.add(mirror); tv.crt.uniforms.room.value = mirrorTarget.texture; let mirrorDue = 0, mirrorSeen = null;

  // ── 空気（時刻・天気・季節・場所） ──
  let air = null; const env = { mode: "auto", season: "auto", weather: "clear", place: "satoyama", ...setting };
  const look = () => { const a = airFor(env); if (env.place === "photo" && outside.photo.texture) for (const k of ["diffuse", "horizon", "zenith"]) a[k] = a[k].map((v, i) => v * outside.photo.tint[i]); return a; };
  function useAir(a) { air = a; light.setAir(a); outside.setAir(a); house.setLook(light, a); placing.season = a.season; touch(); }
  function sounds() { if (!air) return; const night = air.dark > 0.5, s = air.season, k = { umi: "waves", machi: "town", tokai: "town", space: "none", photo: "none" }[env.place] ?? (night ? (s === "summer" || s === "autumn" ? "crickets" : "none") : s === "summer" ? "cicada" : "birds"), wet = env.weather === "rain" || env.weather === "snow"; audio.outside(wet && k !== "waves" ? "none" : k, env.weather === "rain" && env.place !== "space" ? 1 : 0); }
  let airRun = 0; function setEnv(next, quick = false) { Object.assign(env, next); setting.weather = env.weather; const to = look(); outside.set({ place: env.place, season: to.season, weather: env.weather }); sounds(); const run = ++airRun; if (quick || !air) { useAir(to); return; } const from = air; tween(1500, t => { if (run === airRun) useAir(blendAir(from, to, t)); }, ease.both); }
  // 戸が動いた：光・影・音の通り道を直す
  let visible = new Set(); const moved = new Set(); let movedAt = 0;
  house.onSlide(t => { const p = house.portals.find(q => q.doors.includes(t)); audio.doorsMoved(); if (p) { moved.add(p.a); moved.add(p.b); } movedAt = performance.now(); touch(); lookAround(); });
  // いま居る所から、開いた戸ごしに見える部屋
  let here = "cha"; function lookAround() { const set = new Set([here]), open = [here]; while (open.length) { const r = open.pop(); for (const p of house.portals) { const n = p.a === r ? p.b : p.b === r ? p.a : null; if (!n || set.has(n) || p.openNow < 0.005) continue; set.add(n); open.push(n); } } visible = set; }
  const near = id => visible.has(id);
  light.setOpen(house.opening()); lookAround(); light.setShadows(quality); light.setPace(quality); setEnv({}, true); placing.applyStow(); if (air.dark > 0.5) props.layFuton(true, true);

  // ── カメラ：立っている所・向き・広さ ──
  const size = new Vector2(1, 1), mouse = new Vector2(), drift = new Vector2(), now3 = { pos: new Vector3(), yaw: 0, pitch: 0, fov: 30 }, goal = { pos: new Vector3(), yaw: 0, pitch: 0, fov: 30 }, keys = new Set(); let view = "tv", free = false, snap = true, walking = false, running = false; const stick = { x: 0, y: 0 }, feel = { speed: 1, fov: 62, bob: true };
  function pose(name) {
    const v = VIEWS[name], aspect = size.x / size.y; if (v.from) { const p = new Vector3(...v.from), d = new Vector3(...v.to).sub(p), wide = 2 * Math.atan(Math.tan(v.fov * RAD / 2) * Math.max(1, 1.25 / aspect)) / RAD; return { pos: p, yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), fov: Math.min(78, wide) }; }
    const half = Math.tan(v.fov * RAD / 2), d = Math.max(v.h / 2 / half, v.w / 2 / half / aspect) * (v.still ? 1.03 : 1), at = new Vector3(...v.at); if (v.side && aspect > 1.15) at.x += d * half * aspect * v.side; return { pos: new Vector3(at.x, at.y + Math.sin(v.pitch) * d, at.z + Math.cos(v.pitch) * d), yaw: 0, pitch: -v.pitch, fov: v.fov };
  }
  const go = p => { goal.pos.copy(p.pos); goal.pitch = p.pitch; goal.fov = p.fov; goal.yaw = p.yaw + Math.round((now3.yaw - p.yaw) / (2 * Math.PI)) * 2 * Math.PI; };
  function setView(name) { view = name; free = false; keys.clear(); settled = 0; pass(false); go(pose(name)); }
  // 決まった場所から見ている状態から、自分の足で立っている状態へ
  function lookFree() { if (free) return; free = true; const p = now3.pos; walker.put(p.x, Math.min(p.z, ROOM.cha.z1 - 3)); hooks.free?.(); }
  function sitOn(t) { const p = t.root.getWorldPosition(new Vector3()); if (!free) lookFree(); walker.put(p.x, p.z, "sit"); walker.x = p.x; walker.z = p.z; walker.feet = p.y > 0.5 ? 0 : walker.floorAt(p.x, p.z); if (walker.room === "cha") { const d = SCREEN_AT.clone().sub(new Vector3(p.x, EYE.sit, p.z)); goal.yaw = Math.atan2(-d.x, -d.z); goal.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); goal.yaw += Math.round((now3.yaw - goal.yaw) / (2 * Math.PI)) * 2 * Math.PI; } say?.("座った（歩くか C で立つ）"); }
  function visit(id) { const r = ROOM[id]; if (!r) return; free = true; hooks.free?.(); const at = { cha: [17, 27, 0.55], za: [27, 28, -0.62], dai: [9, 36, 2.75], rou: [21, 36.5, -1.57], gen: [72, 41, -1.5], sen: [27.5, 43.6, 2.5], fu: [18, 53, 3.8], ben: [36.4, 44, 3.14], ne: [46, 44.5, 3.9], en: [4, -9.5, -1.5] }[id] || [r.cx, r.cz, 0]; walker.put(at[0], at[1]); goal.yaw = now3.yaw = at[2]; goal.pitch = now3.pitch = -0.12; goal.fov = feel.fov; now3.pos.set(walker.x, walker.eye, walker.z); snap = true; }
  function walkTo(p) { lookFree(); target = { x: p.x, z: p.z, t: 0 }; walker.pose = "stand"; } let target = null;
  function resize() { size.set(host.clientWidth || innerWidth, host.clientHeight || innerHeight); const cap = quality === "high" ? 2 : quality === "light" ? 0.85 : 1.25, ratio = Math.min((devicePixelRatio || 1) * (quality === "light" ? 0.85 : 1), cap); renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y); post.resize(Math.floor(size.x * ratio), Math.floor(size.y * ratio), quality); back.setSize(size.x, size.y); camera.aspect = size.x / size.y; if (!free) { go(pose(view)); snap = true; } }
  let settled = 0; resize(); new ResizeObserver(resize).observe(host);
  const screenPx = () => SCREEN.h / (2 * Math.tan(camera.fov * RAD / 2) * camera.position.distanceTo(SCREEN_AT)) * size.y;

  // ── 指した先 ──
  const ray = new Raycaster(), ndc = new Vector2(), plane = new Plane(), point = new Vector3(), dir = new Vector3(); ray.layers.enableAll();
  const toRay = e => { const b = canvas.getBoundingClientRect(); ndc.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); ray.setFromCamera(ndc, camera); ray.near = 0; ray.far = walking ? 34 : 120; };
  const center = () => ({ clientX: canvas.getBoundingClientRect().left + size.x / 2, clientY: canvas.getBoundingClientRect().top + size.y / 2, pointerType: "mouse", middle: true });
  function hit(e) { toRay(e); for (const h of ray.intersectObjects(world.solids, false)) { if (!placing.seen(h.object)) continue; const p = h.object.userData.pick; if (p) return { ...p, hit: h }; const t = world.owner(h.object); if (t) return { id: "thing", thing: t, tip: t.tip, hit: h }; if (h.object.userData.pick3) return { id: "none", hit: h }; } return walking && !visible.has("en") ? { id: "none" } : { id: "sky", tip: "窓の外（景色を変える）" }; }
  let down = null, carrying = null, sliding = null, hoverKey = "", throughVideo = false, videoLive = false, pointer = null;
  function pass(on) { if (throughVideo === on) return; throughVideo = on; canvas.style.pointerEvents = on ? "none" : "auto"; }
  const inUi = e => e.target instanceof Element && e.target.closest("#hud, dialog, .drawer, #tape-card, #shelf-card, #remote, #carry-bar"), draggable = p => p?.id === "tape" || p?.thing?.move;
  // 運んでいる物を、指した先へ
  function aimCarry(e) {
    const c = carrying; toRay(e); const slotHit = c.item.kind === "tape" && ray.ray.intersectPlane(plane.set(new Vector3(0, 0, 1), -(SLOT_AT.z + 0.1)), point) && Math.abs(point.x - SLOT_AT.x) < 1.9 && Math.abs(point.y - SLOT_AT.y) < 0.55 && camera.position.z > SLOT_AT.z + 1; const over = Boolean(slotHit); if (over !== c.over) { c.over = over; if (c.item.kind === "tape") onDragTape("over", c.item.id, over); }
    c.shelf = -1; c.spot = null; if (over) { c.at = SLOT_AT.clone(); c.at.z += 1.5; c.how = "slot"; return; }
    const f = placing.find(ray, c.item); if (f && c.item.kind === "tape" && c.item.pose === 0 && f.hit) { const s = tapes.slotNear(f.hit.point, c.item.id); if (s >= 0) { c.shelf = s; c.at = tapes.slotAt(s); c.at.z += 1.5; c.how = "shelf"; return; } }
    if (f?.spot && f.hit.distance < (walking ? 30 : 90)) { c.spot = f.spot; c.at = f.spot.p.clone(); c.at.y += 0.35; c.how = "spot"; return; } c.how = "air"; const far = f?.hit ? Math.min(f.hit.distance * 0.8, walking ? 9 : 14) : walking ? 9 : 12; c.at = ray.ray.at(far, new Vector3());
  }
  function startCarry(e, pick) { const item = placing.items.get(pick.id === "tape" ? pick.tape : pick.thing.id); if (!item || item.busy) return; down = null; if (item.kind === "tape" && onDragTape("start", item.id) === false) return; item.busy = true; placing.lift(item); if (item.kind === "tape") { item.pose = 0; item.ry = now3.yaw; for (const d of item.detail) d.visible = true; } carrying = { item, over: false, at: item.root.position.clone(), how: "air", from: { p: item.root.position.clone(), r: item.ry, q: item.root.quaternion.clone() }, spot: null, shelf: -1 }; audio.at(item.root).pick(); setHover(null, e); canvas.style.cursor = "grabbing"; hooks.carry?.(true, item.kind); aimCarry(e); placing.settle(); }
  async function endCarry(ok) {
    const c = carrying; if (!c) return; carrying = null; canvas.style.cursor = ""; hooks.carry?.(false); const i = c.item;
    if (i.kind === "tape") { if (ok && c.over) { onDragTape("drop", i.id, "slot"); return; } if (ok && c.shelf >= 0) { onDragTape("drop", i.id, "shelf"); await tapes.toShelf(i.id, c.shelf); return; } if (ok && c.spot) { onDragTape("drop", i.id, "spot"); await placing.drop(i, c.spot); i.busy = false; i.at = i.tape.spot; world.sort(); return; } onDragTape("drop", i.id, "back"); await tapes.home(i.id); return; }
    if (ok && c.spot) { await placing.drop(i, c.spot); i.busy = false; return; } const a = i.root.position.clone(), q = i.root.quaternion.clone(); await tween(420, t => { i.root.position.lerpVectors(a, c.from.p, t); i.root.position.y += Math.sin(t * Math.PI) * 0.8; i.root.quaternion.slerpQuaternions(q, c.from.q, t); touch(); }); i.ry = c.from.r; i.busy = false; if (Object.hasOwn(JSON.parse(localStorage.getItem("props3d") || "{}"), i.id)) placing.drop(i, { p: c.from.p, tray: null });
  }
  function rotateCarry(a) { if (!carrying) return; carrying.item.ry += a; if (pointer) aimCarry(pointer); } function flipCarry() { if (!carrying || carrying.item.kind !== "tape") return; carrying.item.pose = 1 - carrying.item.pose; if (pointer) aimCarry(pointer); }
  function setHover(p, e) { const t = p?.thing, key = p ? p.id + (p.button || p.tape || t?.id || "") : ""; canvas.style.cursor = !p || p.id === "none" || p.id === "screen" ? "" : p.id === "sky" ? "zoom-in" : draggable(p) ? "grab" : t?.slide ? (t.slide.axis === "x" || t.id.startsWith("oshiire") ? "ew-resize" : "pointer") : t?.quiet ? "" : "pointer"; tapes.hover(p?.id === "tape" ? p.tape : null); if (key !== hoverKey || p) { hoverKey = key; onHover(p, e); } }
  addEventListener("pointermove", e => {
    if (walking) { // 歩いているとき：動かした量で見回す。戸をつかんでいるときは、その分だけ戸を動かす
      const mx = e.movementX || 0, my = e.movementY || 0; if (Math.abs(mx) > 400 || Math.abs(my) > 400) return; if (sliding) { sliding.vx += mx; sliding.vy += my; moveSlide(sliding.vx, sliding.vy); return; }
      const k = 0.0021 * feel.speed * goal.fov / 62; goal.yaw -= mx * k; goal.pitch = clamp(goal.pitch - my * k, -1.45, 1.45); return; }
    pointer = e; mouse.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1);
    if (carrying || sliding || !down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; if (!down.moved && Math.hypot(dx, dy) > (e.pointerType === "touch" ? 10 : 6)) { down.moved = true; clearTimeout(down.timer); if (draggable(down.pick)) { startCarry(e, down.pick); return; } if (down.pick?.thing?.slide) { startSlide(e, down.pick); return; } }
    if (down?.moved && !VIEWS[view].still) { const k = goal.fov * RAD / size.y; lookFree(); goal.yaw = down.yaw + dx * k * 1.15; goal.pitch = clamp(down.pitch + dy * k * 1.15, -1.35, 1.35); canvas.style.cursor = "grabbing"; }
  });
  // 戸や引き出しを、指の動きに合わせて動かす
  function startSlide(e, pick) { const t = pick.thing, at = pick.hit.point.clone(), axis = new Vector3(t.slide.axis === "x" ? 1 : 0, 0, t.slide.axis === "z" ? 1 : 0); if (t.tray) axis.set(0, 0, 1).applyQuaternion(t.root.getWorldQuaternion(t.root.quaternion.clone())); const a = at.clone().project(camera), b = at.clone().addScaledVector(axis, t.slide.travel).project(camera), v = new Vector2((b.x - a.x) / 2 * size.x, -(b.y - a.y) / 2 * size.y); sliding = { t, v, d: Math.max(400, v.lengthSq()), x: down.x, y: down.y, vx: down.x, vy: down.y, from: t.value, last: t.value }; down = null; canvas.style.cursor = "grabbing"; onHover(null, e); }
  function moveSlide(x, y) { const s = sliding, v = s.from + ((x - s.x) * s.v.x + (y - s.y) * s.v.y) / s.d; s.t.set(v); if (Math.abs(s.t.value - s.last) > 0.16) { audio.at(s.t).slide(s.t.tray ? "drawer" : s.t.sound, 0.2); s.last = s.t.value; } }
  addEventListener("pointermove", e => { if (sliding && !walking) moveSlide(e.clientX, e.clientY); });
  // 歩いているときの操作：左クリック＝使う、右クリック（か G）＝つかむ・置く、X＝片付ける、押したまま動かす＝戸や引き出しを引く
  let press = null; const use = p => { if (p.id === "thing") { if (p.thing.walk || p.thing.quiet && !p.thing.click) return; const text = p.thing.click?.(p.hit); if (text) say?.(text); } else if (p.id === "tape") startCarry(center(), p); else if (p.id === "sky" || p.id === "slot" || p.id === "blank" || p.id === "button" || p.id === "screen") onPick(p); };
  const grab = () => { if (carrying) { aimCarry(center()); endCarry(true); return; } const p = hit(center()); if (draggable(p)) startCarry(center(), p); else if (p.thing && !p.thing.walk && !p.thing.quiet) say?.("これは動かせない"); };
  function tidy() { let t = null; if (carrying) { const i = carrying.item; if (i.kind === "tape") return; t = i.thing; endCarry(false); } else t = hit(center()).thing; if (t?.id.startsWith("mikan")) t = world.things.get("bowl"); if (t?.stow) { placing.stow(t.id, true); hooks.tidied?.(t); } else if (t && !t.walk) say?.("これは片付けられない"); }
  canvas.addEventListener("pointerdown", e => { if (!walking) return; e.stopImmediatePropagation(); if (e.button === 2) { grab(); return; } if (e.button) return; if (carrying) { aimCarry(center()); endCarry(true); return; } const c = center(), pick = hit(c); press = { pick, at: performance.now(), moved: 0 }; down = null; if (pick.thing?.slide) { const n = { x: c.clientX, y: c.clientY }; down = n; press.arm = () => { down = n; startSlide(c, pick); down = null; }; down = null; } });
  addEventListener("pointermove", e => { if (!walking || !press?.arm) return; press.moved += Math.hypot(e.movementX || 0, e.movementY || 0); if (press.moved > 9 && !sliding && performance.now() - press.at > 120) press.arm(); });
  addEventListener("pointerup", e => { if (!walking || e.button || !press) return; const p = press; press = null; if (sliding) { sliding = null; return; } use(p.pick); });
  // マウスの矢印を消して、歩く状態にする／戻す
  const canLock = "requestPointerLock" in canvas && (matchMedia("(any-pointer: fine)").matches || !matchMedia("(pointer: coarse)").matches);
  async function setWalking(on) { if (on === walking) return; if (!on) { document.exitPointerLock?.(); return; } if (carrying) cancel(); lookFree(); goal.fov = feel.fov; try { await canvas.requestPointerLock({ unadjustedMovement: true }); } catch { try { await canvas.requestPointerLock(); } catch { /* 使えない環境では、矢印の操作のまま */ } } }
  document.addEventListener("pointerlockchange", () => { const on = document.pointerLockElement === canvas; if (on === walking) return; walking = on; press = null; sliding = null; keys.clear(); running = false; if (on) { lookFree(); goal.fov = feel.fov; pass(false); } else if (carrying) { pointer = null; cancel(); } setHover(null, center()); hooks.walking?.(on); });
  canvas.addEventListener("pointerdown", e => { if (walking) return; if (e.button === 2 && carrying) { flipCarry(); return; } if (e.button || carrying) return; pointer = e; const pick = hit(e); down = { x: e.clientX, y: e.clientY, yaw: goal.yaw, pitch: goal.pitch, pick, moved: false }; try { canvas.setPointerCapture(e.pointerId); } catch { /* 受け持てなくても操作はできる */ } if (draggable(pick)) down.timer = setTimeout(() => { if (down && !down.moved) startCarry(e, pick); }, 380); });
  addEventListener("pointerup", e => { if (walking || e.button === 2) return; if (sliding) { sliding = null; canvas.style.cursor = ""; return; } if (carrying) { pointer = e; aimCarry(e); endCarry(true); return; } if (!down) return; const d = down; down = null; clearTimeout(d.timer); canvas.style.cursor = ""; if (d.moved) return; const p = d.pick; if (p.id === "thing") { if (p.thing.walk && p.hit.face && new Vector3().copy(p.hit.face.normal).transformDirection(p.hit.object.matrixWorld).y > 0.5) { walkTo(p.hit.point); return; } const text = p.thing.click?.(p.hit); if (text) say?.(text); return; } onPick(p.id === "none" ? null : p); });
  const cancel = () => { if (down) clearTimeout(down.timer); down = null; sliding = null; if (carrying) endCarry(false); }; addEventListener("pointercancel", cancel); addEventListener("blur", cancel);
  addEventListener("contextmenu", e => { if (e.target === canvas || carrying) e.preventDefault(); });
  addEventListener("keydown", e => { if (!carrying) return; if (e.key === "Escape" && !walking) { e.stopImmediatePropagation(); cancel(); } else if (e.key === " ") { e.preventDefault(); e.stopImmediatePropagation(); flipCarry(); } else if (e.key.toLowerCase() === "r") { e.stopImmediatePropagation(); rotateCarry(Math.PI / 8); } }, true);
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]") || e.target instanceof Element && e.target.closest("input, select, textarea")) return; const k = e.key.toLowerCase(); if (e.key === "Shift") { running = true; return; }
    if (k.length === 1 && "wasd".includes(k) && !(VIEWS[view].still && !free)) { keys.add(k); target = null; lookFree(); return; }
    if (e.key === "Tab" && canLock) { e.preventDefault(); if (!e.repeat) setWalking(!walking); return; } if (e.repeat) return;
    if (k === "c" && free) { walker.pose = walker.pose === "stand" ? "crouch" : "stand"; return; } if (!walking) return; if (k === "e") { if (carrying) grab(); else use(hit(center())); } else if (k === "g") grab(); else if (k === "x") tidy();
  }); addEventListener("keyup", e => { keys.delete(e.key.toLowerCase()); if (e.key === "Shift") running = false; }); addEventListener("blur", () => { keys.clear(); running = false; });
  addEventListener("wheel", e => { if (!carrying) return; e.preventDefault(); rotateCarry(e.deltaY > 0 ? Math.PI / 16 : -Math.PI / 16); }, { passive: false });
  canvas.addEventListener("wheel", e => { e.preventDefault(); if (carrying || VIEWS[view].still && !free) return; goal.fov = clamp(goal.fov * Math.exp(e.deltaY * 0.0009), 14, 80); }, { passive: false });

  // ── 毎フレーム ──
  let last = performance.now(), time = 0, frames = 0, stopped = false; const listeners = [], lightColor = new Color(1, 1, 1), right = new Vector3(), quat = camera.quaternion.clone();
  function frame(now, force) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; time += dt; frames++; runMotion(dt);
    if (carrying) { const e = walking ? center() : pointer; if (e) { const edge = walking ? 0 : Math.abs(mouse.x) > 0.84 ? (Math.abs(mouse.x) - 0.84) / 0.16 * Math.sign(mouse.x) : 0; if (edge) { lookFree(); goal.yaw -= edge * dt * 1.5; } aimCarry(e); } const i = carrying.item, k = 1 - Math.exp(-dt * 17); i.root.position.lerp(carrying.at, k); quat.copy(carrying.how === "shelf" ? tapes.get(i.id).root.quaternion.clone().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2) : carrying.how === "slot" ? quat.identity() : placing.turn(i)); i.root.quaternion.slerp(quat, 1 - Math.exp(-dt * 13)); touch(); }
    else if (walking) { if (!sliding && now - aimAt > 60) { aimAt = now; const e = center(), p = hit(e); setHover(p, e); } }
    else if (!down && !sliding && pointer) { const e = pointer; if (inUi(e)) { pass(false); if (hoverKey) setHover(null, e); } else if (!pointer.done) { pointer.done = true; const p = hit(e); setHover(p, e); pass(Boolean(videoLive && p?.id === "screen")); } }
    tapes.tick(dt); for (const f of listeners) f(dt, time);
    // 歩く・見回す・視点の移動
    if (movedAt && now - movedAt > 140) { movedAt = 0; light.setOpen(house.opening(), [...moved]); moved.clear(); }
    let fx = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0) + stick.x, fy = (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0) + stick.y, dirYaw = now3.yaw; if (fx || fy) target = null; else if (target && free) { const dx = target.x - walker.x, dz = target.z - walker.z, l = Math.hypot(dx, dz); target.t += dt; if (l < 1.2 || target.t > 5 || target.t > 0.5 && !walker.moving) target = null; else { fy = Math.min(1, l / 4); dirYaw = Math.atan2(-dx, -dz); } }
    const K = snap || force || calm.matches; now3.yaw += (goal.yaw - now3.yaw) * (K || walking ? 1 : 1 - Math.exp(-dt * (down?.moved ? 22 : free ? 14 : 5))); now3.pitch += (goal.pitch - now3.pitch) * (K || walking ? 1 : 1 - Math.exp(-dt * (down?.moved ? 22 : free ? 14 : 5))); now3.fov += (goal.fov - now3.fov) * (K ? 1 : 1 - Math.exp(-dt * 7));
    if (free) { walker.step(dt, fy, fx, dirYaw, running); point.set(walker.x, walker.eye + (feel.bob && !calm.matches ? Math.abs(walker.sway) * 0.16 : 0), walker.z); if (now3.pos.distanceTo(point) > 3 && !K) now3.pos.lerp(point, 1 - Math.exp(-dt * 6)); else now3.pos.copy(point); goal.pos.copy(now3.pos); } else now3.pos.lerp(goal.pos, K ? 1 : 1 - Math.exp(-dt * 4.4));
    snap = false; const moving = now3.pos.distanceTo(goal.pos) > 0.05 || Math.abs(goal.yaw - now3.yaw) > 0.002 || walker.moving && free; if (moving && pointer) pointer.done = false; const nowIn = free ? walker.room : roomAt(now3.pos.x, now3.pos.z)?.id; if (nowIn && nowIn !== here) { here = nowIn; light.enter(here); lookAround(); hooks.room?.(here); }
    drift.lerp(calm.matches || VIEWS[view].still || carrying || free ? drift.clone().set(0, 0) : mouse, 1 - Math.exp(-dt * 3)); camera.fov = now3.fov; camera.updateProjectionMatrix(); camera.rotation.set(now3.pitch, now3.yaw, 0, "YXZ"); right.set(1, 0, 0).applyQuaternion(camera.quaternion); camera.position.copy(now3.pos).addScaledVector(right, drift.x * 0.32); camera.position.y -= drift.y * 0.16; camera.updateMatrixWorld(); audio.listen(camera, here, dt);
    // カメラが止まったら、プレーヤーを実際に見える大きさに合わせる（文字や操作部がくっきりする）
    if (!moving && !down) { if (++settled === 12 || force) { const want = screenPx(); if (Math.abs(want - glassPx) / glassPx > 0.06) sizeGlass(want); } } else settled = 0;
    props.tick(dt, time, camera); outside.tick(time); dir.set(0, 0, -1).applyQuaternion(camera.quaternion); point.set((WIN.x0 + WIN.x1) / 2, 9.5, Z0).sub(camera.position).normalize(); const facing = Math.max(0, dir.dot(point) - 0.72) / 0.28, outNow = here === "en" ? 1 : here === "cha" ? facing * house.shojiOpen : 0;
    const showing = now - shadowAt > (carrying ? 45 : 0) || force; if (shadowsDirty && showing) { shadowsDirty = false; shadowAt = now; world.only(new Set([...visible, ...[...light.near[ROOMS.findIndex(r => r.id === here)]].map(i => ROOMS[i].id)]), drawShadows); }
    light.tick(dt, now, outNow * Math.min(1, (air?.diffuse[1] ?? 0) * 1.2), force); post.exposure = light.exposure; tv.crt.set("exposure", light.exposure); tv.crt.set("time", time % 1000); tapes.glow(1.2 / Math.max(0.3, light.exposure)); tv.fitLight(light.exposure); tv.rimLight.color.copy(lightColor); tv.rimLight.intensity = rim * 2.4 / light.exposure;
    if (visible.has("cha") && ((mirrorSeen !== scene.environment || light.busy) && now - mirrorDue > 420 || force)) { mirrorDue = now; mirrorSeen = scene.environment; tv.root.visible = false; mirror.update(renderer, scene); tv.root.visible = true; }
    // 開いた直後は、反射光の計算が済むまで暗くしておき、できたらゆっくり明るくする（長くても25秒）
    if (post.fade > 0 && (force || light.ready || now - bornAt > 25000)) post.fade = force ? 0 : Math.max(0, post.fade - dt * 1.4);
    world.only(visible, () => { mirrors.render(scene, camera, visible, 0.12 / light.exposure); post.render(scene, camera, time); }); back.render(backScene, camera);
  }
  const feet = new Group(); scene.add(feet); // 足元（足音の鳴る場所）
  walker.onStep = (floor, k) => { feet.position.set(walker.x, walker.feet + 0.5, walker.z); const s = audio.at(feet); s.step(floor, k); if ((floor === "deck" || floor === "board") && Math.random() < 0.07) s.creak(); };
  let rim = 0, aimAt = 0; const loop = now => { if (stopped) return; frame(now); if (light.ready) requestAnimationFrame(loop); else setTimeout(() => loop(performance.now()), 0); }; // 準備中は画面の更新を待たずに進める（別のタブを見ていても進む）
  // 絵を描く準備（シェーダー）を、動き出す前にまとめて並行で済ませる。映り込みの有り・無しの2通り
  (async () => {
    const all = async () => { const old = renderer.getRenderTarget(); renderer.setRenderTarget(light.cubeTarget); const p = renderer.compileAsync(scene, camera); renderer.setRenderTarget(old); await p; };
    const limit = new Promise(done => setTimeout(done, 30000));
    try { await Promise.race([all(), limit]); if (!stopped) { light.reflect(); await Promise.race([all(), limit]); } } catch (e) { console.warn("[レトロTV] 先に準備できませんでした：", e); }
    bornAt = last = performance.now(); if (!stopped) requestAnimationFrame(loop);
  })();

  return {
    house, walker, feel, stick, setFov: v => { goal.fov = v; }, audio, visit, setWalking, canLock, get walking() { return walking; }, get here() { return here; }, get rooms() { return visible; }, tvHeard: () => audio.heard(SCREEN_AT, "cha"), tidyThing: id => placing.stow(id, true), grab, tidy, use: () => use(hit(center())), crouch: () => { walker.pose = walker.pose === "stand" ? "crouch" : "stand"; },
    tv, tapes, props, light, outside, placing, world, camera, renderer, scene, touch, hooks, env, SLOT_AT, MODE, VIEWS, PLACES, REVISION, onFrame: f => listeners.push(f), get view() { return view; }, get free() { return free; }, setView, setEnv, refreshSounds: sounds,
    refresh() { if (env.mode === "auto" && !document.hidden) { const a = look(); outside.set({ season: a.season }); useAir(a); } }, rotateCarry, flipCarry, setVideoLive(on) { videoLive = on; if (!on) pass(false); if (pointer) pointer.done = false; },
    setTvLight(r, g, b) { rim = Math.max(r, g, b); const m = Math.max(rim, 0.001); lightColor.setRGB(r / m, g / m, b / m); light.setTv([r, g, b]); },
    setQuality(q) { quality = q; resize(); light.setShadows(q); light.setPace(q); shadowsDirty = true; },
    // 動作確認用
    test: { skip(ms) { for (let i = 0; i < ms; i += 50) { runMotion(0.05); tapes.tick(0.05); props.tick(0.05, time += 0.05, camera); } }, stop() { stopped = true; }, start() { stopped = false; last = performance.now(); requestAnimationFrame(loop); }, step(ms = 16, force = false) { frame(last + ms, force); }, frames: () => frames, goal, now3, get carrying() { return carrying; }, settle: () => { snap = true; }, look(yaw, pitch, fov) { goal.yaw = yaw; goal.pitch = pitch; if (fov) goal.fov = fov; snap = true; }, stand(x, z, pose) { free = true; walker.put(x, z, pose); snap = true; }, fly(x, y, z) { free = false; view = "room"; goal.pos.set(x, y, z); snap = true; }, lock(on) { walking = on; free = true; pass(false); hooks.walking?.(on); }, hitC: () => { const p = hit(center()); return p.id + ":" + (p.thing?.id || p.button || p.tape || ""); }, keys, project(x, y, z) { const v = new Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * size.x, (1 - v.y) / 2 * size.y]; }, at(id) { const o = world.things.get(id)?.root || placing.items.get(id)?.root, b = world.sizeOf({ root: o }); return this.project((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2); }, buttonAt(id) { const v = new Vector3(); tv.buttons[id].cap.getWorldPosition(v); return this.project(v.x, v.y, v.z); }, hitAt: (x, y) => hit({ clientX: x, clientY: y }), pickAt: (x, y) => { const p = hit({ clientX: x, clientY: y }); return p.id + ":" + (p.thing?.id || p.button || p.tape || ""); }, glassPx: () => glassPx, through: () => throughVideo }
  };
}
