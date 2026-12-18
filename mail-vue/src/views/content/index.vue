<template>
  <div class="box" @touchstart.passive="onSwipeTouchStart" @touchend="onSwipeTouchEnd">
    <div class="header-actions">
      <el-tooltip :content="$t('back')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn" :aria-label="$t('back')" @click="handleBack">
          <Icon icon="material-symbols-light:arrow-back-ios-new" width="18" height="18" />
        </button>
      </el-tooltip>

      <template v-if="hasEmail">
      <template v-if="isTrash">
        <el-tooltip :content="$t('restore')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('restore')" @click="handleRestore">
            <Icon icon="mdi:restore" width="19" height="19" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="hasPerm('email:delete')" :content="$t('permanentDelete')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('permanentDelete')" @click="handlePermanentDelete">
            <Icon icon="uiw:delete" width="16" height="16" />
          </button>
        </el-tooltip>
      </template>

      <template v-else-if="isSpam">
        <el-tooltip :content="$t('notSpam')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('notSpam')" @click="handleNotSpam">
            <Icon icon="mdi:shield-check-outline" width="19" height="19" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="hasPerm('email:delete')" :content="$t('delete')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('delete')" @click="handleDelete">
            <Icon icon="uiw:delete" width="16" height="16" />
          </button>
        </el-tooltip>
      </template>

      <template v-else-if="isScheduled">
        <el-tooltip :content="$t('cancelSchedule')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('cancelSchedule')" @click="handleCancelScheduled">
            <Icon icon="mdi:clock-remove-outline" width="19" height="19" />
          </button>
        </el-tooltip>
      </template>

      <template v-else>
        <el-tooltip v-if="!isArchive && emailStore.contentData.delType === 'logic'" :content="$t('archive')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('archive')" @click="handleArchive">
            <Icon icon="mdi:archive-arrow-down-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="isArchive && emailStore.contentData.delType === 'logic'" :content="$t('moveToInbox')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('moveToInbox')" @click="handleUnarchive">
            <Icon icon="mdi:inbox-arrow-down-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="!isSnoozed && emailStore.contentData.delType === 'logic'" :content="$t('snooze')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn desktop-only-action" :aria-label="$t('snooze')" @click="openReaderSnooze">
            <Icon icon="mdi:clock-alert-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="isSnoozed && emailStore.contentData.delType === 'logic'" :content="$t('unsnooze')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('unsnooze')" @click="handleUnsnooze">
            <Icon icon="mdi:clock-remove-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="hasPerm('email:delete')" :content="$t('delete')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('delete')" @click="handleDelete">
            <Icon icon="uiw:delete" width="16" height="16" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="emailStore.contentData.showSpam" :content="$t('reportSpam')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn desktop-only-action" :aria-label="$t('reportSpam')" @click="handleReportSpam">
            <Icon icon="mdi:alert-octagon-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="emailStore.contentData.showStar" :content="activeEmail.isStar ? $t('unstar') : $t('star')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn star" :aria-label="activeEmail.isStar ? $t('unstar') : $t('star')" @click="changeStar">
            <Icon v-if="activeEmail.isStar" icon="fluent-color:star-16" width="19" height="19"/>
            <Icon v-else icon="solar:star-line-duotone" width="18" height="18"/>
          </button>
        </el-tooltip>
        <el-tooltip v-if="emailStore.contentData.showReply && hasPerm('email:send')" :content="$t('reply')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('reply')" @click="openReply(activeEmail)">
            <Icon icon="la:reply" width="20" height="20" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="emailStore.contentData.showReply && canReplyAll && hasPerm('email:send')" :content="$t('replyAll')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn desktop-only-action" :aria-label="$t('replyAll')" @click="openReplyAll(activeEmail)">
            <Icon icon="material-symbols:reply-all-rounded" width="20" height="20" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="emailStore.contentData.showReply && hasPerm('email:send')" :content="$t('forward')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn desktop-only-action" :aria-label="$t('forward')" @click="openForward(activeEmail)">
            <Icon icon="iconoir:arrow-up-right" width="19" height="19" />
          </button>
        </el-tooltip>
      </template>

      <LabelPicker
          ref="readerLabelPickerRef"
          v-if="!isScheduled && emailStore.contentData.delType === 'logic'"
          :email-ids="affectedThreadIds"
          :selected-emails="readerTargetEmails"
          :expand-thread="shouldExpandThread"
          @updated="onReaderLabelsUpdated"
      />

      <el-dropdown
          v-if="!isScheduled && (emailStore.contentData.delType === 'logic' || emailStore.contentData.delType === 'permanent')"
          trigger="click"
          @command="handleMoreCommand"
      >
        <button type="button" class="icon-btn" :title="$t('moreActions')" :aria-label="$t('moreActions')">
          <Icon icon="mdi:dots-vertical" width="19" height="19" />
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-if="!isTrash && !isSpam && !isSnoozed && emailStore.contentData.delType === 'logic'" command="snooze" class="mobile-overflow-item">
              <div class="reader-menu-item">
                <Icon icon="mdi:clock-alert-outline" width="16" height="16" />
                <span>{{ $t('snooze') }}</span>
              </div>
            </el-dropdown-item>
            <el-dropdown-item v-if="!isTrash && !isSpam && emailStore.contentData.showSpam" command="spam" class="mobile-overflow-item">
              <div class="reader-menu-item">
                <Icon icon="mdi:alert-octagon-outline" width="16" height="16" />
                <span>{{ $t('reportSpam') }}</span>
              </div>
            </el-dropdown-item>
            <el-dropdown-item v-if="!isTrash && !isSpam && emailStore.contentData.showReply && canReplyAll && hasPerm('email:send')" command="replyAll" class="mobile-overflow-item">
              <div class="reader-menu-item">
                <Icon icon="material-symbols:reply-all-rounded" width="16" height="16" />
                <span>{{ $t('replyAll') }}</span>
              </div>
            </el-dropdown-item>
            <el-dropdown-item v-if="!isTrash && !isSpam && emailStore.contentData.showReply && hasPerm('email:send')" command="forward" class="mobile-overflow-item">
              <div class="reader-menu-item">
                <Icon icon="iconoir:arrow-up-right" width="16" height="16" />
                <span>{{ $t('forward') }}</span>
              </div>
            </el-dropdown-item>
            <el-dropdown-item command="downloadEml">
              <div class="reader-menu-item">
                <Icon icon="mdi:download-outline" width="16" height="16" />
                <span>{{ $t('downloadEml') }}</span>
              </div>
            </el-dropdown-item>
            <el-dropdown-item v-if="emailStore.contentData.delType === 'logic'" divided command="filterLikeThis">
              <div class="reader-menu-item">
                <Icon icon="mdi:filter-outline" width="16" height="16" />
                <span>{{ $t('filterMessagesLikeThese') }}</span>
              </div>
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      </template>
    </div>
    <div></div>
    <el-scrollbar class="scrollbar">
      <div v-if="loadingDetail" class="reader-loading">
        <loading />
      </div>
      <div v-else-if="hasEmail" class="container">
        <div class="email-title-row">
          <div class="email-title">{{ email.subject }}</div>
          <span v-if="threadMessages.length > 1" class="thread-pill">
            {{ $t('threadMessageCount', { count: threadMessages.length }) }}
          </span>
        </div>

        <div v-if="readerLabels.length > 0" class="reader-labels-row">
          <span
              v-for="lbl in readerLabels"
              :key="lbl.labelId"
              class="reader-label-chip"
              :style="getLabelColorStyle(lbl.color)"
          >
            <span>{{ lbl.name }}</span>
            <button
                type="button"
                class="reader-label-remove"
                :title="$t('removeLabel')"
                :aria-label="$t('removeLabel')"
                @click="removeSingleLabel(lbl.labelId)"
            >
              <Icon icon="mdi:close" width="12" height="12" />
            </button>
          </span>
        </div>

        <!-- Thread Conversation View -->
        <div v-if="threadMessages.length > 1" class="thread-list">
          <div
              v-for="msg in threadMessages"
              :key="msg.emailId"
              class="thread-card"
              :class="{ 'is-collapsed': !isExpanded(msg.emailId) }"
          >
            <div class="thread-card-header" @click="toggleExpand(msg.emailId)">
              <div class="thread-header-main">
                <span class="thread-sender">{{ msg.name || msg.sendEmail }}</span>
                <span v-if="!isExpanded(msg.emailId)" class="thread-preview">{{ getSnippet(msg) }}</span>
              </div>
              <div class="thread-header-right">
                <span class="thread-date">{{ formatDetailDate(msg.createTime) }}</span>
                <Icon
                    :icon="isExpanded(msg.emailId) ? 'mdi:chevron-up' : 'mdi:chevron-down'"
                    width="18"
                    height="18"
                    class="thread-chevron"
                />
              </div>
            </div>

            <div v-if="isExpanded(msg.emailId)" class="thread-card-body">
              <div class="content">
                <div class="email-info">
                  <div>
                    <div class="send"><span class="send-source">{{$t('from')}}</span>
                      <div class="send-name">
                        <span class="send-name-title">{{ msg.name }}</span>
                        <span>&lt;{{ msg.sendEmail }}&gt;</span>
                      </div>
                    </div>
                    <div class="receive"><span class="source">{{$t('recipient')}}</span><span class="receive-email">{{ formateReceive(msg.recipient) }}</span></div>
                    <div class="receive" v-if="parseAddresses(msg.cc).length > 0"><span class="source">{{$t('cc')}}</span><span class="receive-email">{{ parseAddresses(msg.cc).join(', ') }}</span></div>
                    <div class="receive" v-if="parseAddresses(msg.bcc).length > 0"><span class="source">{{$t('bcc')}}</span><span class="receive-email">{{ parseAddresses(msg.bcc).join(', ') }}</span></div>
                    <div class="date">
                      <div>{{ formatDetailDate(msg.createTime) }}</div>
                    </div>
                  </div>
                  <el-alert v-if="msg.status === 3" :closable="false" :title="toMessage(msg.message)" class="email-msg" type="error" show-icon />
                  <el-alert v-if="msg.status === 4" :closable="false" :title="$t('complained')" class="email-msg" type="warning" show-icon />
                  <el-alert v-if="msg.status === 5" :closable="false" :title="$t('delayed')" class="email-msg" type="warning" show-icon />
                </div>
                <el-scrollbar class="htm-scrollbar" :class="(msg.attList?.length || 0) === 0 ? 'bottom-distance' : ''">
                  <ShadowHtml class="shadow-html" :html="formatImage(msg.content)" v-if="msg.content" />
                  <pre v-else class="email-text">{{ msg.text }}</pre>
                </el-scrollbar>
                <div class="att" v-if="msg.attList && msg.attList.length > 0">
                  <div class="att-title">
                    <span>{{$t('attachments')}}</span>
                    <span>{{$t('attCount',{total: msg.attList.length})}}</span>
                  </div>
                  <div class="att-box">
                    <div class="att-item" v-for="att in msg.attList" :key="att.attId">
                      <div class="att-icon" @click="showImage(att.key)">
                        <Icon v-bind="getIconByName(att.filename)" />
                      </div>
                      <div class="att-name" @click="showImage(att.key)">
                        {{ att.filename }}
                      </div>
                      <div class="att-size">{{ formatBytes(att.size) }}</div>
                      <div class="opt-icon att-icon">
                        <el-tooltip v-if="isImage(att.filename)" :content="$t('preview')" placement="top" :show-after="300">
                          <button type="button" class="icon-btn" :aria-label="$t('preview')" @click="showImage(att.key)">
                            <Icon icon="hugeicons:view" width="19" height="19" />
                          </button>
                        </el-tooltip>
                        <el-tooltip :content="$t('download')" placement="top" :show-after="300">
                          <a class="icon-btn" :href="cvtR2Url(att.key)" download :aria-label="$t('download')">
                            <Icon icon="system-uicons:push-down" width="19" height="19"/>
                          </a>
                        </el-tooltip>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Single Email View -->
        <div v-else class="content">
          <div class="email-info">
            <div>
              <div class="send"><span class="send-source">{{$t('from')}}</span>
                <div class="send-name">
                  <span class="send-name-title">{{ email.name }}</span>
                  <span>&lt;{{ email.sendEmail }}&gt;</span>
                </div>
              </div>
              <div class="receive"><span class="source">{{$t('recipient')}}</span><span class="receive-email">{{ formateReceive(email.recipient) }}</span></div>
              <div class="receive" v-if="ccList.length > 0"><span class="source">{{$t('cc')}}</span><span class="receive-email">{{ ccList.join(', ') }}</span></div>
              <div class="receive" v-if="bccList.length > 0"><span class="source">{{$t('bcc')}}</span><span class="receive-email">{{ bccList.join(', ') }}</span></div>
              <div class="date">
                <div>{{ formatDetailDate(email.createTime) }}</div>
              </div>
            </div>
            <el-alert v-if="email.status === 9 && email.sendAt" :closable="false" :title="$t('scheduledFor', { time: formatDetailDate(email.sendAt) })" class="email-msg" type="info" show-icon />
            <el-alert v-if="email.status === 3" :closable="false" :title="toMessage(email.message)" class="email-msg" type="error" show-icon />
            <el-alert v-if="email.status === 4" :closable="false" :title="$t('complained')" class="email-msg" type="warning" show-icon />
            <el-alert v-if="email.status === 5" :closable="false" :title="$t('delayed')" class="email-msg" type="warning" show-icon />
          </div>
          <el-scrollbar class="htm-scrollbar" :class="(email.attList?.length || 0) === 0 ? 'bottom-distance' : ''">
            <ShadowHtml class="shadow-html" :html="formatImage(email.content)" v-if="email.content" />
            <pre v-else class="email-text" >{{email.text}}</pre>
          </el-scrollbar>
          <div class="att" v-if="email.attList && email.attList.length > 0">
            <div class="att-title">
              <span>{{$t('attachments')}}</span>
              <span>{{$t('attCount',{total: email.attList.length})}}</span>
            </div>
            <div class="att-box">
              <div class="att-item" v-for="att in email.attList" :key="att.attId">
                <div class="att-icon" @click="showImage(att.key)">
                  <Icon v-bind="getIconByName(att.filename)" />
                </div>
                <div class="att-name" @click="showImage(att.key)">
                  {{ att.filename }}
                </div>
                <div class="att-size">{{ formatBytes(att.size) }}</div>
                <div class="opt-icon att-icon">
                  <el-tooltip v-if="isImage(att.filename)" :content="$t('preview')" placement="top" :show-after="300">
                    <button type="button" class="icon-btn" :aria-label="$t('preview')" @click="showImage(att.key)">
                      <Icon icon="hugeicons:view" width="19" height="19" />
                    </button>
                  </el-tooltip>
                  <el-tooltip :content="$t('download')" placement="top" :show-after="300">
                    <a class="icon-btn" :href="cvtR2Url(att.key)" download :aria-label="$t('download')">
                      <Icon icon="system-uicons:push-down" width="19" height="19"/>
                    </a>
                  </el-tooltip>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </el-scrollbar>
    <el-image-viewer
        v-if="showPreview"
        :url-list="srcList"
        show-progress
        @close="showPreview = false"
    />
    <SnoozeDialog ref="snoozeDialogRef" @confirm="onReaderSnoozeConfirm" />
  </div>
