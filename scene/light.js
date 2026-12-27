// 家の光。光源は、日の光・窓（障子か外の空、すりガラス）・部屋ごとの照明・豆球・テレビ・こたつだけ。
// 壁や畳ではね返った光は、家じゅうに半間おきに並べた363個の点で受け止めて計算する（LightProbeGridWebGL）。
// ふつうに混ぜると壁の向こうの光がにじむので、読み出すときに、その面のある部屋の点だけを使う（下の ROOM_GLSL）。
// 影は必ずこの計算より先に描く（stage.js の drawShadows）。順番が逆だと、日の光が屋根をすり抜ける。
import { DirectionalLight, AmbientLight, SpotLight, PointLight, Color, Vector3, Box3, LightProbeGridWebGL, HalfFloatType, ShaderMaterial, Mesh, PlaneGeometry, Scene, OrthographicCamera, NoBlending, CubeCamera, WebGLCubeRenderTarget, PMREMGenerator, LinearMipmapLinearFilter, ShaderChunk, MeshStandardMaterial } from "../lib/three.js";
import { lum, clamp, smooth } from "./air.js";
import { ROOMS, ROOM, GRID, K, gx, gz, PLAN, TOP, cellRoom, roomAt } from "./plan.js";

const N = ROOMS.length, f = v => v.toFixed(3), swap = (chunk, a, b) => { if (!ShaderChunk[chunk].includes(a)) throw new Error("three.js の版が違います：" + chunk); ShaderChunk[chunk] = ShaderChunk[chunk].replace(a, b); };
// 映り込み用の絵は「つや」だけに使う（ざらついた面の明るさは反射光の計算が受け持つので、二重に足さない）。木や紙のにぶいつやは、物どうしで隠れる分だけ弱める
swap("lights_fragment_maps", "irradiance += getIBLIrradiance( geometryNormal );", "");
swap("lights_fragment_maps", "vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );", "vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * mix( 1.0, 0.18, smoothstep( 0.2, 0.55, material.roughness ) );");
const ROOM_GLSL = `
const vec4 ROOM_BOX[${N}]=vec4[${N}](${ROOMS.map(r => `vec4(${[r.x0, r.z0, r.x1, r.z1].map(f)})`).join(",")});
uniform vec3 lampAt[${N}]; uniform vec3 lampColor[${N}]; uniform int bulbRoom;
int roomOf(vec3 p){ for(int i=0;i<${N};i++){ vec4 b=ROOM_BOX[i]; if(p.x>=b.x&&p.x<b.z&&p.z>=b.y&&p.z<b.w) return i; } return -1; }`;
// 窓は大きな面の光なので、すぐそばで明るくなりすぎない減り方にする（decay が 2.5 の光だけ）
swap("lights_pars_begin", "float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );", "float distanceFalloff = decayExponent > 2.3 ? 1.0 / ( lightDistance * lightDistance + 30.0 ) : 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );");
swap("lights_pars_begin", "float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );", "float spotAttenuation = spotLight.decay > 2.3 ? smoothstep( 0.0, 0.1, angleCos ) * ( angleCos * 0.8 + 0.2 ) : getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );");
// 窓の光の影は広角なので、端ほどぼかしを広げ、描ける範囲の境目ではなだらかに消す
swap("lights_fragment_begin", "getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] )", "getSpotShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ], spotLight.decay > 2.3 )");
swap("shadowmap_pars_fragment", "#if NUM_SUN_LIGHT_SHADOWS > 0\n\t\tfloat getSunShadow(", `#if defined( SHADOWMAP_TYPE_PCF )
  float getSpotShadow( sampler2DShadow shadowMap, vec2 mapSize, float intensity, float bias, float radius, vec4 coord, bool wide ){
    float v=1.;
    if(!wide) v=getShadow(shadowMap,mapSize,intensity,bias,radius,coord);
    else { vec2 e=abs(coord.xy/coord.w*2.-1.); float edge=max(e.x,e.y);
      if(coord.w>0.&&edge<1.){ float r=radius*min(6.,1.+dot(e,e)*9.); v=mix((getShadow(shadowMap,mapSize,intensity,bias,r,coord)+getShadow(shadowMap,mapSize,intensity,bias,r*.55,coord))*.5,1.,smoothstep(.55,.97,edge)); } }
    return v; }
  #endif
  #if NUM_SUN_LIGHT_SHADOWS > 0\n\t\tfloat getSunShadow(`);
