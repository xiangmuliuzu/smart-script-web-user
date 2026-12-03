import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeRedirect } from '../src/auth.js'
import { workChildren } from '../src/routes/works.js'

test('视频详情路由排在作品详情路由之前', () => {
  const paths = workChildren.map(route => route.path)
  const videoIndex = paths.indexOf('videos/:videoId(\\d+)')
  const workIndex = paths.indexOf(':id(\\d+)')
  assert.ok(videoIndex >= 0 && videoIndex < workIndex, `videos=${videoIndex} works=${workIndex}`)
})

test('视频新建路由存在且为编辑态', () => {
  const route = workChildren.find(item => item.path === 'videos/create')
  assert.ok(route, '缺少 videos/create 路由')
  assert.equal(route.meta.editor, true)
})

test('视频合集路由存在并排在作品详情之前', () => {
  const paths = workChildren.map(route => route.path)
  const collectionIndex = paths.indexOf('videos/collection/:workId(\\d+)')
  const workIndex = paths.indexOf(':id(\\d+)')
  assert.ok(collectionIndex >= 0, '缺少 videos/collection 路由')
  assert.ok(collectionIndex < workIndex, `collection=${collectionIndex} works=${workIndex}`)
})

test('视频链接登录后可回跳', () => {
  assert.equal(safeRedirect('/works/videos/create'), '/works/videos/create')
  assert.equal(safeRedirect('/works/videos/collection/84'), '/works/videos/collection/84')
  assert.equal(safeRedirect('/works/videos/12'), '/works/videos/12')
  assert.equal(safeRedirect('/works/videos/0'), '/session')
  assert.equal(safeRedirect('/works/videos/create/extra'), '/session')
})