</template>
<script setup>
import ShadowHtml from '@/components/shadow-html/index.vue'
import loading from '@/components/loading/index.vue'
import SnoozeDialog from '@/components/snooze-dialog/index.vue'
import {reactive, ref, watch, computed, onMounted, onUnmounted} from "vue";
import {useRouter, useRoute} from 'vue-router'
import {ElMessage, ElMessageBox} from 'element-plus'
import {emailDelete, emailRead, emailRestore, emailPermanentDelete, emailMarkSpam, emailMarkNotSpam, emailThread, emailCancelScheduled, emailDetail, emailArchive, emailUnarchive, emailSnooze, emailUnsnooze} from "@/request/email.js";
import {Icon} from "@iconify/vue";
import {useEmailStore} from "@/store/email.js";
import {useAccountStore} from "@/store/account.js";
import {useUserStore} from "@/store/user.js";
import {formatDetailDate} from "@/utils/day.js";
import {starAdd, starCancel} from "@/request/star.js";
import {getExtName, formatBytes} from "@/utils/file-utils.js";
import {cvtR2Url,toOssDomain} from "@/utils/convert.js";
import {getIconByName} from "@/utils/icon-utils.js";
import {useSettingStore} from "@/store/setting.js";
import {allEmailDelete} from "@/request/all-email.js";
import {useUiStore} from "@/store/ui.js";
import {hasPerm} from "@/perm/perm.js";
import {useI18n} from "vue-i18n";
import {EmailUnreadEnum} from "@/enums/email-enum.js";
import LabelPicker from "@/components/label-picker/index.vue";
import {getLabelColorStyle, useLabelStore} from "@/store/label.js";
import {labelAssign} from "@/request/label.js";
import {downloadEml} from "@/request/export.js";

