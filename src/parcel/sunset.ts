type Pen = CanvasRenderingContext2D
type Sea = { top?: Uint8ClampedArray<ArrayBuffer>; surface?: Uint8ClampedArray<ArrayBuffer> }

// Request only the next wave. Only dimensions and the phase of the sunlit
// ripples cross the worker boundary. The letter stays with its author.
export function evening(g: Pen, dispose: (f: () => void) => void) {
  const { width, height } = g.canvas
  const aspect = width / height
  const tall = aspect <= 0.94
  const horizon = tall ? 0.413 : 0.632
  const line = Math.round(height * horizon)
  const settings = {
    width,
    height: line,
    aspect,
    sun: tall ? 0.675 : 0.741,
    horizon,
    elevation: tall ? 0.105 : 0.16,
  }
  const water = { width, height: height - line }
  const sea = new Worker(new URL('../dusk.worker.ts', import.meta.url), { type: 'module' })
  let sky: ImageData | undefined
  let bytes = new Uint8ClampedArray(water.width * water.height * 4)
  let resolve: (() => void) | undefined
  let reject: ((error: Error) => void) | undefined
  let failed = false
  const stop = () => {
    failed = true
    sea.terminate()
    reject?.(Error('sea'))
    reject = resolve = undefined
  }
  dispose(stop)
  sea.onerror = sea.onmessageerror = stop
  sea.onmessage = ({ data }: { data: Sea }) => {
    try {
      if (data.top) {
        sky = new ImageData(data.top, width, line)
        return
      }
      if (!sky || !data.surface || !resolve || g.isContextLost?.()) return stop()
      bytes = data.surface
      g.putImageData(sky, 0, 0)
      g.putImageData(new ImageData(bytes, width, water.height), 0, line)
      resolve()
      reject = resolve = undefined
    } catch {
      stop()
    }
  }
  sea.postMessage({ settings, water })
  return (seconds: number) =>
    new Promise<void>((done, fail) => {
      if (failed || resolve) return fail(Error('sea'))
      resolve = done
      reject = fail
      sea.postMessage({ surface: bytes, t: seconds }, { transfer: [bytes.buffer] })
    })
}

const tau = 2 * Math.PI
// A small flock glides out of the sun. The tips of the wings lag behind
// the shoulder joint; each bird alternates two flaps with a glide.
export function birds(g: Pen, w: number, h: number, t: number) {
  g.save()
  for (let i = 0; i < 4; i++) {
    const clock = t * (0.54 + i * 0.022) + i * 0.43
    const wave = clock % 1
    const flap = wave < 0.65 ? Math.sin((tau * 2 * wave) / 0.65) * Math.sin((Math.PI * wave) / 0.65) : 0
    const spread = (i + 8) * 0.8
    const depth = (i % 3) * 0.012
    const x = w * (0.865 - 0.044 * t + i * 0.044 + Math.sin(clock) * 0.005)
    const y = h * ((h > w ? 0.26 : 0.46) - t * 0.019 - 0.026 * i + depth + 0.013 * Math.sin(t * 0.71 + i))
    g.save()
    g.translate(x, y)
    g.rotate(0.1 * Math.cos(t * 0.9 + i) - 0.09)
    g.scale(spread, spread)
    g.fillStyle = i % 2 ? '#50313cb0' : '#452c37c9'
    for (const side of [-1, 1]) {
      g.save()
      g.scale(side, 1)
      const shoulder = 0.18 + flap * 0.45
      const tip = 0.28 + flap * 0.75
      g.beginPath()
      g.moveTo(-0.03, 0)
      g.quadraticCurveTo(0.33, -shoulder - 0.12, 0.58, -shoulder)
      g.quadraticCurveTo(0.82, -tip - 0.06, 1, -tip + 0.04)
      g.quadraticCurveTo(0.42, -shoulder + 0.03, 0.05, 0.16)
      g.lineTo(-0.05, 0.16)
      g.fill()
      g.restore()
    }
    g.restore()
  }
  g.restore()
}

const hull = new Path2D('M35 49 158 73 273 29 217 110 109 113Z')
const sail = new Path2D('M74 97 150 7 227 93 207 111Z')
const rim = new Path2D('M35 49 158 86 273 29M111 110 273 29M150 7 78 95M150 7 174 106')
function colour(g: Pen, a: string, b: string) {
  const l = g.createLinearGradient(60, 15, 160, 123)
  l.addColorStop(0, a)
  l.addColorStop(1, b)
  return l
}
function paperBoat(g: Pen) {
  g.fillStyle = colour(g, '#f9ba80', '#602635')
  g.fill(hull)
  g.fillStyle = colour(g, '#ffffdd', '#ffbb6f')
  g.fill(sail)
  g.fillStyle = '#af5541'
  g.fill(new Path2D('M150 7 175 110H210L229 98Z'))
  g.fillStyle = colour(g, '#a95643', '#fff5c7')
  g.fill(new Path2D('M35 49 178 92 109 113Z'))
  g.fillStyle = colour(g, '#fff9d6', '#ffae60')
  g.fill(new Path2D('M109 113 273 29 217 110Z'))
  g.strokeStyle = '#fffad8'
  g.lineWidth = 2.25
  g.stroke(rim)
}

export function skiff(g: Pen, w: number, h: number, t: number) {
  g.save()
  const tall = h > w
  const bob = t * 1.8
  const x = w * (tall ? 0.735 - 0.038 * t : 0.165 + 0.009 * t)
  const y = h * (tall ? 0.702 + 0.044 * Math.sin(t * 0.22) : 0.757 + 0.029 * Math.cos(t * 0.35))
  g.translate(x, y + Math.sin(bob) * 1.28)
  g.scale(tall ? 0.238 : 0.33, tall ? 0.238 : 0.33)
  g.rotate(0.044 * Math.sin(bob + 0.82) + 0.024 * Math.sin(t * 2.72))
  g.translate(-155, -111)
  const glow = g.createRadialGradient(152, 76, 5, 152, 78, 155)
  glow.addColorStop(0, '#ffd3948f')
  glow.addColorStop(1, '#ffb33300')
  g.fillStyle = glow
  g.fillRect(-4, -84, 315, 315)
  const shadow = g.createRadialGradient(150, 113, 8, 150, 113, 113)
  shadow.addColorStop(0, '#411828a3')
  shadow.addColorStop(1, '#27173300')
  g.fillStyle = shadow
  g.fillRect(32, 105, 246, 12)
  paperBoat(g)
  for (let j = 0; j < 4; j++) {
    g.save()
    const a = 116 + 14 * j
    g.beginPath()
    g.rect(16, a, 272, 11 - j)
    g.clip()
    g.translate(Math.sin(t * 3 + j) * j * 6, 192)
    g.scale(1, -0.7)
    g.globalAlpha = 0.29 - j * 0.061
    paperBoat(g)
    g.restore()
  }
  g.restore()
}
