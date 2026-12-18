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
          </div>
        </div>

        <!-- Card 1b: Security (Password, 2FA, Sessions, Activity) -->
        <SecurityCard ref="securityCardRef" />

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
            <div class="setting-row">
              <div class="row-label">{{ $t('undoSendLabel') }}</div>
              <div class="row-value">
                <el-select
                    v-model="undoSendSeconds"
                    class="language-select"
                    :disabled="prefsExtraLoading"
                    @change="changeUndoSendSeconds"
                >
                  <el-option :label="$t('undoSendOff')" :value="0" />
                  <el-option :label="$t('undoSendSec', { n: 5 })" :value="5" />
                  <el-option :label="$t('undoSendSec', { n: 10 })" :value="10" />
                  <el-option :label="$t('undoSendSec', { n: 20 })" :value="20" />
                  <el-option :label="$t('undoSendSec', { n: 30 })" :value="30" />
                </el-select>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('autoAddContactsLabel') }}</div>
              <div class="row-value pref-toggle-row">
                <el-switch
                    v-model="autoAddContacts"
                    :active-value="1"
                    :inactive-value="0"
                    :loading="prefsExtraLoading"
                    @change="changeAutoAddContacts"
                />
                <span class="pref-desc">{{ $t('autoAddContactsDesc') }}</span>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('keyboardShortcutsLabel') }}</div>
              <div class="row-value pref-toggle-row">
                <el-switch
                    v-model="keyboardShortcuts"
                    :active-value="1"
                    :inactive-value="0"
                    :loading="prefsExtraLoading"
                    @change="changeKeyboardShortcuts"
                />
                <span class="pref-desc">{{ $t('keyboardShortcutsDesc') }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 3: Gmail-style Email Signatures -->
        <div class="settings-card">
          <div class="card-title">{{ $t('emailSignature') }}</div>
          <div class="card-content">
            <div class="sig-manager">
              <div class="sig-list-col">
                <div class="sig-list" v-if="signatures.length > 0">
                  <div
                      v-for="sig in signatures"
                      :key="sig.signatureId"
                      class="sig-list-item"
                      :class="{ 'is-active': selectedSignatureId === sig.signatureId }"
                      @click="selectSignature(sig)"
                  >
                    <span class="sig-item-name" :title="sig.name">{{ sig.name }}</span>
                    <div class="sig-item-actions" @click.stop>
                      <el-tooltip :content="$t('rename')" placement="top" :show-after="300">
                        <button
                            type="button"
                            class="icon-btn sig-action-btn"
                            :aria-label="$t('rename')"
                            @click="openRenameSignature(sig)"
                        >
                          <Icon icon="lsicon:edit-outline" width="15" height="15" />
                        </button>
                      </el-tooltip>
                      <el-tooltip :content="$t('delete')" placement="top" :show-after="300">
                        <button
                            type="button"
                            class="icon-btn sig-action-btn"
                            :aria-label="$t('delete')"
                            @click="confirmDeleteSignature(sig)"
                        >
                          <Icon icon="uiw:delete" width="14" height="14" />
                        </button>
                      </el-tooltip>
                    </div>
                  </div>
                </div>
                <div v-else class="sig-empty-hint">{{ $t('noSignaturesYet') }}</div>
                <div class="sig-create-actions">
                  <el-button size="small" class="sig-create-btn" @click="openCreateSignature">
                    <Icon icon="material-symbols:add-rounded" width="16" height="16" style="margin-right: 4px" />
                    <span>{{ $t('createSignature') }}</span>
                  </el-button>
                  <el-button size="small" class="sig-create-btn" @click="openCreateFromTemplate">
                    <Icon icon="mdi:card-account-details-outline" width="15" height="15" style="margin-right: 4px" />
                    <span>{{ $t('createFromTemplate') }}</span>
                  </el-button>
                </div>
              </div>

              <div class="sig-editor-col">
                <template v-if="activeSignature">
                  <div class="sig-editor-box">
                    <tinyEditor
                        ref="sigEditorRef"
                        editor-id="setting-signature-editor"
                        :def-value="sigEditorDefValue"
                        :compact="true"
                        :inline-base64-image="true"
                        height="220px"
                        @change="onSigEditorChange"
                    />
                  </div>
                  <div class="sig-editor-footer">
                    <span class="sig-byte-counter" :class="{ 'is-over': signatureBytes > MAX_SIG_BYTES }">
                      {{ formatSigKb(signatureBytes) }} / 200 KB
                    </span>
                    <div class="sig-footer-actions">
                      <el-button v-if="activeSignatureHasTemplate" size="small" @click="openEditWithTemplate">
                        {{ $t('editWithTemplate') }}
                      </el-button>
                      <el-button size="small" @click="showSigPreview = !showSigPreview">
                        {{ showSigPreview ? $t('hidePreview') : $t('preview') }}
                      </el-button>
                      <el-button size="small" type="primary" :loading="signatureLoading" @click="saveActiveSignature">
                        {{ $t('save') }}
                      </el-button>
                    </div>
                  </div>
                  <div v-if="showSigPreview" class="sig-preview-box">
                    <div class="sig-preview-label">{{ $t('signaturePreview') }}</div>
                    <ShadowHtml v-if="sanitizedPreviewHtml" :html="sanitizedPreviewHtml" />
                    <div v-else class="sig-empty-hint">{{ $t('emptySignaturePreview') }}</div>
                  </div>
                </template>
                <div v-else class="sig-editor-placeholder">
                  {{ $t('selectOrCreateSignature') }}
                </div>
              </div>
            </div>

            <div class="sig-defaults-section" v-if="signatureAccounts.length > 0">
              <div class="sig-defaults-title">{{ $t('signatureDefaults') }}</div>
              <div class="sig-defaults-list">
                <div v-for="acc in signatureAccounts" :key="acc.accountId" class="sig-default-row">
                  <div class="sig-default-email" :title="acc.email">{{ acc.email }}</div>
                  <div class="sig-default-selects">
                    <div class="sig-default-field">
                      <span class="sig-default-label">{{ $t('forNewEmails') }}</span>
                      <el-select
                          :model-value="acc.sigNewId || 0"
                          size="small"
                          class="sig-default-select"
                          @change="val => onDefaultSigChange(acc, 'sigNewId', val)"
                      >
                        <el-option :label="$t('noSignature')" :value="0" />
                        <el-option
                            v-for="sig in signatures"
                            :key="sig.signatureId"
                            :label="sig.name"
                            :value="sig.signatureId"
                        />
                      </el-select>
                    </div>
                    <div class="sig-default-field">
                      <span class="sig-default-label">{{ $t('forRepliesForwards') }}</span>
                      <el-select
                          :model-value="acc.sigReplyId || 0"
                          size="small"
                          class="sig-default-select"
                          @change="val => onDefaultSigChange(acc, 'sigReplyId', val)"
                      >
                        <el-option :label="$t('noSignature')" :value="0" />
                        <el-option
                            v-for="sig in signatures"
                            :key="sig.signatureId"
                            :label="sig.name"
                            :value="sig.signatureId"
                        />
                      </el-select>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 3b: Quick Reply Templates -->
        <ReplyTemplatesCard />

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

        <!-- Card 6: Filter Rules -->
        <div class="settings-card">
          <div class="card-title card-title-flex">
            <span>{{ $t('filterRules') }}</span>
            <el-button size="small" @click="openCreateFilterRule">
              <Icon icon="material-symbols:add-rounded" width="16" height="16" style="margin-right: 4px" />
              <span>{{ $t('addFilterRule') }}</span>
            </el-button>
          </div>
          <div class="card-content">
            <div v-if="filterRules.length === 0" class="block-empty">
              {{ $t('noFilterRules') }}
            </div>
            <div v-else class="fr-list">
              <div v-for="(rule, idx) in filterRules" :key="rule.ruleId" class="fr-row">
                <div class="fr-row-main">
                  <el-switch
                      :model-value="rule.enabled"
                      :active-value="1"
                      :inactive-value="0"
                      size="small"
                      @change="val => toggleFilterRule(rule, val)"
                  />
                  <div class="fr-row-info">
                    <div class="fr-row-name" :title="rule.name">{{ rule.name }}</div>
                    <div class="fr-row-summary">{{ summarizeFilterRule(rule) }}</div>
                  </div>
                </div>
                <div class="fr-row-actions">
                  <el-tooltip :content="$t('moveUp')" placement="top" :show-after="300">
                    <button
                        type="button"
                        class="icon-btn sig-action-btn"
                        :disabled="idx === 0"
                        :aria-label="$t('moveUp')"
                        @click="moveFilterRule(idx, -1)"
                    >
                      <Icon icon="mdi:arrow-up" width="15" height="15" />
                    </button>
                  </el-tooltip>
                  <el-tooltip :content="$t('moveDown')" placement="top" :show-after="300">
                    <button
                        type="button"
                        class="icon-btn sig-action-btn"
                        :disabled="idx === filterRules.length - 1"
                        :aria-label="$t('moveDown')"
                        @click="moveFilterRule(idx, 1)"
                    >
                      <Icon icon="mdi:arrow-down" width="15" height="15" />
                    </button>
                  </el-tooltip>
                  <el-tooltip :content="$t('edit')" placement="top" :show-after="300">
                    <button
                        type="button"
                        class="icon-btn sig-action-btn"
                        :aria-label="$t('edit')"
                        @click="openEditFilterRule(rule)"
                    >
                      <Icon icon="lsicon:edit-outline" width="15" height="15" />
                    </button>
                  </el-tooltip>
                  <el-tooltip :content="$t('delete')" placement="top" :show-after="300">
                    <button
                        type="button"
                        class="icon-btn sig-action-btn"
                        :aria-label="$t('delete')"
                        @click="confirmDeleteFilterRule(rule)"
                    >
                      <Icon icon="uiw:delete" width="14" height="14" />
                    </button>
                  </el-tooltip>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 6b: Install App (PWA) — hidden when already running standalone -->
        <div v-if="canShowInstallCard" class="settings-card">
          <div class="card-title">{{ $t('pwaInstallTitle') }}</div>
          <div class="card-content">
            <div class="setting-row">
              <div class="row-label">{{ $t('pwaInstallAppLabel') }}</div>
              <div class="row-value">
                <div v-if="canPromptInstall" class="pwa-install-row">
                  <el-button size="small" type="primary" @click="handleInstallApp">
                    <Icon icon="mdi:cellphone-arrow-down" width="15" height="15" style="margin-right: 4px" />
                    <span>{{ $t('pwaInstallBtn') }}</span>
                  </el-button>
                  <span class="pref-desc">{{ $t('pwaInstallDesc') }}</span>
                </div>
                <div v-else-if="isIos" class="pwa-ios-guide-box">
                  <div class="pwa-ios-guide-line">
                    <span>{{ $t('pwaIosGuidePrefix') }}</span>
                    <Icon icon="ion:share-outline" width="16" height="16" class="pwa-ios-share-icon" />
                    <span>{{ $t('pwaIosGuideSuffix') }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 7: Notifications (Web Push) — hidden when server has no VAPID keys -->
        <div v-if="pushConfigState.enabled" class="settings-card">
          <div class="card-title">{{ $t('notificationsSection') }}</div>
          <div class="card-content">
            <div class="setting-row">
              <div class="row-label">{{ $t('pushEnableDevice') }}</div>
              <div class="row-value pref-toggle-row">
                <template v-if="isIosUnsupportedPush">
                  <span class="pref-desc push-blocked-text">{{ $t('pushIosUnsupportedDesc') }}</span>
                </template>
                <template v-else-if="isIosNeedsInstallForPush">
                  <div class="pwa-ios-guide-box">
                    <div class="pwa-ios-guide-title">{{ $t('pushIosInstallRequired') }}</div>
                    <div class="pwa-ios-guide-line">
                      <span>{{ $t('pwaIosGuidePrefix') }}</span>
                      <Icon icon="ion:share-outline" width="16" height="16" class="pwa-ios-share-icon" />
                      <span>{{ $t('pwaIosGuideSuffix') }}</span>
                    </div>
                  </div>
                </template>
                <template v-else>
                  <el-switch
                      v-model="pushDeviceEnabled"
                      :loading="pushToggleLoading"
                      :disabled="!pushSupported || pushPermission === 'denied'"
                      @change="handlePushToggle"
                  />
                  <span v-if="!pushSupported" class="pref-desc">{{ $t('pushUnsupportedDesc') }}</span>
                  <span v-else-if="pushPermission === 'denied'" class="pref-desc push-blocked-text">{{ $t('pushBlockedDesc') }}</span>
                  <span v-else class="pref-desc">{{ $t('pushDeviceDesc') }}</span>
                </template>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('pushHideContentLabel') }}</div>
              <div class="row-value pref-toggle-row">
                <el-switch
                    v-model="pushHideContent"
                    :active-value="1"
                    :inactive-value="0"
                    :loading="pushHideLoading"
                    @change="handlePushHideContentChange"
                />
                <span class="pref-desc">{{ $t('pushHideContentDesc') }}</span>
              </div>
            </div>
            <div class="setting-row">
              <div class="row-label">{{ $t('pushTestLabel') }}</div>
              <div class="row-value">
                <el-button
                    size="small"
                    :loading="pushTestLoading"
                    :disabled="!pushDeviceEnabled"
                    @click="handlePushTest"
                >
                  {{ $t('pushSendTestBtn') }}
                </el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- Card 8: Data & Export -->
        <div class="settings-card">
          <div class="card-title">{{ $t('dataSection') }}</div>
          <div class="card-content">
            <div class="export-row">
              <div class="export-controls">
                <el-select
                    v-model="exportScope"
                    size="small"
                    class="export-scope-select"
                    @change="refreshExportCount"
                >
                  <el-option :label="$t('inbox')" value="folder:inbox" />
                  <el-option :label="$t('sent')" value="folder:sent" />
                  <el-option :label="$t('starred')" value="folder:starred" />
                  <el-option :label="$t('archive')" value="folder:archive" />
                  <el-option :label="$t('spam')" value="folder:spam" />
                  <el-option :label="$t('trash')" value="folder:trash" />
                  <el-option :label="$t('allMail')" value="folder:all" />
                  <el-option
                      v-for="lbl in labelStore.labels"
                      :key="'lbl-' + lbl.labelId"
                      :label="`${$t('labels')}: ${lbl.name}`"
                      :value="'label:' + lbl.labelId"
                  />
                </el-select>
                <el-button
                    size="small"
                    type="primary"
                    :loading="exportLoading"
                    :disabled="exportInfo.total === 0"
                    @click="handleExportMbox"
                >
                  <Icon icon="mdi:download-outline" width="16" height="16" style="margin-right: 4px" />
                  <span>{{ $t('exportEmailsBtn') }}</span>
                </el-button>
              </div>
              <div class="export-meta">
                <span v-if="exportCountLoading">{{ $t('loading') }}</span>
                <span v-else-if="exportInfo.total === 0">{{ $t('exportNoEmails') }}</span>
                <span v-else>{{ $t('exportSummary', { count: exportInfo.total, files: exportInfo.totalPages }) }}</span>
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

    <el-dialog
        v-model="sigNameDialogShow"
        :title="sigNameDialogMode === 'create' ? $t('createSignature') : $t('renameSignature')"
        class="pwd-dialog"
    >
      <div class="update-pwd">
        <el-input
            v-model="sigNameInput"
            :maxlength="50"
            show-word-limit
            :placeholder="$t('signatureNamePlaceholder')"
            @keyup.enter="submitSignatureName"
        />
        <el-button type="primary" :loading="sigNameSaving" @click="submitSignatureName">{{ $t('save') }}</el-button>
      </div>
    </el-dialog>

    <SignatureTemplateDialog ref="sigTemplateDialogRef" @apply="handleTemplateApply" />
    <FilterRuleDialog ref="filterRuleDialogRef" :accounts="signatureAccounts" @save="handleSaveFilterRule" />
  </el-scrollbar>
