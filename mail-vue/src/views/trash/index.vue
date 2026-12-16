<template>
  <emailScroll
      ref="scroll"
      type="trash"
      :getEmailList="getTrashList"
      :show-star="false"
      :show-account-icon="false"
      :hide-default-delete="true"
      :searchable="true"
      :search-fn="searchTrashEmails"
      empty-icon="mdi:trash-can-outline"
      :empty-title="$t('emptyTrashTitle')"
      :empty-description="$t('emptyTrashDesc')"
      actionLeft="4px"
      @jump="jumpContent"
      @restore-row="handleRestore"
      @permanent-delete-row="handlePermanentDelete"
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
    <template #banner>
      <div class="trash-banner">
        <Icon icon="mdi:information-outline" width="16" height="16" class="banner-icon" />
        <span>{{ $t('trashAutoPurgeNotice') }}</span>
      </div>
    </template>
    <template #selection-actions="{ selectedIds, clearSelection }">
      <el-tooltip :content="$t('restore')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn" :aria-label="$t('restore')" @click="handleRestore(selectedIds, clearSelection)">
          <Icon icon="mdi:restore" width="19" height="19" />
        </button>
      </el-tooltip>
      <el-tooltip v-if="hasPerm('email:delete')" :content="$t('permanentDelete')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn delete" :aria-label="$t('permanentDelete')" @click="handlePermanentDelete(selectedIds, clearSelection)">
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
import { emailTrashList, emailRestore, emailPermanentDelete, emailSearch } from "@/request/email.js";
import { useEmailStore } from "@/store/email.js";
import { useLabelStore } from "@/store/label.js";
import { hasPerm } from "@/perm/perm.js";

defineOptions({
  name: 'trash'
});

const { t } = useI18n();
const emailStore = useEmailStore();
const labelStore = useLabelStore();
const scroll = ref(null);
const selectedLabelId = ref(null);
let mountedOnce = false;

onMounted(() => {
  emailStore.trashScroll = scroll;
  mountedOnce = true;
});

onActivated(() => {
  if (mountedOnce) {
    scroll.value?.refreshList?.();
  }
});

function getTrashList(emailId, size) {
  return emailTrashList(emailId, size, 0, selectedLabelId.value || 0);
}

function searchTrashEmails(q, cursor, size) {
  return emailSearch(q, 0, 1, cursor, size, selectedLabelId.value || 0, 'trash');
}

function onLabelFilterChange() {
  scroll.value?.refreshList?.();
}

function jumpContent(email) {
  emailStore.contentData.email = email;
  emailStore.contentData.delType = 'permanent';
  emailStore.contentData.showStar = false;
  emailStore.contentData.showReply = false;
  emailStore.contentData.showUnread = false;
  emailStore.contentData.showSpam = false;
  emailStore.contentData.isTrash = true;
  emailStore.contentData.isSpam = false;
  emailStore.contentData.isScheduled = false;
  emailStore.contentData.expandThread = false;
  router.push('/message');
}

async function handleRestore(ids, clearSelection) {
  if (!ids || ids.length === 0) return;
  try {
    await emailRestore(ids);
    ElMessage({
      message: t('restoreSuccessMsg'),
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

function handlePermanentDelete(ids, clearSelection) {
  if (!ids || ids.length === 0) return;
  ElMessageBox.confirm(t('permanentDeleteConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await emailPermanentDelete(ids);
    ElMessage({
      message: t('delSuccessMsg'),
      type: 'success',
      plain: true
    });
    clearSelection?.();
    scroll.value?.deleteEmail(ids);
  }).catch(() => {});
}
</script>

<style scoped lang="scss">
.trash-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-lighter);
  border-bottom: 1px solid var(--el-border-color-lighter);

  .banner-icon {
    flex-shrink: 0;
  }
}

.folder-label-select {
  width: 140px;
  @media (max-width: 480px) {
    width: 112px;
  }
}
</style>
