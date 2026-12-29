import type { Person, Photo } from './types'

export type Attribution = { name: string; roles: string[] }

// Answer "whose work is this?" only from the public relationships in
// this particular volume. Names may repeat across different children.
export function leafCredit(
  photo: Photo,
  owner: Pick<Person, 'name'> & Partial<Pick<Person, 'id' | 'published'>>,
): Attribution | undefined {
  if (
    !owner.id ||
    !owner.name.trim() ||
    photo.deleted ||
    photo.homeOnly ||
    photo.pending ||
    photo.published === false
  )
    return
  if (!photo.cloud) {
    if (photo.child !== owner.id) return
    return { name: owner.name, roles: [photo.category === 'kids' ? '拍摄' : '出镜'] }
  }
  if (!photo.published || !owner.published) return
  const belongs = (person?: Person) => person?.id === owner.id && !!person?.published
  const roles = []
  if (belongs(photo.photographer)) roles.push('拍摄')
  if (belongs(photo.creator)) roles.push('创作')
  if (photo.subjects?.some(belongs)) roles.push('出镜')
  return roles.length ? { name: owner.name, roles } : undefined
}
