<template>
  <el-scrollbar class="scroll" :class="{ 'is-collapsed': props.collapsed }">
    <div>
      <div class="title" :title="settingStore.settings.title">
        <Icon icon="mdi:email-outline" width="24" height="24" />
        <div class="title-label">{{settingStore.settings.title}}</div>
      </div>
      <div v-perm="'email:send'" class="compose-wrap">
        <el-button type="primary" class="compose-btn" :title="$t('compose')" :aria-label="$t('compose')" @click="openSend">
          <Icon icon="material-symbols:edit-outline-sharp" width="18" height="18" class="compose-icon" />
          <span class="compose-label">{{ $t('compose') }}</span>
        </el-button>
      </div>
      <el-menu :collapse="false" text-color="rgba(255, 255, 255, 0.7)" active-text-color="#ffffff" style="margin-top: 8px">
        <el-menu-item @click="router.push({name: 'email'})" index="email"
                      :class="route.meta.name === 'email' ? 'choose-item' : ''">
          <Icon icon="hugeicons:mailbox-01" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('inbox')}}</span>
          <span v-if="emailStore.inboxUnreadCount > 0" class="menu-unread-badge">{{ emailStore.inboxUnreadCount }}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'send'})" index="send" v-perm="'email:send'"
                      :class="route.meta.name === 'send' ? 'choose-item' : ''">
          <Icon icon="cil:send" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('sent')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'draft'})" index="draft" v-perm="'email:send'"
                      :class="route.meta.name === 'draft' ? 'choose-item' : ''">
          <Icon icon="ep:document" width="19" height="19" />
          <span class="menu-name" style="margin-left: 22px">{{$t('drafts')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'scheduled'})" index="scheduled" v-perm="'email:send'"
                      :class="route.meta.name === 'scheduled' ? 'choose-item' : ''">
          <Icon icon="mdi:clock-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('scheduled')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'star'})" index="star"
                      :class="route.meta.name === 'star' ? 'choose-item' : ''">
          <Icon icon="solar:star-line-duotone" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('starred')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'snoozed'})" index="snoozed"
                      :class="route.meta.name === 'snoozed' ? 'choose-item' : ''">
          <Icon icon="mdi:clock-alert-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('snoozed')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'archive'})" index="archive"
                      :class="route.meta.name === 'archive' ? 'choose-item' : ''">
          <Icon icon="mdi:archive-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('archive')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'spam'})" index="spam"
                      :class="route.meta.name === 'spam' ? 'choose-item' : ''">
          <Icon icon="mdi:alert-octagon-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('spam')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'trash'})" index="trash"
                      :class="route.meta.name === 'trash' ? 'choose-item' : ''">
          <Icon icon="mdi:trash-can-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('trash')}}</span>
        </el-menu-item>

        <!-- Labels section -->
        <div class="labels-section">
          <div class="labels-header">
            <span class="labels-title">{{ $t('labels') }}</span>
            <button
                type="button"
                class="label-add-btn"
                :title="$t('createLabel')"
                :aria-label="$t('createLabel')"
                @click="openCreateLabel"
            >
              <Icon icon="material-symbols:add-rounded" width="16" height="16" />
            </button>
          </div>
          <div v-if="labelStore.labels.length > 0" class="labels-list">
            <div
                v-for="lbl in labelStore.labels"
                :key="lbl.labelId"
                class="label-row"
                :class="{ 'choose-item': isLabelActive(lbl.labelId) }"
                @click="openLabel(lbl.labelId)"
            >
              <span class="label-dot" :style="{ backgroundColor: getLabelDotColor(lbl.color) }" />
              <span class="label-name" :title="lbl.name">{{ lbl.name }}</span>
              <span v-if="lbl.unreadCount > 0" class="label-unread">{{ lbl.unreadCount }}</span>
              <el-dropdown trigger="click" @command="cmd => handleLabelMenu(cmd, lbl)" @click.stop>
                <button
                    type="button"
                    class="label-more-btn"
                    :title="$t('moreActions')"
                    :aria-label="$t('moreActions')"
                    @click.stop
                >
                  <Icon icon="mdi:dots-horizontal" width="15" height="15" />
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="edit">{{ $t('renameOrColor') }}</el-dropdown-item>
                    <el-dropdown-item divided command="delete">{{ $t('delete') }}</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>
        </div>

        <el-menu-item @click="router.push({name: 'contacts'})" index="contacts"
                      :class="route.meta.name === 'contacts' ? 'choose-item' : ''">
          <Icon icon="mdi:account-box-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('contacts')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'setting'})" index="setting"
                      :class="route.meta.name === 'setting' ? 'choose-item' : ''">
          <Icon icon="fluent:settings-48-regular" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('settings')}}</span>
        </el-menu-item>
        <div class="manage-title" v-perm="['all-email:query','user:query','role:query','setting:query','analysis:query','reg-key:query','audit:view']">
          <div>{{$t('manage')}}</div>
        </div>
        <el-menu-item @click="router.push({name: 'analysis'})" index="analysis" v-perm="'analysis:query'"
                      :class="route.meta.name === 'analysis' ? 'choose-item' : ''">
          <Icon icon="fluent:data-pie-20-regular" width="24" height="24" />
          <span class="menu-name" style="margin-left: 18px">{{$t('analytics')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'user'})" index="setting" v-perm="'user:query'"
                      :class="route.meta.name === 'user' ? 'choose-item' : ''">
          <Icon icon="si:user-alt-2-line" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('allUsers')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'all-email'})" index="all-email" v-perm="'all-email:query'"
                      :class="route.meta.name === 'all-email' ? 'choose-item' : ''">
          <Icon icon="fluent:mail-list-28-regular" width="22" height="22" />
          <span class="menu-name" style="margin-left: 20px">{{$t('allMail')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'role'})" index="setting" v-perm="'role:query'"
                      :class="route.meta.name === 'role' ? 'choose-item' : ''">
          <Icon icon="fluent:lock-closed-16-regular" width="22" height="22" />
          <span class="menu-name" style="margin-left: 20px">{{$t('permissions')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'reg-key'})" index="reg-key" v-perm="'reg-key:query'"
                      :class="route.meta.name === 'reg-key' ? 'choose-item' : ''">
          <Icon icon="fluent:fingerprint-20-filled" width="22" height="22" />
          <span class="menu-name" style="margin-left: 20px">{{$t('inviteCode')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'audit-log'})" index="audit-log" v-perm="'audit:view'"
                      :class="route.meta.name === 'audit-log' ? 'choose-item' : ''">
          <Icon icon="mdi:clipboard-text-clock-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('auditLog')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'sys-setting'})" index="sys-setting" v-perm="'setting:query'"
                      :class="route.meta.name === 'sys-setting' ? 'choose-item' : ''">
          <Icon icon="eos-icons:system-ok-outlined" width="18" height="18" style="margin-left: 2px" />
          <span class="menu-name" style="margin-left: 22px">{{$t('SystemSettings')}}</span>
        </el-menu-item>
      </el-menu>

      <div class="storage-meter">
        <div class="storage-meter-head">
          <span class="storage-meter-label">{{ $t('storageUsage') }}</span>
          <span class="storage-meter-value" :class="{ 'is-warn': storagePercent >= 90 && storagePercent < 100, 'is-full': storagePercent >= 100 }">
            {{ storageSummaryText }}
          </span>
        </div>
        <div v-if="storageLimitBytes > 0" class="storage-bar-track">
          <div
              class="storage-bar-fill"
              :class="{ 'is-warn': storagePercent >= 90 && storagePercent < 100, 'is-full': storagePercent >= 100 }"
              :style="{ width: Math.min(100, storagePercent) + '%' }"
          />
        </div>
        <div v-if="storageLimitBytes > 0 && storagePercent >= 90" class="storage-warn-note" :class="{ 'is-full': storagePercent >= 100 }">
          {{ storagePercent >= 100 ? $t('storageFullWarn') : $t('storageNearFullWarn') }}
        </div>
      </div>
    </div>
  </el-scrollbar>

  <el-dialog
      v-model="labelDialogVisible"
      :title="labelDialogMode === 'create' ? $t('createLabel') : $t('editLabel')"
      class="label-edit-dialog"
      append-to-body
  >
    <div class="label-dialog-body">
      <el-input
          v-model="labelForm.name"
          :maxlength="40"
          show-word-limit
          :placeholder="$t('labelNamePlaceholder')"
          @keyup.enter="submitLabelDialog"
      />
      <div class="label-color-section">
        <span class="label-color-title">{{ $t('labelColor') }}</span>
        <div class="label-color-swatches">
          <button
              v-for="c in LABEL_COLORS"
              :key="c"
              type="button"
              class="label-swatch-btn"
              :class="{ 'is-active': labelForm.color === c }"
              :style="{ backgroundColor: getLabelDotColor(c) }"
              :aria-label="c"
              @click="labelForm.color = c"
          />
        </div>
      </div>
      <div class="label-dialog-footer">
        <el-button size="small" @click="labelDialogVisible = false">{{ $t('cancel') }}</el-button>
        <el-button size="small" type="primary" :loading="labelSaving" @click="submitLabelDialog">{{ $t('save') }}</el-button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import router from "@/router/index.js";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import {Icon} from "@iconify/vue";
