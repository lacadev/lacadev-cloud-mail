<template>
  <emailScroll
      ref="scroll"
      type="scheduled"
      :getEmailList="getScheduledList"
      :show-star="false"
      :show-account-icon="false"
      :hide-default-delete="true"
      empty-icon="mdi:clock-outline"
      :empty-title="$t('emptyScheduledTitle')"
      :empty-description="$t('emptyScheduledDesc')"
      actionLeft="4px"
      @jump="jumpContent"
      @cancel-scheduled-row="handleCancelScheduled"
  >
    <template #name="{ email }">
      <span class="scheduled-recipient">{{ formatRecipients(email.recipient) }}</span>
    </template>
    <template #subject="{ email }">
      <span class="scheduled-subject-wrap">
        <Icon icon="mdi:clock-outline" width="14" height="14" class="scheduled-clock-icon" />
        <span class="scheduled-subject-text">{{ email.subject || '\u200B' }}</span>
      </span>
    </template>
    <template #selection-actions="{ selectedIds, clearSelection }">
      <el-tooltip :content="$t('cancelSchedule')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn delete" :aria-label="$t('cancelSchedule')" @click="handleCancelScheduled(selectedIds, clearSelection)">
          <Icon icon="mdi:clock-remove-outline" width="19" height="19" />
        </button>
      </el-tooltip>
    </template>
  </emailScroll>
</template>

<script setup>
import { defineOptions, onActivated, onMounted, ref } from "vue";
import { Icon } from "@iconify/vue";
import { useI18n } from "vue-i18n";
import router from "@/router/index.js";
import emailScroll from "@/components/email-scroll/index.vue";
import { emailScheduledList, emailCancelScheduled } from "@/request/email.js";
import { useEmailStore } from "@/store/email.js";

defineOptions({
  name: 'scheduled'
});

const { t } = useI18n();
const emailStore = useEmailStore();
const scroll = ref(null);
let mountedOnce = false;

onMounted(() => {
  emailStore.scheduledScroll = scroll;
  mountedOnce = true;
});

onActivated(() => {
  if (mountedOnce) {
    scroll.value?.refreshList?.();
  }
});

function getScheduledList(emailId, size) {
  return emailScheduledList(emailId, size);
}

function formatRecipients(recipientJson) {
  try {
    const arr = JSON.parse(recipientJson || '[]');
    return arr.map(r => r.address).filter(Boolean).join(', ');
  } catch (e) {
    return '';
  }
}

function jumpContent(email) {
  emailStore.contentData.email = email;
  emailStore.contentData.delType = 'scheduled';
  emailStore.contentData.showStar = false;
  emailStore.contentData.showReply = false;
  emailStore.contentData.showUnread = false;
  emailStore.contentData.showSpam = false;
  emailStore.contentData.isTrash = false;
  emailStore.contentData.isSpam = false;
  emailStore.contentData.isScheduled = true;
  emailStore.contentData.expandThread = false;
  router.push('/message');
}

function handleCancelScheduled(ids, clearSelection) {
  if (!ids || ids.length === 0) return;
  ElMessageBox.confirm(t('cancelScheduleConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await emailCancelScheduled(ids);
    ElMessage({
      message: t('cancelScheduleSuccessMsg'),
      type: 'success',
      plain: true
    });
    clearSelection?.();
    scroll.value?.deleteEmail(ids);
  }).catch(() => {});
}
</script>

<style scoped lang="scss">
.scheduled-subject-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  width: 100%;
}

.scheduled-clock-icon {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}

.scheduled-subject-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
}
</style>
