import { limit, type Print, type Settings } from './sequence.ts'

// Undo for local montages and video edits. Takes share references to
// the same eight source items (including removed items). Never put an
// edit in browser history or copy bitmaps and video data for undo.
export type Take<Frame = Print, Options = Settings> = {
  prints: Frame[]
  settings: Options
  at: number
  index: number
  solo?: number
}
type Entry<Frame, Options> = { label: string; take: Take<Frame, Options> }

export class Takes<Frame extends { id: number } = Print, Options = Settings> {
  private before: Entry<Frame, Options>[] = []
  private after: Entry<Frame, Options>[] = []
  private group = ''
  private held = new Map<number, Frame>()

  private release: (print: Frame) => void
  constructor(release: (print: Frame) => void) {
    this.release = release
  }

  get labels() {
    return { undo: this.before.at(-1)?.label, redo: this.after.at(-1)?.label }
  }

  separate() {
    this.group = ''
  }

  private referenced() {
    const keep = new Set<number>()
    const visit = (a: Entry<Frame, Options>) => a.take.prints.forEach((p) => keep.add(p.id))
    this.before.forEach(visit)
    this.after.forEach(visit)
    return keep
  }

  remember(take: Take<Frame, Options>, label: string, group = '') {
    if (!group || group !== this.group) {
      this.before.push({ take, label })
      if (this.before.length > 40) this.before.shift()
      this.after = []
    }
    this.group = group
  }

  // A batch is registered only after every item has decoded. A failed or
  // cancelled import changes neither the timeline nor the redo stack.
  imported(prints: Frame[]) {
    this.separate()
    this.after = []
    const active = new Set(prints.map((p) => p.id))
    let ids = this.referenced()
    const spare = () => [...ids].filter((id) => !active.has(id)).length
    while (this.before.length && active.size + spare() > limit) {
      this.before.shift()
      ids = this.referenced()
    }
    for (const [id, p] of this.held) {
      if (!active.has(id) && !ids.has(id)) {
        this.release(p)
        this.held.delete(id)
      }
    }
    for (const print of prints) this.held.set(print.id, print)
  }

  step(now: Take<Frame, Options>, undo: boolean) {
    this.separate()
    const entry = (undo ? this.before : this.after).pop()
    if (!entry) return
    const dest = undo ? this.after : this.before
    dest.push({ take: now, label: entry.label })
    return entry.take
  }

  close() {
    for (const print of this.held.values()) this.release(print)
    this.held.clear()
    this.before = []
    this.after = []
    this.separate()
  }
}
