import { useRef, type SyntheticEvent } from 'react'
import { Camera, Title } from '../Marks'
import { readComposition, spillLight, type Framing } from '../coverComposition'
import { meterCover } from '../coverLight'
import type { Photo } from '../types'
import AdminImage from '../AdminImage'

// Match the two reference sizes on the public cover. Only the five
// built-in photos have separate art direction in home.css.
const phone = 390 / 844
const desk = 1440 / 900
const sky = ['h1', 'h2']
function stock(id: string, tall: boolean): Framing {
  const compact = tall && sky.includes(id)
  const at: Record<string, number[]> = {
    h1: [0.45, 0.34],
    h2: [0.42, 0.52],
    h3: [0.79, 0.5],
    h4: [0.8, 0.5],
    h5: [0.87, 0.5],
  }
  const [cropX, cropY] = tall ? at[id] : [0.65, 0.46]
  return {
    cropX,
    cropY,
    width: !tall ? 0.344 : compact ? 0.72 : id === 'h4' ? 0.54 : 0.48,
    left: !tall ? 0.1015 : compact ? 0.14 : id === 'h4' ? 0.09 : 0.08,
    middle: !tall ? 0.485 : compact ? 0.25 : id === 'h4' ? 0.67 : 0.23,
  }
}

export default function Screen({
  photo,
  tall,
  ready,
  fail,
}: {
  photo: Photo
  tall: boolean
  ready: (tall: boolean) => void
  fail: () => void
}) {
  const frame = useRef<HTMLDivElement>(null)
  const fixed = !photo.cloud && /^h[1-5]$/.test(photo.id)
  const source =
    fixed && tall && sky.includes(photo.id)
      ? './photos/' + (photo.id === 'h1' ? 'sky' : 'forest') + '.webp'
      : undefined
  function expose(event: SyntheticEvent<HTMLImageElement>) {
    const img = event.currentTarget
    const el = frame.current
    if (!el || !img.naturalWidth) return
    const plan = fixed ? stock(photo.id, tall) : readComposition(img, tall ? phone : desk)
    if (!plan) return fail()
    img.style.objectPosition = plan.cropX * 100 + '% ' + plan.cropY * 100 + '%'
    el.style.setProperty('--trial-left', plan.left * 100 + '%')
    el.style.setProperty('--trial-middle', plan.middle * 100 + '%')
    el.style.setProperty('--trial-width', plan.width * 100 + 'cqw')
    spillLight(img, plan)
    meterCover(el, img)
    ready(tall)
  }
  return (
    <div className="trial-screen" data-screen={tall ? 'phone' : 'desk'} ref={frame}>
      <canvas width="54" height="48" />
      <picture>
        {source ? (
          <img alt="" src={source} onLoad={expose} onError={fail} />
        ) : (
          <AdminImage photo={photo} alt="" onLoad={expose} onError={fail} unavailable={fail} />
        )}
      </picture>
      <div className="trial-overlay">
        <Camera />
        <div className="trial-nav">
          {tall ? <i /> : <>首页　 我的镜头　 小小摄影师　 时光相册　 成长小册　 写给未来</>}
        </div>
        <Title />
        <div className="trial-low">
          <i />
          <i />
          <b />
        </div>
      </div>
    </div>
  )
}
