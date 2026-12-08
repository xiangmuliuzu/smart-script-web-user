<template>
  <el-dialog
    :model-value="modelValue"
    :title="skillName ? `导演内容 · ${skillName}` : '导演内容'"
    width="960px"
    top="88px"
    class="skill-files-dialog"
    modal-class="skill-files-overlay"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-loading="loading" class="sf-wrap">
      <div class="sf-hint">
        <el-icon><InfoFilled /></el-icon>
        <span>选中的导演默认使用「我的版本」；修改只保存在你的账号下，公司原版不会被改动，点「还原」回到公司当前最新版。</span>
      </div>

      <el-alert
        v-if="meta.baseChanged"
        type="warning"
        :closable="false"
        show-icon
        class="sf-alert"
        title="公司原版在你定制之后更新过"
        description="你改过的文件仍按你的版本使用，可逐个还原以同步新原版。"
      />

      <div class="sf-body">
        <aside class="sf-tree">
          <div class="sf-tree-head">
            <span>文件</span>
            <el-tag v-if="meta.customized" size="small" type="primary">已定制 {{ meta.customizedFiles }}</el-tag>
          </div>
          <el-tree
            ref="treeRef"
            :data="treeData"
            node-key="key"
            :props="{ label: 'label', children: 'children' }"
            :expand-on-click-node="false"
            default-expand-all
            highlight-current
            @node-click="onNodeClick"
          >
            <template #default="{ data }">
              <span class="sf-node">
                <el-icon :class="data.isDir ? 'is-dir' : 'is-file'">
                  <Folder v-if="data.isDir" />
                  <Document v-else />
                </el-icon>
                <span class="sf-node-name">{{ data.label }}</span>
                <el-tag v-if="data.edited" size="small" type="success" effect="plain">已改</el-tag>
                <el-tag v-if="data.orphan" size="small" type="info" effect="plain">原版已下架</el-tag>
              </span>
            </template>
          </el-tree>
          <p v-if="!loading && !treeData.length" class="sf-empty">该导演暂无文件</p>
        </aside>

        <section class="sf-editor">
          <template v-if="current">
            <header class="sf-editor-head">
              <code class="sf-path" :title="current.path">{{ current.path }}</code>
              <div class="sf-editor-state">
                <el-tag v-if="current.edited" size="small" type="success" effect="plain">我的修改</el-tag>
                <el-tag v-else size="small" type="info" effect="plain">公司原版</el-tag>
                <el-tag v-if="dirty" size="small" type="warning">未保存</el-tag>
              </div>
            </header>

            <div v-if="compare" class="sf-compare">
              <div class="sf-pane">
                <div class="sf-pane-title">我的版本（可编辑）</div>
                <el-input
                  v-model="content"
                  type="textarea"
                  :rows="20"
                  resize="none"
                  class="sf-textarea"
                  spellcheck="false"
                />
              </div>
              <div class="sf-pane">
                <div class="sf-pane-title">公司原版（只读）</div>
                <el-input
                  :model-value="fileData.baseContent || '（空文件）'"
                  type="textarea"
                  :rows="20"
                  resize="none"
                  readonly
                  class="sf-textarea sf-readonly"
                />
              </div>
            </div>
            <el-input
              v-else
              v-model="content"
              type="textarea"
              :rows="24"
              resize="none"
              class="sf-textarea"
              spellcheck="false"
              placeholder="文件内容"
            />

            <footer class="sf-foot">
              <div class="sf-foot-left">
                <el-checkbox v-model="compare">对比公司原版</el-checkbox>
                <span class="sf-size">{{ sizeText }}</span>
              </div>
            </footer>
          </template>
          <el-empty v-else description="从左侧选择一个文件" />
        </section>
      </div>
    </div>

    <template #footer>
      <div class="sf-dialog-foot">
        <el-button
          type="danger"
          plain
          :disabled="!meta.customized"
          :loading="revertingAll"
          @click="revertAll"
        >还原全部为公司原版</el-button>
        <span class="sf-grow" />
        <template v-if="current">
          <el-button :disabled="!current.edited && !dirty" :loading="reverting" @click="revertOne">还原此文件</el-button>
          <el-button type="primary" :disabled="!dirty" :loading="saving" @click="save">保存</el-button>
        </template>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Document, Folder, InfoFilled } from '@element-plus/icons-vue'
import {
  getAiSkillFile,
  listAiSkillFiles,
  revertAiSkill,
  revertAiSkillFile,
  saveAiSkillFile
} from '../../api/creator.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  skillId: { type: [Number, String], default: '' },
  skillName: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])

