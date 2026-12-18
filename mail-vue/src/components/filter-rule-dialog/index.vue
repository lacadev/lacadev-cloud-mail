<template>
  <el-dialog
      v-model="visible"
      :title="mode === 'edit' ? $t('editFilterRule') : $t('addFilterRule')"
      class="filter-rule-dialog"
      top="5vh"
      append-to-body
      destroy-on-close
  >
    <div class="fr-body">
      <div class="fr-field">
        <label class="fr-label">{{ $t('filterRuleName') }}</label>
        <el-input
            v-model="form.name"
            size="small"
            :maxlength="60"
            show-word-limit
            :placeholder="$t('filterRuleNamePlaceholder')"
        />
      </div>

      <!-- Part 1: When email matches -->
      <div class="fr-section">
        <div class="fr-section-head">
          <span class="fr-section-title">{{ $t('filterMatchTitle') }}</span>
          <span class="fr-section-hint">{{ $t('filterMatchAllHint') }}</span>
        </div>

        <div class="fr-grid">
          <div class="fr-field">
            <label class="fr-label">{{ $t('filterAccountScope') }}</label>
            <el-select v-model="form.match.accountId" size="small" style="width: 100%">
              <el-option :label="$t('allAddresses')" :value="0" />
              <el-option
                  v-for="acc in accounts"
                  :key="acc.accountId"
                  :label="acc.email"
                  :value="acc.accountId"
              />
            </el-select>
          </div>
          <div class="fr-field">
            <label class="fr-label">{{ $t('filterFromContains') }}</label>
            <el-input v-model="form.match.from" size="small" :maxlength="200" :placeholder="$t('filterFromPlaceholder')" />
          </div>
          <div class="fr-field">
            <label class="fr-label">{{ $t('filterToContains') }}</label>
            <el-input v-model="form.match.to" size="small" :maxlength="200" :placeholder="$t('filterToPlaceholder')" />
          </div>
          <div class="fr-field">
            <label class="fr-label">{{ $t('filterSubjectContains') }}</label>
            <el-input v-model="form.match.subject" size="small" :maxlength="200" :placeholder="$t('filterSubjectPlaceholder')" />
          </div>
        </div>

        <div class="fr-field">
          <label class="fr-label">{{ $t('filterBodyContains') }}</label>
          <el-input v-model="form.match.body" size="small" :maxlength="200" :placeholder="$t('filterBodyPlaceholder')" />
        </div>

        <div class="fr-test-row">
          <el-checkbox v-model="form.match.hasAttachment">{{ $t('filterHasAttachment') }}</el-checkbox>
          <div class="fr-test-right">
            <span v-if="testResult !== null" class="fr-test-result">
              {{ $t('filterTestResult', { matched: testResult.matchedCount, total: testResult.totalChecked }) }}
            </span>
            <el-button size="small" :loading="testing" @click="handleTest">
              {{ $t('testFilterRule') }}
            </el-button>
          </div>
        </div>
      </div>

      <!-- Part 2: Then do -->
      <div class="fr-section">
        <div class="fr-section-head">
          <span class="fr-section-title">{{ $t('filterActionTitle') }}</span>
        </div>

        <div class="fr-field">
          <label class="fr-label">{{ $t('filterApplyLabels') }}</label>
          <el-select
              v-model="form.action.labelIds"
              multiple
              collapse-tags
              collapse-tags-tooltip
              size="small"
              style="width: 100%"
              :placeholder="$t('selectLabelsPlaceholder')"
          >
            <el-option
                v-for="lbl in labelStore.labels"
                :key="lbl.labelId"
                :label="lbl.name"
                :value="lbl.labelId"
            >
              <div class="fr-label-opt">
                <span class="fr-dot" :style="{ backgroundColor: getLabelDotColor(lbl.color) }" />
                <span>{{ lbl.name }}</span>
              </div>
            </el-option>
          </el-select>
        </div>

        <div class="fr-checkbox-grid">
          <el-checkbox v-model="form.action.markRead">{{ $t('filterMarkRead') }}</el-checkbox>
          <el-checkbox v-model="form.action.star">{{ $t('filterStar') }}</el-checkbox>
          <el-checkbox v-model="form.action.archive">{{ $t('filterSkipInboxArchive') }}</el-checkbox>
          <el-checkbox v-model="form.action.moveToSpam">{{ $t('filterMoveToSpam') }}</el-checkbox>
          <el-checkbox v-model="form.action.moveToTrash">{{ $t('filterMoveToTrash') }}</el-checkbox>
        </div>

        <div class="fr-field">
          <label class="fr-label">{{ $t('filterForwardTo') }}</label>
          <el-input
              v-model="form.action.forwardTo"
              size="small"
              :maxlength="200"
              :placeholder="$t('filterForwardPlaceholder')"
          />
        </div>

        <el-checkbox v-model="form.action.stopProcessing">{{ $t('filterStopProcessing') }}</el-checkbox>
      </div>
    </div>

    <template #footer>
      <div class="fr-footer">
        <el-button size="small" @click="visible = false">{{ $t('cancel') }}</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="handleSubmit">{{ $t('save') }}</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getLabelDotColor, useLabelStore } from '@/store/label.js'
import { filterRuleTest } from '@/request/filter-rule.js'

