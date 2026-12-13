<template>
  <Teleport to="body">
    <div v-if="visible" class="ai-progress-dock">
      <section v-if="open" class="ai-progress-card" role="dialog" aria-label="AI 创作进度">
        <header class="ai-progress-head">
          <div>
            <b>AI 创作进度</b>
            <p>{{ workTitle }}</p>
          </div>
          <button class="ai-progress-close" type="button" aria-label="收起进度" @click="open = false">×</button>
        </header>

        <div class="ai-progress-meta">
          <span>{{ doneCount }} / {{ total }} 集</span>
          <b>{{ percent }}%</b>
        </div>
        <div class="ai-progress-bar" aria-hidden="true"><span :style="{ width: percent + '%' }"></span></div>
        <p class="ai-progress-status" :class="{ paused }">{{ statusText }}</p>

        <div class="ai-progress-actions">
          <button class="ai-action quiet" type="button" :disabled="busy" @click="goStudio">进入创作台</button>
          <button v-if="paused" class="ai-action primary" type="button" :disabled="busy" @click="resumeJob">
            {{ busy ? '处理中…' : '继续生成' }}
          </button>
          <button v-else class="ai-action quiet" type="button" :disabled="busy" @click="cancelJob">取消生成</button>
        </div>
      </section>

      <button
        class="ai-ball"
        :class="{ paused, running }"
        type="button"
        :aria-expanded="open"
        aria-haspopup="dialog"
        :aria-label="ballLabel"
        :title="ballLabel"
        @click="open = !open"
      >
        <span class="ai-ball-ring" :style="ringStyle" aria-hidden="true"></span>
        <span class="ai-ball-core" aria-hidden="true">
          <small>AI</small>
          <b>{{ percent }}<i>%</i></b>
        </span>
        <span v-if="running" class="ai-ball-live" aria-hidden="true"></span>
      </button>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePortal } from '../utils/portal.js'

const { api } = usePortal()
const route = useRoute()
const router = useRouter()

const job = ref(null)
const open = ref(false)
const busy = ref(false)
let timer = null
let fetching = false
let unmounted = false

const ACTIVE_STATUSES = ['queued', 'running', 'paused']
const visible = computed(() => Boolean(job.value?.jobId) && ACTIVE_STATUSES.includes(job.value?.status))
const running = computed(() => ['queued', 'running'].includes(job.value?.status))
const paused = computed(() => job.value?.status === 'paused')
const total = computed(() => Number(job.value?.total) || 0)
const doneCount = computed(() => Number(job.value?.doneCount) || 0)
const percent = computed(() => {
  if (!total.value) return 0
  return Math.min(100, Math.floor(doneCount.value / total.value * 100))
})
const workTitle = computed(() => job.value?.workTitle || (job.value?.workId ? `作品 ${job.value.workId}` : '未命名作品'))
const statusText = computed(() => {
  const current = job.value
  if (!current) return ''
  if (current.status === 'queued') return '已提交，正在准备创作台账…'
  if (current.status === 'paused') return current.lastError || '生成已暂停，可继续生成'
  if (current.currentNo) {
    return `正在写第 ${current.currentNo} 集${current.currentTitle ? '：' + current.currentTitle : ''}`
  }
  return 'AI 正在逐集生成，关掉页面也会在后台继续'
})
const ringStyle = computed(() => ({
  background: `conic-gradient(#d8b46a ${percent.value}%, rgba(255, 255, 255, .22) 0)`
}))
const ballLabel = computed(() => {
  if (paused.value) return 'AI 创作已暂停，点击查看进度'
  return `AI 创作进度 ${percent.value}%，点击查看`
})

function schedule(delay = running.value ? 4000 : 15000) {
  if (unmounted) return
  if (timer) clearTimeout(timer)
  // 无活跃任务时不再空转定时轮询，依赖 gen-jobs-changed 事件或页面重新可见时唤醒。
  if (!visible.value) { timer = null; return }
  timer = setTimeout(() => {
    if (document.visibilityState === 'visible') fetchJob()
    else schedule(delay)
  }, delay)
}

async function fetchJob() {
  if (unmounted || fetching) return
  const client = api.value
  if (!client?.getActiveGenJob) return
  fetching = true
  try {
    const latest = await client.getActiveGenJob()
    if (!unmounted) job.value = latest || null
  } catch {
    // 后台轮询失败不打断当前页面；保留上一次进度，等待下一轮。
  } finally {
    fetching = false
    schedule()
  }
}

function refreshNow() {
  if (timer) clearTimeout(timer)
  timer = null
  fetchJob()
}

function goStudio() {
  const workId = job.value?.workId
  if (!workId) return
  open.value = false
  router.push(`/works/${workId}/studio`)
}

async function resumeJob() {
  if (!job.value?.jobId || busy.value) return
  busy.value = true
  try {
    const next = await api.value.resumeGenJob(job.value.workId, job.value.jobId)
    if (next) job.value = { ...job.value, ...next, workTitle: job.value.workTitle }
    ElMessage.success('已继续生成')
    refreshNow()
  } catch (failure) {
    ElMessage.error(failure?.message || '继续生成失败')
  } finally {
    busy.value = false
  }
}

