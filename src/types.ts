export type Person = {
  id: string
  name: string
  coverId?: string
  wish?: string
  letter?: string
  entries?: { date: string; text: string }[]
  published?: boolean
  managed?: boolean
}

export type Photo = {
  id: string
  src: string
  thumb: string
  width: number
  height: number
  date: string
  title: string
  category: 'teacher' | 'kids'
  /** Short display label. Cloud relationships use stable IDs, never this label as a key. */
  child: string
  caption: string
  deleted?: boolean
  trashVersion?: string
  cloud?: boolean
  photographerId?: string
  photographerLabel?: string
  creatorId?: string
  subjectIds?: string[]
  creator?: Person
  photographer?: Person
  subjects?: Person[]
  published?: boolean
  pending?: boolean
  homeOnly?: boolean
  mediaKey?: string
  downloadAllowed?: boolean
  downloadSrc?: string
  originalSrc?: string
  album?: Record<string, unknown>
  metadata?: Record<string, unknown>
}
export type Upload = Omit<Photo, 'src' | 'thumb'> & { src: File; thumb: Blob }
export type Edits = Partial<
  Pick<
    Photo,
    | 'category'
    | 'date'
    | 'child'
    | 'title'
    | 'caption'
    | 'deleted'
    | 'photographerId'
    | 'photographerLabel'
    | 'subjectIds'
    | 'creatorId'
  >
>
export type DraftOrigin = 'new' | 'existing'
export type UploadReport = {
  saved: number
  /** Newly saved or already-matched drafts for this private upload. */
  drafts?: { id: string; origin: DraftOrigin }[]
  duplicates: string[]
  failed: { id: string; message: string }[]
  queued?: number
  stopped?: 'service' | 'pause'
  stoppedAt?: string
}
export type UploadStage = (label: string, verified: number, parts: number) => void
export type UploadControl = {
  pause: AbortSignal
  oneNew?: boolean
  stage: (position: number, label: string, verified: number, parts: number) => void
}
export type Settings = { covers: string[]; intro: string; letter: string }
export type GalleryProps = {
  photos: Photo[]
  open: (list: Photo[], index: number, mode?: 'play' | 'tray') => void
}
export type Progress = (done: number, total: number) => void
export type TrashTarget = { id: string; version?: string }
export type TrashReview = TrashTarget & { stamp?: string; files?: number; shared?: number; pending?: boolean }
export type Change =
  | { purge: TrashReview[]; onProgress?: Progress }
  | { uploads: Upload[]; onProgress?: Progress; control?: UploadControl }
  | { ids: string[]; patch: Edits }
  | { settings: Partial<Settings> }
  | { reset: true }
  | { ids: string[]; action: 'publish' | 'unpublish' }
  | { personId: string; action: 'publish' | 'unpublish' }
  | { newPerson: string }
  | { siteAction: 'publish' | 'unpublish' }
