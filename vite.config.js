import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { remoteMediaFallback } from './vite.media-fallback'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const prefix = env.VITE_APP_BASE_API || '/dev-api'
  const target = env.VITE_API_TARGET || 'http://127.0.0.1:8080'
  return {
    base: '/user/',
    plugins: [
      vue(),
      // 本机 uploadPath 缺的媒体从远端存储回源（仅 dev server 生效）
      remoteMediaFallback({
        apiPrefix: prefix,
        apiTarget: target,
        remoteBase: env.VITE_REMOTE_MEDIA_BASE,
        localDir: env.VITE_LOCAL_PROFILE_DIR
      })
    ],
    optimizeDeps: {
      include: ['vue', 'vue-router', 'element-plus', '@element-plus/icons-vue']
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return
            if (id.includes('element-plus')) return 'vendor-element'
            if (id.includes('quill')) return 'vendor-quill'
            if (id.includes('qrcode') || id.includes('dompurify')) return 'vendor-rich'
            if (id.includes('vue-router') || id.includes('/vue/') || id.includes('@vue/')) return 'vendor-vue'
          }
        }
      }
    },
    server: {
      port: 3001,
      strictPort: true,
      warmup: {
        clientFiles: ['./src/main.js', './src/App.vue', './src/layout/index.vue']
      },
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