</template>
<script setup>
import {computed, reactive, ref, defineOptions, onMounted, onActivated, nextTick, watch} from 'vue'
import {Icon} from "@iconify/vue";
import tinyEditor from "@/components/tiny-editor/index.vue";
import ShadowHtml from "@/components/shadow-html/index.vue";
import SignatureTemplateDialog from "@/components/signature-template-dialog/index.vue";
import FilterRuleDialog from "@/components/filter-rule-dialog/index.vue";
import SecurityCard from "@/components/security-card/index.vue";
import ReplyTemplatesCard from "@/components/reply-templates-card/index.vue";
import {parseTemplateJson, serializeTemplateData} from "@/utils/signature-template.js";
import {filterRuleList, filterRuleAdd, filterRuleSet, filterRuleReorder, filterRuleDelete} from "@/request/filter-rule.js";
import {exportCount, downloadMbox} from "@/request/export.js";
import {pushConfig, pushSubscribe, pushUnsubscribe, pushSendTest} from "@/request/push.js";
import {useLabelStore} from "@/store/label.js";
import {resetPassword, userDelete, updatePreferences, blockList, blockAdd, blockDelete, getAutoReply, setAutoReply} from "@/request/my.js";
import {signatureList, signatureAdd, signatureSet, signatureDelete} from "@/request/signature.js";
import {useUserStore} from "@/store/user.js";
import router from "@/router/index.js";
import {accountList, accountSetName, accountSetSignatureDefaults} from "@/request/account.js";
import {useAccountStore} from "@/store/account.js";
import {useI18n} from "vue-i18n";
import {useSettingStore} from "@/store/setting.js";
import {hasPerm} from "@/perm/perm.js";
import {sanitizeSignatureHtml} from "@/utils/sanitize-email.js";
import {
  canShowInstallCard,
  canPromptInstall,
  isIos,
  isIosUnsupportedPush,
  isIosNeedsInstallForPush,
  triggerInstall,
} from "@/utils/pwa.js";

