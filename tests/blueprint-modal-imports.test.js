import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// 回归防线：BlueprintDetailModal 的 <script setup> 里用到的 Vue 生命周期 API
// 必须全部出现在 vue 的 import 里。曾因新增 onBeforeUnmount 调用漏加导入，
// 组件挂载即抛 ReferenceError，资料确认页四张卡片全部点不开（构建不报错、
// 现有单测不挂载该组件，均发现不了）。
test('BlueprintDetailModal imports every Vue lifecycle API it calls', async () => {
  const source = await readFile(new URL('../src/components/blueprint/BlueprintDetailModal.vue', import.meta.url), 'utf8')
  const setup = source.split('<script setup>')[1].split('</script>')[0]
  const vueImport = setup.match(/import\s*\{([^}]*)\}\s*from\s*'vue'/)
  assert.ok(vueImport, '应当有一条从 vue 导入的语句')
  const imported = vueImport[1].split(',').map(name => name.trim()).filter(Boolean)
  const body = setup.replace(vueImport[0], '')
  const hooks = ['onBeforeMount', 'onMounted', 'onBeforeUpdate', 'onUpdated', 'onBeforeUnmount', 'onUnmounted', 'onActivated', 'onDeactivated', 'onServerPrefetch']
  const used = hooks.filter(hook => new RegExp(`\\b${hook}\\s*\\(`).test(body))
  assert.ok(used.includes('onBeforeUnmount'), '用例前提：该组件当前确实调用了 onBeforeUnmount')
  for (const hook of used) {
    assert.ok(imported.includes(hook), `${hook} 被调用但未加入 vue import，组件挂载时会抛 ReferenceError`)
  }
})
