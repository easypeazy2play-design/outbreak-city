// Small geometry builder for merged static meshes.
import * as THREE from 'three';

export class GB {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
  quad(pts, nrm, col = [1, 1, 1], uvs = null) {
    const b = this.p.length / 3;
    for (let k = 0; k < 4; k++) {
      this.p.push(pts[k][0], pts[k][1], pts[k][2]); this.n.push(nrm[0], nrm[1], nrm[2]); this.c.push(col[0], col[1], col[2]);
      if (uvs) this.u.push(uvs[k][0], uvs[k][1]); else this.u.push(pts[k][0] / 8, pts[k][2] / 8);
    }
    // ensure winding matches normal
    const ax = pts[1][0] - pts[0][0], ay = pts[1][1] - pts[0][1], az = pts[1][2] - pts[0][2];
    const bx = pts[2][0] - pts[0][0], by = pts[2][1] - pts[0][1], bz = pts[2][2] - pts[0][2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    if (cx * nrm[0] + cy * nrm[1] + cz * nrm[2] >= 0) this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    else this.i.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  rect(x0, z0, x1, z1, y, col, uvScale = 1 / 8) {
    this.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0], col,
      [[x0 * uvScale, z0 * uvScale], [x1 * uvScale, z0 * uvScale], [x1 * uvScale, z1 * uvScale], [x0 * uvScale, z1 * uvScale]]);
  }
  // oriented strip along (ax,az)->(bx,bz), lateral offsets lo..hi (right of direction)
  strip(ax, az, bx, bz, lo, hi, y, col) {
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.01) return;
    const dx = (bx - ax) / L, dz = (bz - az) / L, rx = -dz, rz = dx;
    this.quad([[ax + rx * lo, y, az + rz * lo], [bx + rx * lo, y, bz + rz * lo], [bx + rx * hi, y, bz + rz * hi], [ax + rx * hi, y, az + rz * hi]], [0, 1, 0], col);
  }
  box(x0, y0, z0, x1, y1, z1, col, top = true) {
    if (top) this.rect(x0, z0, x1, z1, y1, col);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], col);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], col);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], col);
    this.quad([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], col);
  }
  tri(a, b, c, nrm, col) {
    const k = this.p.length / 3;
    for (const p of [a, b, c]) { this.p.push(p[0], p[1], p[2]); this.n.push(nrm[0], nrm[1], nrm[2]); this.c.push(col[0], col[1], col[2]); this.u.push(p[0] / 8, p[2] / 8); }
    this.i.push(k, k + 2, k + 1);
  }
  // append any three.js geometry transformed by a Matrix4, in a flat color
  addGeo(geo, m, col) {
    const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position.array, N = g.attributes.normal.array, b = this.p.length / 3;
    for (let k = 0; k < P.length / 3; k++) {
      this.p.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); this.n.push(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]);
      this.c.push(col[0], col[1], col[2]); this.u.push(0, 0); this.i.push(b + k);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

