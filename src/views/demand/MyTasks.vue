<template>
  <div class="square-page my-tasks-page">
    <header class="page-head">
      <div class="page-head-copy">
        <p class="page-kicker">任务广场 · 我的任务</p>
        <h1>我的任务</h1>
        <p class="page-note">这里是你接下的任务。每轮交付后由平台验收，验收通过即放出该轮款项并进入你的待结算余额。</p>
      </div>
      <div class="head-actions">
        <button class="btn quiet" type="button" @click="router.push('/demand')">返回任务广场</button>
        <FilterToggle vertical :expanded="filtersVisible" :controls="filterPanelId" @click="filtersVisible = !filtersVisible" />
      </div>
    </header>

    <div class="stats" role="group" aria-label="我的任务统计">
      <div v-for="item in statusStats" :key="item.value" class="stat" style="cursor:default">
        <span class="k">{{ item.label }}</span><span class="n">{{ item.count }}<small> 个</small></span>
      </div>
    </div>

    <form v-show="filtersVisible" :id="filterPanelId" class="toolbar" role="search" @submit.prevent="applyFilters">
      <label class="field search-field">搜索<input v-model="filters.keyword" type="search" placeholder="标题或任务编号"></label>
      <label class="field">状态
        <select v-model="filters.status">
          <option value="">全部状态</option>
          <option v-for="option in demandStatusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <label class="field">任务类型
        <select v-model="filters.taskType">
          <option value="">全部类型</option>
          <option v-for="option in taskTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <label class="field">排序
        <select v-model="filters.sort">
          <option v-for="option in SORT_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <button class="btn sm" type="submit">筛选</button>
      <button class="btn quiet sm" type="button" @click="resetFilters">清空</button>
    </form>

    <LoadState :pending="pending" :error="error" :retry="load" />
    <p v-if="!pending && !error && !list.length" class="load-state">还没有接下的任务，去<router-link class="link" to="/demand">任务广场</router-link>看看</p>
    <div class="task-grid">
      <DemandCard v-for="item in list" :key="item.demandId" :demand="item" mode="mine" @open="goDemandDetail">
        <button class="btn sm" @click.stop="goDemandDetail(item.demandId)">去交付</button>
        <button class="btn sm ghost" @click.stop="openChat(item)">联系平台</button>
      </DemandCard>
    </div>
    <div v-if="total > PAGE_SIZE" class="pager">
      <button class="btn sm ghost" :disabled="pageNum <= 1" @click="turn(-1)">上一页</button>
      <span class="pager-text">第 {{ pageNum }} / {{ pageCount }} 页 · 共 {{ total }} 条</span>
      <button class="btn sm ghost" :disabled="pageNum >= pageCount" @click="turn(1)">下一页</button>
    </div>
  </div>
</template>
<script setup>
import { computed, onMounted, reactive, ref, useId } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { usePortal } from '../../utils/portal.js'
import FilterToggle from '../../components/FilterToggle.vue'
import LoadState from '../../components/LoadState.vue'
import DemandCard from '../../components/demand/DemandCard.vue'
import { demandStatusOptions, taskTypeOptions, SORT_OPTIONS } from '../../utils/demand.js'
const { api, goWorksModule, goDemandDetail, handleError } = usePortal()
const router = useRouter()
// 分页口径与 APP 及 API 默认值一致
const PAGE_SIZE = 20
const list = ref([])
const total = ref(0)
const pageNum = ref(1)
const pending = ref(false)
const error = ref('')
const filtersVisible = ref(false)
const filterPanelId = useId()
const filters = reactive({ status: '', taskType: '', keyword: '', sort: 'created:desc' })
// 统计条按真实状态分别取总数，与列表筛选/分页解耦。
const STATUS_STATS = [
  { value: 'in_progress', label: '进行中' },
  { value: 'completed', label: '已完成' },
  { value: 'failed', label: '已失败' },
  { value: 'closed', label: '已关闭' }
]
const statusStats = ref(STATUS_STATS.map(item => ({ ...item, count: '—' })))
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
async function load() {
  pending.value = true; error.value = ''
  const [sortBy, order] = String(filters.sort).split(':')
  try {
    // mine=claimed 走「我接取的」分支，后端此分支才真正接受 status 过滤（广场分支会忽略它）
    const result = await api.value.listDemands({
      mine: 'claimed',
      status: filters.status || undefined,
      taskType: filters.taskType || undefined,
      keyword: filters.keyword?.trim() || undefined,
      sortBy, order,
      pageNum: pageNum.value, pageSize: PAGE_SIZE,
    })
    list.value = result.list; total.value = result.total
  } catch (failure) { error.value = failure.message || '任务加载失败'; await handleError(failure) }
  finally { pending.value = false }
}
async function loadStats() {
  const rows = await Promise.all(STATUS_STATS.map(async item => {
    try {
      const result = await api.value.listDemands({ mine: 'claimed', status: item.value, pageNum: 1, pageSize: 1 })
      return { ...item, count: Number(result?.total || 0) }
    } catch { return { ...item, count: '—' } }
  }))
  statusStats.value = rows
}
function applyFilters() { pageNum.value = 1; load() }
function resetFilters() { Object.assign(filters, { status: '', taskType: '', keyword: '', sort: 'created:desc' }); applyFilters() }
function turn(offset) {
  const next = pageNum.value + offset
  if (next < 1 || next > pageCount.value) return
  pageNum.value = next; load()
}
async function openChat(demand) {
  try {
    const session = await api.value.demandChatSession(demand.demandId)
    await goWorksModule('inbox', 'session', session?.sessionId ? { sessionId: session.sessionId } : {})
  } catch (failure) { await handleError(failure); if (failure?.code === 403) ElMessage.warning('请先开通创作者资格再沟通') }
}
onMounted(() => { load(); loadStats() })
</script>
<style scoped>
.my-tasks-page .page-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px 20px; }
.my-tasks-page .head-actions { justify-content: flex-end; margin-inline-start: auto; }
.my-tasks-page .stats { border-radius: var(--radius); overflow: hidden; }
.my-tasks-page .toolbar { margin-top: 16px; }
.pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 18px }
.pager-text { font-size: 12.5px; color: var(--ink-3); font-variant-numeric: tabular-nums }
.link { color: var(--indigo); cursor: pointer }
.load-state { padding: 26px 16px; text-align: center; color: var(--ink-3); font-size: 13px }
</style>
