import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'

const MEDIA_ROOT = '/profile/'

/**
 * 共享库里媒体 URL 只记 /profile/**，原件却落在「发起上传那台机器」的磁盘上，
 * 因此本机 dev 服务读不到别人（或服务器）上传的图。本插件只影响 dev server：
 * 本机有原件就照常交给本地后端，本机没有就从远端取，远端也没有就保持原有 404 行为。
 */
export function remoteMediaFallback({ apiPrefix = '', apiTarget = '', remoteBase = '', localDir = '' } = {}) {
  const upstreamBase = (remoteBase || '').replace(/\/+$/, '')
  const normalizedTarget = (apiTarget || '').replace(/\/+$/, '')
  const rootDir = localDir ? path.resolve(localDir) : ''
  // 图库一次打开会并发拉几十张图；不限流时远端慢响应/断流会把 dev server 拖死。
  // 串行化到少量并发， excess 请求排队，超时放宽到能下完大图。
  const MAX_INFLIGHT = 6
  let inflight = 0
  const waiters = []
  const acquire = () => new Promise(resolve => {
    if (inflight < MAX_INFLIGHT) { inflight++; resolve() }
    else waiters.push(resolve)
  })
  const release = () => {
    const next = waiters.shift()
    if (next) next()
    else inflight--
  }
  return {
    name: 'remote-media-fallback',
    apply: 'serve',
    configureServer(server) {
      // 当业务代理目标与远端媒体源同址时直接走 Vite proxy，避免双重回源与丢失上游缓存协商
      if (!upstreamBase || !rootDir || (normalizedTarget && upstreamBase === normalizedTarget)) return
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET') return next()
        const mediaPath = toMediaPath(req.url || '', apiPrefix)
        // 合同材料受 ProfileAccessSigner 签名保护，本地与远端密钥不同，不做回源以免把 403 调成“看起来正常”
        if (!mediaPath || mediaPath.startsWith('/profile/contract/')) return next()
        if (localFileExists(rootDir, mediaPath)) return next()
        acquire()
          .then(() => fetchFromUpstream(upstreamBase, mediaPath, req, res, next))
          .catch(() => safeNext(res, next))
          .finally(release)
      })
    }
  }
}

function safeNext(res, next) {
  try {
    if (!res.headersSent && !res.writableEnded) next()
  } catch {
    try { res.destroy() } catch { /* ignore */ }
  }
}

function toMediaPath(rawUrl, apiPrefix) {
  let clean
  try {
    clean = decodeURIComponent(rawUrl.split('?')[0])
  } catch {
    return null
  }
  const withoutPrefix = apiPrefix && clean.startsWith(`${apiPrefix}/`) ? clean.slice(apiPrefix.length) : clean
  return withoutPrefix.startsWith(MEDIA_ROOT) ? withoutPrefix : null
}

function localFileExists(rootDir, mediaPath) {
  try {
    // 前导斜杠必须去掉：Windows 下 path.resolve 见绝对片段会丢掉 rootDir，把本机原件判成不存在
    const relative = mediaPath.slice('/profile'.length).replace(/^\/+/, '')
    const absolute = path.resolve(rootDir, relative)
    const inside = absolute === rootDir || absolute.startsWith(rootDir + path.sep)
    return inside && fs.existsSync(absolute)
  } catch {
    return false
  }
}

function encodeMediaPath(mediaPath) {
  return mediaPath.split('/').map(encodeURIComponent).join('/')
}

async function fetchFromUpstream(upstreamBase, mediaPath, req, res, next) {
  // 超时只掐「等响应头」：AbortSignal.timeout 会连 body 一起中断，图传到一半被中断时
  // Readable 抛 TimeoutError，pipe 不接 error 事件会把整个 dev server 打死
  const controller = new AbortController()
  const headerTimer = setTimeout(() => controller.abort(), 4000)
  let upstream
  try {
    const forwardHeaders = {}
    if (req.headers['if-none-match']) forwardHeaders['if-none-match'] = req.headers['if-none-match']
    if (req.headers['if-modified-since']) forwardHeaders['if-modified-since'] = req.headers['if-modified-since']
    upstream = await fetch(upstreamBase + encodeMediaPath(mediaPath), {
      redirect: 'follow',
      headers: forwardHeaders,
      signal: controller.signal
    })
  } catch {
    // 离线或远端不可达：交回原有代理链，行为与未装本插件时一致
    clearTimeout(headerTimer)
    return safeNext(res, next)
  }
  clearTimeout(headerTimer)
  if (upstream.status === 304) {
    res.setHeader('cache-control', upstream.headers.get('cache-control') || 'public, max-age=3600')
    const etag = upstream.headers.get('etag')
    if (etag) res.setHeader('etag', etag)
    res.writeHead(304)
    res.end()
    return
  }
  if (!upstream.ok) {
    // cancel() 返回的 Promise 无人接时，流已出错的取消会变成未捕获拒绝杀掉进程
    Promise.resolve(upstream.body?.cancel()).catch(() => {})
    return safeNext(res, next)
  }
  res.setHeader('content-type', upstream.headers.get('content-type') || 'application/octet-stream')
  res.setHeader('cache-control', upstream.headers.get('cache-control') || 'public, max-age=3600')
  const etag = upstream.headers.get('etag')
  const lastModified = upstream.headers.get('last-modified')
  if (etag) res.setHeader('etag', etag)
  if (lastModified) res.setHeader('last-modified', lastModified)
  res.writeHead(upstream.status)
  const source = Readable.fromWeb(upstream.body)
  // 浏览器中途放弃或上游断流：让这一张图失败即可，不能让进程跟着退出
  source.on('error', () => { if (!res.writableEnded) res.destroy() })
  res.on('error', () => source.destroy())
  req.on('close', () => source.destroy())
  source.pipe(res)
}
