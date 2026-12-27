// 空気：太陽の位置（東京・実際の日付と時刻）、天気、季節から、日の光・空・障子の明るさを1か所で決める。
// 部屋の光（light.js）と窓の外の景色（outside.js）は、どちらもここの値を使うので食い違わない。
// 窓は南向き。部屋から外を見ると、左が東、右が西。
const RAD = Math.PI / 180, LAT = 35.68 * RAD, LON = 139.77;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dayOf = d => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 864e5) + 1;
// 太陽の高さと、南から西へ測った向き（ラジアン）。minutes は日本時間の0時からの分
function sunAt(day, minutes) {
  const g = 2 * Math.PI / 365 * (day - 1 + (minutes / 60 - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const ha = ((minutes + eq + 4 * (LON - 135)) / 4 - 180) * RAD, sinEl = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(ha);
  return { el: Math.asin(sinEl), az: Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(LAT) - Math.tan(dec) * Math.cos(LAT)) };
}
function cross(day, rising) { for (let m = rising ? 200 : 1200; m > 0 && m < 1440; m += rising ? 1 : -1) if (sunAt(day, m).el > -0.0145) return m; return rising ? 360 : 1080; }
export const SEASON_DAY = { spring: 95, summer: 205, autumn: 325, winter: 25 };
export const seasonNow = (date = new Date()) => { const m = date.getMonth(); return m < 2 || m === 11 ? "winter" : m < 5 ? "spring" : m < 8 ? "summer" : "autumn"; };

// 高さごとの空の色（天頂・地平線）。値は明るさ込み
const SKY = [
  [-18, [0.004, 0.007, 0.020], [0.010, 0.014, 0.032]], [-9, [0.012, 0.022, 0.065], [0.05, 0.05, 0.10]], [-4, [0.06, 0.10, 0.24], [0.34, 0.24, 0.28]], [0, [0.13, 0.21, 0.42], [0.95, 0.52, 0.30]],
  [6, [0.20, 0.36, 0.72], [1.05, 0.78, 0.55]], [16, [0.22, 0.45, 0.95], [0.95, 1.0, 1.05]], [40, [0.20, 0.46, 1.05], [0.90, 1.05, 1.22]], [90, [0.18, 0.45, 1.08], [0.90, 1.08, 1.28]]];
const skyAt = el => { for (let i = 1; i < SKY.length; i++) if (el <= SKY[i][0]) { const [a, z0, h0] = SKY[i - 1], [b, z1, h1] = SKY[i], t = clamp((el - a) / (b - a)); return [mix(z0, z1, t), mix(h0, h1, t)]; } return SKY.at(-1).slice(1); };
const lum = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

// mode：auto か 夜明け〜夜、season：auto か 春〜冬、weather：clear / cloud / rain / snow
export function airFor({ mode = "auto", season = "auto", weather = "clear", place = "" }, date = new Date()) {
  const day = season === "auto" ? dayOf(date) : SEASON_DAY[season], rise = cross(day, true), set = cross(day, false);
  const minutes = { auto: date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60, dawn: rise - 18, morning: Math.max(rise + 110, 510), day: 715, evening: set - 38, night: 1290 }[mode] ?? 720;
  const sun = sunAt(day, minutes), deg = sun.el / RAD, cover = { clear: 0.28, cloud: 1, rain: 1, snow: 1 }[weather] ?? 0.28, dull = weather === "clear" ? 0 : 1;
  let [zenith, horizon] = skyAt(deg);
  if (dull) { const g = (lum(zenith) * 0.5 + lum(horizon) * 0.5) * (weather === "rain" ? 0.42 : weather === "snow" ? 0.85 : 0.68); zenith = [g * 0.86, g * 0.92, g]; horizon = [g * 1.04, g * 1.06, g * 1.10]; }
  const air = 1 / (Math.max(0, Math.sin(sun.el)) + 0.15 * Math.max(0.1, deg + 3.885) ** -1.253), gate = smooth(-0.8, 2.5, deg) * (1 - dull);
  let light = [Math.exp(-0.06 * air), Math.exp(-0.125 * air), Math.exp(-0.27 * air)].map(v => v * 13 * gate), el = sun.el, az = sun.az, moon = 0;
  const dark = 1 - smooth(-9, -1, deg);
  if (deg < -3) { el = 38 * RAD; az = -28 * RAD; moon = dark * (1 - dull * 0.85); light = [0.10, 0.13, 0.20].map(v => v * moon); }
  if (place === "space") { zenith = [0.002, 0.002, 0.004]; horizon = [0.002, 0.002, 0.004]; light = [12, 12, 12.5]; el = 24 * RAD; az = -40 * RAD; moon = 0; }
  const dir = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
  // 縁側の障子に届く光：空と地面の照り返し（軒で狭くなる）＋日の光
  const skyE = mix(zenith, horizon, 0.62).map(v => v * 1.35), groundE = zenith.map((v, i) => (v * 2.2 + light[i] * Math.max(0, dir[1]) * 0.8) * 0.16), diffuse = skyE.map((v, i) => v + groundE[i]);
  return { season: season === "auto" ? seasonNow(date) : season, weather, minutes, elevation: deg, dir, light, moon, dark, zenith, horizon, cover, dull, diffuse, onPaper: Math.max(0, -dir[2]), rise, set };
}
const blendKeys = ["dir", "light", "zenith", "horizon", "diffuse"], blendNumbers = ["elevation", "moon", "dark", "cover", "dull", "onPaper"];
export function blendAir(a, b, t) { const r = { ...b }; for (const k of blendKeys) r[k] = mix(a[k], b[k], t); for (const k of blendNumbers) r[k] = a[k] + (b[k] - a[k]) * t; const l = Math.hypot(...r.dir) || 1; r.dir = r.dir.map(v => v / l); return r; }
export { lum, clamp, smooth, mix };