import {useSettingStore} from "@/store/setting.js";
import {useUiStore} from "@/store/ui.js";
import {useEmailStore} from "@/store/email.js";
import {useUserStore} from "@/store/user.js";
import {LABEL_COLORS, getLabelDotColor, useLabelStore} from "@/store/label.js";
import {labelAdd, labelDelete, labelSet} from "@/request/label.js";
import {formatBytes} from "@/utils/file-utils.js";

const props = defineProps({
  collapsed: {
    type: Boolean,
    default: false
  }
});

const { t } = useI18n();
const settingStore = useSettingStore();
const uiStore = useUiStore();
const emailStore = useEmailStore();
const userStore = useUserStore();
const labelStore = useLabelStore();
const route = useRoute();

const storageUsedBytes = computed(() => Number(userStore.user.storageUsed || 0));
const storageLimitMb = computed(() => Number(userStore.user.storageLimit || userStore.user.role?.storageLimit || 0));
const storageLimitBytes = computed(() => storageLimitMb.value > 0 ? storageLimitMb.value * 1024 * 1024 : 0);
const storagePercent = computed(() => {
  if (storageLimitBytes.value <= 0) return 0;
  return Math.round((storageUsedBytes.value / storageLimitBytes.value) * 100);
});
const storageSummaryText = computed(() => {
  const used = formatBytes(storageUsedBytes.value);
  if (storageLimitBytes.value > 0) {
    return `${used} / ${formatBytes(storageLimitBytes.value)}`;
  }
  return `${used} / ${t('unlimited')}`;
});

