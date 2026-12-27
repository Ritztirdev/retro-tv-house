// 動きの道具：時間をかけて値を変える（tween）と、その後始末。
const running = new Set();
export const ease = { out: t => 1 - (1 - t) ** 3, in: t => t ** 3, both: t => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, line: t => t, back: t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2 };
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
// ms かけて step(0→1) を呼ぶ。終わったら解決する約束を返す
export function tween(ms, step, curve = ease.both, delay = 0) {
  return new Promise(done => running.add({ ms: calm.matches ? Math.min(ms, 60) : ms, step, curve, delay, at: 0, done }));
}
export const wait = ms => new Promise(done => setTimeout(done, ms));
export function runMotion(dt) {
  for (const m of [...running]) { m.at += dt * 1000; if (m.at < m.delay) continue; const t = Math.min(1, (m.at - m.delay) / m.ms); m.step(m.curve(t)); if (t >= 1) { running.delete(m); m.done(); } }
  return running.size > 0;
}
