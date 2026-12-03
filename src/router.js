import { createRouter, createWebHistory } from 'vue-router'
import { getToken, safeRedirect } from './auth.js'
import { portal } from './portal.js'
import { workChildren } from './routes/works.js'
// 任务广场与工作台平级：同一 layout 下另起一条顶级路由，创作端只接单，不含发布入口。
const demandChildren = [
  { path: '', component: () => import('./views/demand/Square.vue'), meta: { title: '任务广场' } },
  { path: 'mine', component: () => import('./views/demand/MyTasks.vue'), meta: { title: '我的任务', requiresAuth: true } },
  { path: ':id(\\d+)', component: () => import('./views/demand/Detail.vue'), meta: { title: '任务详情', requiresAuth: true } }
]
const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), scrollBehavior: () => ({ top: 0 }), routes: [
  { path: '/', component: () => import('./views/Home.vue'), meta: { title: '首页', public: true } },
  { path: '/login', component: () => import('./views/Login.vue') },
  { path: '/session', redirect: '/works' },
  { path: '/session-check', component: () => import('./views/Session.vue') },
  { path: '/works', component: () => import('./layout/index.vue'), children: workChildren },
  // 任务广场与工作台平级：任务广场是整页宽版布局，不展示工作台左侧常驻目录。
  { path: '/demand', component: () => import('./views/demand/Entry.vue'), meta: { title: '任务广场', public: true }, children: [
    { path: '', component: () => import('./layout/index.vue'), meta: { editor: true }, children: demandChildren }
  ] },
  { path: '/:pathMatch(.*)*', redirect: '/works' }
] })
router.beforeEach(to => {
  if (to.path === '/works' && to.query.module === 'orders' && to.query.tab === 'session') {
    return { path: '/works', query: { ...to.query, module: 'inbox' }, replace: true }
  }
  document.title = '剧云策 · ' + (to.meta.title || portal.label)
  if (!getToken() && to.path !== '/login' && (!to.meta.public || to.meta.requiresAuth)) return { path: '/login', query: { redirect: safeRedirect(to.fullPath) } }
  if (getToken() && to.path === '/login') return safeRedirect(to.query.redirect)
})
export default router
