import test from 'node:test'
import assert from 'node:assert/strict'
import { copyrightMaterialItems } from '../src/utils/copyright.js'

const oneFile = JSON.stringify([{ url: '/profile/upload/long_text_111.docx', filename: '附件6.1：接口设计文档.docx', fileType: 'document' }])
const anotherFile = JSON.stringify([{ url: '/profile/upload/long_text_222.pdf', filename: '补充说明.pdf', fileType: 'pdf' }])

test('material items parse a normal JSON array', () => {
  const items = copyrightMaterialItems(oneFile)
  assert.equal(items.length, 1)
  assert.equal(items[0].name, '附件6.1：接口设计文档.docx')
  assert.equal(items[0].url, '/profile/upload/long_text_111.docx')
})

test('material items split legacy supplement-concatenated JSON instead of comma fragments', () => {
  const legacy = oneFile + '\n--- supplement ---\n' + anotherFile
  const items = copyrightMaterialItems(legacy)
  assert.equal(items.length, 2)
  assert.deepEqual(items.map(item => item.name), ['附件6.1：接口设计文档.docx', '补充说明.pdf'])
  assert.ok(items.every(item => !item.name.includes('"filename"')))
})

test('material items unwrap double-encoded JSON strings', () => {
  const items = copyrightMaterialItems(JSON.stringify(oneFile))
  assert.equal(items.length, 1)
  assert.equal(items[0].name, '附件6.1：接口设计文档.docx')
})

test('material items still accept legacy comma-separated urls', () => {
  const items = copyrightMaterialItems('/profile/a.pdf,/profile/b.pdf')
  assert.deepEqual(items.map(item => item.name), ['a.pdf', 'b.pdf'])
})
