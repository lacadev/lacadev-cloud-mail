<template>
  <div id="login-box" :class="['ls-phase-' + phase, {'has-custom-bg': !!background}]" v-loading="oauthLoading" :element-loading-text="$t('signingIn')">
    <LoginScene v-if="!settingStore.settings.background" @phase="(p) => phase = p" />
    <div v-else class="custom-bg" :style="background"></div>
    <div class="form-wrapper">
      <div class="container">
        <span class="form-title">{{ settingStore.settings.title }}</span>
        <span class="form-desc" :class="{'typed-done': typedDone}" :aria-label="descText">{{ typedDesc }}</span>
        <div v-show="show === 'login'">
          <label class="lf-label">{{ $t('emailAccount') }}</label>
          <el-input :class="!hideLoginDomain ? 'email-input' : ''" v-model="form.email"
                    type="text" :placeholder="$t('emailAccount')" autocomplete="off">
            <template #append v-if="!hideLoginDomain">
              <div @click.stop="openSelect">
                <el-select
                    v-if="show === 'login'"
                    ref="mySelect"
                    v-model="suffix"
                    :placeholder="$t('select')"
                    class="select"
                >
                  <el-option
                      v-for="item in domainList"
                      :key="item"
                      :label="item"
                      :value="item"
                  />
                </el-select>
                <div style="color: var(--lf-input-text)">
                  <span>{{ suffix }}</span>
                  <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
                </div>
              </div>
            </template>
          </el-input>
          <label class="lf-label">{{ $t('password') }}</label>
          <el-input v-model="form.password" :placeholder="$t('password')" type="password" show-password autocomplete="off" @keyup.enter="submit">
          </el-input>
          <el-button class="btn" type="primary" @click="submit" :loading="loginLoading"
          >{{ $t('loginBtn') }}
          </el-button>
          <el-button class="btn" v-if="settingStore.settings.linuxdoSwitch"  style="margin-top: 10px"  @click="linuxDoLogin">
            <el-avatar src="/image/linuxdo.webp" :size="18" style="margin-right: 10px" />LinuxDo
          </el-button>
        </div>
        <div v-show="show === '2fa'" class="twofa-step">
          <label class="lf-label">
            {{ useRecoveryMode ? $t('twoFaRecoveryCodeLabel') : $t('twoFaCodeLabel') }}
          </label>
          <el-input
            v-if="!useRecoveryMode"
            ref="twoFaInputRef"
            v-model="twoFaCode"
            type="text"
            maxlength="6"
            inputmode="numeric"
            autocomplete="one-time-code"
            :placeholder="$t('twoFaCodePlaceholder')"
            @keyup.enter="submit2fa"
          />
          <el-input
            v-else
            ref="twoFaInputRef"
            v-model="twoFaCode"
            type="text"
            maxlength="16"
            autocomplete="off"
            :placeholder="$t('twoFaRecoveryPlaceholder')"
            @keyup.enter="submit2fa"
          />
          <el-button class="btn" type="primary" @click="submit2fa" :loading="twoFaLoading">
            {{ $t('verifyBtn') }}
          </el-button>
          <div class="switch" @click="toggleRecoveryMode">
            <span>{{ useRecoveryMode ? $t('twoFaUseAuthApp') : $t('twoFaUseRecoveryCode') }}</span>
          </div>
          <div class="switch" @click="cancel2fa">
            <span>{{ $t('backToLogin') }}</span>
          </div>
        </div>
        <div v-show="show === 'register'">
          <label class="lf-label">{{ $t('emailAccount') }}</label>
          <el-input :class="!hideLoginDomain ? 'email-input' : ''" v-model="registerForm.email" type="text" :placeholder="$t('emailAccount')"
                    autocomplete="off">
            <template #append v-if="!hideLoginDomain">
              <div @click.stop="openSelect">
                <el-select
                    v-if="show === 'register'"
                    ref="mySelect"
                    v-model="suffix"
                    :placeholder="$t('select')"
                    class="select"
                >
                  <el-option
                      v-for="item in domainList"
                      :key="item"
                      :label="item"
                      :value="item"
                  />
                </el-select>
                <div>
                  <span>{{ suffix }}</span>
                  <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
                </div>
              </div>
            </template>
          </el-input>
          <label class="lf-label">{{ $t('password') }}</label>
          <el-input v-model="registerForm.password" :placeholder="$t('password')" type="password" show-password autocomplete="off"/>
          <label class="lf-label">{{ $t('confirmPwd') }}</label>
          <el-input v-model="registerForm.confirmPassword" :placeholder="$t('confirmPwd')" type="password" show-password
                    autocomplete="off"/>
          <el-input v-if="settingStore.settings.regKey === 0" v-model="registerForm.code" :placeholder="$t('regKey')"
                    type="text" autocomplete="off"/>
          <el-input v-if="settingStore.settings.regKey === 2" v-model="registerForm.code"
                    :placeholder="$t('regKeyOptional')" type="text" autocomplete="off"/>
          <div v-show="verifyShow"
               class="register-turnstile"
               :data-sitekey="settingStore.settings.siteKey"
               data-callback="onTurnstileSuccess"
               data-error-callback="onTurnstileError"
               data-after-interactive-callback="loadAfter"
               data-before-interactive-callback="loadBefore"
          >
            <span style="font-size: 12px;color: var(--el-color-danger)" v-if="botJsError">{{ $t('verifyModuleFailed') }}</span>
          </div>
          <el-button class="btn" style="margin: 0" type="primary" @click="submitRegister" :loading="registerLoading"
          >{{ $t('regBtn') }}
          </el-button>
          <el-button v-if="settingStore.settings.linuxdoSwitch" class="btn" style="margin-top: 10px"  @click="linuxDoLogin">
            <el-avatar src="/image/linuxdo.webp" :size="18" style="margin-right: 10px" />LinuxDo
          </el-button>
        </div>
        <template v-if="settingStore.settings.register === 0 && show !== '2fa'">
          <div class="switch" @click="show = 'register'" v-if="show === 'login'">{{ $t('noAccount') }}
            <span>{{ $t('regSwitch') }}</span></div>
          <div class="switch" @click="show = 'login'" v-else>{{ $t('hasAccount') }} <span>{{ $t('loginSwitch') }}</span>
          </div>
        </template>
      </div>
    </div>
    <el-dialog class="bind-dialog" v-model="showBindForm" :title="$t('bindEmailTitle')" >
      <div class="bind-container">
        <el-input :class="!hideLoginDomain ? 'email-input' : ''" v-model="bindForm.email" type="text" :placeholder="$t('emailAccount')" autocomplete="off">
          <template #append v-if="!hideLoginDomain">
            <div @click.stop="openSelect">
              <el-select
                  ref="mySelect"
                  v-model="suffix"
                  :placeholder="$t('select')"
                  class="select"
              >
                <el-option
                    v-for="item in domainList"
                    :key="item"
                    :label="item"
                    :value="item"
                />
              </el-select>
              <div>
                <span>{{ suffix }}</span>
                <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-input v-if="settingStore.settings.regKey === 0" v-model="bindForm.code" :placeholder="$t('regKey')"
                  type="text" autocomplete="off"/>
        <el-input v-if="settingStore.settings.regKey === 2" v-model="bindForm.code"
                  :placeholder="$t('regKeyOptional')" type="text" autocomplete="off"/>
        <el-button class="btn" type="primary" @click="bind" :loading="bindLoading"
        >绑定
        </el-button>
      </div>
    </el-dialog>
    <a v-show="settingStore.settings.projectLink" class="github" href="https://github.com/maillab/cloud-mail">
      <Icon icon="mingcute:github-line" style="color: var(--el-text-color-primary)" width="20" height="20" />
    </a>
  </div>
