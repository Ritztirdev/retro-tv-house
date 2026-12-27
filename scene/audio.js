// 家の音。音声ファイルは使わず、その場で作る。どの音にも「鳴っている場所」があり、耳（カメラ）からの向き・距離・間にある戸で聞こえ方が変わる。
//  ・同じ部屋：左右前後と距離（PannerNode の HRTF）　・別の部屋：戸のすき間を通る道をたどり、閉まっているほど小さく、こもらせる。聞こえてくる方向はその戸の方になる
//  ・部屋の響き：畳の部屋は短く、風呂場は長い（ConvolverNode）
// GitHub の resonance-audio（四角い部屋1つの響き）や omnitone とも比べたが、部屋が多く戸が動くこの家には、上の道たどりのほうが合うので自作した。
import { Vector3 } from "../lib/three.js";
import { ROOMS, ROOM, roomAt } from "./plan.js";

let ctx = null, master = null, level = 0.6, house = null, wet = null, rooms = new Map(), earRoom = "cha"; const loops = new Map(), kits = new Map(), ear = new Vector3(0, 13, 20), fwd = new Vector3(0, 0, -1), up = new Vector3(0, 1, 0);
export const context = () => { if (!ctx) { ctx = new AudioContext(); const c = ctx.createDynamicsCompressor(); c.threshold.value = -9; c.ratio.value = 5; master = ctx.createGain(); master.gain.value = level; master.connect(c).connect(ctx.destination); wet = ctx.createGain(); wet.gain.value = 0.9; wet.connect(ctx.destination); } if (ctx.state !== "running") ctx.resume().catch(() => {}); return ctx; };
let noiseBuffer = null; const noise = () => { const c = context(); if (!noiseBuffer) { noiseBuffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = c.createBufferSource(); s.buffer = noiseBuffer; s.loop = true; return s; };
// 部屋の響き：長さと、高い音の減りやすさを変えた雑音の尾
function reverb(id) { if (rooms.has(id)) return rooms.get(id); const c = context(), rt = ROOM[id]?.rt ?? 0.05, n = Math.max(1, Math.floor(c.sampleRate * rt)), b = c.createBuffer(2, n, c.sampleRate), soft = rt > 1 ? 0.25 : 0.72; for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let low = 0; for (let i = 0; i < n; i++) { const t = i / n; low += ((Math.random() * 2 - 1) - low) * (1 - soft * t); d[i] = low * Math.exp(-6.9 * t) * (i < 90 ? i / 90 : 1); } } const input = c.createGain(), v = c.createConvolver(), out = c.createGain(); v.buffer = b; out.gain.value = id === earRoom ? 1 : 0; input.connect(v).connect(out).connect(wet); const r = { input, out }; rooms.set(id, r); return r; }

