import { pageHeight, pageWidth, pencils, type Point, type Stroke } from './writing'

type Pen = CanvasRenderingContext2D

export function stroke(g: Pen, item: Stroke, from = 0) {
  const points = item.points
  const color = pencils[item.color][1]
  g.save()
  g.beginPath()
  g.rect(13, 13, pageWidth - 26, pageHeight - 26)
  g.clip()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = color
  g.fillStyle = color
  const weight = (point: Point) => 1.65 + 4.5 * point.pressure
  if (!from) {
    g.beginPath()
    g.arc(points[0].x, points[0].y, weight(points[0]) / 2, 0, Math.PI * 2)
    g.fill()
  }
  for (let i = Math.max(1, from); i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    g.lineWidth = (weight(a) + weight(b)) / 2
    g.beginPath()
    g.moveTo(a.x, a.y)
    g.lineTo(b.x, b.y)
    g.stroke()
  }
  g.restore()
}

export function drawPencilLayer(g: Pen, items: Stroke[]) {
  g.save()
  g.clearRect(0, 0, pageWidth, pageHeight)
  for (const item of items) stroke(g, item)
  g.restore()
}