const { t } = useI18n()
const accountStore = useAccountStore()
const settingStore = useSettingStore()
const userStore = useUserStore();
const labelStore = useLabelStore();
const setPwdLoading = ref(false)
const setNameShow = ref(false)
const accountName = ref(null)
const langSelect = ref(settingStore.lang)
const threadMode = ref(userStore.user.threadMode ?? 1)
const threadModeLoading = ref(false)
const undoSendSeconds = ref(Number(userStore.user.undoSendSeconds ?? 10))
const autoAddContacts = ref(Number(userStore.user.autoAddContacts ?? 1))
const keyboardShortcuts = ref(Number(userStore.user.keyboardShortcuts ?? 1))
const prefsExtraLoading = ref(false)
const blockedList = ref([])
const newBlockPattern = ref('')
const blockAddLoading = ref(false)
const MAX_SIG_COUNT = 20
const MAX_SIG_BYTES = 200 * 1024
const textEncoder = new TextEncoder()

const signatureAccounts = ref([])
const signatures = ref([])
const selectedSignatureId = ref(null)
const sigEditorRef = ref(null)
const sigEditorDefValue = ref('')
const editingSignatureContent = ref('')
const sigManualDirty = ref(false)
const signatureLoading = ref(false)
const showSigPreview = ref(false)
const sigNameDialogShow = ref(false)
const sigNameDialogMode = ref('create')
const sigNameTargetId = ref(null)
const sigNameInput = ref('')
const sigNameSaving = ref(false)
const sigTemplateDialogRef = ref(null)
const filterRuleDialogRef = ref(null)
const securityCardRef = ref(null)
const filterRules = ref([])
const MAX_FILTER_RULES = 30
const exportScope = ref('folder:inbox')
const exportLoading = ref(false)
const exportCountLoading = ref(false)
const exportInfo = reactive({ total: 0, totalPages: 0, pageSize: 500 })
const pushSupported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const pushConfigState = reactive({ loaded: false, enabled: false, publicKey: '', subscriptionCount: 0 })
const pushPermission = ref(typeof Notification !== 'undefined' ? Notification.permission : 'default')
const pushDeviceEnabled = ref(false)
const pushCurrentEndpoint = ref('')
const pushToggleLoading = ref(false)
const pushHideContent = ref(userStore.user.pushHideContent ?? 0)
const pushHideLoading = ref(false)
const pushTestLoading = ref(false)
async function handleInstallApp() {
  await triggerInstall()
}
const autoReplyLoading = ref(false)
const autoReplyForm = reactive({
  enabled: 0,
  subject: '',
  body: '',
  start: '',
  end: ''
})