const uiStore = useUiStore();
const settingStore = useSettingStore();
const accountStore = useAccountStore();
const userStore = useUserStore();
const emailStore = useEmailStore();
const labelStore = useLabelStore();
const router = useRouter()
const route = useRoute()
if (!emailStore.contentData.email || typeof emailStore.contentData.email !== 'object') {
  emailStore.contentData.email = {}
}
const email = emailStore.contentData.email
const loadingDetail = ref(false)
const hasEmail = computed(() => Boolean(email?.emailId))
const showPreview = ref(false)
const srcList = reactive([])
const threadMessages = ref([])
const expandedIds = reactive(new Set())

const isTrash = computed(() => Boolean(emailStore.contentData.isTrash))
const isSpam = computed(() => Boolean(emailStore.contentData.isSpam))
const isArchive = computed(() => Boolean(emailStore.contentData.isArchive) || email?.folder === 'archive')
const isSnoozed = computed(() => Boolean(emailStore.contentData.isSnoozed) || Boolean(email?.snoozeUntil && Number(email.snoozeUntil) > Date.now()))
const isScheduled = computed(() => Boolean(emailStore.contentData.isScheduled))
const snoozeDialogRef = ref(null)
const readerLabelPickerRef = ref(null)
const shouldExpandThread = computed(() => Boolean(emailStore.contentData.expandThread) || threadMessages.value.length > 1)
const affectedThreadIds = computed(() => {
  if (!email?.emailId) return [];
  if (threadMessages.value.length > 1) {
    return [...new Set([email.emailId, ...threadMessages.value.map(m => m.emailId)])];
  }
  return [email.emailId];
})
const activeEmail = computed(() => {
  if (threadMessages.value.length > 0) {
    return threadMessages.value[threadMessages.value.length - 1];
  }
  return email || {};
})