</template>

<script setup>
import router from "@/router";
import {computed, nextTick, reactive, ref, watch, onUnmounted} from "vue";
import LoginScene from "@/components/login-scene/index.vue";
import {login, login2fa, register} from "@/request/login.js";
import {websiteConfig} from "@/request/setting.js";
import {isEmail} from "@/utils/verify-utils.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {useUserStore} from "@/store/user.js";
import {useUiStore} from "@/store/ui.js";
import {Icon} from "@iconify/vue";
import {cvtR2Url} from "@/utils/convert.js";
import {loginUserInfo} from "@/request/my.js";
import {permsToRouter} from "@/perm/perm.js";
import {useI18n} from "vue-i18n";
import {oauthBindUser, oauthLinuxDoLogin} from "@/request/ouath.js";

const {t} = useI18n();
const accountStore = useAccountStore();
const userStore = useUserStore();
const uiStore = useUiStore();
const settingStore = useSettingStore();
const loginLoading = ref(false)
const bindLoading = ref(false)
const oauthLoading = ref(false);
const showBindForm = ref(false);
const show = ref('login')
const twoFaTicket = ref('')
const twoFaCode = ref('')
const twoFaLoading = ref(false)
const useRecoveryMode = ref(false)
const twoFaInputRef = ref(null)

