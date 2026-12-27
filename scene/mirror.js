// 鏡。いちばん近い1枚だけ、鏡の向こう側に置いたカメラで部屋を描いて貼る（何枚も同時に描くと重いため）。
import { PerspectiveCamera, WebGLRenderTarget, HalfFloatType, ShaderMaterial, Mesh, PlaneGeometry, Matrix4, Vector3, Vector4, Plane, Quaternion } from "../lib/three.js";

export function makeMirrors(world, renderer) {
  const list = [], target = new WebGLRenderTarget(512, 512, { type: HalfFloatType, samples: 2 }), eye = new PerspectiveCamera(), bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const n = new Vector3(), at = new Vector3(), v = new Vector3(), look = new Vector3(), q = new Quaternion(), clip = new Vector4(), c4 = new Vector4(), plane = new Plane(); eye.layers.enable(1); eye.layers.enable(2);
  const material = () => new ShaderMaterial({ uniforms: { map: { value: target.texture }, m: { value: new Matrix4() }, on: { value: 0 }, dull: { value: new Vector3(0.1, 0.1, 0.1) } }, vertexShader: "uniform mat4 m; varying vec4 p; varying vec2 u; void main(){ u=uv; p=m*modelMatrix*vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }",
    fragmentShader: "uniform sampler2D map; uniform float on; uniform vec3 dull; varying vec4 p; varying vec2 u; void main(){ vec2 e=min(u,1.-u); float edge=smoothstep(0.,.02,min(e.x,e.y)); vec3 c=mix(dull,texture2DProj(map,p).rgb*vec3(.90,.94,.92),on); gl_FragColor=vec4(c*mix(.7,1.,edge),1.); }" });
  return {
    add(w, h, at3, to, room) { const m = new Mesh(new PlaneGeometry(w, h), material()); m.position.set(...at3); m.userData.loose = true; m.userData.pick3 = true; m.layers.set(1); (to.root || to).add(m); list.push({ m, room }); return m; },
    // camera から見える鏡を1枚選んで描く。draw：部屋を描く関数
    render(scene, camera, visible, amount) {
      let best = null, far = 70; for (const x of list) { x.m.material.uniforms.on.value = 0; x.m.material.uniforms.dull.value.setScalar(amount); if (!visible.has(x.room)) continue; x.m.getWorldPosition(at); n.set(0, 0, 1).applyQuaternion(x.m.getWorldQuaternion(q)); v.subVectors(at, camera.position); if (v.dot(n) >= 0) continue; const d = v.length(); camera.getWorldDirection(look); if (v.normalize().dot(look) < 0.25 || d > far) continue; far = d; best = x; } if (!best) return;
      const m = best.m; m.getWorldPosition(at); n.set(0, 0, 1).applyQuaternion(m.getWorldQuaternion(q)); // 視点を鏡の面で折り返す
      const flip = p => p.addScaledVector(n, -2 * v.subVectors(p, at).dot(n)); eye.position.copy(flip(camera.position.clone())); const goal = flip(camera.position.clone().add(camera.getWorldDirection(look))); eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(n); eye.lookAt(goal); eye.near = 0.2; eye.far = camera.far; eye.fov = camera.fov; eye.aspect = camera.aspect; eye.updateProjectionMatrix(); eye.updateMatrixWorld();
      m.material.uniforms.m.value.copy(bias).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      // 鏡より裏の壁を描かないように、手前の面を鏡に合わせる
      plane.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(eye.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = eye.projectionMatrix, e = P.elements; c4.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(c4)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
      m.visible = false; const old = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, eye); renderer.setRenderTarget(old); m.visible = true; m.material.uniforms.on.value = 1;
    }
  };
}