const readerLabels = ref(Array.isArray(email?.labels) ? [...email.labels] : [])

const readerTargetEmails = computed(() => email?.emailId ? [{ emailId: email.emailId, labels: readerLabels.value }] : [])

function syncLabelsFromThread(list) {
  const byId = new Map()
  for (const m of list) {
    for (const lbl of (m.labels || [])) {
      byId.set(lbl.labelId, lbl)
    }
  }
  readerLabels.value = [...byId.values()]
  email.labels = [...readerLabels.value]
}

function onReaderLabelsUpdated({ addLabelIds = [], removeLabelIds = [] }) {
  const removeSet = new Set(removeLabelIds)
  const map = new Map()
  for (const lbl of readerLabels.value) {
    if (!removeSet.has(lbl.labelId)) {
      map.set(lbl.labelId, lbl)
    }
  }
  for (const id of addLabelIds) {
    const found = labelStore.findById(id)
    if (found) {
      map.set(found.labelId, { labelId: found.labelId, name: found.name, color: found.color })
    }
  }
  readerLabels.value = [...map.values()]
  email.labels = [...readerLabels.value]
  emailStore.emailScroll?.refreshList?.()
  emailStore.labelScroll?.refreshList?.()
}

async function removeSingleLabel(labelId) {
  await labelAssign({
    emailIds: affectedThreadIds.value,
    removeLabelIds: [labelId],
    expandThread: shouldExpandThread.value
  })
  await labelStore.refreshLabels()
  onReaderLabelsUpdated({ removeLabelIds: [labelId] })
}

