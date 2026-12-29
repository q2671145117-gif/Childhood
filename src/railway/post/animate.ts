import { animate } from '../../filmLab/animation'
import { stamp, type Picture, type Point, stock } from './paper'
import { period, tide } from './tide'

// Retain integer margins and the exact paper aspect in both sizes. None of
// the canvases in this module are sourced from a visitor's photographs.
export async function makeFilm(
  picture: Picture,
  paper: HTMLCanvasElement,
  seal: HTMLCanvasElement,
  spot: Point | undefined,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const { portrait } = picture.view
  return animate(
    portrait
      ? [
          [1024, 1568],
          [704, 1078],
        ]
      : [
          [1410, 1020],
          [940, 680],
        ],
    period,
    signal,
    progress,
    (frame, dispose) => {
      const edge = document.createElement('canvas')
      dispose(() => {
        edge.width = edge.height = 0
      })
      const { width, height } = frame.canvas
      edge.width = width
      edge.height = height
      const mat = edge.getContext('2d')
      if (!mat) throw Error('canvas')
      const size = stock(portrait)
      const margin = (width * 48) / size.width
      // The grain, lettering and ink form one stationery layer. A translucent
      // stamp over the margin must not accumulate colour on successive passes.
      mat.drawImage(paper, 0, 0, width, height)
      mat.clearRect(margin, margin, width - margin * 2, height - margin * 4)
      if (spot) stamp(mat, seal, spot)
      return (_, fraction) => {
        if (mat.isContextLost?.()) throw Error('canvas')
        tide(frame, picture, fraction)
        frame.drawImage(edge, 0, 0)
      }
    },
  )
}