// Buổi trong ngày (dawn / day / dusk / night) — do LoginScene báo lên, đổi tông thẻ đăng nhập
const phase = ref('day')

// Dòng chào gõ từng chữ như trang đăng nhập lacadev
const descText = computed(() => {
  if (show.value === '2fa') return t('twoFaLoginTitle')
  return show.value === 'login' ? t('loginTitle') : t('regTitle')
})
const typedDesc = ref('')
const typedDone = ref(false)
let typeTimer = null

function typeDesc(text) {
  clearTimeout(typeTimer)
  typedDesc.value = ''
  typedDone.value = false
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduceMotion) {
    typedDesc.value = text
    typedDone.value = true
    return
  }
  let i = 0
  const step = () => {
    if (i < text.length) {
      typedDesc.value += text.charAt(i++)
      typeTimer = setTimeout(step, Math.random() * 60 + 30)
    } else {
      typedDone.value = true
    }
  }
  typeTimer = setTimeout(step, 400)
}

watch(descText, (text) => typeDesc(text), {immediate: true})
onUnmounted(() => clearTimeout(typeTimer))

const bindForm = reactive({
  email: '',
  oauthUserId: '',
  code: ''
})

const form = reactive({
  email: '',
  password: '',

});
const mySelect = ref()
const suffix = ref('')
const registerForm = reactive({
  email: '',
  password: '',
  confirmPassword: '',
  code: null
})
const domainList = settingStore.domainList;
const registerLoading = ref(false)
suffix.value = domainList[0]
const verifyShow = ref(false)
let verifyToken = ''
let turnstileId = null
let botJsError = ref(false)
let verifyErrorCount = 0

window.onTurnstileSuccess = (token) => {
  verifyToken = token;
};

window.onTurnstileError = (e) => {
  if (verifyErrorCount >= 4) {
    return
  }
  verifyErrorCount++
  console.warn('人机验加载失败', e)
  setTimeout(() => {
    nextTick(() => {
      if (!turnstileId) {
        turnstileId = window.turnstile.render('.register-turnstile')
      } else {
        window.turnstile.reset(turnstileId);
      }
    })
  }, 1500)
};

window.loadAfter = (e) => {
  console.log('loadAfter')
}

window.loadBefore = (e) => {
  console.log('loadBefore')
}

const loginOpacity = computed(() => {
  const opacity = settingStore.settings.loginOpacity
  return uiStore.dark ? `rgba(0, 0, 0, ${opacity})` : `rgba(255, 255, 255, ${opacity})`
})

const loginDarkenFactor = computed(() => {
  const factor = Number(settingStore.settings.loginDarkenFactor ?? 0)
  if (Number.isNaN(factor)) return 0
  return Math.min(1, Math.max(0, factor))
})