async function handleMoreCommand(cmd) {
  if (cmd === 'snooze') {
    openReaderSnooze()
    return
  }
  if (cmd === 'spam') {
    handleReportSpam()
    return
  }
  if (cmd === 'replyAll') {
    openReplyAll(activeEmail.value)
    return
  }
  if (cmd === 'forward') {
    openForward(activeEmail.value)
    return
  }
  if (cmd === 'downloadEml') {
    const target = activeEmail.value || email
    if (!target?.emailId) return
    try {
      await downloadEml(target.emailId)
    } catch (e) {
      ElMessage({ message: e?.message || t('exportFailedMsg'), type: 'error', plain: true })
    }
    return
  }
  if (cmd === 'filterLikeThis') {
    const target = activeEmail.value || email
    labelStore.filterPrefill = {
      from: target?.sendEmail || '',
      subject: ''
    }
    router.push({ name: 'setting' })
  }
}

async function handleArchive() {
  await emailArchive([email.emailId], shouldExpandThread.value)
  ElMessage({ message: t('archivedMsg'), type: 'success', plain: true })
  emailStore.emailScroll?.refreshList?.()
  emailStore.archiveScroll?.refreshList?.()
  handleBack()
}

async function handleUnarchive() {
  await emailUnarchive([email.emailId], shouldExpandThread.value)
  ElMessage({ message: t('movedToInboxMsg'), type: 'success', plain: true })
  emailStore.archiveScroll?.refreshList?.()
  emailStore.emailScroll?.refreshList?.()
  handleBack()
}

function openReaderSnooze() {
  snoozeDialogRef.value?.open?.([email.emailId])
}

async function onReaderSnoozeConfirm({ snoozeUntil }) {
  await emailSnooze([email.emailId], snoozeUntil, shouldExpandThread.value)
  ElMessage({ message: t('snoozedMsg'), type: 'success', plain: true })
  emailStore.emailScroll?.refreshList?.()
  emailStore.snoozedScroll?.refreshList?.()
  handleBack()
}

async function handleUnsnooze() {
  await emailUnsnooze([email.emailId], shouldExpandThread.value)
  ElMessage({ message: t('unsnoozedMsg'), type: 'success', plain: true })
  emailStore.snoozedScroll?.refreshList?.()
  emailStore.emailScroll?.refreshList?.()
  handleBack()
}

// Mobile left-edge swipe right to go back
let swipeStartX = 0
let swipeStartY = 0
let swipeValid = false

function onSwipeTouchStart(e) {
  const touch = e.touches?.[0]
  if (!touch || touch.clientX > 28) {
    swipeValid = false
    return
  }
  swipeStartX = touch.clientX
  swipeStartY = touch.clientY
  swipeValid = true
}

function onSwipeTouchEnd(e) {
  if (!swipeValid) return
  swipeValid = false
  const touch = e.changedTouches?.[0]
  if (!touch) return
  const dx = touch.clientX - swipeStartX
  const dy = Math.abs(touch.clientY - swipeStartY)
  if (dx > 70 && dy < 50) {
    handleBack()
  }
}

function onReaderShortcut(ev) {
  if (!hasEmail.value) return
  const action = ev?.detail?.action
  if (!action) return
  if (action === 'reply' && emailStore.contentData.showReply && hasPerm('email:send')) {
    openReply(activeEmail.value)
  } else if (action === 'reply-all' && emailStore.contentData.showReply && canReplyAll.value && hasPerm('email:send')) {
    openReplyAll(activeEmail.value)
  } else if (action === 'forward' && emailStore.contentData.showReply && hasPerm('email:send')) {
    openForward(activeEmail.value)
  } else if (action === 'archive' && !isArchive.value && !isTrash.value && !isSpam.value && emailStore.contentData.delType === 'logic') {
    handleArchive()
  } else if (action === 'snooze' && !isSnoozed.value && !isTrash.value && !isSpam.value && emailStore.contentData.delType === 'logic') {
    openReaderSnooze()
  } else if (action === 'spam' && emailStore.contentData.showSpam && !isSpam.value) {
    handleReportSpam()
  } else if (action === 'delete' && hasPerm('email:delete')) {
    handleDelete()
  } else if (action === 'star' && emailStore.contentData.showStar) {
    changeStar()
  } else if (action === 'label') {
    const btn = readerLabelPickerRef.value?.$el?.querySelector?.('button')
    btn?.click?.()
  }
}