const labelDialogVisible = ref(false);
const labelDialogMode = ref('create');
const labelSaving = ref(false);
const labelForm = reactive({
  labelId: null,
  name: '',
  color: 'blue'
});

onMounted(() => {
  labelStore.refreshLabels();
});

function openSend() {
  uiStore.writerRef?.open();
}

function isLabelActive(id) {
  return route.name === 'label' && Number(route.params.labelId) === Number(id);
}

function openLabel(id) {
  router.push({ name: 'label', params: { labelId: id } });
  if (window.innerWidth < 992) {
    uiStore.asideShow = false;
  }
}

function openCreateLabel() {
  if (labelStore.labels.length >= 50) {
    ElMessage({ message: t('labelLimitMsg'), type: 'error', plain: true });
    return;
  }
  labelDialogMode.value = 'create';
  labelForm.labelId = null;
  labelForm.name = '';
  labelForm.color = 'blue';
  labelDialogVisible.value = true;
}

function handleLabelMenu(cmd, lbl) {
  if (cmd === 'edit') {
    labelDialogMode.value = 'edit';
    labelForm.labelId = lbl.labelId;
    labelForm.name = lbl.name;
    labelForm.color = lbl.color || 'gray';
    labelDialogVisible.value = true;
    return;
  }
  if (cmd === 'delete') {
    ElMessageBox.confirm(t('deleteLabelConfirm', { name: lbl.name }), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    }).then(async () => {
      await labelDelete(lbl.labelId);
      await labelStore.refreshLabels();
      if (isLabelActive(lbl.labelId)) {
        router.push({ name: 'email' });
      }
      emailStore.emailScroll?.refreshList?.();
      ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true });
    }).catch(() => {});
  }
}