// 音の通り道：部屋から部屋へ、戸を通っていちばんよく届く道を探す
function route(from, to, src) {
  if (from === "roof") return { gain: 0.7, cut: 650, via: null, dist: 40 };
  if (from === to) return { gain: 1, cut: 20000, via: null, dist: src.distanceTo(ear) };
  const best = new Map([[from, { gain: 1, cut: 20000, at: src, dist: 0, first: null }]]), open = [from];
  while (open.length) { open.sort((a, b) => best.get(b).gain / (12 + best.get(b).dist) - best.get(a).gain / (12 + best.get(a).dist)); const r = open.shift(), s = best.get(r); if (r === to) break;
    for (const p of house.portals) { if (p.a !== r && p.b !== r) continue; const n = p.a === r ? p.b : p.a, o = Math.sqrt(p.openNow), [g, f] = p.shut, d = s.dist + s.at.distanceTo(p.pos), gain = s.gain * (g + (0.92 - g) * o), cut = Math.min(s.cut, f * Math.pow(16000 / f, o)), old = best.get(n); if (!old || gain / (12 + d) > old.gain / (12 + old.dist) * 1.001) { best.set(n, { gain, cut, at: p.pos, dist: d, last: p }); if (!open.includes(n)) open.push(n); } } }
  const e = best.get(to); if (!e) return { gain: 0.04, cut: 300, via: null, dist: src.distanceTo(ear) }; return { gain: e.gain, cut: e.cut, via: e.last.pos, dist: e.dist + e.last.pos.distanceTo(ear) };
}
const P = new Vector3(), D = new Vector3();
class Voice { // 1つの場所から鳴る音の出口
  constructor(target, room) { this.target = target; this.room = room; this.until = 0; this.busy = 0; const c = context(); this.input = c.createGain(); this.low = c.createBiquadFilter(); this.low.type = "lowpass"; this.low.Q.value = 0.3; this.loud = c.createGain(); this.pan = c.createPanner(); this.pan.panningModel = "HRTF"; this.pan.distanceModel = "inverse"; this.pan.refDistance = 12; this.pan.rolloffFactor = 1.1; this.send = c.createGain(); this.input.connect(this.low).connect(this.loud).connect(this.pan).connect(master); this.loud.connect(this.send); this.to = null; this.update(true); }
  place() { const t = this.target; if (t.isVector3) return P.copy(t); if (Array.isArray(t)) return P.set(...t); (t.root || t).getWorldPosition(P); if (t.root) P.y += 1; return P; }
  update(now = false) {
    const p = this.place(), r = this.room || roomAt(p.x, p.z)?.id || "out", way = route(r, earRoom, p.clone()), t = ctx.currentTime, k = now ? 0.001 : 0.06; this.way = way;
    this.low.frequency.setTargetAtTime(way.cut, t, k); this.loud.gain.setTargetAtTime(way.gain, t, k);
    // 別の部屋の音は、いちばん近い戸の方向から、道のりの長さ分だけ遠くで鳴っているように聞かせる
    D.copy(way.via || p); if (way.via) { D.sub(ear); const l = D.length() || 1; D.multiplyScalar(way.dist / l).add(ear); }
    const q = this.pan; if (q.positionX) { q.positionX.setTargetAtTime(D.x, t, k); q.positionY.setTargetAtTime(D.y, t, k); q.positionZ.setTargetAtTime(D.z, t, k); } else q.setPosition(D.x, D.y, D.z);
    const rv = reverb(earRoom); if (this.to !== rv) { if (this.to) this.send.disconnect(); this.send.connect(rv.input); this.to = rv; } this.send.gain.setTargetAtTime(0.34 / (1 + way.dist / 45), t, k);
  }
  end() { for (const n of [this.input, this.low, this.loud, this.pan, this.send]) try { n.disconnect(); } catch { /* もう外れている */ } }
}
const guard = f => (...a) => { if (level <= 0) return; try { return f(...a); } catch (error) { console.warn("[レトロTV] 音を鳴らせませんでした。", error); } };
const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };

