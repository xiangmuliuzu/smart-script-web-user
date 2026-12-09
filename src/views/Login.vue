<template>
  <div class="login-wrap">
    <button type="button" class="portal-switch" @click="goOtherPortal">
      <span>切换至{{ portalSwitch.label }}</span>
      <el-icon><Right /></el-icon>
    </button>
    <aside class="login-aside">
      <RouterLink class="back-icon-btn home-link" to="/" aria-label="返回首页" title="返回首页"><el-icon aria-hidden="true"><Back /></el-icon></RouterLink>
      <div class="brand"><b>剧云策</b><span>创作者中心</span></div>
      <blockquote>好故事值得一份<br />盖章的凭证。<footer>创作 · 审核 · 确权 · 收益</footer></blockquote>
      <picture>
        <source :srcset="creatorIllustration" type="image/webp" media="(min-width: 821px)" />
        <img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" width="1254" height="1254" fetchpriority="high" decoding="async" class="login-illustration" alt="编剧使用电脑和笔记创作剧本，桌上摆放分镜与场记板" />
      </picture>
      <div class="fine">剧云策 · 智能剧本创作平台</div>
    </aside>
    <main class="login-main">
      <div class="login-stack">
        <!-- 扫码切换：右上角斜角三角，密码形态显示二维码图标，扫码形态显示电脑图标。
             两个形态共用同一块登录框，切换时只换内容，不再跳页。 -->
        <button
          type="button"
          class="corner-switch"
          :aria-label="mode === 'qr' ? '返回账号密码登录' : '切换到扫码登录'"
          @click="mode = mode === 'qr' ? 'login' : 'qr'"
        >
          <svg v-if="mode !== 'qr'" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4z" fill="none" stroke="currentColor" stroke-width="1.6" />
            <path d="M15 15h2v2h-2zM19 15h1v1h-1zM15 19h1v1h-1zM18 18h2v2h-2z" fill="currentColor" />
          </svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 5.5h17v10h-17z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
            <path d="M8.5 19h7M12 15.5V19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
        <div class="login-form">
          <QrLoginPanel v-if="mode === 'qr'" />
          <template v-else>
            <h1>{{ heading }}</h1><p>{{ subheading }}</p>
            <template v-if="mode === 'login'">
              <el-form ref="formRef" :model="form" :rules="rules" class="auth-form" label-position="top" @submit.prevent="submit">
                <el-form-item label="用户名 / 手机号 / 邮箱" prop="username"><el-input v-model="form.username" placeholder="请输入用户名、手机号或邮箱" autocomplete="username" :prefix-icon="User" /></el-form-item>
                <el-form-item label="密码" prop="password"><el-input v-model="form.password" type="password" placeholder="请输入密码" show-password autocomplete="current-password" :prefix-icon="Lock" /></el-form-item>
                <el-form-item v-if="captchaEnabled" label="验证码"><div class="captcha-row"><el-input v-model="form.code" placeholder="请输入验证码" maxlength="8" autocomplete="off" /><button type="button" class="captcha-img" :disabled="captchaLoading" aria-label="刷新验证码" @click="refreshCaptcha"><img v-if="captchaImage" :src="captchaImage" alt="验证码" /><span v-else>点击重试</span></button></div></el-form-item>
                <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="error-message" />
                <div class="form-options"><el-checkbox v-model="remember">记住密码</el-checkbox><button type="button" class="forgot-link" @click="mode = 'reset'">忘记密码？</button></div>
                <el-button class="login-button" type="primary" native-type="submit" :loading="loading" :disabled="!captchaReady || captchaLoading">登录</el-button>
              </el-form>
              <p class="signup-row">还没有账号？<button type="button" class="forgot-link" @click="mode = 'register'">注册个人账号</button></p>
            </template>
            <AccountPanel
              v-else
              :mode="mode"
              @back="mode = 'login'"
              @switch="mode = $event"
              @registered="onRegistered"
            />
          </template>
        </div>
      </div>
    </main>
  </div>