const { t } = useI18n()
watch(() => accountStore.currentAccountId, () => {
  handleBack()
})

async function loadCurrentEmail() {
  const queryEmailId = Number(route.query?.emailId || 0);
  if (queryEmailId > 0 && Number(email?.emailId || 0) !== queryEmailId) {
    loadingDetail.value = true;
    try {
      const fetched = await emailDetail(queryEmailId);
      if (fetched && fetched.emailId) {
        Object.keys(email).forEach(k => { delete email[k]; });
        Object.assign(email, fetched);
        emailStore.contentData.delType = 'logic';
        emailStore.contentData.showUnread = true;
        emailStore.contentData.showStar = true;
        emailStore.contentData.showReply = true;
        emailStore.contentData.showSpam = true;
        emailStore.contentData.isTrash = Number(fetched.isDel) === 1;
        emailStore.contentData.isSpam = fetched.folder === 'spam';
        emailStore.contentData.isScheduled = Number(fetched.status) === 9;
        emailStore.contentData.expandThread = (userStore.user.threadMode ?? 1) !== 0;
        readerLabels.value = Array.isArray(fetched.labels) ? [...fetched.labels] : [];
      } else {
        router.replace('/inbox');
        return;
      }
    } catch (e) {
      console.error(e);
      router.replace('/inbox');
      return;
    } finally {
      loadingDetail.value = false;
    }
  }

  if (!email?.emailId) {
    router.replace('/inbox');
    return;
  }

  threadMessages.value = [];
  expandedIds.clear();

  if (emailStore.contentData.showUnread && email.unread === EmailUnreadEnum.UNREAD) {
    email.unread = EmailUnreadEnum.READ;
    emailRead([email.emailId], Boolean(emailStore.contentData.expandThread));
  }

  const canLoadThread =
      !isTrash.value &&
      !isSpam.value &&
      !isScheduled.value &&
      emailStore.contentData.delType === 'logic' &&
      (userStore.user.threadMode ?? 1) !== 0 &&
      (email.threadId || email.emailId);

  if (canLoadThread) {
    try {
      const list = await emailThread(email.threadId || email.emailId);
      if (Array.isArray(list) && list.length > 1) {
        threadMessages.value = list;
        syncLabelsFromThread(list);
        const lastMsg = list[list.length - 1];
        expandedIds.clear();
        expandedIds.add(lastMsg.emailId);

        const unreadIds = list
            .filter(m => m.type === 0 && m.unread === EmailUnreadEnum.UNREAD)
            .map(m => m.emailId);
        if (unreadIds.length > 0) {
          emailRead(unreadIds);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }
}

watch(() => route.query?.emailId, (newId) => {
  if (Number(newId || 0) > 0) {
    loadCurrentEmail();
  }
});

onMounted(() => {
  loadCurrentEmail();
  window.addEventListener('cloudmail:shortcut', onReaderShortcut);
})

onUnmounted(() => {
  window.removeEventListener('cloudmail:shortcut', onReaderShortcut);
  emailStore.contentData.showUnread = false;
})

function isExpanded(id) {
  return expandedIds.has(id);
}

function toggleExpand(id) {
  if (expandedIds.has(id)) {
    expandedIds.delete(id);
  } else {
    expandedIds.add(id);
  }
}

function getSnippet(msg) {
  if (msg.text) {
    return String(msg.text).replace(/\s+/g, ' ').trim();
  }
  if (msg.content) {
    // Parse in an inert document: untrusted email HTML must not load resources or run handlers
    const doc = new DOMParser().parseFromString(String(msg.content), 'text/html');
    doc.querySelectorAll('script, style, title').forEach(el => el.remove());
    return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function parseAddresses(json) {
  try {
    return JSON.parse(json || '[]').map(item => item.address).filter(Boolean)
  } catch (e) {
    return []
  }
}

const ccList = computed(() => parseAddresses(activeEmail.value?.cc))
const bccList = computed(() => parseAddresses(activeEmail.value?.bcc))

// Chỉ hiện "Trả lời tất cả" khi thư có nhiều hơn một người nhận (To + Cc)
const canReplyAll = computed(() => parseAddresses(activeEmail.value?.recipient).length + ccList.value.length > 1)

function openReply(target = email) {
  uiStore.writerRef.openReply(target)
}

function openReplyAll(target = email) {
  uiStore.writerRef.openReply(target, true)
}

function openForward(target = email) {
  uiStore.writerRef.openForward(target)
}

function toMessage(message) {
  try {
    return message ? JSON.parse(message).message : '';
  } catch (e) {
    return message || '';
  }
}

function formatImage(content) {
  content = content || '';
  const domain = settingStore.settings.r2Domain;
  return content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
}

function showImage(key) {
  if (!isImage(key)) return;
  const url = cvtR2Url(key)
  srcList.length = 0
  srcList.push(url)
  showPreview.value = true
}

function isImage(filename) {
  return ['png', 'jpg', 'jpeg', 'bmp', 'gif','jfif'].includes(getExtName(filename))
}

function formateReceive(recipient) {
  try {
    const parsed = JSON.parse(recipient || '[]');
    return parsed.map(item => item.address).join(', ');
  } catch (e) {
    return '';
  }
}

function changeStar() {
  const target = activeEmail.value;
  if (target.isStar) {
    target.isStar = 0;
    email.isStar = 0;
    starCancel(target.emailId).then(() => {
      target.isStar = 0;
      emailStore.cancelStarEmailId = target.emailId
      setTimeout(() => emailStore.cancelStarEmailId = 0)
      emailStore.starScroll?.deleteEmail([target.emailId])
    }).catch((e) => {
      console.error(e)
      target.isStar = 1;
      email.isStar = 1;
    })
  } else {
    target.isStar = 1;
    email.isStar = 1;
    starAdd(target.emailId).then(() => {
      target.isStar = 1;
      emailStore.addStarEmailId = target.emailId
      setTimeout(() => emailStore.addStarEmailId = 0)
      emailStore.starScroll?.addItem(target)
    }).catch((e) => {
      console.error(e)
      target.isStar = 0;
      email.isStar = 0;
    })
  }
}

const handleBack = () => {
  router.back()
}

async function handleRestore() {
  try {
    await emailRestore([email.emailId]);
    ElMessage({
      message: t('restoreSuccessMsg'),
      type: 'success',
      plain: true,
    });
    emailStore.trashScroll?.deleteEmail?.([email.emailId]);
    emailStore.emailScroll?.refreshList?.();
    router.back();
  } catch (e) {
    console.error(e);
  }
}

function handlePermanentDelete() {
  ElMessageBox.confirm(t('permanentDeleteConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await emailPermanentDelete([email.emailId]);
    ElMessage({
      message: t('delSuccessMsg'),
      type: 'success',
      plain: true,
    });
    emailStore.trashScroll?.deleteEmail?.([email.emailId]);
    router.back();
  }).catch(() => {});
}

async function handleNotSpam() {
  try {
    await emailMarkNotSpam([email.emailId], true);
    ElMessage({
      message: t('notSpamSuccessMsg'),
      type: 'success',
      plain: true,
    });
    emailStore.spamScroll?.deleteEmail?.([email.emailId]);
    emailStore.emailScroll?.refreshList?.();
    router.back();
  } catch (e) {
    console.error(e);
  }
}

function handleReportSpam() {
  ElMessageBox.confirm(t('reportSpamConfirm'), t('reportSpam'), {
    distinguishCancelAndClose: true,
    confirmButtonText: t('spamAndBlock'),
    cancelButtonText: t('spamOnly'),
    type: 'warning'
  }).then(async () => {
    await emailMarkSpam([email.emailId], true, shouldExpandThread.value);
    ElMessage({ message: t('markedSpamMsg'), type: 'success', plain: true });
    emailStore.deleteIds = affectedThreadIds.value;
    emailStore.spamScroll?.refreshList?.();
    router.back();
  }).catch(async (action) => {
    if (action === 'cancel') {
      await emailMarkSpam([email.emailId], false, shouldExpandThread.value);
      ElMessage({ message: t('markedSpamMsg'), type: 'success', plain: true });
      emailStore.deleteIds = affectedThreadIds.value;
      emailStore.spamScroll?.refreshList?.();
      router.back();
    }
  });
}

function handleCancelScheduled() {
  ElMessageBox.confirm(t('cancelScheduleConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await emailCancelScheduled([email.emailId]);
    ElMessage({
      message: t('cancelScheduleSuccessMsg'),
      type: 'success',
      plain: true,
    });
    emailStore.scheduledScroll?.deleteEmail?.([email.emailId]);
    router.back();
  }).catch(() => {});
}

const handleDelete = () => {
  ElMessageBox.confirm(t('delEmailConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    if (emailStore.contentData.delType === 'logic') {
      emailDelete(email.emailId, shouldExpandThread.value).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = affectedThreadIds.value
        emailStore.trashScroll?.refreshList?.();
      })
    } else {
      allEmailDelete(email.emailId).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = [email.emailId]
      })
    }

    router.back()
  }).catch(() => {})
}
</script>
<style scoped lang="scss">
.box {
  height: 100%;
  overflow: hidden;
}

