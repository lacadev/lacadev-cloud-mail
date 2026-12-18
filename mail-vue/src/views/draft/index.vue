<template>
  <emailScroll ref="scroll"
               :allow-star="false"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :star-add="starAdd"
               :star-cancel="starCancel"
               @jump="jumpContent"
               actionLeft="6px"
               :show-account-icon="false"
               :show-first-loading="false"
               :showStar="false"
               @delete-draft="deleteDraft"
               :type="'draft'"
  >
    <template #name="props">
      <span class="send-email">{{ props.email.receiveEmail?.join(', ') || '(' + $t('noRecipient') + ')' }}</span>
    </template>
    <template #subject="props">
      {{ props.email.subject || '(' + $t('noSubject') + ')' }}
    </template>
  </emailScroll>
</template>

<script setup>
import emailScroll from "@/components/email-scroll/index.vue"
import {emailDelete} from "@/request/email.js";
import {starAdd, starCancel} from "@/request/star.js";
import {draftList, draftDetail, draftDelete, draftMigrate} from "@/request/draft.js";
import {defineOptions, ref, watch, onMounted} from "vue";
import {useUiStore} from "@/store/ui.js";
import {userDraftStore} from "@/store/draft.js";
import {useUserStore} from "@/store/user.js";
import db from "@/db/db.js";

defineOptions({
  name: 'draft'
})

const draftStore = userDraftStore();
const userStore = useUserStore();
const uiStore = useUiStore();
const scroll = ref({})

async function migrateLegacyIndexedDbDrafts() {
  const emailKey = userStore.user?.email || '';
  if (!emailKey) return;
  const flagKey = `drafts-migrated-v1:${emailKey}`;
  if (localStorage.getItem(flagKey) === '1') return;

  try {
    if (!db.value?.draft) {
      localStorage.setItem(flagKey, '1');
      return;
    }
    const localDrafts = await db.value.draft.toArray();
    if (!localDrafts || localDrafts.length === 0) {
      localStorage.setItem(flagKey, '1');
      return;
    }
    const payload = [];
    for (const item of localDrafts) {
      let atts = [];
      try {
        const attRow = await db.value.att.get(item.draftId);
        atts = Array.isArray(attRow?.attachments) ? attRow.attachments : [];
      } catch (_) {}
      payload.push({
        accountId: item.accountId || 0,
        receiveEmail: Array.isArray(item.receiveEmail) ? item.receiveEmail : [],
        cc: Array.isArray(item.cc) ? item.cc : [],
        bcc: Array.isArray(item.bcc) ? item.bcc : [],
        subject: item.subject || '',
        content: item.content || '',
        attachments: atts.map(a => ({
          filename: a.filename,
          type: a.contentType || a.type || 'application/octet-stream',
          size: a.size || 0,
          content: a.content || ''
        }))
      });
    }
    const res = await draftMigrate(payload);
    if (res && typeof res.migrated === 'number') {
      // Only delete local records AFTER server confirmed migration
      await db.value.draft.clear();
      await db.value.att.clear();
      localStorage.setItem(flagKey, '1');
    }
  } catch (e) {
    console.warn('[draft] IndexedDB migration deferred:', e?.message || e);
  }
}

watch(() => draftStore.refreshList, async () => {
  const {list} = await getEmailList();
  if (scroll.value?.emailList) {
    scroll.value.emailList.length = 0;
    scroll.value.handleList(list);
    scroll.value.emailList.push(...list);
  }
});

async function getEmailList() {
  await migrateLegacyIndexedDbDrafts();
  const data = await draftList();
  const list = Array.isArray(data?.list) ? data.list : [];
  return { list };
}

async function deleteDraft(draftIds) {
  await draftDelete(draftIds);
  draftStore.refreshList++;
}

async function jumpContent(item) {
  const full = await draftDetail(item.draftId);
  uiStore.writerRef.openDraft({
    ...full,
    attachments: (full.attachments || []).map(a => ({
      key: a.key,
      filename: a.filename,
      contentType: a.type,
      type: a.type,
      size: a.size,
      content: a.content
    }))
  });
}

onMounted(() => {
  migrateLegacyIndexedDbDrafts();
});
</script>
<style>
.send-email {
  font-weight: normal;
}
</style>
