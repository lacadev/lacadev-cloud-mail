<template>
  <div class="empty-state">
    <div class="empty-state-icon">
      <Icon :icon="icon" width="36" height="36" />
    </div>
    <div class="empty-state-title" v-if="title">{{ title }}</div>
    <div class="empty-state-desc" v-if="description">{{ description }}</div>
    <slot />
  </div>
</template>

<script setup>
import { Icon } from '@iconify/vue';

defineProps({
  icon: {
    type: String,
    default: 'mdi:email-outline'
  },
  title: {
    type: String,
    default: ''
  },
  description: {
    type: String,
    default: ''
  }
});
</script>

<style scoped lang="scss">
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 36px 20px;
  gap: 8px;
  width: 100%;
  box-sizing: border-box;
}

.empty-state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-secondary);
  margin-bottom: 4px;
}

.empty-state-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}

.empty-state-desc {
  font-size: 13px;
  color: var(--el-text-color-placeholder);
  line-height: 1.5;
  max-width: 320px;
}
</style>