const hideLoginDomain = computed(() => settingStore.settings.loginDomain === 1)

const background = computed(() => {
  const bg = settingStore.settings.background
  if (!bg) return ''
  const bgUrl = cvtR2Url(bg)
  return {
    'background-image': `
      linear-gradient(rgba(0, 0, 0, ${loginDarkenFactor.value}), rgba(0, 0, 0, ${loginDarkenFactor.value})),
      url(${bgUrl})
    `,
    'background-repeat': 'no-repeat, no-repeat',
    'background-size': 'cover, cover',
    'background-position': 'center, center'
  }
})

const openSelect = () => {
  mySelect.value.toggleMenu()
}

const getFullEmail = (email) => {
  return hideLoginDomain.value ? email : email + suffix.value
}

const getEmailName = (email) => {
  return email.split('@')[0]
}

function linuxDoLogin() {
  const clientId = settingStore.settings.linuxdoClientId
  const redirectUri = encodeURIComponent(settingStore.settings.linuxdoCallbackUrl)
  window.location.href =
      `https://connect.linux.do/oauth2/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=openid+profile+email`
}

linuxDoGetUser();

async function linuxDoGetUser() {

  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')

  if (code) {

    oauthLoading.value = true
    oauthLinuxDoLogin(code).then(data => {

      bindForm.oauthUserId = data.userInfo.oauthUserId;

      if (data.require2fa && data.ticket) {
        oauthLoading.value = false;
        enter2faStep(data.ticket);
        return;
      }

      if (!data.token) {
        showBindForm.value = true
        oauthLoading.value = false
        ElMessage({
          message: t('bindEmailMsg'),
          type: 'warning',
          duration: 4000,
          plain: true,
        })
        return;
      }

      saveToken(data.token);
    }).catch(() => {
      oauthLoading.value = false
    })
  }

  const cleanUrl = window.location.origin + window.location.pathname
  window.history.replaceState({}, '', cleanUrl)
}

function bind() {

  if (!bindForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }


  if (getEmailName(bindForm.email).length < settingStore.settings.minEmailPrefix) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  let email = getFullEmail(bindForm.email);


  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (settingStore.settings.regKey === 0) {

    if (!bindForm.code) {

      ElMessage({
        message: t('emptyRegKeyMsg'),
        type: 'error',
        plain: true,
      })
      return
    }

  }

  const form = {email, oauthUserId: bindForm.oauthUserId, code: bindForm.code}

  bindLoading.value = true
  oauthBindUser(form).then(data => {
    saveToken(data.token)
  }).catch(() => {
    bindLoading.value = false
  })
}