// ある場所の音の道具一式。at(物).click() のように使う
function makeKit(target, room) {
  let voice = null; const out = (hold = 4) => { if (!voice) { voice = new Voice(target, room); } voice.until = Math.max(voice.until, context().currentTime + hold); kit.voice = voice; return voice.input; };
  function burst(f, q, peak, d, delay = 0, type = "bandpass", a = 0.002, to = null) { const c = context(), o = to || out(delay + a + d + 2), t = c.currentTime + delay, s = noise(), b = c.createBiquadFilter(), g = c.createGain(); b.type = type; b.frequency.value = f; b.Q.value = q; env(g, t, a, peak, d); s.connect(b).connect(g).connect(o); s.start(t, Math.random() * 2); s.stop(t + a + d + 0.05); return [b, g, t]; }
  function tone(f, peak, d, delay = 0, type = "sine", to = f, a = 0.003, dest = null) { const c = context(), o2 = dest || out(delay + a + d + 2), t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + d); env(g, t, a, peak, d); o.connect(g).connect(o2); o.start(t); o.stop(t + a + d + 0.05); }
  const G = o => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, guard(f)]));
  const kit = { voice: null, burst: guard(burst), tone: guard(tone), out, ...G({
    knock: kind => { const [f, q, p, d] = { wood: [420, 5, 1.3, 0.07], wall: [170, 3, 1.4, 0.06], box: [240, 7, 1.3, 0.1], glass: [2100, 12, 0.5, 0.12], tile: [1500, 6, 0.7, 0.05], metal: [900, 14, 0.9, 0.22] }[kind] || [400, 4, 1, 0.07]; for (const t of [0, 0.15]) { burst(f, q, p, d, t); tone(f * 0.6, 0.18, d, t); } },
    // 戸のすべる音。動かした分だけ鳴り、最後に当たる音がする
    slide: (kind, amount) => { if (amount < 0.02) return; const d = 0.24 + 0.46 * amount; if (kind === "door") { tone(190, 0.05, 0.3, 0.02, "sawtooth", 260, 0.1); burst(210, 3, 1.1, 0.08, 0.5 * amount); return; } const [f, p] = { shoji: [620, 0.55], glass: [300, 0.9], fusuma: [420, 0.42], drawer: [360, 0.6], board: [260, 0.8] }[kind] || [500, 0.5]; const [b, , t] = burst(f, 1.1, p, d, 0, "bandpass", d * 0.35); b.frequency.linearRampToValueAtTime(f * 1.5, t + d); burst(kind === "glass" ? 900 : 260, 4, 0.8, 0.07, d + 0.02); if (kind === "glass") { burst(2600, 9, 0.25, 0.14, d + 0.02); for (let i = 0; i < 3; i++) burst(3100, 12, 0.10, 0.05, d * (0.2 + i * 0.25)); } },
    thud: () => { burst(130, 1, 0.9, 0.16, 0, "lowpass"); burst(700, 0.6, 0.16, 0.2); }, rustle: () => { for (let i = 0; i < 5; i++) burst(3200 + Math.random() * 2600, 1, 0.16, 0.05, i * 0.05); },
    // 物を置く音：置いた面と、物の重さで変わる
    put: (soft = false, floor = "wood", heavy = 0.3) => { if (soft) { burst(260, 1, 0.45, 0.09, 0, "lowpass"); return; } const [f, q, p] = { tatami: [420, 1, 0.5], deck: [520, 3, 0.7], board: [560, 3, 0.7], tile: [1500, 5, 0.6], earth: [900, 2, 0.6] }[floor] || [900, 4, 0.5]; burst(f, q, p * (0.6 + heavy), 0.05); tone(210 - heavy * 90, 0.14 + heavy * 0.12, 0.07); },
    pick: () => burst(1300, 1, 0.2, 0.04), click: () => { burst(2700, 3, 0.45, 0.02); burst(1500, 3, 0.3, 0.025, 0.05); }, squeak: () => { tone(900, 0.06, 0.12, 0, "triangle", 1500, 0.02); tone(1300, 0.05, 0.1, 0.14, "triangle", 950, 0.02); }, wobble: () => { for (let i = 0; i < 4; i++) burst(300, 4, 0.5 / (i + 1), 0.05, i * 0.3); },
    bell: n => { for (let i = 0; i < n; i++) { const t = i * 1.6; for (const [k, p, d] of [[1, 0.42, 2.6], [2.76, 0.16, 1.4], [5.4, 0.08, 0.7], [0.5, 0.14, 2.8]]) tone(392 * k, p, d, t); burst(1800, 3, 0.35, 0.02, t); } out(n * 1.6 + 5); }, tick: v => { burst(v ? 2300 : 1900, 9, 0.16, 0.012); burst(500, 5, 0.12, 0.02); },
    furin: (p = 1) => { const f = 2350 + Math.random() * 240; for (const [k, v, d] of [[1, 0.24, 1.7], [2.42, 0.12, 1.0], [3.9, 0.06, 0.6]]) tone(f * k, v * p, d); },
    pour: (s = 1.5) => { const [b, , t] = burst(900, 2.5, 0.45, s, 0, "bandpass", 0.15); b.frequency.linearRampToValueAtTime(2100, t + s); }, sip: () => burst(2500, 1.6, 0.18, 0.32, 0, "bandpass", 0.12), eat: () => { for (let i = 0; i < 3; i++) burst(1100, 1.4, 0.2, 0.06, i * 0.16); },
    chin: () => { tone(1250, 0.2, 0.5); tone(1580, 0.14, 0.4); burst(700, 3, 0.4, 0.04); }, dial: n => { burst(1500, 1, 0.12, 0.3); for (let i = 0; i < n; i++) burst(2100, 5, 0.4, 0.015, 0.45 + i * 0.09); },
    flush: () => { const [b, , t] = burst(700, 0.7, 1.1, 5.2, 0.1, "bandpass", 0.5); b.frequency.linearRampToValueAtTime(260, t + 5); burst(160, 1, 0.9, 4, 0.3, "lowpass", 0.6); }, drip: () => { tone(1100 + Math.random() * 500, 0.10, 0.09, 0, "sine", 2400, 0.002); }, plop: () => tone(330, 0.3, 0.16, 0, "sine", 900, 0.004), creak: () => { tone(210 + Math.random() * 90, 0.045, 0.2, 0, "sawtooth", 160, 0.05); burst(620, 9, 0.14, 0.14, 0.02, "bandpass", 0.04); }, spark: () => { for (let i = 0; i < 4; i++) burst(3800, 4, 0.35, 0.015, i * 0.11); burst(300, 0.8, 0.7, 0.25, 0.46, "lowpass", 0.05); },
    // 足音：畳・板・タイル・土間・縁側で違う。走ると大きい
    step: (floor, k = 1) => { const s = { tatami: [150, 0.8, 0.42, 0.10], board: [190, 1.6, 0.6, 0.07], deck: [230, 2, 0.75, 0.08], tile: [900, 1.5, 0.34, 0.05], earth: [1100, 1, 0.42, 0.06] }[floor] || [150, 0.9, 0.4, 0.08]; burst(s[0] * (0.92 + Math.random() * 0.16), s[1], s[2] * k, s[3], 0, floor === "tile" || floor === "earth" ? "bandpass" : "lowpass"); if (floor === "tatami") burst(2600, 0.7, 0.045 * k, 0.09, 0.015); else if (floor === "earth") burst(420, 2, 0.4 * k, 0.05, 0.05); else tone(88, 0.12 * k, 0.07); }
  }),
    // 鳴り続ける音。0 で止める
    loop(id, value, build) { const key = kit.key + ":" + id; try { let l = loops.get(key); if (!l) { if (value <= 0 || level <= 0) return; const c = context(), gain = c.createGain(); gain.gain.value = 0; gain.connect(out()); l = { gain, stop: build(c, gain), kit, value }; loops.set(key, l); } l.value = value; l.gain.gain.setTargetAtTime(value, ctx.currentTime, 0.25); if (value <= 0) { loops.delete(key); setTimeout(() => { try { l.stop?.(); l.gain.disconnect(); } catch { /* もう止まっている */ } }, 1400); } } catch (error) { console.warn("[レトロTV] 音を鳴らせませんでした。", error); } },
    hum(id, v, type, f, q = 0.7, wobble = 0) { this.loop(id, v, (c, o) => { const s = noise(), b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; let w = null; if (wobble) { w = c.createOscillator(); const g = c.createGain(); w.frequency.value = wobble; g.gain.value = f * 0.25; w.connect(g).connect(b.frequency); w.start(); } s.connect(b).connect(o); s.start(); return () => { s.stop(); w?.stop(); }; }); },
    fan(v) { this.hum("fan", v * 0.28, "lowpass", 420); }, water(v) { this.hum("water", v * 0.5, "bandpass", 1700, 0.5, 3.1); }, gas(v) { this.hum("gas", v * 0.22, "bandpass", 520, 0.6); }, boil(v) { this.hum("boil", v * 0.3, "bandpass", 340, 1.4, 7); },
    whistle(v) { this.loop("whistle", v * 0.12, (c, o) => { const a = c.createOscillator(), b = c.createOscillator(); a.frequency.value = 2050; b.frequency.value = 2075; a.connect(o); b.connect(o); a.start(); b.start(); return () => { a.stop(); b.stop(); }; }); },
    mains(v) { this.loop("mains", v * 0.05, (c, o) => { const a = c.createOscillator(), b = c.createBiquadFilter(); a.type = "sawtooth"; a.frequency.value = 100; b.type = "lowpass"; b.frequency.value = 380; a.connect(b).connect(o); a.start(); return () => a.stop(); }); },
    dialTone(on) { this.loop("tone", on ? 0.09 : 0, (c, o) => { const s = c.createOscillator(); s.frequency.value = 400; s.connect(o); s.start(); return () => s.stop(); }); },
    // ラジオ：局0＝ピアノの小曲、1＝お囃子ふう、2＝時報、間は雑音。曲はその場で作るので、毎回少し違う
    radio(on, station = 0, volume = 1) {
      this.loop("radio", 0); if (!on) return; this.loop("radio", volume * 1.7, (c, o) => {
        const box = c.createBiquadFilter(), cut = c.createBiquadFilter(), hiss = noise(), h = c.createGain(); box.type = "bandpass"; box.frequency.value = 1250; box.Q.value = 0.55; cut.type = "lowpass"; cut.frequency.value = 3600; box.connect(cut).connect(o); h.gain.value = 0.012; hiss.connect(h).connect(box); hiss.start(); h.gain.setValueAtTime(0.25, c.currentTime); h.gain.exponentialRampToValueAtTime(0.012, c.currentTime + 0.5);
        let beat = 0, note = 4; const scales = [[262, 294, 330, 392, 440, 523, 587, 659], [294, 311, 392, 440, 466, 587, 622, 784]], chords = [[131, 196, 330], [110, 165, 262], [87, 131, 220], [98, 147, 247]];
        const step = () => { const b = beat++; if (station === 2) { const s = new Date().getSeconds(); if (s % 10 >= 7) tone(440, 0.3, 0.1, 0, "sine", 440, 0.005, box); else if (s % 10 === 0) tone(880, 0.35, 0.8, 0, "sine", 880, 0.005, box); else burst(2400, 6, 0.03, 0.02, 0, "bandpass", 0.002, box); return; }
          const sc = scales[station], rest = Math.random(); if (station === 0) { if (b % 8 === 0) chords[(b / 8 | 0) % 4].forEach((f, i) => tone(f, 0.12, 2.2, i * 0.03, "triangle", f, 0.01, box)); if (b % 2 === 0 ? rest < 0.85 : rest < 0.3) { note = Math.max(0, Math.min(7, note + (Math.random() * 5 | 0) - 2)); tone(sc[note], 0.24, 0.9, 0, "triangle", sc[note], 0.008, box); } }
          else { if (b % 4 === 0) tone(82, 0.5, 0.2, 0, "sine", 55, 0.003, box); if ([2, 3, 6].includes(b % 8)) tone(760, 0.12, 0.05, 0, "square", 700, 0.002, box); if (rest < 0.7) { note = Math.max(0, Math.min(7, note + (Math.random() * 5 | 0) - 2)); tone(sc[note] * 2, 0.10, 0.28, 0, "sine", sc[note] * 2.01, 0.02, box); } } };
        const timer = setInterval(step, station === 2 ? 1000 : station ? 210 : 330); return () => { clearInterval(timer); hiss.stop(); };
      });
    }
  };
  kit.key = "k" + (makeKit.n = (makeKit.n || 0) + 1); kit.sleep = now => { if (voice && now > voice.until && ![...loops.values()].some(l => l.kit === kit)) { voice.end(); voice = kit.voice = null; } }; return kit;
}