const activeSignature = computed(() =>
  signatures.value.find(s => s.signatureId === selectedSignatureId.value) || null
)

const activeSignatureTemplate = computed(() =>
  activeSignature.value?.templateJson ? parseTemplateJson(activeSignature.value.templateJson) : null
)

const activeSignatureHasTemplate = computed(() => Boolean(activeSignatureTemplate.value))

const signatureBytes = computed(() =>
  textEncoder.encode(String(editingSignatureContent.value || '')).byteLength
)

const sanitizedPreviewHtml = computed(() =>
  sanitizeSignatureHtml(editingSignatureContent.value)
)

defineOptions({
  name: 'setting'
})

function formatSigKb(bytes) {
  return (bytes / 1024).toFixed(1) + ' KB'
}

async function loadSignaturesAndAccounts() {
  try {
    const [sigRows, accRows] = await Promise.all([
      signatureList().catch(() => []),
      hasPerm('account:query') ? accountList(0, 30).catch(() => []) : Promise.resolve([])
    ]);

    signatures.value = Array.isArray(sigRows) ? sigRows : [];

    let list = Array.isArray(accRows) ? accRows : [];
    if (list.length === 0 && userStore.user.account?.accountId) {
      list = [{ ...userStore.user.account }];
    }
    signatureAccounts.value = list;

    if (signatures.value.length > 0) {
      const stillExists = signatures.value.find(s => s.signatureId === selectedSignatureId.value);
      selectSignature(stillExists || signatures.value[0]);
    } else {
      selectedSignatureId.value = null;
      sigEditorDefValue.value = '';
      editingSignatureContent.value = '';
    }
  } catch (e) {
    console.error(e);
  }
}

function selectSignature(sig) {
  selectedSignatureId.value = sig.signatureId;
  const html = sig.content || '';
  sigManualDirty.value = false;
  editingSignatureContent.value = html;
  sigEditorDefValue.value = html;
  nextTick(() => {
    sigEditorRef.value?.setContent?.(html);
  });
}

function onSigEditorChange(content, _text, isProgrammatic = false) {
  editingSignatureContent.value = content || '';
  if (!isProgrammatic) {
    sigManualDirty.value = true;
  }
}

function openCreateSignature() {
  if (signatures.value.length >= MAX_SIG_COUNT) {
    ElMessage({
      message: t('signatureLimitMsg'),
      type: 'error',
      plain: true,
    });
    return;
  }
  sigNameDialogMode.value = 'create';
  sigNameTargetId.value = null;
  sigNameInput.value = '';
  sigNameDialogShow.value = true;
}