const submit = () => {

  if (!form.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  let email = getFullEmail(form.email);

  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  loginLoading.value = true
  login(email, form.password).then(async data => {
    if (data?.require2fa && data?.ticket) {
      enter2faStep(data.ticket)
      return
    }
    await saveToken(data.token)
  }).finally(() => {
    loginLoading.value = false
  })
}

function enter2faStep(ticket) {
  twoFaTicket.value = ticket
  twoFaCode.value = ''
  useRecoveryMode.value = false
  show.value = '2fa'
  nextTick(() => {
    twoFaInputRef.value?.focus?.()
  })
}

function toggleRecoveryMode() {
  useRecoveryMode.value = !useRecoveryMode.value
  twoFaCode.value = ''
  nextTick(() => {
    twoFaInputRef.value?.focus?.()
  })
}

function cancel2fa() {
  twoFaTicket.value = ''
  twoFaCode.value = ''
  useRecoveryMode.value = false
  show.value = 'login'
}

function submit2fa() {
  const code = String(twoFaCode.value || '').trim()
  if (!code) {
    ElMessage({
      message: t('twoFaCodeRequiredMsg'),
      type: 'error',
      plain: true,
    })
    return
  }
  twoFaLoading.value = true
  login2fa(twoFaTicket.value, code).then(async data => {
    await saveToken(data.token)
  }).finally(() => {
    twoFaLoading.value = false
  })
}

async function saveToken(token) {
  localStorage.setItem('token', token)
  refreshWebsiteConfig()
  const user = await loginUserInfo();
  accountStore.currentAccountId = user.account.accountId;
  accountStore.currentAccount = user.account;
  userStore.user = user;
  const routers = permsToRouter(user.permKeys);
  routers.forEach(routerData => {
    router.addRoute('layout', routerData);
  });
  await router.replace({name: 'layout'})
  uiStore.showNotice()
  oauthLoading.value = false;
  bindLoading.value = false;
}

function refreshWebsiteConfig() {
  websiteConfig().then(setting => {
    settingStore.settings = setting
    settingStore.domainList = setting.domainList
    if (!suffix.value && setting.domainList.length > 0) {
      suffix.value = setting.domainList[0]
    }
    document.title = setting.title
  }).catch(e => {
    console.error(e)
  })
}


function submitRegister() {

  if (!registerForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  console.log(registerForm.email)

  if (getEmailName(registerForm.email).length < settingStore.settings.minEmailPrefix) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  const email = getFullEmail(registerForm.email);

  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!registerForm.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (registerForm.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (registerForm.password !== registerForm.confirmPassword) {

    ElMessage({
      message: t('confirmPwdFailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (settingStore.settings.regKey === 0) {

    if (!registerForm.code) {

      ElMessage({
        message: t('emptyRegKeyMsg'),
        type: 'error',
        plain: true,
      })
      return
    }

  }

  if (!verifyToken && (settingStore.settings.registerVerify === 0 || (settingStore.settings.registerVerify === 2 && settingStore.settings.regVerifyOpen))) {
    if (!verifyShow.value) {
      verifyShow.value = true
      nextTick(() => {
        if (!turnstileId) {
          try {
            turnstileId = window.turnstile.render('.register-turnstile')
          } catch (e) {
            botJsError.value = true
            console.log('人机验证js加载失败')
          }
        } else {
          window.turnstile.reset('.register-turnstile')
        }
      })
    } else if (!botJsError.value) {
      ElMessage({
        message: t('botVerifyMsg'),
        type: "error",
        plain: true
      })
    }
    return;
  }

  registerLoading.value = true

  const form = {
    email,
    password: registerForm.password,
    token: verifyToken,
    code: registerForm.code
  }

  register(form).then(({regVerifyOpen}) => {
    show.value = 'login'
    registerForm.email = ''
    registerForm.password = ''
    registerForm.confirmPassword = ''
    registerForm.code = ''
    registerLoading.value = false
    verifyToken = ''
    settingStore.settings.regVerifyOpen = regVerifyOpen
    verifyShow.value = false
    ElMessage({
      message: t('regSuccessMsg'),
      type: 'success',
      plain: true,
    })
  }).catch(res => {

    registerLoading.value = false

    if (res.code === 400) {
      verifyToken = ''
      settingStore.settings.regVerifyOpen = true
      if (turnstileId) {
        window.turnstile.reset(turnstileId)
      } else {
        nextTick(() => {
          turnstileId = window.turnstile.render('.register-turnstile')
        })
      }
      verifyShow.value = true

    }
  });
}

</script>


<style>
.el-select-dropdown__item {
  padding: 0 15px;
}

.no-autofill-pwd {
  .el-input__inner {
    -webkit-text-security: disc !important;
  }
}
</style>

<style lang="scss" scoped>

/* =============================================================================
   Thẻ đăng nhập theo trang đăng nhập lacadev: kính sáng ban ngày / bình minh,
   kính tối lúc hoàng hôn / đêm. Màu nhấn lấy từ cảnh: xanh rừng (ngày), vàng lửa trại (đêm).
   Đổi màu chỉ ở các biến --lf-* và --ls-* trong #login-box.
   ============================================================================= */
.form-wrapper {
  position: relative;
  z-index: 10;
  min-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 16px;
}

.container {
  width: 400px;
  max-width: 100%;
  padding: 36px 32px 28px;
  display: flex;
  flex-direction: column;
  background: var(--lf-card-bg);
  border: 1px solid var(--lf-card-border);
  -webkit-backdrop-filter: blur(14px) saturate(140%);
  backdrop-filter: blur(14px) saturate(140%);
  border-radius: 16px;
  box-shadow: var(--ls-card-shadow);
  color: var(--lf-text);
  transition: background-color 0.6s ease, border-color 0.6s ease;

  @media (max-width: 480px) {
    padding: 28px 20px 22px;
  }

  .form-title {
    text-align: center;
    font-weight: 700;
    font-size: 24px !important;
    letter-spacing: -0.01em;
    color: var(--lf-text);
  }

  .form-desc {
    min-height: 48px;
    margin: 6px 0 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-size: 16px;
    line-height: 1.5;
    font-weight: 500;
    color: var(--lf-muted);

    &::after {
      content: "|";
      margin-left: 5px;
      color: var(--lf-accent);
      animation: lfBlink 0.8s infinite;
    }

    &.typed-done::after {
      display: none;
    }
  }

  .lf-label {
    display: block;
    margin-bottom: 6px;
    font-size: 14px;
    font-weight: 600;
    color: var(--lf-text);
  }

  .btn {
    height: 48px;
    width: 100%;
    border-radius: 10px;
    font-size: 16px;
    font-weight: 700;
  }

  .btn.el-button--primary {
    --el-button-bg-color: var(--lf-accent);
    --el-button-border-color: var(--lf-accent);
    --el-button-text-color: var(--lf-accent-fg);
    --el-button-hover-bg-color: var(--lf-accent-hover);
    --el-button-hover-border-color: var(--lf-accent-hover);
    --el-button-hover-text-color: var(--lf-accent-fg);
    --el-button-active-bg-color: var(--lf-accent-hover);
    --el-button-active-border-color: var(--lf-accent-hover);
    --el-button-active-text-color: var(--lf-accent-fg);
    margin-top: 4px;
  }

  .switch {
    margin-top: 20px;
    text-align: center;
    font-size: 13px;
    font-weight: 500;
    color: var(--lf-muted);

    span {
      margin-left: 4px;
      color: var(--lf-text);
      font-weight: 700;
      cursor: pointer;

      &:hover {
        color: var(--lf-accent);
        text-decoration: underline;
      }
    }
  }

  .el-input {
    --el-input-text-color: var(--lf-input-text);
    --el-input-bg-color: var(--lf-input-bg);
    --el-input-border-color: var(--lf-input-border);
    --el-input-hover-border-color: var(--lf-input-border-hover);
    --el-input-focus-border-color: var(--lf-accent);
    --el-input-placeholder-color: var(--lf-placeholder);
    --el-input-icon-color: var(--lf-placeholder);
    height: 48px;
    width: 100%;
    margin-bottom: 18px;
    font-size: 16px;

    :deep(.el-input__inner) {
      height: 46px;
      color: var(--lf-input-text);
    }

    :deep(.el-input__inner::placeholder) {
      color: var(--lf-placeholder);
    }
  }

  :deep(.el-input__wrapper) {
    padding: 0 16px;
    border-radius: 10px;
    background: var(--lf-input-bg);
    box-shadow: 0 0 0 1px var(--lf-input-border) inset;
    transition: box-shadow 0.2s ease;

    &:hover {
      box-shadow: 0 0 0 1px var(--lf-input-border-hover) inset;
    }

    &.is-focus {
      box-shadow: 0 0 0 1px var(--lf-accent) inset, 0 0 0 3px var(--lf-ring);
    }
  }

  .email-input :deep(.el-input__wrapper) {
    border-radius: 10px 0 0 10px;
  }

  :deep(.el-input-group__append) {
    padding: 0 6px 0 10px !important;
    color: var(--lf-input-text) !important;
    background: var(--lf-input-bg);
    box-shadow: 0 1px 0 0 var(--lf-input-border) inset, 0 -1px 0 0 var(--lf-input-border) inset, -1px 0 0 0 var(--lf-input-border) inset;
    border-radius: 0 10px 10px 0;
  }
}

/* Admin đặt ảnh nền riêng: giữ ảnh, thẻ theo độ mờ trong Cài đặt hệ thống */
.has-custom-bg .container {
  background: v-bind(loginOpacity);
}

.custom-bg {
  position: fixed;
  inset: 0;
  z-index: 0;
}

@keyframes lfBlink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .container .form-desc::after {
    animation: none;
  }
}

:deep(.el-select-dropdown__item) {
  padding: 0 10px;
}

:deep(.bind-dialog) {
  width: 400px !important;
  @media (max-width: 440px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

.bind-container {
  display: grid;
  grid-template-columns: 1fr;
  gap: 15px;
}

.setting-icon {
  position: relative;
  top: 6px;
}

.github {
  position: fixed;
  width: 35px;
  height: 35px;
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: 50%;
  background: var(--el-bg-color);
  bottom: 10px;
  right: 10px;
  z-index: 1000;
  border: 1px solid var(--el-border-color-light);
  box-shadow: var(--el-box-shadow-light);
  cursor: pointer;
}

:deep(.el-input-group__append) {
  padding: 0 !important;
  padding-left: 8px !important;
  padding-right: 4px !important;
  background: var(--el-bg-color);
  border-radius: 0 4px 4px 0;
}

:deep(.el-button+.el-button) {
  margin: 0;
}

.register-turnstile {
  margin-bottom: 18px;
}

.select {
  position: absolute;
  right: 30px;
  width: 100px;
  opacity: 0;
  pointer-events: none;
}

.custom-style {
  margin-bottom: 10px;
}

.custom-style .el-segmented {
  --el-border-radius-base: 6px;
  width: 180px;
}


#login-box {
  /* Cảnh thiên nhiên — màu theo buổi (ls-phase-*), tông ban ngày làm mặc định */
  --ls-sky-top: #4a9be0;
  --ls-sky-mid: #8cc8f0;
  --ls-sky-bottom: #e2f2fb;
  --ls-far: #b4cfe0;
  --ls-near: #3d6f4e;
  --ls-forest: #2a5239;
  --ls-mist: #eef7fc;
  --ls-cloud: #fff;
  --ls-cloud-alpha: 0.95;
  --ls-stars: 0;
  --ls-card-shadow: 0 24px 48px -16px rgba(15, 60, 110, 0.35);
  --ls-tent: #e8743b;
  --ls-tent-shade: #c2552a;
  --ls-tent-door: #6b2d14;
  --ls-log: #5b3a22;
  --ls-stone: #8a8f99;
  --ls-smoke: #c9d2dc;
  --ls-fire-glow: 0.2;

  /* Thẻ đăng nhập — kính sáng */
  --lf-card-bg: rgba(255, 255, 255, 0.88);
  --lf-card-border: rgba(255, 255, 255, 0.6);
  --lf-text: #1e293b;
  --lf-muted: #475569;
  --lf-input-bg: #fff;
  --lf-input-border: #e2e8f0;
  --lf-input-border-hover: #cbd5e1;
  --lf-input-text: #1e293b;
  --lf-placeholder: #64748b;
  --lf-accent: #2f6b4a;
  --lf-accent-hover: #255a3c;
  --lf-accent-fg: #fff;
  --lf-ring: rgba(47, 107, 74, 0.2);

  position: relative;
  font-family: var(--laca-font);
  height: 100%;
  margin: 0;
  padding: 0;
  overflow-x: hidden;
  overflow-y: auto;
  background: var(--ls-sky-bottom);

  &.ls-phase-dawn {
    --ls-sky-top: #6577c9;
    --ls-sky-mid: #f0a08c;
    --ls-sky-bottom: #fcdcbc;
    --ls-far: #c7a6b8;
    --ls-near: #3f4f63;
    --ls-forest: #2c3a4e;
    --ls-mist: #fbe2d0;
    --ls-cloud: #fde6d8;
    --ls-cloud-alpha: 0.9;
    --ls-stars: 0.3;
    --ls-tent: #b95e38;
    --ls-tent-shade: #8e4225;
    --ls-tent-door: #3f1a0c;
    --ls-smoke: #b9a9b4;
    --ls-fire-glow: 0.35;
  }

  &.ls-phase-dusk {
    --ls-sky-top: #3a4a86;
    --ls-sky-mid: #e07d62;
    --ls-sky-bottom: #f6c088;
    --ls-far: #a07e98;
    --ls-near: #2a3850;
    --ls-forest: #1d283c;
    --ls-mist: #f2c3a0;
    --ls-cloud: #f4c6b2;
    --ls-cloud-alpha: 0.85;
    --ls-stars: 0.35;
    --ls-tent: #a8502f;
    --ls-tent-shade: #7a3720;
    --ls-tent-door: #ffb45e;
    --ls-log: #46301d;
    --ls-stone: #5d6273;
    --ls-smoke: #9c8f9c;
    --ls-fire-glow: 0.45;
    --ls-card-shadow: 0 25px 60px -12px rgba(20, 15, 40, 0.5);
  }

  &.ls-phase-night {
    --ls-sky-top: #070d24;
    --ls-sky-mid: #15224a;
    --ls-sky-bottom: #2a4478;
    --ls-far: #33497a;
    --ls-near: #0c1630;
    --ls-forest: #070e22;
    --ls-mist: #3b5689;
    --ls-cloud: #5a6f9e;
    --ls-cloud-alpha: 0.45;
    --ls-stars: 1;
    --ls-tent: #7c3f29;
    --ls-tent-shade: #4f2617;
    --ls-tent-door: #ffb45e;
    --ls-log: #36241a;
    --ls-stone: #3d4558;
    --ls-smoke: #6f7f9e;
    --ls-fire-glow: 0.6;
    --ls-card-shadow: 0 25px 60px -12px rgba(0, 0, 0, 0.6);
  }

  /* Hoàng hôn / đêm: kính tối, nhấn vàng lửa trại */
  &.ls-phase-dusk,
  &.ls-phase-night {
    --lf-card-bg: rgba(12, 20, 44, 0.82);
    --lf-card-border: rgba(255, 255, 255, 0.08);
    --lf-text: #e2e8f0;
    --lf-muted: #a9b6cc;
    --lf-input-bg: rgba(255, 255, 255, 0.06);
    --lf-input-border: rgba(255, 255, 255, 0.14);
    --lf-input-border-hover: rgba(255, 255, 255, 0.24);
    --lf-input-text: #f1f5f9;
    --lf-placeholder: #a3b1c6;
    --lf-accent: #f59e0b;
    --lf-accent-hover: #fbbf24;
    --lf-accent-fg: #1c1917;
    --lf-ring: rgba(245, 158, 11, 0.25);
  }

  /* Ảnh nền riêng của admin: thẻ theo màu giao diện app */
  &.has-custom-bg {
    --lf-text: var(--el-text-color-primary);
    --lf-muted: var(--el-text-color-secondary);
    --lf-card-border: var(--el-border-color-light);
    --lf-input-bg: var(--el-bg-color);
    --lf-input-border: var(--el-border-color);
    --lf-input-border-hover: var(--el-border-color-hover);
    --lf-input-text: var(--el-text-color-primary);
    --lf-placeholder: var(--el-text-color-placeholder);
    --lf-accent: var(--el-color-primary);
    --lf-accent-hover: var(--el-color-primary-light-3);
    --lf-accent-fg: var(--el-bg-color);
    --lf-ring: var(--el-color-primary-light-8);
  }
}

</style>