ShaderChunk.lights_pars_begin = ROOM_GLSL + ShaderChunk.lights_pars_begin;
// 縁側と外は空の明るさ、部屋の中はその部屋の照明（影なし。いま居る部屋の照明だけは影つきの光で別に照らす）
swap("lights_fragment_begin", "vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );", `vec3 housePos=((vec4(geometryPosition,1.)-viewMatrix[3])*viewMatrix).xyz; int houseRoom=roomOf(housePos+inverseTransformDirection(geometryNormal,viewMatrix)*.7);
  vec3 irradiance=houseRoom<1?getAmbientLightIrradiance(ambientLightColor):vec3(0.);
  if(houseRoom>0&&houseRoom!=bulbRoom){ vec3 lc=lampColor[houseRoom]; if(lc.x+lc.y>0.){ vec3 toLamp=(viewMatrix*vec4(lampAt[houseRoom],1.)).xyz-geometryPosition; directLight.color=lc/(dot(toLamp,toLamp)+3.); directLight.direction=normalize(toLamp); directLight.visible=true; RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); } }`);
swap("lightprobes_pars_fragment", "bool isInsideLightProbeGrid( vec3 worldPos, vec3 worldNormal, vec3 probesMin, vec3 probesMax, vec3 probesResolution ) {", "bool isInsideLightProbeGrid( vec3 worldPos, vec3 worldNormal, vec3 probesMin, vec3 probesMax, vec3 probesResolution ) { return roomOf(worldPos+worldNormal*.7)>=0;");
swap("lightprobes_pars_fragment", "vec3 uvw = clamp( ( samplePos - probesMin ) / gridRange, 0.5 / res, 1.0 - 0.5 / res );", "vec4 box=ROOM_BOX[max(0,roomOf(worldPos+worldNormal*.7))]; vec3 uvw = clamp( ( samplePos - probesMin ) / gridRange, vec3((box.x-probesMin.x)/gridRange.x,0.,(box.y-probesMin.z)/gridRange.z)+0.5 / res, vec3((box.z-probesMin.x)/gridRange.x,1.,(box.w-probesMin.z)/gridRange.z) - 0.5 / res );");
const shared = { lampAt: { value: ROOMS.map(r => new Vector3(r.cx, r.lamp || 0, r.cz)) }, lampColor: { value: ROOMS.map(() => new Vector3()) }, bulbRoom: { value: -1 } };
MeshStandardMaterial.prototype.onBeforeCompile = function (s) { Object.assign(s.uniforms, shared); };

export const SHOW = 0.95; // 窓の外と障子の見た目の明るさ（1 で計算どおり。まぶしすぎないよう、わずかに抑える）
const FILL = 5.4, BOUNCE = 1.9; // 窓明かりの強さ。壁や天井で何度も跳ね返る分（計算は2回まで）を足して、目に近い見え方にする。BOUNCE は反射光だけに掛ける分