async function submitLabelDialog() {
  const name = labelForm.name.trim();
  if (!name) {
    ElMessage({ message: t('emptyLabelNameMsg'), type: 'error', plain: true });
    return;
  }
  if (name.length > 40) {
    ElMessage({ message: t('labelNameTooLongMsg'), type: 'error', plain: true });
    return;
  }
  labelSaving.value = true;
  try {
    if (labelDialogMode.value === 'create') {
      await labelAdd({ name, color: labelForm.color });
    } else {
      await labelSet({ labelId: labelForm.labelId, name, color: labelForm.color });
    }
    await labelStore.refreshLabels();
    emailStore.emailScroll?.refreshList?.();
    emailStore.labelScroll?.refreshList?.();
    labelDialogVisible.value = false;
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true });
  } finally {
    labelSaving.value = false;
  }
}

</script>

<style lang="scss" scoped>

.title {
  margin: 0;
  height: 56px;
  display: flex;
  position: relative;
  font-size: 15px;
  font-weight: 600;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  color: var(--laca-chrome-fg-active);
  background: transparent;
  border-bottom: 1px solid var(--laca-chrome-divider);
  max-width: 260px;
  padding: 0 20px;
  > div {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    max-width: calc(260px - 40px - 34px);
  }

  :deep(.el-icon) {
    flex-shrink: 0;
    font-size: 20px;
  }

  .user-right-icon {
    align-self: center;
    position: absolute;
    font-size: 12px;
    right: 8px;
    color: var(--laca-chrome-fg-active);
  }

}

.compose-wrap {
  padding: 12px 10px 4px;
  @media (max-width: 991px) {
    display: none;
  }
}

.compose-btn {
  width: 100%;
  height: 38px;
  border-radius: 6px;
  font-weight: 600;
  --el-button-bg-color: var(--laca-chrome-fg-active);
  --el-button-border-color: var(--laca-chrome-fg-active);
  --el-button-text-color: var(--laca-chrome-bg);
  --el-button-hover-bg-color: var(--laca-chrome-fg-active);
  --el-button-hover-border-color: var(--laca-chrome-fg-active);
  --el-button-hover-text-color: var(--laca-chrome-bg);
  --el-button-active-bg-color: var(--laca-chrome-fg-active);
  --el-button-active-border-color: var(--laca-chrome-fg-active);
  --el-button-active-text-color: var(--laca-chrome-bg);

  &:hover {
    opacity: 0.9;
  }
}

.compose-icon {
  margin-right: 8px;
  flex-shrink: 0;
}


.manage-title {
  margin: 16px 0 4px;
  padding-left: 20px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--laca-chrome-label);
}

.el-menu-item {
  margin: 2px 10px !important;
  border-radius: 4px;
  height: 36px;
  padding: 10px !important;
  font-weight: 400;
  transition: background-color 0.15s ease, color 0.15s ease;
}

/* Mục đang chọn: nền đậm hơn nền rê + chữ trắng đậm vừa */
.choose-item {
  font-weight: 500;
  color: var(--laca-chrome-fg-active) !important;
  background: rgba(255, 255, 255, 0.1) !important;
}

