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

        <!-- Card 3: Blocked Senders -->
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
import {resetPassword, userDelete, updatePreferences, blockList, blockAdd, blockDelete} from "@/request/my.js";
import {useUserStore} from "@/store/user.js";
import router from "@/router/index.js";
import {accountSetName} from "@/request/account.js";
import {useAccountStore} from "@/store/account.js";
import {useI18n} from "vue-i18n";
import {useSettingStore} from "@/store/setting.js";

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

defineOptions({
  name: 'setting'
})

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
})

onActivated(() => {
  threadMode.value = userStore.user.threadMode ?? 1
  loadBlockList()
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

  @media (max-width: 640px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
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
