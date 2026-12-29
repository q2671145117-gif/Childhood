import { panels, type camera } from './dart.ts'

type Sheet = ReturnType<typeof camera>
type V = { x: number; y: number }
type Vector = V & { z: number }
const ordered = [...panels.filter(({ side }) => side < 0).reverse(), ...panels.filter(({ side }) => side > 0)]
const difference = (a: Vector, b: Vector) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const epsilon = 1e-7
const equal = (a: Vector, b: Vector) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) < epsilon

type Patch = {
  a: Vector
  b: Vector
  edge: V[]
  layer: number
}

// Contiguous panels which still lie on the same unbroken sheet must
// sample the artwork in one go. Splitting a line of type at a future
// crease prematurely leaves a visible hairline, especially at 1x.
function paperSurfaces(view: Sheet, ms: number) {
  const from = view.project(ordered[0], 0, 0)
  const sheets: Patch[] = []
  for (const panel of ordered) {
    const a = difference(view.project(panel, 1, 0), from)
    const b = difference(view.project(panel, 0, 1), from)
    const [left, right] = panel.side < 0 ? [panel.b, panel.a] : [panel.a, panel.b]
    const previous = sheets.at(-1)
    if (previous && equal(previous.a, a) && equal(previous.b, b)) {
      previous.edge.push(right)
      continue
    }
    // Bringing the second fold over reverses the two layers already
    // folded together. For touching planes preserve this stack order.
    const local = ms - (panel.side > 0 ? 140 : 0)
    const corner = panel.corner && local > 340
    const peak = panel.peak && local > 1080
    const order = peak ? 3 - Number(corner) : Number(corner)
    sheets.push({ a, b, edge: [left, right], layer: corner !== peak ? -order : order })
  }
  return { sheets, from }
}

const cross = (u: V, v: V) => u.x * v.y - u.y * v.x
function project({ a, b, edge, layer }: Patch) {
  const nz = cross(a, b)
  const nx = a.y * b.z - a.z * b.y
  const ny = a.z * b.x - a.x * b.z
  const unit = (v: V) => {
    const x = a.x * v.x + b.x * v.y
    const y = a.y * v.x + b.y * v.y
    const length = Math.hypot(x, y) || 1
    return { x: x / length, y: y / length }
  }
  const left = unit(edge[0])
  const right = unit(edge[edge.length - 1])
  const orientation = -Math.sign(nz)
  return {
    a,
    b,
    edge,
    nx,
    ny,
    nz,
    left,
    right,
    layer: Math.sign(nz) * layer,
    contains: (p: V) => cross(left, p) * orientation >= -epsilon && cross(p, right) * orientation >= -epsilon,
    depth: (p: V) => -(nx * p.x + ny * p.y) / nz,
  }
}
type Face = ReturnType<typeof project>

// Every face fans out from the nose. When two projections overlap,
// compare their depth on a ray *inside that overlap*. Comparing the z
// of their centroids gets the postmark wrong as the corners turn over.
function order(a: Face, b: Face) {
  let ray: V | undefined
  for (const p of [a.left, a.right, b.left, b.right]) {
    if (!a.contains(p) || !b.contains(p)) continue
    if (!ray) ray = p
    else if (Math.abs(cross(p, ray)) > epsilon) {
      const middle = { x: ray.x + p.x, y: ray.y + p.y }
      const depth = a.depth(middle) - b.depth(middle)
      return Math.abs(depth) > epsilon ? depth : a.layer - b.layer
    }
  }
  return 0
}

export function layers(view: Sheet, ms: number) {
  const { sheets, from } = paperSurfaces(view, ms)
  const faces = sheets.map(project).filter((f) => Math.abs(f.nz) > 0.0001)
  const behind = faces.map(() => new Set<number>())
  for (let i = 0; i < faces.length; i++)
    for (let j = 0; j < i; j++) {
      const level = order(faces[i], faces[j])
      if (level > 0) behind[i].add(j)
      else if (level < 0) behind[j].add(i)
    }
  const pending = new Set(faces.keys())
  const stack: Face[] = []
  while (pending.size) {
    let next = -1
    for (const i of pending) {
      if (next === -1 || behind[i].size < behind[next].size) next = i
      if (!behind[next].size) break
    }
    pending.delete(next)
    stack.push(faces[next])
    for (const i of pending) behind[i].delete(next)
  }
  return { from, stack }
}