const loading = ref(false)
const saving = ref(false)
const reverting = ref(false)
const revertingAll = ref(false)
const files = ref([])
const meta = ref({ customized: false, customizedFiles: 0, baseChanged: false })
const current = ref(null)
const fileData = ref({ path: '', content: '', baseContent: '', edited: false })
const content = ref('')
const compare = ref(false)
const treeRef = ref(null)
let fileSeq = 0

const dirty = computed(() => !!current.value && content.value !== (fileData.value.content ?? ''))
const sizeText = computed(() => `${new Blob([content.value || '']).size} 字节`)

// 目录树：按 path 的 / 分层，文件夹在前、文件在后。
const treeData = computed(() => {
  const root = []
  const dirs = new Map()
  const sorted = [...files.value].sort((a, b) => {
    const ap = String(a.path || '')
    const bp = String(b.path || '')
    return ap.localeCompare(bp, 'zh-Hans-CN')
  })
  for (const file of sorted) {
    const parts = String(file.path || '').split('/').filter(Boolean)
    if (!parts.length) continue
    let level = root
    let prefix = ''
    parts.forEach((part, index) => {
      prefix = prefix ? `${prefix}/${part}` : part
      const isLeaf = index === parts.length - 1
      const key = isLeaf ? `f:${prefix}` : `d:${prefix}`
      let node = level.find(item => item.key === key)
      if (!node) {
        node = {
          key,
          label: part,
          isDir: !isLeaf,
          path: prefix,
          edited: false,
          orphan: false,
          children: []
        }
        level.push(node)
        if (!isLeaf) dirs.set(prefix, node)
      }
      if (isLeaf) {
        node.edited = !!file.edited
        node.orphan = !!file.orphan
      } else {
        level = node.children
      }
    })
  }
  const sortLevel = nodes => {
    nodes.sort((a, b) => (a.isDir === b.isDir ? a.label.localeCompare(b.label, 'zh-Hans-CN') : a.isDir ? -1 : 1))
    nodes.forEach(node => sortLevel(node.children))
  }
  sortLevel(root)
  return root
})

async function loadList(keepPath = '') {
  if (!props.skillId) return
  loading.value = true
  try {
    const res = await listAiSkillFiles(props.skillId)
    files.value = Array.isArray(res?.files) ? res.files : []
    meta.value = {
      customized: !!res?.customized,
      customizedFiles: Number(res?.customizedFiles || 0),
      baseChanged: !!res?.baseChanged
    }
    const usable = path => !!path && files.value.some(item => item.path === path && !item.orphan)
    const target = [keepPath, current.value?.path].find(usable) || files.value.find(item => !item.orphan)?.path || ''
    if (target) {
      await selectFile(target)
    } else {
      current.value = null
      fileData.value = { path: '', content: '', baseContent: '', edited: false }
      content.value = ''
    }
  } catch (err) {
    ElMessage.error(friendly(err, '导演内容加载失败'))
  } finally {
    loading.value = false
  }
}

async function selectFile(path) {
  const seq = ++fileSeq
  try {
    const res = await getAiSkillFile(props.skillId, path)
    if (seq !== fileSeq) return
    if (dirty.value && current.value?.path === path) return
    current.value = files.value.find(item => item.path === path) || { path, edited: !!res?.edited }
    fileData.value = {
      path: res?.path || path,
      content: res?.content ?? '',
      baseContent: res?.baseContent ?? '',
      edited: !!res?.edited
    }
    content.value = fileData.value.content
    treeRef.value?.setCurrentKey(`f:${path}`)
  } catch (err) {
    ElMessage.error(friendly(err, '文件内容加载失败'))
  }
}

async function onNodeClick(data) {
  if (data.isDir) {
    const node = treeRef.value?.getNode(data.key)
    if (node) node.expanded = !node.expanded
    return
  }
  if (data.orphan) {
    ElMessage.warning('该文件已从公司原版下架，可点「还原全部为公司原版」清理')
    return
  }
  if (dirty.value) {
    try {
      await ElMessageBox.confirm('当前文件有未保存的修改，切换后将丢失。', '未保存的修改', {
        confirmButtonText: '放弃并切换',
        cancelButtonText: '继续编辑',
        type: 'warning'
      })
    } catch {
      return
    }
  }
  await selectFile(data.path)
}

async function save() {
  if (!current.value || !dirty.value) return
  saving.value = true
  try {
    await saveAiSkillFile(props.skillId, current.value.path, content.value)
    fileData.value = { ...fileData.value, content: content.value, edited: true }
    const item = files.value.find(entry => entry.path === current.value.path)
    if (item) item.edited = true
    current.value = { ...current.value, edited: true }
    if (!meta.value.customized) meta.value = { ...meta.value, customized: true, customizedFiles: 1 }
    ElMessage.success('已保存，仅对你的账号生效')
  } catch (err) {
    ElMessage.error(friendly(err, '保存失败'))
  } finally {
    saving.value = false
  }
}