.header-actions {
  padding: 5px 12px;
  display: flex;
  align-items: center;
  gap: 6px;
  box-shadow: var(--header-actions-border);
  font-size: 18px;
}


.scrollbar {
  height: calc(100% - 44px);
  width: 100%;
}

.container {
  font-size: 14px;
  padding-left: 20px;
  padding-right: 20px;
  padding-top: 10px;
  padding-bottom: 24px;
  @media (max-width: 1023px) {
    padding-left: 15px;
    padding-right: 15px;
  }

  .email-title-row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }

  .email-title {
    font-size: 20px;
    font-weight: bold;
  }

  .thread-pill {
    font-size: 12px;
    font-weight: 500;
    padding: 2px 8px;
    border-radius: 10px;
    background: var(--el-fill-color-dark);
    color: var(--el-text-color-secondary);
  }

  .thread-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .thread-card {
    border: 1px solid var(--el-border-color-light);
    border-radius: 6px;
    background: var(--el-bg-color);
    overflow: hidden;
  }

  .thread-card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    cursor: pointer;
    background: var(--el-fill-color-lighter);
    user-select: none;
    transition: background-color 0.15s ease;

    &:hover {
      background: var(--el-fill-color-light);
    }
  }

  .thread-header-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1;
  }

  .thread-sender {
    font-weight: 600;
    color: var(--el-text-color-primary);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .thread-preview {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .thread-header-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .thread-date {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }

  .thread-chevron {
    color: var(--el-text-color-secondary);
  }

  .thread-card-body {
    padding: 14px 16px 4px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .htm-scrollbar {
  }

  .content {
    display: flex;
    flex-direction: column;

    .att {
      margin-top: 30px;
      margin-bottom: 30px;
      border: 1px solid var(--light-border-color);
      padding: 14px;
      border-radius: 6px;
      width: fit-content;
      .att-box {
        min-width: min(410px,calc(100vw - 60px));
        max-width: 600px;
        display: grid;
        gap: 12px;
        grid-template-rows: 1fr;
      }

      .att-title {
        margin-bottom: 8px;
        display: flex;
        justify-content: space-between;
        span:first-child {
          font-weight: bold;
        }
      }

      .att-item {
        cursor: pointer;
        div {
          align-self: center;
        }
        background: var(--light-ill);
        padding: 5px 7px;
        border-radius: 4px;
        align-self: start;
        display: grid;
        grid-template-columns: auto 1fr auto auto;
        .att-icon {
          display: grid;
        }

        .att-size {
          color: var(--secondary-text-color);
        }

        .att-name {
          margin-left: 8px;
          margin-right: 8px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          word-break: break-all;
        }

        .att-image {
          width: 60px;
          height: 60px;
          object-fit: contain;
        }

        .opt-icon {
          padding-left: 10px;
          color: var(--secondary-text-color);
          align-items: center;
          display: flex;
          gap: 8px;
          cursor: pointer;
          a {
            color: var(--secondary-text-color);
            align-items: center;
            display: flex;
          }
        }
      }
    }

    .email-info {

      border-bottom: 1px solid var(--light-border-color);
      margin-bottom: 20px;
      padding-bottom: 8px;
      @media (max-width: 1024px) {
        margin-bottom: 15px;
      }
      .date {
        color: var(--regular-text-color);
        margin-bottom: 6px;
      }

      .email-msg {
        max-width: 400px;
        width: fit-content;
        margin-bottom: 15px;
      }

      .send {
        display: flex;
        margin-bottom: 6px;

        .send-name {
          color: var(--regular-text-color);
          display: flex;
          flex-wrap: wrap;
        }

        .send-name-title {
          padding-right: 5px;
        }
      }

      .receive {
        margin-bottom: 6px;
        display: flex;
        .receive-email {
          max-width: 700px;
          word-break: break-word;
        }
        span:nth-child(2) {
          color: var(--regular-text-color);
        }
      }

      .send-source {
        white-space: nowrap;
        font-weight: bold;
        padding-right: 10px;
      }

      .source {
        white-space: nowrap;
        font-weight: bold;
        padding-right: 10px;
      }
    }
  }
}

.shadow-html::after  {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--message-block-color);
  pointer-events: none;
}

.email-text {
  font-family: inherit;
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
}

.bottom-distance {
  margin-bottom: 30px;
}

.reader-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
}

.reader-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.reader-labels-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 12px 0;
}

.reader-label-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
}

.reader-label-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 0;
  opacity: 0.75;

  &:hover {
    opacity: 1;
    background: rgba(0, 0, 0, 0.08);
  }
}

.mobile-overflow-item {
  display: none;
}

@media (max-width: 767px) {
  .desktop-only-action {
    display: none !important;
  }

  .mobile-overflow-item {
    display: flex;
  }
}

</style>
