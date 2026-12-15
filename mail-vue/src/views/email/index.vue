<template>
  <emailScroll ref="scroll"
               :cancel-success="cancelStar"
               :star-success="addStar"
               :getEmailList="getEmailList"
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
               :search-fn="searchEmails"
               :thread-mode="isThreadMode"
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

  </emailScroll>
</template>

<script setup>
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {useSettingStore} from "@/store/setting.js";
import {useUserStore} from "@/store/user.js";
import emailScroll from "@/components/email-scroll/index.vue"
import {emailList, emailDelete, emailLatest, emailRead, emailBatch, emailMarkSpam, emailSearch} from "@/request/email.js";
import {starAdd, starCancel} from "@/request/star.js";
import {computed, defineOptions, h, onMounted, reactive, ref, watch} from "vue";
import {sleep} from "@/utils/time-utils.js";
import router from "@/router/index.js";
import {Icon} from "@iconify/vue";
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'

defineOptions({
  name: 'email'
})

const { t } = useI18n();
const route = useRoute();
const emailStore = useEmailStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const userStore = useUserStore();
const isThreadMode = computed(() => (userStore.user.threadMode ?? 1) !== 0);
const scroll = ref({})
const params = reactive({
  timeSort: 0,
})

onMounted(() => {
  emailStore.emailScroll = scroll;
  latest()
})


watch(() => accountStore.currentAccountId, () => {
  scroll.value.refreshList();
})

watch(() => userStore.user.threadMode, () => {
  scroll.value?.refreshList?.();
})

function changeTimeSort() {
  params.timeSort = params.timeSort ? 0 : 1
  scroll.value.refreshList();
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

function deleteEmails(emailIds, expandThread) {
  return emailDelete(emailIds, expandThread ?? isThreadMode.value);
}

function markRead(emailIds, expandThread) {
  return emailRead(emailIds, expandThread ?? isThreadMode.value);
}

function markUnread(emailIds, expandThread) {
  return emailBatch(emailIds, 'unread', expandThread ?? isThreadMode.value);
}

function searchEmails(q, cursor, size) {
  const accountId = accountStore.currentAccountId;
  const allReceive = accountStore.currentAccount?.allReceive || 0;
  return emailSearch(q, accountId, allReceive, cursor, size);
}

function handleMarkSpam(emailIds, expandThread) {
  if (!emailIds || emailIds.length === 0) return;
  const expand = expandThread ?? isThreadMode.value;
  ElMessageBox.confirm(t('reportSpamConfirm'), t('reportSpam'), {
    distinguishCancelAndClose: true,
    confirmButtonText: t('spamAndBlock'),
    cancelButtonText: t('spamOnly'),
    type: 'warning'
  }).then(async () => {
    await emailMarkSpam(emailIds, true, expand);
    ElMessage({ message: t('markedSpamMsg'), type: 'success', plain: true });
    scroll.value?.clearSelection?.();
    scroll.value?.deleteEmail?.(emailIds);
    emailStore.spamScroll?.refreshList?.();
  }).catch(async (action) => {
    if (action === 'cancel') {
      await emailMarkSpam(emailIds, false, expand);
      ElMessage({ message: t('markedSpamMsg'), type: 'success', plain: true });
      scroll.value?.clearSelection?.();
      scroll.value?.deleteEmail?.(emailIds);
      emailStore.spamScroll?.refreshList?.();
    }
  });
}

const existIds = new Set();

async function latest() {
  while (true) {

    let autoRefresh = settingStore.settings.autoRefresh;
    await sleep(autoRefresh > 1 ? autoRefresh * 1000 : 3000);

    if (route.name !== 'email') {
      continue;
    }

    const latestId = scroll.value.latestEmail?.emailId

    if (!scroll.value.firstLoad && autoRefresh > 1) {
      try {
        const accountId = accountStore.currentAccountId
        const allReceive = scroll.value.latestEmail?.allReceive
        const curTimeSort = params.timeSort
        let list = []

        //确保发起请求时最后一个邮件是当前账号的,或者
        if (accountId === scroll.value.latestEmail?.reqAccountId) {
          list = await emailLatest(latestId, accountId, allReceive);
        }

        //确保请求回来后，账号没有切换，时间排序没有改变，全部邮件类型没变
        if (accountId === accountStore.currentAccountId && params.timeSort === curTimeSort && allReceive === accountStore.currentAccount.allReceive) {
          if (list.length > 0) {

            for (let email of list) {

              email.reqAccountId = accountId;
              email.allReceive = allReceive;

              if (!existIds.has(email.emailId)) {

                existIds.add(email.emailId)
                scroll.value.addItem(email)

                await sleep(50)
              }

            }

          }

        }
      } catch (e) {
        if (e.code === 401 || e.code === 403) {
          settingStore.settings.autoRefresh = 0;
        }
        console.error(e)
      }
    }
  }
}

function addStar(email) {
  emailStore.starScroll?.addItem(email)
}

function cancelStar(email) {
  emailStore.starScroll?.deleteEmail([email.emailId])
}

function getEmailList(emailId, size) {
  const accountId =  accountStore.currentAccountId;
  const allReceive = accountStore.currentAccount.allReceive;
  const threadMode = userStore.user.threadMode ?? 1;
  return emailList(accountId, allReceive, emailId, params.timeSort, size, 0, threadMode).then(data => {
    data.latestEmail.reqAccountId = accountId;
    data.latestEmail.allReceive = allReceive;
    return data;
  })
}

</script>
<style>
.icon {
  cursor: pointer;
}
</style>
