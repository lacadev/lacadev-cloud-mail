<template>
  <div class="send" v-show="show">
    <div class="write-box">
      <div class="title">
        <div class="title-left">
          <span class="title-text">
            <Icon icon="hugeicons:quill-write-01" width="28" height="28"/>
          </span>
          <span class="sender">{{ $t('sender') }}:</span>
          <template v-if="availableAccounts.length > 1">
            <el-select
                v-model="form.accountId"
                size="small"
                class="sender-select"
                @change="onSenderAccountChange"
            >
              <el-option
                  v-for="acc in availableAccounts"
                  :key="acc.accountId"
                  :label="acc.name ? `${acc.name} <${acc.email}>` : acc.email"
                  :value="acc.accountId"
              />
            </el-select>
          </template>
          <template v-else>
            <span class="sender-name">{{ form.name }}</span>
            <span class="send-email">&lt;{{ form.sendEmail }}&gt;</span>
          </template>
        </div>
        <div @click="close" style="cursor: pointer;">
          <Icon icon="material-symbols-light:close-rounded" width="22" height="22"/>
        </div>
      </div>
      <div class="container">
        <div class="recipient-rows">
        <el-input-tag  @add-tag="addTagChange" tag-type="primary" @input="inputChange" size="default" v-model="form.receiveEmail" >
          <template #prefix>
            <div class="item-title" >{{ $t('recipient') }}</div>
            <el-select
                ref="mySelect"
                class="write-select"
                popper-class="write-select"
                :show-arrow="false"
                :no-match-text="' '"
                :no-data-text="' '"
                @visible-change="selectStatusChange"
                @change="selectChange"
            >
              <el-option
                  v-for="item in selectRecipientList"
                  :key="item"
                  :label="item"
                  :value="item"
                  style="color: #999896;"
              />
            </el-select>
          </template>
          <template #suffix>
            <div class="recipient-suffix">
              <button type="button" class="cc-toggle" v-if="!showCc" @click.stop="openCcRow('cc')">{{ $t('cc') }}</button>
              <button type="button" class="cc-toggle" v-if="!showBcc" @click.stop="openCcRow('bcc')">{{ $t('bcc') }}</button>
              <Icon icon="fa7-solid:user-plus" width="20" height="20" class="add-contact" @click.stop="openContacts" />
            </div>
          </template>
        </el-input-tag>
        <el-input-tag v-if="showCc" ref="ccRef" @add-tag="(val) => addTagChange(val, 'cc')" tag-type="info" size="default" v-model="form.cc">
          <template #prefix>
            <div class="item-title">{{ $t('cc') }}</div>
          </template>
        </el-input-tag>
        <el-input-tag v-if="showBcc" ref="bccRef" @add-tag="(val) => addTagChange(val, 'bcc')" tag-type="info" size="default" v-model="form.bcc">
          <template #prefix>
            <div class="item-title">{{ $t('bcc') }}</div>
          </template>
        </el-input-tag>
        </div>
        <el-input v-model="form.subject" :placeholder="t('subject')" />
        <tinyEditor :def-value="defValue" ref="editor" @change="change" @focus="focusChange" />
        <div class="button-item">
          <div class="att-add" @click="chooseFile">
            <Icon icon="iconamoon:attachment-fill" width="24" height="24"/>
          </div>
          <div class="att-clear" @click="clearContent">
            <Icon icon="icon-park-outline:clear-format" width="24" height="24 "/>
          </div>
          <el-dropdown trigger="click" @command="handleSignatureCommand">
            <span class="sig-picker-wrap">
              <el-tooltip :content="$t('insertSignature')" placement="top" :show-after="300">
                <button type="button" class="att-sig" :aria-label="$t('insertSignature')">
                  <Icon icon="mdi:draw-pen" width="22" height="22" />
                </button>
              </el-tooltip>
            </span>
            <template #dropdown>
              <el-dropdown-menu class="sig-dropdown-menu">
                <el-dropdown-item command="none">
                  <div class="sig-menu-item">
                    <span class="sig-check-slot">
                      <Icon v-if="activeSignatureId === 0" icon="mdi:check" width="16" height="16" />
                    </span>
                    <span>{{ $t('noSignature') }}</span>
                  </div>
                </el-dropdown-item>
                <el-dropdown-item
                    v-for="sig in userSignatures"
                    :key="sig.signatureId"
                    :command="'sig:' + sig.signatureId"
                >
                  <div class="sig-menu-item">
                    <span class="sig-check-slot">
                      <Icon v-if="activeSignatureId === sig.signatureId" icon="mdi:check" width="16" height="16" />
                    </span>
                    <span class="sig-menu-name">{{ sig.name }}</span>
                  </div>
                </el-dropdown-item>
                <el-dropdown-item divided command="manage">
                  <div class="sig-menu-item">
                    <span class="sig-check-slot">
                      <Icon icon="mdi:cog-outline" width="15" height="15" />
                    </span>
                    <span>{{ $t('manageSignatures') }}</span>
                  </div>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <div class="att-list">
            <div class="att-item att-forward" v-for="(item,index) in form.forwardAtts" :key="'fwd-' + item.attId" :title="$t('forwardedAtt')">
              <Icon v-bind="getIconByName(item.filename)"/>
              <span class="att-filename">{{ item.filename }}</span>
              <span class="att-size">{{ formatBytes(item.size) }}</span>
              <Icon style="cursor: pointer;" icon="material-symbols-light:close-rounded" @click="delForwardAtt(index)"
                    width="22" height="22"/>
            </div>
            <div class="att-item" v-for="(item,index) in form.attachments" :key="index">
              <Icon v-bind="getIconByName(item.filename)"/>
              <span class="att-filename">{{ item.filename }}</span>
              <span class="att-size">{{ formatBytes(item.size) }}</span>
              <Icon style="cursor: pointer;" icon="material-symbols-light:close-rounded" @click="delAtt(index)"
                    width="22" height="22"/>
            </div>
          </div>
          <div class="send-actions">
            <el-button-group class="send-btn-group">
              <el-button type="primary" @click="sendEmail()" v-if="form.sendType === 'reply'">{{ $t('reply') }}</el-button>
              <el-button type="primary" @click="sendEmail()" v-else-if="form.sendType === 'forward'">{{ $t('forward') }}</el-button>
              <el-button type="primary" @click="sendEmail()" v-else>{{ $t('send') }}</el-button>
              <el-dropdown trigger="click" @command="handleSendDropdown">
                <el-button type="primary" class="schedule-trigger-btn" :aria-label="$t('scheduleSend')">
                  <Icon icon="mdi:chevron-down" width="18" height="18" />
                </el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="schedule">
                      <div class="schedule-menu-item">
                        <Icon icon="mdi:clock-outline" width="16" height="16" />
                        <span>{{ $t('scheduleSend') }}</span>
                      </div>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </el-button-group>
          </div>
        </div>
      </div>
    </div>
    <el-dialog v-model="showScheduleDialog" :title="$t('scheduleSend')" class="schedule-dialog" append-to-body>
      <div class="schedule-body">
        <div class="schedule-presets">
          <el-button size="small" @click="applySchedulePreset('1h')">{{ $t('inOneHour') }}</el-button>
          <el-button size="small" @click="applySchedulePreset('tomorrowMorning')">{{ $t('tomorrowMorning') }}</el-button>
          <el-button size="small" @click="applySchedulePreset('tomorrowAfternoon')">{{ $t('tomorrowAfternoon') }}</el-button>
        </div>
        <el-date-picker
            v-model="scheduleDateTime"
            type="datetime"
            :placeholder="$t('pickScheduleTime')"
            :disabled-date="disablePastDate"
            style="width: 100%"
        />
        <div class="schedule-footer">
          <el-button @click="showScheduleDialog = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" @click="confirmScheduleSend">{{ $t('scheduleSendBtn') }}</el-button>
        </div>
      </div>
    </el-dialog>
    <el-dialog top="10vh" v-model="showContacts" @closed="clearSelectContact" :title="t('recentContacts')">
      <el-table ref="contactsTabRef" row-key="email" :data="contacts" style="height: 445px">
        <el-table-column type="selection" width="32" />
        <el-table-column property="email" :label="t('emailAccount')" >
          <template #default="props">
            <div class="email-row">{{ props.row.email }}</div>
          </template>
        </el-table-column>
        <el-table-column width="55" label="" >
          <template #default>
            <div style="display: flex;">
              <Icon icon="mage:user" style="color: var(--el-text-color-primary)" width="22" height="22" color="#606266" />
            </div>
          </template>
        </el-table-column>
      </el-table>
      <div class="contacts-bottom">
        <el-button type="default" @click="deleteContact">{{t('clear')}}</el-button>
        <el-button type="primary" @click="chooseContact">{{t('selectContacts')}}</el-button>
      </div>
    </el-dialog>
  </div>
