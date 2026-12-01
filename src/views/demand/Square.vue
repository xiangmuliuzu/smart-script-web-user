<template>
  <div class="square-page">
    <header class="square-intro">
      <div class="page-head-copy">
        <p class="page-kicker">任务广场 · 公开接单</p>
        <h1>任务广场</h1>
        <p class="page-note">这里只展示平台已发布、等待接单的「征集中」任务，先到先得；你已接下的单在「我的任务」里看。</p>
      </div>
      <div class="square-head-actions">
        <dl class="square-stats">
          <div><dt>可接单任务</dt><dd>{{ stats.availableCount ?? '—' }}</dd></div>
          <div><dt>今日新发布</dt><dd>{{ stats.todayNewCount ?? '—' }}</dd></div>
        </dl>
        <FilterToggle vertical :expanded="filtersVisible" :controls="filterPanelId + ' square-advanced-filters'" @click="filtersVisible = !filtersVisible" />
      </div>
    </header>

    <form v-show="filtersVisible" :id="filterPanelId" class="square-bar" @submit.prevent="applyFilters">
      <input v-model="filters.keyword" class="square-search" type="search" placeholder="搜索任务标题或任务编号" aria-label="搜索任务">
      <div class="chips" role="group" aria-label="任务类型">
        <button v-for="chip in typeChips" :key="String(chip.value)" type="button" class="chip-pick" :data-on="filters.taskType === chip.value" @click="pickType(chip.value)">{{ chip.label }}<em>{{ chip.count }}</em></button>
      </div>
      <button class="adv-toggle" type="button" :aria-expanded="filterOpen" aria-controls="square-advanced-filters" @click="filterOpen = !filterOpen">{{ filterOpen ? '收起高级筛选' : '高级筛选' }}<span v-if="filterCount" class="tab-count">{{ filterCount }}</span></button>
      <div class="bar-tail">
        <select v-model="filters.sort" aria-label="排序" @change="applyFilters">
          <option v-for="option in SORT_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <span class="result-count">共 {{ total }} 条</span>
      </div>
    </form>

    <div v-show="filtersVisible && filterOpen" id="square-advanced-filters" class="filter-panel">
      <div class="filter-block genre-block">
        <p class="filter-label">题材</p>
        <div class="genre-pager">
          <button v-if="genrePage > 0" class="genre-arrow" type="button" aria-label="上一页题材" @click="turnGenrePage(-1)">‹</button>
          <div class="genre-grid" :class="{ paged: genrePageCount > 1 }" @pointerdown="onGenrePointerDown" @pointerup="onGenrePointerUp">
            <button v-for="chip in pagedGenreChips" :key="String(chip.id)" type="button" class="chip-chip" :data-on="filters.genreId === chip.id" @click="pickGenre(chip.id)">{{ chip.label }}<em>{{ chip.count }}</em></button>
          </div>
          <button v-if="genrePage < genrePageCount - 1" class="genre-arrow" type="button" aria-label="下一页题材" @click="turnGenrePage(1)">›</button>
        </div>
      </div>
      <div class="filter-block">
        <p class="filter-label">预算区间（元）</p>
        <div class="range-row">
          <input v-model.number="filters.budgetMinYuan" type="number" min="0" placeholder="最低">
          <span>—</span>
          <input v-model.number="filters.budgetMaxYuan" type="number" min="0" placeholder="最高">
        </div>
      </div>
      <div class="filter-block">
        <p class="filter-label">最少集数</p>
        <input v-model.number="filters.episodesMin" class="episodes-input" type="number" min="0" placeholder="不限">
      </div>
      <div class="filter-acts">
        <button class="btn sm" type="button" @click="applyFilters">应用</button>
        <button class="btn quiet sm" type="button" @click="resetFilters">清空</button>
      </div>
    </div>

    <div v-if="filterCount" class="filter-banner">
      <span>已启用 {{ filterCount }} 项筛选{{ filterLabels ? ' · ' + filterLabels : '' }}</span>
      <button class="filter-clear" type="button" @click="clearFilters">清除</button>
    </div>

    <div class="result-head">
      <h2>{{ resultTitle }}</h2>
    </div>

    <LoadState :pending="pending" :error="error" :retry="load" :empty="!pending && !error && !list.length" empty-text="当前条件下暂无可接单任务" />
    <div class="task-grid">
      <DemandCard v-for="item in list" :key="item.demandId" :demand="item" mode="square" @open="goDemandDetail">
        <button class="btn sm ghost" @click.stop="goDemandDetail(item.demandId)">查看并接单</button>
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
import { usePortal } from '../../utils/portal.js'
import FilterToggle from '../../components/FilterToggle.vue'
import LoadState from '../../components/LoadState.vue'
import DemandCard from '../../components/demand/DemandCard.vue'
import { genreOptions, genreLabel, taskTypeOptions, taskTypeLabel, SORT_OPTIONS } from '../../utils/demand.js'
const { api, goDemandDetail, handleError } = usePortal()
// 分页口径与 APP 及 API 默认值一致
const PAGE_SIZE = 20
const list = ref([])
const total = ref(0)
const pageNum = ref(1)
const pending = ref(false)
const error = ref('')
const stats = ref({})
const filters = reactive({ keyword: '', genreId: null, taskType: null, budgetMinYuan: null, budgetMaxYuan: null, episodesMin: null, sort: 'created:desc' })
const filtersVisible = ref(false)
const filterPanelId = useId()
const filterOpen = ref(false)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
// 生效中的筛选条件数（题材/类型/预算/集数），供按钮角标与提示条
const filterCount = computed(() => (filters.genreId ? 1 : 0) + (filters.taskType ? 1 : 0) + (Number(filters.budgetMinYuan) > 0 ? 1 : 0) + (Number(filters.budgetMaxYuan) > 0 ? 1 : 0) + (Number(filters.episodesMin) > 0 ? 1 : 0))
const filterLabels = computed(() => [filters.genreId ? genreLabel(filters.genreId) : null, filters.taskType ? taskTypeLabel(filters.taskType) : null].filter(Boolean).join(' · '))
const resultTitle = computed(() => (filterLabels.value ? `征集中的任务 · ${filterLabels.value}` : '征集中的任务'))
// 题材角标直接用后端的 genreCounts（按 genreId 聚合），字典只负责取名
const genreCounts = computed(() => {
  const map = {}
  for (const row of stats.value.genreCounts || []) map[Number(row.genreId)] = Number(row.count) || 0
  return map
})
// 任务类型角标走后端 typeCounts（按 task_type 聚合，列有默认值不会为空）
const typeCounts = computed(() => {
  const map = {}
  for (const row of stats.value.typeCounts || []) map[row.taskType] = Number(row.count) || 0
  return map
})
const typeChips = computed(() => [
  { value: null, label: '全部', count: Number(stats.value.availableCount) || 0 },
  ...taskTypeOptions.map(option => ({ value: option.value, label: option.label, count: typeCounts.value[option.value] || 0 })),
])
// 题材收进筛选面板：横排自动换行，一页 40 项（8 列 × 5 行），多页时可左右滑或点箭头翻页，不显示页码
const GENRE_PAGE_SIZE = 40
const genrePage = ref(0)
const genreChips = computed(() => [
  { id: null, label: '全部', count: Number(stats.value.availableCount) || 0 },
  ...genreOptions.map(option => ({ id: option.value, label: option.label, count: genreCounts.value[option.value] || 0 })),
])
const genrePageCount = computed(() => Math.max(1, Math.ceil(genreChips.value.length / GENRE_PAGE_SIZE)))
const pagedGenreChips = computed(() => genreChips.value.slice(genrePage.value * GENRE_PAGE_SIZE, (genrePage.value + 1) * GENRE_PAGE_SIZE))
function turnGenrePage(offset) {
  const next = genrePage.value + offset
  if (next < 0 || next >= genrePageCount.value) return
  genrePage.value = next
}
let genreDragX = null
function onGenrePointerDown(event) { genreDragX = event.clientX }
function onGenrePointerUp(event) {
  if (genreDragX == null) return
  const dx = event.clientX - genreDragX
  genreDragX = null
  if (Math.abs(dx) < 40) return
  turnGenrePage(dx < 0 ? 1 : -1)
}
async function load() {
  pending.value = true; error.value = ''
  const [sortBy, order] = String(filters.sort).split(':')
  // budgetMin/Max 后端按「分」接收后转元与库中预算比较，所以这里元 → 分
  const toFen = value => (Number(value) > 0 ? Math.round(Number(value) * 100) : undefined)
  try {
    const result = await api.value.listDemands({
      genreId: filters.genreId || undefined,
      taskType: filters.taskType || undefined,
      keyword: filters.keyword?.trim() || undefined,
      sortBy, order,
      budgetMin: toFen(filters.budgetMinYuan), budgetMax: toFen(filters.budgetMaxYuan),
      episodesMin: Number(filters.episodesMin) > 0 ? Number(filters.episodesMin) : undefined,
      pageNum: pageNum.value, pageSize: PAGE_SIZE,
    })
    list.value = result.list; total.value = result.total
  } catch (failure) { error.value = failure.message || '任务加载失败'; await handleError(failure) }
  finally { pending.value = false }
}
async function loadMeta() {
  try { stats.value = await api.value.demandStats() || {} } catch { stats.value = {} }
}
function applyFilters() { pageNum.value = 1; load() }
function pickGenre(genreId) { filters.genreId = genreId; applyFilters() }
function pickType(taskType) { filters.taskType = taskType; applyFilters() }
// 清空只重置筛选条件，保留搜索词与排序（与 APP 筛选弹层的“清空”口径一致）
function resetFilters() {
  Object.assign(filters, { genreId: null, taskType: null, budgetMinYuan: null, budgetMaxYuan: null, episodesMin: null })
  applyFilters()
}
function clearFilters() { resetFilters() }
function turn(offset) {
  const next = pageNum.value + offset
  if (next < 1 || next > pageCount.value) return
  pageNum.value = next; load()
}
onMounted(async () => { await Promise.all([loadMeta(), load()]) })
</script>
<style scoped>
.square-head-actions { display: flex; align-items: flex-end; justify-content: flex-end; gap: 16px; }
.filter-panel { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px 24px; padding: 16px 0 6px; border-bottom: 1px solid var(--rule); }
.filter-block { display: flex; flex-direction: column; gap: 6px; flex: 1 1 230px; min-width: 0 }
.filter-block.genre-block { flex-basis: 100% }
.filter-label { margin: 0; font-size: 12.5px; color: var(--ink-3) }
.genre-pager { display: flex; align-items: flex-start; gap: 10px }
.genre-grid { flex: 1; display: flex; flex-wrap: wrap; gap: 7px; min-width: 0 }
.genre-grid.paged { min-height: 168px; align-content: flex-start }
.genre-arrow { flex: none; align-self: center; width: 26px; height: 26px; border: 1px solid var(--rule-2); border-radius: 50%; background: var(--paper-2); color: var(--ink-3); font-size: 16px; line-height: 1; cursor: pointer }
.genre-arrow:hover { border-color: var(--indigo); color: var(--indigo) }
.chip-chip { display: inline-flex; align-items: baseline; gap: 6px; padding: 4px 11px; border: 1px solid var(--rule-2); border-radius: var(--radius); background: var(--paper-2); color: var(--ink-2); font-size: 12.5px; line-height: 1.5; transition: color .15s, border-color .15s, background .15s }
.chip-chip em { font-style: normal; font-size: 11.5px; color: var(--ink-3); font-variant-numeric: tabular-nums }
.chip-chip:hover { border-color: var(--indigo-dim); color: var(--ink) }
.chip-chip[data-on="true"] { background: var(--indigo); border-color: var(--indigo); color: #fff }
.chip-chip[data-on="true"] em { color: rgb(255 255 255 / .72) }
.range-row { display: flex; align-items: center; gap: 8px }
.range-row input, .episodes-input { height: 36px; padding: 0 10px; border: 1px solid var(--rule-2); border-radius: var(--radius); background: var(--paper-2); color: var(--ink); font-size: 13px }
.range-row input { flex: 1; min-width: 0 }
.range-row span { color: var(--ink-3) }
.episodes-input { width: 100% }
.range-row input:focus, .episodes-input:focus { outline: none; border-color: var(--indigo); box-shadow: 0 0 0 3px var(--indigo-wash) }
.filter-acts { display: flex; justify-content: flex-end; gap: 8px; flex: 1 1 100% }
.filter-acts .btn { height: 36px }
.filter-banner { display: flex; align-items: center; gap: 10px; margin-top: 12px; padding: 8px 12px; border-radius: var(--radius); background: var(--indigo-wash); font-size: 12.5px; color: var(--ink-2) }
.filter-clear { margin-left: auto; border: 0; background: none; color: var(--indigo); font-size: 12.5px; font-weight: 600; cursor: pointer }
.result-head { display: flex; align-items: baseline; gap: 12px; margin: 20px 0 4px }
.result-head h2 { font-size: 16.5px }
.pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 18px }
.pager-text { font-size: 12.5px; color: var(--ink-3); font-variant-numeric: tabular-nums }
@media (max-width: 900px) {
  .square-intro { gap: 16px }
  .square-head-actions { width: 100%; align-items: center; padding-top: 14px; border-top: 1px solid var(--rule); }
  .square-stats { flex: 1; width: auto; min-width: 0; }
  .square-stats > div { flex: 1 1 0; min-width: 0; padding: 0 16px }
  .square-stats > div:first-child { padding-left: 0 }
  .square-bar .chips { width: 100%; }
  .square-bar .bar-tail { margin-left: 0; width: 100%; justify-content: flex-end; }
}
</style>
