import { onScopeDispose, ref } from 'vue'

export function useWorkPageSize(maxColumns = 3) {
  const narrow = window.matchMedia('(max-width: 720px)')
  const medium = window.matchMedia('(max-width: 1180px)')
  const size = ref(maxColumns * 3)
  const update = () => { size.value = Math.min(maxColumns, narrow.matches ? 1 : medium.matches ? 2 : 3) * 3 }
  update()
  for (const query of [narrow, medium]) query.addEventListener('change', update)
  onScopeDispose(() => {
    for (const query of [narrow, medium]) query.removeEventListener('change', update)
  })
  return size
}
