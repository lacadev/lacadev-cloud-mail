<template>
  <el-scrollbar class="setting-scroll">
    <div class="setting-page">
      <div class="setting-stack">
        <!-- Card 1: Profile -->
        <div class="settings-card">
          <div class="card-title">{{ $t('profile') }}</div>
          <div class="card-content">
            <div class="setting-row">
              <div class="row-label">{{ $t('username') }}</div>
              <div class="row-value">
                <div v-if="setNameShow" class="edit-name-row">
                  <el-input v-model="accountName" size="small" class="name-input" @keyup.enter="setName" />
                  <el-button size="small" type="primary" @click="setName">{{ $t('save') }}</el-button>
                  <el-button size="small" @click="setNameShow = false">{{ $t('cancel') }}</el-button>
                </div>
                <div v-else class="value-inline">
                  <span class="value-text">{{ userStore.user.name }}</span>
                  <el-button size="small" @click="showSetName">{{ $t('change') }}</el-button>
                </div>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('emailAccount') }}</div>
              <div class="row-value">
                <span class="value-text">{{ userStore.user.email }}</span>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('password') }}</div>
              <div class="row-value">
                <el-button size="small" @click="pwdShow = true">{{ $t('changePwdBtn') }}</el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 2: Preferences -->
        <div class="settings-card">
          <div class="card-title">{{ $t('preferences') }}</div>
          <div class="card-content">
            <div class="setting-row">
              <div class="row-label">{{ $t('language') }}</div>
              <div class="row-value">
                <el-select
                    :model-value="langSelect"
                    class="language-select"
                    :placeholder="$t('select')"
                    @change="changeLang"
                >
                  <el-option :label="$t('languageEn')" value="en" @pointerdown.prevent.stop="changeLang('en')"/>
                  <el-option :label="$t('languageVi')" value="vi" @pointerdown.prevent.stop="changeLang('vi')"/>
                </el-select>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('threadMode') }}</div>
              <div class="row-value pref-toggle-row">
                <el-switch
                    v-model="threadMode"
                    :active-value="1"
                    :inactive-value="0"
                    :loading="threadModeLoading"
                    @change="changeThreadMode"
                />
                <span class="pref-desc">{{ $t('threadModeDesc') }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 3: Email Signature -->
        <div class="settings-card">
          <div class="card-title">{{ $t('emailSignature') }}</div>
          <div class="card-content">
            <div class="setting-row" v-if="signatureAccounts.length > 1">
              <div class="row-label">{{ $t('emailAccount') }}</div>
              <div class="row-value">
                <el-select
                    v-model="selectedSignatureAccountId"
                    class="signature-account-select"
                    @change="onSignatureAccountChange"
                >
                  <el-option
                      v-for="acc in signatureAccounts"
                      :key="acc.accountId"
                      :label="acc.email"
                      :value="acc.accountId"
                  />
                </el-select>
              </div>
            </div>
            <div class="setting-row align-top">
              <div class="row-label">{{ $t('signatureContent') }}</div>
              <div class="row-value signature-editor-col">
                <el-input
                    v-model="signatureText"
                    type="textarea"
                    :rows="4"
                    :maxlength="4000"
                    :placeholder="$t('signaturePlaceholder')"
                />
                <div class="card-action-row">
                  <el-button size="small" type="primary" :loading="signatureLoading" @click="saveSignature">
                    {{ $t('save') }}
                  </el-button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 4: Auto-Reply (Out of Office) -->
        <div class="settings-card">
          <div class="card-title">{{ $t('autoReply') }}</div>
          <div class="card-content">
            <div class="setting-row">
              <div class="row-label">{{ $t('enableAutoReply') }}</div>
              <div class="row-value pref-toggle-row">
                <el-switch
                    v-model="autoReplyForm.enabled"
                    :active-value="1"
                    :inactive-value="0"
                />
                <span class="pref-desc">{{ $t('autoReplyDesc') }}</span>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('autoReplyDates') }}</div>
              <div class="row-value date-range-row">
                <el-date-picker
                    v-model="autoReplyForm.start"
                    type="date"
                    value-format="YYYY-MM-DD"
                    :placeholder="$t('startDate')"
                    clearable
                    class="date-input"
                />
                <span class="date-sep">–</span>
                <el-date-picker
                    v-model="autoReplyForm.end"
                    type="date"
                    value-format="YYYY-MM-DD"
                    :placeholder="$t('endDate')"
                    clearable
                    class="date-input"
                />
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('autoReplySubject') }}</div>
              <div class="row-value">
                <el-input
                    v-model="autoReplyForm.subject"
                    :maxlength="200"
                    :placeholder="$t('autoReplySubjectPlaceholder')"
                />
              </div>
            </div>
            <div class="setting-row align-top">
              <div class="row-label">{{ $t('autoReplyBody') }}</div>
              <div class="row-value signature-editor-col">
                <el-input
                    v-model="autoReplyForm.body"
                    type="textarea"
                    :rows="4"
                    :maxlength="4000"
                    :placeholder="$t('autoReplyBodyPlaceholder')"
                />
                <div class="card-action-row">
                  <el-button size="small" type="primary" :loading="autoReplyLoading" @click="saveAutoReply">
                    {{ $t('save') }}
                  </el-button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 5: Blocked Senders -->
        <div class="settings-card">
          <div class="card-title">{{ $t('blockedSenders') }}</div>
          <div class="card-content">
            <div class="block-add-row">
              <el-input
                  v-model="newBlockPattern"
                  size="small"
                  class="block-input"
                  :placeholder="$t('blockPatternPlaceholder')"
                  @keyup.enter="handleAddBlock"
              />
              <el-button size="small" type="primary" :loading="blockAddLoading" @click="handleAddBlock">{{ $t('add') }}</el-button>
            </div>
            <div v-if="blockedList.length === 0" class="block-empty">
              {{ $t('noBlockedSenders') }}
            </div>
            <div v-else class="block-list">
              <div v-for="item in blockedList" :key="item.id" class="block-item">
                <span class="block-pattern">{{ item.pattern }}</span>
                <el-button size="small" text type="danger" @click="handleRemoveBlock(item)">{{ $t('remove') }}</el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 3: Danger Zone -->
        <div class="settings-card danger-card" v-perm="'my:delete'">
          <div class="card-title danger-title">{{ $t('dangerZone') }}</div>
          <div class="card-content">
            <div class="danger-row">
              <div class="danger-info">
                <div class="danger-label">{{ $t('deleteUser') }}</div>
                <div class="danger-desc">{{ $t('delAccountMsg') }}</div>
              </div>
              <el-button type="danger" plain @click="deleteConfirm">{{ $t('deleteUserBtn') }}</el-button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <el-dialog v-model="pwdShow" :title="$t('changePassword')" class="pwd-dialog">
      <div class="update-pwd">
        <el-input type="password" :placeholder="$t('newPassword')" v-model="form.password" autocomplete="off"/>
        <el-input type="password" :placeholder="$t('confirmPassword')" v-model="form.newPwd" autocomplete="off"/>
        <el-button type="primary" :loading="setPwdLoading" @click="submitPwd">{{ $t('save') }}</el-button>
      </div>
    </el-dialog>
  </el-scrollbar>