</template>
<script setup>
import tinyEditor from '@/components/tiny-editor/index.vue'
import {h, nextTick, onMounted, onUnmounted, reactive, ref, toRaw, computed} from "vue";
import {Icon} from "@iconify/vue";
import {useUserStore} from "@/store/user.js";
import {emailSend} from "@/request/email.js";
import {accountList} from "@/request/account.js";
import {signatureList} from "@/request/signature.js";
import {sanitizeSignatureHtml} from "@/utils/sanitize-email.js";
import {hasPerm} from "@/perm/perm.js";
import {isEmail} from "@/utils/verify-utils.js";
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {fileToBase64, formatBytes} from "@/utils/file-utils.js";
import {getIconByName} from "@/utils/icon-utils.js";
import sendPercent from "@/components/send-percent/index.vue"
import {toOssDomain} from "@/utils/convert.js";
import {formatDetailDate} from "@/utils/day.js";
import {useSettingStore} from "@/store/setting.js";
import {userDraftStore} from "@/store/draft.js";
import {useWriterStore} from "@/store/writer.js";
import db from "@/db/db.js";
import dayjs from "dayjs";
import {useI18n} from "vue-i18n";
import router from "@/router/index.js";
import {ElMessageBox} from "element-plus";

defineExpose({
  open,
  openReply,
  openForward,
  openDraft
})

