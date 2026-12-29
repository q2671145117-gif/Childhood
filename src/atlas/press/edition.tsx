import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import { places } from '../places'
import { onPaper, BackToMap } from '../BackToMap'
import { ticket } from './ticket'
import { full, outline } from './inks'

function Page({ mask, ready }: { mask: number; ready: (status: 'ready' | 'error' | 'pending') => void }) {
  const art = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    let frame = 0
    const sheet = art.current!
    const papers = [...sheet.querySelectorAll('canvas')]
    let i = 0
    function lost() {
      cancelAnimationFrame(frame)
      ready('error')
    }
    function pull() {
      try {
        ticket(papers[i], i, places[i].name, mask, 2, false)
        if (++i < papers.length) frame = requestAnimationFrame(pull)
        else ready('ready')
      } catch {
        lost()
      }
    }
    ready('pending')
    sheet.addEventListener('contextlost', lost, true)
    frame = requestAnimationFrame(pull)
    return () => {
      cancelAnimationFrame(frame)
      sheet.removeEventListener('contextlost', lost, true)
      for (const canvas of papers) canvas.width = canvas.height = 0
    }
  }, [mask, ready])
  return (
    <article className="ink-edition" data-line={mask === outline || undefined}>
      <header>
        <h3>
          童年漫游 <span>·</span> 海岛纪念票
        </h3>
        <em lang="en">Childhood by the sea</em>
      </header>
      <div className="ink-six" ref={art}>
        {places.map(({ name, link }) => (
          <div key={name}>
            <canvas role="img" aria-label={name} />
            <a className="ink-stop" href={onPaper(link)} tabIndex={-1} aria-label={name} />
          </div>
        ))}
      </div>
      <footer>
        <span>小小的镜头</span>
        <small>海岛印刷所　01 – 06</small>
        <BackToMap />
      </footer>
    </article>
  )
}

export function Edition({ back }: { back: () => void }) {
  const [mask, ink] = useState<number>(full)
  const [status, ready] = useState<'ready' | 'error' | 'pending'>('pending')
  const [version, retry] = useState(0)
  return (
    <div className="ink-printing">
      <button className="press-back" type="button" onClick={back} autoFocus>
        <ArrowLeft />
        返回套色
      </button>
      <div className="ink-check">
        <h2 id="press-proof">印成一整版</h2>
        <p>
          一张 A4 纸，六张纪念票。
          <br />
          选「涂色」就能印出留白的线稿。
        </p>
        <div role="group" aria-label="印刷方式" className="ink-toggle">
          <button type="button" aria-pressed={mask === full} onClick={() => ink(full)}>
            彩色
          </button>
          <button type="button" aria-pressed={mask === outline} onClick={() => ink(outline)}>
            涂色
          </button>
        </div>
        {status === 'error' ? (
          <button type="button" onClick={() => retry((v) => v + 1)} className="press-action">
            重新排版
          </button>
        ) : (
          <button
            type="button"
            className="press-action"
            disabled={status !== 'ready'}
            onClick={() => window.print()}
          >
            <Printer />
            {status === 'ready' ? '打印或存为 PDF' : '正在排版'}
          </button>
        )}
      </div>
      <Page mask={mask} ready={ready} key={version} />
    </div>
  )
}
