import { strict as assert } from 'node:assert'
import test from 'node:test'
import { leafCredit } from '../src/leafCredit.ts'

const owner = { id: 'b', name: '小荷', published: true }
const other = { ...owner, id: 'a' }
const subject = { ...owner, name: '旧昵称' }
const cloud = {
  cloud: true,
  published: true,
  child: owner.name,
  photographerId: owner.id,
  creatorId: owner.id,
  subjectIds: [owner.id],
  subjects: [other],
  photographer: other,
  creator: other,
}

test('a spread uses the public relationships for this child, even when names collide', () => {
  assert.equal(leafCredit(cloud, owner), undefined)
  const group = { ...cloud, subjects: [other, subject, subject], creator: subject }
  assert.deepEqual(leafCredit(group, owner), { name: '小荷', roles: ['创作', '出镜'] })
  assert.deepEqual(leafCredit(group, other), { name: '小荷', roles: ['拍摄', '出镜'] })
  assert.deepEqual(leafCredit({ ...group, photographer: subject }, owner), {
    name: '小荷',
    roles: ['拍摄', '创作', '出镜'],
  })
})

test('suppressed prints, unpublished names and shared volumes cannot acquire a byline', () => {
  const group = { ...cloud, subjects: [owner] }
  for (const change of [
    { deleted: true },
    { pending: true },
    { homeOnly: true },
    { published: false },
    { published: undefined },
  ]) {
    assert.equal(leafCredit({ ...group, ...change }, owner), undefined)
  }
  for (const person of [{ name: '时光合辑' }, { ...owner, published: false }, { ...owner, name: ' ' }])
    assert.equal(leafCredit(group, person), undefined)
  assert.equal(leafCredit({ ...cloud, subjects: [{ ...subject, published: false }] }, owner), undefined)
  assert.equal(
    leafCredit({ ...cloud, creator: undefined, photographer: undefined, subjects: undefined }, owner),
    undefined,
  )
})

test('the on-device collection has a single child label and keeps the two viewpoints distinct', () => {
  const book = { name: '小花', id: '小花' }
  for (const category of ['kids', 'teacher']) {
    assert.deepEqual(leafCredit({ category, child: book.id }, book), {
      name: book.name,
      roles: [category === 'kids' ? '拍摄' : '出镜'],
    })
    assert.equal(leafCredit({ category, child: '小杏' }, book), undefined)
  }
})