async function cancelJob() {
  if (!job.value?.jobId || busy.value) return
  try {
    await ElMessageBox.confirm('取消后已生成的章节会保留，未生成的集不再继续。是否取消？', '取消批量生成', {
      confirmButtonText: '取消生成',
      cancelButtonText: '继续生成',
      type: 'warning'
    })
  } catch {
    return
  }
  busy.value = true
  try {
    await api.value.cancelGenJob(job.value.workId, job.value.jobId)
    ElMessage.info('已取消，已生成的章节已保留')
    refreshNow()
  } catch (failure) {
    ElMessage.error(failure?.message || '取消生成失败')
  } finally {
    busy.value = false
  }
}

watch(visible, value => { if (!value) open.value = false })
watch(() => route.fullPath, () => { open.value = false })

function onJobsChanged() {
  refreshNow()
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible' && visible.value) refreshNow()
}

onMounted(() => {
  fetchJob()
  window.addEventListener('gen-jobs-changed', onJobsChanged)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  unmounted = true
  if (timer) clearTimeout(timer)
  timer = null
  window.removeEventListener('gen-jobs-changed', onJobsChanged)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style scoped>
.ai-progress-dock {
  position: fixed;
  right: 24px;
  bottom: 26px;
  z-index: 2100;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  font-family: var(--sans, system-ui, sans-serif);
}

.ai-progress-card {
  width: min(330px, calc(100vw - 32px));
  padding: 14px 16px 15px;
  border: 1px solid var(--rule-2, #ddd5c6);
  border-radius: 6px;
  background: #fdfcf9;
  box-shadow: 0 14px 34px rgb(28 26 22 / .18);
}

.ai-progress-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.ai-progress-head b {
  display: block;
  color: var(--ink, #24221e);
  font-family: var(--serif, Georgia, serif);
  font-size: 15px;
  letter-spacing: .02em;
}

.ai-progress-head p {
  margin: 3px 0 0;
  color: var(--ink-3, #8b8578);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-progress-close {
  flex: none;
  width: 24px;
  height: 24px;
  margin: -2px -4px 0 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--ink-3, #8b8578);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.ai-progress-close:hover { background: #f0ece3; color: var(--ink, #24221e); }

.ai-progress-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: 13px;
  color: var(--ink-3, #8b8578);
  font-size: 11.5px;
}

.ai-progress-meta b {
  color: var(--indigo, #1f4e72);
  font-family: var(--serif, Georgia, serif);
  font-size: 20px;
  font-variant-numeric: tabular-nums;
}

.ai-progress-bar {
  height: 6px;
  margin-top: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: #eee8dc;
}

.ai-progress-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #d8b46a, #b78a3c);
  transition: width .35s ease;
}

.ai-progress-status {
  min-height: 32px;
  margin: 9px 0 0;
  color: var(--ink-2, #555047);
  font-size: 11.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.ai-progress-status.paused { color: #9b5b2c; }

.ai-progress-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

.ai-action {
  padding: 6px 11px;
  border: 1px solid var(--rule-2, #ddd5c6);
  border-radius: 3px;
  background: transparent;
  color: var(--ink-2, #555047);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.ai-action:hover { background: #f4efe5; }
.ai-action:disabled { cursor: wait; opacity: .55; }
.ai-action.primary { border-color: var(--indigo, #1f4e72); background: var(--indigo, #1f4e72); color: #fff; }
.ai-action.primary:hover { background: #274f70; }

.ai-ball {
  position: relative;
  width: 60px;
  height: 60px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  box-shadow: 0 10px 26px rgb(28 26 22 / .24);
  cursor: pointer;
  transition: transform .18s ease;
}

.ai-ball:hover { transform: translateY(-2px) scale(1.02); }
.ai-ball:focus-visible { outline: 2px solid #d8b46a; outline-offset: 3px; }

.ai-ball-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
}

.ai-ball-core {
  position: absolute;
  inset: 4px;
  display: grid;
  align-content: center;
  justify-items: center;
  border-radius: 50%;
  background: var(--indigo, #1f4e72);
  color: #fff;
  line-height: 1;
}

.ai-ball-core small {
  margin-bottom: 4px;
  color: #e6c78f;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: .14em;
}

.ai-ball-core b {
  font-family: var(--serif, Georgia, serif);
  font-size: 17px;
  font-variant-numeric: tabular-nums;
}

.ai-ball-core i {
  margin-left: 1px;
  font-family: var(--sans, system-ui, sans-serif);
  font-size: 8px;
  font-style: normal;
  opacity: .72;
}

.ai-ball-live {
  position: absolute;
  top: 2px;
  right: 1px;
  width: 9px;
  height: 9px;
  border: 2px solid #fdfcf9;
  border-radius: 50%;
  background: #d8b46a;
  box-shadow: 0 0 0 0 rgb(216 180 106 / .55);
  animation: ai-ball-pulse 1.8s infinite;
}

.ai-ball.paused .ai-ball-core { background: #8a6a35; }

@keyframes ai-ball-pulse {
  0% { box-shadow: 0 0 0 0 rgb(216 180 106 / .5); }
  70% { box-shadow: 0 0 0 8px rgb(216 180 106 / 0); }
  100% { box-shadow: 0 0 0 0 rgb(216 180 106 / 0); }
}

@media (prefers-reduced-motion: reduce) {
  .ai-ball { transition: none; }
  .ai-ball-live { animation: none; }
  .ai-progress-bar span { transition: none; }
}

@media (max-width: 640px) {
  .ai-progress-dock { right: 14px; bottom: 16px; }
  .ai-ball { width: 54px; height: 54px; }
  .ai-progress-card { width: calc(100vw - 28px); }
}
</style>
