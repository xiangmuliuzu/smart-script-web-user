import { onScopeDispose, ref } from 'vue'

export function useWorkPageSize() {
  const narrow = window.matchMedia('(max-width: 720px)')
  const medium = window.matchMedia('(max-width: 1180px)')
  const size = ref(9)
  const update = () => { size.value = narrow.matches ? 3 : medium.matches ? 6 : 9 }
  update()
  for (const query of [narrow, medium]) query.addEventListener('change', update)
  onScopeDispose(() => {
    for (const query of [narrow, medium]) query.removeEventListener('change', update)
  })
  return size
}