export function makeLight(world, renderer, house, quality) {
  const { scene } = world, idx = id => ROOMS.findIndex(r => r.id === id), en = idx("en");
  const sun = new DirectionalLight("#fff", 0); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 5, far: 260 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 1.4; sun.target.position.set(37, 6, 26); scene.add(sun, sun.target);
  // 窓：茶の間と座敷を2つずつに分けた面の光。戸の開き具合で、それぞれ障子の色か外の空の色になる
  const panes = house.PANES.map(([a, b], i) => { const s = new SpotLight("#fff", 0, 0, 1.38, 1, 2.5), x = (a + b) / 2, c = i < 2 ? ROOM.cha.cx : ROOM.za.cx; s.position.set(x, 10.5, PLAN.Z0 + 0.75); s.target.position.set(x + (c - x) * 0.4, 6, 22); s.castShadow = true; s.shadow.radius = 9; s.shadow.bias = -0.003; s.shadow.normalBias = 0.16; s.wide = true; s.shadow.camera.near = 0.2; s.shadow.camera.far = 60; s.area = (b - a) * PLAN.HEAD; scene.add(s, s.target); return s; });
  const bulb = new PointLight("#fff", 0, 0, 2); bulb.castShadow = true; bulb.position.set(...PLAN.lamp); bulb.shadow.bias = -0.002; bulb.shadow.normalBias = 0.07; bulb.shadow.radius = 4; bulb.shadow.camera.near = 1.7; bulb.shadow.camera.far = 60; scene.add(bulb);
  const tv = new SpotLight("#fff", 0, 0, 1.30, 0.9, 2); tv.position.set(...PLAN.screen); tv.position.z += 0.35; tv.target.position.set(PLAN.screen[0], PLAN.screen[1] - 1.2, 14); tv.castShadow = true; tv.shadow.radius = 9; tv.shadow.bias = -0.002; tv.shadow.normalBias = 0.05; tv.shadow.camera.near = 0.25; tv.shadow.camera.far = 50; scene.add(tv, tv.target);
  const heat = new PointLight("#ff4a14", 0, 9, 2); scene.add(heat); const porch = new AmbientLight("#fff", 0); scene.add(porch);
  const all = [porch, sun, ...panes, bulb, tv, heat];
  let shadowSize = 0; function setShadows(q) { const s = q === "high" ? 2048 : q === "light" ? 512 : 1024; if (s === shadowSize) return; shadowSize = s; for (const l of all) if (l.castShadow) { const k = l === sun ? Math.min(4096, s * 4) : l === bulb || l.wide ? s / 2 : s; l.shadow.mapSize.set(k, k); l.shadow.map?.dispose(); l.shadow.map = null; } }

  // ── はね返りの光 ──
  const { nx, ny, nz, a0, b0 } = GRID, count = nx * ny * nz, mid = new Vector3(gx(a0 + nx / 2), TOP / 2, gz(b0 + nz / 2)), grid = () => { const g = new LightProbeGridWebGL(nx * K, TOP, nz * K, nx, ny, nz); g.position.copy(mid); g.updateBoundingBox(); g._ensureTextures(); renderer.initRenderTarget(g._renderTarget); return g; };
  const basis = { dayA: grid(), dayB: grid(), lamp: grid(), tv: grid() }, shown = grid(); scene.add(shown);
  const cellsOf = new Map(); for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const r = cellRoom(i, k); if (r < 0) continue; if (!cellsOf.has(r)) cellsOf.set(r, []); for (let y = 0; y < ny; y++) cellsOf.get(r).push(i + k * nx + y * nx * nz); }
  // つながっている部屋（反射光の計算と、見える部屋の割り出しに使う）
  const near = ROOMS.map((r, i) => new Set([i])); for (const p of house.portals) { const a = idx(p.a), b = idx(p.b); if (a >= 0 && b >= 0) { near[a].add(b); near[b].add(a); } }
  const target = shown._renderTarget, cellW = Array.from({ length: nx * nz }, () => new Vector3()), U = { a: { value: basis.dayA.texture }, b: { value: basis.dayB.texture }, c: { value: basis.lamp.texture }, d: { value: basis.tv.texture }, wa: { value: 1 }, wb: { value: 0 }, wd: { value: new Vector3() }, cell: { value: cellW }, z: { value: 0 } };
  const mixer = new ShaderMaterial({ uniforms: U, vertexShader: "void main(){ gl_Position=vec4(position.xy,0.,1.); }", blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
    // 9つの係数が、赤緑青をまたいで詰めてある。面の番号から、どの色の値かを割り出して重みをかける。照明の重みは、ます目のある部屋ごとに違う
    fragmentShader: `precision highp float; precision highp sampler3D; uniform sampler3D a,b,c,d; uniform float wa,wb; uniform vec3 wd,cell[${nx * nz}]; uniform float z; const int PAD=${nz + 2};
    void main(){ ivec3 p=ivec3(int(gl_FragCoord.x),int(gl_FragCoord.y),int(z)); int t=int(z)/PAD, iz=clamp(int(z)%PAD-1,0,${nz - 1}); ivec4 k=(ivec4(0,1,2,3)+t*4)%3; vec3 wc=cell[p.x+iz*${nx}];
      #define PICK(Q) vec4(Q[k.x],Q[k.y],Q[k.z],Q[k.w])
      gl_FragColor=texelFetch(a,p,0)*wa+texelFetch(b,p,0)*wb+texelFetch(c,p,0)*PICK(wc)+texelFetch(d,p,0)*PICK(wd); }` });
  const quad = new Mesh(new PlaneGeometry(2, 2), mixer), flat = new Scene(), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; flat.add(quad);
  function compose() { for (let z = 0; z < target.depth; z++) { U.z.value = z; renderer.setRenderTarget(target, z); renderer.render(flat, eye); } renderer.setRenderTarget(null); }

  // 計算の順番待ち。戸を開けたり日の光が変わったりするたびに、関係する部屋の分だけ、少しずつ（1コマに数個）計算する
  let front = "dayA", fadeDay = 1, job = null, here = idx("cha"); const todo = new Map(), done = new Set(), fresh = new Set(ROOMS.map((r, i) => i)); let ready = false, hurry = true, perFrame = 8, pace = 4, progress = 0; // pace：1コマに使ってよい時間（ミリ秒）
  const everywhere = ROOMS.map((r, i) => i), want1 = (name, rooms) => { if (!todo.has(name)) todo.set(name, new Set()); for (const r of rooms) todo.get(name).add(r); };
  want1("day", everywhere); want1("lamp", everywhere); want1("tv", [idx("cha"), idx("za"), en]);
  const on = { day: () => [sun, porch, ...panes], lamp: () => [], tv: () => [tv] }, saved = new Map();
  function onlyThis(name) { const live = on[name](); for (const l of all) { saved.set(l, [l.intensity, l.color.clone()]); if (!live.includes(l)) l.intensity = 0; } if (name === "tv") { tv.color.setRGB(1, 1, 1); tv.intensity = 10; } for (const m of [...world.glows, ...world.dayGlows]) { saved.set(m, m.emissiveIntensity); m.emissiveIntensity = name === "day" && world.dayGlows.includes(m) ? 3 : 0; } saved.set("bulb", shared.bulbRoom.value); shared.bulbRoom.value = -1; shared.lampColor.value.forEach((v, i) => { saved.set(v, v.clone()); v.setScalar(name === "lamp" && ROOMS[i].lamp ? 100 : 0); }); }
  function restore() { for (const l of all) { const [i, c] = saved.get(l); l.intensity = i; l.color.copy(c); } for (const m of [...world.glows, ...world.dayGlows]) m.emissiveIntensity = saved.get(m); shared.bulbRoom.value = saved.get("bulb"); for (const v of shared.lampColor.value) v.copy(saved.get(v)); }
  const region = new Box3(); function copyGrid(from, to) { const t = from._renderTarget; region.min.set(0, 0, 0); region.max.set(t.width, t.height, t.depth); renderer.initRenderTarget(t); renderer.initRenderTarget(to._renderTarget); renderer.copyTextureToTexture(t.texture, to._renderTarget.texture, region); }
  function bakeSome() {
    if (!job) {
      const name = ["day", "lamp", "tv"].find(n => todo.has(n) && (ready || !done.has(n))) || [...todo.keys()][0]; if (!name || (name === "day" && fadeDay < 1)) return false; let rooms = [...todo.get(name)]; todo.delete(name);
      // 開いた直後は、いる部屋だけを先に済ませて入れるようにする。隣の部屋、残りの部屋の順にあとから計算する
      if (fresh.size) for (const first of [rooms.filter(i => i === here), rooms.filter(i => near[here].has(i))]) if (first.length && first.length < rooms.length) { todo.set(name, new Set(rooms.filter(i => !first.includes(i)))); rooms = first; break; }
      const at = ROOMS[here], far = i => Math.hypot(ROOMS[i].cx - at.cx, ROOMS[i].cz - at.cz); rooms.sort((a, b) => far(a) - far(b));
      const g = name === "day" ? basis[front === "dayA" ? "dayB" : "dayA"] : basis[name]; if (name === "day" && done.has("day") && rooms.length < N) copyGrid(basis[front], g); job = { name, grid: g, pass: 0, at: 0, begin: true, rooms, list: rooms.flatMap(r => (cellsOf.get(r) || []).map(c => [c, r])) };
    }
    const keep = scene.environment; onlyThis(job.name); scene.environment = null; scene.remove(shown); scene.add(job.grid);
    try { let left = perFrame; while (left > 0 && job.at < job.list.length) { const r = job.list[job.at][1]; world.only(new Set([...near[r]].map(i => ROOMS[i].id)), () => { while (left > 0 && job.at < job.list.length && job.list[job.at][1] === r) { job.grid.bake(renderer, scene, { cubemapSize: 8, near: 0.15, far: 90, start: job.list[job.at][0], count: 1, pass: job.pass, begin: job.begin, updateShadows: false }); job.begin = false; job.at++; left--; } }); } } finally { scene.remove(job.grid); scene.add(shown); scene.environment = keep; restore(); }
    if (!ready) progress = Math.min(1, ((job.name === "day" ? 0 : job.name === "lamp" ? 2 : 4) + job.pass + job.at / job.list.length) / 6);
    if (job.at >= job.list.length) { job.at = 0; job.begin = true; job.pass++; if (job.pass > 1) { done.add(job.name); if (job.name === "day") { for (const i of job.rooms) fresh.delete(i); front = front === "dayA" ? "dayB" : "dayA"; fadeDay = ready ? 0 : 1; } job = null; dirty = true; } }
    return true;
  }

  // ── つやに映る部屋 ──
  const cubeTarget = new WebGLCubeRenderTarget(128, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }), cube = new CubeCamera(0.3, 3200, cubeTarget); cube.layers.enable(1); cube.position.set(ROOM.cha.cx - 2, 9.5, 13); scene.add(cube);
  const pmrem = new PMREMGenerator(renderer); let envMap = null, envDue = true, envAt = 0, dirty = true, exposure = 1, want = 1;
  function reflect() { const old = envMap, hide = scene.environment; scene.environment = null; cube.update(renderer, scene); scene.environment = hide; envMap = pmrem.fromCubemap(cubeTarget.texture); scene.environment = envMap.texture; old?.dispose(); }

  // ── 今の光の強さ ──
  const state = { air: null, open: [0, 0, 0, 0], tv: [0, 0, 0], heat: 0 }, lamps = ROOMS.map(() => [0, 0]), amount = ROOMS.map(() => 0);
  const LAMP = [1, 0.80, 0.56], SMALL = [1, 0.52, 0.20], colorOf = i => LAMP.map((v, c) => v * lamps[i][0] * (ROOMS[i].power || 0) + SMALL[c] * lamps[i][1] * 7);
  function apply() {
    const a = state.air; if (!a) return;
    // 障子紙の明るさ：外から当たる光の4割が、紙の中で散って部屋へ抜ける
    const paper = a.diffuse.map((v, i) => 0.40 / Math.PI * (v * 1.5 + a.light[i] * a.onPaper * 0.55)), outside = a.zenith.map((v, i) => v * 0.42 + a.horizon[i] * 0.30 + a.light[i] * Math.max(0, a.dir[1]) * 0.028);
    sun.color.setRGB(...a.light); sun.intensity = 1; sun.position.copy(sun.target.position).addScaledVector(new Vector3(...a.dir), 130);
    panes.forEach((p, i) => { const o = state.open[i], L = paper.map((v, k) => v * (1 - o) + outside[k] * 1.7 * o); p.color.setRGB(...L); p.intensity = p.area * 1.35 * FILL * (i < 2 ? 1 : 0.8); });
    porch.color.setRGB(...a.diffuse); porch.intensity = 0.62; applyRooms(); dirty = envDue = true;
  }
  function applyRooms() {
    ROOMS.forEach((r, i) => { const c = colorOf(i); shared.lampColor.value[i].set(...c); if (i === shared.bulbRoom.value) { const k = Math.max(...c, 1e-4); bulb.color.setRGB(...c.map(v => v / k)); bulb.intensity = k > 0.01 ? k : 0; } });
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const r = cellRoom(i, k); if (r >= 0) cellW[i + k * nx].copy(shared.lampColor.value[r]).multiplyScalar(0.01); }
    const t = Math.max(...state.tv, 1e-4); tv.color.setRGB(...state.tv.map(v => v / t)); tv.intensity = t > 0.002 ? t * 13 : 0; heat.intensity = 26 * state.heat;
    // 目の慣れ：居る部屋に入る光の量から明るさを決める。となりの部屋から戸ごしに入る分も足す。暗い夜は、暗いまま少しだけ持ち上げる
    const a = state.air, pane = i => lum([panes[i].color.r, panes[i].color.g, panes[i].color.b]) * panes[i].area * 1.35 * Math.PI, sunny = i => a ? lum(a.light) * state.open[i] * 14 : 0, shut = a ? lum(a.diffuse) * 300 : 0;
    const own = ROOMS.map((r, i) => (r.id === "cha" ? pane(0) + pane(1) + Math.max(sunny(0), sunny(1)) + lum(state.tv) * 18 : r.id === "za" ? (pane(2) + pane(3)) * 0.62 + Math.max(sunny(2), sunny(3)) : i === en ? shut * 2.5 + (a ? lum(a.light) * 24 : 0) : shut * (r.win || 0)) + lum(colorOf(i)) * 2.52);
    ROOMS.forEach((r, i) => { amount[i] = own[i]; }); for (const p of house.portals) { const A = idx(p.a), B = idx(p.b); if (A < 0 || B < 0) continue; const o = p.open * (p.kind === "open" ? 0.62 : 0.16); const l = i => lum(colorOf(i)) * 2.52 * (p.kind === "open" ? 0.7 : 0); amount[A] += Math.min(own[B] - l(B), 2000) * o; amount[B] += Math.min(own[A] - l(A), 2000) * o; }
    aim();
  }
  function aim() {
    const m = amount[here] || 0, r = ROOMS[here]; want = clamp(188 / Math.pow(m + 9, 0.80), 0.16, 7.5);
    // 昼に窓が開いているときは、外の景色が白く飛ばない明るさで止める
    const open = r.id === "en" ? 1 : r.id === "cha" ? Math.max(state.open[0], state.open[1]) : r.id === "za" ? Math.max(state.open[2], state.open[3]) : 0, wide = open * smooth(0.3, 0.8, state.air ? lum(state.air.horizon) : 0); want = Math.min(want, 7.5 + (0.55 - 7.5) * Math.sqrt(wide));
  }
  // 影つきの照明は、いま居る部屋（点いていなければ、つながる部屋でいちばん明るいもの）に割り当てる
  function chooseBulb() { const power = i => lamps[i][0] * (ROOMS[i].power || 0) + lamps[i][1] * 7; let best = power(here) > 0.01 ? here : -1; if (best < 0) for (const i of near[here]) if (power(i) > 0.01 && (best < 0 || power(i) > power(best))) best = i; if (best < 0) best = here; if (best === shared.bulbRoom.value) return false; shared.bulbRoom.value = best; const r = ROOMS[best]; bulb.position.set(r.cx, r.lamp || 10, r.cz); return true; }
  const api = {
    sun, panes, bulb, tv, heat, state, basis, shown, cubeTarget, setShadows, near, amounts: amount, get exposure() { return exposure; }, get amount() { return amount[here]; }, get ready() { return ready; }, get progress() { return progress; }, get busy() { return Boolean(job) || todo.size > 0 || fadeDay < 1; }, moved: null,
    setAir(air) { state.air = air; apply(); want1("day", everywhere); },
    // 戸が動いた：つながっている部屋だけ計算し直す
    setOpen(list, rooms) { state.open = list; apply(); const s = new Set(); for (const id of rooms || ROOMS.map(r => r.id)) { const i = idx(id); if (i >= 0) for (const j of near[i]) s.add(j); } want1("day", s); want1("lamp", s); if (s.has(idx("cha"))) want1("tv", [idx("cha"), idx("za")]); },
    setLamp(id, level, night) { lamps[idx(id)] = [level, night]; if (chooseBulb()) api.moved?.(); applyRooms(); dirty = envDue = true; }, lampOf: id => lamps[idx(id)],
    setTv(c) { const d = Math.abs(c[0] - state.tv[0]) + Math.abs(c[1] - state.tv[1]) + Math.abs(c[2] - state.tv[2]); if (d < 0.002) return; state.tv = c; applyRooms(); dirty = true; if (d > 0.08) envDue = true; }, setHeat(v) { state.heat = v; applyRooms(); envDue = true; },
    // 居る部屋が変わった
    enter(id) { const i = idx(id); if (i < 0 || i === here) return; here = i; const r = ROOMS[i]; cube.position.set(r.cx - 1, Math.min(9.5, r.y + 9.5), r.cz); envDue = true; if (chooseBulb()) api.moved?.(); applyRooms(); },
    setPace(q) { pace = q === "light" ? 3 : q === "high" ? 6 : 4; },
    calm() { hurry = false; perFrame = 4; }, reflect, // calm：家に入った。ここからは動きを優先して、光の計算は少しずつ進める
    // force：動作確認用。待たずに全部計算する
    tick(dt, now, look = 0, force = false) {
      if (force) { while (bakeSome() || fadeDay < 1) fadeDay = 1; ready = true; } else { const t = performance.now(); if (bakeSome()) { const ms = performance.now() - t; perFrame = clamp(Math.round(perFrame * clamp((ready && !hurry ? pace : 30) / Math.max(0.5, ms), 0.6, 1.5)), ready && !hurry ? 1 : 8, ready && !hurry ? 40 : 120); } if (!ready && ["day", "lamp", "tv"].every(n => done.has(n))) { ready = true; } }
      if (fadeDay < 1) { fadeDay = Math.min(1, fadeDay + dt * 3.2); dirty = true; if (fadeDay >= 1) envDue = true; }
      if (dirty) { const A = front === "dayA" ? fadeDay : 1 - fadeDay; U.wa.value = A * BOUNCE; U.wb.value = (1 - A) * BOUNCE; U.wd.value.set(tv.color.r, tv.color.g, tv.color.b).multiplyScalar(tv.intensity / 10); compose(); dirty = false; }
      const goal = want / (1 + look * 0.15); exposure += (goal - exposure) * (force ? 1 : 1 - Math.exp(-dt * (goal < exposure ? 5 : 1.6)));
      if (envDue && (force || now - envAt > 260)) { envDue = false; envAt = now; reflect(); if (force) reflect(); }
    }
  };
  return api;
}