</template>
<script setup>
import { computed, reactive, ref, onMounted } from 'vue'
import creatorIllustration from '../assets/images/login-creator-v2.webp'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { Back, User, Lock, Right } from '@element-plus/icons-vue'
import { assertUser, getCaptcha, login, safeRedirect } from '../auth.js'
import { portal, portalSwitch, portalSwitchHref } from '../portal.js'
import AccountPanel from '../components/AccountPanel.vue'
import QrLoginPanel from '../components/QrLoginPanel.vue'
const route = useRoute()
const router = useRouter()

// 两端登录态分开存储：点击后直接进入另一端的登录页。
function goOtherPortal() {
  window.location.assign(portalSwitchHref())
}
const formRef = ref(null)
// 登录 / 注册 / 找回密码在同一页切换，不再用弹窗。
const mode = ref('login')
const heading = computed(() => (mode.value === 'register' ? '注册个人账号' : mode.value === 'reset' ? '找回密码' : '登录创作者中心'))
const subheading = computed(() =>
  mode.value === 'register'
    ? '用手机号或邮箱注册剧云策账号，注册后直接进入创作者中心，完成实名认证即可创作。'
    : mode.value === 'reset'
      ? '通过绑定手机号或邮箱接收验证码，重置登录密码。'
      : '用手机号、邮箱或账号登录，管理你的作品、版权与收益。'
)
// 记住密码：勾选后把账号和密码一起写进本机 localStorage，取消勾选立即清除。
// 兼容早期只存账号的纯文本值，读到时按「只有账号」处理。
function readRemembered() {
  let raw = ''
  try { raw = localStorage.getItem(portal.rememberKey) || '' } catch { return {} }
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return typeof parsed === 'string' ? { username: parsed } : parsed || {}
  } catch {
    return { username: raw }
  }
}
const remembered = readRemembered()
const form = reactive({ username: remembered.username || '', password: remembered.password || '', code: '', uuid: '' })
const remember = ref(Boolean(remembered.username || remembered.password))
const loading = ref(false)
const captchaLoading = ref(false)
const captchaEnabled = ref(true)
const captchaReady = ref(false)
const captchaImage = ref('')
const error = ref('')
const rules = { username: [{ validator: (rule, value, callback) => callback(value?.trim() ? undefined : new Error('请输入用户名、手机号或邮箱')), trigger: 'blur' }], password: [{ required: true, message: '请输入密码', trigger: 'blur' }] }
// 注册接口直接返回 App 域会话，注册成功后按登录同等规则落库并进入工作台，无需再手动登录。
async function onRegistered(result) {
  try {
    assertUser(result.user)
    if (typeof result.token !== 'string' || !result.token) throw new Error('登录失败，请稍后重试')
    localStorage.setItem(portal.tokenKey, result.token)
    await router.replace(safeRedirect(route.query.redirect))
  } catch (failure) {
    error.value = failure.message || '注册成功但自动登录失败，请使用新账号手动登录'
    mode.value = 'login'
  }
}
async function refreshCaptcha() {
  if (captchaLoading.value) return
  captchaLoading.value = true
  captchaReady.value = false
  form.code = ''
  form.uuid = ''
  captchaImage.value = ''
  try {
    const result = await getCaptcha()
    captchaEnabled.value = result.captchaEnabled !== false
    form.uuid = result.uuid || ''
    captchaImage.value = result.img ? (result.img.startsWith('data:') ? result.img : 'data:image/gif;base64,' + result.img) : ''
    captchaReady.value = true
    error.value = ''
  } catch (failure) { error.value = failure.message || '验证码加载失败，请重试' }
  finally { captchaLoading.value = false }
}
async function submit() {
  if (loading.value || !captchaReady.value || captchaLoading.value) return
  loading.value = true
  error.value = ''
  try {
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid) return
    if (captchaEnabled.value && !form.code.trim()) { error.value = '请输入验证码'; return }
    await login({ ...form, username: form.username.trim() })
    if (remember.value) localStorage.setItem(portal.rememberKey, JSON.stringify({ username: form.username.trim(), password: form.password }))
    else localStorage.removeItem(portal.rememberKey)
    await router.replace(safeRedirect(route.query.redirect))
  } catch (failure) {
    const message = failure.message || '登录失败，请重试'
    await refreshCaptcha()
    error.value = message
  } finally { loading.value = false }
}
onMounted(refreshCaptcha)
</script>
<style scoped>
.login-button {
  --el-button-bg-color: #171e26;
  --el-button-border-color: #171e26;
  --el-button-hover-bg-color: #244e6b;
  --el-button-hover-border-color: #244e6b;
  --el-button-active-bg-color: #1c3e56;
  --el-button-active-border-color: #1c3e56;
  --el-button-disabled-bg-color: #bdcad3;
  --el-button-disabled-border-color: #bdcad3;
}
.login-main { background: #fff; }
/* 登录框与右上角扫码切换的定位容器：三角按钮固定在框的右上角，随内容高度自然移动。
   宽度与原来的 .login-form 一致，避免在 grid 居中下退化成 fit-content。 */
.login-stack { position: relative; width: 100%; max-width: 344px; }
.corner-switch {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 5;
  width: 64px;
  height: 64px;
  padding: 0;
  border: 0;
  border-radius: 0 3px 0 0;
  background: linear-gradient(225deg, var(--indigo) 0 50%, transparent 50%);
  color: #fff;
  cursor: pointer;
  transition: filter 160ms ease;
}
.corner-switch:hover { filter: brightness(1.12); }
.corner-switch:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.corner-switch svg {
  position: absolute;
  top: 11px;
  right: 11px;
  width: 19px;
  height: 19px;
}
.login-aside {
  position: relative;
  isolation: isolate;
  padding: 40px clamp(32px, 4vw, 64px);
  background: #f5f7f9;
  color: var(--ink);
  border-right: 1px solid var(--rule);
}
.home-link{margin:-10px 0 18px}
.login-aside .brand b { color: var(--ink); font-size: 28px; }
.login-aside .brand span { font-size: 14px; }
.login-aside blockquote {
  margin: 26px 0 auto;
  font-size: clamp(28px, 3vw, 40px);
  line-height: 1.35;
}
.login-aside blockquote footer { margin-top: 12px; color: var(--ink-3); font-size: 15px; }
.login-aside .brand span, .login-aside .fine { color: var(--ink-3); }
.login-illustration {
  position: absolute;
  z-index: -1;
  left: 50%;
  top: 58%;
  transform: translate(-50%, -50%);
  width: 99.36%;
  height: 69%;
  max-width: 772.8px;
  object-fit: contain;
}
@media (max-width: 820px) {
  .login-aside { padding: 22px 26px; border-right: 0; border-bottom: 1px solid var(--rule); }
  .login-illustration { display: none; }
  .login-aside .brand b { font-size: 24px; }
  .login-aside .brand span { display: inline; font-size: 13px; }
  .login-aside blockquote { margin: 20px 0; max-width: 13ch; font-size: 28px; }
  .login-aside blockquote footer { font-size: 14px; }
}
/* 右上角两端切换：轻量胶囊按钮，和登录页的白底/墨色文字同一套语言。 */
.portal-switch {
  position: fixed;
  top: 20px;
  right: 24px;
  z-index: 30;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--rule);
  border-radius: 999px;
  background: rgb(255 255 255 / .72);
  color: var(--ink);
  font-family: inherit;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  backdrop-filter: blur(8px);
  transition: background 160ms ease, border-color 160ms ease, transform 160ms ease;
}
.portal-switch .el-icon { font-size: 13px; }
.portal-switch:hover { background: #fff; border-color: var(--rule-2); }
.portal-switch:active { transform: scale(0.97); }
.portal-switch:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
@media (max-width: 820px) {
  .portal-switch { top: 14px; right: 16px; height: 32px; padding: 0 12px; font-size: 12.5px; }
}
</style>
