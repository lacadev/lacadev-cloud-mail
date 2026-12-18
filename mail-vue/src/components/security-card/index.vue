<template>
  <div class="settings-card security-card">
    <div class="card-title">{{ $t('securitySection') }}</div>
    <div class="card-content">
      <!-- Unusual login alerts banner -->
      <div v-if="loginAlerts.length > 0" class="login-alerts-wrap">
        <div v-for="alert in loginAlerts" :key="alert.id" class="login-alert-banner">
          <div class="login-alert-body">
            <Icon icon="mdi:shield-alert-outline" width="18" height="18" class="login-alert-icon" />
            <div class="login-alert-text">
              <div class="login-alert-title">
                {{ $t('unusualLoginBannerTitle', { device: alert.device, country: alert.country }) }}
              </div>
              <div class="login-alert-meta">
                <span v-if="alert.ip">{{ alert.ip }}</span>
                <span v-if="alert.createTime">{{ formatSessionTime(alert.createTime) }}</span>
              </div>
            </div>
          </div>
          <el-button size="small" @click="handleDismissAlert(alert.id)">
            {{ $t('itWasMeBtn') }}
          </el-button>
        </div>
      </div>

      <!-- Change Password -->
      <div class="setting-row">
        <div class="row-label">{{ $t('password') }}</div>
        <div class="row-value">
          <el-button size="small" @click="openChangePwd">{{ $t('changePwdBtn') }}</el-button>
        </div>
      </div>

      <!-- Two-Factor Authentication -->
      <div class="setting-row">
        <div class="row-label">{{ $t('twoFaLabel') }}</div>
        <div class="row-value twofa-value">
          <div class="twofa-status-line">
            <el-tag v-if="totpEnabled" type="success" size="small" effect="plain">{{ $t('twoFaEnabled') }}</el-tag>
            <el-tag v-else type="info" size="small" effect="plain">{{ $t('twoFaDisabled') }}</el-tag>
            <span v-if="totpEnabled" class="pref-desc">
              {{ $t('twoFaRecoveryRemaining', { count: recoveryCodesCount }) }}
            </span>
          </div>
          <div class="twofa-actions">
            <el-button v-if="!totpEnabled" size="small" type="primary" :loading="setupLoading" @click="startSetup">
              {{ $t('twoFaEnableBtn') }}
            </el-button>
            <template v-else>
              <el-button size="small" @click="openRegenDialog">{{ $t('twoFaRegenRecoveryBtn') }}</el-button>
              <el-button size="small" type="danger" plain @click="openDisableDialog">{{ $t('twoFaDisableBtn') }}</el-button>
            </template>
          </div>
        </div>
      </div>

      <!-- Active Login Sessions -->
      <div class="sec-subsection">
        <div class="sec-sub-header">
          <span class="sec-sub-title">{{ $t('activeSessionsTitle') }}</span>
          <el-button
            v-if="otherSessionsCount > 0"
            size="small"
            type="danger"
            plain
            :loading="revokeOthersLoading"
            @click="handleRevokeOthers"
          >
            {{ $t('signOutOtherDevices') }}
          </el-button>
        </div>
        <div v-if="sessionsLoading && sessions.length === 0" class="sec-muted">
          {{ $t('loading') }}
        </div>
        <div v-else-if="sessions.length > 0" class="session-list">
          <div v-for="s in sessions" :key="s.id" class="session-item">
            <div class="session-icon">
              <Icon :icon="sessionIcon(s)" width="18" height="18" />
            </div>
            <div class="session-info">
              <div class="session-title-row">
                <span class="session-device">{{ formatSessionDevice(s) }}</span>
                <el-tag v-if="s.current" size="small" type="success" effect="plain">{{ $t('currentSession') }}</el-tag>
              </div>
              <div class="session-meta">
                <span v-if="s.country">{{ s.country }}</span>
                <span v-if="s.ip">{{ s.ip }}</span>
                <span v-if="s.lastActive">{{ $t('lastActive') }}: {{ formatSessionTime(s.lastActive) }}</span>
              </div>
            </div>
            <div class="session-actions">
              <el-button
                v-if="!s.current"
                size="small"
                :loading="revokingId === s.id"
                @click="handleRevokeOne(s)"
              >
                {{ $t('logOut') }}
              </el-button>
            </div>
          </div>
        </div>
        <div v-else class="sec-muted">{{ $t('noSessions') }}</div>
      </div>

      <!-- Personal Security Activity Log -->
      <div class="sec-subsection">
        <div class="sec-sub-header">
          <span class="sec-sub-title">{{ $t('securityActivityTitle') }}</span>
          <el-button size="small" text @click="loadMyAudit">{{ $t('refresh') }}</el-button>
        </div>
        <div v-if="myAuditLoading && myAuditList.length === 0" class="sec-muted">{{ $t('loading') }}</div>
        <div v-else-if="myAuditList.length > 0" class="activity-list">
          <div v-for="item in myAuditList" :key="item.logId" class="activity-item">
            <div class="activity-main">
              <span class="activity-action">{{ formatAuditAction(item.action) }}</span>
              <span class="activity-time">{{ formatSessionTime(item.createTime) }}</span>
            </div>
            <div class="activity-meta">
              <span v-if="item.ip">{{ item.ip }}</span>
              <span v-if="item.ua">{{ formatUaBrief(item.ua) }}</span>
            </div>
          </div>
        </div>
        <div v-else class="sec-muted">{{ $t('noSecurityActivity') }}</div>
      </div>
    </div>

    <!-- Change Password Dialog -->
    <el-dialog
      v-model="pwdDialogShow"
      :title="$t('changePwdTitle')"
      width="400px"
      class="security-dialog"
      append-to-body
      @closed="resetPwdForm"
    >
      <div class="sec-form">
        <label class="sec-label">{{ $t('currentPassword') }}</label>
        <el-input
          v-model="pwdForm.currentPassword"
          type="password"
          show-password
          :placeholder="$t('currentPasswordPlaceholder')"
          autocomplete="current-password"
        />
        <label class="sec-label">{{ $t('newPassword') }}</label>
        <el-input
          v-model="pwdForm.password"
          type="password"
          show-password
          :placeholder="$t('newPassword')"
          autocomplete="new-password"
        />
        <label class="sec-label">{{ $t('confirmPwd') }}</label>
        <el-input
          v-model="pwdForm.confirmPassword"
          type="password"
          show-password
          :placeholder="$t('confirmPwd')"
          autocomplete="new-password"
          @keyup.enter="submitChangePwd"
        />
        <div class="sec-hint">{{ $t('changePwdRevokesOthersHint') }}</div>
        <el-button class="sec-submit-btn" type="primary" :loading="pwdLoading" @click="submitChangePwd">
          {{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>

    <!-- 3-Step 2FA Setup Dialog -->
    <el-dialog
      v-model="setupDialogShow"
      :title="$t('twoFaSetupTitle')"
      width="460px"
      class="security-dialog"
      append-to-body
      :close-on-click-modal="setupStep !== 3"
      :close-on-press-escape="setupStep !== 3"
      :show-close="setupStep !== 3"
      @closed="resetSetupDialog"
    >
      <div class="twofa-steps-bar">
        <span class="step-pill" :class="{ 'is-active': setupStep === 1, 'is-done': setupStep > 1 }">1. {{ $t('twoFaStepSecret') }}</span>
        <span class="step-pill" :class="{ 'is-active': setupStep === 2, 'is-done': setupStep > 2 }">2. {{ $t('twoFaStepVerify') }}</span>
        <span class="step-pill" :class="{ 'is-active': setupStep === 3 }">3. {{ $t('twoFaStepRecovery') }}</span>
      </div>

      <!-- Step 1: Secret + otpauth link -->
      <div v-if="setupStep === 1" class="sec-form">
        <p class="sec-desc">{{ $t('twoFaStep1Desc') }}</p>
        <div class="secret-box">
          <code class="secret-code">{{ formattedSecret }}</code>
          <el-button size="small" @click="copyText(setupData.secret)">{{ $t('copy') }}</el-button>
        </div>
        <a :href="setupData.otpauthUrl" class="otpauth-link-btn">
          <Icon icon="mdi:cellphone-key" width="16" height="16" />
          <span>{{ $t('twoFaOpenAuthApp') }}</span>
        </a>
        <div class="sec-footer">
          <el-button @click="setupDialogShow = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" @click="setupStep = 2">{{ $t('nextStep') }}</el-button>
        </div>
      </div>

      <!-- Step 2: Verify code + password -->
      <div v-else-if="setupStep === 2" class="sec-form">
        <p class="sec-desc">{{ $t('twoFaStep2Desc') }}</p>
        <label class="sec-label">{{ $t('currentPassword') }}</label>
        <el-input
          v-model="enableForm.password"
          type="password"
          show-password
          :placeholder="$t('currentPasswordPlaceholder')"
          autocomplete="current-password"
        />
        <label class="sec-label">{{ $t('twoFaCodeLabel') }}</label>
        <el-input
          v-model="enableForm.code"
          maxlength="6"
          inputmode="numeric"
          autocomplete="one-time-code"
          :placeholder="$t('twoFaCodePlaceholder')"
          @keyup.enter="submitEnable"
        />
        <div class="sec-footer">
          <el-button @click="setupStep = 1">{{ $t('back') }}</el-button>
          <el-button type="primary" :loading="enableLoading" @click="submitEnable">{{ $t('twoFaVerifyAndEnable') }}</el-button>
        </div>
      </div>

      <!-- Step 3: Recovery codes -->
      <div v-else class="sec-form">
        <p class="sec-desc">{{ $t('twoFaRecoveryDesc') }}</p>
        <div class="recovery-grid">
          <code v-for="rc in generatedRecoveryCodes" :key="rc" class="recovery-item">{{ rc }}</code>
        </div>
        <div class="recovery-tools">
          <el-button size="small" @click="copyRecoveryCodes">{{ $t('copy') }}</el-button>
          <el-button size="small" @click="downloadRecoveryCodes">{{ $t('downloadTxt') }}</el-button>
        </div>
        <el-checkbox v-model="recoverySavedChecked" class="recovery-check">
          {{ $t('twoFaSavedConfirm') }}
        </el-checkbox>
        <div class="sec-footer">
          <el-button type="primary" :disabled="!recoverySavedChecked" @click="finishRecoveryDialog">
            {{ $t('done') }}
          </el-button>
        </div>
      </div>
    </el-dialog>

    <!-- Disable 2FA Dialog -->
    <el-dialog
      v-model="disableDialogShow"
      :title="$t('twoFaDisableTitle')"
      width="400px"
      class="security-dialog"
      append-to-body
      @closed="resetDisableForm"
    >
      <div class="sec-form">
        <p class="sec-desc">{{ $t('twoFaDisableDesc') }}</p>
        <label class="sec-label">{{ $t('currentPassword') }}</label>
        <el-input
          v-model="disableForm.password"
          type="password"
          show-password
          :placeholder="$t('currentPasswordPlaceholder')"
          autocomplete="current-password"
        />
        <label class="sec-label">{{ $t('twoFaCodeOrRecoveryLabel') }}</label>
        <el-input
          v-model="disableForm.code"
          :placeholder="$t('twoFaCodeOrRecoveryPlaceholder')"
          autocomplete="one-time-code"
          @keyup.enter="submitDisable"
        />
        <div class="sec-footer">
          <el-button @click="disableDialogShow = false">{{ $t('cancel') }}</el-button>
          <el-button type="danger" :loading="disableLoading" @click="submitDisable">{{ $t('twoFaDisableBtn') }}</el-button>
        </div>
      </div>
    </el-dialog>

    <!-- Regenerate Recovery Codes Dialog -->
    <el-dialog
      v-model="regenDialogShow"
      :title="$t('twoFaRegenRecoveryBtn')"
      width="440px"
      class="security-dialog"
      append-to-body
      :close-on-click-modal="regenStep !== 2"
      :close-on-press-escape="regenStep !== 2"
      :show-close="regenStep !== 2"
      @closed="resetRegenDialog"
    >
      <div v-if="regenStep === 1" class="sec-form">
        <p class="sec-desc">{{ $t('twoFaRegenDesc') }}</p>
        <label class="sec-label">{{ $t('currentPassword') }}</label>
        <el-input
          v-model="regenForm.password"
          type="password"
          show-password
          :placeholder="$t('currentPasswordPlaceholder')"
          autocomplete="current-password"
        />
        <label class="sec-label">{{ $t('twoFaCodeOrRecoveryLabel') }}</label>
        <el-input
          v-model="regenForm.code"
          :placeholder="$t('twoFaCodeOrRecoveryPlaceholder')"
          autocomplete="one-time-code"
          @keyup.enter="submitRegen"
        />
        <div class="sec-footer">
          <el-button @click="regenDialogShow = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :loading="regenLoading" @click="submitRegen">{{ $t('confirm') }}</el-button>
        </div>
      </div>
      <div v-else class="sec-form">
        <p class="sec-desc">{{ $t('twoFaRecoveryDesc') }}</p>
        <div class="recovery-grid">
          <code v-for="rc in generatedRecoveryCodes" :key="rc" class="recovery-item">{{ rc }}</code>
        </div>
        <div class="recovery-tools">
          <el-button size="small" @click="copyRecoveryCodes">{{ $t('copy') }}</el-button>
          <el-button size="small" @click="downloadRecoveryCodes">{{ $t('downloadTxt') }}</el-button>
        </div>
        <el-checkbox v-model="recoverySavedChecked" class="recovery-check">
          {{ $t('twoFaSavedConfirm') }}
        </el-checkbox>
        <div class="sec-footer">
          <el-button type="primary" :disabled="!recoverySavedChecked" @click="finishRegenDialog">
            {{ $t('done') }}
          </el-button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
import { useUserStore } from '@/store/user.js';
import { useSettingStore } from '@/store/setting.js';
import {
  resetPassword,
  twoFaSetup,
  twoFaEnable,
  twoFaDisable,
  twoFaRegenerateRecovery,
  getSessions,
  revokeSession,
  revokeOtherSessions,
  getMyAudit,
  getLoginAlerts,
  dismissLoginAlerts
} from '@/request/my.js';
import { parseUserAgent } from '@/utils/ua-parser.js';
import { tzDayjs } from '@/utils/day.js';

const emit = defineEmits(['password-changed', 'twofa-changed']);

const { t } = useI18n();
const userStore = useUserStore();
const settingStore = useSettingStore();

const totpEnabled = computed(() => Number(userStore.user.totpEnabled || 0) === 1);
const recoveryCodesCount = computed(() => Number(userStore.user.recoveryCodesCount || 0));

// Change password state
const pwdDialogShow = ref(false);
const pwdLoading = ref(false);
const pwdForm = reactive({
  currentPassword: '',
  password: '',
  confirmPassword: ''
});

function openChangePwd() {
  pwdDialogShow.value = true;
}

function resetPwdForm() {
  pwdForm.currentPassword = '';
  pwdForm.password = '';
  pwdForm.confirmPassword = '';
}

async function submitChangePwd() {
  if (!pwdForm.currentPassword) {
    ElMessage({ message: t('currentPwdRequiredMsg'), type: 'error', plain: true });
    return;
  }
  if (!pwdForm.password) {
    ElMessage({ message: t('emptyNewPwdMsg'), type: 'error', plain: true });
    return;
  }
  if (pwdForm.password.length < 6) {
    ElMessage({ message: t('pwdLengthMsg'), type: 'error', plain: true });
    return;
  }
  if (pwdForm.password !== pwdForm.confirmPassword) {
    ElMessage({ message: t('confirmPwdFailMsg'), type: 'error', plain: true });
    return;
  }
  pwdLoading.value = true;
  try {
    await resetPassword(pwdForm.password, pwdForm.currentPassword);
    ElMessage({ message: t('changePwdSuccessMsg'), type: 'success', plain: true });
    pwdDialogShow.value = false;
    loadSessions();
    emit('password-changed');
  } finally {
    pwdLoading.value = false;
  }
}

// 2FA Setup state
const setupLoading = ref(false);
const setupDialogShow = ref(false);
const setupStep = ref(1);
const setupData = reactive({ secret: '', otpauthUrl: '' });
const enableForm = reactive({ password: '', code: '' });
const enableLoading = ref(false);
const generatedRecoveryCodes = ref([]);
const recoverySavedChecked = ref(false);

const formattedSecret = computed(() => {
  return String(setupData.secret || '').replace(/(.{4})/g, '$1 ').trim();
});

async function startSetup() {
  setupLoading.value = true;
  try {
    const data = await twoFaSetup();
    setupData.secret = data.secret;
    setupData.otpauthUrl = data.otpauthUrl;
    setupStep.value = 1;
    setupDialogShow.value = true;
  } finally {
    setupLoading.value = false;
  }
}

function resetSetupDialog() {
  setupStep.value = 1;
  setupData.secret = '';
  setupData.otpauthUrl = '';
  enableForm.password = '';
  enableForm.code = '';
  generatedRecoveryCodes.value = [];
  recoverySavedChecked.value = false;
}

async function submitEnable() {
  if (!enableForm.password) {
    ElMessage({ message: t('currentPwdRequiredMsg'), type: 'error', plain: true });
    return;
  }
  if (!enableForm.code || enableForm.code.trim().length < 6) {
    ElMessage({ message: t('twoFaCodeRequiredMsg'), type: 'error', plain: true });
    return;
  }
  enableLoading.value = true;
  try {
    const res = await twoFaEnable(enableForm.code.trim(), enableForm.password);
    generatedRecoveryCodes.value = res.recoveryCodes || [];
    recoverySavedChecked.value = false;
    userStore.user.totpEnabled = 1;
    userStore.user.recoveryCodesCount = generatedRecoveryCodes.value.length;
    setupStep.value = 3;
    emit('twofa-changed');
  } finally {
    enableLoading.value = false;
  }
}

function finishRecoveryDialog() {
  setupDialogShow.value = false;
  ElMessage({ message: t('twoFaEnabledMsg'), type: 'success', plain: true });
}

// Disable 2FA state
const disableDialogShow = ref(false);
const disableLoading = ref(false);
const disableForm = reactive({ password: '', code: '' });

function openDisableDialog() {
  disableDialogShow.value = true;
}

function resetDisableForm() {
  disableForm.password = '';
  disableForm.code = '';
}

async function submitDisable() {
  if (!disableForm.password) {
    ElMessage({ message: t('currentPwdRequiredMsg'), type: 'error', plain: true });
    return;
  }
  if (!disableForm.code.trim()) {
    ElMessage({ message: t('twoFaCodeRequiredMsg'), type: 'error', plain: true });
    return;
  }
  disableLoading.value = true;
  try {
    await twoFaDisable(disableForm.password, disableForm.code.trim());
    userStore.user.totpEnabled = 0;
    userStore.user.recoveryCodesCount = 0;
    disableDialogShow.value = false;
    ElMessage({ message: t('twoFaDisabledMsg'), type: 'success', plain: true });
    emit('twofa-changed');
  } finally {
    disableLoading.value = false;
  }
}

// Regenerate Recovery Codes state
const regenDialogShow = ref(false);
const regenStep = ref(1);
const regenLoading = ref(false);
const regenForm = reactive({ password: '', code: '' });

function openRegenDialog() {
  regenStep.value = 1;
  regenDialogShow.value = true;
}

function resetRegenDialog() {
  regenStep.value = 1;
  regenForm.password = '';
  regenForm.code = '';
  generatedRecoveryCodes.value = [];
  recoverySavedChecked.value = false;
}

async function submitRegen() {
  if (!regenForm.password) {
    ElMessage({ message: t('currentPwdRequiredMsg'), type: 'error', plain: true });
    return;
  }
  if (!regenForm.code.trim()) {
    ElMessage({ message: t('twoFaCodeRequiredMsg'), type: 'error', plain: true });
    return;
  }
  regenLoading.value = true;
  try {
    const res = await twoFaRegenerateRecovery(regenForm.password, regenForm.code.trim());
    generatedRecoveryCodes.value = res.recoveryCodes || [];
    recoverySavedChecked.value = false;
    userStore.user.recoveryCodesCount = generatedRecoveryCodes.value.length;
    regenStep.value = 2;
    emit('twofa-changed');
  } finally {
    regenLoading.value = false;
  }
}

function finishRegenDialog() {
  regenDialogShow.value = false;
  ElMessage({ message: t('twoFaRegenSuccessMsg'), type: 'success', plain: true });
}

async function copyText(text) {
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch {
      ok = false;
    }
  }
  ElMessage({
    message: ok ? t('copySuccessMsg') : t('copyFailMsg'),
    type: ok ? 'success' : 'error',
    plain: true
  });
}

function copyRecoveryCodes() {
  copyText(generatedRecoveryCodes.value.join('\n'));
}

function downloadRecoveryCodes() {
  const site = settingStore.settings?.title || 'Cloud Mail';
  const email = userStore.user?.email || '';
  const content = `${site} — Recovery Codes (${email})\n\n${generatedRecoveryCodes.value.join('\n')}\n`;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `recovery-codes-${email.replace(/[^a-z0-9._-]/gi, '_') || 'account'}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Active Sessions
const sessions = ref([]);
const sessionsLoading = ref(false);
const revokingId = ref('');
const revokeOthersLoading = ref(false);

const otherSessionsCount = computed(() =>
  sessions.value.filter(s => !s.current).length
);

async function loadSessions() {
  sessionsLoading.value = true;
  try {
    const list = await getSessions();
    sessions.value = Array.isArray(list) ? list : [];
  } catch (e) {
    console.error(e);
  } finally {
    sessionsLoading.value = false;
  }
}

function sessionIcon(s) {
  const parsed = parseUserAgent(s.ua);
  return parsed.isMobile ? 'mdi:cellphone' : 'mdi:laptop';
}

function formatSessionDevice(s) {
  if (s.legacy || (!s.ua && !s.browser && !s.os)) {
    return t('unknownDevice');
  }
  const parsed = parseUserAgent(s.ua);
  const browser = parsed.browser || s.browser || '';
  const os = parsed.os || s.os || '';
  const parts = [browser, os].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : t('unknownDevice');
}

function formatSessionTime(iso) {
  if (!iso) return '';
  return tzDayjs(iso).format('YYYY-MM-DD HH:mm');
}

async function handleRevokeOne(s) {
  revokingId.value = s.id;
  try {
    await revokeSession(s.id);
    sessions.value = sessions.value.filter(item => item.id !== s.id);
    ElMessage({ message: t('sessionRevokedMsg'), type: 'success', plain: true });
  } finally {
    revokingId.value = '';
  }
}

async function handleRevokeOthers() {
  revokeOthersLoading.value = true;
  try {
    await revokeOtherSessions();
    sessions.value = sessions.value.filter(item => item.current);
    ElMessage({ message: t('otherSessionsRevokedMsg'), type: 'success', plain: true });
  } finally {
    revokeOthersLoading.value = false;
  }
}

onMounted(() => {
  loadSessions();
  loadLoginAlerts();
  loadMyAudit();
});

// Unusual login alerts
const loginAlerts = ref([]);

async function loadLoginAlerts() {
  try {
    const list = await getLoginAlerts();
    loginAlerts.value = Array.isArray(list) ? list : [];
  } catch (e) {
    console.error(e);
  }
}

async function handleDismissAlert(id) {
  await dismissLoginAlerts(id);
  loginAlerts.value = loginAlerts.value.filter(a => a.id !== id);
  ElMessage({ message: t('loginAlertDismissedMsg'), type: 'success', plain: true });
}

// Personal Security Activity
const myAuditList = ref([]);
const myAuditLoading = ref(false);

async function loadMyAudit() {
  myAuditLoading.value = true;
  try {
    const res = await getMyAudit({ num: 1, size: 15 });
    myAuditList.value = Array.isArray(res?.list) ? res.list : [];
  } catch (e) {
    console.error(e);
  } finally {
    myAuditLoading.value = false;
  }
}

function formatUaBrief(ua) {
  const parsed = parseUserAgent(ua);
  return [parsed.browser, parsed.os].filter(Boolean).join(' · ');
}

function formatAuditAction(action) {
  const key = 'auditAction_' + action;
  const translated = t(key);
  return translated === key ? action : translated;
}

defineExpose({ loadSessions, loadLoginAlerts, loadMyAudit });
</script>

<style scoped lang="scss">
.twofa-value {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.twofa-status-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.twofa-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.twofa-steps-bar {
  display: flex;
  gap: 6px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

.step-pill {
  font-size: 12px;
  padding: 3px 8px;
  border-radius: 4px;
  border: 1px solid var(--el-border-color);
  color: var(--el-text-color-secondary);

  &.is-active {
    border-color: var(--laca-accent);
    color: var(--el-text-color-primary);
    font-weight: 600;
  }

  &.is-done {
    color: var(--el-color-success);
    border-color: var(--el-color-success-light-5);
  }
}

.sec-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sec-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.sec-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
}

.sec-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.sec-submit-btn {
  width: 100%;
  margin-top: 6px;
}

.secret-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-fill-color-light);
}

.secret-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.04em;
  word-break: break-all;
  color: var(--el-text-color-primary);
}

.otpauth-link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  color: var(--el-text-color-primary);
  text-decoration: none;
  font-size: 13px;
  font-weight: 500;
  background: var(--el-bg-color);

  &:hover {
    background: var(--el-fill-color-light);
  }
}

.recovery-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-fill-color-light);
}

.recovery-item {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  font-weight: 600;
  text-align: center;
  padding: 4px 6px;
  border-radius: 4px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-primary);
}

.recovery-tools {
  display: flex;
  gap: 8px;
}

.recovery-check {
  white-space: normal;
  height: auto;
  :deep(.el-checkbox__label) {
    white-space: normal;
    line-height: 1.4;
  }
}

.sec-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

.sec-subsection {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.sec-sub-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.sec-sub-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.sec-muted {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.session-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-blank);
}

.session-icon {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
  display: flex;
  align-items: center;
}

.session-info {
  flex: 1;
  min-width: 0;
}

.session-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.session-device {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.session-meta {
  margin-top: 3px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  word-break: break-word;
}

.session-actions {
  flex-shrink: 0;
}

.login-alerts-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.login-alert-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border: 1px solid var(--el-color-warning-light-5);
  border-radius: 6px;
  background: var(--el-color-warning-light-9);
}

.login-alert-body {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.login-alert-icon {
  flex-shrink: 0;
  color: var(--el-color-warning);
  margin-top: 2px;
}

.login-alert-text {
  min-width: 0;
}

.login-alert-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.login-alert-meta {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 2px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.activity-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.activity-item {
  padding: 8px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-blank);
}

.activity-main {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.activity-action {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.activity-time {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.activity-meta {
  margin-top: 2px;
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
