import { limit, type Print, type Settings } from './sequence.ts'

// A take contains instructions and references. It never copies a bitmap,
// keeps the File or puts an edit in browser history. The same eight image
// budget covers removed prints, so an old edit can expire on import.
export type Take = {
  prints: Print[]
  settings: Settings
  at: number
  index: number
}
type Entry = { label: string; take: Take }

export class Takes {
  private before: Entry[] = []
  private after: Entry[] = []
  private group = ''
  private held = new Map<number, Print>()

  private release: (print: Print) => void
  constructor(release: (print: Print) => void) {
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
    const visit = (a: Entry) => a.take.prints.forEach((p) => keep.add(p.id))
    this.before.forEach(visit)
    this.after.forEach(visit)
    return keep
  }

  remember(take: Take, label: string, group = '') {
    if (!group || group !== this.group) {
      this.before.push({ take, label })
      if (this.before.length > 40) this.before.shift()
      this.after = []
    }
    this.group = group
  }

  // A batch is registered only after every photo has decoded. A failed or
  // cancelled import changes neither the timeline nor the redo stack.
  imported(prints: Print[]) {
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

  step(now: Take, undo: boolean) {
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
