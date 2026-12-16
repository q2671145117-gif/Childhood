import test from 'node:test'
import assert from 'node:assert/strict'
import { colorName, sample, extract, sheet, nearest } from '../src/pigment.ts'

function print(...row) {
  return {
    width: row.length,
    height: 1,
    data: Uint8ClampedArray.from(row.flatMap((c) => [c >> 16, (c >> 8) & 255, c & 255, 255])),
  }
}

test('every pigment is found at the reported location on the paper', () => {
  const study = print(
    0xebeedf,
    0x9495b0,
    0x0a2132,
    0xcddedc,
    0x6abaee,
    0x5ba6e0,
    0x33bba1,
    0xc1345a,
    0xc12454,
  )
  const palette = extract(study)
  assert.equal(palette.length, 5)
  for (const drop of palette) assert.equal(drop.hex, sample(study, drop.x, drop.y).hex)
  assert.ok(Math.abs(palette.reduce((sum, c) => sum + c.weight, 0) - 1) < 1e-6)
  assert.deepEqual(extract(study), palette)
})

test('edge clicks, single-colour and two-colour photographs', () => {
  const sky = print(0x70afea, 0x70afea, 0x70afea, 0x70afea)
  assert.equal(extract(sky).length, 1)
  assert.equal(colorName(extract(sky)[0]), '晴空蓝')
  const sunset = print(0xd2262c, 0xd2262c, 0xf6a328, 0xd2262c, 0xf6a328)
  assert.equal(sample(sunset, 1, 1).hex, '#F6A328')
  assert.equal(sample(sunset, -0.01, 0).hex, '#D2262C')
  const warm = extract(sunset)
  assert.equal(warm.length, 2)
  assert.equal(nearest(sample(print(0xe02425), 0, 0), warm).hex, '#D2262C')
})

test('a colour sheet visits each original index once no matter how large the room', () => {
  for (const size of [1, 2, 7, 24, 25, 240, 301, 7937]) {
    const { count } = sheet(size, 0)
    const seen = new Set()
    for (let first = 0; first < count; first++) {
      const { items } = sheet(size, first)
      assert.ok(items.length <= 24)
      for (const i of items) {
        assert.equal(sheet(size, i).active, first)
        assert.ok(!seen.has(i))
        seen.add(i)
      }
    }
    assert.equal(seen.size, size)
  }
})
