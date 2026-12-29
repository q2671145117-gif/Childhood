import { Download, Film, Monitor, RefreshCw, Smartphone, Square } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useMovie } from '../filmLab/useMovie'
import { abortable, deadline } from '../network'
import type { Journey } from './Flight'

const load = (signal: AbortSignal) => abortable(import('./overture'), deadline(15000, signal))
export function FlightFilm({ flight }: { flight: Journey }) {
  const still = useRef<HTMLCanvasElement>(null)
  const [portrait, choose] = useState(() => matchMedia('(orientation:portrait)').matches)
  const [version, retry] = useState(0)
  const [frame, show] = useState<'loading' | 'ready' | 'fault'>('loading')
  const [lost, warn] = useState(false)
  const { file, result, busy, label, progress, create, supported } = useMovie(flight, portrait)
  useLayoutEffect(() => {
    const request = new AbortController()
    const { signal } = request
    const sheet = still.current!
    show('loading')
    warn(false)
    const fail = () => {
      if (!signal.aborted) show('fault')
    }
    const preview = async () => {
      const { proof } = await load(signal)
      signal.throwIfAborted()
      sheet.width = portrait ? 576 : 1024
      sheet.height = portrait ? 1024 : 576
      const g = sheet.getContext('2d', { alpha: false })
      if (!g) throw Error('canvas')
      await proof(g, flight, signal)
      if (!signal.aborted) show('ready')
    }
    sheet.addEventListener('contextlost', fail)
    void preview().catch(fail)
    return () => {
      request.abort()
      sheet.removeEventListener('contextlost', fail)
      sheet.width = sheet.height = 0
    }
  }, [flight, portrait, version])

  const run = () => {
    const dialog = still.current?.closest('dialog')
    if (!dialog) return
    if (!busy && !file && frame === 'fault') {
      retry((v) => v + 1)
      return
    }
    void create(
      '小小的镜头·愿风替你记得·' + (portrait ? '竖版' : '横版'),
      dialog,
      async (signal, onProgress) => {
        const { makeFilm } = await load(signal)
        signal.throwIfAborted()
        return makeFilm(flight, portrait, signal, onProgress)
      },
    )
  }

  const note = file
    ? lost
      ? '本机预览失败，仍可下载'
      : '已生成 · ' + file.size
    : !supported
      ? '此浏览器无法生成短片，仍可保存信纸'
      : busy
        ? '正在本机制作，请留在本页'
        : frame === 'fault'
          ? '画面暂时打不开，请重试'
          : frame === 'loading'
            ? '正在取景…'
            : result === 'stopped'
              ? '已停止，信件仍在'
              : result === 'failed'
                ? '暂时没能生成，可以重试'
                : '会拍入信上内容，只在本机制作'

  return (
    <section className="letter-cinema" aria-label="保存飞行短片">
      <div className="letter-film">
        <div className="letter-perf" data-tall={portrait || undefined} data-preview={frame}>
          <canvas ref={still} aria-label="回信和落日的构图预览" role="img" />
          {file && !lost && (
            <video
              key={file.url}
              controls
              playsInline
              muted
              preload="auto"
              src={file.url}
              onError={() => warn(true)}
              aria-label="预览飞行短片"
            />
          )}
        </div>
      </div>
      <div className="letter-cut">
        <h2>飞行短片</h2>
        <div className="letter-gate" role="group" aria-label="短片画幅">
          <button type="button" disabled={busy} aria-pressed={portrait} onClick={() => choose(true)}>
            <Smartphone />
            竖屏
          </button>
          <button type="button" disabled={busy} aria-pressed={!portrait} onClick={() => choose(false)}>
            <Monitor />
            横屏
          </button>
        </div>
        <div className="letter-footage">
          <span>{portrait ? '9 ∶ 16' : '16 ∶ 9'}</span> · 14 秒 · 无声
          {busy && <strong> {progress}%</strong>}
        </div>
        {busy && <progress aria-label="生成飞行短片" max="100" value={progress} />}
        <div className="mail-actions">
          <button
            type="button"
            className="mail-cinema"
            disabled={!busy && !file && (!supported || frame === 'loading')}
            onClick={run}
          >
            {busy ? <Square /> : file ? <Download /> : frame === 'fault' ? <RefreshCw /> : <Film />}
            {!busy && !file && frame === 'fault' ? '重新取景' : label}
          </button>
        </div>
        <p role="status">{note}</p>
      </div>
    </section>
  )
}