export const audio = {
  setHouse(h) { house = h; for (const p of house.portals) p.openNow = p.open; }, doorsMoved() { for (const p of house.portals) p.openNow = p.open; },
  setLevel(v) { level = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); if (wet) wet.gain.setTargetAtTime(v * 1.4, ctx.currentTime, 0.05); }, get level() { return level; }, start() { context(); }, get running() { return ctx?.state === "running"; },
  // その物・その場所で鳴る音の道具。room：部屋を決めておきたいとき（外は "out"）
  at(target, room = null) { if (Array.isArray(target) || target.isVector3) { const p = Array.isArray(target) ? new Vector3(...target) : target.clone(); const k = makeKit(p, room); kits.set(k, k); return k; } if (!kits.has(target)) kits.set(target, makeKit(target, room)); return kits.get(target); },
  // ある場所の音が、耳にどれだけの大きさで届くか（YouTube の音量に使う。2m の所を 1 とする）
  heard(p, room) { if (!house) return 1; const w = route(room, earRoom, p), g = 12 / (12 + 1.1 * Math.max(0, w.dist - 12)); return Math.min(1.25, Math.pow(w.gain * g / 0.54 * (w.cut < 3000 ? 0.55 + 0.45 * w.cut / 3000 : 1), 0.7)); },
  // 毎コマ：耳の位置と向きを合わせる
  listen(camera, roomId, dt) {
    camera.getWorldPosition(ear); camera.getWorldDirection(fwd); up.set(0, 1, 0).applyQuaternion(camera.quaternion); const moved = roomId && roomId !== earRoom; if (moved) earRoom = roomId; if (!ctx || ctx.state !== "running") return; const l = ctx.listener, t = ctx.currentTime;
    if (l.positionX) { const s = (p, v) => p.setTargetAtTime(v, t, 0.02); s(l.positionX, ear.x); s(l.positionY, ear.y); s(l.positionZ, ear.z); s(l.forwardX, fwd.x); s(l.forwardY, fwd.y); s(l.forwardZ, fwd.z); s(l.upX, up.x); s(l.upY, up.y); s(l.upZ, up.z); } else { l.setPosition(ear.x, ear.y, ear.z); l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
    if (moved) { reverb(earRoom); for (const [id, r] of rooms) r.out.gain.setTargetAtTime(id === earRoom ? 1 : 0, t, 0.12); }
    this.clock = (this.clock || 0) + dt; if (this.clock < 0.05 && !moved) return; this.clock = 0; for (const [key, k] of kits) { k.voice?.update(); k.sleep(t); if (!k.voice && key === k) kits.delete(key); }
  },
  // ── 外の音 ── kind：birds / crickets / cicada / waves / town / none、rain：雨、wind：風の強さ
  outside(kind, rain, snow) {
    const S = this.spots ||= { left: this.at([-40, 14, -60], "out"), mid: this.at([30, 8, -70], "out"), right: this.at([95, 16, -55], "out"), eaveL: this.at([0, 2, -22], "out"), eaveR: this.at([52, 2, -22], "out"), front: this.at([105, 6, 46], "out"), roof: this.at([37, 40, 30], "roof") };
    for (const [n, k] of Object.entries(S)) { if (n === "roof") k.hum("rain", rain * 0.12, "lowpass", 900); else if (n.startsWith("eave") || n === "front") { k.loop("rain", rain * 0.75, (c, o) => { const s = noise(), b = c.createBiquadFilter(), l = c.createBiquadFilter(); b.type = "highpass"; b.frequency.value = 900; l.type = "lowpass"; l.frequency.value = 7200; s.connect(b).connect(l).connect(o); s.start(); const d = setInterval(() => k.drip(), 420); return () => { clearInterval(d); s.stop(); }; }); } }
    const table = { birds: ["left", "mid", "right"], crickets: ["left", "eaveL", "eaveR", "right"], cicada: ["left", "right"], waves: ["mid", "left"], town: ["mid", "front"] };
    for (const [n, k] of Object.entries(S)) for (const [id, list] of Object.entries(table)) k.loop(id, kind === id && list.includes(n) ? { birds: 2.4, crickets: 0.9, cicada: 0.55, waves: 2.2, town: 1.3 }[id] : 0, (c, o) => {
      if (id === "waves") { const s = noise(), b = c.createBiquadFilter(), g = c.createGain(), w = c.createOscillator(), q = c.createGain(); b.type = "lowpass"; b.frequency.value = 900; g.gain.value = 0.55; w.frequency.value = n === "mid" ? 0.11 : 0.083; q.gain.value = 0.4; w.connect(q).connect(g.gain); s.connect(b).connect(g).connect(o); s.start(); w.start(); return () => { s.stop(); w.stop(); }; }
      if (id === "cicada") { const s = noise(), b = c.createBiquadFilter(), g = c.createGain(), w = c.createOscillator(), q = c.createGain(); b.type = "bandpass"; b.frequency.value = n === "left" ? 4700 : 4200; b.Q.value = 5; w.type = "square"; w.frequency.value = n === "left" ? 38 : 33; q.gain.value = 0.5; g.gain.value = 0.5; w.connect(q).connect(g.gain); s.connect(b).connect(g).connect(o); s.start(); w.start(); return () => { s.stop(); w.stop(); }; }
      if (id === "town") { const s = noise(), b = c.createBiquadFilter(); b.type = "lowpass"; b.frequency.value = 260; s.connect(b).connect(o); s.start(); return () => s.stop(); }
      const sing = () => { if (id === "birds") { const f = 2600 + Math.random() * 1900, m = 2 + Math.random() * 4 | 0; for (let i = 0; i < m; i++) k.tone(f * (0.9 + Math.random() * 0.25), 0.09, 0.08, i * 0.13, "sine", f * (1.1 + Math.random() * 0.3), 0.01, o); } else { const f = 4100 + Math.random() * 500; for (let i = 0; i < 9; i++) k.tone(f, 0.05, 0.035, i * 0.055, "sine", f, 0.006, o); } };
      const timer = setInterval(() => { if (Math.random() < 0.45) sing(); }, id === "birds" ? 1900 + Math.random() * 900 : 900 + Math.random() * 300); return () => clearInterval(timer);
    });
  }
};
// ブラウザーは、ページを一度も操作していないと音を止めたままにする。最初の操作で鳴らし直す
for (const name of ["pointerdown", "keydown"]) addEventListener(name, () => { if (ctx && ctx.state !== "running") ctx.resume().catch(() => {}); }, { passive: true });
