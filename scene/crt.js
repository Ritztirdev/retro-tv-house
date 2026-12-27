// ブラウン管の画面。試験放送・砂嵐・青い画面はここで描く。
// YouTube の映像は WebGL に貼れないので、画面の所だけ透明にして、奥に置いた本物のプレーヤー（stage.js）を見せる。
// その上に、走査線・四隅の暗さ・ガラスの映り込み・緑の文字・砂嵐を重ねる。
import { Mesh, ShaderMaterial, BufferGeometry, Float32BufferAttribute, NoBlending, CanvasTexture, SRGBColorSpace, Vector2, Color } from "../lib/three.js";
import { canvasOf, textureOf } from "./textures.js";
import { TONE } from "./post.js";

export const SCREEN = { w: 4.04, h: 3.03 }; // 画面（4:3）の大きさ
export const MODE = { off: 0, card: 1, snow: 2, blue: 3, video: 4 };

const VERT = `varying vec2 vUv; varying vec3 vPos, vNrm;
void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vPos=w.xyz; vNrm=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = `precision highp float;
varying vec2 vUv; varying vec3 vPos, vNrm;
uniform float mode, time, scan, vignette, glare, flicker, curve, blur, sat, bright, contrast, fade, mono, snowMix, roll, vhs, lines, exposure;
${TONE}
uniform vec2 open; uniform sampler2D card, osd; uniform samplerCube room; uniform float roomLevel;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(hash(vec2(i,7.)),hash(vec2(i+1.,7.)),f); }
vec3 snow(vec2 uv){ vec2 g=floor(uv*vec2(300.,225.)); float t=floor(time*24.); float n=hash(g+t*vec2(17.1,31.7)); n=mix(n,hash(floor(g*vec2(.25,1.))+t*3.3),.35); n*=.75+.35*noise1(uv.y*9.+time*5.); return vec3(n*.92,n*.97,n); }
vec3 cardAt(vec2 uv){ vec2 c=vec2(uv.x,uv.y); vec3 s=texture2D(card,c).rgb; if(blur>0.){ vec2 d=vec2(blur*.0016,0.); s=(s*2.+texture2D(card,c+d).rgb+texture2D(card,c-d).rgb+texture2D(card,c+d*2.).rgb*.5+texture2D(card,c-d*2.).rgb*.5)/5.; }
  float e=.0012*blur+.0004; s.r=mix(s.r,texture2D(card,c+vec2(e,0.)).r,.6); s.b=mix(s.b,texture2D(card,c-vec2(e,0.)).b,.6); return s; }
