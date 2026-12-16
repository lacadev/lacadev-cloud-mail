<template>
  <el-dialog
      v-model="visible"
      :title="mode === 'edit' ? $t('editWithTemplate') : $t('createFromTemplate')"
      class="sig-tpl-dialog"
      top="4vh"
      append-to-body
      destroy-on-close
  >
    <div class="tpl-grid">
      <!-- Left column: Form -->
      <div class="tpl-form-col">
        <div class="tpl-section">
          <label class="tpl-label">{{ $t('signatureNameLabel') }}</label>
          <el-input
              v-model="sigName"
              size="small"
              :maxlength="50"
              show-word-limit
              :placeholder="$t('signatureNamePlaceholder')"
          />
        </div>

        <div class="tpl-section">
          <label class="tpl-label">{{ $t('templateLayout') }}</label>
          <div class="tpl-layout-grid">
            <button
                type="button"
                class="tpl-layout-card"
                :class="{ 'is-active': form.layout === 'A' }"
                @click="form.layout = 'A'"
            >
              <span class="tpl-mini tpl-mini-a" aria-hidden="true">
                <span class="mini-box" />
                <span class="mini-vbar" :style="{ backgroundColor: form.accentColor }" />
                <span class="mini-lines"><i /><i /><i /></span>
              </span>
              <span class="tpl-layout-name">{{ $t('layoutSidebar') }}</span>
            </button>
            <button
                type="button"
                class="tpl-layout-card"
                :class="{ 'is-active': form.layout === 'B' }"
                @click="form.layout = 'B'"
            >
              <span class="tpl-mini tpl-mini-b" aria-hidden="true">
                <span class="mini-lines"><i /><i /></span>
                <span class="mini-hbar" :style="{ backgroundColor: form.accentColor }" />
                <span class="mini-lines"><i /><i /></span>
              </span>
              <span class="tpl-layout-name">{{ $t('layoutStacked') }}</span>
            </button>
            <button
                type="button"
                class="tpl-layout-card"
                :class="{ 'is-active': form.layout === 'C' }"
                @click="form.layout = 'C'"
            >
              <span class="tpl-mini tpl-mini-c" aria-hidden="true">
                <span class="mini-vbar" :style="{ backgroundColor: form.accentColor }" />
                <span class="mini-lines"><i /><i /></span>
              </span>
              <span class="tpl-layout-name">{{ $t('layoutCompact') }}</span>
            </button>
          </div>
        </div>

        <div class="tpl-section tpl-style-row">
          <div class="tpl-style-block">
            <label class="tpl-label">{{ $t('accentColor') }}</label>
            <div class="tpl-color-row">
              <button
                  v-for="swatch in ACCENT_COLOR_PRESETS"
                  :key="swatch"
                  type="button"
                  class="tpl-swatch"
                  :class="{ 'is-active': form.accentColor === swatch }"
                  :style="{ backgroundColor: swatch }"
                  :aria-label="swatch"
                  @click="form.accentColor = swatch"
              />
              <input
                  type="color"
                  class="tpl-color-picker"
                  :value="form.accentColor"
                  :aria-label="$t('accentColor')"
                  @input="e => form.accentColor = e.target.value"
              />
            </div>
          </div>
          <div class="tpl-style-block">
            <label class="tpl-label">{{ $t('fontSize') }}</label>
            <el-radio-group v-model="form.fontSize" size="small">
              <el-radio-button value="small">{{ $t('fontSmall') }}</el-radio-button>
              <el-radio-button value="medium">{{ $t('fontMedium') }}</el-radio-button>
            </el-radio-group>
          </div>
        </div>

        <div class="tpl-section">
          <label class="tpl-label">{{ $t('avatarOrLogo') }}</label>
          <div class="tpl-avatar-row">
            <img v-if="form.avatar" :src="form.avatar" alt="Logo" class="tpl-avatar-thumb" />
            <div class="tpl-avatar-actions">
              <el-button size="small" @click="triggerAvatarUpload">
                <Icon icon="mdi:upload" width="15" height="15" style="margin-right: 4px" />
                <span>{{ $t('uploadLogo') }}</span>
              </el-button>
              <el-button v-if="form.avatar" size="small" text type="danger" @click="form.avatar = ''">
                {{ $t('remove') }}
              </el-button>
            </div>
            <input
                ref="avatarInputRef"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                style="display: none"
                @change="onAvatarSelected"
            />
          </div>
        </div>

        <div class="tpl-section">
          <label class="tpl-label">{{ $t('contactInfo') }}</label>
          <div class="tpl-fields-grid">
            <el-input v-model="form.fullName" size="small" :maxlength="100" :placeholder="$t('fullName')" />
            <el-input v-model="form.jobTitle" size="small" :maxlength="100" :placeholder="$t('jobTitle')" />
            <el-input v-model="form.company" size="small" :maxlength="100" :placeholder="$t('company')" />
            <el-input v-model="form.phone" size="small" :maxlength="50" :placeholder="$t('phone')" />
            <el-input v-model="form.email" size="small" :maxlength="150" :placeholder="$t('emailAccount')" />
            <el-input v-model="form.website" size="small" :maxlength="300" :placeholder="$t('website')" />
          </div>
          <el-input
              v-model="form.address"
              size="small"
              :maxlength="250"
              :placeholder="$t('address')"
              style="margin-top: 8px"
          />
        </div>

        <div class="tpl-section">
          <label class="tpl-label">{{ $t('socialLinks') }}</label>
          <div class="tpl-fields-grid">
            <el-input
                v-for="net in SOCIAL_NETWORKS"
                :key="net.key"
                v-model="form.socials[net.key]"
                size="small"
                :maxlength="300"
                :placeholder="net.label"
            >
              <template #prepend>{{ net.label }}</template>
            </el-input>
          </div>
        </div>
      </div>

      <!-- Right column: Live preview -->
      <div class="tpl-preview-col">
        <div class="tpl-preview-header">
          <span class="tpl-label" style="margin: 0">{{ $t('signaturePreview') }}</span>
          <span class="tpl-size-meta" :class="{ 'is-over': htmlBytes > MAX_HTML_BYTES || templateBytes > MAX_TEMPLATE_BYTES }">
            {{ (htmlBytes / 1024).toFixed(1) }} KB / 200 KB
          </span>
        </div>
        <div class="tpl-preview-stage">
          <ShadowHtml v-if="hasAnyContent && sanitizedPreviewHtml" :html="sanitizedPreviewHtml" />
          <div v-else class="tpl-preview-empty">{{ $t('templatePreviewHint') }}</div>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="tpl-dialog-footer">
        <el-button size="small" @click="visible = false">{{ $t('cancel') }}</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="handleApply">
          {{ $t('useThisTemplate') }}
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import ShadowHtml from '@/components/shadow-html/index.vue'
import { sanitizeSignatureHtml } from '@/utils/sanitize-email.js'
import {
  ACCENT_COLOR_PRESETS,
  SOCIAL_NETWORKS,
  createDefaultTemplateData,
  parseTemplateJson,
  renderSignatureTemplate,
  resizeAvatarFile,
  serializeTemplateData
} from '@/utils/signature-template.js'

