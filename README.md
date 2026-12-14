# 剧云策 PC 创作者端

Vue 3、Vite、Element Plus。公开首页和任务广场可直接浏览，工作区、我的任务和任务详情需要登录。

## 开发与验证

使用 Node.js `^20.19.0 || >=22.12.0`。在仓库根目录执行 `npm ci`，再执行 `npm run dev`，打开 http://localhost:3001/user/ 。

`.env.local` 中的 `VITE_API_TARGET` 默认指向 `http://localhost:8080`。开发代理会移除 `VITE_APP_BASE_API` 前缀（默认 `/dev-api`）。媒体回源由 `VITE_REMOTE_MEDIA_BASE` 和 `VITE_LOCAL_PROFILE_DIR` 控制。

`npm test` 运行 Node 单元测试，`npm run build` 生成 `dist/`，`npm run gate` 依次执行测试和构建。

## 登录与部署

`src/auth.js` 校验 `userId` 和普通用户类型 `01/02/03`。创作者端和企业端分别保存令牌，业务权限由后端校验。排查登录回跳时检查 `safeRedirect` 和 `src/router.js` 的守卫。接口见[后端联调说明](../smart-script-backend/docs/contracts/README.md)。

将 `dist/` 内容部署到 `/user/`，深层链接刷新时回退到 `/user/index.html`。生产网关去掉站点根路径 `/prod-api/` 的前缀后再转发，保留 `/profile/` 媒体路径和 `/ws` WebSocket 升级。下列路由均为应用内部路径。

## 创作与接单

| 路由 | 行为 |
| --- | --- |
| `/works` | 作品列表与创作入口。旧地址 `/works/create` 由 `src/routes/works.js` 转到工作区或已有作品 |
| `/works/create/ai`、`/works/create/ai/blueprint` | 发起 AI 创作、查看和确认蓝图 |
| `/works/:id`、`/works/:id/studio` | 作品详情、编辑章节和分镜 |
| `/works/videos/create`、`/works/videos/collection/:workId`、`/works/videos/:videoId` | 视频创建、作品合集与视频详情 |
| `/demand`、`/demand/mine`、`/demand/:id` | 浏览、接单与交付。买方发布入口在企业端 |

业务请求集中在 `src/api/creator.js`。排查 AI 中断时先区分后台任务及 SSE 请求，前者用会话 ID 查询进度，后者检查事件流和结束标记。

## 浏览器回归

先执行 `npx playwright install chromium`。开发服务运行时执行 `npm run test:browser`，默认访问 `http://127.0.0.1:3001/user`，可用 `PREVIEW_URL` 覆盖。该脚本拦截 API，真实服务需另做联调。

AI、编辑器和删除流程分别有 `test:ai-create`、`test:ai-stream`、`test:ai-skill`、`test:editor-entry`、`test:work-deletion`。三端都构建后运行 `npm run test:paths` 检查同站部署。截图与结果写入 `docs/screenshots/`。