function openRenameSignature(sig) {
  sigNameDialogMode.value = 'rename';
  sigNameTargetId.value = sig.signatureId;
  sigNameInput.value = sig.name;
  sigNameDialogShow.value = true;
}

async function submitSignatureName() {
  const name = String(sigNameInput.value || '').trim();
  if (!name) {
    ElMessage({
      message: t('emptySignatureNameMsg'),
      type: 'error',
      plain: true,
    });
    return;
  }
  if (name.length > 50) {
    ElMessage({
      message: t('signatureNameTooLongMsg'),
      type: 'error',
      plain: true,
    });
    return;
  }

  sigNameSaving.value = true;
  try {
    if (sigNameDialogMode.value === 'create') {
      const created = await signatureAdd({ name, content: '' });
      signatures.value.push(created);
      selectSignature(created);
    } else {
      const target = signatures.value.find(s => s.signatureId === sigNameTargetId.value);
      if (target) {
        const content = target.signatureId === selectedSignatureId.value
          ? (sigEditorRef.value?.getContent?.() ?? editingSignatureContent.value)
          : target.content;
        const updated = await signatureSet({ signatureId: target.signatureId, name, content });
        target.name = updated.name;
        target.content = updated.content;
      }
    }
    sigNameDialogShow.value = false;
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    });
  } finally {
    sigNameSaving.value = false;
  }
}

async function saveActiveSignature() {
  if (!activeSignature.value) return;
  const content = sigEditorRef.value?.getContent?.() ?? editingSignatureContent.value;
  editingSignatureContent.value = content;

  if (textEncoder.encode(String(content || '')).byteLength > MAX_SIG_BYTES) {
    ElMessage({
      message: t('signatureTooLargeMsg'),
      type: 'error',
      plain: true,
    });
    return;
  }

  signatureLoading.value = true;
  try {
    const payload = {
      signatureId: activeSignature.value.signatureId,
      name: activeSignature.value.name,
      content
    };
    if (activeSignatureTemplate.value && sigManualDirty.value) {
      payload.templateJson = serializeTemplateData(activeSignatureTemplate.value, true);
    }
    const updated = await signatureSet(payload);
    activeSignature.value.content = updated.content;
    if (updated.templateJson !== undefined) {
      activeSignature.value.templateJson = updated.templateJson;
    }
    sigManualDirty.value = false;
    editingSignatureContent.value = updated.content;
    sigEditorDefValue.value = updated.content;
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    });
  } finally {
    signatureLoading.value = false;
  }
}

function openCreateFromTemplate() {
  if (signatures.value.length >= MAX_SIG_COUNT) {
    ElMessage({
      message: t('signatureLimitMsg'),
      type: 'error',
      plain: true,
    });
    return;
  }
  const defaultEmail = signatureAccounts.value[0]?.email || userStore.user.account?.email || userStore.user.email || '';
  sigTemplateDialogRef.value?.openCreate({ email: defaultEmail });
}

function openEditWithTemplate() {
  if (!activeSignature.value || !activeSignatureTemplate.value) return;
  const defaultEmail = signatureAccounts.value[0]?.email || userStore.user.account?.email || userStore.user.email || '';
  sigTemplateDialogRef.value?.openEdit(activeSignature.value, defaultEmail);
}

async function handleTemplateApply(payload) {
  if (payload.mode === 'create') {
    if (signatures.value.length >= MAX_SIG_COUNT) {
      ElMessage({
        message: t('signatureLimitMsg'),
        type: 'error',
        plain: true,
      });
      return;
    }
    sigTemplateDialogRef.value?.setSaving(true);
    try {
      const created = await signatureAdd({
        name: payload.name,
        content: payload.content,
        templateJson: payload.templateJson
      });
      signatures.value.push(created);
      selectSignature(created);
      sigTemplateDialogRef.value?.close();
      ElMessage({
        message: t('saveSuccessMsg'),
        type: 'success',
        plain: true,
      });
    } finally {
      sigTemplateDialogRef.value?.setSaving(false);
    }
    return;
  }

  const target = signatures.value.find(s => s.signatureId === payload.signatureId);
  if (!target) return;

  const parsedTpl = parseTemplateJson(target.templateJson);
  const hasManualEdits = Boolean(parsedTpl?.manualEdited) || (target.signatureId === selectedSignatureId.value && sigManualDirty.value);

  if (hasManualEdits) {
    try {
      await ElMessageBox.confirm(t('overwriteManualSignatureConfirm'), {
        confirmButtonText: t('confirm'),
        cancelButtonText: t('cancel'),
        type: 'warning'
      });
    } catch (_) {
      return;
    }
  }

  sigTemplateDialogRef.value?.setSaving(true);
  try {
    const updated = await signatureSet({
      signatureId: target.signatureId,
      name: payload.name,
      content: payload.content,
      templateJson: payload.templateJson
    });
    target.name = updated.name;
    target.content = updated.content;
    target.templateJson = updated.templateJson;
    selectSignature(target);
    sigTemplateDialogRef.value?.close();
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    });
  } finally {
    sigTemplateDialogRef.value?.setSaving(false);
  }
}

function confirmDeleteSignature(sig) {
  ElMessageBox.confirm(t('deleteSignatureConfirm', { name: sig.name }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await signatureDelete(sig.signatureId);
    signatures.value = signatures.value.filter(s => s.signatureId !== sig.signatureId);
    signatureAccounts.value.forEach(acc => {
      if (acc.sigNewId === sig.signatureId) acc.sigNewId = 0;
      if (acc.sigReplyId === sig.signatureId) acc.sigReplyId = 0;
    });
    if (userStore.user.account) {
      if (userStore.user.account.sigNewId === sig.signatureId) userStore.user.account.sigNewId = 0;
      if (userStore.user.account.sigReplyId === sig.signatureId) userStore.user.account.sigReplyId = 0;
    }
    if (accountStore.currentAccount) {
      if (accountStore.currentAccount.sigNewId === sig.signatureId) accountStore.currentAccount.sigNewId = 0;
      if (accountStore.currentAccount.sigReplyId === sig.signatureId) accountStore.currentAccount.sigReplyId = 0;
    }
    if (selectedSignatureId.value === sig.signatureId) {
      if (signatures.value.length > 0) {
        selectSignature(signatures.value[0]);
      } else {
        selectedSignatureId.value = null;
        sigEditorDefValue.value = '';
        editingSignatureContent.value = '';
      }
    }
    ElMessage({
      message: t('delSuccessMsg'),
      type: 'success',
      plain: true,
    });
  }).catch(() => {});
}