async function revertOne() {
  const unsavedOnly = !current.value?.edited && dirty.value
  try {
    await ElMessageBox.confirm(
      unsavedOnly ? '会丢弃你尚未保存的修改，恢复成当前版本的原文。' : '会丢弃你对该文件的修改，恢复成公司最新原版内容。',
      '还原此文件？',
      { confirmButtonText: '还原', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  if (unsavedOnly) {
    content.value = fileData.value.content ?? ''
    ElMessage.success('已还原为当前版本')
    return
  }
  reverting.value = true
  try {
    await revertAiSkillFile(props.skillId, current.value.path)
    // 先把本地草稿视作“已落盘”，否则 dirty 会让随后重新拉取被跳过。
    fileData.value = { ...fileData.value, content: content.value }
    ElMessage.success('已还原为公司原版')
    await loadList(current.value.path)
  } catch (err) {
    ElMessage.error(friendly(err, '还原失败'))
  } finally {
    reverting.value = false
  }
}

async function revertAll() {
  try {
    await ElMessageBox.confirm(
      '会清空你对这个导演的全部修改，恢复成公司当前最新配置；其他用户不受影响。',
      '还原全部为公司原版？',
      { confirmButtonText: '还原', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  revertingAll.value = true
  try {
    await revertAiSkill(props.skillId)
    ElMessage.success('已还原为公司原版')
    current.value = null
    await loadList()
  } catch (err) {
    ElMessage.error(friendly(err, '还原失败'))
  } finally {
    revertingAll.value = false
  }
}

function friendly(err, fallback) {
  return err?.message && String(err.message).length < 120 ? err.message : fallback
}

watch(() => props.modelValue, open => {
  if (open) loadList()
})
// 切换导演时清掉上一个 skill 的选中文件，避免拿旧路径去请求新 skill。
watch(() => props.skillId, () => {
  current.value = null
  fileData.value = { path: '', content: '', baseContent: '', edited: false }
  content.value = ''
  files.value = []
  if (props.modelValue) loadList()
})
</script>

<style scoped>
:global(.skill-files-overlay) { z-index: 3000; }
:global(.skill-files-dialog) {
  height: calc(100vh - 104px);
  max-height: calc(100vh - 104px);
  display: flex;
  flex-direction: column;
  margin-bottom: 0;
}
:global(.skill-files-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-bottom: 8px;
}
:global(.skill-files-dialog .el-dialog__footer) { flex: 0 0 auto; }
.sf-wrap { min-height: 320px; }
.sf-hint {
  display: flex; align-items: center; gap: 6px;
  padding: 8px 12px; margin-bottom: 10px;
  border-radius: 8px; font-size: 12px;
  color: var(--el-text-color-regular); background: var(--el-fill-color-light);
}
.sf-alert { margin-bottom: 10px; }
.sf-body { display: flex; gap: 12px; min-height: 0; }
.sf-tree {
  width: 300px; flex: 0 0 300px; overflow: auto;
  border: 1px solid var(--el-border-color-light); border-radius: 8px;
  padding: 8px; background: #fafbfc;
}
.sf-tree-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 2px 6px 8px; font-size: 12px; font-weight: 600;
  color: var(--el-text-color-secondary);
}
.sf-node { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.sf-node .is-dir { color: #e6a23c; }
.sf-node .is-file { color: var(--el-text-color-secondary); }
.sf-node-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sf-empty { padding: 12px; font-size: 12px; color: var(--el-text-color-placeholder); }
.sf-editor { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.sf-editor-head {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px; margin-bottom: 8px;
}
.sf-path {
  font-size: 12px; color: var(--el-text-color-regular);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.sf-editor-state { display: flex; gap: 6px; flex: 0 0 auto; }
.sf-textarea :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px; line-height: 1.6;
}
.sf-readonly :deep(textarea) { background: var(--el-fill-color-lighter); color: var(--el-text-color-secondary); }
.sf-compare { display: flex; gap: 10px; }
.sf-pane { flex: 1; min-width: 0; }
.sf-pane-title { font-size: 12px; color: var(--el-text-color-secondary); margin-bottom: 4px; }
.sf-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; }
.sf-foot-left { display: flex; align-items: center; gap: 12px; }
.sf-size { font-size: 12px; color: var(--el-text-color-placeholder); }
.sf-dialog-foot { display: flex; align-items: center; gap: 8px; }
.sf-grow { flex: 1; }
</style>