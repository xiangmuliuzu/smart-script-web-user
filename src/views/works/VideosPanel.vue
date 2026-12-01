<template>
  <div class="work-page videos-page">
    <header class="page-head">
      <div class="page-head-copy">
        <p class="page-kicker">创作 · 视频</p>
        <h1>视频</h1>
        <p class="page-note">在这里整理视频作品，查看审核与发布进度。</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn" disabled>新建视频</button>
      </div>
    </header>

    <div class="stats" role="group" aria-label="视频统计">
      <div v-for="label in statuses" :key="label" class="stat">
        <span class="k">{{ label }}</span>
        <span class="n">—</span>
      </div>
    </div>

    <div class="video-empty load-state">视频创作暂未开放。</div>
  </div>
</template>

<script setup>
const statuses = ['全部视频', '草稿', '审核中', '审核通过', '待修改']
</script>

<style scoped>
.videos-page .stats { border-radius: var(--radius); overflow: hidden; }
.videos-page .stat { cursor: default; }
.videos-page .stat:first-child { padding-left: 22px; }
.videos-page .stat:hover { background: none; }
.video-empty { border: 1px solid var(--rule); border-radius: var(--card-radius); }
</style>