async function onDefaultSigChange(acc, field, val) {
  const prevNew = acc.sigNewId || 0;
  const prevReply = acc.sigReplyId || 0;
  const nextNew = field === 'sigNewId' ? val : prevNew;
  const nextReply = field === 'sigReplyId' ? val : prevReply;

  acc.sigNewId = nextNew;
  acc.sigReplyId = nextReply;

  try {
    await accountSetSignatureDefaults(acc.accountId, nextNew, nextReply);
    if (userStore.user.account?.accountId === acc.accountId) {
      userStore.user.account.sigNewId = nextNew;
      userStore.user.account.sigReplyId = nextReply;
    }
    if (accountStore.currentAccount?.accountId === acc.accountId) {
      accountStore.currentAccount.sigNewId = nextNew;
      accountStore.currentAccount.sigReplyId = nextReply;
    }
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    });
  } catch (e) {
    acc.sigNewId = prevNew;
    acc.sigReplyId = prevReply;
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

async function loadFilterRules() {
  try {
    filterRules.value = await filterRuleList() || []
  } catch (e) {
    console.error(e)
  }
}

function consumeFilterPrefill() {
  if (labelStore.filterPrefill) {
    const prefill = { ...labelStore.filterPrefill }
    labelStore.filterPrefill = null
    nextTick(() => {
      filterRuleDialogRef.value?.openCreate({
        name: prefill.from ? prefill.from.slice(0, 60) : '',
        match: {
          from: prefill.from || '',
          subject: prefill.subject || ''
        }
      })
    })
  }
}

watch(() => labelStore.filterPrefill, (val) => {
  if (val) consumeFilterPrefill()
})

function openCreateFilterRule() {
  if (filterRules.value.length >= MAX_FILTER_RULES) {
    ElMessage({ message: t('filterRuleLimitMsg'), type: 'error', plain: true })
    return
  }
  filterRuleDialogRef.value?.openCreate()
}

function openEditFilterRule(rule) {
  filterRuleDialogRef.value?.openEdit(rule)
}

async function handleSaveFilterRule(payload) {
  filterRuleDialogRef.value?.setSaving(true)
  try {
    if (payload.mode === 'create') {
      const created = await filterRuleAdd({
        name: payload.name,
        enabled: payload.enabled,
        match: payload.match,
        action: payload.action
      })
      filterRules.value.push(created)
    } else {
      const updated = await filterRuleSet({
        ruleId: payload.ruleId,
        name: payload.name,
        enabled: payload.enabled,
        match: payload.match,
        action: payload.action
      })
      const idx = filterRules.value.findIndex(r => r.ruleId === payload.ruleId)
      if (idx !== -1) filterRules.value[idx] = updated
    }
    filterRuleDialogRef.value?.close()
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  } finally {
    filterRuleDialogRef.value?.setSaving(false)
  }
}

async function toggleFilterRule(rule, val) {
  const prev = rule.enabled
  rule.enabled = val
  try {
    await filterRuleSet({ ruleId: rule.ruleId, enabled: val })
  } catch (e) {
    rule.enabled = prev
  }
}

async function moveFilterRule(idx, delta) {
  const targetIdx = idx + delta
  if (targetIdx < 0 || targetIdx >= filterRules.value.length) return
  const next = [...filterRules.value]
  const [moved] = next.splice(idx, 1)
  next.splice(targetIdx, 0, moved)
  filterRules.value = next
  try {
    await filterRuleReorder(next.map(r => r.ruleId))
  } catch (e) {
    await loadFilterRules()
  }
}

function confirmDeleteFilterRule(rule) {
  ElMessageBox.confirm(t('deleteFilterRuleConfirm', { name: rule.name }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await filterRuleDelete(rule.ruleId)
    filterRules.value = filterRules.value.filter(r => r.ruleId !== rule.ruleId)
    ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true })
  }).catch(() => {})
}

function summarizeFilterRule(rule) {
  const m = rule.match || {}
  const a = rule.action || {}
  const conds = []
  if (m.from) conds.push(`${t('from')}: ${m.from}`)
  if (m.to) conds.push(`${t('recipient')}: ${m.to}`)
  if (m.subject) conds.push(`${t('subject')}: ${m.subject}`)
  if (m.body) conds.push(`${t('filterBodyShort')}: ${m.body}`)
  if (m.hasAttachment) conds.push(t('filterHasAttachment'))
  const acts = []
  if (Array.isArray(a.labelIds) && a.labelIds.length > 0) {
    const names = a.labelIds.map(id => labelStore.findById(id)?.name).filter(Boolean)
    acts.push(`${t('labels')}: ${names.length > 0 ? names.join(', ') : a.labelIds.length}`)
  }
  if (a.markRead) acts.push(t('filterMarkRead'))
  if (a.star) acts.push(t('filterStar'))
  if (a.moveToSpam) acts.push(t('filterMoveToSpam'))
  if (a.moveToTrash) acts.push(t('filterMoveToTrash'))
  if (a.forwardTo) acts.push(`${t('forward')}: ${a.forwardTo}`)
  return [conds.join(', '), acts.join(', ')].filter(Boolean).join(' → ')
}