vec3 grade(vec3 c){ float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat); c*=bright; c=(c-.5)*contrast+.5; vec3 sep=vec3(dot(c,vec3(.393,.769,.189)),dot(c,vec3(.349,.686,.168)),dot(c,vec3(.272,.534,.131))); c=mix(c,sep,fade); return clamp(mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),mono),0.,1.); }
void main(){
  vec2 p=vUv*2.-1.; float r2=dot(p,p);
  vec2 q=p*(1.+curve*r2*.5)/(1.+curve*.28); // 中央がふくらんだガラスの歪み
  vec2 uv=q*.5+.5;
  // 画面の端の、にじんだ黒いふち
  vec2 edge=smoothstep(vec2(1.018),vec2(.985),abs(q)); float inside=edge.x*edge.y;
  // 電源を入れた／切ったときに、横線→全体へ広がる・しぼむ
  vec2 o=max(open,vec2(.0001)); float lit=smoothstep(o.x+.02,o.x-.02,abs(p.x))*smoothstep(o.y+.012,o.y-.012,abs(p.y));
  float hot=(1.-smoothstep(0.,1.,o.y))*step(.003,open.x)*lit;
  vec3 col=vec3(0.); float hole=0.;
  if(mode>.5){
    vec2 s=uv; s.y=fract(s.y+roll);
    float band=0.;
    if(vhs>0.){ float y=fract(uv.y+time*.07); band=smoothstep(.0,.03,y)*smoothstep(.075,.05,y); s.x+=band*(hash(vec2(floor(uv.y*240.),floor(time*30.)))-.5)*.05; }
    if(mode<1.5) col=grade(cardAt(s)); else if(mode<2.5) col=snow(uv); else if(mode<3.5) col=grade(vec3(.035,.10,.72)+.05*(1.-uv.y)); else hole=1.;
    float dim=1.; float lineAt=.5+.5*cos(uv.y*lines*6.28318); float fw=fwidth(uv.y*lines); float keep=1.-smoothstep(.35,.75,fw); // 遠くから見て縞がつぶれるときは平均の暗さにする
    dim*=1.-scan*mix(.5,lineAt,keep);
    dim*=1.-vignette*smoothstep(.45,1.9,r2);
    dim*=1.-flicker*(.5+.5*sin(time*61.))*(.6+.4*noise1(time*7.));
    float sweep=smoothstep(.0,.5,fract(uv.y*.5+time*.11))*smoothstep(1.,.5,fract(uv.y*.5+time*.11)); dim*=1.-.03*sweep*step(.01,scan);
    float sn=clamp(snowMix,0.,1.); float n=0.; vec3 sv=snow(uv);
    if(vhs>0.){ float specks=step(.985,hash(vec2(floor(uv.x*90.),floor(uv.y*240.))+floor(time*30.))); n=vhs*(band*specks*3.+step(uv.y,.022)*hash(vec2(floor(uv.x*120.),floor(time*30.)))*.6); }
    col=mix(col,sv,sn); hole*=1.-sn;
    float add=clamp(n,0.,1.); col=mix(col,vec3(.9),add); hole*=1.-add;
    vec4 t=texture2D(osd,uv); t.rgb=grade(t.rgb/max(t.a,.001)); col=mix(col,t.rgb,t.a); hole*=1.-t.a;
    col*=dim; hole*=dim;
    col=mix(col,vec3(.93,.97,1.),hot); hole*=1.-hot;
    col*=inside*lit; hole*=inside*lit;
  }
  // ガラスに映る部屋。画面の丸みで広く映る
  vec3 n=normalize(vNrm+vec3(p*vec2(.22,.18),0.)), v=normalize(vPos-cameraPosition), r=reflect(v,n);
  float fres=.045+.6*pow(1.-max(dot(-v,n),0.),4.);
  vec3 rm=textureCube(room,r).rgb*exposure; rm=rm/(1.+rm*.55); rm=pow(max(rm,0.),vec3(1./2.2));
  float g=(mode<.5?.62:.30)*(.25+glare*2.2)*(fres/.06); vec3 refl=rm*min(g,.8)*roomLevel;
  vec3 base=mode<.5?vec3(.028,.033,.032):vec3(0.); // 消えたガラスの色
  if(mode>.5) base=vec3(.02,.024,.024)*(1.-lit);
  col+=base+refl*(1.-.55*max(col.r,max(col.g,col.b)));
  // 仕上げ（post.js）で明るさの調整がかかる分を、先に逆算しておく
  gl_FragColor=vec4(toneUnmap(toLinear(clamp(col,0.,1.)))/exposure, 1.-hole*(1.-.5*max(refl.r,max(refl.g,refl.b))));
}`;

export function makeCrt() {
  // 縦横に曲がったガラス面
  const N = 40, pos = [], uv = [], nrm = [], index = [], depth = 0.17;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const u = i / N * 2 - 1, v = j / N * 2 - 1; pos.push(u * SCREEN.w / 2, v * SCREEN.h / 2, depth * (1 - 0.5 * (u * u + v * v)));
    const nx = 2 * depth * u / SCREEN.w, ny = 2 * depth * v / SCREEN.h, l = Math.hypot(nx, ny, 1); nrm.push(nx / l, ny / l, 1 / l); uv.push(i / N, j / N);
    if (i < N && j < N) { const a = j * (N + 1) + i; index.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
  }
  const geometry = new BufferGeometry(); geometry.setIndex(index);
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3)); geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2)); geometry.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
  const cardCanvas = canvasOf(1440, 1080, g => { g.fillStyle = "#333b34"; g.fillRect(0, 0, 1440, 1080); });
  const card = textureOf(cardCanvas, { color: false });
  const image = new Image(); image.onload = () => { cardCanvas.getContext("2d").drawImage(image, 0, 0, 1440, 1080); card.needsUpdate = true; }; image.src = "assets/test-card.svg";
  const osdCanvas = canvasOf(1024, 768, () => {}), osd = new CanvasTexture(osdCanvas);
  const u = { mode: 0, time: 0, scan: 0.15, vignette: 0.3, glare: 0.1, flicker: 0, curve: 0.04, blur: 0.2, sat: 1, bright: 1, contrast: 1, fade: 0, mono: 0, snowMix: 0, roll: 0, vhs: 0, lines: 240, exposure: 1, roomLevel: 1 };
  const uniforms = { open: { value: new Vector2(1, 1) }, card: { value: card }, osd: { value: osd }, room: { value: null } };
  for (const [k, value] of Object.entries(u)) uniforms[k] = { value };
  const mesh = new Mesh(geometry, new ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, blending: NoBlending, toneMapped: false }));

  // 緑の文字（右上：CH、下：再生・音量など）
  const shown = { corner: null, bottom: null }, timers = {};
  function drawOsd() {
    const g = osdCanvas.getContext("2d"); g.clearRect(0, 0, 1024, 768); g.lineJoin = "round"; g.textBaseline = "middle";
    const put = (text, x, y, size, align) => { g.font = `${size}px "RTV DotGothic16", monospace`; g.textAlign = align; g.lineWidth = 7; g.strokeStyle = "rgba(4,26,6,.95)"; g.strokeText(text, x, y); g.fillStyle = "#6dff6a"; g.fillText(text, x, y); };
    if (shown.corner) put(shown.corner, 930, 96, 62, "right");
    if (shown.bottom?.volume !== undefined) {
      const { volume, word } = shown.bottom, full = Math.round(volume / 5); put(word, 96, 672, 50, "left");
      for (let i = 0; i < 20; i++) { g.fillStyle = "rgba(4,26,6,.9)"; g.fillRect(262 + i * 28, i < full ? 645 : 662, 20, i < full ? 54 : 20); g.fillStyle = "#6dff6a"; g.fillRect(266 + i * 28, i < full ? 649 : 667, 12, i < full ? 46 : 10); }
      put(String(volume), 930, 672, 50, "right");
    } else if (shown.bottom) put(shown.bottom, 96, 672, 54, "left");
    osd.needsUpdate = true;
  }
  document.fonts?.load('40px "RTV DotGothic16"', "再生音量CH▶").then(drawOsd).catch(() => {});
  return {
    mesh, uniforms,
    set: (name, value) => { uniforms[name].value = value; },
    say(where, what, ms) { shown[where] = what; drawOsd(); clearTimeout(timers[where]); if (what) timers[where] = setTimeout(() => { shown[where] = null; drawOsd(); }, ms); },
    clear() { shown.corner = shown.bottom = null; drawOsd(); },
    texts: () => ({ ...shown })
  };
}
