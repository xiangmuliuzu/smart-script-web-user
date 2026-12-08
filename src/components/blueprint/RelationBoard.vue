<template>
  <div class="relation-wrap">
    <div v-if="nodes.length" class="relation-board">
      <svg viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true">
        <line
          v-for="edge in drawableEdges"
          :key="edge.id"
          :x1="edge.from.x * 10"
          :y1="edge.from.y * 4.2"
          :x2="edge.to.x * 10"
          :y2="edge.to.y * 4.2"
          :stroke="edge.color"
          stroke-width="2"
          vector-effect="non-scaling-stroke"
          :stroke-dasharray="edge.dash ? '6 6' : undefined"
        />
      </svg>
      <el-tooltip
        v-for="edge in drawableEdges"
        :key="'label-' + edge.id"
        :content="edge.label"
        :popper-style="{ maxWidth: 'min(320px, calc(100vw - 32px))', overflowWrap: 'anywhere' }"
        trigger="click"
      >
        <button
          type="button"
          class="edge-label"
          :style="{ left: edge.labelX + '%', top: edge.labelY + '%' }"
          :aria-label="`${edge.from.name}与${edge.to.name}：${edge.label}`"
        >{{ edge.label }}</button>
      </el-tooltip>
      <button
        v-for="node in nodes"
        :key="node.key"
        type="button"
        class="node"
        :style="{ left: node.x + '%', top: node.y + '%' }"
        :aria-label="`查看${node.name}的人物档案`"
        @click="emit('select', node.key)"
      >
        <CharacterAvatar :name="node.name" :color="node.color" :src="node.portraitUrl" />
        <span class="node-name">{{ node.name }}</span>
      </button>
    </div>
    <div v-else class="relation-empty">
      <p>{{ emptyText }}</p>
    </div>
    <div class="rel-legend">
      <span><i></i>合作 / 信任</span>
      <span><i class="dash"></i>质疑 / 隐瞒</span>
      <span>虚线为未公开或推断的关系。点击连线标签查看完整关系，点击人物查看档案。</span>
    </div>
  </div>
</template>
<script setup>
import { computed } from 'vue'
import CharacterAvatar from './CharacterAvatar.vue'

// 人物关系图：确定性布局（主角色居中，其余均分圆环），不引入图形库。
const props = defineProps({
  characters: { type: Array, default: () => [] },
  edges: { type: Array, default: () => [] },
  maxNodes: { type: Number, default: 8 },
  emptyText: { type: String, default: '暂无人物关系，可让 AI 重新整理作品资料后再查看。' }
})
const emit = defineEmits(['select'])

const nodes = computed(() => {
  const list = (props.characters || []).slice(0, Math.max(2, props.maxNodes))
  if (!list.length) return []
  const positions = layout(list.length)
  return list.map((character, index) => ({
    key: character.key,
    name: character.name || `人物${index + 1}`,
    color: character.color || '#244e6b',
    portraitUrl: character.portraitUrl || '',
    x: positions[index].x,
    y: positions[index].y
  }))
})

const drawableEdges = computed(() => {
  const byKey = new Map(nodes.value.map(node => [node.key, node]))
  return (props.edges || []).map((edge, index) => {
    const from = byKey.get(edge.a)
    const to = byKey.get(edge.b)
    if (!from || !to) return null
    return {
      id: `${edge.a}-${edge.b}-${index}`,
      from,
      to,
      label: edge.label || '关系',
      dash: edge.dash === true,
      color: edge.color || '#52758d',
      labelX: (from.x + to.x) / 2,
      labelY: (from.y + to.y) / 2
    }
  }).filter(Boolean)
})

// 3 人沿用原型三角；2 人对置；4 人以上为「圆心 + 均分圆环」。
function layout(count) {
  if (count === 2) return [{ x: 30, y: 50 }, { x: 70, y: 50 }]
  if (count === 3) return [{ x: 50, y: 26 }, { x: 26, y: 74 }, { x: 74, y: 74 }]
  const positions = [{ x: 50, y: 50 }]
  const radius = 36
  for (let index = 1; index < count; index += 1) {
    const angle = (Math.PI * 2 * (index - 1)) / (count - 1) - Math.PI / 2
    positions.push({ x: 50 + Math.cos(angle) * radius, y: 50 + Math.sin(angle) * radius * 0.86 })
  }
  return positions
}
</script>
<style scoped>
.relation-wrap { max-width: 1000px; margin: auto; container-type: inline-size; }
.relation-board {
  --avatar-size: clamp(40px, 12cqw, 64px);
  position: relative;
  min-height: 400px;
  border: 1px solid var(--rule);
  border-radius: 10px;
  overflow: hidden;
  background: radial-gradient(circle at 1px 1px, var(--rule-2) 1px, transparent 0) 0 0 / 22px 22px;
}
.relation-board > svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.node, .edge-label { position: absolute; transform: translate(-50%, -50%); }
.node { width: var(--avatar-size); height: var(--avatar-size); padding: 0; border: 0; background: none; border-radius: 50%; }
.node :deep(.character-avatar) { width: 100%; height: 100%; display: grid; border: 4px solid #fff; box-shadow: 0 4px 12px rgb(23 30 38 / 13%); font-size: 22px; }
.node:hover :deep(.character-avatar) { border-color: var(--indigo-wash); }
.node-name, .edge-label {
  border: 1px solid var(--rule);
  border-radius: 6px;
  background: #fff;
  color: var(--ink-2);
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.node-name { position: absolute; top: calc(100% + 4px); left: 50%; transform: translateX(-50%); width: max-content; max-width: min(120px, 24cqw); padding: 3px 8px; font-size: 11px; }
.edge-label { max-width: min(150px, 27%); padding: 2px 6px; color: var(--ink-3); font-size: 10px; }
.node:focus-visible, .edge-label:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.rel-legend { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 14px; font-size: 11px; color: var(--ink-3); }
.rel-legend i { display: inline-block; width: 22px; height: 0; border-top: 2px solid var(--indigo-dim); margin-right: 6px; vertical-align: middle; }
.rel-legend i.dash { border-top-style: dashed; border-color: var(--ochre); }
.relation-empty { display: grid; place-items: center; min-height: 200px; border: 1px dashed var(--rule-2); border-radius: 10px; color: var(--ink-3); font-size: 12.5px; text-align: center; padding: 24px; }
</style>
