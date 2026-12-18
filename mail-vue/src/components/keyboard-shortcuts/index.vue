<template>
  <el-dialog
    v-model="helpOpen"
    :title="$t('shortcutsDialogTitle')"
    width="540px"
    append-to-body
    class="shortcuts-dialog"
  >
    <div class="shortcuts-groups">
      <div v-for="group in shortcutGroups" :key="group.title" class="sc-group">
        <div class="sc-group-title">{{ group.title }}</div>
        <div class="sc-rows">
          <div v-for="item in group.items" :key="item.keys" class="sc-row">
            <span class="sc-desc">{{ item.desc }}</span>
            <kbd class="sc-kbd">{{ item.keys }}</kbd>
          </div>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useUserStore } from '@/store/user.js';
import { useUiStore } from '@/store/ui.js';
import { hasPerm } from '@/perm/perm.js';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const uiStore = useUiStore();

const helpOpen = ref(false);

const shortcutGroups = computed(() => [
  {
    title: t('scGroupNavigation'),
    items: [
      { keys: 'c', desc: t('scCompose') },
      { keys: '/', desc: t('scSearch') },
      { keys: 'j / k', desc: t('scNextPrev') },
      { keys: 'Enter / o', desc: t('scOpen') },
      { keys: 'u', desc: t('scBackToList') },
      { keys: '?', desc: t('scShowHelp') }
    ]
  },
  {
    title: t('scGroupActions'),
    items: [
      { keys: 'e', desc: t('scArchive') },
      { keys: '#', desc: t('scDelete') },
      { keys: '!', desc: t('scSpam') },
      { keys: 's', desc: t('scStar') },
      { keys: 'x', desc: t('scSelect') },
      { keys: 'Shift + I / U', desc: t('scReadUnread') },
      { keys: 'b', desc: t('scSnooze') },
      { keys: 'l', desc: t('scLabel') }
    ]
  },
  {
    title: t('scGroupMessage'),
    items: [
      { keys: 'r', desc: t('scReply') },
      { keys: 'a', desc: t('scReplyAll') },
      { keys: 'f', desc: t('scForward') }
    ]
  }
]);

function isEditableTarget(target) {
  if (!target) return false;
  const tag = String(target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  if (target.closest?.('.tox-tinymce, .el-dialog, .el-message-box, .send')) return true;
  return false;
}

function dispatchShortcut(action) {
  window.dispatchEvent(new CustomEvent('cloudmail:shortcut', { detail: { action } }));
}

function onKeyDown(e) {
  // Respect user setting (default enabled)
  if (Number(userStore.user?.keyboardShortcuts ?? 1) !== 1) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (isEditableTarget(e.target)) return;

  // Check if compose window or an Element Plus dialog is currently visible
  const openOverlay = document.querySelector('.el-overlay:not([style*="display: none"])');
  if (openOverlay && !helpOpen.value) return;

  const key = e.key;
  if (key === '?') {
    e.preventDefault();
    helpOpen.value = !helpOpen.value;
    return;
  }
  if (helpOpen.value) {
    if (key === 'Escape') {
      helpOpen.value = false;
    }
    return;
  }

  if (key === 'c') {
    if (hasPerm('email:send')) {
      e.preventDefault();
      uiStore.writerRef?.open?.();
    }
    return;
  }
  if (key === '/') {
    e.preventDefault();
    dispatchShortcut('focus-search');
    return;
  }
  if (key === 'u') {
    if (route.name === 'content') {
      e.preventDefault();
      router.back();
    }
    return;
  }

  const map = {
    j: 'next',
    k: 'prev',
    Enter: 'open',
    o: 'open',
    r: 'reply',
    a: 'reply-all',
    f: 'forward',
    e: 'archive',
    '#': 'delete',
    '!': 'spam',
    s: 'star',
    x: 'select',
    I: 'mark-read',
    U: 'mark-unread',
    b: 'snooze',
    l: 'label'
  };

  if (key === 'I' && e.shiftKey) {
    e.preventDefault();
    dispatchShortcut('mark-read');
    return;
  }
  if (key === 'U' && e.shiftKey) {
    e.preventDefault();
    dispatchShortcut('mark-unread');
    return;
  }
  if (map[key] && !['I', 'U'].includes(key)) {
    e.preventDefault();
    dispatchShortcut(map[key]);
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
});

defineExpose({ openHelp: () => { helpOpen.value = true; } });
</script>

<style scoped lang="scss">
.shortcuts-groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;

  @media (max-width: 767px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.sc-group-title {
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--el-text-color-secondary);
  margin-bottom: 8px;
}

.sc-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sc-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
}

.sc-desc {
  color: var(--el-text-color-primary);
}

.sc-kbd {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  padding: 2px 6px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  white-space: nowrap;
}
</style>
