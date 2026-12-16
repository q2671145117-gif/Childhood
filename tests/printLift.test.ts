import { strict as assert } from 'node:assert'
import test from 'node:test'
import { printPose } from '../src/printGeometry.ts'

const viewport = { width: 1440, height: 900 }
function near(a: number, b: number) {
  assert(Math.abs(a - b) < 1e-6, a + ' should reach ' + b)
}

test('the four cropped edges land back on the same tilted paper, even for off-centre portraits', () => {
  for (const angle of [-12, 0, 5.65, 24]) {
    const radians = (angle * Math.PI) / 180
    const c = Math.cos(radians),
      s = Math.sin(radians)
    const w = 263,
      h = 181
    const width = w * c + h * Math.abs(s),
      height = h * c + w * Math.abs(s)
    const center = { x: 369, y: 520 }
    const rect = { width, height, left: center.x - width / 2, top: center.y - height / 2 }
    for (const frame of [
      { width: 1440, height: 470 },
      { width: 584, height: 900 },
      { width: 900, height: 900 },
    ]) {
      for (const focus of [0, 0.14, 0.5, 0.79, 1]) {
        const pose = printPose(rect, angle, w / h, frame, viewport, true, focus, 1 - focus)
        const [top, right, bottom, left] = pose.edges
        for (const dx of [-1, 1]) {
          for (const dy of [-1, 1]) {
            const x = (dx < 0 ? left - 0.5 : 0.5 - right) * pose.scale * frame.width
            const y = (dy < 0 ? top - 0.5 : 0.5 - bottom) * pose.scale * frame.height
            near(viewport.width / 2 + pose.x + x * c - y * s, center.x + (dx * w * c - dy * h * s) / 2)
            near(viewport.height / 2 + pose.y + x * s + y * c, center.y + (dx * w * s + dy * h * c) / 2)
          }
        }
      }
    }
  }
})

test('already complete pictures lift from their actual bounds, excluding letterbox margins', () => {
  const paper = { left: 120, top: 100, width: 400, height: 400 }
  const pose = printPose(paper, 0, 1, { width: 1200, height: 600 }, viewport, false)
  near(pose.scale, 1 / 3)
  near(pose.x + 720, 320)
  near(pose.y + 450, 300)
  assert.deepEqual(pose.edges, [0, 0, 0, 0])
})