const {t} = useI18n()
const writerStore = useWriterStore();
const draftStore = userDraftStore()
const settingStore = useSettingStore()
const emailStore = useEmailStore();
const accountStore = useAccountStore()
const editor = ref({})
const userStore = useUserStore();
const show = ref(false);
const percent = ref(0)
let percentMessage = null
let sending = false
const defValue = ref('')
const contactsTabRef = ref({})
const showContacts = ref(false)
const mySelect = ref()
let selectStatus = false
const backReply = reactive({
  receiveEmail: [],
  subject: '',
  content: '',
  sendType: '',
  ccCount: 0
})
const form = reactive({
  sendEmail: '',
  receiveEmail: [],
  accountId: -1,
  name: '',
  subject: '',
  content: '',
  sendType: '',
  text: '',
  emailId: 0,
  attachments: [],
  cc: [],
  bcc: [],
  forwardAtts: [],
  draftId: null,
})

const showCc = ref(false)
const showBcc = ref(false)
const ccRef = ref()
const bccRef = ref()
const availableAccounts = ref([])
const userSignatures = ref([])
const activeSignatureId = ref(0)
const userManuallyPickedSignature = ref(false)
const showScheduleDialog = ref(false)
const scheduleDateTime = ref(null)
const initialAutoSignature = ref('')

function buildSignatureHtml(signatureHtml) {
  const sanitized = sanitizeSignatureHtml(signatureHtml || '').trim();
  if (!sanitized) return '';
  return `<div class="laca-signature" data-signature="1">${sanitized}</div>`;
}

function getSignatureContentById(sigId) {
  const id = Number(sigId) || 0;
  if (!id) return '';
  const found = userSignatures.value.find(s => Number(s.signatureId) === id);
  return found?.content || '';
}

function getDefaultSigIdForAccount(acc, sendType) {
  if (!acc) return 0;
  const isReplyOrForward = sendType === 'reply' || sendType === 'forward';
  const id = isReplyOrForward ? Number(acc.sigReplyId || 0) : Number(acc.sigNewId || 0);
  if (!id) return 0;
  // Ensure the signature still exists in user's signature list
  const exists = userSignatures.value.some(s => Number(s.signatureId) === id);
  return exists ? id : 0;
}

function replaceSignatureInHtml(html, newSignatureHtml) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  root.querySelectorAll('.laca-signature, [data-signature="1"]').forEach(el => el.remove());

  const sigHtml = buildSignatureHtml(newSignatureHtml);
  if (sigHtml) {
    const sigDoc = parser.parseFromString(sigHtml, 'text/html');
    const sigNode = sigDoc.body.firstElementChild;
    const anchor = root.querySelector('.forward-header, .reply-quote-wrap, blockquote');
    if (anchor && anchor.parentNode === root) {
      root.insertBefore(sigNode, anchor);
    } else {
      root.appendChild(sigNode);
    }
  }
  return root.innerHTML;
}

async function loadAvailableAccounts() {
  try {
    const [sigRows, accRows] = await Promise.all([
      signatureList().catch(() => []),
      (settingStore.settings.manyEmail === 0 && hasPerm('account:query'))
        ? accountList(0, 30).catch(() => [])
        : Promise.resolve([])
    ]);
    userSignatures.value = Array.isArray(sigRows) ? sigRows : [];

    let list = Array.isArray(accRows) ? accRows : [];
    if (list.length === 0 && userStore.user.account?.accountId) {
      list = [{ ...userStore.user.account }];
    }
    availableAccounts.value = list;
  } catch (e) {
    if (userStore.user.account?.accountId) {
      availableAccounts.value = [{ ...userStore.user.account }];
    }
  }
}

function getCurrentSenderAccount() {
  const currentId = accountStore.currentAccount?.accountId || userStore.user.account?.accountId;
  const fromList = availableAccounts.value.find(a => a.accountId === currentId);
  if (fromList) return fromList;
  if (accountStore.currentAccount?.email) return accountStore.currentAccount;
  return userStore.user.account || {
    accountId: -1,
    email: userStore.user.email,
    name: userStore.user.name,
    sigNewId: 0,
    sigReplyId: 0
  };
}