</template>
<script setup>
import {reactive, ref, defineOptions, onMounted, onActivated} from 'vue'
import {resetPassword, userDelete, updatePreferences, blockList, blockAdd, blockDelete, getAutoReply, setAutoReply} from "@/request/my.js";
import {useUserStore} from "@/store/user.js";
import router from "@/router/index.js";
import {accountList, accountSetName, accountSetSignature} from "@/request/account.js";
import {useAccountStore} from "@/store/account.js";
import {useI18n} from "vue-i18n";
import {useSettingStore} from "@/store/setting.js";
import {hasPerm} from "@/perm/perm.js";

const { t } = useI18n()
const accountStore = useAccountStore()
const settingStore = useSettingStore()
const userStore = useUserStore();
const setPwdLoading = ref(false)
const setNameShow = ref(false)
const accountName = ref(null)
const langSelect = ref(settingStore.lang)
const threadMode = ref(userStore.user.threadMode ?? 1)
const threadModeLoading = ref(false)
const blockedList = ref([])
const newBlockPattern = ref('')
const blockAddLoading = ref(false)
const signatureAccounts = ref([])
const selectedSignatureAccountId = ref(null)
const signatureText = ref('')
const signatureLoading = ref(false)
const autoReplyLoading = ref(false)
const autoReplyForm = reactive({
  enabled: 0,
  subject: '',
  body: '',
  start: '',
  end: ''
})

