import test from 'node:test'
import assert from 'node:assert/strict'
import { indexPrints, searchPrints } from '../src/photographSearch.ts'

const work = {
  title: '蒲公英 No. 6',
  caption: '绿叶里的小雨',
  child: '小弦',
  date: '2026-04-03',
  category: 'kids',
  creator: { id: 'secret-7', name: '阿乐', letter: '私人信件' },
  subjectIds: ['private-subject'],
  subjects: [
    { id: 'person-secret-1', name: '小荷', published: true },
    { id: 'person-secret-2', name: '小杏', published: true, wish: '独家愿望' },
    { id: 'person-secret-3', name: '未公开姓名', published: false },
  ],
  metadata: { internal: '内部备注' },
  src: 'https://example.org/nickname',
}
const index = indexPrints([
  work,
  {
    title: '下雨啦',
    child: '',
    caption: '蒲公英',
    photographerLabel: '小陈老师',
    date: '2026-03-04',
    category: 'teacher',
  },
])
const results = (...args) => searchPrints(index, ...args).map((item) => item.index)

test('group portraits include all public subject credits, independent of who took the picture', () => {
  assert.deepEqual(results('小杏 2026年4月'), [0])
  assert.deepEqual(results('小弦 小荷 小杏', '', 'kids'), [0])
  assert.deepEqual(results('小杏', '', 'teacher'), [])
  for (const term of ['独家愿望', 'person-secret-2', '未公开姓名']) assert.deepEqual(results(term), [])
})

test('find uses the camera day with Chinese, slash, compact and full-width dates', () => {
  for (const term of [
    '2026.4.3',
    '2026-04-03',
    '04/03',
    '２０２６／４／３',
    '20260403',
    '4月3号',
    '４月３日',
    '2026年04月',
    '2026.4',
    '2026年4月3日',
    '4月',
    '3日',
  ]) {
    assert.deepEqual(results(term), [0], term)
  }
  assert.deepEqual(results('3月4日'), [1])
  assert.deepEqual(results('4月23日'), [])
  assert.deepEqual(results('2026年'), [0, 1])
  assert.deepEqual(results('2026-02'), [])
})
test('title, public credit and story intersect with date and source without matching hidden fields', () => {
  assert.deepEqual(results(' 小弦 ＮＯ６、雨 '), [0])
  assert.deepEqual(results('阿乐 2026-04'), [0])
  assert.deepEqual(results('小陈 老师'), [1])
  assert.deepEqual(results('蒲公英'), [0, 1])
  assert.deepEqual(results('蒲公英', '', 'teacher'), [1])
  assert.deepEqual(results('蒲公英', '2026-04-03', 'teacher'), [])
  assert.deepEqual(results('蒲公英', '2026-04-03', 'kids'), [0])
  for (const word of ['private', 'secret', '内部备注', '私人信件', 'nickname']) {
    assert.deepEqual(results(word), [], word)
  }
})
