<template>
  <emailScroll
    ref="scroll"
    :get-email-list="getEmailList"
    :email-delete="emailDelete"
    :star-add="starAdd"
    :star-cancel="starCancel"
    :show-account-icon="false"
    :type="'archive'"
    :enable-batch="true"
    :enable-search="true"
    :search-folder="'archive'"
    :show-archive="false"
    :show-unarchive="true"
    :empty-title="$t('emptyArchiveTitle')"
    :empty-description="$t('emptyArchiveDesc')"
    @jump="jumpContent"
  />
</template>

<script setup>
import { defineOptions, onMounted, ref } from 'vue';
import emailScroll from '@/components/email-scroll/index.vue';
import { emailArchiveList, emailDelete } from '@/request/email.js';
import { starAdd, starCancel } from '@/request/star.js';
import { useEmailStore } from '@/store/email.js';
import router from '@/router/index.js';

defineOptions({ name: 'archive' });

const emailStore = useEmailStore();
const scroll = ref(null);

function getEmailList(emailId, size, timeSort) {
  return emailArchiveList(emailId, size, timeSort);
}

function jumpContent(email) {
  emailStore.contentData.email = email;
  emailStore.contentData.delType = 'logic';
  emailStore.contentData.showStar = true;
  emailStore.contentData.showReply = true;
  emailStore.contentData.showUnread = true;
  emailStore.contentData.showSpam = true;
  emailStore.contentData.isTrash = false;
  emailStore.contentData.isSpam = false;
  emailStore.contentData.isArchive = true;
  emailStore.contentData.isSnoozed = false;
  emailStore.contentData.isScheduled = false;
  emailStore.contentData.expandThread = false;
  router.push('/message');
}

onMounted(() => {
  emailStore.archiveScroll = scroll;
});
</script>