const MAX_HTML_BYTES = 200 * 1024
const MAX_TEMPLATE_BYTES = 20 * 1024
const encoder = new TextEncoder()

const emit = defineEmits(['apply'])
const { t } = useI18n()

const visible = ref(false)
const mode = ref('create')
const targetSignatureId = ref(null)
const saving = ref(false)
const sigName = ref('')
const avatarInputRef = ref(null)
const form = reactive(createDefaultTemplateData())

function assignForm(data) {
  form.layout = data.layout
  form.fullName = data.fullName
  form.jobTitle = data.jobTitle
  form.company = data.company
  form.phone = data.phone
  form.website = data.website
  form.email = data.email
  form.address = data.address
  form.avatar = data.avatar
  form.accentColor = data.accentColor
  form.fontSize = data.fontSize
  form.manualEdited = Boolean(data.manualEdited)
  for (const net of SOCIAL_NETWORKS) {
    form.socials[net.key] = data.socials?.[net.key] || ''
  }
}

const hasAnyContent = computed(() => {
  if (
    form.fullName.trim() ||
    form.jobTitle.trim() ||
    form.company.trim() ||
    form.phone.trim() ||
    form.website.trim() ||
    form.email.trim() ||
    form.address.trim() ||
    form.avatar.trim()
  ) {
    return true
  }
  return SOCIAL_NETWORKS.some(net => Boolean(String(form.socials[net.key] || '').trim()))
})

const renderedHtml = computed(() => {
  if (!hasAnyContent.value) return ''
  return renderSignatureTemplate(form)
})

const sanitizedPreviewHtml = computed(() => {
  return sanitizeSignatureHtml(renderedHtml.value)
})

const serializedTemplate = computed(() => serializeTemplateData(form, false))
const htmlBytes = computed(() => encoder.encode(renderedHtml.value || '').byteLength)
const templateBytes = computed(() => encoder.encode(serializedTemplate.value || '').byteLength)

function openCreate(prefill = {}) {
  mode.value = 'create'
  targetSignatureId.value = null
  saving.value = false
  sigName.value = prefill.name || ''
  assignForm(createDefaultTemplateData({ email: prefill.email || '' }))
  visible.value = true
}

function openEdit(sig, fallbackEmail = '') {
  mode.value = 'edit'
  targetSignatureId.value = sig.signatureId
  saving.value = false
  sigName.value = sig.name || ''
  const parsed = parseTemplateJson(sig.templateJson, fallbackEmail) || createDefaultTemplateData({ email: fallbackEmail })
  assignForm(parsed)
  visible.value = true
}

