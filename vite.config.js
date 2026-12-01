import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { remoteMediaFallback } from './vite.media-fallback'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const prefix = env.VITE_APP_BASE_API || '/dev-api'
  const target = env.VITE_API_TARGET || 'http://localhost:8080'
  return {
    base: '/user/',
    plugins: [
      vue(),
      // 本机 uploadPath 缺的媒体从远端存储回源（仅 dev server 生效）
      remoteMediaFallback({
        apiPrefix: prefix,
        remoteBase: env.VITE_REMOTE_MEDIA_BASE,
        localDir: env.VITE_LOCAL_PROFILE_DIR
      })
    ],
    server: {
      port: 3001,
      strictPort: true,
      proxy: {
        // 业务 API：/dev-api → 后端（剥前缀）
        [prefix]: {
          target,
          changeOrigin: true,
          rewrite: path => path.slice(prefix.length)
        },
        // 静态资源：与 Admin 一致，直接代理 /profile/**，避免未带 API 前缀的图片破图
        '/profile': {
          target,
          changeOrigin: true
        },
        // AI 生图服务（jimeng-demo / 方舟 Seedream 代理），/jimeng/api/generate 与 /jimeng/outputs/** 图片
        '/jimeng': {
          target: env.VITE_IMAGE_API_TARGET || 'http://127.0.0.1:8811',
          changeOrigin: true,
          rewrite: path => path.slice('/jimeng'.length)
        },
        // 实时通知长连接。ws:true 才会转发 Upgrade 握手；生产环境需 Nginx 配
        // proxy_http_version 1.1 + Proxy Upgrade 头，否则浏览器只会拿到 SPA 的 HTML。
        '/ws': {
          target,
          changeOrigin: true,
          ws: true
        }
      }
    }
  }
})