@media (hover: hover) {
  .el-menu-item:not(.choose-item):hover {
    color: var(--laca-chrome-fg-active) !important;
    background: rgba(255, 255, 255, 0.05) !important;
  }
}

.menu-name {
  user-select: none;
}


:deep(.el-scrollbar__wrap--hidden-default ) {
  background: var(--aside-backgound) !important;
}

:deep(.el-menu-item) {
  background: var(--aside-backgound);
}

:deep(.el-menu) {
  background: var(--aside-backgound);
}

.el-menu {
  border-right: 0;
  width: 260px;
}

:deep(.el-divider__text) {
  background: var(--aside-backgound);
  color: var(--laca-chrome-fg-active);
}

.scroll {
  border-right: 1px solid var(--laca-chrome-divider);
}

.labels-section {
  margin: 12px 0 6px;
}

.labels-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px 4px 20px;
}

.labels-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--laca-chrome-label);
  user-select: none;
}

.label-add-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  cursor: pointer;

  &:hover {
    color: var(--laca-chrome-fg-active);
    background: rgba(255, 255, 255, 0.1);
  }
}

.labels-list {
  max-height: 220px;
  overflow-y: auto;
  padding: 0 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.label-row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 34px;
  padding: 0 8px 0 10px;
  border-radius: 4px;
  cursor: pointer;
  color: rgba(255, 255, 255, 0.78);
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    color: var(--laca-chrome-fg-active);
    background: rgba(255, 255, 255, 0.06);
  }
}

.label-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.28);
}

.label-name {
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
  user-select: none;
}

.label-unread {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.75);
  flex-shrink: 0;
}

.label-more-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: rgba(255, 255, 255, 0.65);
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    color: #ffffff;
    background: rgba(255, 255, 255, 0.14);
  }
}

.label-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.label-color-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.label-color-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.label-color-swatches {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.label-swatch-btn {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid var(--el-border-color);
  padding: 0;
  cursor: pointer;

  &.is-active {
    border: 2px solid var(--el-text-color-primary);
    box-shadow: 0 0 0 2px var(--el-bg-color) inset;
    transform: scale(1.1);
  }
}

.label-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.storage-meter {
  margin: 14px 12px 16px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--laca-chrome-divider);
  background: rgba(255, 255, 255, 0.04);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.storage-meter-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
}

.storage-meter-label {
  color: var(--laca-chrome-label);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.storage-meter-value {
  color: rgba(255, 255, 255, 0.85);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;

  &.is-warn {
    color: var(--el-color-warning);
    font-weight: 600;
  }

  &.is-full {
    color: var(--el-color-danger);
    font-weight: 600;
  }
}

.storage-bar-track {
  width: 100%;
  height: 4px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}

.storage-bar-fill {
  height: 100%;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.85);
  transition: width 0.25s ease;

  &.is-warn {
    background: var(--el-color-warning);
  }

  &.is-full {
    background: var(--el-color-danger);
  }
}

.storage-warn-note {
  font-size: 11px;
  color: var(--el-color-warning);
  line-height: 1.3;

  &.is-full {
    color: var(--el-color-danger);
  }
}

.menu-unread-badge {
  margin-left: auto;
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
  line-height: 16px;
}

.scroll.is-collapsed {
  width: 64px !important;

  .title {
    justify-content: center;
    padding: 0;
  }

  .title-label,
  .compose-label,
  .menu-name,
  .menu-unread-badge,
  .labels-section,
  .manage-title,
  .storage-meter {
    display: none !important;
  }

  .compose-wrap {
    padding: 0 10px 8px;
  }

  .compose-btn {
    padding: 0 !important;
    width: 44px;
    height: 44px;
    justify-content: center;
  }

  :deep(.el-menu-item) {
    justify-content: center;
    padding: 0 !important;
  }
}

</style>

<style lang="scss">
.label-edit-dialog {
  width: min(360px, calc(100vw - 24px)) !important;
}
</style>
