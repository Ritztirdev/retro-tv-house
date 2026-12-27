// 形を作る道具：角の丸い輪郭と、輪郭どうしをつなぐ面。
import { BufferGeometry, Float32BufferAttribute, Shape, Path, Vector2 } from "../lib/three.js";
// 角丸で、辺が少しふくらんだ輪郭（反時計回り）。点の数はどの大きさでも同じ
export function contour(w, h, r, bulge = 0, cx = 0, cy = 0) {
  const pts = [], a = w / 2, b = h / 2, C = 12, E = 14;
  const add = (x, y) => { pts.push(new Vector2(cx + x + bulge * Math.sign(x) * (1 - (y / b) ** 2) * Math.min(1, Math.abs(x) / a) ** 3, cy + y + bulge * Math.sign(y) * (1 - (x / a) ** 2) * Math.min(1, Math.abs(y) / b) ** 3)); };
  const corners = [[a - r, b - r, 0], [-a + r, b - r, 1], [-a + r, -b + r, 2], [a - r, -b + r, 3]];
  corners.forEach(([x, y, q], i) => {
    for (let k = 0; k <= C; k++) { const t = (q + k / C) * Math.PI / 2; add(x + Math.cos(t) * r, y + Math.sin(t) * r); }
    const [nx, ny, nq] = corners[(i + 1) % 4], t0 = (q + 1) * Math.PI / 2, x0 = x + Math.cos(t0) * r, y0 = y + Math.sin(t0) * r, x1 = nx + Math.cos(nq * Math.PI / 2) * r, y1 = ny + Math.sin(nq * Math.PI / 2) * r;
    for (let k = 1; k < E; k++) add(x0 + (x1 - x0) * k / E, y0 + (y1 - y0) * k / E);
  });
  return pts;
}
// 輪郭を手前から奥へ順につなぐ。inside：内側から見える面（くぼみ）
export function loft(rings, inside = false, uvScale = 0.5) {
  const pos = [], uv = [], index = [], n = rings[0].pts.length;
  for (const { pts, z } of rings) for (let i = 0; i <= n; i++) { const p = pts[i % n]; pos.push(p.x, p.y, z); uv.push((p.x + z) * uvScale, (p.y + z * 0.6) * uvScale); }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if (inside) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d); }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  // つなぎ目（最初と最後の点）の向きをそろえる
  const nrm = g.attributes.normal; for (let j = 0; j < rings.length; j++) { const a = j * (n + 1), b = a + n, x = nrm.getX(a) + nrm.getX(b), y = nrm.getY(a) + nrm.getY(b), z = nrm.getZ(a) + nrm.getZ(b), l = Math.hypot(x, y, z) || 1; nrm.setXYZ(a, x / l, y / l, z / l); nrm.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
export function shapeOf(pts, holes = []) { const s = new Shape(pts); for (const h of holes) s.holes.push(new Path([...h].reverse())); return s; }
