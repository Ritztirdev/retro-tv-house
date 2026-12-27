// 一人称で歩く。床の高さ、壁・家具・閉じた戸への当たり、段差、しゃがむ・座る、足音の間隔。
// GitHub の three-mesh-bvh の例（三角形ごとに当てる）や three-player-controller とも比べたが、この家は箱の形だけなので、
// 「丸い体と箱」の当たり判定で足りる。軽く、角でも引っかからずにすべる。
import { ROOM, roomAt } from "./plan.js";

export const EYE = { stand: 15.3, crouch: 8.6, sit: 8.0 }, BODY = 1.7;
export function makeWalker(house) {
  const w = { x: 0, z: 0, feet: 0, eye: EYE.stand, high: EYE.stand, vx: 0, vz: 0, pose: "stand", stride: 0, bob: 0, room: "cha", onStep: null };
  const floorAt = (x, z) => { const r = roomAt(x, z); if (!r) return w.feet; if (r.id === "gen" && x > r.doma) return r.domaY; if (r.id === "gen" && x > r.doma - 0.2) return r.domaY; return r.id === "toko" || r.id.startsWith("oshi") ? 0 : r.y; };
  // 箱から押し出す。step までの段は乗り越える
  function push(p) {
    for (let n = 0; n < 4; n++) { let hit = false; for (const b of house.blocks) { if (b.owner && !b.owner.root.visible || b.y1 < w.feet + 2.9 || b.y0 > w.feet + 16.5) continue; const cx = Math.min(b.x1, Math.max(b.x0, p.x)), cz = Math.min(b.z1, Math.max(b.z0, p.z)); let dx = p.x - cx, dz = p.z - cz; const d = Math.hypot(dx, dz); if (d >= BODY) continue; hit = true; if (d > 1e-4) { p.x = cx + dx / d * BODY; p.z = cz + dz / d * BODY; } else { const e = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z], k = e.indexOf(Math.min(...e)); if (k === 0) p.x = b.x0 - BODY; else if (k === 1) p.x = b.x1 + BODY; else if (k === 2) p.z = b.z0 - BODY; else p.z = b.z1 + BODY; } } if (!hit) break; } return p;
  }
  Object.defineProperties(w, { floor: { get() { const r = ROOM[w.room]; return r.id === "gen" && w.x > r.doma - 0.3 ? "earth" : r.floor; } }, sway: { get() { return Math.sin(w.stride / 6.6 * Math.PI) * w.bob; } } });
  return Object.assign(w, {
    floorAt, push,
    // その場所に立たせる。家具の中なら、近くの空いた所へずらす
    put(x, z, pose = "stand") { const p = push({ x, z }); if (!roomAt(p.x, p.z)) { p.x = ROOM.cha.cx + 8; p.z = ROOM.cha.cz + 8; } w.x = p.x; w.z = p.z; w.vx = w.vz = 0; w.pose = pose; w.feet = floorAt(w.x, w.z); w.high = w.eye = EYE[pose]; w.room = roomAt(w.x, w.z)?.id || w.room; },
    // forward・side：-1〜1、yaw：向き
    step(dt, forward, side, yaw, run) {
      const len = Math.hypot(forward, side), k = len > 1 ? 1 / len : 1, speed = (w.pose === "crouch" ? 6.5 : run ? 27 : 14.5) * (forward < 0 ? 0.75 : 1); if (len > 0.05 && w.pose === "sit") w.pose = "stand";
      const tx = (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * k * speed, tz = (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * k * speed, a = 1 - Math.exp(-dt * (len > 0.05 ? 11 : 15)); w.vx += (tx - w.vx) * a; w.vz += (tz - w.vz) * a;
      // 速くても壁を抜けないよう、短い歩幅に刻む
      const dist = Math.hypot(w.vx, w.vz) * dt, n = Math.max(1, Math.ceil(dist / 0.8)), x0 = w.x, z0 = w.z; for (let i = 0; i < n; i++) { const p = push({ x: w.x + w.vx * dt / n, z: w.z + w.vz * dt / n }), r = roomAt(p.x, p.z); if (r && r.id !== "toko" && !r.id.startsWith("oshi")) { w.x = p.x; w.z = p.z; } }
      const went = Math.hypot(w.x - x0, w.z - z0); if (dt > 0) { const s = went / dt / Math.max(0.01, Math.hypot(w.vx, w.vz)); if (s < 0.5) { w.vx *= 0.6; w.vz *= 0.6; } }
      const f = floorAt(w.x, w.z), rise = f - w.feet; w.feet += rise * (1 - Math.exp(-dt * (rise < 0 ? 13 : 9))); w.high += (EYE[w.pose] - w.high) * (1 - Math.exp(-dt * 7)); w.eye = w.feet + w.high;
      const speedNow = went / Math.max(dt, 1e-3); w.stride += went; const stepLen = run ? 9.2 : w.pose === "crouch" ? 5 : 6.6; if (w.stride > stepLen && speedNow > 1) { w.stride = 0; w.onStep?.(w.floor, run ? 1.5 : w.pose === "crouch" ? 0.45 : 1); }
      w.bob += ((speedNow > 1 ? 1 : 0) - w.bob) * (1 - Math.exp(-dt * 8)); w.room = roomAt(w.x, w.z)?.id || w.room; w.moving = speedNow > 0.3;
    }
  });
}
