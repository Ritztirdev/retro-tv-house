// 仕上げ：部屋を明るさの幅の広いまま描き、すき間の暗さ（AO）・まぶしさのにじみ・明るさの調整をかけて画面に出す。
// テレビの画面の「穴」（奥の YouTube を見せる所）は、描いた絵の不透明度としてそのまま最後まで残す。
import { WebGLRenderTarget, DepthTexture, HalfFloatType, UnsignedByteType, UnsignedIntType, RedFormat, NearestFilter, LinearFilter, ShaderMaterial, Mesh, PlaneGeometry, Scene, OrthographicCamera, NoBlending, Vector2, Matrix4 } from "../lib/three.js";

// 明るさの圧縮（フィルム風）と、その逆。画面（crt.js）は逆をかけておき、最後に元の色へ戻る
export const TONE = `vec3 toneMap(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 toneUnmap(vec3 y){ y=clamp(y,0.,.985); vec3 a=2.51-2.43*y, b=.03-.59*y, c=-.14*y; return (-b+sqrt(max(b*b-4.*a*c,0.)))/(2.*a); }
vec3 toLinear(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 toDisplay(vec3 c){ return mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c)); }`;
const VERT = "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }";
const pass = (uniforms, body) => new ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), vertexShader: VERT, fragmentShader: "precision highp float; varying vec2 v;\n" + body, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false });

