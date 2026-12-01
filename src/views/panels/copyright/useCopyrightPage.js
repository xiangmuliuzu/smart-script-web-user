import { computed, onScopeDispose, ref, watch } from 'vue'
import { useWorkPageSize } from '../../../utils/workPageSize.js'

export function useCopyrightPage(request, readFilters, handleError) {
  const pageSize = useWorkPageSize()
  const list = ref([])
  const total = ref(0)
  const pageNum = ref(1)
  const pending = ref(false)
  const loadError = ref('')
  const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
  let filters = readFilters()
  let requestedPage = 1
  let requestVersion = 0

  async function loadPage(target) {
    const version = ++requestVersion
    requestedPage = target
    pending.value = true
    loadError.value = ''
    const size = pageSize.value
    try {
      const result = await request({ ...filters, pageNum: target, pageSize: size })
      if (version !== requestVersion) return
      const rows = Array.isArray(result) ? result : (result?.list || result?.rows || [])
      const count = Number(result?.total ?? rows.length) || rows.length
      const lastPage = Math.max(1, Math.ceil(count / size))
      if (target > lastPage) return loadPage(lastPage)
      list.value = Array.isArray(result) ? rows.slice((target - 1) * size, target * size) : rows
      total.value = count
      pageNum.value = target
    } catch (failure) {
      if (version !== requestVersion) return
      loadError.value = failure.message
      await handleError(failure)
    } finally {
      if (version === requestVersion) pending.value = false
    }
  }

  function resetPage() {
    list.value = []
    total.value = 0
    pageNum.value = 1
    return loadPage(1)
  }

  function reload() {
    filters = readFilters()
    return resetPage()
  }

  watch(pageSize, resetPage)
  onScopeDispose(() => { requestVersion += 1 })
  return { list, pageNum, pageCount, pending, loadError, loadPage, load: () => loadPage(requestedPage), reload }
}
