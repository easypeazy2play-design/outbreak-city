// Only send the graphics chip what is really on screen. The lists of people, cars and furniture are sized for the worst case;
// without this, all of that empty room goes across again for every picture (some 13 MB of it).
const seen = new WeakMap();
function cut(at, n) {
  if (!at || !at.isBufferAttribute || seen.get(at) === at.version) return;
  const R = at.updateRanges, len = Math.max(1, Math.min(n * at.itemSize, at.array.length));
  if (R.length === 1 && R[0].trim) R[0].count = Math.max(R[0].count, len); // hidden since the last time: still waiting to go
  else if (seen.has(at) && !R.length) R.push({ start: 0, count: len, trim: true }); // the very first time all of it has to go
  seen.set(at, at.version);
}
let list = [], count = -1, wait = 0;
export function trimUploads(scene) {
  if (--wait < 0 || scene.children.length !== count) { list = []; scene.traverse((o) => { if (o.isInstancedMesh || o.isPoints || o.isLineSegments) list.push(o); }); count = scene.children.length; wait = 90; }
  for (const m of list) {
    if (!m.isInstancedMesh) { const g = m.geometry, d = g.drawRange.count; if (d !== Infinity) for (const k in g.attributes) cut(g.attributes[k], d); continue; }
    // nothing of this kind around: skip it altogether
    m.layers.mask = m.count > 0 ? 1 : 0; if (m.count <= 0) continue;
    cut(m.instanceMatrix, m.count); cut(m.instanceColor, m.count);
    const a = m.geometry.attributes; for (const k in a) if (a[k].isInstancedBufferAttribute) cut(a[k], m.count);
  }
}
