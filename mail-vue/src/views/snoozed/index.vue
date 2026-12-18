<template>
  <emailScroll
    ref="scroll"
    :get-email-list="getEmailList"
    :email-delete="emailDelete"
    :star-add="starAdd"
    :star-cancel="starCancel"
    :show-account-icon="false"
    :type="'snoozed'"
    :enable-batch="true"
    :show-unsnooze="true"
    :empty-title="$t('emptySnoozedTitle')"
    :empty-description="$t('emptySnoozedDesc')"
    @jump="jumpContent"
  >
    <template #subject="props">
      <div class="snoozed-subject-wrap">
        <span class="snoozed-subject-text">{{ props.email.subject || '(' + $t('noSubject') + ')' }}</span>
        <span v-if="props.email.snoozeUntil" class="snoozed-until-tag">
          {{ $t('snoozedUntilShort', { time: formatDetailDate(props.email.snoozeUntil) }) }}
        </span>
      </div>
    </template>
  </emailScroll>
</template>

<script setup>
import { defineOptions, onMounted, ref } from 'vue';
import emailScroll from '@/components/email-scroll/index.vue';
import { emailSnoozedList, emailDelete } from '@/request/email.js';
import { starAdd, starCancel } from '@/request/star.js';
import { useEmailStore } from '@/store/email.js';
import { formatDetailDate } from '@/utils/day.js';
import router from '@/router/index.js';

defineOptions({ name: 'snoozed' });

const emailStore = useEmailStore();
const scroll = ref(null);

function getEmailList(_emailId, size) {
  return emailSnoozedList(size);
}

function jumpContent(email) {
  emailStore.contentData.email = email;
  emailStore.contentData.delType = 'logic';
  emailStore.contentData.showStar = true;
  emailStore.contentData.showReply = true;
  emailStore.contentData.showUnread = false;
  emailStore.contentData.showSpam = false;
  emailStore.contentData.isTrash = false;
  emailStore.contentData.isSpam = false;
  emailStore.contentData.isArchive = false;
  emailStore.contentData.isSnoozed = true;
  emailStore.contentData.isScheduled = false;
  emailStore.contentData.expandThread = false;
  router.push('/message');
}

onMounted(() => {
  emailStore.snoozedScroll = scroll;
});
</script>

<style scoped lang="scss">
.snoozed-subject-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  width: 100%;
}

.snoozed-subject-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.snoozed-until-tag {
  flex-shrink: 0;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color);
  color: var(--el-text-color-secondary);
}
</style>
