import { onScopeDispose, ref, watch } from 'vue'

export function useInboxPages(fetchPage, handleError, listElement, rowHeight) {
  const rows = ref([])
  const totals = ref({})
  const page = ref(1)
  const pageSize = ref(listElement ? 0 : 10)
  const pending = ref(false)
  const error = ref('')
  let version = 0
  let activeSection

  function availableRows(section) {
    if (!listElement) return 10
    const height = listElement.value?.getBoundingClientRect().height
    return height ? Math.max(1, Math.min(10, Math.floor(height / rowHeight(section)))) : 0
  }

  async function load(section, target = 1) {
    activeSection = section
    const current = ++version
    pending.value = true
    error.value = ''
    rows.value = []
    page.value = target
    const size = availableRows(section)
    pageSize.value = size
    if (!size) return
    try {
      const result = await fetchPage(section, { pageNum: target, pageSize: size })
      if (current !== version) return
      const items = result?.list || result?.rows || []
      const total = Number(result?.total ?? items.length)
      totals.value[section] = total
      const lastPage = Math.max(1, Math.ceil(total / size))
      if (target > lastPage) return load(section, lastPage)
      rows.value = items
    } catch (failure) {
      if (current !== version) return
      error.value = failure?.message || '加载失败，请重试'
      await handleError(failure)
    } finally {
      if (current === version) pending.value = false
    }
  }

  function cancel() {
    activeSection = undefined
    version++
    pending.value = false
  }

  if (listElement) {
    watch(listElement, (element, _, onCleanup) => {
      if (!element) return
      const observer = new ResizeObserver(() => {
        if (!activeSection) return
        const size = availableRows(activeSection)
        if (!size || size === pageSize.value) return
        // Keep the first previously visible record on screen after resizing.
        const offset = (page.value - 1) * pageSize.value
        load(activeSection, pageSize.value ? Math.floor(offset / size) + 1 : page.value)
      })
      observer.observe(element)
      onCleanup(() => observer.disconnect())
    }, { flush: 'post' })
  }

  onScopeDispose(cancel)
  return { rows, totals, page, pageSize, pending, error, load, cancel }
}
