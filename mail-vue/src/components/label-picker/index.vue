<template>
  <el-popover
      v-model:visible="open"
      trigger="click"
      placement="bottom-start"
      :width="250"
      popper-class="label-picker-popper"
      @show="onShow"
  >
    <template #reference>
      <button
          type="button"
          class="icon-btn"
          :title="$t('applyLabels')"
          :aria-label="$t('applyLabels')"
          @click.stop
      >
        <Icon icon="mdi:label-outline" width="19" height="19" />
      </button>
    </template>

    <div class="lp-body" @click.stop>
      <el-input
          v-model="search"
          size="small"
          clearable
          :placeholder="$t('searchLabels')"
      />

      <div class="lp-list">
        <div v-if="filteredLabels.length === 0" class="lp-empty">
          {{ $t('noLabelsFound') }}
        </div>
        <label
            v-for="lbl in filteredLabels"
            :key="lbl.labelId"
            class="lp-item"
        >
          <el-checkbox
              :model-value="checkedIds.includes(lbl.labelId)"
              :indeterminate="indeterminateIds.includes(lbl.labelId)"
              @change="val => toggleLabel(lbl.labelId, val)"
          />
          <span class="lp-dot" :style="{ backgroundColor: getLabelDotColor(lbl.color) }" />
          <span class="lp-name" :title="lbl.name">{{ lbl.name }}</span>
        </label>
      </div>

      <div v-if="creating" class="lp-create-box">
        <el-input
            v-model="newName"
            size="small"
            :maxlength="40"
            :placeholder="$t('labelNamePlaceholder')"
            @keyup.enter="handleQuickCreate"
        />
        <div class="lp-color-row">
          <button
              v-for="c in LABEL_COLORS"
              :key="c"
              type="button"
              class="lp-swatch"
              :class="{ 'is-active': newColor === c }"
              :style="{ backgroundColor: getLabelDotColor(c) }"
              :aria-label="c"
              @click="newColor = c"
          />
        </div>
        <div class="lp-create-actions">
          <el-button size="small" text @click="creating = false">{{ $t('cancel') }}</el-button>
          <el-button size="small" type="primary" :loading="createLoading" @click="handleQuickCreate">{{ $t('create') }}</el-button>
        </div>
      </div>

      <div class="lp-footer">
        <el-button v-if="!creating" size="small" text @click="openQuickCreate">
          <Icon icon="material-symbols:add-rounded" width="15" height="15" style="margin-right: 2px" />
          <span>{{ $t('createNewLabel') }}</span>
        </el-button>
        <span v-else />
        <el-button size="small" type="primary" :loading="applying" @click="handleApply">
          {{ $t('apply') }}
        </el-button>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
import { computed, ref } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { LABEL_COLORS, getLabelDotColor, useLabelStore } from '@/store/label.js'
import { labelAdd, labelAssign } from '@/request/label.js'

const props = defineProps({
  emailIds: {
    type: Array,
    default: () => []
  },
  selectedEmails: {
    type: Array,
    default: () => []
  },
  expandThread: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['updated'])
const { t } = useI18n()
const labelStore = useLabelStore()

const open = ref(false)
const search = ref('')
const checkedIds = ref([])
const indeterminateIds = ref([])
const initialChecked = ref(new Set())
const initialIndeterminate = ref(new Set())
const applying = ref(false)
const creating = ref(false)
const createLoading = ref(false)
const newName = ref('')
const newColor = ref('blue')

const filteredLabels = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return labelStore.labels
  return labelStore.labels.filter(l => String(l.name || '').toLowerCase().includes(q))
})

async function onShow() {
  search.value = ''
  creating.value = false
  if (!labelStore.loaded) {
    await labelStore.refreshLabels()
  }

  const emails = props.selectedEmails || []
  const total = emails.length
  const counts = new Map()
  for (const em of emails) {
    const seen = new Set()
    for (const lbl of (em.labels || [])) {
      const id = Number(lbl.labelId)
      if (!seen.has(id)) {
        seen.add(id)
        counts.set(id, (counts.get(id) || 0) + 1)
      }
    }
  }

  const checked = []
  const indet = []
  if (total > 0) {
    for (const [id, c] of counts.entries()) {
      if (c === total) {
        checked.push(id)
      } else if (c > 0) {
        indet.push(id)
      }
    }
  }
  checkedIds.value = checked
  indeterminateIds.value = indet
  initialChecked.value = new Set(checked)
  initialIndeterminate.value = new Set(indet)
}

function toggleLabel(labelId, checked) {
  indeterminateIds.value = indeterminateIds.value.filter(id => id !== labelId)
  if (checked) {
    if (!checkedIds.value.includes(labelId)) {
      checkedIds.value = [...checkedIds.value, labelId]
    }
  } else {
    checkedIds.value = checkedIds.value.filter(id => id !== labelId)
  }
}

function openQuickCreate() {
  newName.value = search.value.trim()
  newColor.value = 'blue'
  creating.value = true
}

async function handleQuickCreate() {
  const name = newName.value.trim()
  if (!name) {
    ElMessage({ message: t('emptyLabelNameMsg'), type: 'error', plain: true })
    return
  }
  createLoading.value = true
  try {
    const created = await labelAdd({ name, color: newColor.value })
    await labelStore.refreshLabels()
    if (created?.labelId && !checkedIds.value.includes(created.labelId)) {
      checkedIds.value = [...checkedIds.value, created.labelId]
    }
    creating.value = false
    newName.value = ''
  } finally {
    createLoading.value = false
  }
}

async function handleApply() {
  const ids = (props.emailIds || []).filter(Boolean)
  if (ids.length === 0) {
    open.value = false
    return
  }

  const addLabelIds = []
  const removeLabelIds = []

  for (const lbl of labelStore.labels) {
    const id = lbl.labelId
    if (indeterminateIds.value.includes(id)) {
      continue
    }
    const isNowChecked = checkedIds.value.includes(id)
    const wasChecked = initialChecked.value.has(id)
    const wasIndet = initialIndeterminate.value.has(id)

    if (isNowChecked && (!wasChecked || wasIndet)) {
      addLabelIds.push(id)
    } else if (!isNowChecked && (wasChecked || wasIndet)) {
      removeLabelIds.push(id)
    }
  }

  if (addLabelIds.length === 0 && removeLabelIds.length === 0) {
    open.value = false
    return
  }

  applying.value = true
  try {
    await labelAssign({
      emailIds: ids,
      addLabelIds,
      removeLabelIds,
      expandThread: props.expandThread
    })
    await labelStore.refreshLabels()
    emit('updated', { emailIds: ids, addLabelIds, removeLabelIds })
    open.value = false
    ElMessage({ message: t('labelsUpdatedMsg'), type: 'success', plain: true })
  } finally {
    applying.value = false
  }
}
</script>

<style scoped lang="scss">
.lp-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lp-list {
  display: flex;
  flex-direction: column;
  max-height: 190px;
  overflow-y: auto;
  gap: 2px;
}

.lp-empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  text-align: center;
  padding: 12px 4px;
}

.lp-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  border-radius: 4px;
  cursor: pointer;

  &:hover {
    background: var(--el-fill-color-lighter);
  }
}

.lp-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.lp-name {
  font-size: 13px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.lp-create-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.lp-color-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.lp-swatch {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid var(--el-border-color);
  padding: 0;
  cursor: pointer;

  &.is-active {
    border: 2px solid var(--el-text-color-primary);
    box-shadow: 0 0 0 2px var(--el-bg-color) inset;
  }
}

.lp-create-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.lp-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 6px;
  border-top: 1px solid var(--el-border-color-lighter);
}
</style>