export function makePost(renderer) {
  const quad = new Mesh(new PlaneGeometry(2, 2)), flat = new Scene(), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; flat.add(quad);
  let main = null, ao = null, aoSoft = null, glow = [], size = new Vector2(1, 1), quality = "standard";
  const aoMat = pass({ depth: null, px: new Vector2(), inv: new Matrix4(), proj: new Matrix4(), taps: 10 }, `uniform sampler2D depth; uniform vec2 px; uniform mat4 inv, proj; uniform float taps;
    vec3 at(vec2 u){ vec4 p=inv*vec4(vec3(u,texture2D(depth,u).r)*2.-1.,1.); return p.xyz/p.w; }
    void main(){ vec2 c=v+px*.5; /* 半分の細かさの絵なので、画素の境目ではなく中心を読む */ float d=texture2D(depth,c).r; if(d>=.9999){ gl_FragColor=vec4(1.); return; } vec3 p=at(c);
      vec3 r=at(c+vec2(px.x,0.))-p,l=p-at(c-vec2(px.x,0.)),u=at(c+vec2(0.,px.y))-p,b=p-at(c-vec2(0.,px.y)); vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b));
      if(p.z<-75.){ gl_FragColor=vec4(1.); return; }
      float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831853, sum=0., R=2.6, scale=proj[1][1]*.5/-p.z;
      for(float i=0.;i<16.;i++){ if(i>=taps) break; float t=(i+.6)/taps, th=a+i*2.399963; vec2 o=vec2(cos(th),sin(th))*t*t*R*scale; o.x*=px.x/px.y; vec3 q=at(c+o)-p; float m=dot(q,q); sum+=max(0.,dot(q,n)-.012*-p.z*.12)/(m+.12)*smoothstep(R*R,0.,m)*(.55+t); }
      gl_FragColor=vec4(vec3(clamp(1.-sum*2.3/taps,0.,1.)),1.); }`);
  const aoBlur = pass({ src: null, depth: null, px: new Vector2() }, `uniform sampler2D src,depth; uniform vec2 px; float z(vec2 u){ return 1./(1.0001-texture2D(depth,u+px*.25).r); }
    void main(){ float c=z(v),s=0.,w=0.; for(float y=-2.;y<=2.;y++) for(float x=-2.;x<=2.;x++){ vec2 u=v+vec2(x,y)*px; float k=max(0.,1.-abs(z(u)-c)/c*14.)+.001; s+=texture2D(src,u).r*k; w+=k; } gl_FragColor=vec4(vec3(s/w),1.); }`);
  const down = pass({ src: null, px: new Vector2(), first: 0, exposure: 1 }, `uniform sampler2D src; uniform vec2 px; uniform float first,exposure; vec3 g(vec2 o){ vec4 c=texture2D(src,v+o*px); vec3 k=c.rgb; if(first>.5){ k=min(k*exposure,vec3(6.)); float l=max(k.r,max(k.g,k.b)); k*=smoothstep(.75,2.2,l)*c.a; } return k; }
    void main(){ gl_FragColor=vec4((g(vec2(0.))*4.+g(vec2(1.))+g(vec2(-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.)))/8.,1.); }`);
  const up = pass({ src: null, base: null, px: new Vector2() }, `uniform sampler2D src,base; uniform vec2 px; vec3 g(float x,float y){ return texture2D(src,v+vec2(x,y)*px).rgb; }
    void main(){ gl_FragColor=vec4(texture2D(base,v).rgb*.6+(g(-1.,0.)+g(1.,0.)+g(0.,1.)+g(0.,-1.)+2.*(g(.6,.6)+g(-.6,.6)+g(.6,-.6)+g(-.6,-.6)))/12.,1.); }`);
  const final = pass({ src: null, ao: null, glow: null, aoOn: 1, glowOn: 1, exposure: 1, time: 0, fade: 0 }, `uniform sampler2D src,ao,glow; uniform float aoOn,glowOn,exposure,time,fade; ${TONE}
    void main(){ vec4 c=texture2D(src,v); vec3 k=c.rgb*exposure; float l=max(k.r,max(k.g,k.b)); float o=mix(1.,texture2D(ao,v).r,aoOn*c.a); k*=mix(o,1.,smoothstep(.9,2.6,l)); k+=texture2D(glow,v).rgb*.075*glowOn;
      vec3 d=toDisplay(toneMap(k)); d+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; gl_FragColor=vec4(max(d,0.)*(1.-fade),mix(c.a,1.,fade)); }`);
  const draw = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(flat, eye); };
  function resize(w, h, q = quality) {
    quality = q; size.set(w, h); for (const t of [main, ao, aoSoft, ...glow]) { t?.back?.dispose(); t?.dispose(); }
    const depth = new DepthTexture(w, h, UnsignedIntType); depth.minFilter = depth.magFilter = NearestFilter;
    main = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: q === "light" ? 2 : 4, depthTexture: depth });
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), one = { type: UnsignedByteType, format: RedFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter };
    ao = new WebGLRenderTarget(hw, hh, one); aoSoft = new WebGLRenderTarget(hw, hh, one); glow = [2, 4, 8, 16, 32].map(k => new WebGLRenderTarget(Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k)), { type: HalfFloatType, depthBuffer: false }));
  }
  return {
    resize, exposure: 1, fade: 1, // fade 1＝真っ暗。開いた直後に stage.js が明るくする
    render(scene, camera, time) {
      renderer.setRenderTarget(main); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
      const fine = quality !== "light", F = final.uniforms, keepClear = renderer.autoClear; renderer.autoClear = false;
      if (fine) {
        const A = aoMat.uniforms; A.depth.value = main.depthTexture; A.px.value.set(1 / size.x, 1 / size.y); A.inv.value.copy(camera.projectionMatrixInverse); A.proj.value.copy(camera.projectionMatrix); A.taps.value = quality === "high" ? 16 : 10; draw(aoMat, ao);
        const B = aoBlur.uniforms; B.src.value = ao.texture; B.depth.value = main.depthTexture; B.px.value.set(1 / ao.width, 1 / ao.height); draw(aoBlur, aoSoft);
      }
      for (let i = 0; i < glow.length; i++) { const src = i ? glow[i - 1] : main, U = down.uniforms; U.src.value = src.texture; U.px.value.set(1 / src.width, 1 / src.height); U.first.value = i ? 0 : 1; U.exposure.value = this.exposure; draw(down, glow[i]); }
      // にじみは、粗い絵から細かい絵へ戻しながら重ねる（読み書きを分けるため、書き込み先は別に持つ）
      let last = glow.at(-1); for (let i = glow.length - 2; i >= 0; i--) { const U = up.uniforms; if (!glow[i].back) glow[i].back = glow[i].clone(); U.src.value = last.texture; U.base.value = glow[i].texture; U.px.value.set(1 / last.width, 1 / last.height); draw(up, glow[i].back); last = glow[i].back; }
      F.src.value = main.texture; F.ao.value = aoSoft.texture; F.glow.value = last.texture; F.aoOn.value = fine ? 0.92 : 0; F.exposure.value = this.exposure; F.time.value = time % 61; F.fade.value = this.fade; renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 0); renderer.clear(); draw(final, null); renderer.autoClear = keepClear;
    }
  };
}