defineProps({
  accounts: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['save'])
const { t } = useI18n()
const labelStore = useLabelStore()

const visible = ref(false)
const mode = ref('create')
const targetRuleId = ref(null)
const saving = ref(false)
const testing = ref(false)
const testResult = ref(null)

const form = reactive({
  name: '',
  enabled: 1,
  match: {
    accountId: 0,
    from: '',
    to: '',
    subject: '',
    body: '',
    hasAttachment: false
  },
  action: {
    labelIds: [],
    markRead: false,
    star: false,
    archive: false,
    moveToSpam: false,
    moveToTrash: false,
    forwardTo: '',
    stopProcessing: false
  }
})

function resetForm(prefill = {}) {
  form.name = prefill.name || ''
  form.enabled = prefill.enabled ?? 1
  form.match.accountId = Number(prefill.match?.accountId || 0)
  form.match.from = prefill.match?.from || ''
  form.match.to = prefill.match?.to || ''
  form.match.subject = prefill.match?.subject || ''
  form.match.body = prefill.match?.body || ''
  form.match.hasAttachment = Boolean(prefill.match?.hasAttachment)
  form.action.labelIds = Array.isArray(prefill.action?.labelIds) ? [...prefill.action.labelIds] : []
  form.action.markRead = Boolean(prefill.action?.markRead)
  form.action.star = Boolean(prefill.action?.star)
  form.action.archive = Boolean(prefill.action?.archive)
  form.action.moveToSpam = Boolean(prefill.action?.moveToSpam)
  form.action.moveToTrash = Boolean(prefill.action?.moveToTrash)
  form.action.forwardTo = prefill.action?.forwardTo || ''
  form.action.stopProcessing = Boolean(prefill.action?.stopProcessing)
  testResult.value = null
}

function buildMatchPayload() {
  return {
    accountId: Number(form.match.accountId || 0),
    from: String(form.match.from || '').trim(),
    to: String(form.match.to || '').trim(),
    subject: String(form.match.subject || '').trim(),
    body: String(form.match.body || '').trim(),
    hasAttachment: Boolean(form.match.hasAttachment)
  }
}

function buildActionPayload() {
  return {
    labelIds: (form.action.labelIds || []).map(Number).filter(n => n > 0),
    markRead: Boolean(form.action.markRead),
    star: Boolean(form.action.star),
    archive: Boolean(form.action.archive),
    moveToSpam: Boolean(form.action.moveToSpam),
    moveToTrash: Boolean(form.action.moveToTrash),
    forwardTo: String(form.action.forwardTo || '').trim(),
    stopProcessing: Boolean(form.action.stopProcessing)
  }
}

function openCreate(prefill = {}) {
  mode.value = 'create'
  targetRuleId.value = null
  saving.value = false
  if (!labelStore.loaded) labelStore.refreshLabels()
  resetForm(prefill)
  visible.value = true
}

function openEdit(rule) {
  mode.value = 'edit'
  targetRuleId.value = rule.ruleId
  saving.value = false
  if (!labelStore.loaded) labelStore.refreshLabels()
  resetForm({
    name: rule.name,
    enabled: rule.enabled,
    match: rule.match || {},
    action: rule.action || {}
  })
  visible.value = true
}

function setSaving(val) {
  saving.value = Boolean(val)
}

function close() {
  visible.value = false
}

async function handleTest() {
  const match = buildMatchPayload()
  const hasCondition = Boolean(match.from || match.to || match.subject || match.body || match.hasAttachment || match.accountId > 0)
  if (!hasCondition) {
    ElMessage({ message: t('emptyFilterRuleConditionMsg'), type: 'error', plain: true })
    return
  }
  testing.value = true
  try {
    testResult.value = await filterRuleTest(match)
  } finally {
    testing.value = false
  }
}

function handleSubmit() {
  const name = form.name.trim()
  if (!name) {
    ElMessage({ message: t('emptyFilterRuleNameMsg'), type: 'error', plain: true })
    return
  }
  const match = buildMatchPayload()
  const hasCondition = Boolean(match.from || match.to || match.subject || match.body || match.hasAttachment || match.accountId > 0)
  if (!hasCondition) {
    ElMessage({ message: t('emptyFilterRuleConditionMsg'), type: 'error', plain: true })
    return
  }
  const action = buildActionPayload()
  const hasAction = Boolean(
    action.labelIds.length > 0 ||
    action.markRead ||
    action.star ||
    action.archive ||
    action.moveToSpam ||
    action.moveToTrash ||
    action.forwardTo
  )
  if (!hasAction) {
    ElMessage({ message: t('emptyFilterRuleActionMsg'), type: 'error', plain: true })
    return
  }

  emit('save', {
    mode: mode.value,
    ruleId: targetRuleId.value,
    name,
    enabled: form.enabled,
    match,
    action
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
.fr-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.fr-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}

.fr-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.fr-section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.fr-section-hint {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.fr-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
}

.fr-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.fr-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}

.fr-test-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.fr-test-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.fr-test-result {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.fr-checkbox-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;

  @media (max-width: 480px) {
    grid-template-columns: 1fr;
  }
}

.fr-label-opt {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fr-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.fr-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>

<style lang="scss">
.filter-rule-dialog {
  width: min(640px, calc(100vw - 24px)) !important;
  max-width: 100% !important;
}
</style>