defineOptions({
  name: 'setting'
})

async function loadSignatureAccounts() {
  try {
    let list = [];
    if (hasPerm('account:query')) {
      list = await accountList(0, 30) || [];
    }
    if (list.length === 0 && userStore.user.account?.accountId) {
      list = [userStore.user.account];
    }
    signatureAccounts.value = list;
    const targetId = selectedSignatureAccountId.value && list.some(a => a.accountId === selectedSignatureAccountId.value)
      ? selectedSignatureAccountId.value
      : (accountStore.currentAccountId && list.some(a => a.accountId === accountStore.currentAccountId)
          ? accountStore.currentAccountId
          : list[0]?.accountId);
    selectedSignatureAccountId.value = targetId || null;
    const found = list.find(a => a.accountId === targetId);
    signatureText.value = found?.signature || '';
  } catch (e) {
    console.error(e);
  }
}

function onSignatureAccountChange(accountId) {
  const found = signatureAccounts.value.find(a => a.accountId === accountId);
  signatureText.value = found?.signature || '';
}

async function saveSignature() {
  if (!selectedSignatureAccountId.value) return;
  signatureLoading.value = true;
  try {
    await accountSetSignature(selectedSignatureAccountId.value, signatureText.value);
    const found = signatureAccounts.value.find(a => a.accountId === selectedSignatureAccountId.value);
    if (found) found.signature = signatureText.value;
    if (userStore.user.account?.accountId === selectedSignatureAccountId.value) {
      userStore.user.account.signature = signatureText.value;
    }
    if (accountStore.currentAccount?.accountId === selectedSignatureAccountId.value) {
      accountStore.currentAccount.signature = signatureText.value;
    }
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    });
  } finally {
    signatureLoading.value = false;
  }
}

async function loadAutoReply() {
  try {
    const data = await getAutoReply();
    if (data) {
      autoReplyForm.enabled = data.enabled ?? 0;
      autoReplyForm.subject = data.subject || '';
      autoReplyForm.body = data.body || '';
      autoReplyForm.start = data.start || '';
      autoReplyForm.end = data.end || '';
    }
  } catch (e) {
    console.error(e);
  }
}

async function saveAutoReply() {
  autoReplyLoading.value = true;
  try {
    const saved = await setAutoReply({
      enabled: autoReplyForm.enabled,
      subject: autoReplyForm.subject,
      body: autoReplyForm.body,
      start: autoReplyForm.start || '',
      end: autoReplyForm.end || ''
    });
    userStore.user.autoReply = saved;
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    });
  } finally {
    autoReplyLoading.value = false;
  }
}

async function loadBlockList() {
  try {
    blockedList.value = await blockList() || []
  } catch (e) {
    console.error(e)
  }
}

onMounted(() => {
  threadMode.value = userStore.user.threadMode ?? 1
  loadBlockList()
  loadSignatureAccounts()
  loadAutoReply()
})

onActivated(() => {
  threadMode.value = userStore.user.threadMode ?? 1
  loadBlockList()
  loadSignatureAccounts()
  loadAutoReply()
})

async function changeThreadMode(val) {
  threadModeLoading.value = true
  try {
    const res = await updatePreferences({ threadMode: val })
    const nextVal = res?.threadMode ?? val
    userStore.user.threadMode = nextVal
    threadMode.value = nextVal
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (e) {
    threadMode.value = userStore.user.threadMode ?? 1
  } finally {
    threadModeLoading.value = false
  }
}

async function handleAddBlock() {
  const pattern = String(newBlockPattern.value || '').trim()
  if (!pattern) return
  blockAddLoading.value = true
  try {
    await blockAdd(pattern)
    newBlockPattern.value = ''
    await loadBlockList()
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })
  } finally {
    blockAddLoading.value = false
  }
}