function setSaving(val) {
  saving.value = Boolean(val)
}

function close() {
  visible.value = false
}

function triggerAvatarUpload() {
  avatarInputRef.value?.click()
}

async function onAvatarSelected(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  try {
    form.avatar = await resizeAvatarFile(file, 160, 15 * 1024)
  } catch (err) {
    ElMessage({
      message: t('invalidImageFile'),
      type: 'error',
      plain: true
    })
  }
}

function handleApply() {
  const trimmedName = String(sigName.value || '').trim()
  if (!trimmedName) {
    ElMessage({
      message: t('emptySignatureNameMsg'),
      type: 'error',
      plain: true
    })
    return
  }
  if (trimmedName.length > 50) {
    ElMessage({
      message: t('signatureNameTooLongMsg'),
      type: 'error',
      plain: true
    })
    return
  }
  if (!hasAnyContent.value) {
    ElMessage({
      message: t('emptyTemplateFieldsMsg'),
      type: 'error',
      plain: true
    })
    return
  }
  if (htmlBytes.value > MAX_HTML_BYTES) {
    ElMessage({
      message: t('signatureTooLargeMsg'),
      type: 'error',
      plain: true
    })
    return
  }
  if (templateBytes.value > MAX_TEMPLATE_BYTES) {
    ElMessage({
      message: t('signatureTemplateTooLargeMsg'),
      type: 'error',
      plain: true
    })
    return
  }

  emit('apply', {
    mode: mode.value,
    signatureId: targetSignatureId.value,
    name: trimmedName,
    content: renderedHtml.value,
    templateJson: serializedTemplate.value
  })
}

defineExpose({
  openCreate,
  openEdit,
  setSaving,
  close
})
</script>

<style scoped lang="scss">
.tpl-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 16px;
  align-items: start;

  @media (max-width: 767px) {
    grid-template-columns: 1fr;
  }
}

.tpl-form-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 66vh;
  overflow-y: auto;
  padding-right: 4px;
  min-width: 0;

  @media (max-width: 767px) {
    max-height: none;
    overflow-y: visible;
    padding-right: 0;
  }
}

.tpl-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.tpl-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.tpl-layout-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.tpl-layout-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 6px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  background: var(--el-bg-color);
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &:hover {
    background: var(--el-fill-color-lighter);
  }

  &.is-active {
    border-color: var(--el-color-primary);
    background: var(--el-fill-color-light);
  }
}

.tpl-mini {
  width: 100%;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 2px 4px;
  box-sizing: border-box;
}

.tpl-mini-b {
  flex-direction: column;
  gap: 3px;
}

.mini-box {
  width: 18px;
  height: 18px;
  border-radius: 3px;
  background: var(--el-border-color);
  flex-shrink: 0;
}

.mini-vbar {
  width: 2px;
  height: 22px;
  border-radius: 1px;
  flex-shrink: 0;
}

.mini-hbar {
  width: 70%;
  height: 2px;
  border-radius: 1px;
}

.mini-lines {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
  width: 70%;

  i {
    display: block;
    height: 3px;
    border-radius: 2px;
    background: var(--el-text-color-placeholder);

    &:first-child {
      width: 75%;
      background: var(--el-text-color-secondary);
    }

    &:last-child {
      width: 55%;
    }
  }
}

.tpl-layout-name {
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  text-align: center;
}

.tpl-style-row {
  flex-direction: row;
  justify-content: space-between;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}

.tpl-style-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tpl-color-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.tpl-swatch {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid var(--el-border-color);
  cursor: pointer;
  padding: 0;
  transition: transform 0.12s ease, border-color 0.12s ease;

  &.is-active {
    border: 2px solid var(--el-text-color-primary);
    box-shadow: 0 0 0 2px var(--el-bg-color) inset;
    transform: scale(1.1);
  }
}

.tpl-color-picker {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
}

.tpl-avatar-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.tpl-avatar-thumb {
  width: 44px;
  height: 44px;
  object-fit: contain;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-light);
  background: #ffffff;
}

.tpl-avatar-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tpl-fields-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
}

.tpl-preview-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.tpl-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tpl-size-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);

  &.is-over {
    color: var(--el-color-danger);
    font-weight: 600;
  }
}

.tpl-preview-stage {
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  padding: 16px;
  min-height: 180px;
  background: #ffffff;
  color: #18181b;
  overflow-x: auto;
}

.tpl-preview-empty {
  min-height: 140px;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  font-size: 13px;
  color: #71717a;
}

.tpl-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>

<style lang="scss">
.sig-tpl-dialog {
  width: min(920px, calc(100vw - 32px)) !important;
  max-width: 100% !important;

  @media (max-width: 767px) {
    width: calc(100vw - 16px) !important;
    margin-left: 8px !important;
    margin-right: 8px !important;
  }
}
</style>
