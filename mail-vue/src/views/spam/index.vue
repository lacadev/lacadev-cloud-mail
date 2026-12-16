<template>
  <emailScroll
      ref="scroll"
      type="spam"
      :getEmailList="getSpamList"
      :emailDelete="emailDelete"
      :show-star="false"
      :show-account-icon="false"
      :searchable="true"
      :search-fn="searchSpamEmails"
      empty-icon="mdi:alert-octagon-outline"
      :empty-title="$t('emptySpamTitle')"
      :empty-description="$t('emptySpamDesc')"
      actionLeft="4px"
      @jump="jumpContent"
      @not-spam-row="handleNotSpam"
  >
    <template #first>
      <el-select
          v-if="labelStore.labels.length > 0"
          v-model="selectedLabelId"
          size="small"
          clearable
          :placeholder="$t('filterByLabel')"
          class="folder-label-select"
          @change="onLabelFilterChange"
      >
        <el-option
            v-for="lbl in labelStore.labels"
            :key="lbl.labelId"
            :label="lbl.name"
            :value="lbl.labelId"
        />
      </el-select>
    </template>
    <template #selection-actions="{ selectedIds, clearSelection }">
      <el-tooltip :content="$t('notSpam')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn" :aria-label="$t('notSpam')" @click="handleNotSpam(selectedIds, clearSelection)">
          <Icon icon="mdi:shield-check-outline" width="19" height="19" />
        </button>
      </el-tooltip>
      <el-tooltip v-if="hasPerm('email:delete')" :content="$t('delete')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn delete" :aria-label="$t('delete')" @click="handleDeleteSelected(selectedIds, clearSelection)">
          <Icon icon="uiw:delete" width="16" height="16" />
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
import { emailSpamList, emailMarkNotSpam, emailDelete, emailSearch } from "@/request/email.js";
import { useEmailStore } from "@/store/email.js";
import { useLabelStore } from "@/store/label.js";
import { hasPerm } from "@/perm/perm.js";

defineOptions({
  name: 'spam'
});

const { t } = useI18n();
const emailStore = useEmailStore();
const labelStore = useLabelStore();
const scroll = ref(null);
const selectedLabelId = ref(null);
let mountedOnce = false;

onMounted(() => {
  emailStore.spamScroll = scroll;
  mountedOnce = true;
});

onActivated(() => {
  if (mountedOnce) {
    scroll.value?.refreshList?.();
  }
});

function getSpamList(emailId, size) {
  return emailSpamList(emailId, size, 0, selectedLabelId.value || 0);
}

function searchSpamEmails(q, cursor, size) {
  return emailSearch(q, 0, 1, cursor, size, selectedLabelId.value || 0, 'spam');
}

function onLabelFilterChange() {
  scroll.value?.refreshList?.();
}

function jumpContent(email) {
  emailStore.contentData.email = email;
  emailStore.contentData.delType = 'logic';
  emailStore.contentData.showStar = false;
  emailStore.contentData.showReply = false;
  emailStore.contentData.showUnread = false;
  emailStore.contentData.showSpam = false;
  emailStore.contentData.isTrash = false;
  emailStore.contentData.isSpam = true;
  emailStore.contentData.isScheduled = false;
  emailStore.contentData.expandThread = false;
  router.push('/message');
}

async function handleNotSpam(ids, clearSelection) {
  if (!ids || ids.length === 0) return;
  try {
    await emailMarkNotSpam(ids, true);
    ElMessage({
      message: t('notSpamSuccessMsg'),
      type: 'success',
      plain: true
    });
    clearSelection?.();
    scroll.value?.deleteEmail(ids);
    emailStore.emailScroll?.refreshList?.();
  } catch (e) {
    console.error(e);
  }
}

function handleDeleteSelected(ids, clearSelection) {
  if (!ids || ids.length === 0) return;
  ElMessageBox.confirm(t('delEmailsConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await emailDelete(ids);
    ElMessage({
      message: t('delSuccessMsg'),
      type: 'success',
      plain: true
    });
    clearSelection?.();
    scroll.value?.deleteEmail(ids);
    emailStore.trashScroll?.refreshList?.();
  }).catch(() => {});
}
</script>

<style scoped lang="scss">
.folder-label-select {
  width: 140px;
  @media (max-width: 480px) {
    width: 112px;
  }
}
</style>