async function handleRemoveBlock(item) {
  try {
    await blockDelete(item.id)
    blockedList.value = blockedList.value.filter(b => b.id !== item.id)
    ElMessage({
      message: t('delSuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (e) {
    console.error(e)
  }
}

function showSetName() {
  accountName.value = userStore.user.name
  setNameShow.value = true
}

function setName() {

  if (!accountName.value) {
    ElMessage({
      message: t('emptyUserNameMsg'),
      type: 'error',
      plain: true,
    })
    return;
  }

  setNameShow.value = false
  let name = accountName.value

  if (name === userStore.user.name) {
    return
  }

  userStore.user.name = accountName.value

  accountSetName(userStore.user.account.accountId,name).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })

    accountStore.changeUserAccountName = name

  }).catch(() => {
    userStore.user.name = name
  })
}

function changeLang(lang) {
  let setting = {}
  try {
    setting = JSON.parse(localStorage.getItem('setting') || '{}')
  } catch (e) {
    setting = {}
  }
  localStorage.setItem('setting', JSON.stringify({...setting, lang}))
  window.location.reload()
}

const pwdShow = ref(false)
const form = reactive({
  password: '',
  newPwd: '',
})

const deleteConfirm = () => {
  ElMessageBox.confirm(t('delAccountConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userDelete().then(() => {
      localStorage.removeItem('token');
      router.replace('/login');
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  })
}


function submitPwd() {

  if (!form.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.password !== form.newPwd) {
    ElMessage({
      message: t('confirmPwdFailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  setPwdLoading.value = true
  resetPassword(form.password).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })
    pwdShow.value = false
    setPwdLoading.value = false
    form.password = ''
    form.newPwd = ''
  }).catch(() => {
    setPwdLoading.value = false
  })

}

</script>
<style scoped lang="scss">
.setting-scroll {
  height: 100%;
  background: var(--extra-light-fill);
}

.setting-page {
  padding: 24px;
  @media (max-width: 767px) {
    padding: 16px;
  }
}

.setting-stack {
  max-width: 720px;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.settings-card {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  overflow: hidden;
}

.card-title {
  font-size: 15px;
  font-weight: 600;
  padding: 12px 20px;
  border-bottom: 1px solid var(--el-border-color-light);
  color: var(--el-text-color-primary);
}

.card-content {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.setting-row {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 32px;

  &.align-top {
    align-items: flex-start;

    .row-label {
      padding-top: 6px;
    }
  }

  @media (max-width: 640px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;

    &.align-top .row-label {
      padding-top: 0;
    }
  }
}

.row-label {
  width: 180px;
  flex-shrink: 0;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-secondary);

  @media (max-width: 640px) {
    width: auto;
  }
}

.row-value {
  flex: 1;
  min-width: 0;
  width: 100%;
  color: var(--el-text-color-primary);
}

.value-inline {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.value-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.edit-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  .name-input {
    width: min(220px, 100%);
  }
}

.language-select {
  width: 180px;
  max-width: 100%;
}

.pref-toggle-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.pref-desc {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.block-add-row {
  display: flex;
  align-items: center;
  gap: 8px;

  .block-input {
    flex: 1;
    min-width: 0;
  }
}

.block-empty {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.block-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
}

.block-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);

  &:last-child {
    border-bottom: none;
  }
}

.block-pattern {
  font-size: 13px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.signature-account-select {
  width: min(280px, 100%);
}

.signature-editor-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.card-action-row {
  display: flex;
  justify-content: flex-end;
}

.date-range-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  .date-input {
    width: 160px;
    max-width: 100%;
  }

  .date-sep {
    color: var(--el-text-color-secondary);
  }
}

.danger-card {
  border-color: var(--el-color-danger-light-5);
}

.danger-title {
  color: var(--el-color-danger);
  border-bottom-color: var(--el-color-danger-light-7);
}

.danger-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  @media (max-width: 640px) {
    flex-direction: column;
    align-items: flex-start;
  }
}

.danger-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.danger-label {
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.danger-desc {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.update-pwd {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

:deep(.pwd-dialog) {
  width: 360px !important;
  @media (max-width: 440px) {
    width: calc(100% - 32px) !important;
    margin-left: 16px !important;
    margin-right: 16px !important;
  }
}
</style>
