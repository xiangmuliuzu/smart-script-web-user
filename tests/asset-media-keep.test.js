import test from 'node:test'
import assert from 'node:assert/strict'
import { keepAssetFields } from '../src/utils/blueprint.js'

// 台账重解析与 AI 整段整理都只产出文本字段：图片必须带回，否则用户看到的图会整批消失。
test('台账重解析出的条目带回原有三视图与证件照', () => {
  const previous = [
    { key: 'c-ghfbh', name: '顾长宁', role: '杂役', portraitUrl: '/profile/a-idphoto.jpg', threeViewUrls: { front: '/profile/a-front.jpg', side: '/profile/a-side.jpg' } },
    { key: 'c-syz', name: '沈砚舟', role: '掌门' }
  ]
  const fromLedger = [
    { key: 'c-ghfbh', name: '顾长宁', role: '外门弟子' },
    { key: 'c-syz', name: '沈砚舟', role: '掌门' }
  ]
  const merged = keepAssetFields(fromLedger, previous)
  assert.equal(merged[0].portraitUrl, '/profile/a-idphoto.jpg')
  assert.deepEqual(merged[0].threeViewUrls, { front: '/profile/a-front.jpg', side: '/profile/a-side.jpg' })
  assert.equal(merged[0].role, '外门弟子', '文本字段以台账为准')
  assert.equal(merged[1].portraitUrl, undefined, '没有图的条目不造假值')
})

test('改名后仍按编辑中的新名字找回原图', () => {
  const previous = [{ key: 'c-old', name: '顾长宁', threeViewUrls: { front: '/profile/a-front.jpg' } }]
  const fromLedger = [{ key: 'c-new', name: '顾长安' }]
  const merged = keepAssetFields(fromLedger, previous, { name: '顾长安', entry: previous[0] })
  assert.deepEqual(merged[0].threeViewUrls, { front: '/profile/a-front.jpg' })
})

test('整理结果已有的视角不被旧资料覆盖', () => {
  const previous = [{ key: 'c-1', name: '姜晚照', threeViewUrls: { front: '/profile/old-front.jpg', side: '/profile/old-side.jpg' } }]
  const incoming = [{ key: 'c-1', name: '姜晚照', threeViewUrls: { front: '/profile/new-front.jpg' } }]
  const merged = keepAssetFields(incoming, previous)
  assert.deepEqual(merged[0].threeViewUrls, { front: '/profile/new-front.jpg', side: '/profile/old-side.jpg' })
})

test('物品沿用 imageUrl，新增人物不带别人的图', () => {
  const previous = [
    { key: 'i-tape', name: '开盘母带', imageUrl: '/profile/tape.jpg', threeViewUrls: { front: '/profile/tape-front.jpg' } }
  ]
  const incoming = [
    { key: 'i-tape', name: '开盘母带', desc: '十年前的节目母带' },
    { key: 'c-new', name: '新人物' }
  ]
  const merged = keepAssetFields(incoming, previous)
  assert.equal(merged[0].imageUrl, '/profile/tape.jpg')
  assert.deepEqual(merged[0].threeViewUrls, { front: '/profile/tape-front.jpg' })
  assert.equal(merged[1].imageUrl, undefined)
  assert.equal(merged[1].threeViewUrls, undefined)
})

test('资料为空时不报错', () => {
  assert.deepEqual(keepAssetFields(undefined, undefined), [])
  assert.deepEqual(keepAssetFields([], null), [])
})