function parseExportScope(scopeStr) {
  const s = String(scopeStr || 'folder:inbox')
  if (s.startsWith('label:')) {
    return { folder: '', labelId: Number(s.slice(6)) || 0 }
  }
  return { folder: s.replace(/^folder:/, '') || 'inbox', labelId: 0 }
}

async function refreshExportCount() {
  exportCountLoading.value = true
  try {
    const res = await exportCount(parseExportScope(exportScope.value))
    exportInfo.total = Number(res?.total || 0)
    exportInfo.totalPages = Number(res?.minFiles ?? res?.totalPages ?? 0)
    exportInfo.pageSize = Number(res?.pageSize || 500)
  } catch (e) {
    exportInfo.total = 0
    exportInfo.totalPages = 0
  } finally {
    exportCountLoading.value = false
  }
}

async function handleExportMbox() {
  if (exportInfo.total === 0) return
  const params = parseExportScope(exportScope.value)
  exportLoading.value = true
  try {
    let afterId = 0
    let part = 1
    while (part <= 500) {
      const { nextAfterId } = await downloadMbox({
        ...params,
        afterId,
        part,
        size: exportInfo.pageSize
      })
      if (!nextAfterId) break
      const parsedNext = Number(nextAfterId)
      if (!Number.isFinite(parsedNext) || parsedNext <= afterId) break
      afterId = parsedNext
      part += 1
    }
    ElMessage({ message: t('exportSuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    ElMessage({ message: e?.message || t('exportFailedMsg'), type: 'error', plain: true })
  } finally {
    exportLoading.value = false
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

async function getPushRegistration() {
  if (!('serviceWorker' in navigator)) return null
  let reg = await navigator.serviceWorker.getRegistration()
  if (!reg) {
    reg = await navigator.serviceWorker.register('/sw.js').catch(() => null)
  }
  if (!reg) return null
  try {
    return await navigator.serviceWorker.ready
  } catch (_) {
    return reg
  }
}

async function loadPushStatus() {
  try {
    const cfg = await pushConfig()
    pushConfigState.loaded = true
    pushConfigState.enabled = Boolean(cfg?.enabled)
    pushConfigState.publicKey = cfg?.publicKey || ''
    pushConfigState.subscriptionCount = Number(cfg?.subscriptionCount || 0)
    pushHideContent.value = Number(cfg?.pushHideContent ?? userStore.user.pushHideContent ?? 0) ? 1 : 0
    if (pushConfigState.enabled && pushSupported) {
      pushPermission.value = Notification.permission
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null
      if (sub && Notification.permission === 'granted') {
        pushDeviceEnabled.value = true
        pushCurrentEndpoint.value = sub.endpoint
      } else {
        pushDeviceEnabled.value = false
        pushCurrentEndpoint.value = ''
      }
    } else {
      pushDeviceEnabled.value = false
      pushCurrentEndpoint.value = ''
    }
  } catch (_) {
    pushConfigState.loaded = true
    pushConfigState.enabled = false
  }
}

async function handlePushToggle(nextVal) {
  if (!pushSupported) {
    pushDeviceEnabled.value = false
    return
  }
  pushToggleLoading.value = true
  try {
    if (nextVal) {
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
      pushPermission.value = perm
      if (perm !== 'granted') {
        pushDeviceEnabled.value = false
        ElMessage({ message: t('pushPermissionDeniedMsg'), type: 'warning', plain: true })
        return
      }
      const reg = await getPushRegistration()
      if (!reg?.pushManager) {
        throw new Error(t('pushUnsupportedDesc'))
      }
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(pushConfigState.publicKey)
        })
      }
      const json = sub.toJSON()
      await pushSubscribe({ endpoint: json.endpoint, keys: json.keys })
      pushCurrentEndpoint.value = json.endpoint
      pushDeviceEnabled.value = true
      ElMessage({ message: t('pushEnabledMsg'), type: 'success', plain: true })
    } else {
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null
      const ep = sub?.endpoint || pushCurrentEndpoint.value
      if (ep) {
        await pushUnsubscribe({ endpoint: ep })
      }
      if (sub) {
        await sub.unsubscribe().catch(() => {})
      }
      pushCurrentEndpoint.value = ''
      pushDeviceEnabled.value = false
      ElMessage({ message: t('pushDisabledMsg'), type: 'success', plain: true })
    }
  } catch (e) {
    pushDeviceEnabled.value = !nextVal
    ElMessage({ message: e?.message || t('pushToggleErrorMsg'), type: 'error', plain: true })
  } finally {
    pushToggleLoading.value = false
  }
}

async function handlePushHideContentChange(val) {
  pushHideLoading.value = true
  try {
    const res = await updatePreferences({ pushHideContent: val })
    const nextVal = res?.pushHideContent ?? val
    userStore.user.pushHideContent = nextVal
    pushHideContent.value = nextVal
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    pushHideContent.value = userStore.user.pushHideContent ?? 0
  } finally {
    pushHideLoading.value = false
  }
}

async function handlePushTest() {
  pushTestLoading.value = true
  try {
    const res = await pushSendTest({ endpoint: pushCurrentEndpoint.value })
    if (res?.sent > 0) {
      ElMessage({ message: t('pushTestSentMsg'), type: 'success', plain: true })
    } else if (res?.removed > 0) {
      pushDeviceEnabled.value = false
      pushCurrentEndpoint.value = ''
      ElMessage({ message: t('pushTestExpiredMsg'), type: 'warning', plain: true })
    } else {
      ElMessage({ message: t('pushTestFailedMsg'), type: 'error', plain: true })
    }
  } catch (e) {
    ElMessage({ message: e?.message || t('pushTestFailedMsg'), type: 'error', plain: true })
  } finally {
    pushTestLoading.value = false
  }
}

onMounted(() => {
  threadMode.value = userStore.user.threadMode ?? 1
  loadBlockList()
  loadSignaturesAndAccounts()
  loadAutoReply()
  loadFilterRules()
  if (!labelStore.loaded) labelStore.refreshLabels()
  refreshExportCount()
  loadPushStatus()
  consumeFilterPrefill()
})

onActivated(() => {
  threadMode.value = userStore.user.threadMode ?? 1
  loadBlockList()
  loadSignaturesAndAccounts()
  loadAutoReply()
  loadFilterRules()
  refreshExportCount()
  loadPushStatus()
  consumeFilterPrefill()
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

async function changeUndoSendSeconds(val) {
  prefsExtraLoading.value = true
  try {
    const res = await updatePreferences({ undoSendSeconds: val })
    const nextVal = Number(res?.undoSendSeconds ?? val)
    userStore.user.undoSendSeconds = nextVal
    undoSendSeconds.value = nextVal
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    undoSendSeconds.value = Number(userStore.user.undoSendSeconds ?? 10)
  } finally {
    prefsExtraLoading.value = false
  }
}

async function changeAutoAddContacts(val) {
  prefsExtraLoading.value = true
  try {
    const res = await updatePreferences({ autoAddContacts: val })
    const nextVal = Number(res?.autoAddContacts ?? val)
    userStore.user.autoAddContacts = nextVal
    autoAddContacts.value = nextVal
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    autoAddContacts.value = Number(userStore.user.autoAddContacts ?? 1)
  } finally {
    prefsExtraLoading.value = false
  }
}

async function changeKeyboardShortcuts(val) {
  prefsExtraLoading.value = true
  try {
    const res = await updatePreferences({ keyboardShortcuts: val })
    const nextVal = Number(res?.keyboardShortcuts ?? val)
    userStore.user.keyboardShortcuts = nextVal
    keyboardShortcuts.value = nextVal
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    keyboardShortcuts.value = Number(userStore.user.keyboardShortcuts ?? 1)
  } finally {
    prefsExtraLoading.value = false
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
  @media (max-width: 1023px) {
    padding-bottom: calc(88px + env(safe-area-inset-bottom, 0px));
  }
  @media (max-width: 767px) {
    padding: 16px;
    padding-bottom: calc(88px + env(safe-area-inset-bottom, 0px));
  }
}

.setting-stack {
  max-width: 720px;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.setting-page :deep(.settings-card) {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  overflow: hidden;
}

.setting-page :deep(.card-title) {
  font-size: 15px;
  font-weight: 600;
  padding: 12px 20px;
  border-bottom: 1px solid var(--el-border-color-light);
  color: var(--el-text-color-primary);
}

.setting-page :deep(.card-content) {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.setting-page :deep(.setting-row) {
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

  @media (max-width: 767px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;

    &.align-top .row-label {
      padding-top: 0;
    }
  }
}

.setting-page :deep(.row-label) {
  width: 180px;
  flex-shrink: 0;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-secondary);

  @media (max-width: 767px) {
    width: auto;
  }
}

.setting-page :deep(.row-value) {
  flex: 1;
  min-width: 0;
  width: 100%;
  color: var(--el-text-color-primary);
}

.setting-page :deep(.value-inline) {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.setting-page :deep(.value-text) {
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

.setting-page :deep(.pref-toggle-row) {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.setting-page :deep(.pref-desc) {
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

.sig-manager {
  display: grid;
  grid-template-columns: 210px 1fr;
  gap: 16px;
  min-width: 0;

  @media (max-width: 767px) {
    grid-template-columns: 1fr;
  }
}

.sig-list-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.sig-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  overflow: hidden;
  max-height: 240px;
  overflow-y: auto;
}

.sig-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 7px 8px 7px 10px;
  cursor: pointer;
  border-bottom: 1px solid var(--el-border-color-lighter);
  transition: background-color 0.15s ease;

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: var(--el-fill-color-lighter);
  }

  &.is-active {
    background: var(--el-fill-color-light);
    font-weight: 600;
  }
}

.sig-item-name {
  font-size: 13px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
}

.sig-item-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.sig-action-btn {
  width: 26px !important;
  height: 26px !important;
  min-width: 26px !important;
  min-height: 26px !important;
}

.sig-create-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;

  .el-button + .el-button {
    margin-left: 0;
  }
}

.sig-create-btn {
  width: 100%;
  justify-content: center;
}

.sig-empty-hint {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.sig-editor-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.sig-editor-box {
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  overflow: hidden;
  min-height: 220px;
}

.sig-editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.sig-byte-counter {
  font-size: 12px;
  color: var(--el-text-color-secondary);

  &.is-over {
    color: var(--el-color-danger);
    font-weight: 600;
  }
}

.sig-footer-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.sig-preview-box {
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  padding: 10px 12px;
  background: var(--el-fill-color-lighter);
}

.sig-preview-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  margin-bottom: 6px;
}

.sig-editor-placeholder {
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  min-height: 160px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  text-align: center;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.sig-defaults-section {
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sig-defaults-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.sig-defaults-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sig-default-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}

.sig-default-email {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sig-default-selects {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
}

.sig-default-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.sig-default-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.sig-default-select {
  width: 100%;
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

.card-title-flex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.fr-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fr-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);

  @media (max-width: 560px) {
    flex-direction: column;
    align-items: flex-start;
  }
}

.fr-row-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.fr-row-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.fr-row-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fr-row-summary {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fr-row-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;

  button:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
}

.export-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.export-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.export-scope-select {
  width: 220px;
  max-width: 100%;
}

.export-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.push-blocked-text {
  color: var(--el-color-warning);
}

.pwa-install-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.pwa-ios-guide-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color);
  background: var(--el-fill-color-lighter);
  font-size: 13px;
  color: var(--el-text-color-primary);
}

.pwa-ios-guide-title {
  font-weight: 500;
}

.pwa-ios-guide-line {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  color: var(--el-text-color-secondary);
}

.pwa-ios-share-icon {
  color: var(--el-text-color-primary);
  vertical-align: middle;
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
