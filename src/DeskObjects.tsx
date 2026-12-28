import { Proof } from './Proof'
import { Rangefinder } from './Rangefinder'
import { BranchShade } from './BranchShade'
import { Herbarium } from './Herbarium'
import { Postmark } from './Postmark'
import type { Photo } from './types'
import './stillLife.css'

function CameraStudy({ photos }: { photos: Photo[] }) {
  const roll = photos.filter((p) => p.category === 'teacher').slice(0, 4)
  return (
    <>
      <div className="cut-film">
        {roll.slice(0, 3).map((p) => (
          <Proof loading="lazy" key={p.id} photo={p} src={p.thumb} alt="" draggable={false} />
        ))}
      </div>
      <Rangefinder reflection={roll.at(-1)?.thumb} />
    </>
  )
}

function Prints({ photos }: { photos: Photo[] }) {
  const children = photos.filter((p) => p.category === 'kids')
  // Show different days before returning to the same batch.
  const days = new Set<string>()
  const shots = children
    .filter((p) => {
      if (days.has(p.date)) return false
      days.add(p.date)
      return true
    })
    .slice(0, 3)
  for (const shot of children) {
    if (shots.length >= 3) break
    if (!shots.includes(shot)) shots.push(shot)
  }
  return (
    <>
      <div className="wax-pencil" />
      <div className="loose-prints">
        {[-1, 0, 1].map((n, i) => {
          const photo = shots[i + shots.length - 3]
          return (
            <div key={n}>
              {photo && <Proof loading="lazy" photo={photo} src={photo.thumb} alt="" draggable={false} />}
              <svg
                className="red-star"
                viewBox="0 0 75 68"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path d="M19 33C16 11 44 14 47 27C57 49 20 60 19 33ZM30 29V30M39 26V28M30 37Q36 42 42 35 M30 5L31 10 M47 8L45 13 M57 19L62 17 M56 33L66 35M50 46L58 53M39 52L41 62M25 54L21 60 M13 43L7 47M12 33L4 30M17 18L11 11" />
              </svg>
            </div>
          )
        })}
      </div>
    </>
  )
}

function TearOff({ photos }: { photos: Photo[] }) {
  const days = [...new Set(photos.map((p) => p.date))].sort().reverse()
  const pages = [days[1] || days[0], days[0]]
  return (
    <div className="date-pad">
      <div className="pad-content">
        {pages.map((value, i) => {
          const [year, month, day] = value?.split('-') || []
          return (
            <div className="pad-sheet" key={i}>
              <div>
                {value ? (
                  <>
                    {year} <b>/</b> {month}
                  </>
                ) : (
                  '小 小 的 镜 头'
                )}
              </div>
              <strong>{day ?? '∞'}</strong>
              <small>
                {value ? '星期' + '日一二三四五六'[new Date(value + 'T12:00:00').getDay()] : '时 光'}
              </small>
            </div>
          )
        })}
      </div>
      <div className="pad-wires">
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
    </div>
  )
}

function ClothJournal() {
  return (
    <div className="tiny-volume">
      <div className="tucked-blooms">
        <Herbarium />
      </div>
      <div className="page-edges" />
      <div className="linen-cover">
        <svg viewBox="0 0 90 115" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <ellipse cx="45" cy="54" rx="37" ry="47" />
          <ellipse cx="45" cy="54" rx="33" ry="43" strokeWidth=".7" />
          <path d="M43 82Q47 55 54 43M45 70Q41 55 25 50C25 60 32 72 45 70ZM46 66Q54 52 66 57Q61 68 46 66Z" />
          <path d="M53 42C45 44 41 40 41 34Q53 32 53 42Q48 31 53 28Q61 30 53 42Q63 31 68 39Q64 44 53 42Q65 46 60 50Q54 50 53 42" />
          <circle cx="35" cy="31" r="1.5" />
          <path d="M33 39V47M30 43H36M56 73V81M53 77H59" />
        </svg>
        <b>Childhood</b>
      </div>
    </div>
  )
}

function Postcard({ photo }: { photo?: Photo }) {
  return (
    <div className="miniature-letter">
      <div className="message-inside">To the future</div>
      <div className="address-side">
        <div className="paper-stamp">
          {photo ? (
            <Proof loading="lazy" photo={photo} src={photo.thumb} draggable={false} alt="" />
          ) : (
            <Postmark />
          )}
        </div>
        <Postmark />
        <em>Dear future,</em>
        <i />
        <i />
        <i />
      </div>
    </div>
  )
}

export default function DeskObject({ room, photos }: { room: string; photos: Photo[] }) {
  switch (room) {
    case 'teacher':
      return <CameraStudy photos={photos} />
    case 'kids':
      return <Prints photos={photos} />
    case 'dates':
      return <TearOff photos={photos} />
    case 'growth':
      return <ClothJournal />
    case 'future':
      return <Postcard photo={photos.at(-1)} />
    default:
      return (
        <div className="west-window" aria-hidden>
          <BranchShade />
          <BranchShade />
        </div>
      )
  }
}
