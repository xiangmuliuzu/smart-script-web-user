import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { remoteMediaFallback } from '../vite.media-fallback.js'

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
}

/** 把插件挂到一个真实 http 服务上，next 落到 404，返回端口与关闭函数 */
async function serveWithFallback(remoteBase) {
  let handler = null
  const plugin = remoteMediaFallback({
    apiPrefix: '/dev-api',
    apiTarget: 'http://127.0.0.1:1',
    remoteBase,
    localDir: path.join(os.tmpdir(), 'media-fallback-empty-' + process.pid)
  })
  plugin.configureServer({ middlewares: { use: (fn) => { handler = fn } } })
  const dev = http.createServer((req, res) => {
    handler(req, res, () => { res.writeHead(404); res.end('next') })
  })
  const port = await listen(dev)
  return { url: `http://127.0.0.1:${port}`, close: () => { dev.closeAllConnections(); dev.close() } }
}

test('浏览器中途放弃回源图片时，dev server 进程不再被打死', { timeout: 20000 }, async () => {
  const upstream = http.createServer((req, res) => {
    if (!req.url.includes('/slow_')) {
      res.writeHead(200, { 'content-type': 'image/png' })
      res.end(Buffer.alloc(2048))
      return
    }
    res.writeHead(200, { 'content-type': 'image/png' })
    res.write(Buffer.alloc(64 * 1024))
    // 之后不再写完：旧实现里 4 秒的 AbortSignal.timeout 会掐断 body，
    // Readable 抛 TimeoutError 且无人接 error，整个 vite 进程直接退出
    const keep = setInterval(() => res.write(Buffer.alloc(1024)), 500)
    keep.unref()
    res.on('close', () => clearInterval(keep))
  })
  const upstreamPort = await listen(upstream)
  const dev = await serveWithFallback(`http://127.0.0.1:${upstreamPort}`)

  let uncaught = null
  const onError = (err) => { uncaught = err }
  process.on('uncaughtException', onError)
  try {
    for (let i = 0; i < 3; i += 1) {
      const req = http.get(`${dev.url}/profile/upload/slow_${i}.png`)
      await new Promise((resolve) => {
        req.on('response', (res) => {
          res.once('data', () => { req.destroy(); resolve() })
        })
        req.on('error', () => resolve())
      })
    }
    await new Promise((resolve) => setTimeout(resolve, 800))

    const alive = await fetch(`${dev.url}/profile/upload/after.png`)
    assert.equal(alive.status, 200, '放弃几张图之后，后续图片请求仍应正常回源')
    await alive.arrayBuffer()
    assert.equal(uncaught, null, '回源中断不得抛出未处理的 stream error')
  } finally {
    process.removeListener('uncaughtException', onError)
    upstream.closeAllConnections(); upstream.close(); dev.close()
  }
})

test('上游响应头超时仍交回原有代理链', { timeout: 20000 }, async () => {
  const upstream = http.createServer(() => { /* 只连不回，触发响应头超时 */ })
  const upstreamPort = await listen(upstream)
  const dev = await serveWithFallback(`http://127.0.0.1:${upstreamPort}`)
  try {
    const res = await fetch(`${dev.url}/profile/upload/hang.png`)
    assert.equal(res.status, 404)
    assert.equal(await res.text(), 'next')
  } finally {
    upstream.closeAllConnections(); upstream.close(); dev.close()
  }
})
