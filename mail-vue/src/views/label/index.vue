<template>
  <emailScroll
      ref="scroll"
      type="label"
      :cancel-success="cancelStar"
      :star-success="addStar"
      :getEmailList="getLabelEmails"
      :emailDelete="deleteEmails"
      :star-add="starAdd"
      :star-cancel="starCancel"
      :time-sort="params.timeSort"
      :email-read="markRead"
      :email-unread="markUnread"
      :show-unread="true"
      :allow-batch="true"
      :allow-spam="true"
      :searchable="true"
      :search-fn="searchLabelEmails"
      :thread-mode="isThreadMode"
      :show-account-icon="false"
      empty-icon="mdi:label-outline"
      :empty-title="$t('emptyLabelTitle')"
      :empty-description="$t('emptyLabelDesc')"
      actionLeft="4px"
      @jump="jumpContent"
      @mark-spam="handleMarkSpam"
  >
    <template #first>
      <el-tooltip :content="params.timeSort === 0 ? $t('sortNewest') : $t('sortOldest')" placement="bottom" :show-after="300">
        <button
            type="button"
            class="icon-btn"
            :aria-label="params.timeSort === 0 ? $t('sortNewest') : $t('sortOldest')"
            @click="changeTimeSort"
        >
          <Icon v-if="params.timeSort === 0" icon="material-symbols-light:timer-arrow-down-outline" width="24" height="24"/>
          <Icon v-else icon="material-symbols-light:timer-arrow-up-outline" width="24" height="24"/>
        </button>
      </el-tooltip>
    </template>

    <template #banner>
      <div v-if="currentLabel" class="label-banner">
        <span class="label-banner-chip" :style="getLabelColorStyle(currentLabel.color)">
          <span class="label-banner-dot" :style="{ backgroundColor: getLabelDotColor(currentLabel.color) }" />
          <span>{{ currentLabel.name }}</span>
        </span>
      </div>
    </template>
  </emailScroll>
</template>

<script setup>
import { computed, defineOptions, onActivated, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import router from '@/router/index.js'
import emailScroll from '@/components/email-scroll/index.vue'
import { emailBatch, emailDelete, emailList, emailMarkSpam, emailRead, emailSearch } from '@/request/email.js'
import { starAdd, starCancel } from '@/request/star.js'
import { useEmailStore } from '@/store/email.js'
import { useUserStore } from '@/store/user.js'
import { getLabelColorStyle, getLabelDotColor, useLabelStore } from '@/store/label.js'

defineOptions({
  name: 'label'
})

const { t } = useI18n()
const route = useRoute()
const emailStore = useEmailStore()
const userStore = useUserStore()
const labelStore = useLabelStore()

const scroll = ref(null)
const params = reactive({ timeSort: 0 })
const isThreadMode = computed(() => (userStore.user.threadMode ?? 1) !== 0)
const labelId = computed(() => Number(route.params.labelId) || 0)
const currentLabel = computed(() => labelStore.findById(labelId.value))
let mountedOnce = false

onMounted(() => {
  emailStore.labelScroll = scroll
  if (!labelStore.loaded) {
    labelStore.refreshLabels()
  }
  mountedOnce = true
})

onActivated(() => {
  if (mountedOnce) {
    scroll.value?.refreshList?.()
  }
})

watch(labelId, () => {
  scroll.value?.refreshList?.()
})

watch(() => userStore.user.threadMode, () => {
  scroll.value?.refreshList?.()
})

function changeTimeSort() {
  params.timeSort = params.timeSort ? 0 : 1
  scroll.value?.refreshList?.()
}

function getLabelEmails(emailId, size) {
  return emailList(0, 1, emailId, params.timeSort, size, '', isThreadMode.value ? 1 : 0, labelId.value)
}

function searchLabelEmails(q, cursor, size) {
  return emailSearch(q, 0, 1, cursor, size, labelId.value)
}

function deleteEmails(emailIds, expandThread) {
  return emailDelete(emailIds, expandThread ?? isThreadMode.value)
}

function markRead(emailIds, expandThread) {
  return emailRead(emailIds, expandThread ?? isThreadMode.value)
}

function markUnread(emailIds, expandThread) {
  return emailBatch(emailIds, 'unread', expandThread ?? isThreadMode.value)
}

function addStar(email) {
  emailStore.starScroll?.addItem?.(email)
}

function cancelStar(email) {
  emailStore.starScroll?.deleteEmail?.([email.emailId])
}

function handleMarkSpam(emailIds, expandThread) {
  if (!emailIds || emailIds.length === 0) return
  const expand = expandThread ?? isThreadMode.value
  ElMessageBox.confirm(t('reportSpamConfirm'), t('reportSpam'), {
    distinguishCancelAndClose: true,
    confirmButtonText: t('spamAndBlock'),
    cancelButtonText: t('spamOnly'),
    type: 'warning'
  }).then(async () => {
    await emailMarkSpam(emailIds, true, expand)
    ElMessage({ message: t('markedSpamMsg'), type: 'success', plain: true })
    scroll.value?.refreshList?.()
    labelStore.refreshLabels()
    emailStore.spamScroll?.refreshList?.()
  }).catch(async (action) => {
    if (action === 'cancel') {
      await emailMarkSpam(emailIds, false, expand)
      ElMessage({ message: t('markedSpamMsg'), type: 'success', plain: true })
      scroll.value?.refreshList?.()
      labelStore.refreshLabels()
      emailStore.spamScroll?.refreshList?.()
    }
  })
}

function jumpContent(email) {
  emailStore.contentData.email = email
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showUnread = true
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  emailStore.contentData.showSpam = true
  emailStore.contentData.isTrash = false
  emailStore.contentData.isSpam = false
  emailStore.contentData.isScheduled = false
  emailStore.contentData.expandThread = isThreadMode.value
  router.push('/message')
}
</script>

<style scoped lang="scss">
.label-banner {
  padding: 6px 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  display: flex;
  align-items: center;
  gap: 8px;
}

.label-banner-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 600;
}

.label-banner-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
</style>