function applySignatureById(sigId, { manual = false } = {}) {
  if (manual) {
    userManuallyPickedSignature.value = true;
  }
  const normalizedId = Number(sigId) || 0;
  activeSignatureId.value = normalizedId;
  const sigContent = getSignatureContentById(normalizedId);

  const currentHtml = editor.value?.getContent?.() || form.content || '';
  const wasUnchangedAuto = !manual && (
    (backReply.content && currentHtml === backReply.content) ||
    (initialAutoSignature.value && currentHtml === initialAutoSignature.value)
  );
  const nextHtml = replaceSignatureInHtml(currentHtml, sigContent);
  editor.value?.setContent?.(nextHtml);
  form.content = nextHtml;

  if (wasUnchangedAuto) {
    nextTick(() => {
      const updated = editor.value?.getContent?.() || nextHtml;
      if (backReply.sendType) {
        backReply.content = updated;
      } else {
        initialAutoSignature.value = updated;
      }
    });
  }
}

function handleSignatureCommand(command) {
  if (command === 'manage') {
    const currentEditorHtml = editor.value?.getContent?.() || '';
    const onlyAutoSig = Boolean(initialAutoSignature.value) && currentEditorHtml === initialAutoSignature.value;
    show.value = false;
    if (!form.subject && form.receiveEmail.length === 0 && (!currentEditorHtml || onlyAutoSig)) {
      resetForm();
    }
    router.push({ name: 'setting' });
    return;
  }
  if (command === 'none') {
    applySignatureById(0, { manual: true });
    return;
  }
  if (String(command).startsWith('sig:')) {
    const id = Number(String(command).slice(4));
    applySignatureById(id, { manual: true });
  }
}

function onSenderAccountChange(accountId) {
  const acc = availableAccounts.value.find(a => a.accountId === accountId);
  if (!acc) return;
  form.accountId = acc.accountId;
  form.sendEmail = acc.email;
  form.name = acc.name;

  if (!userManuallyPickedSignature.value) {
    const nextSigId = getDefaultSigIdForAccount(acc, form.sendType);
    applySignatureById(nextSigId, { manual: false });
  }
}

function handleSendDropdown(command) {
  if (command === 'schedule') {
    applySchedulePreset('1h');
    showScheduleDialog.value = true;
  }
}

function applySchedulePreset(preset) {
  const now = new Date();
  if (preset === '1h') {
    scheduleDateTime.value = new Date(now.getTime() + 60 * 60 * 1000);
  } else if (preset === 'tomorrowMorning') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    scheduleDateTime.value = d;
  } else if (preset === 'tomorrowAfternoon') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(14, 0, 0, 0);
    scheduleDateTime.value = d;
  }
}

function disablePastDate(time) {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  return time.getTime() < todayStart.getTime();
}

function confirmScheduleSend() {
  if (!scheduleDateTime.value || new Date(scheduleDateTime.value).getTime() <= Date.now()) {
    ElMessage({
      message: t('invalidScheduleTimeMsg'),
      type: 'error',
      plain: true,
    });
    return;
  }
  const targetTime = scheduleDateTime.value;
  showScheduleDialog.value = false;
  sendEmail(targetTime);
}

function openCcRow(type) {
  if (type === 'cc') showCc.value = true
  if (type === 'bcc') showBcc.value = true
  nextTick(() => {
    (type === 'cc' ? ccRef : bccRef).value?.focus?.()
  })
}

function delForwardAtt(index) {
  form.forwardAtts.splice(index, 1)
}

// Địa chỉ của chính người gửi (để loại khỏi danh sách khi "Trả lời tất cả")
function selfEmails() {
  const list = [form.sendEmail, accountStore.currentAccount.email, userStore.user.email]
  return list.filter(Boolean).map(item => item.toLowerCase())
}

function parseAddressList(json) {
  try {
    const list = typeof json === 'string' ? JSON.parse(json || '[]') : (json || [])
    return list.map(item => item.address).filter(Boolean)
  } catch (e) {
    return []
  }
}

