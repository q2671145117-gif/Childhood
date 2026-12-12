export type Photo = {
  id: string
  src: string
  thumb: string
  width: number
  height: number
  date: string
  title: string
  category: 'teacher' | 'kids'
  child: string
  caption: string
  deleted?: boolean
}
export type Settings = { covers: string[]; intro: string; letter: string }
export type GalleryProps = { photos: Photo[]; open: (list: Photo[], index: number) => void }
