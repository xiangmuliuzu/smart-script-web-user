// 旧编辑页已下线：/works/create 只做兼容重定向，作品编辑统一进入 v3 工作台。
// 带正整数 workId 的旧链接按原意图落到大纲或分镜视图；否则回「我的作品」。
export function redirectLegacyCreate(to) {
  const workId = Number(to.query.workId)
  if (Number.isSafeInteger(workId) && workId > 0) {
    if (to.query.mode === 'storyboard') return { path: `/works/${workId}/studio`, query: { view: 'chapter', tab: 'storyboard' } }
    return { path: `/works/${workId}/studio`, query: { view: 'outline' } }
  }
  return { path: '/works', query: to.query.entry === 'import' ? { start: 'import' } : {} }
}

export const workChildren = [
  { path: '', component: () => import('../views/works/index.vue'), meta: { title: '我的作品' } },
  { path: 'create', redirect: redirectLegacyCreate, meta: { title: '创作上传', editor: true } },
  // v3 起稿（Screen 1：作品设定）与资料确认（Screen 2：AI Story Blueprint）。
  { path: 'create/ai', component: () => import('../views/works/ai/AiCreate.vue'), meta: { title: 'AI 起稿', editor: true, ai: true } },
  { path: 'create/ai/blueprint', component: () => import('../views/works/ai/BlueprintConfirm.vue'), meta: { title: '资料确认', editor: true, ai: true } },
  // 视频模块必须排在 `:id(\\d+)` 之前，否则 videos 会被数字作品路由抢先匹配。
  { path: 'videos/create', component: () => import('../views/works/videos/VideoCreate.vue'), meta: { editor: true } },
  // 合集 = 同一作品的视频列表，只是展示分组，不参与审核与发布。
  { path: 'videos/collection/:workId(\\d+)', component: () => import('../views/works/videos/VideoCollection.vue') },
  { path: 'videos/:videoId(\\d+)', component: () => import('../views/works/videos/VideoDetail.vue') },
  { path: ':id(\\d+)', component: () => import('../views/works/Detail.vue'), meta: { title: '作品详情' } },
  // v3 创作者工作台（Screen 3）：query view/chapter/tab 决定视图与章节。
  { path: ':id(\\d+)/studio', component: () => import('../views/works/studio/Studio.vue'), meta: { title: '创作工作台', editor: true, studio: true } }
]