function uniqueAddresses(list, exclude = []) {
  const seen = new Set(exclude.map(item => item.toLowerCase()))
  return list.filter(item => {
    const key = item.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function escapeHtml(str) {
  return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
}

function formatAddressLine(json) {
  return parseAddressList(json).map(escapeHtml).join(', ')
}

const selectRecipientList = ref([])

const contacts = computed(() => writerStore.sendRecipientRecord.map(item => ({email: item})))

function openContacts() {
  showContacts.value = true
  nextTick(() => {
    form.receiveEmail.forEach(item => {
      if (writerStore.sendRecipientRecord.includes(item)) {
        contactsTabRef.value.toggleRowSelection({email: item});
      }
    })
  })
}

function deleteContact() {
  ElMessageBox.confirm(t('confirmDeletionOfContacts'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    const contactList = contactsTabRef.value.getSelectionRows().map(item => item.email);
    form.receiveEmail = form.receiveEmail.filter(item => !contactList.includes(item));
    writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(item => !contactList.includes(item));
  })
}

function chooseContact() {

  const contactList = contactsTabRef.value.getSelectionRows().map(item => item.email);
  contactList.forEach(item => {
    if (!form.receiveEmail.includes(item)) {
      form.receiveEmail.push(item);
    }
  })

  form.receiveEmail = form.receiveEmail.filter(item => {
    return contactList.includes(item) || !writerStore.sendRecipientRecord.includes(item);
  });

  showContacts.value = false
}

function clearSelectContact() {
  contactsTabRef.value.clearSelection();
}

function selectChange(value) {
  form.receiveEmail.push(value)
}

function selectStatusChange(status) {
  selectStatus = status
}

const openSelect = () => {
  mySelect.value.toggleMenu()
}

function inputChange(value) {

  selectRecipientList.value = writerStore.sendRecipientRecord.filter(item => value && !form.receiveEmail.includes(item) && item.startsWith(value)).slice(0, 10);

  if (!selectStatus && selectRecipientList.value.length > 0) {
    openSelect()
  }

  if (selectStatus && selectRecipientList.value.length === 0) {
    openSelect()
  }

}

// field: 'receiveEmail' (To) | 'cc' | 'bcc'
function addTagChange(val, field = 'receiveEmail') {

  const list = form[field]

  const emails = Array.from(new Set(
      val.split(/[,，;；\s]/).map(item => item.trim()).filter(item => item)
  ));

  list.splice(list.length - 1, 1)

  let has = false
  emails.forEach(email => {
    if (isEmail(email) && !list.includes(email)) {
      list.push(email)
      has = true
    }
  })
  if (field === 'receiveEmail' && selectStatus && has) openSelect()
}

function clearContent() {
  ElMessageBox.confirm(t('clearContentConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    resetForm()
  })

}

function delAtt(index) {
  form.attachments.splice(index, 1);
}

function chooseFile() {
  const doc = document.createElement("input")
  doc.setAttribute("type", "file")
  doc.multiple = true;
  doc.click()
  doc.onchange = async (e) => {

    const fileList = e.target.files;

    for (const file of fileList) {

      const size = file.size
      const filename = file.name
      const contentType = file.type

      const content = await fileToBase64(file)
      form.attachments.push({content, filename, size, contentType})

    }

  }
}

async function sendEmail(scheduledAt = null) {

  if (form.receiveEmail.length === 0) {
    ElMessage({
      message: t('emptyRecipientMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.subject) {
    ElMessage({
      message: t('emptySubjectMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.content) {
    form.content = editor.value.getContent();
  }

  if (!form.content) {
    ElMessage({
      message: t('emptyContentMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.manyType === 'divide' && form.attachments.length > 0) {
    ElMessage({
      message: t('noSeparateSendMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (sending) {
    ElMessage({
      message: t('sendingErrorMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  const isScheduledSend = Boolean(scheduledAt);

  percentMessage = ElMessage({
    message: () => h(sendPercent, {value: percent.value, desc: isScheduledSend ? t('scheduling') : t('sending')}),
    dangerouslyUseHTMLString: true,
    plain: true,
    duration: 0,
    customClass: 'message-bottom'
  })

  sending = true

  show.value = false

  const payload = {...toRaw(form)}
  payload.forwardAttIds = form.forwardAtts.map(item => item.attId)
  delete payload.forwardAtts
  if (isScheduledSend) {
    payload.sendAt = new Date(scheduledAt).toISOString();
  }

  emailSend(payload, (e) => {
    percent.value = Math.round((e.loaded * 98) / e.total)
  }).then(emailList => {
    const email = emailList[0]
    if (isScheduledSend) {
      emailStore.scheduledScroll?.refreshList?.()
    } else {
      emailList.forEach(item => {
        emailStore.sendScroll?.addItem(item)
      })
    }

    ElNotification({
      title: isScheduledSend ? t('scheduleSuccessMsg') : t('sendSuccessMsg'),
      type: "success",
      message: h('span', {style: 'color: var(--el-text-color-primary)'}, email.subject),
      position: 'bottom-right'
    })

    userStore.refreshUserInfo();

    addRecipientRecord();

    if (form.draftId) {
      form.subject = ''
      form.content = ''
      form.receiveEmail = []
      form.cc = []
      form.bcc = []
      draftStore.setDraft = {...toRaw(form)}
    }

    show.value = false
    resetForm();
  }).catch((e) => {
    ElNotification({
      title: t('sendFailMsg'),
      type: e.code === 403 ? 'warning' : 'error',
      message: h('span', {style: 'color: var(--el-text-color-primary)'}, e.message),
      position: 'bottom-right'
    })
    if (e.code === 401) {
      localStorage.removeItem('token');
      router.replace('/login');
    }
    show.value = true
    addRecipientRecord();
  }).finally(() => {
    percentMessage.close()
    percent.value = 0
    sending = false
  })
}

function addRecipientRecord() {
  const used = [...form.receiveEmail, ...form.cc, ...form.bcc]
  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(
      email => !used.includes(email)
  );

  writerStore.sendRecipientRecord.unshift(...used);
  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.slice(0, 500);
}

function resetForm() {
  form.receiveEmail = []
  form.subject = ''
  form.content = ''
  form.manyType = null
  form.attachments = []
  form.cc = []
  form.bcc = []
  form.forwardAtts = []
  showCc.value = false
  showBcc.value = false
  form.sendType = ''
  form.emailId = 0
  form.draftId = null
  backReply.content = ''
  backReply.subject = ''
  backReply.receiveEmail = []
  backReply.ccCount = 0
  backReply.sendType = ''
  initialAutoSignature.value = ''
  activeSignatureId.value = 0
  userManuallyPickedSignature.value = false
  editor.value.clearEditor()
}

function change(content, text) {
  form.content = content;
  form.text = text
}

function focusChange() {
  if (selectStatus) openSelect()
}

function originalBodyHtml(email) {
  return formatImage(email.content) || `<pre style="font-family: inherit;word-break: break-word;white-space: pre-wrap;margin: 0">${escapeHtml(email.text)}</pre>`
}

function hasPrefix(subject, prefixes) {
  const lower = subject.trim().toLowerCase()
  return prefixes.some(prefix => lower.startsWith(prefix.toLowerCase()))
}

async function openForward(email) {
  resetForm();
  await loadAvailableAccounts();
  const senderAcc = getCurrentSenderAccount();
  const defaultSigId = getDefaultSigIdForAccount(senderAcc, 'forward');
  activeSignatureId.value = defaultSigId;
  const sigHtml = buildSignatureHtml(getSignatureContentById(defaultSigId));

  email.subject = email.subject || ''

  form.subject = hasPrefix(email.subject, ['Fwd:', 'Fw:', 'Fwd：', '转发:', '转发：']) ? email.subject : 'Fwd: ' + email.subject
  form.sendType = 'forward'
  form.emailId = email.emailId
  // Giữ lại file đính kèm của thư gốc như Gmail; backend tự lấy file từ kho lưu trữ
  form.forwardAtts = (email.attList || []).map(att => ({attId: att.attId, filename: att.filename, size: att.size}))

  const ccLine = formatAddressLine(email.cc)

  defValue.value = ''

  setTimeout(() => {
    defValue.value = `
    <div><br></div>
    ${sigHtml}
    <div><br></div>
    <div class="forward-header">
      <div>---------- ${t('forwardedMessage')} ---------</div>
      <div>${t('from')}: <strong>${escapeHtml(email.name)}</strong> &lt;${escapeHtml(email.sendEmail)}&gt;</div>
      <div>${t('date')}: ${formatDetailDate(email.createTime)}</div>
      <div>${t('subject')}: ${escapeHtml(email.subject)}</div>
      <div>${t('recipient')}: ${formatAddressLine(email.recipient)}</div>
      ${ccLine ? `<div>${t('cc')}: ${ccLine}</div>` : ''}
    </div>
    <br>
    <div>${originalBodyHtml(email)}</div>`
    open({ skipSignature: true, skipLoad: true })

    nextTick(() => {
      backReply.content = editor.value.getContent()
      backReply.subject = form.subject
      backReply.receiveEmail = [...form.receiveEmail]
      backReply.ccCount = form.cc.length
      backReply.sendType = form.sendType
    })

  });
}

// all = true: "Trả lời tất cả" — gửi cho người gửi + mọi người trong To/Cc (trừ chính mình)
async function openReply(email, all = false) {

  resetForm();
  await loadAvailableAccounts();
  const senderAcc = getCurrentSenderAccount();
  const defaultSigId = getDefaultSigIdForAccount(senderAcc, 'reply');
  activeSignatureId.value = defaultSigId;
  const sigHtml = buildSignatureHtml(getSignatureContentById(defaultSigId));

  email.subject = email.subject || ''

  const self = selfEmails()
  const isSentMail = email.type === 1

  // Thư mình đã gửi: trả lời là gửi tiếp cho những người nhận ban đầu (như Gmail)
  let to = isSentMail ? parseAddressList(email.recipient) : [email.sendEmail]
  let cc = []

  if (all) {
    if (!isSentMail) {
      to = [...to, ...parseAddressList(email.recipient)]
    }
    cc = parseAddressList(email.cc)
  }

  to = uniqueAddresses(to, isSentMail ? [] : self.filter(item => item !== email.sendEmail?.toLowerCase()))
  if (to.length === 0) to = [email.sendEmail]
  cc = uniqueAddresses(cc, [...self, ...to])

  form.receiveEmail.push(...to)
  form.cc.push(...cc)
  showCc.value = cc.length > 0

  form.subject = hasPrefix(email.subject, ['Re:', 'Re：', '回复：', '回复:']) ? email.subject : 'Re: ' + email.subject
  form.sendType = 'reply'
  form.emailId = email.emailId

  defValue.value = ''

  setTimeout(() => {
    defValue.value = `
    <div><br></div>
    ${sigHtml}
    <div class="reply-quote-wrap">
      <div>
      <br>
          ${formatDetailDate(email.createTime)} ${escapeHtml(email.name)} &lt;${escapeHtml(email.sendEmail)}&gt; ${t('wrote')}:
      </div>
      <blockquote class="mceNonEditable" style="margin: 0 0 0 0.8ex;border-left: 1px solid rgb(204,204,204);padding-left: 1ex;">
        <article>
            ${originalBodyHtml(email)}
        </article>
      </blockquote>
    </div>`
    open({ skipSignature: true, skipLoad: true })

    nextTick(() => {
      backReply.content = editor.value.getContent()
      backReply.subject = form.subject
      backReply.receiveEmail = [...form.receiveEmail]
      backReply.ccCount = form.cc.length
      backReply.sendType = form.sendType
    })
  })

}

function formatImage(content) {
  content = content || '';
  const domain = settingStore.settings.r2Domain;
  return content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
}

async function open(options = {}) {
  if (!options?.skipLoad) {
    await loadAvailableAccounts();
  }
  const senderAcc = getCurrentSenderAccount();
  form.sendEmail = senderAcc.email || userStore.user.email;
  form.accountId = senderAcc.accountId || userStore.user.account.accountId;
  form.name = senderAcc.name || userStore.user.name;

  if (!options?.skipSignature) {
    const defaultSigId = getDefaultSigIdForAccount(senderAcc, '');
    activeSignatureId.value = defaultSigId;
    const sigHtml = buildSignatureHtml(getSignatureContentById(defaultSigId));
    if (sigHtml && !form.content) {
      defValue.value = '';
      setTimeout(() => {
        defValue.value = `<div><br></div>${sigHtml}`;
        nextTick(() => {
          initialAutoSignature.value = editor.value?.getContent?.() || defValue.value;
        });
      });
    }
  }

  show.value = true;
  editor.value.focus()
}

async function openDraft(draft) {
  await loadAvailableAccounts();
  Object.assign(form, {...draft})
  form.cc = form.cc || []
  form.bcc = form.bcc || []
  form.forwardAtts = form.forwardAtts || []
  showCc.value = form.cc.length > 0
  showBcc.value = form.bcc.length > 0
  defValue.value = ''
  setTimeout(() => defValue.value = form.content)
  show.value = true;
  editor.value.focus()
}

const handleKeyDown = (event) => {
  if (event.key === 'Escape') {
    close()
  }
};

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
});

function close() {

  if (selectStatus) openSelect();

  if (!form.content) {
    form.content = editor.value.getContent();
  }

  if (form.draftId) {
    draftStore.setDraft = {...toRaw(form)}
    show.value = false
    resetForm()
    return;
  }

  const currentEditorHtml = editor.value?.getContent?.() || '';
  const onlyAutoSig = Boolean(initialAutoSignature.value) && currentEditorHtml === initialAutoSignature.value;
  if (!form.subject && form.receiveEmail.length === 0 && (!currentEditorHtml || onlyAutoSig)) {
    show.value = false
    resetForm()
    return;
  }

  if (backReply.sendType === 'reply' || backReply.sendType === 'forward') {
    let subjectFlag = form.subject === backReply.subject
    let contentFlag = editor.value.getContent() === backReply.content
    let receiveFlag = form.receiveEmail.join(',') === backReply.receiveEmail.join(',') && form.cc.length === backReply.ccCount && form.bcc.length === 0
    if (backReply.sendType === 'forward' && form.receiveEmail.length === 0) {
      receiveFlag = true;
    }
    if (subjectFlag && contentFlag && receiveFlag) {
      resetForm();
      close()
      return;
    }
  }

  ElMessageBox.confirm(t('saveDraftConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning',
    distinguishCancelAndClose: true
  }).then(async () => {
    const formData = {...toRaw(form)};
    delete formData.draftId
    delete formData.attachments
    formData.createTime = dayjs().utc().format('YYYY-MM-DD HH:mm:ss');
    const draftId = await db.value.draft.add({...formData})
    db.value.att.add({draftId, attachments: toRaw(form.attachments)})
    draftStore.refreshList++
    show.value = false
    await nextTick(() => {
      resetForm()
    })
  }).catch((action) => {
    if (action === 'cancel') {
      show.value = false
      resetForm()
    }
  })

}

</script>
<style>
.write-select .el-select-dropdown__list {
  padding: 4px 4px !important;
}
.write-select .el-select-dropdown__item {
  padding: 0 10px 0 10px;
}

.write-select .el-select-dropdown {
  min-width: 0 !important;
}
</style>
<style scoped lang="scss">
.send {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;

  .write-box {
    background: var(--el-bg-color);
    width: min(1367px, calc(100% - 80px));
    box-shadow: var(--el-box-shadow-light);
    border: 1px solid var(--el-border-color-light);
    transition: var(--el-transition-duration);
    padding: 15px;
    border-radius: 6px;
    display: grid;
    grid-template-rows: auto 1fr;
    overflow: hidden;
    @media (max-width: 1024px) {
      width: 100%;
      height: 100%;
      border-radius: 0;
      border: 0;
      padding-top: 10px;
    }

    @media (min-width: 1025px) {
      height: min(800px, calc(100vh - 60px));
    }

    .title {
      display: flex;
      justify-content: space-between;
      margin-bottom: 10px;

      .title-left {
        align-items: center;
        display: grid;
        grid-template-columns: auto auto auto 1fr;
      }

      .title-text {
      }

      .sender {
        margin-left: 8px;
      }

      .sender-name {
        margin-left: 8px;
        font-weight: bold;
      }

      .send-email {
        color: #999896;
        margin-left: 5px;
        white-space: nowrap;
        text-overflow: ellipsis;
        overflow: hidden;
      }


      div {
        display: flex;
        align-items: center;
      }
    }

    .container {
      height: 100%;
      display: grid;
      grid-template-rows: auto auto 1fr auto;
      gap: 15px;

      .item-title {
      }

      .button-item {
        display: grid;
        grid-template-columns: auto auto auto 1fr auto;
        align-items: center;

        .att-add {
          cursor: pointer;
          display: flex;
          align-items: center;
        }

        .att-clear {
          cursor: pointer;
          margin-left: 10px;
          display: flex;
          align-items: center;
        }

        .sig-picker-wrap {
          display: inline-flex;
          align-items: center;
          margin-left: 10px;
        }

        .att-sig {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          padding: 0;
          border: none;
          border-radius: 4px;
          background: transparent;
          color: var(--el-text-color-primary);
          cursor: pointer;

          &:hover {
            background: var(--light-ill);
          }

          &:focus-visible {
            outline: 2px solid var(--el-color-primary);
            outline-offset: 1px;
          }
        }

        .att-list {
          display: grid;
          gap: 5px;
          grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
          padding-left: 10px;
          padding-right: 10px;
          max-height: 110px;
          overflow-y: auto;
          @media (max-width: 450px) {
            grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
          }

          .att-item {
            display: grid;
            grid-template-columns: auto 1fr auto auto;
            gap: 5px;
            height: 32px;
            font-size: 14px;
            padding: 4px 5px;
            background: var(--light-ill);
            border-radius: 4px;
            .att-filename {
              white-space: nowrap;
              text-overflow: ellipsis;
              overflow: hidden;
            }
          }
        }
      }
    }
  }

}

.email-row {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

:deep(.el-dialog) {
  width: 420px !important;
  @media (max-width: 460px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

.contacts-bottom {
  display: flex;
  justify-content: end;
  margin-top: 10px;
}

.add-contact {
  color: var(--regular-text-color)
}

.recipient-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.recipient-suffix {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-right: 3px;
}

.cc-toggle {
  height: 24px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 13px;
  color: var(--regular-text-color);
  cursor: pointer;

  &:hover {
    background: var(--light-ill);
    color: var(--el-text-color-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 1px;
  }
}

.att-forward {
  border: 1px dashed var(--base-border-color);
}

.write-select {
  position: absolute;
  width: 300px;
  left: 60px;
  z-index: 0;
  opacity: 0;
  pointer-events: none;
}

:deep(.el-input-tag__suffix) {
  padding-right: 4px;
}

.icon {
  cursor: pointer;
}

.sender-select {
  margin-left: 8px;
  width: min(320px, 55vw);
}

.send-actions {
  display: flex;
  align-items: center;
}

.send-btn-group {
  display: inline-flex;
  align-items: center;
}

.schedule-trigger-btn {
  padding-left: 8px;
  padding-right: 8px;
}

.schedule-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.schedule-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.schedule-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.schedule-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.sig-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 140px;
}

.sig-check-slot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.sig-menu-name {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
